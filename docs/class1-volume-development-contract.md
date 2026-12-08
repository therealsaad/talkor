# Class 1 Volume Track — Developer Contract

## Purpose and boundaries

The volume track is a separate, additive Class 1 curriculum. Its identifiers use
`g01-v##` and are intentionally distinct from the existing level identifiers
`g01-l##`. It does not publish, replace, unlock, or write progress to `g01-l01`
(First Day) or `g01-l02` (the existing textbook draft). The existing curriculum
publication and student-access gates remain unchanged.

The track reuses the authenticated student API, the existing `Progress` document,
the existing student voice service, and shared student lesson presentation
components. It does not create `Level`, `Lesson`, or `Activity` database records
for volume content, nor a parallel progress model.

## Stable identifiers

| Item | Identifier |
| --- | --- |
| Volume 1: Vowels | `g01-v01` |
| Volume 2: Two-Letter Words | `g01-v02` |
| Volume activity | `<volume-id>-a##`, for example `g01-v01-a01` |
| Volume 1 student page | `/student/class-1/volumes/g01-v01` |
| Volume catalog page | `/student/class-1` |
| Volume 1 video | `/lessons/class-01/volumes/g01-v01/vowels.mp4` |
| Volume 2 video | `/lessons/class-01/volumes/g01-v02/two-letter-words.mp4` |

Identifiers are permanent once shipped. Do not reuse a volume/activity ID or
derive a volume ID from a level number.

## Backend content contract

Volume definitions live under `backend/src/curriculum/class1/volumes/`.
`registry.ts` is the authoritative ordered registration point. Each definition
has a stable `id`, numeric `order`, title/description, publication state,
optional `prerequisiteVolumeId`, video URL, learning objectives, and ordered
activities. The shared definition type is exported from
`backend/src/curriculum/class1/volumes/types.ts`.

An activity has:

- Stable `id`, `type` (`MCQ` or `SPEAK_PROMPT`), stage, title, prompt, and order.
- For `MCQ`: visible `choices` and a server-only `answer`.
- Optional `spokenPrompt` for MCQ audio; keep the answer out of visible titles
  and prompts when a listening activity is intended.
- For `SPEAK_PROMPT`: visible prompt and server-only `acceptedAnswers`.
- Optional instruction/hint and expected duration.

Answer keys and accepted speech forms are never included in student responses.
The server evaluates and records submissions; the browser never declares an
answer correct. Student activity DTOs contain the stable activity ID, order,
type, title, prompt, choices (for MCQ), phrase (for speech), optional spoken
prompt, and required flag; they intentionally have no database `lessonId`,
`levelId`, or `activityId` reference.

## Student API and progress

All endpoints are mounted under `/progress`, require the existing authenticated
`STUDENT` role, and derive the student identity from the token:

- `GET /progress/class1/volumes` — published volume catalog and each student's
  status/counts.
- `GET /progress/class1/volumes/:volumeId` — published, unlocked volume,
  sanitized lesson content, and persisted progress.
- `POST /progress/class1/volumes/:volumeId/video-completed` — records the
  student's video completion event.
- `POST /progress/class1/volumes/:volumeId/activities/:activityId/attempts` —
  submits `{ answer, startedAt, hintsUsed, idempotencyKey }`; correctness and
  score are calculated by the backend.

Volume-specific progress is an additive `class1Volumes` field on the existing
student/class `Progress` record. It stores volume status, completed activity
IDs, attempt details, accuracy/time aggregates, and the video completion time.
The top-level legacy level records, XP, and curriculum publication version are
not repurposed for volume identity.

Volume 1 starts unlocked. A later published volume stays locked until its
registered prerequisite is complete. Only registered, published volumes are
listed or returned. An incorrect answer is recorded but does not complete an
activity; students can retry. A successful answer completes that activity
idempotently. Volume completion requires the video completion event and every
required activity.

## Client/content ownership

- Shared runner, catalog/student pages, service client, persistence/API
  integration, model, route, and registry are owned by Developer 1.
- For this Volume 2 implementation, the project owner specifically authorizes
  Developer 2's additive `g01-v02` registry entry; this does not authorize
  other registry or shared-infrastructure changes. The owner also authorizes
  minimal dynamic copy and optional `spokenPrompt` support in the existing
  volume types, DTO, and player for this implementation only; do not add another
  runner or activity engine. Developer 2 owns the Volume 2 content module
  `backend/src/curriculum/class1/volumes/g01-v02.ts` and its assets. Export one
  `Class1VolumeDefinition` with `id: 'g01-v02'`, `order: 2`,
  `prerequisiteVolumeId: 'g01-v01'`, and activity IDs `g01-v02-a01`, etc.
  Developer 2 must not edit the progress model/service or routes.
- Volume assets use
  `client/public/lessons/class-01/volumes/<volume-id>/`. Keep each video below
  the repository's 10 MiB public-video budget, preserve original source media,
  and verify the optimized copy remains clear and playable before registration.
- Reuse the existing Miss Julie character/voice, microphone/transcription
  service, student lesson feedback UI, and current navigation patterns. Do not
  modify the existing First Day or textbook-draft content to add a volume.
