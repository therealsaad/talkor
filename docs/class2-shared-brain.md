# Class 2 shared Python brain integration

Requires reviewed companion AI PR #24 in therealsaad/talkora-ai-private. This optional migration uses the existing 8002 authenticated brain endpoint, not a new service or database.

- Existing app authorization and curriculum review/draft gates remain authoritative.
- Enable CLASS2_SHARED_BRAIN_ENABLED=true on Node and TALKORA_CLASS2_QWEN_PILOT=true on Python only after both revisions are present. Configure the existing matching TALKORA_SERVICE_KEY (minimum 32 characters) without exposing it. Keep Python on loopback; OLLAMA_MODEL defaults to talkora-qwen:16k for this new coach.
- Node projects the authorized activity objectives, teaching/listening material, question, language hints and saved activity evidence counts; no personal memory strings or raw history. Independent checks skip generative coaching. Existing accepted and subsequent retry policy is unchanged.
- The caller keeps authored feedback on timeout/rejection; no direct or cloud fallback on the new route. Leave the new flag off to preserve legacy behavior.
- Source review, live Qwen output, microphone, TTS, PDF indexing and full long-term learner memory remain separate acceptance work.

Run backend unit tests including class2GroundedContext.test.ts and class2Qwen.test.ts. Rollback: disable CLASS2_SHARED_BRAIN_ENABLED (no migration).
