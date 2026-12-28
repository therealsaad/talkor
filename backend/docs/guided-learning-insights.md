# Phase 5: guided learning evidence

Opt-in read-only educator reporting: TALKORA_GUIDED_INSIGHTS_ENABLED=YES.
The existing /analytics authorization restricts reports to school admins and
currently assigned teachers. Reports require an active school and active Class 1
student, current published lesson/revision, school review and unexpired student
consent. Even a single-user pilot must have consent and school review for reporting.
No raw audio, transcripts, grading, student profile, XP or unlock is collected.

Individual reports derive speaking and session evidence from the existing exact
revision-scoped signed-ACK cursor. They distinguish vocabulary, sentence formation,
contextual answers, other guided practice and independent speaking. Concepts are
counted only against supported rubrics. Narration is not speaking evidence.
Mastery remains explicitly not assessed; no accuracy or fluency score can be
inferred from a cursor. Suggested practice is the next unfinished category,
not a diagnosis or weakness label.

The cohort view reports current authorized roster evidence in a bounded first
200-student sample ordered by ID, clearly labeling truncation. Counts include
consented students with no recorded evidence, distinguish started and completed,
and never return individual identities. No period filters or time-series are
claimed for this lifetime snapshot. No S3, STT or LLM call is made for insights.
Reports do not grant lesson access. Revoked consent removes that lesson from the
report without mutating the existing progress record.

School Reports and Class 1 student printable reports display the new panel when
enabled. KG is not involved. Production availability and educator review remain
operator responsibilities.

## Phase 11 — school dashboard

Set TALKORA_GUIDED_DASHBOARD_ENABLED=YES in addition to
TALKORA_GUIDED_INSIGHTS_ENABLED=YES after educator and privacy review.
The current Grade 1 Hello and Me and Colours units are the only supported
guided evidence. Generic school analytics remain unchanged.

For the exact school/student/revision consent record, the authorized release
operator must verify separate educator reporting consent and record
learningInsightsApproved=true and learningInsightsReview (an opaque reviewed
reference, not a name, document or transcript). Clear learningInsightsRevokedAt
only after a new independently verified approval. Reporting-only changes must
use timestamps:false because updatedAt binds the separate student memory
scope. No browser grant/approval route exists. Missing or invalid approval
denies Phase 11 reports; an explicit withdrawal also denies legacy reports
even if the dashboard flag is subsequently disabled.

School admins can view voice, reporting and memory consent status and withdraw
reporting or memory permission independently on the selected Class 1 learner.
Teachers cannot use these controls. Revoking reporting does not touch lesson
access, progress or memory; revoking memory invalidates its existing scope.
The existing TTL and student deletion route cover old memory rows. The UI
refreshes evidence when returning to the page and periodically while visible;
reports are private/no-store, not persistent downloads.

The classroom division view includes session completions and scoped totals.
The separate memory opt-in and adaptive flags must both be enabled before
revision summaries are included. Memory evidence is exact-scope, unexpired,
previously acknowledged, authored non-independent practice; no historical
backfill, raw prompt answers, learner identity, weakness ranking or mastery.
A revoked consent or version change during a read suppresses that evidence.
The general date-filtered activity metrics remain separate from this lifetime
guided snapshot. No AI-provider request is needed for reporting.
