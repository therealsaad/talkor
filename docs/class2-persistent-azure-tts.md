# Phase 3: persistent Azure Speech SDK transport (opt-in pilot)

Stacked on the Phase 2 validated handoff PR. Uses the official JavaScript Azure Speech SDK, not a reverse-engineered WebSocket protocol. No new voice, model, credentials, or progress authority.

## Local installation

From the repository root (PowerShell):

```powershell
npm install --prefix backend/azure-sdk --ignore-scripts --no-audit --no-fund
```

This isolated package pins the SDK to 1.53.0. It does not modify the ordinary backend package or frozen lockfile. Its transitive lockfile must be generated and reviewed before production rollout. Without the optional dependency the existing REST transport remains available.

In the Node backend environment, retain Phase 2 flags and set TALKORA_AZURE_PERSISTENT_ENABLED=true. Retain your existing AZURE_SPEECH_KEY, AZURE_SPEECH_REGION, AZURE_SPEECH_VOICE and SSML prosody settings. This pilot supports the existing audio-24khz-48kbitrate-mono-mp3 output only; other formats use REST. Restart Node. No frontend configuration beyond the Phase 2 flags is necessary.

## Behavior

The pool has up to two synthesizers per Node process, exclusive leases and a 60-second idle lifetime, 50-use recycling, bounded connection/synthesis deadlines and shutdown cleanup. Startup, successful student login, and authorized voice-session start attempt connection-only prewarming; no speech or learner data is sent to synthesize during prewarm. If a slot is already idle, prewarm does nothing. The live SDK path applies only to saved, validated grounded Class 2 support turns. It sends the same complete SSML as REST. On unavailable SDK, saturation, disconnect or synthesis failure, the existing REST path may retry once before any audio is exposed (potential extra Azure usage). Aborted requests do not trigger REST fallback. Final signed audio remains buffered; immediate progressive signed delivery and visemes are Phase 4. No raw partial model tokens are spoken.

Logs record connection time, actual SDK synthesizing first-chunk time (if received), completion time, bytes and whether the connection was already open. No audio, teacher text, keys, student IDs or provider error bodies are logged by the pool. The existing handoff first-chunk measurement on buffered SDK output includes synthesis completion; use the SDK firstAudioMs metric for provider first audio. A reused connection is not guaranteed to remain open forever.

## Acceptance

Run backend build and tests, and the optional SDK API smoke workflow. On the local Windows machine with real credentials, compare cold and prewarmed support turns, verify logs, disconnect/reconnect, cancellation, two simultaneous turns and REST fallback. Confirm voice and SSML parity in English/Hindi/Marathi. Measure actual speech-end-to-browser-audio-start rather than assuming any latency reduction. The mock tests and SDK API smoke do not establish a live Azure connection or prove the classroom latency target.
