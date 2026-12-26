# Class 3 / Level 01 - About Me Evaluation Design

**Code:** `g03-l01` · **Status:** draft implementation; release blocked · **Student access:** no published package verified

This document separates existing Talkora behavior from proposed Grade 3 assessment behavior. It does not approve the syllabus, publish database records, or authorize publication. The authored Grade 3 contract remains draft-only (`studentPlayable: false`); the student package loader has a guarded Grade 3 branch, but no live Grade 3 package has been verified.

## Current capabilities

### Grade 3 authoring

The local plan defines ten vocabulary items, present-simple sentence patterns, privacy-safe fictional details, four learning stages, and a separate Unit Check. The five draft activities remain unapproved. The staff preview can capture temporary transcripts in memory for display, but does not evaluate them, persist responses/progress, award rewards, or mark lesson completion.

### Shared student engine

The shared `ActivityEngine` owns the student voice turn: it plays Miss Julie's teacher turn through the existing voice service, waits for playback to finish before enabling microphone capture, obtains STT, submits the transcript, presents the returned feedback, and follows the shared activity-completion state. The Grade 3 presentation, transcript evaluators, and package-loader branch use this flow. The branch returns a Grade 3 experience only when the database package matches the approved contract; production package availability is unverified.

The shared `ActivityItem` contract supports controlled targets (`target`), prompts and models, and conversation goals (`conversationGoal`). Its `ActivityType` and `ActivityStage` values are engine enums; the Grade 3 labels `Learn`, `Use`, `Perform`, and `Review` are not themselves values in `ActivityStage`.

### Existing evaluation and progress

- For controlled speech, `VoiceService` uses the activity's server-owned target and the existing pronunciation provider to compare the expected text with the transcript. The result includes a 0-100 score and feedback. This is transcript/text evaluation, **not acoustic pronunciation-quality scoring**.
- For a general open response, the current fallback score is based on transcript length: at least three recognized words receives 85; fewer receives 55. That is not evidence that a Grade 3 learning objective was met.
- Miss Julie's conversation path can use `conversationGoal` and evidence accumulated through the existing `mergeEvidence`/`masteryFor` path. A Grade 3-only transcript detector now checks distinct target vocabulary and a narrow set of authored sentence frames for Learn, Use, Perform, and Review. It checks transcript text only, not acoustic pronunciation, fluency, or arbitrary grammar.
- For those four practice activities, the existing service may submit its server-owned 90 (`MASTERED`) or 75 (`COMPLETED_WITH_SUPPORT`) score only after the configured Grade 3 evidence is present. The Grade 3 path does not auto-complete at its turn bound when required evidence is missing.
- Learn requires transcript evidence for all ten distinct target vocabulary items before the activity is complete. Use requires the five authored sentence patterns; Perform requires the seven authored role-play targets. These are transcript checks, not acoustic pronunciation or fluency scores.
- Review and Unit Check require evidence of at least five distinct target words and all five taught introduction patterns. The Unit Check is explicitly `EVIDENCE_ONLY`; it does not claim a pronunciation score or produce a four-dimension rubric.
- `ProgressService` accepts a server-side 0-100 score and treats scores of at least 70 as correct. It does not accept or calculate four separate 1-4 rubric dimensions.
- Class 1 has its own authorized First Day activity keys, teaching-context builder, and evidence logic. Class 2 has a dedicated validated lesson contract and evidence path. Neither contract is a general Grade 3 evaluator.

## Draft backend contract and package boundary

Miss Julie's speech, microphone, STT, transcript submission, feedback, and progress remain in the shared engine. `backend/src/curriculum/grade3-about-me-contract.ts` defines the four practice mappings and a separately blocked Unit Check. The contract uses stable `activityKey` values, not database IDs, and does not create or load database records. A future package may use only database-resolved class, level, lesson, and activity IDs.

Published activity records must use the existing shared fields and behavior:

- Use `target` only when a response has one approved, fixed expected phrase suitable for the existing controlled evaluator.
- The four practice activities use the shared `CONVERSATION` type with existing `LISTEN_REPEAT`, `PRACTICE_ZONE`, or `ROLEPLAY` stages and Grade 3 `requiredConcepts` matched by the Grade 3 transcript detector.
- Do not treat `expectedPatterns`, `keywords`, or authoring success-criteria prose as evaluated evidence unless an existing evaluator explicitly consumes them for that behavior.
- Do not infer correctness or progress from TTS playback, microphone access, an unvalidated transcript, or a generic 70+ open-response score.
- Keep any future completion score server-owned. Do not translate the Unit Check's 1-4 ratings into a 0-100 score without an approved scoring contract.

The draft mapping is not a loaded or authorized package. Its stable activity keys must be joined to actual database-owned activity and lesson IDs by an approved backend integration; none are generated here.

## Database integration requirements

