# Phase 5 — universal curriculum runtime audit

Status: additive implementation candidate on `feat/phase5-universal-curriculum-runtime`, stacked on the Phase 4 draft. No published curriculum, student progress or production service is changed.

## The important distinction

Talkora has 110 level-addressed authoring workspaces: KG plus Classes 1–10, ten levels each. Those addresses are a curriculum-authoring structure, **not** a statement that 110 lessons are published, approved, or playable by students.

The 110-level registry and `tools/verify-110-levels.cjs` deliberately keep staff preview workspaces separate from student release. Draft workspace configs stay `studentPlayable:false` and are served through the read-only staff curriculum explorer. The published/authorized student lesson package continues to come from MongoDB through `StudentLessonFastService`, `CurriculumAccessService` and the progress/unlock checks. This Phase 5 change does not change any workspace's publication state or release flags.

The 64-entry Spoken V2 authoring/development catalogue is also not interchangeable with the 110 address map. A catalogue entry is not a DB publication or a school/student entitlement.

## Existing student presentation paths found

| Server-authorized package | Current presentation | Phase 5 descriptor |
| --- | --- | --- |
| Published KG / ordinary curriculum lesson with activities | Existing KG route or shared ActivityEngine where that package is already used | `activity-engine / standard` for the shared package renderer |
| Class 1 First Day package (authorized v3/v4 pilot or published revision) | Existing ActivityEngine inside Class1Immersion | `activity-engine / class1-first-day` |
| Class 1 Hello and Me | Existing StoryPlayer with authenticated `spokenV2Practice` bookmark | `spoken-story` |
| Class 1 Colours | Existing StudentColours dedicated player, after the current school/student approval checks | `dedicated-page / class1-colours` |
| Class 2 draft acceptance package | Existing ActivityEngine, marked `localDraftAcceptance`; this does not publish the draft | `activity-engine / standard` with existing `g02-l01` configuration |
| Class 2 published spoken sequence | Existing guided adapters for Greetings, My Home and Toys and Play | `route` resume descriptor using the exact backend-selected route |
| Class 4 Likes and Dislikes | Existing dedicated spoken lesson route following the approved DB release | `redirect` to the exact approved route |

KG has its own authenticated resume and lesson experiences. This contract does not reroute KG into a Class 1/2 spoken player.

## Versioned runtime contract

The backend adds a versioned descriptor to the authorized lesson package and next-lesson response:

- Lesson runtime: `activity-engine`, `spoken-story`, `dedicated-page`, or an exact, allow-listed `redirect`.
- Resume runtime: `lesson` with the server-selected lesson/activity IDs, `route` with an allow-listed route, `blocked`, or `complete`.

The client dispatches from this descriptor. It keeps the legacy package fields during this transition for older responses and tests; the legacy fallback maps only already-existing, recognized student experiences. It does not infer publication from a grade, a URL, a workspace ID, a local-storage value or a browser-supplied activity ID.

The runtime descriptor is presentation metadata only. Every lesson/package request still passes through the existing authenticated DB authorization and sequential-unlock checks. A client cannot grant itself access by changing `runtime`.

## Visual and progress preservation

This increment reuses the current ActivityEngine, Class1Immersion, StoryPlayer and StudentColours components. It does not replace their UI, avatar, backgrounds, intro video, narration, audio receipts, activity completion or progress writes. It does not rewrite the Grade 0 KG resume service.

The server still decides the current activity from Mongo progress. The runtime contract only says which existing renderer should display the already-authorized package. Completion, mastery, progression, lesson unlocks and next-level selection stay in their existing server services.

## Teacher-preview boundary and parity

The 110-level teacher explorer is a read-only authoring/staff-preview surface. It is intentionally allowed to render draft content that student endpoints reject. It is not used as a source of student authorization and is not silently converted into a student player here.

For currently released student lessons, this contract allows the teacher-facing product to display the same runtime descriptor alongside its own authorized preview context in a later increment. That preview must be derived from the same immutable lesson/activity revision and media manifest, but with role-scoped access. Draft previews must retain their explicit `staffOnlyPreview` gate. This increment does not claim full teacher/student visual parity across 110 draft workspaces, because most do not yet have an approved student runtime to compare against.

## Explicitly not included

- Promoting any of the remaining 109 workspace drafts to student availability.
- Treating the 64 Spoken V2 catalogue entries as 64 DB-published lessons.
- Replacing KG's current experiences or moving it to the Class 1 renderer.
- Changing curriculum content, answers, activity order, unlock rules, XP or mastery thresholds.
- Creating parallel per-grade student lesson engines.
- Claiming school-wide publication, 110-level student coverage or teacher/student parity that the current DB publication evidence does not support.

## Acceptance checks

Phase 5 validation must cover:
1. All 110 workspace addresses remain present and draft/student locks remain unchanged.
2. Backend package and next-resume descriptors correspond to the existing authenticated routes.
3. Client lesson/resume dispatch honors the descriptor and preserves legacy responses.
4. Current KG, Class 1, Class 2 and Class 4 integration flows continue to pass.
5. Full backend build, client build, and the existing 110-level structure/staff-preview checks pass.

These checks validate compatibility with existing approved flows. They do not certify the remaining authoring workspaces as student-playable or prove all 110 lessons have been published.
