# Class 5 · Level 2 — Health and the Doctor (`spoken-v2-g05-l02`)

Production-ready CEFR A2 spoken English classroom for Class 5 students (Maharashtra English Speaking Syllabus, 16 sessions, 4 weeks, 10–12 min/session).

## Architecture
- **Curriculum JSON & Evaluator:** `backend/src/curriculum/spoken-v2/health-and-doctor.json` & `health-and-doctor.ts`
- **Progress & Backend-Enforced Level 1 → 2 → 3 Unlocking:** `backend/src/services/health-doctor-practice.ts` + `backend/src/models/Progress.ts` (`healthDoctorPractice`, `healthDoctorReview`)
- **Voice & AI Routes:** `backend/src/routes/spoken-v2-health-doctor.routes.ts` mounted at `/spoken-v2-staff-voice/health-and-doctor` and `/spoken-v2-student/health-and-doctor`
- **Classroom UI (teacher/student parity):** `HealthDoctorClassroom.tsx`, `HealthSceneStage.tsx`, `health-doctor.module.css` (reuses `JulieGardenActor` without `fullBody=true` so real transparent WebM animations play, and reuses `SmartMicDock` for 8-state hands-free auto-mic + live sentence blanks)
- **Student Route:** `/student/health-and-doctor` (locked until Level 1 — Describing People — is completed in MongoDB `test`)
- **Publisher Script:** `backend/src/scripts/publish-health-doctor.ts` (dry-run default, `--publish`, `--rollback`)

## Safety
All clinic scenarios are strictly fictional and educational. The deterministic evaluator and Qwen system prompt forbid real diagnoses, medication names, or dosages. Transcript-only evaluation marks pronunciation as `unverified`.
