# Class 5 Level 1 — production acceptance

Scope: `spoken-v2-g05-l01` / `c5-l01-v1`, unchanged canonical IDs and installed lesson ID. Code merge, app deployment, school-device acceptance, and delegated publication are separate events. Never mark school-device evidence as passed based on unit tests, mocked providers, a deployment status or a synthetic transcript.

## 1. Code and artwork

- [ ] Full CI on the exact PR head and merged main; backend, frontend, 110-level structure, container, and delegated policy jobs as applicable.
- [ ] All five distinct landscape scenes load at school broadband speed; inspect desktop 1366×768, Android narrow portrait and tablet landscape, including zoom/reduced motion. Confirm Julie has visible animated poses, all six fictional pupils can be seen where relevant, the large mic and typing controls are reachable, spelling is legible, and there are no horizontal overflows or obscured dialogue. Review the new original artwork with an educator.
- [ ] Teacher and learner share the same classroom scene; only staff may jump sessions. Confirm direct routes deny other grades/unauthenticated users.
- [ ] Verify canonical preauthored S3 narration via the protected delegated inspector (`class5-describing-people-r1`); verify all objects, size bounds, MIME, WAV headers, encryption and SHA-256, not just a listing. The new images are versioned static WebP assets, not new S3 narration keys.

## 2. School-device acceptance

Use an authorized synthetic learner in an isolated school/staging environment, not a live pupil account. Use real supported browsers with microphone permission and speaker. No PINs, JWTs, personally identifying data, recordings or transcripts in public logs/evidence. Record deployment SHA, date, anonymized device/browser, session state, outcome, backend/provider trace IDs if safe, measured end-to-end duration and errors. For each session, verify the initial prompt is audible, recognition is real, AI or explicitly labeled fallback evaluates correctly, feedback is audible, saved server cursor advances once, and reload resumes it. Measure actual teaching time; do not insert artificial waits to satisfy duration. Have an educator judge depth and A2 appropriateness.

| Session | Objective to demonstrate in real classroom |
| --- | --- |
| 01 | Describe a fictional friend in a complete sentence; pause/allow mic and start hands-free |
| 02 | Use is/has, and correct a grammar mistake without advancing |
| 03 | Explain character qualities respectfully |
| 04 | Describe two fictional friends and actions |
| 05 | Use two adjectives in one complete sentence |
| 06 | Deliver two connected descriptive sentences |
| 07 | Use a valid comparison with than between both characters |
| 08 | Try more/-ier forms and recover a wrong answer |
| 09 | Practise voiced and voiceless TH words; transcript alone is not acoustic proof |
| 10 | Hear word stress models and rehearse rhythm |
| 11 | Identify a mystery character and give a clue; do not reveal the answer through hints, pronunciation card, retry or model output |
| 12 | Describe Anaya, express an interest, ask an actual question; no model answer |
| 13 | Give a reason using because |
| 14 | Compare both characters in at least four distinct connected clauses |
| 15 | Independent comparison using the rubric, with no leaked answers |
| 16 | Complete the final assessment, verify reward once, resume and replay isolation |

## 3. Failure and recovery matrix

- [ ] English, Hindi, Marathi and Hinglish speech: verify actual detected language and appropriate bilingual explanation, not hard-coded recognition. Confirm real English objective evidence before passing.
- [ ] Granted/denied mic, tab background, disconnected mic, silence (bounded retries), competing speech, interrupt prompt, mute/unmute, rotate, accessible typing and autoplay (including iOS/Android if deployed). Verify one active capture and no surprise re-opening while paused.
- [ ] Simulate provider timeouts/429s and interrupted Azure feedback. No completion receipt should be issued without generated feedback; no acknowledgement before playback. Retry safely after interrupted response and after a lost acknowledgement. Confirm signed receipts are learner/attempt/session scoped.
- [ ] Complete all 16 in an isolated test database, verify level/XP transaction, PIN re-login/next-day resume, replay cursor and completion independence, teacher dashboard and reports. Confirm no fabricated pronunciation/fluency scores. Use consent and actual acoustic/educator evidence if claiming pronunciation accuracy.
- [ ] Run a staff-supervised load test at expected concurrent learners, capture measured p50/p95 mic-to-feedback and error counts, confirm no 401/429 storm. No production load spike without authorization.

## 4. Publication

Follow `docs/delegated-publishing.md`. The existing release adapter requires the separately approved canonical database cutover, protected environment, exact content and media digest, deployment attestation, and independent maintainer review. Inspect before applying, verify retained or activated exact installed lesson ID, and postflight without changing legacy lessons, PINs, XP, student history or KG. Leave current student access and rollout flags unchanged until those gates are satisfied. The earlier user decision to defer cutover and branch protection is not an authorization to bypass release policy.

**Current status:** generated art and automated code tests are release preparation, not a certification record. All evidence checkboxes are intentionally unmarked until an authorized reviewer records real results.
