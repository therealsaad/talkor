# Spoken English V2 curriculum foundation

This isolated module describes 64 units from the supplied Grades 1–8 speaking syllabus. It does not seed, publish, migrate, register student routes or modify legacy curriculum or voice flags. Grade 3–5 uses three sessions/week (the lower end of the supplied range) for the initial budget; grade 1–2 four, grades 6–8 three. Each level is four weeks; baseline, midyear, final and showcase are separate annual events outside the 64 units.

## One engine, distinct experiences

Six reusable teaching modules: listen/repeat, visual vocabulary, sentence, conversation, role-play/speech, assessment. Six scene layout families: storybook, gallery, stage, explore, market, journey. All 64 units have distinct scene identifiers, planned palette and motion presets. Scenes are configuration, not 64 React applications. Artwork and animation assets are NOT yet produced; use a shared asset library of characters, expressions, props, background layers and motion tokens. Younger grades use larger targets, short instructions, playful but nonessential motion. Older grades use mature visual treatments and structured role-play. Mobile and desktop, reduced motion, captions, keyboard, contrast, no flashing, audio only on user action.

## Teaching contract

Each session: orient, model, practise, apply, observe, adapt. Backend owns order and completion; AI is scoped to the current objective. Use Marathi scaffolding according to grade profile, then return to English. Unclear recognition, silence or provider errors do not count as incorrect; offer retry or a model. Never force personal data or personal photos; allow fictional details. Do not store raw audio by default. No automated pronunciation score from transcript alone. Rubric: clarity, fluency, vocabulary, grammar on 1–4 where evidence exists; unknown remains unscored. Unit check: five target words and speaking goal; pronunciation and vocabulary >=3 only on validated evidence, otherwise supported revision or human review as needed. No model-driven unlock.

## Integration constraints

Existing Level index (classId, number) is unique, existing Progress references object IDs and curriculumVersion, and Class 1 pilot routing / universal voice allowlist explicitly distinguish legacy g01-l01. Use version-qualified identity, safe migration design, and explicit server-owned routing before any data write. No repurposing old IDs, no second progress collection, no blanket authorization. Existing voice provider settings remain unchanged; validated new session integration is a separate phase. The reference plan is 16 sessions, not a complete runnable classroom; other levels have scope, targets, themes and a schedule blueprint, not authored session scripts. No educator approval workflow added; content and release tests remain necessary. No new runtime or dependency.
