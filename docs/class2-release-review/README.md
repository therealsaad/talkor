# Class 2 Spoken V2 release review

These dossiers reference the teaching content and introduction files by hash. They are not publisher inputs. All reviews are pending and student playback remains disabled.

| Package | Prerequisite | Review focus |
| --- | --- | --- |
| [Greetings and Manners](g02-l01.json) | None | Review 30 turns in 16 sessions. Resume each part of multi-turn exchanges. |
| [My Home](g02-l02.json) | Completed Greetings and Manners | Review 16 prompts and the independent room description. Reject lists of nouns as complete descriptions. |
| [Toys and Play](g02-l03.json) | Completed My Home | Review 16 prompts, independent responses and interrupted introduction recovery. |

## Class 2 publication boundary

The error "Published curriculum is not available for Class 2" comes from CurriculumAccessService.context when the student has no matching active curriculum class. Verify the deployment database and grade before changing any records. An active class alone does not establish lesson readiness.

StudentLessonFastService.next uses the Class 2 spoken route only for an accessible published level with no active lesson candidates. Greetings, My Home and Toys and Play use the teaching registry and their own server progress checks. An active placeholder lesson would suppress this route. The legacy g02-l01 activity contract and the Grade 1 Hello publisher cannot publish this sequence.

After the backend build, run `node dist/scripts/inspect-class2-release.js` from backend with MONGODB_URI supplied by an authorized environment. The check reads class, level and competing lesson records only. Exit zero confirms structural consistency only. Keep existing lessons and progress intact. Resolve conflicting records through reviewed migration plans.

Before activation, bind each reviewed revision to the signed syllabus, independent assessment and reward policy, verify the three introductions and narration, and obtain explicit authorization for the target environment. Test a fresh account, interrupted turns and completed-level replay on staging. No write command is included.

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
