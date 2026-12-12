# Class 1 Level 2 — Colours (draft)
The canonical Spoken V2 catalog identifies this unit as Colours, distinct from legacy/Balbharati Class 1 levels. The new original 16-session plan follows the catalog's ten colours and “It is …” / “I see …” speaking patterns. Localized instructions and vocabulary support Marathi and Hindi. Four independent/recall sessions suppress model answers. Educator review is outstanding.

Staff preview: /school/spoken-v2/story/spoken-v2-g01-l02 (authenticated teacher or school administrator). The planning screen links to it. Both Hello and Me and Colours use Class1AdventurePlayer; the draft uses an intentionally temporary CSS rainbow studio and SVG swatches, existing Julie poses/pointing, the activity list and navigation. Voice controls are disabled; the preview does not request provider availability, record or persist practice, award mastery or unlock levels. No backend publication, KG, provider configuration, database or S3 changes.

Next release gates:
- Review the new lesson instructions, localizations, picture cues and assessment with an educator.
- Generate separate approved rainbow-studio background and verify its immutable asset hash.
- Generalize the authenticated server-side lesson/session registry with explicit release and progress scope, and align Qwen context with the separately managed AI repo. Do not accept client-selected curriculum context.
- Generate and review fixed Priya audio per session, verify private versioned S3 objects, then test authorized student PIN, Sarvam/Qwen/Azure, retries, independent responses and device/locale acceptance before publication.
- Run node --test tools/tests/spoken-v2-story.test.cjs and full CI. Automated tests alone are not classroom acceptance.
