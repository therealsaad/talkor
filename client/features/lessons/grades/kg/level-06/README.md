# Kindergarten Level 6 — vowel garden

**Code:** `g00-l06` · **Curriculum Studio status:** DRAFT · **Student release:** gated, not published by this preview.

## Curriculum

Miss Julie introduces A, E, I, O and U in order. The student hears one displayed vowel, speaks it into the microphone, and advances automatically only after server-side recognition confirms the current vowel. Incorrect or unclear responses remain on the same vowel. There is no Next button or extra activity.

The student route and backend progression flow are implemented, but the lesson remains a draft. The staff preview at `/school/kg-preview/level-6` plays the real lesson without creating student progress; the separate Curriculum Studio editorial status is not publication. Non-production student access additionally requires `KG_LEVEL6_STUDENT_ENABLED=true`, the valid local video at `backend/private-media/kg/level-06/vowels-introduction.mp4`, same-school school-administrator approval, and completed Level 5. Production access is disabled.

- `activities.ts` contains five vowel-only staff review beats, all `approved:false`.
- `config.ts` deliberately preserves `studentPlayable:false`, `syllabusVerified:false`, `boardReviewRequired:true`, and requires the complete introduction.
- The student route reuses the standalone Level 5 jungle background and a CSS-built board. Existing apple, elephant and orange pictures are reused; igloo and umbrella illustrations remain missing.
- `assets.json` records those existing assets and omissions. The supplied `D:\vowels.mp4.mp4` is byte-identical to the staged introduction. It is stored outside the public web root and streamed through the existing backend range service using a student watch ticket or a separate short-lived educator-preview ticket; no external video host is used.
- `LevelExperience.tsx` remains a staff-only preview. The student route uses the separate authenticated continuation service.
- The video service currently supports a fixed local file path for non-production only. Existing S3 infrastructure is for audio and no Level 6 video object is configured or assumed.

## Release blockers

1. A KG teacher validates the vowels, pronunciations, examples, and sequence against the actual KG syllabus; the plan remains `syllabusVerified:false` until then.
2. Keep production access disabled until the media packaging and release-approval workflow are reviewed for the production hosting environment.
3. Produce and approve optimized, accessible igloo and umbrella illustrations, and review all reused images and animation/audio behavior.
4. Complete supervised browser acceptance for microphone permissions, speech recognition, narration, retry/resume, and final completion before any student release.

**Staff preview:** `/school/kg-preview/level-6` and `/school/curriculum-studio/0/6`. Both are staff-only; the lesson preview labels itself **Draft**, and Curriculum Studio reports editorial status and live school publication separately. Preview speech checks are ephemeral and do not update student progress. Level 6 is not listed on an unapproved student’s map. Do not enable it for production yet.
