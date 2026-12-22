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

The two calibrated Class 1 scopes use the concise policy; all other prompts
retain their 8.15.1 payloads (including the isolated garden correction).
The combined acceptance and launch preflights require
semantic-answer-policy-8.16.2 (the current policy). The combined suite checks it again after the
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
