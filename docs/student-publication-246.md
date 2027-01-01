# Owner release checklist for Classes 2, 4 and 6

Run from a full checkout of the reviewed commit. No command here supplies approvals or credentials. Do not run against production until the owner confirms access.

1. Deploy the matching backend and client. Confirm the production API origin, exact MongoDB cluster and database name, network allowlist, TLS and replica-set transactions. Inject MONGODB_URI through the deployment secret manager. Use read-only access for inspection and narrowly scoped release credentials for apply. Preserve a tested backup and record the rollback owner. Never put credentials in Git or logs.
2. Record the commit, class, target database, school eligibility, consent, release IDs, media hashes, preflight output and snapshot in the release record. Curriculum classes are global. Confirm authorization for all eligible schools before applying. Stop if the authorization covers only a subset.
3. Obtain five independent sign-offs per grade for that exact snapshot. Record reviewer, date, scope and evidence for curriculum, assessment, media rights and playback, real-device validation and production publication. Include staged PIN login, Azure narration, Sarvam recognition, supported languages, introduction timing, My Garden, logout and resume, prerequisite rejection, cross-school denial and once-only rewards. Inject the following environment variables only after the corresponding sign-off. Each value must equal the reviewed snapshot digest. The scripts check equality, so the owner must independently verify the approval records.

| Grade | Required variables |
| --- | --- |
| 2 | TALKORA_CLASS2_CURRICULUM_APPROVED, TALKORA_CLASS2_ASSESSMENT_APPROVED, TALKORA_CLASS2_MEDIA_APPROVED, TALKORA_CLASS2_DEVICE_APPROVED, TALKORA_CLASS2_PUBLICATION_APPROVED |
| 4 | TALKORA_CLASS4_CURRICULUM_APPROVED, TALKORA_CLASS4_ASSESSMENT_APPROVED, TALKORA_CLASS4_MEDIA_APPROVED, TALKORA_CLASS4_DEVICE_APPROVED, TALKORA_CLASS4_PUBLICATION_APPROVED |
| 6 | TALKORA_CLASS6_CURRICULUM_APPROVED, TALKORA_CLASS6_ASSESSMENT_APPROVED, TALKORA_CLASS6_MEDIA_APPROVED, TALKORA_CLASS6_DEVICE_APPROVED, TALKORA_CLASS6_PUBLICATION_APPROVED |

4. Obtain authorized active test students for each grade, with school, grade and PIN supplied securely. Include a second school for isolation checks. Verify the production login via POST /api/auth/student/pin-login, then GET /api/students/me/next-lesson and GET /api/students/me/curriculum using each student's own bearer token. Never record tokens or PINs. Confirm the routes below, video before microphone, saved progress after re-login and locked later levels.

| Grade | Release scope | Initial route |
| --- | --- | --- |
| 2 | Greetings and Manners, My Home, Toys and Play, r1 in order. No placeholder lessons. | /student/greetings |
| 4 | Likes and Dislikes r1. Market and Money remains locked pending its student adapter, timing receipt and approval. | /student/likes-and-dislikes |
| 6 | Story Retelling r1. Blocked until the reviewed MP4 is shipped at client/public/lessons/spoken-v2/class-06/level-01/story-retelling-introduction.mp4 and backend/src/curriculum/spoken-v2/retelling-intro.json records the accepted source and measured duration in the deployed build. | /student/story-retelling |

## Commands in PowerShell

Build from the repository root with dependencies installed. Run only the grade commands in scope. The preflight may exit 1 with a JSON report when publication is still required. A missing report is a failure. Resolve every blocker before apply.

~~~powershell
Set-Location backend
pnpm.cmd build
node dist/scripts/inspect-class2-release.js
node dist/scripts/publish-speaking-level.js 4
node dist/scripts/publish-speaking-level.js 6
~~~

After the authorized gates are supplied, run one approved command at a time from backend. Stop on any failure or snapshot change. Do not run the Class 6 command while its introduction is pending.

~~~powershell
node dist/scripts/inspect-class2-release.js --apply
node dist/scripts/publish-speaking-level.js 4 --apply
node dist/scripts/publish-speaking-level.js 6 --apply
~~~

Repeat the read-only commands after apply. Confirm active classes, published retained releases and empty blockers. A changed snapshot requires fresh approvals for any further write. Remove the approval variables and release credentials. Save the postflight and PIN verification evidence. If verification fails, suspend further releases and use the approved rollback plan without deleting student progress.
