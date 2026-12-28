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

## Distributed realtime ticket and receipt state — OFF by default

A second opt-in flag moves one-use realtime tickets, signed recognition receipts and guided/review/Colours progressive reply tickets into the same Redis service:

```env
TALKORA_DISTRIBUTED_VOICE_ADMISSION_ENABLED=false
TALKORA_DISTRIBUTED_REALTIME_STATE_ENABLED=false
TALKORA_REDIS_STATE_ENCRYPTION_KEY=
```

When enabled, realtime state requires distributed voice admission and a canonical base64-encoded 32-byte AES-256-GCM key shared by every Node replica. Redis stores only AES-GCM ciphertext and HMAC-derived lookup keys; bearer JWTs, student identifiers, prompts and transcripts are never stored in plaintext. Receipt lookup keys are additionally bound to the SHA-256 scope of activity, step, authorization and prompt ticket. A wrong scope derives a different key and cannot consume the legitimate receipt.

Realtime tickets retain a 12-second Redis TTL; recognition receipts and progressive reply tickets retain a 15-second TTL. Lua GET+DEL makes consume atomic across replicas. A token is one-use even when two replicas try to consume it at the same time. A keyed scope index permits only one active receipt/reply capability per exact scope: issuing a replacement atomically invalidates the previous reference, and consuming atomically removes both payload and scope index. Progressive reply payloads contain only bounded teacher text, language and optional English return text; they are encrypted at rest in Redis and bound to the exact activity, step, authorization and prompt ticket. If Redis is unavailable, realtime ticket acceptance fails closed, recognition receipt lookup returns to the existing REST STT recovery path, and progressive-reply creation falls back to ordinary buffered Azure audio rather than creating a process-local ticket. The flag remains OFF by default.

**Key handling:** generate one cryptographically random 32-byte value (for example `openssl rand -base64 32`) per environment. Supply the exact same canonical 44-character base64 value to every Node replica through the secret manager; never place it in source control, browser config or logs. Use different keys for staging and production. For rotation, stop issuing new realtime tickets, drain all active realtime sockets and receipt writes, wait until the 12-second ticket and 15-second receipt TTL windows have elapsed, deploy the new key consistently to every replica, then restore ingress. A rolling key change while old receipts are still in flight makes them unreadable.

**The separate Class 2 progressive audio/viseme stream handoff and its cancellation state remain process-local.** Multi-replica release is therefore rejected whenever `TALKORA_PROGRESSIVE_SUPPORT_ENABLED` is enabled. Guided, review and Colours progressive reply tickets now use the encrypted Redis state store when distributed realtime state is enabled; they retain the existing single-process store when that flag is OFF.

The less advanced `validatedAudioHandoff` is a best-effort 15-second prefetch cache for a previously saved Class 2 teacher reply. It is skipped when more than one backend replica is expected; the playback request then synthesizes from the authenticated saved turn on whichever worker receives it. A cache miss in single-replica mode follows the same fallback. This is an audio latency optimization, not learner state or progress evidence.

## Remaining worker-local state inventory

- Realtime `tickets` Map is used only when distributed realtime state is OFF. In distributed mode, ticket payloads are encrypted in Redis and consumed atomically.
- Realtime `activeStudents` Set remains a per-worker socket backstop. When distributed admission is ON, the Redis lease is authoritative for global active capacity, per-school capacity and one active lease per student; the local set can only impose an additional conservative per-process cap.
- `GuidedTurnAdmission`'s student/school Maps are used only by the single-process fallback. The distributed path delegates admission and release to Redis.
- Recognition-receipt and progressive-reply Maps are the OFF-mode compatibility stores. In shared-state mode both use encrypted scope-keyed Redis records with one-use replacement/consume.
- `validatedAudioHandoff` is a 15-second best-effort prefetch cache for a saved Class 2 teacher reply. It is used only when one replica is expected; with multiple replicas, prefetch is skipped and the receiving worker synthesizes from the authenticated saved turn. A cache miss on a single replica follows the same buffered synthesis fallback.
- Static narration/audio caches and reviewed-media digest caches are process-local performance caches; a cache miss reloads or regenerates the immutable asset and does not change authorization, progress or session state.
- The Class 2 progressive audio/viseme stream and cancellation Maps are the remaining correctness-sensitive worker-local handoff. Keep that feature OFF for multi-replica deployments until it has a shared streaming transport.

Redis admission plus shared tickets/receipts/reply handoffs does not by itself certify multi-replica classroom capacity or production release.

## MongoDB transactional learner progress

The existing shared MongoDB rate-limit store remains in place. This Phase 4 increment also makes the canonical learner activity write transactionally consistent:

- An activity attempt insert, progress aggregate update, completion events, mistake upsert/resolution, demonstrated-vocabulary memory and achievement progress/unlock writes share one Mongo transaction.
- Concurrent activity submissions for one learner serialize through Mongo write-conflict retry; attempt-number unique-index collisions are retried after rereading committed state.
- Replaying the same `idempotencyKey` returns the committed attempt without awarding XP or re-emitting completion events.
- The separate speaking-level completion and XP/unlock path uses the same transactional pattern.
- Production startup runs MongoDB `hello` topology preflight and refuses a standalone Mongo server. Replica sets and `mongos` are required so production can never silently drop to a non-atomic read/modify/save path.
- Local/test standalone Mongo remains a compatibility-only fallback; the new concurrency tests use an in-memory single-node replica set and real transaction support.

The new integration cases cover concurrent completion of different activities, concurrent attempts against the same activity/attempt-number index, and concurrent replay of a single idempotency key. Pool sizing is intentionally unchanged until the deployed Mongo tier, connection budget and replica count are measured. No index migration or production database operation is part of this PR.

## Acceptance tests

The Phase 4 Node workflow uses an isolated Redis 7.4 service and two independent client connections to test:
- global active voice capacity across clients;
- per-school capacity and duplicate-student protection;
- idempotent release and capacity recovery;
- lease renewal beyond the initial TTL;
- encrypted ticket/receipt payloads, scope-bound lookup and atomic one-use consume;
- fail-closed behavior when Redis or required encryption configuration is unavailable;
- backend TypeScript build and existing guided-turn/realtime protocol contracts.

The same workflow starts a one-node Mongo replica set and verifies transactional learner progress under concurrent requests:
- two different activity completions update one Progress document without lost writes;
- two submissions for one activity receive distinct attempt numbers after retry;
- concurrent replay of one idempotency key commits one attempt, XP award and completion event;
- production topology preflight detects replica-set support.

The AI repository has corresponding Redis integration tests for global Qwen queue order, wait limits, cancellation, worker lease expiry and stale lease renewal.

These checks do not certify production Redis durability, failover, network topology, scale limits, classroom experience or provider performance.

## Remaining Phase 4 work

1. Move the separate validated Class 2 progressive audio/viseme handoff buffers and cancellation coordination to shared state, or keep `TALKORA_PROGRESSIVE_SUPPORT_ENABLED` single-replica as the current release guard requires.
2. Keep the above map/set inventory current as new voice paths are added; do not introduce correctness-critical process-local state in a multi-replica path.
3. Add dashboards/alerts for global active/queued/rejected/expired lease counts without student IDs or transcripts.
4. Measure MongoDB pool settings and indexes before changing them; do not increase pools until the deployed tier and replica connection budget are known.
5. Provision Redis with approved TLS/ACLs, environment-specific namespaces, eviction/availability policy, monitoring and a recovery drill only through a separately authorized infrastructure change.

No Redis instance is provisioned here. No live environment variables, secrets, database documents, student progress, S3 objects or deployed service were changed.
