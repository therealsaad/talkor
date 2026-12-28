# Hello and Me — lesson-wide semantic validation (Phase 8.12)

The original eight rubrics remain unchanged. The additional 40 scopes
(22 practice and 18 independent recall) map to the exact authored revision,
prompt, complete ordered target array and independent flag. All 58 speaking
turns are accounted for: 48 have model-supported semantic scopes, ten
personal introduction turns remain local structural grammar checks, since
even a requested pretend name may be a real child's name. No pronunciation
or mastery score is inferred from transcript text. No authored narration,
UI, progress receipts, release gates, KG or other lesson content changes.

Both processes require TALKORA_HELLO_LESSON_WIDE_ENABLED=true and
TALKORA_SEMANTIC_RECALL_ENABLED=true (in addition to their existing
semantic opt-ins). Flags default off. The authenticated brain checks these
flags independently. Privacy/unknown inputs stay local. New scopes do not
change the legacy personalization/spaced-revision registry. Independent
feedback remains categorical, not answer-revealing.

In the Node process set shadow mode, TALKORA_SEMANTIC_LIVE_CHECK=YES and
TALKORA_SEMANTIC_NEGATIVE_PROBE_ENABLED=true (also set the negative probe
flag in the Python process). Restart both processes. Run:

    pnpm run check:semantic:hello

This tests 40 positive scoped Qwen decisions, 40 synthetic model negatives
through the authenticated opt-in probe, and 40 local negatives. Unavailable
and fallback outputs are not counted as model passes. Then run the existing
check:semantic:expanded for the original scopes. Disable the negative probe
flag after testing. Educator review, live acceptance and the existing release
gates are still required before authoritative approve mode. The suite is
synthetic, not a population-wide accuracy estimate or student certification.
