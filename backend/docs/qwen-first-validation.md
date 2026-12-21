# Phase 8: Qwen-first hybrid validation

Stacked on the diagnostic fixes; requires a compatible Python semantic v2
endpoint and the existing shared service credential. This is disabled by
default. No new authorization or release grant is introduced.

For an existing authorized, registered, heard non-independent speaking turn
(after social/help routing), the optional policy sends every bounded reviewed
match or candidate to Qwen, even when the legacy rule accepts. Exact reviewed
partial grammar and privacy/registration violations are kept local. The raw
transcript, identity, audio, school IDs and arbitrary student phrases never
cross the semantic model boundary. This intentionally does not expand to
unreviewed multilingual or open-ended learner speech.

* Shadow: the old rule remains authoritative; diagnostics report disagreement.
* Approve: Qwen's scoped verdict wins, even if the legacy rule disagrees. A
  retry, partial, uncertain or missing/malformed decision cannot advance.
* Transport failure or HTTP 429/500/502/504: only the reviewed rubric match
  is accepted as RULE fallback; uncertain candidates cannot advance.
* 401/403/404/422/503 or an invalid response: fail closed; 503 can also mean
  missing Python bridge authentication. No rule override.
* Three transient failures open a process-local breaker for 15 seconds,
  followed by one recovery probe. Cancellation never counts as failure.
  Operator live checks bypass the breaker to test every rubric independently.

The existing signed ticket, playback ACK, school/revision and consent gates
are not changed. The only active adapters are Hello and Me and Colours (48
reviewed rubrics); other levels retain existing behavior. KG is untouched.

## Local activation

Start the Python process with its existing three opt-ins and service credential
(see semantic-live-acceptance.md). In the backend PowerShell window:

```powershell
$env:TALKORA_GUIDED_QWEN_ENABLED="true"
$env:TALKORA_UNIVERSAL_SEMANTIC_ENABLED="true"
$env:TALKORA_QWEN_FIRST_VALIDATION_ENABLED="true"
$env:TALKORA_SEMANTIC_EVALUATION_MODE="shadow"
$env:TALKORA_SEMANTIC_LIVE_CHECK="YES"
$env:TALKORA_GUIDED_TURN_TIMING="true"
pnpm run check:semantic:live --all
pnpm exec jest --runInBand tests/unit/qwenFirstValidation.test.ts
```

The live check requires 53 actual model passes (and 5 local safety checks).
A successful synthetic check does not certify student release. Inspect the
Qwen-first authority log for actual classroom turns and measure false accepts,
false rejects, recovery and latency on reviewed test cases. Only after live
acceptance, educator review and the existing authorization gates may the
operator explicitly set mode to approve for authorized pilot/revision testing.

The live report additionally separates actual model responses, model
disagreements, rule fallbacks, unavailable results and observed model p95
latency. Model negative cases are counted explicitly: the existing positive
suite cannot establish a false-accept rate for model judgments. Educator-
reviewed negative/multilingual cases and new-level rubric authoring remain
required before extending the release scope.
