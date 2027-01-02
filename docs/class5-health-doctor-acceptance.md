# Class 5 Level 2 release acceptance

This is a test protocol, **not an approval or claimed test result**. Only adult
testers and fictional English statements may be used. No actual pupil audio,
medical details, PINs, access tokens or student records belong in evidence.

## A. Educator review and pacing
Review all 16 sessions by doing all four stages on the actual shared classroom.
For each session record elapsed teaching/practice time (not artificial delay),
correctness, explanation quality, opportunity for independent speaking, and
age-appropriate language. Select an independent educator to review the
recording and observations. The current intended pace is 10–12 minutes; if a
session is shorter, revise the teaching content rather than padding time.
Record a pass only after all 16 meet these criteria. Check the 10 core terms,
8 extended terms, p/t/k practice, fictional role-play, no medical advice, and
that fluency/pronunciation remain unverified unless independently measured.

| Session | Theme | Minutes observed | Educator result |
| --- | --- | --- | --- |
| 1 | Welcome to the clinic | Pending | Pending |
| 2 | Symptoms | Pending | Pending |
| 3 | Feelings | Pending | Pending |
| 4 | I have… | Pending | Pending |
| 5 | Asking questions | Pending | Pending |
| 6 | Timing and symptoms | Pending | Pending |
| 7 | Safe suggestions | Pending | Pending |
| 8 | Hygiene vocabulary | Pending | Pending |
| 9 | P pronunciation | Pending | Pending |
| 10 | T/K pronunciation | Pending | Pending |
| 11 | Connected speech | Pending | Pending |
| 12 | Guided roleplay | Pending | Pending |
| 13 | Fictional retelling | Pending | Pending |
| 14 | Clinic conversation | Pending | Pending |
| 15 | Independent roleplay | Pending | Pending |
| 16 | Assessment | Pending | Pending |

## B. Physical device and provider acceptance
Use a separately authorized staff preview and synthetic/test learners only in
an isolated database. Test Android Chrome, iOS Safari and desktop Chromium:
permission grant and denial; real physical speech, interruption while the
teacher speaks; no feedback ACK before audio ends; reconnect after background,
reload, mute, no speech and network interruption; access parity and portrait/
landscape. Use the actual configured Azure and Sarvam services. Record timings
and sanitized evidence links. A virtual microphone or a silent CI WAV is not
physical evidence. A browser with no verified echo cancellation must fall back
to ordinary sequential listening, never claim interruption support.

The independent adult-recording smoke script is
`backend/tools/class5-health-live-smoke.mjs`. It uses a temporary authorized
staff token, three private WAV recordings of the reviewed practice phrases,
a verified HTTPS origin and explicit live approval. It validates actual Azure
audio and recognized Sarvam speech in English/Hindi/Marathi. It never contacts
student endpoints or claims physical-device acceptance. Keep credentials and
recordings out of Git and evidence.

## C. Delegated release
The adapter `class5-health-doctor-r1` is registered in the protected workflow.
The committed `health-doctor-release-evidence.json` starts pending. After
genuine acceptance, submit a new reviewed PR recording the exact package
digest, independent educator and device/voice evidence, following the schema
in class5-health-release-evidence.ts. The adapter binds the reviewed source
and asset bytes and evidence digest to the existing canonical Level 2 and
checks that the exact Level 1 release is already active. It refuses legacy
active lessons, ambiguous levels, missing review or wrong database/commit.
It may activate a uniquely identified draft or create one canonical lesson
only when no competing active content exists, atomically with the level link
and release audit. It never edits students, progress or Level 1.

Via protected GitHub Actions on main, inspect the exact scope, review the
snapshot, then apply only after maintainer approval and production attestation.
A database flag alone cannot bypass the committed evidence. The adapter
uses the existing canonical database policy; do not alter the production
database target, credentials, or live student access to bypass it.
