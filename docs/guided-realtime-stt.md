# Task 2.8 — Guided realtime Sarvam recognition

This local pilot reuses the existing Sarvam realtime WebSocket service and 16 kHz mono AudioWorklet; there is no second provider socket server. It is disabled by default and is limited to the authorized Class 1 guided pilot, not school-wide production. Existing KG and other classroom integrations retain their original paths.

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

The current implementation still uploads the fallback recording to Node even on successful realtime recognition; it does not call Sarvam REST in that success case. A failed streaming attempt can incur additional provider cost. PCM limits remain 10 seconds; the existing 12-second recorder can still use REST for longer utterances. Disconnect, pause and auth invalidation close browser capture; server connection and receipt expiry are bounded. Final text can remain in server process memory for up to 15 seconds, never in a new database or S3 object. No partial transcript grading, always-on microphone during teacher speech, Qwen token streaming, or acoustic barge-in is claimed.

Provider protocol reference: https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/realtime-streaming

## Acceptance

Compare actual authorized local microphone turns with the feature off and on. Test English, Hindi and Marathi, a natural greeting, a vocabulary question and follow-up, silence, pause, long utterances and provider/network failures. Verify the backend reports Guided realtime STT completed (timing only); check the real Qwen response source, audible Azure speech, automatic listening and cursor changes only for correct accepted answers. Use synthetic audio or properly authorized supervised speech. Never export raw child speech or transcripts in diagnostics. Measure stop-to-final and end-to-end latency and recognition quality before changing VAD settings. Tests added cover one-use, scope, expiry and bounds; the live provider/browser path is not certified by those tests. Single-process pilot only; shared school capacity and actual release acceptance remain prerequisites.

Rollback: remove the guided realtime flag and restart Node. Existing REST flow and progress remain intact. No production activation.
