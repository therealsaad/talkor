import { createHash } from 'node:crypto'

type Target = {
  database: string
  srvHost?: string
  replicaSet?: string
  members?: readonly string[]
  host: string
  port: number
}

export function speakingSnapshot(target: Target, scope: string, parents: readonly unknown[],
  levels: readonly unknown[], lessons: readonly unknown[], plan: readonly unknown[]) {
  // Mongoose's connection.host can be any member selected during discovery.
  const cluster = target.srvHost
    ? ['srv', target.srvHost.toLowerCase()]
    : target.replicaSet && target.members?.length
      ? ['replica', [...target.members].sort()]
      : ['server', target.host, target.port]
  const identity = [cluster, target.replicaSet ?? null, target.database]
  return createHash('sha256').update(JSON.stringify([identity, scope, parents, levels, lessons, plan])).digest('hex')
}
