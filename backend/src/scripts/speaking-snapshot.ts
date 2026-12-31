import { createHash } from 'node:crypto'
import type { Connection } from 'mongoose'

type Target = {
  database: string
  srvHost?: string
  replicaSet?: string
  members?: readonly string[]
  host: string
  port: number
}

export async function speakingTarget(connection: Connection): Promise<Target> {
  if (!connection.db) throw Error('Missing release connection')
  const hello = await connection.db.admin().command({ hello: 1 })
  return {
    database: connection.name,
    srvHost: connection.getClient().options.srvHost,
    replicaSet: hello.setName,
    members: hello.hosts,
    host: connection.host,
    port: connection.port,
  }
}

export function speakingSnapshot(target: Target, scope: string, ...content: (readonly unknown[])[]) {
  // Mongoose's connection.host can be any member selected during discovery.
  const cluster = target.srvHost
    ? ['srv', target.srvHost.toLowerCase()]
    : target.replicaSet && target.members?.length
      ? ['replica', [...target.members].sort()]
      : ['server', target.host, target.port]
  const identity = [cluster, target.replicaSet ?? null, target.database]
  return createHash('sha256').update(JSON.stringify([identity, scope, ...content])).digest('hex')
}
