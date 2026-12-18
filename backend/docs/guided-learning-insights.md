# Phase 5: guided learning evidence

Opt-in read-only educator reporting: TALKORA_GUIDED_INSIGHTS_ENABLED=YES.
The existing /analytics authorization restricts reports to school admins and
currently assigned teachers. Reports require an active school and active Class 1
student, current published lesson/revision, school review and unexpired student
consent. Even a single-user pilot must have consent and school review for reporting.
No new data collection, raw audio, transcripts, grading, student profile, XP,
unlock or write route is introduced.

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
