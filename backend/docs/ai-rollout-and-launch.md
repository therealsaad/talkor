# AI teacher rollout and launch gates (Phases 8.13–13)

The core contract remains Qwen-first scoped semantic validation, conservative
reviewed rule fallback, Sarvam speech-to-text and Priya Azure voice. No KG
content or student progression changes. The lesson UI stays in the existing
grade/level folders. Children’s names remain local and audio/transcripts are
not model-validation payloads.

## 8.13–8.14 — acceptance and authored coverage

Both guided Class 1 lessons are accounted for: 58 Hello and Me tasks (48
model scopes and 10 local-only), 76 Colours tasks (all 76 model scopes).
Class 2 Greetings and My Home remain staff-only (30 scopes). Other non-KG
roadmap levels require authored, reviewed curriculum and adapters; placeholders
are not integration. Student release is not implied.

Update both repositories and restart services. Keep existing shared service
authentication, Qwen model, provider and release settings. In both processes
enable TALKORA_COLOURS_LESSON_WIDE_ENABLED=true, alongside the earlier Hello,
recall, staff and universal semantic flags. In Node set shadow mode and
TALKORA_SEMANTIC_LIVE_CHECK=YES, and enable the negative probe flag in both
processes for synthetic checks only. Run:

    pnpm run check:semantic:all

The authenticated preflight compares configured model and canonical hashes of
all four registries before inference. The suite requires actual responses
for 247 model checks (95 original/expanded, 80 Hello, 72 Colours), plus 87
local checks. Model negatives must return retry; wrong verdicts, unavailable
responses and fallback are not passes. No claim of classroom accuracy follows
from the synthetic checks. Remove negative-probe opt-in after testing.

## 8.15.2 — targeted calibration and release evidence

The two calibrated Class 1 scopes and the reviewed Hello step 64 picture context use concise scoped policies; other prompts
retain their 8.15.1 payloads (including the isolated garden correction).
The combined acceptance and launch preflights require
semantic-answer-policy-8.16.4 (the current policy). The combined suite checks it again after the
last inference, reports both checks, and fails if either is unsuccessful.
Update both repositories and restart the brain before running the full suite.
The 334-case mocked CI check verifies the runner and fallback contract only.
On the intended real model, require actual passes for all 334 existing cases and six additional composed-picture cases before a
separate educator-approved, previously authorized student pilot in approve
mode. Confirm Qwen match/retry provenance, signed ACK progression and normal
fallback in that pilot; do not expand school rollout permissions or publish
from this test. Keep shadow mode until the gate is satisfied.

## 8.16 — classroom recall repair

The Hello picture-vocabulary scope accepts a closed grammar of reviewed nouns,
pronouns and sentence frames. New compositions require a genuine Qwen match;
the backend does not approve unfamiliar expressions when Qwen is unavailable.
No free-form transcript, child identity, arbitrary name or unrelated phrase is
sent. All original 334 checks retain their existing criteria; the six new
synthetic model cases (including Devanagari phonetic English) must also pass.
Enable TALKORA_GUIDED_TURN_TIMING=true to distinguish pre-filtering, reviewed
partials, model requests, model verdicts and service fallback without logging
the transcript. Independent recall repeats the original question, never the
model answer. Student release remains separately gated.

## 9–11 — real-time and educational evidence

Colours now passes cancellation to STT, reports STT/semantic/feedback/TTS
timings and supports opt-in TALKORA_GUIDED_FAST_RECALL_FEEDBACK=true to avoid a
second model call **only** after an actual semantic verdict on independent
recall. The reply is a neutral authored localized acknowledgment; progress is
unchanged. Benchmark before enabling. Continuous audio streaming and natural
barge-in still need end-to-end tests on each actual lesson and microphone.

Consent-scoped guided evidence reports how many acknowledged speaking scopes
have a registered validator. These counts are not model provenance, accuracy,
pronunciation or mastery. Existing spaced revision and memory authorizations
are unchanged. School administrators can inspect static curriculum coverage
in Learning Intelligence independently of the existing student evidence.

## 12–13 — production gates

Run pnpm run check:ai:launch against the intended production environment. It checks only configured technical prerequisites, live readiness and registry/model parity, and never grants release. The production voice guard requires the canonical qwen3:4b-instruct model with a 16,384-token context. Set TALKORA_QWEN_EXPECTED_MODEL=qwen3:4b-instruct and OLLAMA_MODEL=qwen3:4b-instruct; do not bypass the guard.

