# Class 1 Level 1 — cinematic Hello and Me

## Scope
The published `spoken-v2-g01-l01` student route now renders the cinematic scene. The staff rehearsal and all other lessons remain on the existing player. Existing PIN login, Mongo lesson identity, 16 canonical sessions, progress callback, provider routing, and cancellation behavior are unchanged. No publication script or database migration is required for an already-published release.

## Required artwork
Place the separately generated, clean 16:9 WebP at `client/public/spoken-v2/hello-and-me/garden-stage.webp`. The artwork is a background plate only; no words, microphone, or action tiles are baked into it. The connector cannot upload this binary in the current environment, so it is supplied as a separate ZIP containing the exact repository-relative path. Extract the ZIP at the repository root and commit the WebP to the redesign branch before marking the PR ready. Until then the player uses the existing approved world image as a fallback; that is not the intended visual target. Original animated Julie poses remain in use, not a newly rigged seated character.

## Smaller changes
1. Dedicated student-only cinematic layout, separate responsive CSS, accessible action board, journey and settings.
2. Cloud shows the actual server narration text and feedback, with explicit feedback language and localized instruction support. English remains the learning target.
3. Listen-only playback uses the existing authenticated prompt API, without requesting microphone permission or recording progress. Speak/Try use existing bounded voice turn. Act offers existing props/models only where allowed.
4. Localized labels, actual saved practice count, original animated Julie and reduced-motion behavior.
5. Updated static contracts and browser PIN/locale/responsive regressions. No grading or fabricated rewards.

## Verification
From repository root: `node --test tools/tests/spoken-v2-story.test.cjs`.
From client: `pnpm exec tsc --noEmit --incremental false`, `pnpm build`, and run the existing Class 1 intro browser fixture as configured by its prerequisites.
Test on the actual desktop and a mobile device: artwork placement, Hindi/Marathi labels and captions, listen-only no mic permission, Speak/Try recording and cancellation, current session navigation, persistence after login, and actual provider responses. Use authorized test accounts, not children's personal information. Existing real provider/device verification and educator/privacy authorization remain required. Do not merge or call this production-accepted before the artwork and checks are complete.

## Automatic speech language (published student only)
Sarvam receives a per-request automatic language/codemix override; the global provider settings and KG behavior are unchanged. The lesson ignores UI language when selecting coaching speech. The server uses only allowlisted STT metadata (hi-IN, mr-IN, en-IN), never guessing Hindi versus Marathi from their shared script. Unknown codes receive simple English support. Hindi/Marathi responses use the existing bounded optional Qwen coach and a server-authored localized lesson bridge, with a canonical English cue/model only where permitted. Azure uses a single SSML request with Hindi Swara or Marathi Aarohi followed by the configured English voice; the caption displays both parts. Existing automatic retry starts listening only after full playback, once per turn. On the next English input, the reply returns to English. No raw child transcript goes to Qwen. This remains curriculum-grounded support, not arbitrary open-ended translation or a validated assessment. No lesson language picker; app-level visual locale remains separate.
Real-provider verification must include Hindi, Marathi, Romanized recognition, code-mixed speech, switching back to English, unknown metadata, independent questions and cancellation. Run `pnpm exec jest --runInBand tests/unit/spokenV2HelloVoice.test.ts` in backend in addition to the previous checks. New scene light, aura and wave animations use voice state, not simulated mastery.
