import { mongoPoolOptions } from './mongo-pool'
import mongoose from 'mongoose'
import { env } from './env'
import { logger } from '../utils/logger'
import { errorCategory } from '../utils/error-category'

let connecting:Promise<typeof mongoose>|undefined

export async function connectDatabase(options: { autoIndex?: boolean } = {}): Promise<typeof mongoose> {
  if(mongoose.connection.readyState===1)return mongoose
  if(connecting)return connecting
  mongoose.set('strictQuery', true)

  mongoose.connection.on('connected', () => logger.info('MongoDB connected'))
  mongoose.connection.on('error', (err) => logger.error('MongoDB connection error', { errorCategory: errorCategory(err) }))
  mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'))

  connecting=(async()=>{
  try {
    await mongoose.connect(env.mongodbUri, {
      ...mongoPoolOptions(),
      autoIndex: options.autoIndex ?? !env.isProd,
      serverSelectionTimeoutMS: 10000,
    })
    return mongoose
  } catch (err) {
    logger.error('Failed to connect to MongoDB', { errorCategory: errorCategory(err) })
    throw err
  } finally {
    connecting=undefined
  }
  })()
  return connecting
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect()
}

export async function gracefulShutdown(signal: string): Promise<void> {
  logger.info(`Received ${signal}, shutting down gracefully`)
  await disconnectDatabase()
  process.exit(0)
}
