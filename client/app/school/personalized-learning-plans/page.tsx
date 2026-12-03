'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { Archive, ArrowUpRight, BookOpenCheck, CalendarClock, CheckCircle2, Download, Eye, Plus, RefreshCw, Target, Users } from 'lucide-react'
import { ApplicationState, DataTable, FormField, MetricCard, PageHeader, PaginationControls, ProgressIndicator, SectionCard, StatusIndicator, type TableColumn } from '@/components/educator-ui'
import { SchoolShell } from '@/components/school/school-shell'
import {
  personalizedLearningPlansService as planService,
  type GoalMetric,
  type LearningPlan,
  type PlanGoal,
  type PlanStatus,
} from '@/services/personalized-learning-plans-service'
import styles from './learning-plans.module.css'

type Tab = 'plans' | 'recommendations' | 'reviews'
type StudentOption = { id: string; name: string; grade: number; className: string | null }
type GoalDraft = { skill: string; description: string; metric: GoalMetric; successCriteria: string; targetValue: string; activityIds: string[] }

const skillLabels: Record<string, string> = {
  alphabet_recognition: 'Alphabet recognition',
  vocabulary: 'Vocabulary',
  reading: 'Reading',
  writing: 'Writing',
  listening: 'Listening',
  speaking: 'Speaking',
  pronunciation: 'Pronunciation',
  grammar: 'Grammar',
  assessment_performance: 'Assessment performance',
  assignment_performance: 'Assignment performance',
  curriculum_progress: 'Curriculum progress',
  other: 'Other / teacher review',
}

const metricLabels: Record<GoalMetric, string> = {
  activity_accuracy: 'Recorded activity accuracy',
  activity_count: 'Recorded activity count',
  alphabet_accuracy: 'KG alphabet accuracy',
  completed_levels: 'Completed curriculum levels',
  assessment_percentage: 'Normalized assessment average',
  assignment_percentage: 'Normalized assignment average',
  teacher_review: 'Teacher-reviewed (qualitative)',
}

const statusLabels: Record<PlanStatus, string> = {
  draft: 'Draft',
  active: 'Active',
  under_review: 'Under review',
  completed: 'Completed',
  cancelled: 'Cancelled',
  archived: 'Archived',
}

