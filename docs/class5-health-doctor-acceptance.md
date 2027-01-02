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

## C. Student publication and independent quality review

The protected `class5-health-doctor-r1` publication workflow is the only
recommended write path. Pending educator, device and provider-review evidence is
reported as a quality warning, not a runtime classroom lock. A genuine
`approved-v2` review remains distinct from `pending-v2`. No test or maintainer
authorization fabricates a quality result. Confirm the exact technical package,
scoped lesson, and reviewed database snapshot before applying publication.

The adapter recognizes the exact historical draft Level 2 title
“All About My Partner,” renames its existing level in place, and preserves its
historical lesson and activity IDs without rewriting student progress. Unrelated
legacy or conflicting rows are blockers. Eligible students complete Level 1 to
open the canonical classroom; the legacy lesson is not an alternate playable
route. Previously published authentic Level 2 rows remain accessible if quality
evidence later changes.

### Production target and audit infrastructure

- Default target: `talkor`. Never create an empty database or move student data.
- For the already-served historical `test` database **only**, a release
  administrator may explicitly set `RELEASE_DATABASE=test` and
  `RELEASE_ALLOW_LEGACY_LIVE_DB=true` in both protected GitHub environments,
  and matching `TALKORA_RELEASE_DATABASE=test`,
  `TALKORA_RELEASE_ALLOW_LEGACY_LIVE_DB=true`, and
  `TALKORA_RELEASE_CLUSTER_HOST` on the existing production backend. The release
  URI must still explicitly identify the attested database; no inferred target.
  The authenticated deployment attestation must match cluster, database,
  service, environment and exact deployed commit. This is not a database cutover.
- Configure the existing release attestation key, read/write-scoped release
  credentials and protected environment review. Do not store credentials in Git.
- Run `bootstrap-audit` from main in the protected production environment if the
  audit collection is missing. This installs only the named release audit
  collection in an existing curriculum database; it does not write lessons,
  students or progress. A reviewed evidence URL and protected write authorization
  are required.
- Run `inspect` for `class5-health-doctor-r1`, review the exact snapshot and the
  quality warnings, then run `apply` with that snapshot and the approval evidence
  URL. The audit record and curriculum update are one transaction.
- Verify the student map/next-lesson route from an eligible test account. Pending
  quality checks remain tracked above; publication does not certify them.
