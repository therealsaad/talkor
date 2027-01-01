# Educator reporting: rollout and qualification

## Workstreams
1. Authorized MongoDB roster and fresh analytics: school-wide, grade/division and teacher-assigned scope.
2. New measured learning time: signed server timestamps and atomic, bounded day documents. The aggregate sums seconds before formatting.
3. A4 school/class and parent reports: persisted scores, topic/activity evidence, verified completions, strengths/practice and next steps.
4. Responsive educator shells, persistent sign-out, mobile controls and reduced-motion support.
5. Production qualification: full builds, integration/browser tests and observed deployed smoke test before release.

## Runbook
- This change uses the existing canonical MongoDB connection. It never rewrites progress, PINs, curriculum, KG runtime or existing attempt durations.
- Before production load qualification, create the additive index **only** on the new collection, using an authorized database admin and the canonical database:
  `db.learningtimedays.createIndex({schoolId:1,studentId:1,day:1},{name:"learning_time_school_student_day_v1"})`
  Verify the resulting index. Do not run broad index synchronization or change another database.
- New active-time estimates accrue from supported Class 1–10 foreground lesson routes after deployment; missing/older/offline/KG time is unknown. A signed 30-second slot is not a claim of exact human attention. Inactivity detection is conservative, and slot boundaries introduce measurement error.
- The parent printout is educator-controlled, private; no public link or automatic sending.
- Optional generic AI advice uses the existing educator provider only when TALKORA_REPORT_AI_ADVICE_ENABLED=true plus an approved GEMINI_API_KEY and GEMINI_MODEL. It receives no report details, student names, identifiers, answer text or scores. Evidence-based summaries operate without the provider. Class 1 guided coverage uses the existing consent-gated insights, is cumulative (not period activity) and preserves the cohort sample cap. Verify the provider if enabling it.
- Verify 320px, tablet, desktop and A4 paper/PDF; compare class/division and individual totals against test MongoDB. Validate unauthorized student/teacher access, no timed data, multiple tabs, pause/blur, login/logout and KG regression. Verify actual hosted Vercel and Railway commit SHAs, browser login with demo account and database-backed report after deployment.
- Do not fabricate backfilled learning time; legacy attempt-duration fields remain for backward-compatible APIs only. Report coverage must accompany the estimate.
