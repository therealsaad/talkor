# My Home - Spoken V2

The Spoken V2 lesson uses `spoken-v2-g02-l02`. The historical 110-level draft in this directory has separate metadata and remains unchanged.

## Access and resume

Staff open `/school/spoken-v2/story/spoken-v2-g02-l02`. Their scene selector and introduction controls are preview-only. Students open `/student/my-home`. The server checks the active school, student and Grade 2 class, both published levels, a dated Level 1 completion and an open My Home record. A draft, archived or unrelated Level 2 is ineligible. This code never publishes curriculum or grants access.

A fresh start replaces an unfinished attempt. The browser requires contiguous playback at normal speed and a natural end. The server requires the current attempt and at least 80 seconds. Elapsed time cannot independently prove attention or playback on a modified client. The optimized 720p H.264 introduction retains the original AAC stream. Keep originals outside Git.

The cursor indexes the authored sequence in `backend/src/curriculum/spoken-v2/my-home.json`. Preserve ordering when editing published content. Teacher prompts are bound to the session and language. Correct speech earns a short-lived receipt tied to the authentication session, introduction attempt and cursor. After feedback playback, acknowledgement increments that cursor once. A refresh reads the saved position. No recording or transcript is stored in the practice checkpoint.

Ten modeled sentences lead into plural and vowel practice, then an independent description of four different objects. Transcript matching cannot assess articulation, stress or pronunciation. Completion records practice only. It leaves XP, stars, mastery and Level 3 unchanged.

## Verification

From backend run `pnpm exec jest --runInBand myHome greetings spokenV2TeachingRegistry`. The route test uses an ephemeral MongoDB, real JWTs and synthetic responses from the speech providers.

For a local staff Chrome profile authenticated on port 3001, use the existing greetings harness with `node tests/greetings-staff.browser.cjs --my-home` from client. It intercepts voice requests and exercises recording with generated tones. For student acceptance call the exported function in `tests/my-home-student.browser.cjs` with a Puppeteer page authenticated as a fresh eligible local fixture and an output directory outside tracked files. It interrupts one attempt, watches the next without seeking, checks resume and saves three screenshots. It denies device capture and may request configured narration. Never run against real pupils.
