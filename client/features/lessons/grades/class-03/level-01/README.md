# Class 3 / Level 01 — About Me

**Code:** `g03-l01` · **Design:** shared classroom · **Status:** authored, publication-gated

- `LevelExperience.tsx` — curriculum-studio rehearsal using the shared ActivityEngine and local-only draft items.
- `AboutMeStaffPreview.tsx` — outline with a Start Lesson action and four stage views.
- `Grade3AboutMeStaffWorld.tsx` — immersive microphone-only staff demonstration mounted inside the shared ActivityEngine.
- `Grade3AboutMeWorld.tsx` — student presentation layer for the authenticated shared lesson engine; consumes its playback, microphone, feedback, and progression callbacks.
- `about-me-staff-preview.module.css` — responsive outline and staff-demo controls.
- `config.ts` — the supplied working syllabus specification; board alignment remains unverified.
- `activities.ts` — four-week Learn/Use/Perform/Review plan, draft activities, and unit-check rubric.
- `interactions.ts` — available voice/touch/corrective-feedback modes.
- `assets.json` — registers the reused Class 2 student-scene backgrounds; other media remain pending.
- `index.ts` — exports used by the lazy-loaded 110-level registry.

## Unit plan

The supplied specification defines ten target words, present-simple self-introduction patterns, consonant-cluster and clear-word-ending practice, and a five-sentence speaking task. It recommends 10-minute sessions, three to four times per week, with medium Marathi support when a learner is stuck. Use fictional identity details if preferred; do not request a full birth date, exact address, or school name.

The supplied document explicitly says it has not been verified line by line against Maharashtra State Board, CBSE, or ICSE textbooks. Keep `syllabusVerified: false`, activities unapproved, and the workspace student-locked until the existing review and publication process approves it.

Learn, Use, and Perform verify each of the ten vocabulary words, five sentence patterns, and seven role-play responses in order from microphone transcripts. Review and Unit Check require their defined evidence; they do not claim acoustic pronunciation analysis or assign a pronunciation score.

Start Lesson remains a staff-only rehearsal with draft-local activity IDs and no student progress. The student renderer is separate: it reuses Class 2's classroom scene styling, Miss Julie character, animation clips, and the shared authenticated lesson engine. The engine—not the presentation component—plays the configured teacher voice, requests microphone access on the learner's speak action, submits real recordings to Talkora recognition/evaluation, and saves progress through the existing progress service.

Authoring data is not a database lesson package. Student access still requires a matching, published database-owned Level, Lesson and Activity set, and an unlocked authenticated Class 3 student's progress record. The current manifest and backend contract still identify this curriculum as draft/unpublished; neither authoring flags nor this renderer fabricates database IDs or unlocks it.

The Grade 3 student presentation reuses `MissJulieCharacter`, Class 2's state-to-clip mapping, activity-specific scene backgrounds, responsive layout and reduced-motion-aware scene transitions. Teaching, speaking, listening, thinking, gentle correction and celebration reflect the shared engine's actual lifecycle.

The existing curriculum-studio route also fetches the school curriculum-map endpoints for its catalog/status panels. Do not open that route when the surrounding environment forbids database reads; this implementation and its tests were verified without starting the app or making database/API requests.
