# Class 2 Spoken V2 release review

The dossiers bind the proposed content and introductions by hash. They remain drafts. The release operator must obtain separate approval for the exact revisions and database snapshot.

| Package | Prerequisite | Review focus |
| --- | --- | --- |
| [Greetings and Manners](g02-l01.json) | None | Review 30 turns in 16 sessions. Resume each part of multi-turn exchanges. |
| [My Home](g02-l02.json) | Completed Greetings and Manners | Review 16 prompts and the independent room description. Reject lists of nouns as complete descriptions. |
| [Toys and Play](g02-l03.json) | Completed My Home | Review 16 prompts, independent responses and interrupted introduction recovery. |

## Class 2 publication boundary

The error "Published curriculum is not available for Class 2" comes from CurriculumAccessService.context when the student has no matching active curriculum class. Verify the deployment database and grade before changing any records. An active class alone does not establish lesson readiness.

StudentLessonFastService.next uses the Class 2 spoken route only for an accessible published level with no active lesson candidates. Greetings, My Home and Toys and Play use the teaching registry and their own server progress checks. An active placeholder lesson would suppress this route. The legacy g02-l01 activity contract and the Grade 1 Hello publisher cannot publish this sequence.

## Read-only preflight

From the backend directory of the full checkout, build with pnpm build. Use a read-only MONGODB_URI supplied outside Git for the same database as the deployed student API. Run the inspector with no arguments.

~~~sh
node dist/scripts/inspect-class2-release.js
~~~

The inspector disables automatic collection and index creation. It reads curriculumclasses, levels, lessons and activities. Its report includes the grade state, the proposed action for each level, lesson and activity counts, blockers, pending approvals and a snapshot digest. Exit code 1 indicates an incomplete or conflicting release, or an inspection error. Zero active lesson and activity records is expected for this spoken sequence. A successful preflight does not verify a deployed student session.

Resolve duplicates, mismatched titles or order, archived records, conflicting prerequisites active lessons and existing required activities separately. Never delete or disable a lesson to pass preflight. If the grade is inactive, other active published levels also block activation. The release applies to every eligible Class 2 account on the selected database. It cannot target a school subset.

## Authorized release

Obtain signed approvals for the complete three-level revision and attach them to the release record. Each approving owner should authorize the exact preflight snapshot in the protected release environment. The following variables carry the approved digest. The digest detects changes. Database access controls and protected environment permissions enforce operator authority.

| Approval variable | Evidence |
| --- | --- |
| TALKORA_CLASS2_CURRICULUM_APPROVED | Verified syllabus, sources, release IDs and teaching content |
| TALKORA_CLASS2_ASSESSMENT_APPROVED | Independent assessment, completion criteria and reward policy for each revision |
| TALKORA_CLASS2_MEDIA_APPROVED | Intro rights, hosted bytes, durations and reviewed narration |
| TALKORA_CLASS2_DEVICE_APPROVED | School privacy approval and staging evidence for student, playback, live speech, resume and replay |
| TALKORA_CLASS2_PUBLICATION_APPROVED | Explicit authorization from the production owner for the target database and all eligible Class 2 students |

Do not populate these variables from the dry run automatically. If an approval is missing, stop. A partial approval cannot activate the batch. Freeze competing curriculum edits, capture the existing Class 2 class and level records for recovery, and confirm the grade and class/number unique indexes exist. Use a transaction-capable replica set or cluster. The operator needs read access as above plus temporary insert and update privileges on curriculumclasses and levels only. Run the same command with --apply. It rechecks the snapshot inside a transaction. Existing IDs, student data, lessons and activities are preserved. An interrupted transaction rolls back all its writes.

After commit, repeat the read-only check. Verify a fresh authorized PIN through /student/continue, introduction, automatic teaching, My Map, resume and all prerequisite checks on the deployed application. If a committed activation needs reversal, obtain rollback authorization and restore only the captured publication states and prerequisite links, retaining new records as inactive drafts. Preserve student history. Investigate any conflicting writes before rollback.

## Approval checklist for each revision

- [ ] Curriculum owner records verified book, edition, chapter, pages, reviewer role (teacher or curriculum board), date and signed revision.
- [ ] Educator checks objectives, scenes, unique activity keys, teaching beats, listening input, introductions, expected answers, independent assessment rubric, feedback and homework. Confirm English targets and Hindi and Marathi guidance.
- [ ] Media reviewer verifies the recorded hashes, duration, rights, pictures, narration manifest, uninterrupted playback, autoplay recovery and absence of microphone capture during narration.
- [ ] School operator records authorized school and grade, privacy consent, real-device Azure, Sarvam and shared brain results, silence, retry, network recovery and language switching.
- [ ] Release engineer verifies one active class, ordered prerequisite IDs, no conflicting active lessons, supported release adapter and publisher, signed feedback, saved cursor, logout and resume, locked direct URLs, read-only staff access and once-only rewards after assessed mastery.
- [ ] Attach staging dry-run output, history preservation and rollback evidence. Record explicit release authorization before any publication.

## Validation from the repository root

~~~powershell
node tools/sync-spoken-v2-manifest.cjs --check
node tools/verify-110-levels.cjs
node tools/check-asset-budget.mjs
pnpm --dir backend exec jest --runInBand tests/unit/class2ReleaseReview.test.ts tests/unit/spokenV2TeachingRegistry.test.ts tests/unit/greetingsVoice.test.ts tests/unit/myHome.test.ts tests/unit/toysAndPlay.test.ts
Push-Location client
node --test tests/class2-student-integration.test.mjs
Pop-Location
~~~

These checks validate consistency only. They confer no approval or classroom access.
Source hashes use UTF-8 with LF line endings. Video hashes cover the original bytes.
