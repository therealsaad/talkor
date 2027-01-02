# Task 2.8 — Guided realtime Sarvam recognition

This feature reuses the existing Sarvam realtime WebSocket service and 16 kHz mono AudioWorklet; there is no second provider socket server. All realtime flags default off. Development/staging uses the existing authenticated student pilot and school-release checks. Production guided realtime additionally requires the production voice guard, bounded capacity controls, an explicit `TALKORA_GUIDED_REALTIME_PRODUCTION_APPROVED=YES` attestation, and exactly one backend replica so the single-use ticket and receipt remain on the same process. Existing KG and unrelated classroom integrations retain their original paths.

## Local setup

After the recovery PR and this PR have passed CI and merged, update the local repo. Use the existing saved pilot configuration and running Python Qwen service. In the backend terminal, before the checked startup script:

```powershell
$env:TALKORA_REALTIME_STT_ENABLED="true"
$env:TALKORA_GUIDED_REALTIME_STT_ENABLED="true"
.\scripts\start-guided-classroom.ps1
```

In the frontend terminal, before restarting the dev server:

```powershell
$env:NEXT_PUBLIC_TALKORA_REALTIME_STT_ENABLED="true"
pnpm dev
```

Use localhost or HTTPS and a browser supporting AudioWorklet and a 16 kHz AudioContext. No provider credentials belong in frontend variables.

## Flow and boundaries

After a reviewed prompt and only during the listening phase, the browser captures PCM frames and keeps the normal MediaRecorder recording as a bounded fallback. A one-use ticket is issued after authenticating the student, current login and current signed guided prompt. The existing shared socket cap and origin restrictions still apply. The socket uses Saaras v4, auto language, codemix and manual turn boundaries. The browser's silence detector ends capture. The server never exposes partial/final guided transcript text to the browser; it stores a finalized result in process memory for at most 15 seconds and returns a random one-use recognition receipt. Scope includes activity, step, login and prompt. The turn handler consumes this receipt after authorization; missing, invalid or expired evidence takes the ordinary REST transcription path using the recorded audio. No double grading, browser transcript input, or additional progress writes are introduced. The existing Qwen policy, Azure synthesis and signed playback acknowledgements remain authoritative.

The client still retains the MediaRecorder recording as the bounded REST fallback. On a successful realtime turn, the backend does not call Sarvam REST; if streaming fails, the client cancels the socket and uses the recorded clip through the existing REST path. A failed streaming attempt can incur additional provider cost. PCM limits remain 10 seconds; the existing 12-second recorder can still use REST for longer utterances. Disconnect, pause and auth invalidation close browser capture; server connection and receipt expiry are bounded. Final text can remain in server process memory for up to 15 seconds, never in a new database or S3 object.

For every realtime turn Node sends `speech_end` to close the utterance, waits for `transcript.final`, then sends the separate Sarvam `end` message to finish the session. It drains the terminal `session.end` event before completing the turn. Node rechecks the student's live authorization after both events; only then does it persist session metadata or issue the scoped one-use guided receipt. A missing terminal event, duplicate final, provider disconnect, invalid frame or timeout returns unavailable and issues no receipt, allowing the retained recording to use the existing REST path. Provider-reported audio duration is logged as bounded numeric telemetry only; transcripts and audio are not included in telemetry.

No partial transcript grading, always-on microphone during teacher speech, Qwen token streaming, or acoustic barge-in on this guided route is claimed.

Provider protocol reference: https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/realtime-streaming

## Production gate

Keep all flags off by default. A production candidate must satisfy all of the following before any controlled student release:

```env
TALKORA_REALTIME_STT_ENABLED=true
TALKORA_REALTIME_STT_PRODUCTION_APPROVED=YES
TALKORA_GUIDED_REALTIME_STT_ENABLED=true
TALKORA_GUIDED_REALTIME_PRODUCTION_APPROVED=YES
TALKORA_PRODUCTION_VOICE_GUARD=true
TALKORA_VOICE_CAPACITY_ENABLED=true
TALKORA_EXPECTED_BACKEND_REPLICAS=1
```

Colours guided realtime additionally requires `TALKORA_COLOURS_GUIDED_REALTIME_STT_ENABLED=true`. Published review adapters additionally require `TALKORA_REVIEW_VOICE_RUNTIME_ENABLED=true` and `TALKORA_REVIEW_REALTIME_STT_ENABLED=true`; they use the same global production realtime approval and do not use the guided-school approval. These flags do not replace the existing student allowlist or the school publication/consent and prompt-ticket authorization checks. The one-replica requirement is intentional: realtime tickets, active-socket admission and guided receipts are process-local today. Do not scale this path horizontally until ticket/receipt state and socket routing are moved to a tested shared design.

## Acceptance

Compare actual authorized local microphone turns with the feature off and on. Test English, Hindi and Marathi, a natural greeting, a vocabulary question and follow-up, silence, pause, long utterances and provider/network failures. Verify the backend reports Guided realtime STT completed (timing only); check the real Qwen response source, audible Azure speech, automatic listening and cursor changes only for correct accepted answers. Use synthetic audio or properly authorized supervised speech. Never export raw child speech or transcripts in diagnostics. Measure stop-to-final and end-to-end latency and recognition quality before changing VAD settings. Tests added cover one-use, scope, expiry and bounds; the live provider/browser path is not certified by those tests. Single-process pilot only; shared school capacity and actual release acceptance remain prerequisites.

Rollback: remove the guided realtime flag and restart Node. Existing REST flow and progress remain intact. No production activation.
