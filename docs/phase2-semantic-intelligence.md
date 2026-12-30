# Phase 2 — Universal semantic intelligence

Status: implementation candidate on `feat/phase2-universal-semantic-intelligence`. This document does not authorize a merge, deployment, student rollout or provider switch.

## What is implemented

Phase 2 extends the existing semantic answer engine; it does not create a second teaching engine.

- Node resolves the authenticated learner, current published lesson and exact step. It selects a rubric only when lesson ID, revision, step ID, question, target list and assessment mode match the reviewed registry.
- The Node service applies bounded transcript normalization and privacy/instruction screening before a new phrase can be sent for semantic evaluation.
- For the 14 exact rows in `semantic-intelligence-expressions.json`, a safe unfamiliar English expression may be submitted for a meaning-based Qwen verdict when the separate V2 feature gate is enabled.
- Existing exact, finite and composed expressions continue through their existing paths. Explicit registered negative examples are not reclassified as novel paraphrases.
- Python returns only a scoped verdict: `match`, `partial`, `retry` or `uncertain`. Node remains authoritative for answer acceptance, retries, progress, mastery, memory, XP and unlocks.
- The existing lesson-scoped glossary and help-intent handlers answer known vocabulary questions locally with authored English/Hindi/Marathi explanations. Unknown terms are not sent to a free-form definition generator.
- Independent-recall prompts are repeated without revealing the expected answer.
- The optional Devanagari path uses a closed list of English sound spellings. It is not a Hindi/Marathi-to-English translation system and must not award English credit for a translated answer.

## Exact scope and current limits

The new open-ended wording path is restricted to the registered Grade 4 “Likes” semantic intelligence scope (14 step/revision entries). The mirrored Grade 4 lesson-wide rubric registry contains 12 rows. A matching lesson and exact revision are required on both services.

This is **not** evidence that every Talkora grade, lesson or all 110 curriculum levels has universal semantic coverage. Other steps remain on their existing validated paths unless separately registered, reviewed, tested and enabled.

## Feature gates

Keep these disabled until cross-service and educator acceptance is complete:

```env
TALKORA_GRADE4_SEMANTIC_ENABLED=false
TALKORA_SEMANTIC_INTELLIGENCE_V2_ENABLED=false
TALKORA_SEMANTIC_MULTILINGUAL_ENABLED=false
TALKORA_ADAPTIVE_RETRY_ENABLED=false
```

The corresponding Python service must have the matching Grade 4 and V2 flags. Node and Python must load identical registry content and revisions; the authenticated semantic-capabilities preflight compares registry fingerprints, effective flags, and explicit `semanticInputPolicy` / `semanticIntelligencePolicy` versions. Matching registry hashes alone are insufficient if the two services' screening or verdict prompts have drifted.

The following are separate concerns and must not be inferred from the Phase 2 flags:
- `TALKORA_SEMANTIC_EVALUATION_MODE=approve` is still required by the existing semantic approval path.
- The existing guided Qwen and universal semantic flags remain prerequisites.
- Cloud inference has independent provider/model/child-data/capacity/classroom/school release gates. Turning on semantic intelligence does not authorize cloud student traffic.
- A feature flag does not constitute educator sign-off, privacy approval, a provider data-processing agreement or proof of capacity.

## Failure and data-authority behavior

| Condition | Expected behavior |
|---|---|
| Unknown lesson, revision or step | Reject before model inference |
| Registered negative probe on student route | Reject before model inference |
| Obvious PII-shaped or instruction-shaped input | Reject before model inference |
| New safe wording while V2 flag is OFF | Feature-gate rejection; no inference |
| New safe wording on a reviewed scope while V2 is ON | Ask the configured canonical brain for a scoped verdict |
| Model outage/timeout for a new wording candidate | `uncertain`; no new mastery or progress credit |
| Invalid/unscoped model response | No accepted verdict |
| Explicit model `partial` or `retry` | Preserve the model verdict; do not upgrade to match |

The input filters are bounded screening, not a guarantee that all personal information has been removed. Do not send real learner speech to a cloud provider until school/minor-data processing terms, retention, location and subprocessors are documented and approved.

## Required validation before release

1. Run the Node Phase 2 semantic workflow and backend image/preflight workflow.
2. Run the AI repository offline test suite and container/TTS health jobs.
3. Verify Node/Python registry fingerprints and effective feature flags against the same commits.
4. Have educators review positive paraphrases, incomplete answers, wrong answers, Hindi/Marathi help, mic transcription variants and independent-recall behavior for every enabled step.
5. Exercise Sarvam STT → authorized Node route → canonical Python brain → Azure response → Node progress decisions using synthetic accounts first.
6. Verify service outage, timeout, invalid JSON, cancellation and rollback behavior.
7. Enable only a reviewed limited cohort after privacy, school and capacity sign-off.

No live database, student progress, production variables, credentials, S3 objects or deployed service is changed by this Phase 2 branch.
