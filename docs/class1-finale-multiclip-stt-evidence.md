# Class 1 First Day — five-clip finale STT evidence

Status: implementation candidate on `feat/phase3-realtime-multilingual-voice`. This does not enable a production rollout or change any deployed service.

## Request flow

The ten-line finale remains five short microphone recordings because the speech provider has a bounded clip duration. For this activity only, the client deliberately uses the authenticated REST STT route rather than the realtime socket so every clip carries an explicit section index.

All five clips reuse one authenticated `VoiceSession`:
1. Clip 0 creates the session and submits section index 0.
2. Clips 1–4 reuse that same session and submit the next section index.
3. Node rechecks the student's current curriculum access and the session's exact `class1-l01-v4-poem-full` activity on every STT request.
4. MongoDB appends one evidence record atomically only when the existing array length equals the requested index. A duplicate, skipped, out-of-order or cross-activity section is rejected.
5. The final submission is split into five normalized sections and each must match its corresponding server-produced evidence digest, in the same order.

## Data minimization

- Raw audio is not persisted by this path.
- The five intermediate evidence records contain keyed HMAC-SHA256 digests, provider, bounded text length and optional recognized language; they do not contain duplicate transcript text.
- HMAC uses the backend signing secret, and no digest or transcript is written to logs.
- The existing completed `VoiceSession.transcript` retains the final combined transcript under the normal voice-session retention policy.

## Teaching and grading boundary

The server still calls the existing Class 1 finale teaching evaluator only after all five section digests match. The evaluator checks each section against its own authored poem pair. STT text is not acoustic pronunciation scoring, does not by itself establish independent mastery, and does not award XP or progress. Existing mastery and student-progress rules remain authoritative.

A missing or unclear section, STT failure, invalid order or failed final submission cancels the current session and resets the five-clip sequence; the learner starts the finale again rather than reusing stale partial evidence.

## Validation

The Phase 3 workflow covers:
- one-session five-clip ordering and atomic append filters;
- rejection of non-finale activity IDs and out-of-order appends;
- exact HMAC comparison at final submission, including reordered/modified transcript rejection;
- client session reuse and REST-only finale recognition;
- the existing five-section curriculum evaluator and client poem UI contract;
- full backend and Next.js builds.

CI does not certify provider latency, live classroom behaviour, school consent, production capacity or independent pronunciation accuracy.
