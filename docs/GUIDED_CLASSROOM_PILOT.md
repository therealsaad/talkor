# Guided Classroom pilot — Hello and Me
The 95 authored teaching steps use the reviewed v4-guided-draft Priya media in its existing versioned S3 prefix. This is not an automatic publication of a draft. The existing published Hello lesson remains the default; KG, accounts, curriculum and prior practice remain unchanged.

## Local supervised pilot
After code review and green CI, use a test Class 1 student with access to the published Hello release. Set the following in the backend terminal (never commit secrets):
```powershell
$env:TALKORA_GUIDED_PILOT_ENABLED='YES'
$env:TALKORA_GUIDED_PILOT_STUDENT_IDS='<test student MongoDB _id>'
$env:TALKORA_GUIDED_PILOT_REVIEW_HASH='<reviewHash from verified narration batch>'
pnpm dev
```
The server verifies the exact ordered S3 metadata batch against that hash and checks each fetched WAV's actual SHA-256 before returning it. Review hash is integrity evidence, not a human pedagogical sign-off. Use an explicitly reviewed batch and permission to run the pilot. No new upload or database migration is required. The pilot writes a separate revision-scoped cursor only when a step is acknowledged; the prior 16-session practice stays intact.

To enable contextual action selection, deploy the matching private Python guided coach endpoint on local port 8002 and configure the existing matching service key of at least 32 characters. Set TALKORA_GUIDED_QWEN_ENABLED=true in BOTH processes. The Qwen model sees authored prompt, target goals, observed category and support language, not the learner transcript. It may select only approved actions. Node alone decides whether evidence meets the current target; this is not a general semantic or pronunciation assessment. On timeout/error, Julie uses authored feedback.

## Acceptance
- Sign in with allowlisted test student and see 1/95 or the persisted next step.
- Play the initial teaching/model steps without microphone capture; on the first practice prompt, listen automatically after audio ends.
- Try silence, unrelated answer, Hindi, Marathi, and Hinglish; confirm patient support and bounded retry. Independent recall must not show answer labels or modeled answers.
- Pause mid-audio, sign out, switch tabs, reload, reconnect and resume. Interrupted steps must not advance; completed steps resume at the next step. A client onended receipt is an acknowledgement, not proof of listening.
- Verify concurrent or stale acknowledgements cannot advance twice and a wrong media hash fails closed.
- Test desktop and real phone landscape, including native fullscreen restrictions, first-tap browser permission, no echo during Julie speech.
- Run the entire 95-step sequence and validate progress plus latency on a real microphone. Confirm other students and KG still use existing flows.
Disable the pilot flag to return to the existing published lesson without deleting guided progress. Do not enable broadly until CI, educator/media review and live acceptance pass.
