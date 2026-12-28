# Class 2 opt-in realtime Sarvam STT (phase 1)

This is an incremental voice-latency pilot, not production acceptance or a new provider. Existing school authorization, MongoDB, Class 2 server-recognized transcript evidence, Qwen and Azure remain authoritative. No microphone is opened at login. No transcript or audio is written to a new store.

## Local single-process setup

- Install backend dependencies from the updated lockfile.
- Keep SPEECH_PROVIDER=sarvam, SARVAM_STT_MODEL=saaras:v4 and the existing SARVAM_API_KEY on Node.
- Set TALKORA_REALTIME_STT_ENABLED=true in the existing Node environment; leave it false for normal deployments.
- Set NEXT_PUBLIC_TALKORA_REALTIME_STT_ENABLED=true in the existing client environment; restart/rebuild the client. Do not put any Sarvam key in a NEXT_PUBLIC variable.
- Use the existing authorized Class 2 Level 1 student login and a secure-context browser (localhost or HTTPS) with AudioWorklet and 16 kHz AudioContext support.
- Use a single Node instance; tickets are short-lived, one-use and process-local. Ensure WebSocket upgrades are supported before deploying. Multi-instance routing, actual student audio acceptance, and explicit approval are required before enabling more levels.

## Turn contract

The existing active voice session and curriculum access are checked before issuing a ticket and again before provider connection and final persistence. The existing voice-media rate limiter guards ticket issuance. The browser opens the socket with a one-use ticket in the first message, not in the URL; no provider key is sent to it. The server verifies origin, caps open connections, audio bytes and duration, and accepts only 16 kHz mono signed 16-bit PCM frames. It opens Sarvam's realtime endpoint in manual turn mode and forwards audio as it arrives. The existing classroom silence watcher and microphone stop signal define the end of the utterance. Interim text is not graded or persisted. After `speech_end`, Node waits for `transcript.final`, sends the distinct `end` message, and drains Sarvam v4 `session.end` before it rechecks authorization and saves session metadata; a missing terminal event, duplicate final or disconnect fails closed and issues no successful result. No progress or XP is granted by STT. The conventional MediaRecorder remains available for the existing REST fallback if streaming setup or finalization fails. This may incur an extra provider request on failure.

## Production release gate

All flags remain OFF by default. In production all realtime ticket/socket paths additionally require `TALKORA_PRODUCTION_VOICE_GUARD=true`, `TALKORA_VOICE_CAPACITY_ENABLED=true`, `TALKORA_REALTIME_STT_PRODUCTION_APPROVED=YES`, and `TALKORA_EXPECTED_BACKEND_REPLICAS=1`. Guided school activities require the extra `TALKORA_GUIDED_REALTIME_PRODUCTION_APPROVED=YES` attestation. This explicit operator attestation does not replace the existing student/school rollout, review, consent, origin and one-use ticket checks. Realtime ticket and receipt state is process-local; do not add replicas until session routing and ephemeral state have a tested shared implementation.

## Verification

Run backend build and tests and client build/test suite. With synthetic or consenting supervised sample speech, compare the original REST path and the streaming path using matched short utterances, including English, Hindi and Marathi; record actual stop-to-final timing, empty/failure rate and transcript fidelity. Check that denied access, expired/reused tickets, cancelled sessions, disconnects and logout do not create grading evidence. Test short answers, long pauses, browser/tab closure, silence and fallback. No raw audio or learner transcripts belong in diagnostics. Server timing logs include finalizationMs, durationMs and audioMs only. Do not lower the existing child-friendly silence threshold until measured classroom evidence supports it.

This does not implement always-on listening during teacher playback, full duplex interruption, streaming Qwen text synthesis, or persistent Azure WebSockets. Those are separate stages. Phase 1 is intentionally limited to one authorized Class 2 speaking turn. Neither CI nor code review proves live provider latency.
