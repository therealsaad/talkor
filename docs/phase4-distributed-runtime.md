# Phase 4 — distributed runtime coordination

Status: implementation candidate on `feat/phase4-distributed-runtime-coordination`, stacked on the current Phase 3 draft. No merge, Redis provisioning, live environment change or deployment is authorized by this branch.

## What is shared today

- The Node API already uses the MongoDB-backed shared request-rate-limit store. Keep that mechanism; Redis does not replace it.
- MongoDB remains the canonical store for students, sessions, progress, mastery, activity state and history.
- The Python Qwen brain now has an optional Redis lease queue that bounds inference globally across Python workers.
- Node now has an optional Redis lease admission for guided HTTP turns and realtime speech sockets. Both paths use exactly the same configured global voice limit, per-school limit and one-active-lease-per-student rule, with hashed owner keys.
- Both implementations use expiring leases and renewal. If a worker dies, capacity recovers after lease expiry. A lease that has already expired cannot be renewed after another worker claims capacity.
- When either distributed feature flag is enabled, Redis is a startup/request dependency. Missing credentials, failed connection or lost lease must fail closed, never fall back to independent per-process counters.

## Node feature flags — OFF by default

```env
TALKORA_DISTRIBUTED_VOICE_ADMISSION_ENABLED=false
TALKORA_REDIS_URL=
TALKORA_REDIS_PRIVATE_NETWORK_APPROVED=NO
TALKORA_REDIS_VOICE_NAMESPACE=talkora:{voice}:v1
TALKORA_GUIDED_ADMISSION_LEASE_MS=30000
TALKORA_DISTRIBUTED_VOICE_MAX_ACTIVE=8
TALKORA_DISTRIBUTED_VOICE_MAX_PER_SCHOOL=4
```

When enabled, production must use `rediss://` unless the operator explicitly attests to an approved private network, and must supply a non-default environment-specific namespace. Use network ACLs and a dedicated Redis service/namespace per environment. Do not put Redis credentials in browser variables or logs.

## Still process-local

This increment does **not** migrate these short-lived records:

- Realtime websocket ticket map and one-use ticket consumption.
- Guided recognition receipt map.
- Progressive audio handoff tickets and their cancellation state.
- Any component still using an in-memory Map/Set for browser-to-backend session continuity.

Realtime issuer and upgrade must therefore still land on the same Node process. The new Redis lease prevents multiple replicas from exceeding the configured active voice limits, but it does not yet make a realtime session portable between replicas. Keep realtime and progressive features within their existing approved/single-instance constraints until the ticket/receipt migration and cross-replica tests are complete.

## Acceptance tests

The Phase 4 Node workflow uses an isolated Redis 7.4 service and two independent client connections to test:
- global active voice capacity across clients;
- per-school capacity and duplicate-student protection;
- idempotent release and capacity recovery;
- lease renewal beyond the initial TTL;
- fail-closed behavior when Redis is not ready;
- backend TypeScript build and existing guided-turn/realtime protocol tests.

The AI repository has corresponding Redis integration tests for global Qwen queue order, wait limits, cancellation, worker lease expiry and stale lease renewal.

These checks do not certify production Redis durability, failover, network topology, scale limits, classroom experience or provider performance.

## Remaining Phase 4 work

1. Move realtime one-use tickets and recognition receipts into Redis using atomic issue/consume semantics and short TTLs, with strict student/session binding.
2. Move progressive audio handoff tickets/cancellation coordination to shared state or prove they remain single-instance only.
3. Verify all admission and cache Maps/Sets in both services; classify each as request-local, worker-local or distributed.
4. Add dashboards/alerts for global active/queued/rejected/expired lease counts without student IDs or transcripts.
5. Verify atomic MongoDB progress writes and idempotency under duplicate completion and retry.
6. Measure MongoDB pool settings and indexes before changing them.
7. Provision Redis with approved TLS/ACLs, environment-specific namespaces, eviction/availability policy, monitoring and a recovery drill only through a separately authorized infrastructure change.

No Redis instance is provisioned here. No live environment variables, secrets, database documents, student progress, S3 objects or deployed service were changed.
