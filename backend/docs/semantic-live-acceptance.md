# Phase 3: live semantic acceptance and adaptive retries

Run the existing local Python brain and Ollama Qwen with
TALKORA_GUIDED_QWEN_ENABLED=true, TALKORA_SEMANTIC_EVALUATION_ENABLED=true,
TALKORA_UNIVERSAL_SEMANTIC_ENABLED=true, and the existing shared service credential.
From the backend, set TALKORA_GUIDED_QWEN_ENABLED=true,
TALKORA_UNIVERSAL_SEMANTIC_ENABLED=true, TALKORA_SEMANTIC_EVALUATION_MODE=shadow,
and TALKORA_SEMANTIC_LIVE_CHECK=YES. Keep your configured service URL/key.

- pnpm run check:semantic:live (10 synthetic checks)
- pnpm run check:semantic:live --all (58 checks, including 48 registered rubrics)

A positive model case requires QWEN_SEMANTIC provenance and a match.
Fallback, invalid results, timeout and rejection do not pass a model case.
The report contains synthetic case names, step identifiers, verdicts and timing;
no student data, service credentials or audio are sent or written.
CI runs offline mock coverage; running this command against the live brain is
separate and must be performed by the operator. Do not interpret passing CI
as live model acceptance.

Optional TALKORA_ADAPTIVE_RETRY_ENABLED=true enables authored decision-specific
feedback in approve mode only, with existing pilot access and release gates.
Partial sentences prompt a complete English sentence, incorrect answers refocus
on the question, and uncertain answers ask for a clear repeat. No feedback
issues an approval ticket, changes the cursor or reveals independent recall.
No attempt history or new persistence is introduced. Shadow remains observation
only; prior flags and the signed playback ACK workflow are unchanged.
