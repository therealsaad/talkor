# Class 1 shared adventure player V4

## Scope
Based on merged PR #206 and the approved visual reference. Hello and Me remains the only student Spoken V2 route connected to this player. `Class1AdventurePlayer` takes a localized lesson plan, presentation title, grade/level label, backdrop, art revision and vocabulary renderer. Later levels must use the same component, not fork its layout. A lesson-specific wrapper selects reviewed data. The authenticated voice API still restricts requests to the 16 Hello and Me session IDs: do not widen the allowlist until each curriculum has a server-owned release contract and migration tests. No KG changes, data migrations, new curriculum publication or provider changes.

## Navigation and gestures
My Journey stops the active voice turn and navigates to the existing authenticated `/student/levels` map, which owns locking and level navigation. Lesson activities opens the 16-session trail, not a fabricated achievement map. Dots show saved practice from the existing API plus the current position. They never claim mastery. Listen/Speak/Act/Try remain functional. Act shows canonical vocabulary illustrations; recall and independent activities omit answer text and use neutral numbered accessible labels. Julie uses original transparent WebM animations, including pointing during idle picture exploration. Listening, teacher speech and processing override pointing. Reduced-motion and hidden-tab stills remain. No new character video asset is claimed.

## Background
New clean generated courtyard: `client/public/spoken-v2/hello-and-me/garden-stage-v4.webp`, 1672 × 941, 243578 bytes, SHA-256 `12b6e6c56231b8a5d9a36546e85f44ade82d68d89c170ba65014a9714f768ffc`. No teacher, text or controls are baked into it. Apply the supplied binary patch on this branch and commit the WebP; do not commit the patch itself. V3 stays immutable. Missing V4 art is visible as unavailable and fails the required structure/browser checks. No silent old-art fallback.

## Acceptance
- Run `node --test tools/tests/spoken-v2-story.test.cjs`, then `node tools/run-ci-locally.mjs --changed` and full GitHub CI. A source check is not a browser run.
- Verify actual school PIN, restored session, map opens and locked levels remain inaccessible, all 16 sessions, gesture changes, speaker and mic, Hindi/Marathi English return, no answer models on independent recall, portrait and landscape at 390×844 / 844×390, reduced motion.
- Type instead is not added: the current student endpoint expects speech audio and a typed answer must not silently count as spoken practice. A separately authorized text practice contract is needed if enabled.
- Later Class 1 levels need their own reviewed curriculum, artwork, fixed narration, voice context, and authorized release; no other lesson is published by this PR.
- Keep this PR draft until asset installed, CI green, educator and device review complete; no production deployment inferred. Follow README sections 7–10 and 17.
