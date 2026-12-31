import express from 'express'
import mongoose from 'mongoose'
import { releaseAttestation } from './services/release-attestation'
import type { VoiceLifecycle } from './services/voice-lifecycle'
import helmet from 'helmet'
import cors from 'cors'
import { env } from './config/env'
import { buildCorsOptions } from './config/cors-options'
import routes from './routes'
import { errorHandler, notFoundHandler } from './middleware/error'
import { generalLimiter } from './middleware/rateLimit'
import { observeRequest } from './middleware/request-observability'

export function createApp(lifecycle?: VoiceLifecycle) {
  const app = express()

  app.disable('x-powered-by')
  // Behind a reverse proxy every caller shares the proxy's IP unless Express is told how many
  // proxy hops to trust. Off by default; never trust the whole X-Forwarded-For chain.
  const proxyHops = Number(process.env.TRUST_PROXY_HOPS)
  if (Number.isInteger(proxyHops) && proxyHops > 0) app.set('trust proxy', proxyHops)
  app.use(observeRequest)
  app.use(helmet())
  app.use(cors(buildCorsOptions({ clientUrl: env.clientUrl, extraClientUrls: process.env.CLIENT_URLS, isProd: env.isProd })))
  // Probes must not depend on Mongo-backed rate limiting during an outage.
  app.get('/health/live', (_req,res) => res.setHeader('Cache-Control','no-store').json({status:'ok'}))
  app.get('/health/ready', (_req,res) => {
    const ready = lifecycle?.coreReady() === true
    res.setHeader('Cache-Control','no-store').status(ready ? 200 : 503).json({ready})
  })
  // Internal authenticated target attestation; disabled until explicitly configured.
  app.get('/health/release-target', (req,res) => {
    res.setHeader('Cache-Control','no-store')
    const target = releaseAttestation(process.env, mongoose.connection.name, lifecycle?.coreReady() === true && !lifecycle.draining,
      req.get('X-Talkora-Release-Key') ?? '')
    if (!target) return res.status(404).json({error:'Not found'})
    return res.json(target)
  })
  app.get('/health/voice-ready', (_req,res) => {
    const ready = lifecycle?.voiceReady() === true
    res.setHeader('Cache-Control','no-store').status(ready ? 200 : 503).json({ready})
  })
  app.use((_req,res,next) => {
    if (!lifecycle?.draining) { next(); return }
    res.setHeader('Connection','close').setHeader('Retry-After','5').status(503)
      .json({success:false,error:{code:'SERVICE_UNAVAILABLE',message:'Service restarting. Please try again.'}})
  })
  // Student API responses must never be shared across browser/proxy caches.
  app.use('/api', (_req,res,next) => { res.setHeader('Cache-Control','no-store'); next() })
  // Base64 audio is bounded at the voice route; allow its encoded payload through Express.
  app.use(express.json({ limit: '12mb' }))
  app.use(express.urlencoded({ extended: true, limit: '1mb' }))
  app.use(generalLimiter)

  app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'talkora-backend' }))

  app.use('/api/v1', routes)
  app.use('/api', routes)

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