function localDateTime(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

function defaultGoal(): GoalDraft {
  return { skill: 'vocabulary', description: '', metric: 'activity_accuracy', successCriteria: '', targetValue: '80', activityIds: [] }
}

function metricsFor(skill: string): GoalMetric[] {
  if (['vocabulary', 'reading', 'writing', 'listening', 'speaking', 'pronunciation', 'grammar'].includes(skill)) {
    return ['activity_accuracy', 'activity_count', 'teacher_review']
  }
  if (skill === 'alphabet_recognition') return ['alphabet_accuracy', 'teacher_review']
  if (skill === 'curriculum_progress') return ['completed_levels', 'teacher_review']
  if (skill === 'assessment_performance') return ['assessment_percentage', 'teacher_review']
  if (skill === 'assignment_performance') return ['assignment_percentage', 'teacher_review']
  return ['teacher_review']
}

function displayGrade(grade: number) {
  return grade === 0 ? 'KG' : `Grade ${grade}`
}

function baselineFor(profile: any, goal: Pick<GoalDraft, 'skill' | 'metric'>) {
  if (!profile) return 'Loading authorized evidence…'
  let value: number | null | undefined
  let observations = 0
  let source = 'Teacher review'
  if (goal.metric === 'activity_accuracy' || goal.metric === 'activity_count') {
    const item = profile.evidence.genericSkills.find((entry: any) => entry.skill === goal.skill)
    value = goal.metric === 'activity_count' ? item?.observations : item?.averageAccuracy
    observations = item?.observations || 0
    source = 'ActivityAttempt'
  } else if (goal.metric === 'alphabet_accuracy') {
    const item = profile.evidence.specialized.find((entry: any) => entry.source === 'KGAlphabetAttempt')
    value = item?.averageAccuracy
    observations = item?.scoredObservations || 0
    source = 'KGAlphabetAttempt'
  } else if (goal.metric === 'completed_levels') {
    value = profile.evidence.completedLevels.value
    observations = profile.evidence.completedLevels.observations
    source = profile.evidence.completedLevels.source
  } else if (goal.metric === 'assessment_percentage') {
    value = profile.evidence.assessmentPerformance.value
    observations = profile.evidence.assessmentPerformance.observations
    source = profile.evidence.assessmentPerformance.source
  } else if (goal.metric === 'assignment_percentage') {
    value = profile.evidence.assignmentPerformance.value
    observations = profile.evidence.assignmentPerformance.observations
    source = profile.evidence.assignmentPerformance.source
  } else {
    return 'Teacher-reviewed; no numeric baseline.'
  }
  if (value == null || observations === 0) return `Insufficient evidence · ${source} · 0 observations`
  const formatted = goal.metric.includes('accuracy') || goal.metric.includes('percentage') ? `${value}%` : String(value)
  return `${formatted} · ${observations} observations · ${source}`
}

function suggestedTarget(profile: any, skill: string, metric: GoalMetric) {
  const baseline = baselineFor(profile, { skill, metric })
  const match = baseline.match(/^(-?\d+(?:\.\d+)?)/)
  if (!match) return metric === 'teacher_review' ? '' : ['activity_count', 'completed_levels'].includes(metric) ? '3' : '80'
  const value = Number(match[1])
  if (['activity_count', 'completed_levels'].includes(metric)) return String(Math.ceil(value) + 1)
  if (metric === 'teacher_review') return ''
  const target = Math.min(100, Math.ceil(value + 5))
  return target > value ? String(target) : ''
}

function planProgress(plan: LearningPlan) {
  const values = plan.goals.map((goal) => goal.progressPercent).filter((value): value is number => typeof value === 'number')
  return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null
}

export default function PersonalizedLearningPlansPage() {
  const [tab, setTab] = useState<Tab>('plans')
  const [options, setOptions] = useState<{ grades: Array<{ value: number; label: string }>; classrooms: string[]; students: StudentOption[] } | null>(null)
  const [summary, setSummary] = useState<{ activeLearningPlans: number; studentsReceivingSupport: number; goalsAchieved: number; upcomingReviews: number; plansRequiringReview: number } | null>(null)
  const [rows, setRows] = useState<LearningPlan[]>([])
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, pages: 0 })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [grade, setGrade] = useState('')
  const [className, setClassName] = useState('')
  const [studentFilter, setStudentFilter] = useState('')
  const [skill, setSkill] = useState('')
  const [status, setStatus] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [reviewFrom, setReviewFrom] = useState('')
  const [reviewTo, setReviewTo] = useState('')
  const [sort, setSort] = useState<'review' | 'target' | 'newest'>('review')
  const [page, setPage] = useState(1)
  const [reload, setReload] = useState(0)
  const [creating, setCreating] = useState(false)
  const [selectedStudentId, setSelectedStudentId] = useState('')
  const [profile, setProfile] = useState<any>(null)
  const [profileLoading, setProfileLoading] = useState(false)
  const [recommendations, setRecommendations] = useState<Array<Record<string, any>>>([])
  const [detail, setDetail] = useState<any>(null)
  const [assignmentOptions, setAssignmentOptions] = useState<Array<{ id: string; title: string; status: string; dueAt: string; availableGoalIds: string[] }>>([])
  const [interventionOptions, setInterventionOptions] = useState<Array<{ id: string; concern: string; recommendedPractice: string; reviewAt: string; status: string }>>([])
  const [formGoals, setFormGoals] = useState<GoalDraft[]>([defaultGoal()])
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    let active = true
    Promise.all([planService.options(), planService.summary()])
      .then(([choices, counts]) => {
        if (!active) return
        setOptions(choices)
        setSummary(counts)
        if (!selectedStudentId && choices.students.length) setSelectedStudentId(choices.students[0].id)
      })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Learning plan options could not be loaded.') })
    return () => { active = false }
  }, [reload])

  useEffect(() => {
    if (!options) return
    let active = true
    setLoading(true)
    setError('')
    const activeStatus = tab === 'reviews' ? 'active,under_review' : status || undefined
    planService.list({
      search: search || undefined,
      grade: grade ? Number(grade) : undefined,
      className: className || undefined,
      studentId: studentFilter || undefined,
      skill: skill || undefined,
      status: activeStatus,
      from: dateFrom || undefined,
      to: dateTo || undefined,
      reviewFrom: reviewFrom || undefined,
      reviewTo: reviewTo || undefined,
      sort,
      page,
      limit: pagination.limit,
    }).then((result) => {
      if (!active) return
      setRows(result.rows)
      setPagination(result.pagination)
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Learning plans could not be loaded.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [className, dateFrom, dateTo, grade, options, page, pagination.limit, reload, reviewFrom, reviewTo, search, skill, sort, status, studentFilter, tab])

  useEffect(() => {
    if (!selectedStudentId || (!creating && tab !== 'recommendations')) {
      setProfile(null)
      setRecommendations([])
      return
    }
    let active = true
    setProfileLoading(true)
    planService.profile(selectedStudentId, { from: dateFrom || undefined, to: dateTo || undefined })
      .then((result) => {
        if (!active) return
        setProfile(result)
        setRecommendations(result.recommendations || [])
      })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Student learning evidence could not be loaded.') })
      .finally(() => { if (active) setProfileLoading(false) })
    return () => { active = false }
  }, [creating, dateFrom, dateTo, selectedStudentId, tab])

  async function refresh() {
    setReload((value) => value + 1)
  }

  function clearFilters() {
    setSearch(''); setGrade(''); setClassName(''); setStudentFilter(''); setSkill(''); setStatus('')
    setDateFrom(''); setDateTo(''); setReviewFrom(''); setReviewTo(''); setPage(1)
  }

  async function openPlan(id: string) {
    setError('')
    setSaving(true)
    try {
      const [plan, assignments, interventions] = await Promise.all([
        planService.detail(id),
        planService.assignmentOptions(id),
        planService.interventionOptions(id),
      ])
      setDetail(plan)
      setAssignmentOptions(assignments)
      setInterventionOptions(interventions)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Learning plan could not be opened.')
    } finally {
      setSaving(false)
    }
  }

  function updateGoal(index: number, patch: Partial<GoalDraft>) {
    setFormGoals((current) => current.map((goal, position) => position === index ? { ...goal, ...patch } : goal))
  }

  function closeCreate() {
    setCreating(false)
    setFormGoals([defaultGoal()])
  }

  async function createPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedStudentId) {
      setError('Select an authorized student before creating a plan.')
      return
    }
    const form = new FormData(event.currentTarget)
    const rawStart = String(form.get('startAt') || '')
    const rawReview = String(form.get('reviewAt') || '')
    const rawTarget = String(form.get('targetAt') || '')
    try {
      setSaving(true)
      const result = await planService.create({
        studentId: selectedStudentId,
        title: form.get('title'),
        description: form.get('description'),
        learningObjective: form.get('learningObjective'),
        teacherInstructions: form.get('teacherInstructions'),
        teacherNotes: form.get('teacherNotes'),
        startAt: new Date(rawStart).toISOString(),
        reviewAt: new Date(rawReview).toISOString(),
        targetAt: new Date(rawTarget).toISOString(),
        goals: formGoals.map((goal) => ({
          skill: goal.skill,
          description: goal.description,
          metric: goal.metric,
          successCriteria: goal.successCriteria,
          targetValue: goal.metric === 'teacher_review' ? undefined : Number(goal.targetValue),
          activityIds: goal.activityIds,
        })),
      })
      closeCreate()
      setTab('plans')
      setPage(1)
      setReload((value) => value + 1)
      await openPlan(result.id)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Learning plan could not be created.')
    } finally {
      setSaving(false)
    }
  }

  async function useRecommendation(recommendation: Record<string, any>) {
    if (!profile) return
    const draft = recommendation.goalDraft || {}
    setSelectedStudentId(profile.student.id)
    setFormGoals([{
      skill: draft.skill || 'other',
      description: recommendation.learningObjective || '',
      metric: draft.metric || 'teacher_review',
      successCriteria: recommendation.reason || 'Review progress with the student and record evidence.',
      targetValue: draft.targetValue === undefined ? '' : String(draft.targetValue),
      activityIds: draft.activityIds || [],
    }])
    setTab('plans')
    setCreating(true)
  }

  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!detail) return
    const form = new FormData(event.currentTarget)
    try {
      setSaving(true)
      await planService.reviewPlan(detail.id, {
        notes: form.get('notes'),
        nextReviewAt: form.get('nextReviewAt') ? new Date(String(form.get('nextReviewAt'))).toISOString() : undefined,
        status: form.get('status'),
      })
      await openPlan(detail.id)
      setReload((value) => value + 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Plan review could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  async function submitGoalReview(event: FormEvent<HTMLFormElement>, goal: PlanGoal) {
    event.preventDefault()
    if (!detail) return
    const form = new FormData(event.currentTarget)
    const rawTarget = String(form.get('targetValue') || '')
    try {
      setSaving(true)
      await planService.reviewGoal(detail.id, goal.goalId, {
        status: form.get('status'),
        notes: form.get('notes'),
        targetValue: rawTarget ? Number(rawTarget) : undefined,
      })
      await openPlan(detail.id)
      setReload((value) => value + 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Goal review could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  async function linkIntervention(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!detail) return
    const form = new FormData(event.currentTarget)
    try {
      setSaving(true)
      await planService.linkIntervention(detail.id, String(form.get('interventionId')))
      await openPlan(detail.id)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Academic intervention could not be linked.')
    } finally {
      setSaving(false)
    }
  }

  async function addDraftGoal(goal: GoalDraft) {
    if (!detail) return false
    try {
      setSaving(true)
      await planService.addGoal(detail.id, {
        ...goal,
        targetValue: goal.metric === 'teacher_review' ? undefined : Number(goal.targetValue),
      })
      await openPlan(detail.id)
      return true
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Goal could not be added.')
      return false
    } finally {
      setSaving(false)
    }
  }

  async function removeDraftGoal(goalId: string) {
    if (!detail) return
    try {
      setSaving(true)
      await planService.removeGoal(detail.id, goalId)
      await openPlan(detail.id)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Goal could not be removed.')
    } finally {
      setSaving(false)
    }
  }

  async function updateIntervention(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!detail) return
    const form = new FormData(event.currentTarget)
    try {
      setSaving(true)
      await planService.updateLinkedIntervention(detail.id, {
        status: form.get('status'),
        reviewAt: form.get('reviewAt') ? new Date(String(form.get('reviewAt'))).toISOString() : undefined,
        notes: form.get('notes'),
      })
      await openPlan(detail.id)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Linked intervention could not be updated.')
    } finally {
      setSaving(false)
    }
  }

  async function transitionPlan(nextStatus: PlanStatus) {
    if (!detail) return
    try {
      setSaving(true)
      await planService.transition(detail.id, nextStatus)
      await openPlan(detail.id)
      setReload((value) => value + 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Plan status could not be updated.')
    } finally {
      setSaving(false)
    }
  }

  async function exportReport(kind: string) {
    setExporting(true)
    try {
      await planService.exportCsv({
        kind,
        grade: grade ? Number(grade) : undefined,
        className: className || undefined,
        studentId: studentFilter || undefined,
        status: status || undefined,
        skill: skill || undefined,
        from: dateFrom || undefined,
        to: dateTo || undefined,
        reviewFrom: reviewFrom || undefined,
        reviewTo: reviewTo || undefined,
      })
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'CSV export could not be completed.')
    } finally {
      setExporting(false)
    }
  }

  const columns = useMemo<TableColumn<LearningPlan>[]>(() => [
    { id: 'student', header: 'Student / classroom', accessor: (row) => <><b>{row.student.name}</b><br /><small>{displayGrade(row.student.grade)} · {row.student.className || 'No section'}</small></> },
    { id: 'plan', header: 'Plan / learning goal', accessor: (row) => <><b>{row.title}</b><br /><small>{row.learningObjective}</small></> },
    { id: 'skill', header: 'Skills / goals', accessor: (row) => <div className={styles.pills}>{row.goals.map((goal) => <span className={styles.pill} key={goal.goalId}>{skillLabels[goal.skill] || goal.skill}</span>)}</div> },
    { id: 'review', header: 'Review / target', accessor: (row) => <>
      {new Date(row.reviewAt).toLocaleDateString()}
      {['active', 'under_review'].includes(row.status) && new Date(row.reviewAt).getTime() < Date.now() ? <span className={styles.dueBadge}>Review overdue</span> : null}
      <br /><small>Plan target {new Date(row.targetAt).toLocaleDateString()}</small>
      {['active', 'under_review'].includes(row.status) && new Date(row.targetAt).getTime() < Date.now() ? <span className={styles.dueBadge}>Plan target overdue</span> : null}
    </> },
    { id: 'progress', header: 'Goal progress', accessor: (row) => {
      const progress = planProgress(row)
      return progress === null
        ? <span className={styles.muted}>Not reviewed</span>
        : <ProgressIndicator label="Recorded goal progress" value={progress} supportingText="Mean of reviewed measurable goals" />
    } },
    { id: 'status', header: 'Status', accessor: (row) => <StatusIndicator status={row.status} label={statusLabels[row.status]} /> },
  ], [])

  const selectedStudent = options?.students.find((student) => student.id === selectedStudentId)
  const openCount = summary?.plansRequiringReview || 0

  return (
    <SchoolShell title="Personalized Learning Plans" subtitle="Teacher-approved goals grounded in recorded learning evidence." workspaceClassName="learning-plans-workspace">
      <main className={styles.root}>
        <PageHeader
          title="Personalized Learning Plans"
          description="Create supportive, evidence-based goals for students in your authorized classrooms."
          icon={Target}
          actions={<div className={styles.headerActions}>
            <button type="button" className={styles.secondary} disabled={exporting} onClick={() => void exportReport('plans')}><Download size={16} />{exporting ? 'Exporting…' : 'Export report'}</button>
            <Link className={styles.secondary} href="/school/students"><Users size={16} />View students</Link>
            <button type="button" className={styles.primary} onClick={() => { setError(''); setCreating(true) }}><Plus size={16} />Create plan</button>
          </div>}
        />
        {error ? <ApplicationState kind="error" title="Unable to complete the request" description={error} /> : null}
        <section className={styles.metrics} aria-label="Learning plan summary">
          <MetricCard label="Active plans" value={summary?.activeLearningPlans ?? null} loading={!summary} icon={BookOpenCheck} />
          <MetricCard label="Students receiving support" value={summary?.studentsReceivingSupport ?? null} loading={!summary} icon={Users} variant="sky" />
          <MetricCard label="Goals achieved" value={summary?.goalsAchieved ?? null} loading={!summary} icon={CheckCircle2} variant="success" />
          <MetricCard label="Upcoming reviews" value={summary?.upcomingReviews ?? null} supportingText="Next 30 days" loading={!summary} icon={CalendarClock} variant="warning" />
          <MetricCard label="Plans requiring review" value={openCount} loading={!summary} icon={Target} variant={openCount ? 'danger' : 'neutral'} />
        </section>

        <nav className={styles.tabs} aria-label="Personalized learning plan sections">
          <button type="button" aria-pressed={tab === 'plans'} className={tab === 'plans' ? styles.activeTab : ''} onClick={() => setTab('plans')}>Learning plans</button>
          <button type="button" aria-pressed={tab === 'recommendations'} className={tab === 'recommendations' ? styles.activeTab : ''} onClick={() => setTab('recommendations')}>Learning recommendations</button>
          <button type="button" aria-pressed={tab === 'reviews'} className={tab === 'reviews' ? styles.activeTab : ''} onClick={() => setTab('reviews')}>Progress & reviews</button>
        </nav>

        <SectionCard
          title={tab === 'reviews' ? 'Progress & reviews' : tab === 'recommendations' ? 'Learning recommendations' : 'Learning plans'}
          description={tab === 'reviews' ? 'Review recorded progress and preserve a dated review history.' : tab === 'recommendations' ? 'Deterministic suggestions based on authorized, recorded evidence. Teacher approval is required.' : 'Plans and goals for students in your assigned classrooms.'}
          actions={<button type="button" className={styles.iconButton} onClick={() => void refresh()} aria-label="Refresh learning plan data"><RefreshCw size={17} /></button>}
        >
          <div className={styles.filters}>
            <label>Search<input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Plan or objective" /></label>
            <label>Grade<select value={grade} onChange={(event) => { setGrade(event.target.value); setPage(1) }}><option value="">All grades</option>{options?.grades.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}</select></label>
            <label>Classroom<select value={className} onChange={(event) => { setClassName(event.target.value); setPage(1) }}><option value="">All classrooms</option>{options?.classrooms.map((item) => <option value={item} key={item}>{item}</option>)}</select></label>
            <label>Student<select value={studentFilter} onChange={(event) => { setStudentFilter(event.target.value); setPage(1) }}><option value="">All students</option>{options?.students.map((student) => <option value={student.id} key={student.id}>{student.name} · {displayGrade(student.grade)}</option>)}</select></label>
            <label>Learning skill<select value={skill} onChange={(event) => { setSkill(event.target.value); setPage(1) }}><option value="">All skills</option>{Object.entries(skillLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
            {tab !== 'reviews' ? <label>Plan status<select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}><option value="">All statuses</option>{Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label> : null}
            <label>Start date from<input type="date" value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setPage(1) }} /></label>
            <label>Start date to<input type="date" value={dateTo} onChange={(event) => { setDateTo(event.target.value); setPage(1) }} /></label>
            <label>Review date from<input type="date" value={reviewFrom} onChange={(event) => { setReviewFrom(event.target.value); setPage(1) }} /></label>
            <label>Review date to<input type="date" value={reviewTo} onChange={(event) => { setReviewTo(event.target.value); setPage(1) }} /></label>
            <label>Sort<select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="review">Review date</option><option value="target">Target date</option><option value="newest">Recently created</option></select></label>
            <button type="button" className={styles.textButton} onClick={clearFilters}>Clear filters</button>
          </div>

          {tab === 'recommendations' ? (
            <div className={styles.recommendationSection}>
              <FormField label="Student learning profile" htmlFor="recommendation-student" required helpText="Only students assigned to your classrooms are available.">
                <select id="recommendation-student" value={selectedStudentId} onChange={(event) => setSelectedStudentId(event.target.value)}>
                  <option value="">Select an authorized student</option>
                  {options?.students.map((student) => <option value={student.id} key={student.id}>{student.name} · {displayGrade(student.grade)} · {student.className || 'No section'}</option>)}
                </select>
              </FormField>
              {profileLoading ? <div className={styles.empty}>Loading recorded evidence…</div> : null}
              {profile ? <>
                <div className={styles.profileHeader}>
                  <div><h3>{profile.student.name}</h3><p>{displayGrade(profile.student.grade)} · {profile.student.className || 'No section'}</p></div>
                  <Link href="/school/student-learning-insights" className={styles.secondary}>Open Student Learning Insights <ArrowUpRight size={15} /></Link>
                </div>
                <div className={styles.evidenceGrid}>
                  <div className={styles.evidenceCard}><b>Current level</b><span>{profile.currentLevel?.title || 'Insufficient evidence'}</span><small>From the published curriculum progress record</small></div>
                  <div className={styles.evidenceCard}><b>Completed levels</b><span>{profile.evidence.completedLevels.value}</span><small>Progress records · current grade</small></div>
                  <div className={styles.evidenceCard}><b>Graded assessments</b><span>{profile.evidence.assessmentPerformance.value == null ? 'Insufficient evidence' : `${profile.evidence.assessmentPerformance.value}%`}</span><small>{profile.evidence.assessmentPerformance.observations} graded observations · normalized</small></div>
                  <div className={styles.evidenceCard}><b>Reviewed assignments</b><span>{profile.evidence.assignmentPerformance.value == null ? 'Insufficient evidence' : `${profile.evidence.assignmentPerformance.value}%`}</span><small>{profile.evidence.assignmentPerformance.observations} reviewed observations · normalized</small></div>
                </div>
                <p className={styles.limitation}>{profile.evidenceDefinitions.generic} {profile.evidenceDefinitions.specialized} Date range: {profile.dateRange.from ? new Date(profile.dateRange.from).toLocaleDateString() : 'all available'}{profile.dateRange.to ? ` – ${new Date(profile.dateRange.to).toLocaleDateString()}` : ''}.</p>
                <h3 className={styles.subheading}>Recorded skills</h3>
                {profile.evidence.genericSkills.length ? <div className={styles.evidenceGrid}>{profile.evidence.genericSkills.map((item: any) => <div className={styles.evidenceCard} key={item.skill}><b>{skillLabels[item.skill] || item.skill}</b><span>{item.averageAccuracy == null ? 'Insufficient evidence' : `${item.averageAccuracy}%`}</span><small>{item.observations} generic attempts · {item.lastRecordedAt ? `last recorded ${new Date(item.lastRecordedAt).toLocaleDateString()}` : 'no recent date'}</small></div>)}</div> : <div className={styles.empty}>No comparable generic activity evidence for the selected date range.</div>}
                {profile.evidence.specialized.length ? <><h3 className={styles.subheading}>KG-specific evidence (separate sources)</h3><div className={styles.evidenceGrid}>{profile.evidence.specialized.map((item: any) => <div className={styles.evidenceCard} key={item.source}><b>{item.source}</b><span>{item.averageAccuracy == null ? 'Insufficient scored evidence' : `${item.averageAccuracy}%`}</span><small>{item.observations} observations · {item.uncertain} unclear/support outcomes excluded from accuracy</small></div>)}</div></> : null}
                <h3 className={styles.subheading}>Recorded difficulties & recent activity</h3>
                <div className={styles.profileLists}>
                  <div><b>Recorded learning difficulties</b>{profile.evidence.difficulties.length ? <ul>{profile.evidence.difficulties.map((item: any) => <li key={`${item.skill}-${item.lastRecordedAt}`}>{item.skill} · {item.occurrences} recorded occurrences</li>)}</ul> : <p>No unresolved difficulty records.</p>}</div>
                  <div><b>Recent learning activity</b>{profile.evidence.recentActivity.length ? <ul>{profile.evidence.recentActivity.slice(0, 8).map((item: any) => <li key={item.id}>{item.activity} · {item.score}% · {new Date(item.recordedAt).toLocaleDateString()}</li>)}</ul> : <p>No recent generic attempts in the selected date range.</p>}</div>
                </div>
                <h3 className={styles.subheading}>Recommendations</h3>
                <div className={styles.recommendationGrid}>
                  {recommendations.map((recommendation) => <article className={styles.recommendationCard} key={recommendation.id}>
                    <div className={styles.recommendationTitle}><span className={styles.pill}>{skillLabels[recommendation.skill] || recommendation.skill}</span><b>{recommendation.learningObjective}</b></div>
                    <p><strong>Evidence:</strong> {recommendation.evidence.source} · {recommendation.evidence.observations} observations{recommendation.evidence.value == null ? '' : ` · ${recommendation.evidence.value}%`}</p>
                    <p><strong>Why:</strong> {recommendation.reason}</p>
                    <p><strong>Suggested practice:</strong> {recommendation.suggestedPractice}</p>
                    {recommendation.curriculumReferences?.length ? <ul>{recommendation.curriculumReferences.map((item: any) => <li key={item.id}>{item.levelTitle || 'Published curriculum'} · {item.lessonTitle} · {item.title}</li>)}</ul> : <p className={styles.muted}>No linked published activity is available for this recommendation.</p>}
                    <small>{recommendation.limitations}</small>
                    <button className={styles.primary} type="button" onClick={() => void useRecommendation(recommendation)}>Review & create draft goal</button>
                  </article>)}
                </div>
                <p className={styles.limitation}>{profile.integrations.resources.message} {profile.integrations.attendance.message}</p>
                <p className={styles.limitation}>{profile.integrations.ai.message}</p>
              </> : !profileLoading ? <div className={styles.empty}>Select a student to review their recorded learning profile and recommendations.</div> : null}
            </div>
          ) : (
            <>
              {tab === 'reviews' ? <p className={styles.limitation}>Showing active and under-review plans. Objective measurements are calculated from stored evidence; qualitative goals require teacher review.</p> : null}
              <DataTable
                caption={tab === 'reviews' ? 'Active plans due for teacher review' : 'Learning plans in your authorized classrooms'}
                columns={columns}
                rows={rows}
                getRowId={(row) => row.id}
                loading={loading}
                error={error || undefined}
                emptyMessage={tab === 'reviews' ? 'No active plans need review with the current filters.' : 'No learning plans match the current filters.'}
                actions={[{ label: 'Open', icon: Eye, onClick: (row) => void openPlan(row.id), ariaLabel: (row) => `Open plan for ${row.student.name}` }]}
              />
              <PaginationControls
                currentPage={page}
                totalPages={Math.max(1, pagination.pages)}
                pageSize={pagination.limit}
                pageSizeOptions={[10, 20, 50, 100]}
                onPageSizeChange={(limit) => { setPagination((current) => ({ ...current, limit })); setPage(1) }}
                onPageChange={setPage}
                itemCountLabel={`${pagination.total} learning plans`}
              />
            </>
          )}
        </SectionCard>

        {creating ? <SectionCard title="Create a personalized learning plan" description="Plans start as drafts. Review evidence and goals before activating." actions={<button type="button" className={styles.textButton} onClick={closeCreate}>Close</button>}>
          <form className={styles.form} onSubmit={createPlan}>
            <FormField label="Student" htmlFor="plan-student" required>
              <select id="plan-student" value={selectedStudentId} onChange={(event) => setSelectedStudentId(event.target.value)} required>
                <option value="">Select a student</option>
                {options?.students.map((student) => <option value={student.id} key={student.id}>{student.name} · {displayGrade(student.grade)} · {student.className || 'No section'}</option>)}
              </select>
            </FormField>
            <div className={styles.readonlyField}><b>Authorized classroom</b><span>{selectedStudent ? `${displayGrade(selectedStudent.grade)} · ${selectedStudent.className || 'No section'}` : 'Select a student'}</span><small>Derived from the roster; not editable.</small></div>
            <FormField label="Plan title" htmlFor="plan-title" required><input id="plan-title" name="title" required minLength={3} maxLength={160} /></FormField>
            <FormField label="Learning objective" htmlFor="plan-objective" required><textarea id="plan-objective" name="learningObjective" required minLength={3} maxLength={1000} rows={2} /></FormField>
            <FormField label="Plan description" htmlFor="plan-description"><textarea id="plan-description" name="description" maxLength={2000} rows={2} /></FormField>
            <FormField label="Teacher instructions" htmlFor="plan-instructions"><textarea id="plan-instructions" name="teacherInstructions" maxLength={3000} rows={2} /></FormField>
            <FormField label="Private teacher notes" htmlFor="plan-notes" helpText="Excluded from CSV exports and student-facing assignment records."><textarea id="plan-notes" name="teacherNotes" maxLength={5000} rows={2} /></FormField>
            <FormField label="Start date" htmlFor="plan-start" required><input id="plan-start" name="startAt" type="datetime-local" required defaultValue={localDateTime(new Date())} /></FormField>
            <FormField label="Review date" htmlFor="plan-review" required><input id="plan-review" name="reviewAt" type="datetime-local" required defaultValue={localDateTime(new Date(Date.now() + 7 * 86400000))} /></FormField>
            <FormField label="Target completion date" htmlFor="plan-target" required><input id="plan-target" name="targetAt" type="datetime-local" required defaultValue={localDateTime(new Date(Date.now() + 30 * 86400000))} /></FormField>
            <div className={`${styles.wide} ${styles.goalEditor}`}>
              <div className={styles.sectionTitle}><div><h3>Learning goals</h3><p>Add measurable goals or explicitly qualitative teacher-reviewed goals.</p></div><button type="button" className={styles.secondary} disabled={formGoals.length >= 15} onClick={() => setFormGoals((current) => [...current, defaultGoal()])}><Plus size={15} />Add goal</button></div>
              {formGoals.map((goal, index) => {
                const availableMetrics = metricsFor(goal.skill).filter((metric) => metric !== 'alphabet_accuracy' || selectedStudent?.grade === 0)
                return <fieldset className={styles.goalForm} key={index}>
                  <legend>Goal {index + 1}</legend>
                  <div className={styles.formGrid}>
                    <FormField label="Learning skill" htmlFor={`goal-skill-${index}`} required>
                      <select id={`goal-skill-${index}`} value={goal.skill} onChange={(event) => {
                        const nextSkill = event.target.value
                        const nextMetric = metricsFor(nextSkill).filter((metric) => metric !== 'alphabet_accuracy' || selectedStudent?.grade === 0)[0] || 'teacher_review'
                        updateGoal(index, { skill: nextSkill, metric: nextMetric, targetValue: suggestedTarget(profile, nextSkill, nextMetric), activityIds: [] })
                      }}>
                        {Object.entries(skillLabels).filter(([value]) => value !== 'alphabet_recognition' || selectedStudent?.grade === 0).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                      </select>
                    </FormField>
                    <FormField label="Measurement method" htmlFor={`goal-metric-${index}`} required>
                      <select id={`goal-metric-${index}`} value={goal.metric} onChange={(event) => {
                        const nextMetric = event.target.value as GoalMetric
                        updateGoal(index, { metric: nextMetric, targetValue: suggestedTarget(profile, goal.skill, nextMetric) })
                      }}>
                        {availableMetrics.map((metric) => <option value={metric} key={metric}>{metricLabels[metric]}</option>)}
                      </select>
                    </FormField>
                    <FormField label="Goal description" htmlFor={`goal-description-${index}`} required><textarea id={`goal-description-${index}`} value={goal.description} required minLength={3} maxLength={500} rows={2} onChange={(event) => updateGoal(index, { description: event.target.value })} /></FormField>
                    <FormField label="Success criteria" htmlFor={`goal-criteria-${index}`} required><textarea id={`goal-criteria-${index}`} value={goal.successCriteria} required minLength={3} maxLength={500} rows={2} onChange={(event) => updateGoal(index, { successCriteria: event.target.value })} /></FormField>
                    {goal.metric !== 'teacher_review' ? <FormField label="Target" htmlFor={`goal-target-${index}`} required helpText={goal.metric.includes('accuracy') || goal.metric.includes('percentage') ? 'Percentage from 0 to 100; it must exceed an available baseline.' : 'Whole-number target; it must exceed an available baseline.'}>
                      <input id={`goal-target-${index}`} type="number" min={goal.metric.includes('accuracy') || goal.metric.includes('percentage') ? 1 : 1} max={goal.metric.includes('accuracy') || goal.metric.includes('percentage') ? 100 : 100000} step={goal.metric.includes('accuracy') || goal.metric.includes('percentage') ? 1 : 1} value={goal.targetValue} required onChange={(event) => updateGoal(index, { targetValue: event.target.value })} />
                    </FormField> : <div className={styles.readonlyField}><b>Baseline</b><span>Teacher review · no numeric progress will be inferred.</span></div>}
                    {goal.metric === 'activity_accuracy' || goal.metric === 'activity_count' ? <FormField label="Published curriculum activities" htmlFor={`goal-activities-${index}`} helpText={profile?.evidence?.genericSkills?.find((item: any) => item.skill === goal.skill)?.observations ? `${profile.evidence.genericSkills.find((item: any) => item.skill === goal.skill).observations} recorded observations in the selected range.` : 'No comparable recorded observations; the baseline will be shown as insufficient evidence.'}>
                      <select id={`goal-activities-${index}`} multiple value={goal.activityIds} onChange={(event) => updateGoal(index, { activityIds: Array.from(event.target.selectedOptions, (option) => option.value) })}>
                        {(profile?.publishedActivities || []).filter((activity: any) => activity.skill === goal.skill).map((activity: any) => <option value={activity.id} key={activity.id}>{activity.levelTitle} · {activity.lessonTitle} · {activity.title}</option>)}
                      </select>
                    </FormField> : null}
                    <div className={styles.baselineHint}><b>Baseline evidence</b><span>{baselineFor(profile, goal)}</span></div>
                    {formGoals.length > 1 ? <button className={styles.textButton} type="button" onClick={() => setFormGoals((current) => current.filter((_, position) => position !== index))}>Remove goal</button> : null}
                  </div>
                </fieldset>
              })}
            </div>
            <div className={`${styles.wide} ${styles.actions}`}>
              <button type="submit" className={styles.primary} disabled={saving}>{saving ? 'Saving…' : 'Save draft plan'}</button>
              <button type="button" className={styles.secondary} onClick={closeCreate}>Cancel</button>
            </div>
          </form>
        </SectionCard> : null}

        {detail ? <SectionCard title={detail.title} description={`${detail.student.name} · ${displayGrade(detail.student.grade)} · ${detail.student.className || 'No section'} · ${statusLabels[detail.status as PlanStatus]}`} actions={<div className={styles.headerActions}>
          <button type="button" className={styles.secondary} onClick={() => void planService.exportCsv({ kind: 'goals', studentId: detail.student.id }, `learning-plan-${detail.id}-goals.csv`)}>Export student goals</button>
          <button type="button" className={styles.iconButton} onClick={() => setDetail(null)} aria-label="Close learning plan details">×</button>
        </div>}>
          <div className={styles.planSummary}>
            <p><b>Objective:</b> {detail.learningObjective}</p>
            {detail.description ? <p>{detail.description}</p> : null}
            <p><b>Plan dates:</b> {new Date(detail.startAt).toLocaleDateString()} – {new Date(detail.targetAt).toLocaleDateString()} · <b>Next review:</b> {new Date(detail.reviewAt).toLocaleDateString()}</p>
            {['active', 'under_review'].includes(detail.status) && new Date(detail.reviewAt).getTime() < Date.now() ? <p className={styles.dueBadge}>Review overdue</p> : null}
            {['active', 'under_review'].includes(detail.status) && new Date(detail.targetAt).getTime() < Date.now() ? <p className={styles.dueBadge}>Plan target overdue</p> : null}
            {detail.teacherInstructions ? <p><b>Teacher instructions:</b> {detail.teacherInstructions}</p> : null}
            {detail.teacherNotes ? <details><summary>Private teacher notes</summary><p>{detail.teacherNotes}</p></details> : null}
            {detail.status === 'draft' ? <DraftEditor detail={detail} saving={saving} onSave={async (body) => {
              try { setSaving(true); await planService.updateDraft(detail.id, body); await openPlan(detail.id) }
              catch (reason) { setError(reason instanceof Error ? reason.message : 'Draft could not be updated.') }
              finally { setSaving(false) }
            }} /> : null}
            <div className={styles.actions}>
              {detail.status === 'draft' ? <button className={styles.primary} type="button" disabled={saving} onClick={() => void transitionPlan('active')}>Activate plan</button> : null}
              {detail.status === 'active' ? <button className={styles.secondary} type="button" disabled={saving} onClick={() => void transitionPlan('under_review')}>Mark under review</button> : null}
              {detail.status === 'under_review' ? <button className={styles.secondary} type="button" disabled={saving} onClick={() => void transitionPlan('active')}>Return to active</button> : null}
              {['draft', 'active', 'under_review'].includes(detail.status) ? <button className={styles.danger} type="button" disabled={saving} onClick={() => void transitionPlan('cancelled')}>Cancel plan</button> : null}
              {['completed', 'cancelled'].includes(detail.status) ? <button className={styles.secondary} type="button" disabled={saving} onClick={() => void transitionPlan('archived')}><Archive size={15} />Archive plan</button> : null}
              {detail.status === 'active' || detail.status === 'under_review' ? <button type="button" className={styles.secondary} onClick={() => void transitionPlan('completed')}>Complete plan</button> : null}
            </div>
          </div>
          <h3 className={styles.subheading}>Goals and evidence review</h3>
          {detail.status === 'draft' ? <DraftGoalEditor
            grade={detail.student.grade}
            activities={detail.publishedActivities || []}
            saving={saving}
            onAdd={addDraftGoal}
          /> : null}
          <div className={styles.goalList}>
            {detail.goals.map((goal: any) => <article className={styles.goalCard} key={goal.goalId}>
              <div className={styles.goalHeading}><div><span className={styles.pill}>{skillLabels[goal.skill] || goal.skill}</span><h4>{goal.description}</h4></div><StatusIndicator status={goal.status} label={goal.status.replaceAll('_', ' ')} /></div>
              <p>{goal.successCriteria}</p>
              <div className={styles.evidenceCompare}>
                <div><small>Baseline · {goal.baseline.source} · {goal.baseline.observations} observations</small><b>{goal.baseline.value == null ? 'Insufficient evidence' : goal.metric.includes('accuracy') || goal.metric.includes('percentage') ? `${goal.baseline.value}%` : goal.baseline.value}</b></div>
                <div><small>Current · {goal.currentEvidence.source} · {goal.currentEvidence.observations} observations</small><b>{goal.currentEvidence.value == null ? 'Insufficient evidence' : goal.metric.includes('accuracy') || goal.metric.includes('percentage') ? `${goal.currentEvidence.value}%` : goal.currentEvidence.value}</b></div>
                <div><small>Target · {goal.metric === 'teacher_review' ? 'Teacher reviewed' : goal.targetValue}</small><b>{goal.progressPercent == null ? 'Qualitative / more evidence needed' : `${goal.progressPercent}% of target`}</b></div>
              </div>
              {goal.metric === 'teacher_review' ? <p className={styles.limitation}>Teacher-reviewed progress. No numeric percentage is calculated for this goal.</p> : <ProgressIndicator label="Objective progress toward target" value={goal.progressPercent} unavailable={goal.progressPercent == null} supportingText={goal.evidenceSufficient ? 'Calculated from the named evidence source; use review history to confirm.' : 'More comparable observations are needed.'} />}
              {goal.activityIds?.length ? <p><b>Selected published activities:</b> {goal.activityIds.map((id: string) => detail.publishedActivities.find((activity: any) => activity.id === id)?.title || 'Published activity').join(', ')}</p> : null}
              {goal.assignmentIds?.length ? <p><b>Linked assignments:</b> {goal.assignmentIds.length} teacher assignment(s)</p> : <p className={styles.muted}>No targeted assignment linked.</p>}
              {['active', 'under_review'].includes(detail.status) ? <form className={styles.goalReview} onSubmit={(event) => void submitGoalReview(event, goal)}>
                <label>Goal status<select name="status" defaultValue={goal.status}>{['not_started', 'in_progress', 'needs_review', 'achieved', 'cancelled'].map((value) => <option value={value} key={value}>{value.replaceAll('_', ' ')}</option>)}</select></label>
                {goal.metric !== 'teacher_review' ? <label>Adjust future target<input name="targetValue" type="number" min="1" defaultValue={goal.targetValue} /></label> : null}
                <label className={styles.wide}>Teacher review notes<textarea name="notes" maxLength={2000} rows={2} placeholder="Record the evidence reviewed or qualitative judgment." /></label>
                <button className={styles.secondary} type="submit" disabled={saving}>Save goal review</button>
              </form> : null}
              {goal.reviewHistory?.length ? <details className={styles.history}><summary>Goal review history ({goal.reviewHistory.length})</summary><ol>{goal.reviewHistory.slice(-5).reverse().map((entry: any, index: number) => <li key={`${entry.reviewedAt}-${index}`}>{new Date(entry.reviewedAt).toLocaleString()} · {entry.status.replaceAll('_', ' ')} · {entry.observations} observations{entry.progressPercent == null ? '' : ` · ${entry.progressPercent}% toward target`}{entry.notes ? ` · ${entry.notes}` : ''}</li>)}</ol></details> : null}
              {detail.status === 'draft' && detail.goals.length > 1 ? <button type="button" className={styles.textButton} disabled={saving} onClick={() => void removeDraftGoal(goal.goalId)}>Remove goal from draft</button> : null}
            </article>)}
          </div>

          {['active', 'under_review', 'draft'].includes(detail.status) ? <>
            <SectionCard title="Link targeted practice" description="Only existing assignments owned by you and assigned to this student are available. Plan links do not publish or alter assignments.">
              {assignmentOptions.length ? <AssignmentLinkForm
                goals={detail.goals}
                assignments={assignmentOptions}
                saving={saving}
                onSubmit={async (goalId, assignmentId) => {
                  try { setSaving(true); await planService.linkAssignment(detail.id, goalId, assignmentId); await openPlan(detail.id) }
                  catch (reason) { setError(reason instanceof Error ? reason.message : 'Practice assignment could not be linked.') }
                  finally { setSaving(false) }
                }}
              /> : <p className={styles.muted}>No existing draft, scheduled, or published assignment is assigned to this student. Create a draft in <Link href="/school/assignments">Assignments & Homework</Link>, then link it here.</p>}
            </SectionCard>
            <SectionCard title="Academic Intervention" description="Link an existing shared intervention. Plans never create duplicate intervention records.">
              {detail.linkedIntervention ? <div className={styles.interventionBox}>
                <p><b>{detail.linkedIntervention.concern}</b> · {detail.linkedIntervention.status}</p>
                <p>{detail.linkedIntervention.recommendedPractice} · Review {new Date(detail.linkedIntervention.reviewAt).toLocaleDateString()}</p>
                <form className={styles.inlineForm} onSubmit={updateIntervention}>
                  <label>Status<select name="status" defaultValue={detail.linkedIntervention.status}><option value="open">Open</option><option value="monitoring">Monitoring</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></label>
                  <label>Review date<input name="reviewAt" type="date" defaultValue={new Date(detail.linkedIntervention.reviewAt).toISOString().slice(0, 10)} /></label>
                  <label>Intervention notes<input name="notes" maxLength={5000} /></label>
                  <button className={styles.secondary} type="submit" disabled={saving}>Update shared intervention</button>
                </form>
              </div> : interventionOptions.length ? <form className={styles.inlineForm} onSubmit={linkIntervention}>
                <label>Existing intervention<select name="interventionId" required>{interventionOptions.map((item) => <option value={item.id} key={item.id}>{item.concern} · {item.status}</option>)}</select></label>
                <button type="submit" className={styles.secondary} disabled={saving}>Link intervention</button>
              </form> : <p className={styles.muted}>No existing intervention owned by you for this student. Use Student Learning Insights to create an intervention if support tracking is needed.</p>}
            </SectionCard>
          </> : null}

          {['active', 'under_review'].includes(detail.status) ? <SectionCard title="Record plan review" description="Review notes are retained in the plan history; this does not rewrite baseline evidence.">
            <form className={styles.inlineForm} onSubmit={submitReview}>
              <label>Review notes<textarea name="notes" required minLength={3} maxLength={5000} rows={2} /></label>
              <label>Next review date<input name="nextReviewAt" type="date" min={new Date().toISOString().slice(0, 10)} max={detail.targetAt.slice(0, 10)} /></label>
              <label>Plan status<select name="status" defaultValue={detail.status}><option value="active">Active</option><option value="under_review">Under review</option></select></label>
              <button className={styles.primary} type="submit" disabled={saving}>Save plan review</button>
            </form>
            {detail.reviewHistory?.length ? <details className={styles.history}><summary>Plan review history ({detail.reviewHistory.length})</summary><ol>{detail.reviewHistory.slice(-10).reverse().map((entry: any, index: number) => <li key={`${entry.reviewedAt}-${index}`}>{new Date(entry.reviewedAt).toLocaleString()} · {entry.status.replaceAll('_', ' ')} · {entry.notes}</li>)}</ol></details> : null}
          </SectionCard> : null}
        </SectionCard> : null}

        {options && options.students.length === 0 ? <ApplicationState kind="empty" title="No authorized students" description="No active students are currently assigned to your classrooms." /> : null}
      </main>
    </SchoolShell>
  )
}

function DraftEditor({ detail, saving, onSave }: {
  detail: any
  saving: boolean
  onSave: (body: Record<string, unknown>) => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  if (!editing) return <button type="button" className={styles.textButton} onClick={() => setEditing(true)}>Edit draft details</button>
  return <form className={styles.form} onSubmit={async (event) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    await onSave({
      title: form.get('title'),
      description: form.get('description'),
      learningObjective: form.get('learningObjective'),
      teacherInstructions: form.get('teacherInstructions'),
      teacherNotes: form.get('teacherNotes'),
      startAt: new Date(String(form.get('startAt'))).toISOString(),
      reviewAt: new Date(String(form.get('reviewAt'))).toISOString(),
      targetAt: new Date(String(form.get('targetAt'))).toISOString(),
    })
    setEditing(false)
  }}>
    <FormField label="Plan title" htmlFor="edit-plan-title" required><input id="edit-plan-title" name="title" defaultValue={detail.title} required minLength={3} maxLength={160} /></FormField>
    <FormField label="Learning objective" htmlFor="edit-plan-objective" required><textarea id="edit-plan-objective" name="learningObjective" defaultValue={detail.learningObjective} required minLength={3} maxLength={1000} /></FormField>
    <FormField label="Description" htmlFor="edit-plan-description"><textarea id="edit-plan-description" name="description" defaultValue={detail.description} maxLength={2000} /></FormField>
    <FormField label="Teacher instructions" htmlFor="edit-plan-instructions"><textarea id="edit-plan-instructions" name="teacherInstructions" defaultValue={detail.teacherInstructions} maxLength={3000} /></FormField>
    <FormField label="Teacher notes" htmlFor="edit-plan-notes"><textarea id="edit-plan-notes" name="teacherNotes" defaultValue={detail.teacherNotes} maxLength={5000} /></FormField>
    <FormField label="Start date" htmlFor="edit-plan-start" required><input id="edit-plan-start" type="datetime-local" name="startAt" defaultValue={localDateTime(new Date(detail.startAt))} required /></FormField>
    <FormField label="Review date" htmlFor="edit-plan-review" required><input id="edit-plan-review" type="datetime-local" name="reviewAt" defaultValue={localDateTime(new Date(detail.reviewAt))} required /></FormField>
    <FormField label="Target date" htmlFor="edit-plan-target" required><input id="edit-plan-target" type="datetime-local" name="targetAt" defaultValue={localDateTime(new Date(detail.targetAt))} required /></FormField>
    <div className={`${styles.wide} ${styles.actions}`}><button type="submit" className={styles.primary} disabled={saving}>{saving ? 'Saving…' : 'Save draft details'}</button><button type="button" className={styles.secondary} onClick={() => setEditing(false)}>Cancel editing</button></div>
  </form>
}

function DraftGoalEditor({ grade, activities, saving, onAdd }: {
  grade: number
  activities: Array<{ id: string; skill: string | null; title: string; lessonTitle: string; levelTitle: string | null }>
  saving: boolean
  onAdd: (goal: GoalDraft) => Promise<boolean>
}) {
  const [goal, setGoal] = useState<GoalDraft>(defaultGoal)
  const availableSkills = Object.entries(skillLabels).filter(([value]) => value !== 'alphabet_recognition' || grade === 0)
  const availableMetrics = metricsFor(goal.skill).filter((metric) => metric !== 'alphabet_accuracy' || grade === 0)
  return <form className={`${styles.form} ${styles.draftGoalForm}`} onSubmit={async (event) => {
    event.preventDefault()
    if (await onAdd(goal)) setGoal(defaultGoal())
  }}>
    <div className={styles.sectionTitle}><div><h4>Add a goal to this draft</h4><p>The server captures the authorized evidence baseline when the goal is saved.</p></div></div>
    <div className={styles.formGrid}>
      <FormField label="Learning skill" htmlFor="draft-goal-skill" required>
        <select id="draft-goal-skill" value={goal.skill} onChange={(event) => {
          const nextSkill = event.target.value
          const nextMetric = metricsFor(nextSkill).filter((metric) => metric !== 'alphabet_accuracy' || grade === 0)[0] || 'teacher_review'
          setGoal((current) => ({ ...current, skill: nextSkill, metric: nextMetric, targetValue: nextMetric === 'teacher_review' ? '' : nextMetric === 'activity_count' || nextMetric === 'completed_levels' ? '3' : '80', activityIds: [] }))
        }}>
          {availableSkills.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>
      </FormField>
      <FormField label="Measurement method" htmlFor="draft-goal-metric" required>
        <select id="draft-goal-metric" value={goal.metric} onChange={(event) => {
          const metric = event.target.value as GoalMetric
          setGoal((current) => ({ ...current, metric, targetValue: metric === 'teacher_review' ? '' : metric === 'activity_count' || metric === 'completed_levels' ? '3' : '80' }))
        }}>
          {availableMetrics.map((metric) => <option value={metric} key={metric}>{metricLabels[metric]}</option>)}
        </select>
      </FormField>
      <FormField label="Goal description" htmlFor="draft-goal-description" required>
        <textarea id="draft-goal-description" value={goal.description} required minLength={3} maxLength={500} rows={2} onChange={(event) => setGoal((current) => ({ ...current, description: event.target.value }))} />
      </FormField>
      <FormField label="Success criteria" htmlFor="draft-goal-criteria" required>
        <textarea id="draft-goal-criteria" value={goal.successCriteria} required minLength={3} maxLength={500} rows={2} onChange={(event) => setGoal((current) => ({ ...current, successCriteria: event.target.value }))} />
      </FormField>
      {goal.metric !== 'teacher_review' ? <FormField label="Target" htmlFor="draft-goal-target" required helpText={goal.metric.includes('accuracy') || goal.metric.includes('percentage') ? 'Percentage from 0 to 100. The target must exceed any available baseline.' : 'Whole-number target greater than any available baseline.'}>
        <input id="draft-goal-target" type="number" min={1} max={goal.metric.includes('accuracy') || goal.metric.includes('percentage') ? 100 : 100000} step={1} value={goal.targetValue} required onChange={(event) => setGoal((current) => ({ ...current, targetValue: event.target.value }))} />
      </FormField> : <div className={styles.readonlyField}><b>Measurement</b><span>Teacher review; numeric progress will not be inferred.</span></div>}
      {goal.metric === 'activity_accuracy' || goal.metric === 'activity_count' ? <FormField label="Published curriculum activities" htmlFor="draft-goal-activities" helpText="Select only if this goal is tied to specific published activities.">
        <select id="draft-goal-activities" multiple value={goal.activityIds} onChange={(event) => setGoal((current) => ({ ...current, activityIds: Array.from(event.target.selectedOptions, (option) => option.value) }))}>
          {activities.filter((activity) => activity.skill === goal.skill).map((activity) => <option value={activity.id} key={activity.id}>{activity.levelTitle || 'Published level'} · {activity.lessonTitle} · {activity.title}</option>)}
        </select>
      </FormField> : null}
    </div>
    <div className={`${styles.wide} ${styles.actions}`}>
      <button type="submit" className={styles.secondary} disabled={saving}>{saving ? 'Saving…' : 'Add goal to draft'}</button>
    </div>
  </form>
}

function AssignmentLinkForm({ goals, assignments, saving, onSubmit }: {
  goals: PlanGoal[]
  assignments: Array<{ id: string; title: string; status: string; dueAt: string; availableGoalIds: string[] }>
  saving: boolean
  onSubmit: (goalId: string, assignmentId: string) => Promise<void>
}) {
  const [goalId, setGoalId] = useState(goals[0]?.goalId || '')
  const eligible = assignments.filter((assignment) => assignment.availableGoalIds.includes(goalId))
  useEffect(() => {
    if (!goals.some((goal) => goal.goalId === goalId)) setGoalId(goals[0]?.goalId || '')
  }, [goals, goalId])
  return <form className={styles.inlineForm} onSubmit={async (event) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    await onSubmit(goalId, String(form.get('assignmentId') || ''))
  }}>
    <label>Goal<select value={goalId} onChange={(event) => setGoalId(event.target.value)} required>{goals.map((goal) => <option value={goal.goalId} key={goal.goalId}>{goal.description}</option>)}</select></label>
    <label>Authorized assignment<select name="assignmentId" required disabled={!eligible.length}>{eligible.map((item) => <option value={item.id} key={item.id}>{item.title} · {item.status}</option>)}</select></label>
    <button type="submit" className={styles.secondary} disabled={saving || !eligible.length}><BookOpenCheck size={15} />Link assignment</button>
    {!eligible.length ? <p className={styles.muted}>No available assignment matches this goal.</p> : null}
  </form>
}
