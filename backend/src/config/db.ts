import mongoose from 'mongoose'
import { env } from './env'
import { logger } from '../utils/logger'
import { errorCategory } from '../utils/error-category'

let isConnecting = false

export async function connectDatabase(options: { autoIndex?: boolean } = {}): Promise<typeof mongoose> {
  mongoose.set('strictQuery', true)

  mongoose.connection.on('connected', () => logger.info('MongoDB connected'))
  mongoose.connection.on('error', (err) => logger.error('MongoDB connection error', { errorCategory: errorCategory(err) }))
  mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'))

  if (isConnecting) return mongoose
  isConnecting = true

  try {
    await mongoose.connect(env.mongodbUri, {
      autoIndex: options.autoIndex ?? !env.isProd,
      serverSelectionTimeoutMS: 10000,
    })
    return mongoose
  } catch (err) {
    logger.error('Failed to connect to MongoDB', { errorCategory: errorCategory(err) })
    throw err
  } finally {
    isConnecting = false
  }
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect()
}

export async function gracefulShutdown(signal: string): Promise<void> {
  logger.info(`Received ${signal}, shutting down gracefully`)
  await disconnectDatabase()
  process.exit(0)
}