The capability preflight is not a readiness grant and is not public inference.
Keep the brain private, require matching service credentials, keep Ollama's
approved local origin and never expose an unauthenticated model endpoint.
Use current approved provider keys, reviewed narration/media, per-school
release and student consent, shared rate limits, measured capacity, voice
rehearsal, signed playback ACK and existing publishing gates. Cloud hosting
and public release require actual compatible model capacity, separate
environment verification, educator approval and successful authenticated
journey tests; do not set approve mode on the basis of CI or a static report.


## Phase 12 — cloud deployment preparation

Reuse the existing MongoDB Atlas database and S3 bucket. Never re-seed production,
replace the bucket, upload credentials to Git, or grant public access to student
evidence. Keep all provider credentials in backend service variables only.

- Vercel: use Next.js framework, repo root directory `client`, include source
  files outside root (reviewed shared curriculum imports), Node 22,
  and `NEXT_PUBLIC_API_URL=https://<verified-backend>/api`. No secret is public.
- Railway or another long-running Node host: set root directory `backend`,
  build the supplied Dockerfile, listen on the platform PORT, and use
  `/health/ready` for core service readiness. Keep existing Mongo, S3, Azure,
  Sarvam, JWT and bridge credentials. `/health/voice-ready` is a separate
  voice dependency check; do not use liveness as a model certification.
- Qwen: run the separate private brain repository's `python -m server.launch`
  on the existing Windows installation or its protected GPU host. Use one
  ASGI worker per model runner with the canonical qwen3:4b-instruct and 16384
  context. Never publish Ollama 11434. Use approved private networking or
  secure TLS ingress restricted to the backend. Set the exact server-owned
  `TALKORA_CLASS1_AI_URL` and the same bridge key. Nonlocal guarded deployment
  requires `TALKORA_BRAIN_REMOTE_APPROVED=YES`; private Railway/Kubernetes HTTP
  also requires `TALKORA_PRIVATE_SERVICE_HTTP=YES`. A colocated loopback
  requires `TALKORA_BRAIN_COLOCATED=YES`. Do not point a hosted backend at the
  Windows machine's localhost address.
- Run `pnpm run check:cloud:config` with the real deployment variables.
  It reports checks only, not credential values, and does not call providers.
  Then opt in to `TALKORA_CLOUD_DEPLOYMENT_GUARD=YES` along with the existing
  production voice guard; `pnpm run check:ai:launch` verifies the authenticated
  readiness and semantic capability registry. Run existing reviewed S3 checks
  separately with the configured bucket; preflight presence is not an object
  integrity or permissions test. Do not execute seed/index migrations
  automatically; back up and review existing data/indexes first.

Current production deployment contract is one backend replica and one admitted
Qwen request per runner by default. Mongo-backed rate limits and durable
progress work across processes, but process-local WebSocket/stream handoffs and
GPU admission require measured session affinity or an explicit distributed
implementation before raising replica counts. Keep
`TALKORA_EXPECTED_BACKEND_REPLICAS=1`; it is an operator declaration, not
autoscaling or independent replica attestation. Use authorized synthetic staging
accounts and existing tools/load/README.md before expanding concurrency.
Inspect ingress and verify rate-limit/IP behavior on the specific reverse proxy.
No load test may use actual students or bypass publication gates.

Rollback: retain the prior tested image/commit and the same original
database/bucket/secret values. Revert the application deployment (not DB
progress, media or secrets), check /health/ready and /health/voice-ready,
verify authenticated lesson access and signed ACK against approved synthetic
accounts, and disable newly enabled pilot flags if needed. Do not destroy
existing services or widen consent to make a health check pass.


### Shared reviewed curriculum extension (8.16.4)

The two repositories must carry identical `semantic-curriculum-reviewed.json` / `semantic_curriculum_reviewed.json` rows. The authenticated capability handshake now fingerprints this fifth registry. Class 2 Level 3 (Toys and Play) adds ten authored model-sentence practice scopes using the existing Class 2 staff flag. Its pronunciation and independent speaking tasks are excluded from model scoring. The shared teaching contract accepts only categorical observations in staff extensions, never learner identity or raw speech. No publication or progress receipt is granted by registration.

Run `pnpm check:semantic:reviewed` in the backend after starting both services with the established shadow-mode synthetic staff/negative-probe flags. The combined `pnpm check:semantic:all` retains every previous suite and additionally requires this extension. Fallback is not proof of model inference. A successful synthetic run is not student-release certification.

The roadmap contains 100 non-KG addresses. Five now have registered semantic scopes (two guided, three staff); the remaining 95 must be individually authored, reviewed, registered and certified. The catalog and empty design drafts are not release evidence. Keep all existing learner authorization, consent, signed progress and review checks.
