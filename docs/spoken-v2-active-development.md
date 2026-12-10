# Active curriculum development scope — Spoken V2
The 110 legacy addresses (KG through grade 10, 10 per grade) remain intact for existing students, historical data, voice safety and regression tests. Only 64 new version-qualified plans (grades 1–8, levels 1–8) are in active development; KG, grades 9–10 and levels 9–10 of grades 1–8 are outside this scope (46 legacy addresses). Do not delete legacy folders or repurpose g01-l01: the old First Day and new Hello and Me are different lessons. No database migration, publication, route replacement or unlock is performed by this change.
 
## Team structure
- backend/src/curriculum/spoken-v2/catalog.json: canonical level objectives, vocabulary, scene/layout/motion and schedule
- backend/src/curriculum/spoken-v2/localization.json: Marathi and Hindi support, aligned to canonical English
- client/features/lessons/spoken-v2/: active frontend authoring registry and shared story renderer location (renderer pending); generated manifest is not hand-edited
- client/features/lessons/grades/: existing legacy workspaces remain for compatibility; do not author additional V2 lesson code there
- Existing asset directories stay intact; future V2 assets use version-qualified paths, reusable props and scenes. No 64 standalone React players.
 
After a catalog edit run node tools/sync-spoken-v2-manifest.cjs --write; commit generated manifest with sources. CI checks deterministic projection, exact 64 identities, trilingual coverage, unique scene keys, no student publication, plus backend schema and localization tests. Legacy 110 checks are still required until a version-aware runtime migration and real acceptance are complete. The existing educator curriculum-map page links to ?curriculum=spoken-v2 for read-only plans; existing live legacy staff/student routes are unchanged.
 
## Teaching and experience rules
Simple English, grade- and ability-appropriate language, one short instruction at a time, listen/model/speak/practise/adapt, positive correction without shaming, Marathi and Hindi scaffolding on request, return to English target. Never require a real name or personal details for speaking practice. Use polished, vivid generated story banners, bright but legible colors, animated scene-specific props and expressive Miss Julie; all levels should feel different, not recolored cards. Shared components, explicit scene assets, reduced-motion and mobile/landscape support. No flashing or excessive decoration that interferes with speech. Actual art, animations, learner runtime, versioned database/voice authorization and progression remain future work, not implied by a catalog entry.

## Protected KG scope
KG is a maintained existing product, not a migration target. Preserve all ten KG workspace addresses, currently playable levels, assets, existing bilingual teacher behavior, microphone, intro, audio receipts, map, rewards, resume and tests. No KG curriculum or runtime edits as part of Spoken V2. Shared localization uses the original English UI and font on legacy student routes; the new student language selector is limited to grades 1–8. Shared public login remains multilingual. New changes must not change KG access, layout, progression or media. Keep all KG regression checks.
