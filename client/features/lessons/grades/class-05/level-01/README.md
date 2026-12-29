# Class 5 / Level 01 — Describing People (`spoken-v2-g05-l01` / `g05-l01`)

**Theme:** The Friendship & Personality Adventure (CEFR A2, Term 1, 16 Sessions)  
**Editorial Status:** `draft` (`staffOnlyPreview: true`, `studentPlayable: false`)

## What Is Implemented
- **16-session curriculum data:** `backend/src/curriculum/spoken-v2/describing-people.json` & `describing-people.ts`
  - Week 1 (Learn): Welcome to Friendship Campus, Appearance (`is` vs `has`), Personality & Feelings, Actions & Positive Qualities
  - Week 2 (Use): Complete Sentences, Fictional Friends, Comparatives (`-er + than`), Advanced Comparisons (`more` / `-ier`)
  - Week 3 (Perform): TH Pronunciation Studio (`/θ/` vs `/ð/`), Word Stress & Rhythm, Guess the Character, Meet a New Classmate
  - Week 4 (Review & Assess): Describe & Explain (`because`), Compare Two Characters, Independent Speaking Challenge, Final 6-Sentence Assessment
- **Original Class 5 WebP artwork** in `client/public/lessons/class-05/level-01/`:
  - `discovery-garden-landscape.webp` (199.9 KB)
  - `teamwork-library-landscape.webp` (122.7 KB)
  - `campus-courtyard-portrait.webp` (114.9 KB)
  - `char-kabir.webp` (39.2 KB, transparent cutout)
  - `char-riya.webp` (49.2 KB, transparent cutout)
  - `char-aditya.webp` (42.0 KB, transparent cutout)
  - `level-thumbnail.webp` (57.4 KB)
- **Staff voice backend route:** `backend/src/routes/spoken-v2-describing-people.routes.ts` mounted under `/spoken-v2-staff-voice/describing-people`
  - Sarvam STT (`detectLanguage: true`) + universal Talkora AI provider + deterministic fallback + Azure TTS
  - Optional accessible text input (`/accessible-turn`) strictly excluded from pronunciation/fluency scores
- **Cinematic classroom UI:** `DescribingPeopleClassroom.tsx`, `SmartMicDock.tsx`, `SceneStageContent.tsx`, `describing-people.module.css`
  - Large circular state-coded microphone (teaching, listening, detecting, thinking, retry, accepted, paused, error)
  - Animated sentence blanks and live transcript dock directly below the microphone
  - Screen rotation (`useClassroomDisplay.rotate()`), fullscreen, language help (`EN`/`HI`/`MR`), mute/unmute, pause/resume

## Remaining Gates Before Student Publication
1. Generate remaining 6 assets blocked by image-generation HTTP 429 quota (`campus-courtyard-landscape`, `pronunciation-studio-landscape`, `assessment-stage-landscape`, `char-aarav`, `char-meera`, `char-anaya`) and upload all approved media to S3.
2. Live voice E2E certification with active Sarvam, Qwen/cloud inference, and Azure credentials.
3. Educator review against Maharashtra State Board textbook alignment (syllabus PDF notes CEFR-only mapping).
4. Canonical MongoDB idempotent curriculum registration and student route enablement after approval.
