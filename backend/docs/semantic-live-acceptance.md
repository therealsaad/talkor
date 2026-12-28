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


## Windows: configure both running processes

A successful /v1/brain/ready response checks the configured Ollama model is
loaded. It does not exercise the warmup response contract or semantic endpoint.
Python does not inherit environment changes made in a different PowerShell
window. Restart the brain after setting the three flags in its own terminal:

```powershell
$env:TALKORA_GUIDED_QWEN_ENABLED="true"
$env:TALKORA_SEMANTIC_EVALUATION_ENABLED="true"
$env:TALKORA_UNIVERSAL_SEMANTIC_ENABLED="true"
$env:OLLAMA_URL="http://127.0.0.1:11434"
$env:OLLAMA_MODEL="qwen3:4b-instruct"
# Set TALKORA_SERVICE_KEY to the existing shared key in this process.
python -m uvicorn server.main:app --host 127.0.0.1 --port 8002
```

Run from the brain's talkora-ai-starter directory with its virtual environment
active. Keep the approved alias in guarded production. For development only,
if using a different installed runner, set OLLAMA_MODEL in Python and the same
TALKORA_QWEN_EXPECTED_MODEL in Node. Context remains 16384.

In the backend terminal:

```powershell
$env:TALKORA_CLASS1_AI_URL="http://127.0.0.1:8002"
$env:TALKORA_GUIDED_QWEN_ENABLED="true"
$env:TALKORA_UNIVERSAL_SEMANTIC_ENABLED="true"
$env:TALKORA_SEMANTIC_EVALUATION_MODE="shadow"
$env:TALKORA_SEMANTIC_LIVE_CHECK="YES"
$env:TALKORA_GUIDED_TURN_TIMING="true"
# Set TALKORA_SERVICE_KEY to the same existing key (at least 32 characters).
pnpm run check:semantic:live --all
```

Diagnostic warnings identify status 401 (credential mismatch), 403 (Python
opt-in disabled), 404 (wrong server/version), 422 (scope/expression rejected),
5xx (upstream inference or service failure), and invalid scoped responses.
Do not log the headers, candidate phrase or upstream bodies. Warmup reports a
runner-contract mismatch separately from HTTP failures. Guided validation
decision logs (only with timing enabled) distinguish rule acceptance from
semantic source and verdict, including shadow observations. The existing
reviewed fallback and exact school/revision gates are unchanged.

Run the synthetic checks before restarting the backend with pnpm dev. Shadow
does not advance on semantic evidence. The separate approve mode requires
existing pilot or exact school/unit/revision authorization; do not enable it
for students until live acceptance and the existing release requirements pass.

## Phase 8.16.2–8.19 household learner-free verification

Deploy both matching repository revisions (policy semantic-answer-policy-8.16.4). The full command verifies the existing authenticated canonical warmup and all registries before the synthetic suite. It stops early on a model/configuration mismatch. The original 340 checks stay intact; the additional 24 cases exercise bounded context, colour, tentative STT expressions and reviewed picture identification at Hello step 64. The boy and girl scene admits both children and the group, with unrelated/negated/private expressions rejected. The negative probe is now teacher, not boy. This is picture-identification evidence, not proof of mastery of friend. A local fallback never counts as Qwen inference. The report ends with failedChecks containing suite, step, expected/actual outcome and source, not raw learner transcripts. Do not infer release from offline CI or technical warmup.

For an authorized approve-mode classroom only, enable TALKORA_ADAPTIVE_RETRY_ENABLED=true to repeat the actual current question; independent recall repeats exactly the authored prompt without answer hints. TALKORA_GUIDED_FAST_RECALL_FEEDBACK=true avoids a redundant optional model encouragement call after an independent Qwen verdict. Measure the resulting latency using existing voice telemetry; no latency claim is made by tests.


### Shared reviewed curriculum extension (8.16.4)

The two repositories must carry identical `semantic-curriculum-reviewed.json` / `semantic_curriculum_reviewed.json` rows. The authenticated capability handshake now fingerprints this fifth registry. Class 2 Level 3 (Toys and Play) adds ten authored model-sentence practice scopes using the existing Class 2 staff flag. Its pronunciation and independent speaking tasks are excluded from model scoring. The shared teaching contract accepts only categorical observations in staff extensions, never learner identity or raw speech. No publication or progress receipt is granted by registration.

Run `pnpm check:semantic:reviewed` in the backend after starting both services with the established shadow-mode synthetic staff/negative-probe flags. The combined `pnpm check:semantic:all` retains every previous suite and additionally requires this extension. Fallback is not proof of model inference. A successful synthetic run is not student-release certification.

The roadmap contains 100 non-KG addresses. Five now have registered semantic scopes (two guided, three staff); the remaining 95 must be individually authored, reviewed, registered and certified. The catalog and empty design drafts are not release evidence. Keep all existing learner authorization, consent, signed progress and review checks.
