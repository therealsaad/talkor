import { validateCloudDeployment } from './config/cloud-deployment'
import { createApp } from './app'
import { attachRealtimeStt } from './services/realtime-stt.service'
import { azureSpeechPool, prewarmAzureSpeech } from './providers/voice/azure-speech-pool'
import { connectDatabase, disconnectDatabase } from './config/db'
import mongoose from 'mongoose'
import { VoiceLifecycle, validateVoiceRelease, probeLocalBrain, drainHttp } from './services/voice-lifecycle'
import { validatedAudioHandoff } from './services/validated-audio-handoff'
import { closeProgressiveSupport } from './services/progressive-support-handoff'
import { errorCategory } from './utils/error-category'
import { env } from './config/env'
import { logger } from './utils/logger'
import { prepareSharedRateLimitStore } from './middleware/mongo-rate-limit-store'
import { requireMongoTransactionSupport } from './config/mongo-transaction-support'
import { prepareDistributedVoiceAdmission,closeDistributedVoiceAdmission } from './services/distributed-voice-admission'
import { KGFeedbackAudioService } from './services/kg-feedback-audio.service'

async function main() {
  validateCloudDeployment()
  validateVoiceRelease()
  await connectDatabase()
  // Production learner attempts and progress are transactionally committed.
  // Never fall back to read/modify/save on a standalone MongoDB topology.
  if (env.isProd) await requireMongoTransactionSupport()
  // Production must not serve requests with local/uninitialized limiter data.
  // This also fails startup if MongoDB cannot create/read the shared TTL index.
  await prepareSharedRateLimitStore()
  // The distributed voice flag is OFF by default. If explicitly enabled,
  // Redis is a startup dependency and a process-local fallback is forbidden.
  await prepareDistributedVoiceAdmission()

  const lifecycle = new VoiceLifecycle(() => mongoose.connection.readyState === 1, () => probeLocalBrain())
  const app = createApp(lifecycle)
  const server = app.listen(env.port, () => {
    logger.info(`Talkora backend listening on port ${env.port}`, { nodeEnv: env.nodeEnv })
    lifecycle.start()
    prewarmAzureSpeech()
    // Opt-in: voice every fixed KG feedback line once in the background so a child's first turn is a memory hit.
    // Costs one short Azure request per distinct line at each boot, so it is off unless asked for.
    if (process.env.KG_FEEDBACK_PREWARM === 'true' && env.azureSpeechKey) {
      void KGFeedbackAudioService.prewarm()
        .then((result) => logger.info('KG feedback audio prewarmed', result))
        .catch((err) => logger.warn('KG feedback audio prewarm failed', { errorCategory: errorCategory(err) }))
    }
  })
  const closeRealtimeStt = attachRealtimeStt(server)
  let shuttingDown = false
  const cleanup = async (signal: string, exitCode = 0) => {
    if (shuttingDown) return
    shuttingDown = true
    lifecycle.beginDrain()
    logger.info('Backend drain started', { signal })
    // A final hard deadline also protects against stuck database shutdown.
    const deadline = setTimeout(() => process.exit(1), 25_000)
    try {
      closeRealtimeStt()
      const clean = await drainHttp(server)
      closeProgressiveSupport()
      validatedAudioHandoff.close()
      azureSpeechPool.close()
      await closeDistributedVoiceAdmission()
      await disconnectDatabase()
      logger.info('Backend drain completed', { clean })
      clearTimeout(deadline)
      process.exit(clean ? exitCode : 1)
    } catch (error) {
      logger.error('Backend drain failed', { errorCategory: errorCategory(error) })
      process.exit(1)
    }
  }
  process.on('SIGINT', () => { void cleanup('SIGINT') })
  process.on('SIGTERM', () => { void cleanup('SIGTERM') })
  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection', { errorCategory: errorCategory(reason) })
    if (env.isProd) void cleanup('unhandledRejection', 1)
  })

  return server
}

main().catch((err) => {
  logger.error('Fatal error during startup', { errorCategory: errorCategory(err) })
  process.exit(1)
})
