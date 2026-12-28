import mongoose from 'mongoose'
import { env } from './env'
import { logger } from '../utils/logger'
import { errorCategory } from '../utils/error-category'
import { resolveMongoTarget } from './mongo-target'

let isConnecting = false

export async function connectDatabase(options: { autoIndex?: boolean } = {}): Promise<typeof mongoose> {
  const target = resolveMongoTarget(env.mongodbUri, env.nodeEnv, process.env.MONGODB_DATABASE)
  mongoose.set('strictQuery', true)

  mongoose.connection.on('connected', () => logger.info('MongoDB connected'))
  mongoose.connection.on('error', (err) => logger.error('MongoDB connection error', { errorCategory: errorCategory(err) }))
  mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'))

  if (isConnecting) return mongoose
  isConnecting = true

  try {
    await mongoose.connect(env.mongodbUri, {
      dbName: target.databaseName,
      // Never initialize indexes/collections implicitly on the real Atlas data,
      // even when a developer runs the backend with NODE_ENV=development.
      autoIndex: target.canonicalAtlas ? false : (options.autoIndex ?? !env.isProd),
      autoCreate: !target.canonicalAtlas,
      serverSelectionTimeoutMS: 10000,
    })
    if (mongoose.connection.name !== target.databaseName) {
      await mongoose.disconnect()
      throw new Error('Connected database did not match the verified target')
    }
    logger.info('MongoDB target verified', { database: target.databaseName, canonicalAtlas: target.canonicalAtlas })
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
