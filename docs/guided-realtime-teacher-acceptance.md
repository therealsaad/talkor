# Guided realtime teacher — Tasks 2.9–2.14

## Implemented scope and safety boundaries

- **2.9:** The complete Qwen reply is validated first. Eligible nonfinal teacher feedback receives a one-use, login/prompt-bound handoff to framed Azure MP3 audio. Browser MediaSource starts playing received chunks; accepted/required and independent assessment replies remain buffered. No raw Qwen tokens are spoken. This is progressive synthesis/playback, not partial Qwen token-to-speech streaming.
- **2.10:** Optional local acoustic detection uses the existing AEC-confirmed monitor only during eligible progressive feedback. Explicit in-memory opt-in and visible mic status. It cancels audio and reopens normal listening; interruption samples are discarded. No full duplex, pre-roll or speech capture while required narration or accepted feedback plays.
- **2.11:** Direct Qwen replies to classroom doubts no longer automatically repeat the same question. Multilingual teacher identity is checked against Miss Julie, with authored fallback. Vocabulary topic can survive a courtesy/identity turn in the same prompt without extending its original expiry. No unrestricted conversation history.
- **2.12:** Existing calibrated speaking.webp rig uses real Azure viseme events at the media clock, only on supported progressive replies. Rest fallback and absent/stale visemes retain original animation. Approximate 2D mouth deformation, not a new 3D avatar or verified multilingual phoneme coverage.
- **2.13:** Optional process-local guided turn admission before upload, one active request per student, default eight global and four per school. Existing shared Mongo limits and provider admission still apply. Progressive streams have bounded pending and active caps. Synthetic Qwen-only concurrency probe is bounded to 1–8 requests and 1–40 turns. This is not a production capacity result.
- **2.14:** Acceptance below must be evidenced before any broad activation. Do not fabricate approvals or use actual student data for load tests.

## Local supervised test only

After all dependent PRs pass and merge, update both repositories and restart the existing local Qwen server with its saved service key and conversation flags. In the backend terminal, configure the saved authorized pilot as before, then:

```powershell
$env:TALKORA_TEACHER_CONTRACT_V2="true"
$env:TALKORA_REALTIME_STT_ENABLED="true"
$env:TALKORA_GUIDED_REALTIME_STT_ENABLED="true"
$env:TALKORA_GUIDED_PROGRESSIVE_ENABLED="true"
$env:TALKORA_VOICE_CAPACITY_ENABLED="true"
.\scripts\start-guided-classroom.ps1
```

In the client terminal before restarting:

```powershell
$env:NEXT_PUBLIC_TALKORA_REALTIME_STT_ENABLED="true"
$env:NEXT_PUBLIC_TALKORA_PROGRESSIVE_SUPPORT_ENABLED="true"
$env:NEXT_PUBLIC_TALKORA_ACOUSTIC_BARGE_IN_ENABLED="true"
$env:NEXT_PUBLIC_TALKORA_JULIE_FACE_RIG_ENABLED="true"
pnpm dev
```

The existing Azure persistent SDK configuration must be enabled for actual viseme events; inspect the existing provider runbook rather than inserting a new voice or credentials. MP3/MediaSource support is required. Use the same authorized test PIN and confirm the /95 guided classroom. First browser permission/gesture may be required. Choose acoustic interruption in settings only for a supervised test; it defaults off. Remove individual flags and restart to roll back. No new S3 audio or KG content.

## Evidence checklist

