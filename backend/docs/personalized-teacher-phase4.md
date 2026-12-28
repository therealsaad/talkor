# Phase 4: bounded personalized practice

Both registered guided lessons reuse the existing signed teacher context token
(5-minute expiry, binding to student activity, step, login and exact prompt).
The existing client returns it only after playback. It carries a canonical
practice category and a capped retry count, never a transcript or student profile.
No database migration or new persisted learner data is introduced.

Explicit current-practice help requests are recognized locally: repeat, example,
meaning and language switch. The teacher uses authored definitions and examples
for the registered vocabulary in English, Hindi and Marathi. The shared Qwen
teacher contract may acknowledge a request using only a neutral observation and
a reviewed phrase; Qwen does not see the student's request or context token.

On failed eligible semantic attempts, stage 1 nudges, stage 2 scaffolds and stage 3
models an example. Uncertain recognition does not increase the counter. A model
example is allowed only in supported practice, never independent recall. None of
these actions issues a progress receipt; the original answer validation and signed
playback acknowledgement remain authoritative. A new step/login/prompt or expired
token resets personalization.

Opt-in: TALKORA_PERSONALIZED_TEACHER_ENABLED=true, plus existing universal
semantic approve mode and eligible pilot allowlist. Keep disabled until Phase 3
live acceptance and educator review. For optional Qwen acknowledgement use existing
TALKORA_TEACHER_CONTRACT_V2=true and TALKORA_GUIDED_CONVERSATION_ENABLED=true.
No KG, release gate or progress data changes. This pilot is not open-domain ChatGPT,
persistent learning analytics, or a student release certification.
