# Shared Class 1 Spoken V2 teaching registry

## Scope
This refactor follows README sections 7–10 and 17. It is a compatibility migration, not a curriculum publication. The active registry contains the existing Hello and Me release only. Class 1 Level 2 Colours remains the draft from PR #208. The separate legacy/Balbharati ten-level track and KG remain untouched. The Spoken V2 catalog has eight planned units per grade; catalog presence does not grant voice or student access.

## One shared pipeline
- `curriculum/spoken-v2/teaching-registry.ts`: explicit reviewed units; validate exact catalog session sequence, vocabulary, supported models and release identity. Build the server-owned bounded Qwen packet. Independent and recall tasks (marked independent for the backend) never go to Qwen.
- `curriculum/spoken-v2/teaching-feedback.ts`: shared recognition-only feedback and Hindi/Marathi bridge. No raw transcript leaves Node for Qwen, and no mastery score or advancement is inferred.
- `curriculum/spoken-v2/fixed-narration-manifest.ts`: common Priya voice, content-addressed grade/level/revision paths. A new immutable revision is required if audio tempo or other rendering settings change. V1 and V2 Hello audio keys and text are unchanged.
- `services/spoken-v2-teaching-access.ts`: exact registered session plus its explicit publication adapter; authenticated student and school identity, and same lesson release rechecked before evidence write. Staff never writes practice. No migration of the existing Hello practice field.
- Shared voice handler retains Sarvam recognition, authenticated Qwen coaching, bounded Azure synthesis and S3 integrity checks. The existing wire format and UI remain compatible. Qwen failures retain authored feedback.

## Paired AI work
Private AI PR #37 is updated with an explicit support-only session registry, exact grade/level/release identity checks, and synthetic second-unit tests. This remains unmerged pending its own CI/review; no inference service was deployed or live provider credentials used. Keep existing flags off for unapproved releases. The AI service is private and does not need student records.

## Adding a real new level
1. Educator-review localized prompts, independent/recall boundaries, and content rights. Use the existing canonical catalog. Register a complete server-owned unit only after approval.
2. Generate and review versioned Priya narration offline and upload with existing authorized private S3 workflow. Verify the manifest and all files; never generate on a student request.
3. Mirror reviewed support prompts in the private Qwen registry and run paired contract tests. Keep Qwen opt-in and authored fallback.
4. Add a release adapter with actual student-level entitlement and progression/lock checks, independent level-scoped storage, publication and rollback. Existing Hello-specific bookmark, next-lesson, map and progress code still requires a coordinated migration before another level can be student-playable. A registry entry alone is insufficient.
5. Connect the same UI to the authorized release, then verify PIN, resume, cross-level/grade access denial, real multilingual mic-to-speaker behavior and no model disclosure for independent tasks.
6. Review and publish only after media, educator, device and privacy acceptance. No automatic production mutation.

## Tests
The CI workflow now explicitly includes `tests/unit/spokenV2TeachingRegistry.test.ts`: synthetic two-unit isolation, immutable Hello audio keys, malformed registry, exact scope, revocation and staff non-persistence. Existing curriculum, media, multilingual and browser checks remain required. Source-level checks are updated to assert the shared handler, not removed. No full CI or classroom acceptance is claimed until observed.