1. Verify both repository CI runs, v2 preflight, S3 reviewed audio access and isolated student progress.
2. Run the optional existing `check-guided-classroom.ts --live-greetings` with the pilot environment (three synthetic Qwen/Azure requests; Azure may cost money).
3. Confirm actual mic-to-audible-reply in English, Hindi, Marathi, and automatic return to English. Ask greetings, teacher identity, word meaning, unrelated safe classroom questions and follow-ups. Verify QWEN_CONVERSATION versus authored fallback; check meaning and teaching relevance, not merely nonempty text.
4. Compare REST and realtime STT with matched synthetic or properly authorized supervised utterances. Record stop-to-final and failure/empty rate.
5. Compare full buffering versus progressive Azure on supported browsers. Record speech end to actual first audio, completion, dropped frames, interruption/replay, no advancement after nonfinal/partial speech, and unchanged accepted/taught receipts. Disconnect mid-stream; resume exact server step.
6. Check local acoustic monitoring with headphones first: visible mic state, echo-only playback, false triggers from classroom noise, opt-out, pause, hidden page, sign-out and microphone cleanup. Detector does not upload samples. Verify no microphone overlap with mandatory audio. Natural interruption is not certified until measured.
7. Verify mouth poses against the original art on desktop and phone, reduced motion, SDK fallback and all three languages; retain static/video fallback.
8. Run a synthetic local Qwen-only probe:
```powershell
$env:TALKORA_GUIDED_LOAD_TEST_ACK="LOCAL_SYNTHETIC"
$env:TALKORA_GUIDED_LOAD_CONCURRENCY="2"
$env:TALKORA_GUIDED_LOAD_TURNS="12"
pnpm exec tsx -r dotenv/config src/scripts/check-guided-brain-capacity.ts
```
   Increase to 4 only if the existing local model and admission capacity can handle it. The report contains aggregate timing and validated-reply/fallback counts, no learner data. It makes no Azure or Sarvam calls. Separate authorized staging multi-session device/provider tests with synthetic accounts, quota/cost controls, cancellation, sustained load, failover and cross-school isolation remain required.
9. Obtain educator review, documented consent, safeguarding/privacy review, provider capacity evidence and operational rollback signoff. The read-only school readiness check still requires actual evidence. Keep school-wide release disabled until authorized approval-management workflow and real evidence are present.

Do not certify production from CI, synthetic timing or a local smoke test alone. These changes do not enable all schools, publish more levels, migrate progress or modify KG.

## Phase 9.1 — supervised guided latency instrumentation

On the authorized Class 1 Hello and Colours student lesson URLs, append
`?latency=1` and download the existing latency report after supervised test
turns. The shared player records the actual recorder stop, request start,
response, feedback playback and accepted ACK under distinct level labels
(`class1-l1`, `class1-l2`). It does not claim a completed turn for a rejected
or interrupted reply. Optional guided progressive feedback on supported
Hello configurations also records manual interruption or the existing acoustic
monitor's candidate/confirmation, the actual paused audio state, and the next
recorder start if one occurs. Missing marks are missing evidence, not zero
latency. No change to streaming availability, lesson display or progress.
Keep the instrumentation opt-in and compare p50/p95 with sufficient supervised
samples. Colours remains on its existing REST/buffered path until a dedicated
reviewed realtime transport and interruption rollout is tested.

## Phase 9.3 — supervised Hello and Colours realtime classroom

Colours uses the same consent-gated, single-use, current-prompt streaming receipt as Hello, only on an authorized non-production pilot. Enable `TALKORA_COLOURS_GUIDED_REALTIME_STT_ENABLED=true` in addition to the existing realtime/STT flags. The browser retains the recording; after 1.8 seconds without a final receipt it cancels streaming and sends the recording through REST. Partial recognition is never graded. Per-student, school and global socket admission is bounded; reservations are released on disconnect. No background or full-duplex capture.

Optionally enable `TALKORA_COLOURS_SOCIAL_ENABLED=true` in both backend and Python brain (plus existing guided conversation/teacher-contract/Colours pilot flags). Only reviewed canonical greetings are transmitted to the brain; independent assessment remains authored. Optional `TALKORA_GUIDED_FAST_SEMANTIC_FEEDBACK=true` removes a second teacher model call only after an authoritative actual Qwen verdict in approve mode. Keep shadow mode for validation.

With the local canonical qwen3:4b-instruct / 16384 runner, existing service authentication and all semantic acceptance flags, run:

~~~powershell
$env:TALKORA_GUIDED_LOAD_TEST_ACK="LOCAL_SYNTHETIC"
$env:TALKORA_GUIDED_LOAD_CONCURRENCY="2"
$env:TALKORA_SEMANTIC_EVALUATION_MODE="shadow"
$env:TALKORA_COLOURS_SOCIAL_ENABLED="true"
pnpm run check:phase9:live
pnpm run check:semantic:all
~~~

Enable the teacher v2, guided conversation, Colours Qwen and multilingual/lesson-wide flags if the probe reports them missing. Run again at 4 simultaneous synthetic turns if local capacity allows. The report requires actual Qwen greeting/encouragement and semantic responses (and explicitly expects local rejection of strict negatives). It emits no learner speech and does not certify production or microphone performance. CI separately uses simulated Sarvam sockets, signed receipts, and isolated synthetic accounts. Measure actual microphone stop to speaker start, interruptions, fallback rate, locale accuracy and simultaneous authorized devices in supervised local/staging testing before release. Do not enable student release from this report.
