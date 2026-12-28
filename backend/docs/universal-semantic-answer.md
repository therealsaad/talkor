# Universal semantic answer validation (phase 2)

The shared evaluator uses an immutable, server-owned revision/step rubric registry.
The matching manifest in talkora-ai-private must be updated in tandem. Current
coverage: 48 non-independent supported practice turns across Hello and Colours.
Vocabulary, contextual questions and complete colour-sentence grammar are reviewed
as distinct criteria. Personal-name, rhyme/repetition-specific and independent
assessment remain on their existing local paths; future units need authored rubrics.

Exact existing rules are the fast path. For otherwise unsuccessful eligible pilot
attempts a bounded known expression may reach local Qwen. The strict response is
only scope plus match/partial/retry/uncertain. Partial never earns evidence.
For a service failure, only a pre-reviewed complete expression may match locally;
model-only expressions remain uncertain. Invalid scope or explicit model rejection
never becomes a match. No audio, student identity, free text or arbitrary prompts
are included in this evaluator. The learner's consent/release, current cursor,
rate limits and signed playback ACK remain authoritative.

Opt-in on both services: TALKORA_UNIVERSAL_SEMANTIC_ENABLED=true and
TALKORA_GUIDED_QWEN_ENABLED=true. Brain additionally requires
TALKORA_SEMANTIC_EVALUATION_ENABLED=true; backend uses
TALKORA_SEMANTIC_EVALUATION_MODE=shadow initially (approve only after review);
existing pilot allowlist and service authentication are required.
Deploy the brain first. No release flags or student records are changed by this PR.