- Resolve the class, level, lesson, and each activity from verified database records. Their `_id` values and relationships must be supplied by the existing curriculum system; authoring keys are not substitutes.
- The activity records must use the existing `Activity` fields represented by the contract: `activityKey`, `type`, `stage`, `voiceEnabled`, `aiEnabled`, `allowMic`, `conversationGoal`, and `metadata`. The four practice activities require `metadata.conversationMode: 'OPEN'` and their configured `metadata.masteryEvidence`.
- The package loader is already integrated but fails closed unless the student is Grade 3, the matching Level is active and `PUBLISHED`, the Lesson is active with the correct `experienceId` and `studentPlayable: true`, and exactly five active Activity records match the Grade 3 contract. The authored drafts remain `studentPlayable: false`; do not alter that guard or synthesize packages.
- The Unit Check is student-runnable only as an evidence-only conversation. It requires the supported five-word and five-sentence transcript evidence; no acoustic pronunciation score or four-axis rubric is implemented or claimed.
- No registration, staging, publication, database read/write, or ID assignment was performed for this contract.

## Activity-by-activity assessment matrix

| Activity | Expected teacher speech and student response | Response mode and candidate shared type | Evidence required for correctness | What the backend can evaluate today | Is the 0-100 / 70 completion rule safe for this activity as authored? | Missing capability / new evaluation required? |
|---|---|---|---|---|---|---|
| **Learn - listen and find** | Miss Julie teaches all ten target words individually with meaning, pronunciation guidance, and examples. | Flexible response using shared `CONVERSATION` / `LISTEN_REPEAT`. | Transcript evidence for all ten distinct target vocabulary items before activity completion. | The Grade 3 detector checks each authored word in the transcript evidence. It does not assess pronunciation. | **Yes, for transcript vocabulary evidence only.** | No acoustic pronunciation score is supplied. |
| **Use - sentence builder** | Miss Julie models the five present-simple sentence patterns. | Flexible response using shared `CONVERSATION` / `PRACTICE_ZONE`. | Transcript evidence for all five authored sentence patterns. | Grade 3-specific checks recognize the authored forms; they do not score arbitrary grammar or personal-detail correctness. | **Yes, for those five patterns only.** | Broader variable-slot grammar and fluency scoring are not provided. |
| **Perform - role-play with Miss Julie** | Miss Julie invites responses to the seven age-appropriate role-play prompts. Fictional identity details are acceptable. | Conversational using shared `CONVERSATION` / `ROLEPLAY`. | Transcript evidence for all seven authored role-play targets. | The Grade 3 detector checks authored text patterns; it does not measure fluency or acoustic pronunciation. | **Yes, for the seven detected targets only.** | No acoustic, fluency, or broader grammar score is available. |
| **Review - listen and answer** | Miss Julie revisits vocabulary and sentence patterns, then asks the learner to recall words and retell the introduction. | Flexible recall using shared `CONVERSATION` / `PRACTICE_ZONE`. | At least five distinct target words and all five sentence patterns. | Grade 3-specific detectors report both evidence groups to the existing mastery service. | **Yes, for those two transcript-evidence groups only.** | The detector does not establish pronunciation, fluency, or a full rubric result. |
| **Unit Check - speaking reflection** | Miss Julie gives neutral instructions for five target words and a five-sentence introduction. Feedback must not claim accent or acoustic pronunciation was scored. | Student-runnable evidence-only `CONVERSATION` / `FINAL_TALK`. | At least five distinct target words and all five taught introduction patterns in transcript evidence. | The Grade 3 evaluator detects these two groups and completion remains subject to the shared server-side evidence/progress flow. | **Yes, for transcript evidence only.** | No acoustic pronunciation score, fluency rating, or four-axis rubric is available or claimed. |

## Unit Check evidence and retry

The current Unit Check is evidence-only: five distinct target words and all five authored introduction patterns must appear in recognized transcript evidence. If evidence is missing, the supported evaluator requests a retry; it does not claim that pronunciation, accent, fluency, or a four-dimension rubric was scored. Completion and progress remain owned by the shared server-side activity/progress services.

## Remaining release blockers

1. Confirm the Grade 3 database-owned Class, Level, Lesson, and Activity records through an authorized read-only audit. No production IDs or package availability have been verified.
2. An approved, non-destructive Grade 3 publication workflow and authorization are required if any package records are missing. Existing Class 1 publishing and Class 2 local draft seeding do not publish Grade 3.
3. Run actual authenticated browser, voice, microphone, retry, progress-persistence, and level-navigation checks only after a valid published package and student access are available.

## Required future phases

1. **Keep authoring drafts locked:** the checked-in contracts remain draft-only and do not create database records or IDs.
2. **Audit and publish through an authorized process:** confirm existing Grade 3 records and create only missing records using a reviewed, non-destructive workflow.
3. **Verify real student access:** after publication, test authenticated routes, voice, microphone, sequential progression, retries, progress persistence, and navigation.

## Implemented versus proposed

**Implemented today:** Grade 3 draft authoring content and staff preview; a guarded student-package resolver; transcript evidence detection for Learn, Use, Perform, Review, and evidence-only Unit Check; and shared-engine voice, microphone, retry, and progress integration. The staff preview uses teacher-only voice/STT endpoints and temporary, non-scoring transcripts; it is not the student progression/evaluation path.

**Not verified:** database package records or IDs, authorized publication, successful production student routes, and actual browser/voice/microphone/progress behavior. Acoustic pronunciation and fluency scoring are intentionally not claimed.

This document does not enable publication or certify a live Grade 3 student route.
