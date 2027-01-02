# Class 5 Level 1 — Describing People

**Stable IDs:** `spoken-v2-g05-l01` / `g05-l01`. The existing 16 session IDs, database release ID and order are preserved. No publishing script, student progress migration, new database, rollout flag or provider credentials are needed for these source changes.

## Classroom and syllabus

The supplied Maharashtra English speaking syllabus (pp. 6–7) specifies A2, 10–12 minute practice, 3–4 sessions per week, low Marathi support, ten core words, comparisons in six spoken sentences, TH sounds and word stress. This unit retains 16 Learn / Use / Perform / Review sessions across four weeks. Prompts now explain or model the target before a clearly stated speaking task; the practice builds from descriptions, through complete sentences, comparatives, sound practice and role-play, to reason-giving and independent description/comparison. The final task calls for six connected sentences. Session duration is a curriculum target, not a measured classroom result; the proposed classroom checks two localized practice responses and the original final assessed response per session, plus retries and optional teaching-word playback.

Student and guarded staff routes use the same classroom and programmatically transition through the same scene component. Miss Julie uses the existing transparent animated WebM pose layer, including speaking, listening, thinking, feedback and pointing. The dialogue sits over the class stage, with Julie and all six fictional pupils aligned on a common visual floor, responsive artwork, a large voice-state mic, actual completed-session progress, a sentence area and accessible typing. Staff retain a session selector for review; no simulated microphone-state buttons appear in the live lesson. Independent tasks do not expose answer hints or character biographies.

All six cast cutouts are present: Riya, Kabir and Aditya retain the existing artwork; Aarav, Meera and Anaya are new transparent WebP assets generated to match the existing cast. All five landscape scenes now use distinct versioned WebP artwork, including new Campus Courtyard, Pronunciation Studio and Assessment Stage images. Courtyard retains its dedicated portrait; the other portrait views use the matching landscape crop. The new art requires educator/device review. No narration S3 upload or verification is claimed.

## Voice and progress

- The existing Sarvam REST recognition runs with detected language metadata; detected English/Hindi/Marathi controls feedback language, and code-mixed recognition remains enabled.
- Authenticated configured AI provider feedback, conservative lesson-specific fallback, Azure teacher/word speech and existing signed student publication/grade checks.
- Multi-sentence/assessment turns have 24/28-second recording budgets using the existing bounded Sarvam story-retell transport limit. Microphone permission/autoplay failures pause instead of silently starting a recording; silence retries are bounded. Word playback cancels active capture before speech, then resumes one capture.
- Completion is acknowledged only after nonempty feedback audio is generated, playback finishes and the server cursor is confirmed. Missing audio or receipt fails closed for spoken and accessible answers; a failed acknowledgement can be retried idempotently. The server signs the rubric with a scoped receipt; immediate duplicate receipts are idempotent. Replay uses the separate review cursor. No pronunciation or fluency scores are inferred from a transcript or clip duration.

## Verification and remaining release gates

Standalone testing exercised 22 real evaluator cases, all 16 session IDs, six character paths, independent hint suppression and listening budgets. TS/TSX syntax was also parsed. New Jest unit and disposable-Mongo integration tests cover objective evidence, signed progress receipts, cross-learner denial, duplicate acknowledgement and isolated replay. The latest main CI was green before this hardening; the new PR must pass full CI independently. Real browser render and live Sarvam → configured AI → Azure school-device acceptance must still pass. The user-facing config's educator review/publication metadata is not changed by this code; CEFR syllabus alignment is not a claim of Maharashtra textbook approval. Do not merge/deploy merely on a standalone syntax pass.

### Release hardening and acceptance

- All sixteen existing session IDs, teacher prompt strings, narration revision and established progress fields remain unchanged. Distinct clause evidence prevents repeatedly reciting the same line to pass an independent challenge; the role-play requires a real question and interest, and the character mystery requires a clue. Independent and mystery feedback is answer-safe, including during provider failure.
- Each session now expects two distinct guided practice responses before its original assessed turn, with localized practice prompts and bounded retries. The 10–12-minute recommendation is still **not** a measured classroom duration. Educator and device review remain release blockers. See the rebuild work packages in docs/class5-level1-classroom-rebuild.md.
- Use the [Class 5 Level 1 acceptance matrix](../../../../../../docs/class5-level1-production-certification.md) for real-device, media, reporting, and publication sign-off. Synthetic receipts, source tests, successful deployments and a green build do not certify live student access.
