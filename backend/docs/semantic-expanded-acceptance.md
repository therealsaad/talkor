# Phase 8.9–8.11: bounded multilingual, Class 2 staff and real-model probes

The two registry files must be identical across repositories. 48 existing
Class 1 rubrics are unchanged in meaning; 19 Greetings and 11 My Home Class 2
staff semantic scopes extend that set to 78. The new adapter reconstructs the
exact authored prompt and model and requires existing staff access. Student
Class 2 review/practice remains unchanged; it has no new semantic consent grant.
Independent assessment, chant and acoustic-pronunciation activities remain
outside this transcript-based evaluator. The other 96 non-KG roadmap addresses
do not have registered semantic adapters; do not infer a release from plans.

Multilingual mode is opt-in and only normalizes explicit Devanagari renderings
of spoken English, including mixed-script English utterances. It does not
translate Hindi/Marathi answers into correct English, guess unknown words,
remove negations, send private speech or expand the allowed rubric phrases.
Existing native-language coaching is preserved. Additional linguist-reviewed
Hinglish and full home-language understanding are future work.

## Run with the updated Python brain and Node backend

In the Python process (along with the existing service key and three semantic
flags) set:

```powershell
$env:TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED="true"
$env:TALKORA_SEMANTIC_NEGATIVE_PROBE_ENABLED="true"
```

Restart Python. The negative probe endpoint is authenticated, explicit opt-in,
exact synthetic allowlist only, and is not called by a student route. It does
not grant progression or accept arbitrary test phrases.

Then in the backend terminal (existing origin, key and three backend flags):

```powershell
$env:TALKORA_QWEN_FIRST_VALIDATION_ENABLED="true"
$env:TALKORA_SEMANTIC_EVALUATION_MODE="shadow"
$env:TALKORA_SEMANTIC_LIVE_CHECK="YES"
$env:TALKORA_SEMANTIC_MULTILINGUAL_ENABLED="true"
$env:TALKORA_CLASS2_SEMANTIC_STAFF_ENABLED="true"
$env:TALKORA_SEMANTIC_NEGATIVE_PROBE_ENABLED="true"
pnpm run check:semantic:expanded
```

This runs 83 positive model checks and 5 local checks, then 12 multilingual
checks (6 model, 6 local) and 6 additional model-negative probes, for 106 checks
total. Real model positives and negatives must have actual scoped model output;
no rule fallback can be counted as a live model pass. The report separates
false accepts, model-negative responses, provenance and latency. It does not
measure a population-wide accuracy rate or certify any release. Negative
probes are synthetic editorial examples, not educator-approved certification.

After testing, unset the negative probe flag in both processes and restart the
brain. Student rollout still requires current consent, reviewed lesson content,
a live voice rehearsal, and the existing release checks.
