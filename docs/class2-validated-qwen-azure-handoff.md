# Phase 2 — validated Qwen → Azure handoff

The existing canonical Python 8002 brain can collect Ollama NDJSON with TALKORA_QWEN_NDJSON_ENABLED=true. The companion AI branch feat/validated-qwen-stream-timing adds first-content, completion and validation measurements. It depends on the Qwen 16K warmup branch. No raw token or incomplete JSON is passed to Azure: the full advisory response must pass the Python guard, Node teaching checks and existing MongoDB voice-session save before the handoff begins.

## Opt-in local test

Keep the existing authenticated, authorized Class 2 Level 1 pilot. Use the existing local Qwen model, service key, Sarvam and Azure credentials. Never put credentials in browser configuration. On the Python brain set:

- OLLAMA_MODEL=talkora-qwen:16k
- TALKORA_CLASS2_QWEN_PILOT=true
- TALKORA_QWEN_NDJSON_ENABLED=true

On the Node backend set:

- CLASS2_SHARED_BRAIN_ENABLED=true
- TALKORA_VALIDATED_AZURE_HANDOFF_ENABLED=true

On the client set NEXT_PUBLIC_TALKORA_VALIDATED_AZURE_HANDOFF_ENABLED=true and restart/rebuild. Keep all existing access and local draft real-voice flags unchanged. No new publication or progress authority is granted.

When audio is enabled, the client opts in on transcript submission. Only a saved, nonfinal, grounded Class 2 AI support turn is eligible. The server rechecks activity access, then starts Azure synthesis without waiting for the next browser request. The response advertises the authorized audio session ID. The existing signed audio route retrieves exact saved wording and language, never browser-supplied text; it can reuse the single-use prepared audio only for the same student, school, auth visit, session, activity, text and language. If preparation fails or expires, the same authorized Azure path retries normally. No alternate TTS provider. A support-only receipt cannot acknowledge mastery or advance an activity. Final-turn audio, fixed Priya narration and authored fallback retain their existing contracts.

Audio is transient process memory (maximum 16 entries, 2 MiB per entry, 15-second lifetime), not S3, MongoDB or a shared browser cache. Logout/visit changes cannot claim earlier audio, cancellation aborts matching pending synthesis, and unclaimed entries expire. The pilot uses the existing Azure REST progressive response transport and deliberately buffers the complete short audio for signed delivery. Persistent Azure connections, signed progressive browser playback, continuous interruption and full classroom telemetry are separate phases. This is not unvalidated token-to-speech or a claim of measured sub-second voice latency.

## Verify

Run Python and Node unit suites and client build/tests. On actual local hardware compare the same supervised short grounded support requests with and without the handoff. Record numeric Qwen firstContentMs, doneMs, validatedMs, Azure firstAudioMs, handoff durationMs/waitMs, and actual browser speech-end-to-audio-start separately. Test deterministic fallback, invalid output, cancellation/disconnect, expired or mismatched authorization, disabled flags and nonfinal progress rejection. Never include learner transcripts, audio or credentials in logs/reports. Educator review and local classroom acceptance remain mandatory. No actual voice latency is bundled.
