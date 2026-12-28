# Hello and Me: reference garden V3

Scope: the published `spoken-v2-g01-l01` student player only. The concept image is a visual reference, not a static screen. The clean generated garden contains no dialogue or controls; the React player supplies the lesson sign, activity board, HUD, cloud, microphone dock and real progress. Miss Julie retains the existing animated identity. Staff preview, KG, other lessons, curriculum and historical records are not migrated.

## Required new artwork
Install the supplied WebP at `client/public/spoken-v2/hello-and-me/garden-stage-v3.webp` before merging. It is 420,928 bytes; SHA-256:
`34928046c1d09fa5ab8d9ba085e7557a77104b1110bdfb3c7691884c635de19f`.
The separate ZIP contains that exact relative path. The connector cannot transport the binary from the generated-file workspace in this session. The old landing image is no longer a fallback; a missing image produces an explicit unavailable-art state and neutral CSS background. The root story test requires the new WebP and its hash; the published PIN browser test requires the actual image to load. Do not waive these checks.

## Voice
The existing authenticated Sarvam-to-Qwen-to-Azure route is preserved. STT language metadata is preferred; a narrow lexical fallback handles clear Hindi and Marathi cues even if STT metadata is missing or English. Shared Devanagari script or ambiguous Romanized terms alone cannot choose a native voice. Wrong-language or uncertain Qwen native output falls back to the authored lesson support; independent answers remain hidden. Azure reads the native explanation followed by the English return cue; the cloud shows both, with the actual response language. No raw learner transcript is sent to Qwen or stored by this change. Microphone retry remains bounded and starts only after playback. English remains the target; there is no lesson speech-language selector.

## Release acceptance
1. Extract the ZIP into the repository root on the PR branch, verify the SHA, commit the artwork, push, and run full CI. Existing CI covers the structure and browser artwork tests plus the new voice unit cases.
2. Check desktop, 390 px portrait, and phone landscape. Confirm that the sign/board aligns, large captions remain readable, keyboard/stop controls work, and the scene never falls back to legacy art.
3. With authorized staging accounts and real providers, check English, Hindi, Marathi, mixed-language and unclear speech; confirm that the native explanation is audible in Azure, followed by English, then a bounded new listening turn. Confirm actual student PIN resume and the existing progress-only behavior.
4. No deployment or production acceptance is implied by this source change. The generated art, CI, visual review and real-provider acceptance must all be present before school rollout.
