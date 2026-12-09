# Phase 12 — production voice hardening and release runbook

Scope: Phase 11 voice stack, Class 1/2 Level 1 approved activities only. No new curriculum publication or change to Qwen, Sarvam, Azure, MongoDB, teaching validation, or signed playback receipts.

## Preflight and topology

Use the already-reviewed integrated commits of both repositories, not a moving branch. Record the exact Node, client and AI commit IDs, lockfile hashes, deployed build IDs, environment flag names/values (never secret values), and previous known-good artifact IDs in a restricted release record. Install frozen Node/client dependencies, review and freeze the optional SDK lockfile, pin a supported Node/Python runtime, and run dependency and secret scans. No keys in browser bundles. Keep MongoDB credentials least-privilege and review existing indexes, backup retention and restore on isolated data. No seeding, schema migration or destructive database action is part of this release.

One Node instance and one Uvicorn worker per approved local voice deployment; tickets/prefetch/provider queues are process-local. Bind Python to 127.0.0.1:8002 and Ollama to loopback 11434; firewall both from the public network. HTTPS/WSS ingress to Node only; verify exact HTTPS CORS origins, no wildcard, header size/body/rate limits and WebSocket upgrade handling. Configure trusted reverse proxy/client IP only for the actual ingress topology; never trust arbitrary forwarded headers. Do not expose the Python bridge, health internals or administrative ports to the internet. Use a process supervisor with restart/backoff and a stop grace period of at least 30 seconds. Verify runtime secrets, TLS, storage and provider quotas independently.

After the preceding voice flags are enabled and staging has passed:
- Node: TALKORA_PRODUCTION_VOICE_GUARD=true, TALKORA_VOICE_CAPACITY_ENABLED=true, SPEECH_PROVIDER=sarvam, SARVAM_STT_MODEL=saaras:v4, TALKORA_CLASS1_QWEN_PILOT=true, CLASS2_SHARED_BRAIN_ENABLED=true, CLASS2_LOCAL_QWEN_ENABLED=false. Use the existing distinct strong JWT and bridge secrets (32+ characters), MongoDB URI, Azure and Sarvam keys. Keep the local Class 1 AI URL on port 8002. Production draft-real-voice stays disabled.
- Python: TALKORA_PRODUCTION_VOICE_GUARD=true, TALKORA_QWEN_ADMISSION_ENABLED=true, OLLAMA_MODEL=talkora-qwen:16k, OLLAMA_URL=http://127.0.0.1:11434, TALKORA_ENABLE_EXPERIMENTAL_CHAT=false; same bridge key as Node. Guard checks configuration; readiness verifies loaded alias, not model digest or teaching quality. Existing curriculum approval still governs access.

Node additionally bounds recorded Sarvam fallback, starting at TALKORA_SARVAM_REST_MAX_ACTIVE=4, TALKORA_SARVAM_REST_MAX_QUEUED=4, TALKORA_SARVAM_REST_QUEUE_WAIT_MS=250. Existing realtime STT and Azure limits stay independent. These are provider admission limits, not verified student capacity or a global HTTP memory bound. Node retains legacy deployments when the guard is off; the release must explicitly enable the guard.

## Health and failure recovery

| Probe | Meaning |
|---|---|
| GET /health/live | Node HTTP process answers. |
| GET /health/ready | MongoDB driver connected and not draining; does not prove a DB write. |
| GET /health/voice-ready | Core ready plus recent successful private brain readiness. |
| GET /v1/brain/ready on local 8002 | Authenticated; checks loaded Ollama alias via /api/ps, does not generate. |

Legacy /health is not a readiness gate. Node probes the local bridge every five seconds with a three-second deadline, coalesces overlapping probes and rejects stale readiness after 15 seconds. Python caches the loaded-model probe for two seconds; guarded startup runs a recovery loop with bounded warm-up and backoff up to 60 seconds. Existing Qwen admission prevents warm-up from joining a busy live queue. Readiness is intentionally not an Azure/Sarvam credential or real speech test. Configure alerting externally: core/voice not ready, sustained 5xx/429 and queue rejection, memory/GPU headroom, p95 regression, actual failed playback and abnormal restarts. Keep alerts and logs access-controlled, aggregate only; avoid student identifiers, transcripts, tokens and audio. No monitoring vendor or external alerting is provisioned here.

On SIGTERM/SIGINT Node marks unready, closes realtime sockets, drains HTTP up to 15 seconds, clears transient audio handoffs and Azure pool, then disconnects MongoDB; hard exit deadline 25 seconds. Existing realtime turns may disconnect and retry; do not assume zero-downtime. Verify the process supervisor restarts a failed process. Preserve the old known-good version until acceptance.

## Release and rollback

1. Integrate both repositories with current main; require full CI, reviewed dependency audit and signed-off security/configuration review. Verify staged builds and health probes using isolated authorized test accounts.
2. Perform supervised outage tests: stop/restart local Ollama and Python, simulate Mongo disconnect, Azure/Sarvam unavailability, provider throttles, browser disconnect and process termination during playback. Verify unavailable/error states are honest, no unvalidated progress, no cross-account audio, and recovery resumes without exposing keys. Check correct 503/200 transitions and no secret in logs.
3. Validate baseline versus candidate end-to-end latency, clipping/retry rate, concurrency, actual teacher animation, language quality and educator acceptance. The 1.5-second p95 and 200ms interruption targets are not yet measured guarantees.
4. Release only to an explicitly approved limited cohort, with monitoring and a written human stop/go decision. No unapproved lesson becomes accessible. Expand only after observing stable approved traffic and acceptable error rates.
5. If regressions occur, stop expansion, disable the new optional frontend flags and rebuild the previous client artifact; disable optional backend voice flags together in dependency order (acoustic/face/adaptive client, progressive support, early handoff, persistent TTS, realtime STT). Keep security guard and capacity controls on if supported by the rollback artifacts. If a compatible flag rollback is insufficient, drain and redeploy the recorded matching known-good Node/client/AI artifacts and matching environment configuration; use the existing schema. Verify readiness and one authorized synthetic lesson with signed completion. Never restore an old database snapshot over current student progress as routine rollback. Use separately authorized, tested recovery procedures for actual data loss. Rollback does not run itself; operator must approve and execute it.

Production release is blocked until integrated CI and real environment acceptance pass. No infrastructure deployment, secret rotation, backup verification, external uptime monitoring or rollback drill has been executed by this PR.
