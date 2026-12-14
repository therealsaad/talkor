# Guided Classroom pilot — Hello and Me
The 95 authored teaching steps use the reviewed v4-guided-draft Priya media in its existing versioned S3 prefix. This is not an automatic publication of a draft. The existing published Hello lesson remains the default; KG, accounts, curriculum and prior practice remain unchanged.

## Local supervised pilot
After code review and green CI, use a test Class 1 student with access to the published Hello release. Set the following in the backend terminal (never commit secrets):
```powershell
$env:TALKORA_GUIDED_PILOT_ENABLED='YES'
$env:TALKORA_GUIDED_PILOT_STUDENT_IDS='<test student MongoDB _id>'
$env:TALKORA_GUIDED_PILOT_REVIEW_HASH='<reviewHash from verified narration batch>'
pnpm exec tsx -r dotenv/config src/scripts/check-guided-classroom.ts
pnpm dev
```
The server verifies the exact ordered S3 metadata batch against that hash and checks each fetched WAV's actual SHA-256 before returning it. Review hash is integrity evidence, not a human pedagogical sign-off. Use an explicitly reviewed batch and permission to run the pilot. No new upload or database migration is required. The pilot writes a separate revision-scoped cursor only when a step is acknowledged; the prior 16-session practice stays intact.

To enable contextual action selection, deploy the matching private Python guided coach endpoint on local port 8002 and configure the existing matching service key of at least 32 characters. Set TALKORA_GUIDED_QWEN_ENABLED=true in BOTH processes. The Qwen model sees authored prompt, target goals, observed category and support language, not the learner transcript. It may select only approved actions. Node alone decides whether evidence meets the current target; this is not a general semantic or pronunciation assessment. On timeout/error, Julie uses authored feedback. To check actual local Qwen without student speech or paid speech synthesis, run `pnpm exec tsx -r dotenv/config src/scripts/check-guided-classroom.ts --qwen` before starting Node. It uses the existing shared service key without printing it.

## Acceptance
- Sign in with allowlisted test student and see 1/95 or the persisted next step.
- Play the initial teaching/model steps without microphone capture; on the first practice prompt, listen automatically after audio ends.
- Try silence, unrelated answer, Hindi, Marathi, and Hinglish; confirm patient support and bounded retry. Independent recall must not show answer labels or modeled answers.
- Pause mid-audio, sign out, switch tabs, reload, reconnect and resume. Interrupted steps must not advance; completed steps resume at the next step. A client onended receipt is an acknowledgement, not proof of listening.
- Verify concurrent or stale acknowledgements cannot advance twice and a wrong media hash fails closed.
- Test desktop and real phone landscape, including native fullscreen restrictions, first-tap browser permission, no echo during Julie speech.
- Run the entire 95-step sequence and validate progress plus latency on a real microphone. Confirm other students and KG still use existing flows.
Disable the pilot flag to return to the existing published lesson without deleting guided progress. Do not enable broadly until CI, educator/media review and live acceptance pass.

## Remaining small release tasks
| Task | Implementation / gate |
|---|---|
| 1. Activate one authorized test account | Local pilot flags and read-only readiness command; confirm 95-step view |
| 2. Verify Qwen | Private AI endpoint and live categorical action preflight |
| 3. Reduce transition latency | Bounded read-only prefetch of the next approved Priya WAV; existing cache; verify latency with real S3 |
| 4. Verify exact resume | Client waits for server cursor; synthetic browser pause/reload test and signed receipt regressions |
| 5. Validate teaching and multilingual audio | Full real-device 95-step walkthrough with school reviewer, assess all 58 prompts, Hindi/Marathi/Hinglish support, and review pronunciation |
| 6. Measure response latency | Record browser end-of-speech to audible response, including STT, Qwen, TTS and playback; no transcripts in logs |
| 7. Natural interruptions | Separate acoustic barge-in design, echo and device acceptance; current guided flow is intentionally turn-taking with mic closed during teacher audio |
| 8. Completion and school release | Validate teacher-facing evidence, release review, permissions, scoped rollout and rollback before any broader publication |
The pilot reads existing media; no further generation or upload needed. The preflight makes no learning progress changes, and checks current WAV bytes plus the 95-entry reviewed S3 manifest (not a new full byte-by-byte verification of all 95 clips). CI uses synthetic audio and mocked provider responses; real school acceptance is separate. Do not mark the level production-ready from a passing source test or provider-only smoke test.

