# Class 3 / Level 02 — My Family and Home

**Code:** `g03-l02` · **Design:** shared Talkora classroom · **Status:** authored draft

- `LevelExperience.tsx` — curriculum-studio preview; the student runtime is the shared authenticated lesson route.
- `config.ts` — beginner objectives, shared classroom theme, voice policy and privacy boundary.
- `activities.ts` — 13 vocabulary cards, five sentence patterns, seven role-play prompts, review and evidence-only unit-check authoring.
- `interactions.ts` — available voice/touch/corrective-feedback modes.
- `assets.json` — registers the reused Class 2 student-scene backgrounds; vocabulary pictograms use existing project icon assets.
- `index.ts` — exports used by the lazy-loaded 110-level registry.

## Learning sequence

1. **Learn:** meet each family/home word with a simple definition, say-it-slowly guide and teacher-spoken example.
2. **Use:** practise five beginner sentence frames.
3. **Perform:** complete seven short role-plays about an imaginary family and home.
4. **Review:** recall five words and use two sentence patterns.
5. **Unit Check:** speak three short sentences; evaluate transcript evidence only, never accent or acoustic pronunciation.

Children may use imaginary family details. The lesson must not ask for a real address or private family information.

The backend evaluator verifies vocabulary, sentence patterns and role-play responses from transcripts, accepting only the next unmet evidence target in sequence. Unit Check evidence does not claim acoustic pronunciation analysis or assign a pronunciation score.

These authoring records are not MongoDB `Activity` records and do not create student access. The student route requires a published database-owned Level, Lesson, Activity package, and normal authenticated progress access. Do not fabricate IDs or mark this draft published to bypass those requirements.
