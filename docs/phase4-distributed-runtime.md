# Phase 4 — distributed runtime
## Implementation and scope
1. Node and the real Python server.main use Redis admission, shared rolling provider request limits and bounded inference queues. Local Qwen admission remains as a per-worker GPU safety limit. No plaintext learner data or model prompt is queued.
2. Shared student/school turn leases and encrypted one-use websocket, recognition and optional progressive-reply tickets have short TTLs and server-side reauthorization. MongoDB holds the durable student/session/cursor/history; Redis is not a second student database.
3. Mongo progress transaction mode wraps ensureProgress, submitAttempt and completeSpeakingLevel with majority writes and rollback. Startup verifies replica-set topology and required unique indexes read-only. Existing guided cursor CAS/receipts remain. No database migration or index drop is performed. Other independent writers and all KG routes require regression/reconciliation before activation.
4. Backend starts only after Redis check when enabled, health goes unavailable on Redis loss, shutdown drains HTTP, websockets and Redis connection. Python shutdown closes its pool. Mongo connection pool limits and wait deadlines configurable. Review-manifest cache is keyed by S3 bucket and exact review hash, rehashes manifest and preserves current consent and byte verification. No personal audio cache added.
5. Existing process-local validated/progressive audio handoffs, actual provider cloud student-release restrictions and single-replica production guard remain. Do not change replica count until cross-replica cancellation, Mongo write coverage, Redis failover/restart and hosted classroom certification pass.

## Local Windows
Install Docker Desktop if not already installed; run from Talkor root:
```powershell
docker compose -f compose.runtime.yml up -d
docker compose -f compose.runtime.yml ps
```
Backend `pnpm install --frozen-lockfile`; Python brain `pip install -r requirements.txt`.
Both service-local .env: `REDIS_URL=redis://127.0.0.1:6379/0`, `TALKORA_RUNTIME_NAMESPACE=talkora:local`, `TALKORA_DISTRIBUTED_RUNTIME_ENABLED=true`. Backend optionally enable `TALKORA_DISTRIBUTED_HANDOFFS_ENABLED=true` with a dedicated 32-byte base64 key generated locally (`node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`); never commit keys. Keep `TALKORA_ATOMIC_PROGRESS_ENABLED=false` for standalone Mongo; enable only after replica-set synthetic regression. No installation necessary if flags are disabled. Do not reuse production Redis from local development.

## Hosted rollout
Provision one authenticated Redis service reachable on a private network by both working Railway services (or a TLS endpoint where projects differ); use separate namespaces/environments and rotate dedicated handoff key. Redis noeviction and monitored capacity, TTL-only data; no public unauthenticated access. Never set REDIS_URL in Vercel NEXT_PUBLIC variables. Keep canonical MongoDB URI/database and S3 unchanged. Set provider quota and active limits against purchased measured capacity, not examples. Redis outages fail closed; on restart or failover, drain provider traffic and wait for old leases/provider deadline before restoring. Validate staging, one replica, then two replicas with synthetic load and no raw student data. Require live latency, cancellation, progress idempotency, queue expiry, memory/CPU, provider privacy and quotas, index/explain checks using anonymized aggregate metrics. Roll back by draining traffic and restoring prior flags/code; never flush a production Redis or drop Mongo indexes.
