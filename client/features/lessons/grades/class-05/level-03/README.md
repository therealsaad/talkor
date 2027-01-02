# Class 5 · Level 3 — Shopping and Bargaining (`spoken-v2-g05-l03`)

Staff-preview CEFR A2 spoken English classroom for Class 5 learners (Maharashtra English Speaking Syllabus, 16 multi-turn sessions, 4 weeks, duration requires educator review).

## Architecture
- **Multi-turn Curriculum & Evaluator:** `backend/src/curriculum/spoken-v2/shopping-and-bargaining.json` & `shopping-and-bargaining.ts` (all 10 required words + 46 structured interactions across 16 sessions)
- **Progress & Sequential Unlocking (L1 → L2 → L3 → L4):** `backend/src/services/shopping-bargaining-practice.ts` + `backend/src/models/Progress.ts` (`shoppingBargainingPractice`, `shoppingBargainingReview`)
- **Voice & Dynamic Role-Play AI Routes:** `backend/src/routes/spoken-v2-shopping-bargaining.routes.ts` mounted at `/spoken-v2-staff-voice/shopping-and-bargaining` and `/spoken-v2-student/shopping-and-bargaining`
- **Classroom UI:** `ShoppingBargainingClassroom.tsx`, `ShoppingSceneStage.tsx`, `shopping-bargaining.module.css` (animated Miss Julie WebMs without `fullBody`, shared staged `SmartMicDock`, multi-turn progress pills, V/W pronunciation studio, fictional play-coin product chips)
- **Publisher Script:** `backend/src/scripts/publish-shopping-bargaining.ts` (read-only status; write flags refused until evidence-bound delegated release)

## Honest Asset Status
13 WebP environment files (6 unique 3D Bazaar Square environments in landscape + portrait + `level-thumbnail.webp`) and 3 reused Class 5 cutouts are verified on disk. Remaining quota-blocked assets are explicitly enumerated in `assets.json` (zero fake silhouettes or broken image URLs).

## Release boundary
The signed interaction chain and feedback receipt must be verified in CI. Student publication is fail-closed until real-device Azure/Sarvam, contextual teaching, educator, and delegated-release acceptance are recorded. No browser TTS, simulated audio completion, or client-supplied rubric may advance progress.
