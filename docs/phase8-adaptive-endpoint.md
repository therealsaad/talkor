# Phase 8 — adaptive endpoint, staging acceptance

Depends on Phase 7 integration PR #188 and AI PR #34. Phase 8 does not replace Qwen, Sarvam or Azure, change the published poem, change grading or bypass signed audio playback. It changes only the browser-local end-of-speech policy for approved Level 1 voice turns when explicitly enabled.

In the staging client environment, retain the Phase 7 flags and set NEXT_PUBLIC_TALKORA_ADAPTIVE_ENDPOINT_ENABLED=true before building. Unset/false restores the original policy after rebuild. No server setting or dependency is required.

- Controlled speaking/repetition activities in Class 1 and Class 2: default 1350 ms silence, optional 900 ms after at least 700 ms confirmed voiced audio.
- Class 1 poem pairs 1–5: default 1900 ms, optional 1500 ms after at least 1800 ms confirmed voiced audio.
- Confirmed internal pause of at least 450 ms (controlled speech) or 600 ms (poem pair) restores the cautious default for the remainder of that recording. A returning active frame is confirmed before stopping.
- Full poem, open conversation outside the explicitly scoped poem pairs, choice turns, no-speech recovery and unrelated grades retain the existing policy. No-speech and hard recording timeouts are unchanged.

Nominal reductions are at most 450 ms and 400 ms respectively, not measured end-to-end gains. Sampling, sustained speech, actual pauses, network and provider delays affect results. An energy detector cannot know a child has finished a sentence. A first long pause can still be truncated before any prior hesitation is observed; this is why the flag remains off by default.

Acceptance: with authorized staging accounts and supervised sample speech, export separate baseline and enabled latency reports per grade using ?latency=1. Compare at least 30 observed playback starts per cohort, including short answers, bilingual replies, slow and hesitant speech, poem pairs and full poem. Record counts of clipped utterances, missing words, false endpoints, repeats, no-speech and provider fallback separately using human observation; never use actual pupil audio in CI or log transcripts. Require no regression in those counts and educator approval, plus integrated CI, before enabling for students. Compare browser.silenceWait and browser.childWait P50/P95; do not add individual percentile values to estimate overall latency. If speech is clipped or retries increase, disable the flag and retain the original window. The 1.5-second target is still unverified, especially because the protected poem silence windows alone can exceed it. No automatic acoustic barge-in, facial rig, Qwen prompt tuning, or production deploy in this phase.