## Natural conversational teaching (supervised opt-in)
Deploy the companion private AI guided-conversation endpoint and set both flags in BOTH Python and Node terminals:
```powershell
$env:TALKORA_GUIDED_QWEN_ENABLED='true'
$env:TALKORA_GUIDED_CONVERSATION_ENABLED='true'
```
Use the existing shared service key and configured single pilot student. Restart both services. For each recognized speaking turn, Node requests Qwen feedback. Ordinary practice sends a bounded current utterance and canonical prompt; independent assessment and filtered personal speech send only a categorical observation and a generic encouragement instruction. No identity, raw audio, previous transcript history or grading targets are sent. Obvious identifiers and sensitive/instruction-like inputs are filtered, but this is not comprehensive privacy or content moderation. Do not enable for unsupervised children or broad school release without consent, educator review, privacy/security review and robust safety testing.
The model's short validated reply is combined with the current authored prompt or multilingual cue and spoken using existing Azure. Invalid/slow/unavailable output falls back to authored coaching (including a respectful salaam greeting if recognized). A generated reply can never grant progress; independent recall accepts only restricted encouragement or authored feedback. Existing English S3 narration is unchanged. No new audio uploads or database changes.
Acceptance: at the Hello speaking turn, say Assalamualaikum, listen for Wa Alaikum Assalam and the current English cue. Inspect the /guided/turn response teachingSource QWEN_CONVERSATION (a greeting fallback is AUTHORED). Say a simple unexpected lesson question in English, Hindi or Marathi; verify natural audio and unchanged cursor. Say the expected English answer and verify progress only after feedback playback. Test bad/unsafe output, timeout, pause and independent recall. This is single-turn context, not persistent multi-turn memory or unrestricted chatbot; Hinglish uses the existing language detector, not a separate voice. Latency and live inference are unverified until tested on the local hardware.

## Automatic voice switching and hands-free conversation
The guided pilot's spoken language follows the latest recognized utterance, not the UI locale. English, Hindi and Marathi can switch in both directions. Silence keeps the preceding language. The settings selector only chooses the starting language; the live Auto indicator shows the current spoken language. English curriculum narration stays in reviewed English. Accepted answers receive Qwen acknowledgement and only then can the deterministic server grant a signed receipt. Every recognized attempt gets a response; unsafe/personal input and independent assessment use categorical, restricted feedback rather than sending the raw words. Failed model requests fall back to reviewed speech. The private AI bridge must support the new mode field.
The browser reuses the unlocked audio element and automatically listens after each teacher response. Browser permission and autoplay rules may require a first tap. Three consecutive silent attempts or twelve attempts at the same step trigger a supervised pause rather than unbounded microphone/provider usage. Pausing, hiding the tab, or signing out stops microphone capture. This is turn-taking, not acoustic barge-in. Test English to Hindi to Marathi to English without touching settings; test repeated wrong answers, correct answer acknowledgement, privacy, silence, and pause/reload. Real device and provider acceptance remain required.

## KG Level 1 reuse audit (Class 1 only)
Reference implementation inspected: `client/features/lessons/grades/kg/level-01/LevelExperience.tsx`, `backend/src/controllers/kg-alphabet.controller.ts`, `backend/src/services/kg-qwen-feedback.service.ts`, `backend/src/teaching/kg-teaching-turn.ts`, `backend/src/services/kg-feedback-audio.service.ts`, `docs/kg-multilingual-teaching-2026-11-04.md` and `docs/sprint3-2-kg-voice-reliability.md`. KG1 uses MediaRecorder/VAD, cancellation-safe permission, fixed S3 media, Sarvam STT, rule-first translation and grading, bounded Qwen, native/English Azure SSML, frozen feedback/retry, signed audio receipts, MongoDB progress, Framer Motion/animated Julie, ambience, reward and browser timing. It does NOT call Qwen for every answer. Class 1 deliberately keeps the user's every-recognized-turn Qwen goal and immediate language switching instead of KG's two-turn language hysteresis.
Implemented here: exact in-scope translation recognition with English bridge (no English credit), Qwen receives current approved learning focus, short-answer evidence patterns instead of incidental token matching, false-praise rejection, protected name/assessment observations, cancellation-safe mic, audio byte validation and privacy-bounded timing. In a supervised local terminal set `$env:TALKORA_GUIDED_TURN_TIMING='true'`; server log 'Class1 guided turn timing' reports STT, LLM, TTS and total without utterances or identity. Add `?latency=1` to the actual student lesson URL and download the browser timing report before leaving; audioPlaying is a browser event, not physical acoustic certification. No fresh S3 generation, no KG changes. Native vocabulary variants require educator review.
Remaining: provider-integrated browser/device test, reliable recognition on children's voices, safe replay of pending feedback across network/page failures, session-scoped semantic context without raw personal history, validated clause streaming, acoustic barge-in with explicit consent, facial/lip-sync refinement and supervised safety/release tests. Do not declare production ready from CI or isolated provider tests.
