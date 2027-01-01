'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { formatLearningDuration } from '@/lib/learning-duration'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  Activity,
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Download,
  FileSpreadsheet,
  Minus,
  Printer,
  RotateCw,
  Sparkles,
  Table2,
  Target,
  Users,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import {
  schoolService,
  type AnalyticsOverview,
  type LearningProgressLevelReport,
  type LearningProgressLevelsForGrade,
  type LearningProgressOverview,
  type LearningProgressState,
  type LearningProgressStudentDetail,
} from '@/services/school-service'
import { gradeLabel } from '@/lib/grade-label'
import { EvidenceReport } from '@/components/school/evidence-report'
import { GuidedLearningInsights } from '@/components/school/guided-learning-insights'
import { KGAlphabetReport } from '@/components/school/kg-alphabet-report'
import { ReportCsvDownload } from '@/components/school/report-csv-download'
import { useAuth } from '@/components/auth/auth-provider'
import './reports.css'

type DatePreset = 'all' | 'today' | 'week' | 'month' | 'this-month' | 'last-month' | 'custom'
type ReportCategory = 'all' | 'progress' | 'practice'
type GradeView = 'chart' | 'table'
type ReportMetric = {
  label: string
  value: number | string
  support: string
  Icon: LucideIcon
  ratio?: number
  comparison?: number
}

const DAY_MS = 24 * 60 * 60 * 1000

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function shiftUtcDays(date: Date, amount: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + amount))
}

function rangeForPreset(preset: Exclude<DatePreset, 'custom'>, now = new Date()) {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  if (preset === 'all') return { from: '', to: '' }
  if (preset === 'today') return { from: isoDate(today), to: isoDate(today) }
  if (preset === 'week') return { from: isoDate(shiftUtcDays(today, -6)), to: isoDate(today) }
  if (preset === 'month') return { from: isoDate(shiftUtcDays(today, -29)), to: isoDate(today) }
  if (preset === 'this-month') {
    return { from: isoDate(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1))), to: isoDate(today) }
  }
  const lastMonthEnd = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0))
  return {
    from: isoDate(new Date(Date.UTC(lastMonthEnd.getUTCFullYear(), lastMonthEnd.getUTCMonth(), 1))),
    to: isoDate(lastMonthEnd),
  }
}

function previousUtcRange(from: string, to: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return null
  const start = Date.parse(`${from}T00:00:00.000Z`)
  const end = Date.parse(`${to}T00:00:00.000Z`)
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    isoDate(new Date(start)) !== from ||
    isoDate(new Date(end)) !== to ||
    start > end
  ) return null
  const length = Math.floor((end - start) / DAY_MS) + 1
  const previousEnd = start - DAY_MS
  const previousStart = previousEnd - (length - 1) * DAY_MS
  return { from: isoDate(new Date(previousStart)), to: isoDate(new Date(previousEnd)) }
}

function csvCell(value: unknown): string {
  const text = value == null ? '' : String(value)
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text
  return `"${safe.replace(/"/g, '""')}"`
}

function downloadCsv(filename: string, rows: unknown[][]) {
  const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

function formatUtcDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

function stateLabel(state: LearningProgressState): string {
  if (state === 'completed') return 'Completed'
  if (state === 'in_progress') return 'In progress'
  return 'Not started'
}

function changeLabel(delta: number): string {
  if (delta > 0) return `+${delta} vs previous`
  if (delta < 0) return `${delta} vs previous`
  return 'No change vs previous'
}

export default function LearningProgressReportsPage() {
  return (
    <Suspense
      fallback={
        <SchoolShell
          title="Reports & Analytics"
          subtitle="Loading verified progress…"
          workspaceClassName="school-reports-workspace"
        >
          <div className="school-reports">
            <p className="school-reports__loading-copy">Loading report…</p>
          </div>
        </SchoolShell>
      }
    >
      <LearningProgressReportsContent />
    </Suspense>
  )
}

function LearningProgressReportsContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { role } = useAuth()
  const isTeacher = role === 'TEACHER'

  const gradeParam = searchParams.get('grade')
  const levelParam = searchParams.get('levelId')
  const stateParam = searchParams.get('state') as LearningProgressState | null
  const studentParam = searchParams.get('studentId')
  const classNameParam = searchParams.get('className') || ''
  const divisionParam = searchParams.get('division')
  const initialDivision: 'A' | 'B' | 'C' | 'D' | '' = divisionParam === 'A' || divisionParam === 'B' || divisionParam === 'C' || divisionParam === 'D'
    ? divisionParam
    : ''
  const fromParam = searchParams.get('from') || ''
  const toParam = searchParams.get('to') || ''

  const selectedGrade = gradeParam !== null && gradeParam !== '' ? Number(gradeParam) : undefined
  const selectedState =
    stateParam && ['completed', 'in_progress', 'not_started'].includes(stateParam) ? stateParam : undefined

  const [overview, setOverview] = useState<LearningProgressOverview | null>(null)
  const [levels, setLevels] = useState<LearningProgressLevelsForGrade | null>(null)
  const [levelReport, setLevelReport] = useState<LearningProgressLevelReport | null>(null)
  const [studentDetail, setStudentDetail] = useState<LearningProgressStudentDetail | null>(null)
  const [attemptAnalytics, setAttemptAnalytics] = useState<AnalyticsOverview | null>(null)
  const [weakSkills, setWeakSkills] = useState<Array<{ skill: string; occurrences: number; studentCount: number }>>([])
  const [showAttemptAnalytics, setShowAttemptAnalytics] = useState(false)

  const [from, setFrom] = useState(fromParam)
  const [to, setTo] = useState(toParam)
  const [datePreset, setDatePreset] = useState<DatePreset>(fromParam || toParam ? 'custom' : 'all')
  const [className, setClassName] = useState(classNameParam)
  const [division, setDivision] = useState<'A' | 'B' | 'C' | 'D' | ''>(initialDivision)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [recentSearch, setRecentSearch] = useState('')
  const [page, setPage] = useState(1)
  const [reportCategory, setReportCategory] = useState<ReportCategory>('all')
  const [gradeView, setGradeView] = useState<GradeView>('chart')
  const [sortByActivity, setSortByActivity] = useState(false)
  const [comparePrevious, setComparePrevious] = useState(false)
  const [previousOverview, setPreviousOverview] = useState<LearningProgressOverview | null>(null)
  const [comparisonLoading, setComparisonLoading] = useState(false)
  const [comparisonError, setComparisonError] = useState('')
  const [lastUpdated, setLastUpdated] = useState<string | null>(null)

  const [loading, setLoading] = useState(true)
  const [levelLoading, setLevelLoading] = useState(false)
  const [error, setError] = useState('')
  const [exportBusy, setExportBusy] = useState(false)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const setQuery = useCallback(
    (patch: Record<string, string | null | undefined>) => {
      const next = new URLSearchParams(searchParams.toString())
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === undefined || value === '') next.delete(key)
        else next.set(key, value)
      }
      router.replace(`/school/reports?${next.toString()}`)
    },
    [router, searchParams],
  )

  const previousRange = useMemo(() => previousUtcRange(from, to), [from, to])
  const currentPeriodLabel = from || to
    ? `${from || 'Open start'} → ${to || 'Open end'}`
    : 'All time'

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    const filters = {
      grade: selectedGrade,
      className: className.trim() || undefined,
      division: division || undefined,
      from: from || undefined,
      to: to || undefined,
    }
    Promise.all([
      schoolService.getLearningProgressOverview(filters),
      schoolService.getAnalytics({ grade: selectedGrade, division: division || undefined }).catch(() => null),
      schoolService.getWeakestSkills({ grade: selectedGrade, division: division || undefined }).catch(() => []),
    ])
      .then(([ov, analytics, skills]) => {
        if (!active) return
        setOverview(ov)
        setAttemptAnalytics(analytics)
        setWeakSkills(Array.isArray(skills) ? skills : [])
        setLastUpdated(new Date().toISOString())
      })
      .catch(() => {
        if (active) setError('Learning progress could not be loaded. Please try again.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [selectedGrade, className, division, from, to, reload])

  useEffect(() => {
    if (!comparePrevious || !previousRange) {
      setPreviousOverview(null)
      setComparisonError('')
      setComparisonLoading(false)
      return
    }
    let active = true
    setPreviousOverview(null)
    setComparisonLoading(true)
    setComparisonError('')
    schoolService.getLearningProgressOverview({
      grade: selectedGrade,
      className: className.trim() || undefined,
      division: division || undefined,
      from: previousRange.from,
      to: previousRange.to,
    })
      .then((data) => { if (active) setPreviousOverview(data) })
      .catch(() => { if (active) setComparisonError('Previous-period comparison could not be loaded.') })
      .finally(() => { if (active) setComparisonLoading(false) })
    return () => { active = false }
  }, [comparePrevious, previousRange, selectedGrade, className, division, reload])

  useEffect(() => {
    if (selectedGrade === undefined || Number.isNaN(selectedGrade)) {
      setLevels(null)
      return
    }
    let active = true
    schoolService
      .getLearningProgressLevels(selectedGrade)
      .then((data) => {
        if (active) setLevels(data)
      })
      .catch(() => {
        if (active) setLevels({ grade: selectedGrade, classId: null, levels: [] })
      })
    return () => {
      active = false
    }
  }, [selectedGrade, reload])

  useEffect(() => {
    if (!levelParam) {
      setLevelReport(null)
      return
    }
    let active = true
    setLevelLoading(true)
    schoolService
      .getLearningProgressLevelReport(levelParam, {
        grade: selectedGrade,
        className: className.trim() || undefined,
        division: division || undefined,
        from: from || undefined,
        to: to || undefined,
        state: selectedState,
        search: debouncedSearch || undefined,
        page,
        limit: 25,
      })
      .then((report) => {
        if (active) setLevelReport(report)
      })
      .catch(() => {
        if (active) setError('Level report could not be loaded.')
      })
      .finally(() => {
        if (active) setLevelLoading(false)
      })
    return () => {
      active = false
    }
  }, [levelParam, selectedGrade, className, division, from, to, selectedState, debouncedSearch, page, reload])

  useEffect(() => {
    if (!studentParam) {
      setStudentDetail(null)
      return
    }
    let active = true
    schoolService
      .getLearningProgressStudent(studentParam)
      .then((detail) => {
        if (active) setStudentDetail(detail)
      })
      .catch(() => {
        if (active) setError('Student progress detail could not be loaded.')
      })
    return () => {
      active = false
    }
  }, [studentParam, reload])

  const metrics = useMemo<ReportMetric[]>(() => {
    const current = overview?.metrics
    const previous = previousOverview?.metrics
    const enrolled = current?.enrolledStudents ?? 0
    const ratio = (value: number | undefined) => enrolled > 0 && value !== undefined
      ? Math.min(100, Math.round((value / enrolled) * 100))
      : undefined
    const delta = (value: number | undefined, previousValue: number | undefined) =>
      value !== undefined && previousValue !== undefined ? value - previousValue : undefined
    return [
      {
        label: 'Enrolled students',
        value: current?.enrolledStudents ?? '—',
        support: isTeacher ? 'Students in your teaching scope' : 'Active students in this school scope',
        Icon: Users,
      },
      {
        label: 'Active learners',
        value: current?.activeLearnersInPeriod ?? '—',
        support: 'Learners with activity in the selected period',
        ratio: ratio(current?.activeLearnersInPeriod),
        comparison: delta(current?.activeLearnersInPeriod, previous?.activeLearnersInPeriod),
        Icon: Activity,
      },
      {
        label: 'Verified completions',
        value: current?.uniqueVerifiedLevelCompletions ?? '—',
        support: 'Canonical level completions',
        comparison: delta(current?.uniqueVerifiedLevelCompletions, previous?.uniqueVerifiedLevelCompletions),
        Icon: CheckCircle2,
      },
      {
        label: 'Students with progress',
        value: current?.studentsWhoCompletedAtLeastOneLevel ?? '—',
        support: 'Students with at least one completion',
        ratio: ratio(current?.studentsWhoCompletedAtLeastOneLevel),
        Icon: Target,
      },
      {
        label: 'In progress · all time',
        value: current?.studentsInProgress ?? '—',
        support: 'Students with an unfinished learning record',
        ratio: ratio(current?.studentsInProgress),
        Icon: BarChart3,
      },
      {
        label: 'Active teachers',
        value: current?.teacherCount ?? '—',
        support: 'Active teacher accounts · roster',
        Icon: Users,
      },
      {
        label: 'Learning time',
        value: formatLearningDuration(current?.measuredLearningTime?.seconds),
        support: current?.measuredLearningTime?.seconds == null ? 'No lesson-time records yet' : 'Foreground lesson time estimate',
        comparison: delta(current?.measuredLearningTime?.seconds ?? undefined, previous?.measuredLearningTime?.seconds ?? undefined),
        Icon: Clock3,
      },
    ] as const
  }, [overview, previousOverview, isTeacher])

  const gradeActivity = useMemo(() => {
    const rows = overview?.gradeBreakdown ?? []
    return rows.map((row) => ({
      ...row,
      activityRate: row.enrolledStudents
        ? Math.round((row.studentsWithLearningActivity / row.enrolledStudents) * 100)
        : 0,
    })).sort((a, b) => sortByActivity
      ? b.activityRate - a.activityRate || a.grade - b.grade
      : a.grade - b.grade)
  }, [overview, sortByActivity])

  const filteredRecentCompletions = useMemo(() => {
    const query = recentSearch.trim().toLocaleLowerCase()
    return (overview?.recentCompletions ?? []).filter((row) =>
      !query || `${row.fullName} ${row.rollNumber} ${row.levelTitle} ${row.grade ?? ''} ${row.className ?? ''}`
        .toLocaleLowerCase().includes(query))
  }, [overview, recentSearch])

  const reportInsights = useMemo(() => {
    const insights: Array<{ title: string; detail: string; tone: 'violet' | 'cyan' | 'amber' }> = []
    const current = overview?.metrics
    const previous = previousOverview?.metrics
    if (comparePrevious && current && previous) {
      const activeDelta = current.activeLearnersInPeriod - previous.activeLearnersInPeriod
      const completionDelta = current.uniqueVerifiedLevelCompletions - previous.uniqueVerifiedLevelCompletions
      insights.push({
        title: activeDelta === 0 ? 'Learner activity held steady' : `Learner activity ${activeDelta > 0 ? 'increased' : 'decreased'}`,
        detail: `${Math.abs(activeDelta)} ${Math.abs(activeDelta) === 1 ? 'learner' : 'learners'} ${activeDelta > 0 ? 'above' : activeDelta < 0 ? 'below' : 'matching'} the previous equivalent period.`,
        tone: activeDelta >= 0 ? 'cyan' : 'amber',
      })
      insights.push({
        title: completionDelta === 0 ? 'Verified completions held steady' : `Verified completions ${completionDelta > 0 ? 'increased' : 'decreased'}`,
        detail: `${Math.abs(completionDelta)} ${Math.abs(completionDelta) === 1 ? 'completion' : 'completions'} ${completionDelta > 0 ? 'above' : completionDelta < 0 ? 'below' : 'matching'} the previous equivalent period.`,
        tone: completionDelta >= 0 ? 'violet' : 'amber',
      })
    }

    const populatedGrades = gradeActivity.filter((row) => row.enrolledStudents > 0)
    if (populatedGrades.length > 1) {
      const ranked = [...populatedGrades].sort((a, b) => b.activityRate - a.activityRate)
      const leader = ranked[0]
      const lowest = ranked[ranked.length - 1]
      if (leader.activityRate !== lowest.activityRate) {
        insights.push({
          title: `${gradeLabel(leader.grade)} leads learner activity`,
          detail: `${leader.activityRate}% of its enrolled students had activity, compared with ${lowest.activityRate}% in ${gradeLabel(lowest.grade)}.`,
          tone: 'cyan',
        })
      }
    }
    if (weakSkills[0]) {
      insights.push({
        title: `Practice focus: ${weakSkills[0].skill}`,
        detail: `${weakSkills[0].occurrences} unresolved attempts across ${weakSkills[0].studentCount} students (all-time practice data).`,
        tone: 'amber',
      })
    }
    return insights
  }, [overview, previousOverview, comparePrevious, gradeActivity, weakSkills])

  async function exportLevelCsv() {
    if (!levelParam) return
    setExportBusy(true)
    try {
      const blob = await schoolService.downloadLearningProgressLevelCsv(levelParam, {
        grade: selectedGrade,
        className: className.trim() || undefined,
        division: division || undefined,
        from: from || undefined,
        to: to || undefined,
        state: selectedState,
        search: debouncedSearch || undefined,
      })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `talkora-level-progress-${levelParam}.csv`
      document.body.append(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
    } catch {
      setError('CSV export failed. Check your permissions and try again.')
    } finally {
      setExportBusy(false)
    }
  }

  function applyDatePreset(preset: Exclude<DatePreset, 'custom'>) {
    const range = rangeForPreset(preset)
    setDatePreset(preset)
    setFrom(range.from)
    setTo(range.to)
    setPage(1)
    setQuery({ from: range.from || null, to: range.to || null })
  }

  function resetFilters() {
    setFrom('')
    setTo('')
    setDatePreset('all')
    setClassName('')
    setDivision('')
    setSearch('')
    setRecentSearch('')
    setPage(1)
    setReportCategory('all')
    setComparePrevious(false)
    setQuery({
      from: null,
      to: null,
      grade: null,
      className: null,
      division: null,
      levelId: null,
      state: null,
      studentId: null,
    })
  }

  function selectGrade(grade: number) {
    setPage(1)
    setQuery({ grade: String(grade), levelId: null, state: null, studentId: null })
  }

  function exportVisibleReport() {
    if (!overview) return
    setExportBusy(true)
    try {
      const rows: unknown[][] = [
        ['Report section', 'Field', 'Value', 'Details'],
        ['Filters', 'Period', currentPeriodLabel, 'UTC'],
        ['Filters', 'Grade', selectedGrade === undefined ? 'All grades' : gradeLabel(selectedGrade), ''],
        ['Filters', 'Division', division ? `Division ${division}` : 'All divisions', ''],
        ['Filters', 'Section', className.trim() || 'All sections', ''],
        ['Filters', 'Category', reportCategory, ''],
      ]
      const current = overview.metrics
      rows.push(
        ['Overview', 'Enrolled students', current.enrolledStudents, ''],
        ['Overview', 'Active learners', current.activeLearnersInPeriod, ''],
        ['Overview', 'Verified level completions', current.uniqueVerifiedLevelCompletions, ''],
        ['Overview', 'Students with at least one completion', current.studentsWhoCompletedAtLeastOneLevel, ''],
        ['Overview', 'Students in progress', current.studentsInProgress, ''],
        ['Overview', 'Teachers in scope', current.teacherCount, ''],
        ['Overview', 'Active lesson time (seconds)', current.measuredLearningTime?.seconds ?? '', ''],
      )

      if (reportCategory !== 'practice') {
        rows.push(['Grade breakdown', 'Grade', 'Enrolled', 'Activity students / verified completions / in progress / not started'])
        for (const row of gradeActivity) {
          rows.push([
            'Grade breakdown',
            gradeLabel(row.grade),
            row.enrolledStudents,
            `${row.studentsWithLearningActivity} / ${row.uniqueVerifiedLevelCompletions} / ${row.studentsInProgress} / ${row.studentsNotStarted}`,
          ])
        }
        if (studentDetail) {
          rows.push(['Student detail', 'Level', 'State', 'Completed at / Attempts'])
          for (const row of studentDetail.levels) {
            rows.push([
              'Student detail',
              row.levelTitle,
              stateLabel(row.state),
              `${row.completedAt || ''} / ${row.attemptCount}`,
            ])
          }
        } else if (levelReport) {
          rows.push(['Level roster', 'Student', 'State', 'Completed at'])
          for (const row of levelReport.students) {
            rows.push([
              'Level roster',
              row.fullName,
              stateLabel(row.state),
              row.completedAt || '',
            ])
          }
        } else {
          rows.push(['Recent completion', 'Student', 'Level', 'Completed at'])
          for (const row of filteredRecentCompletions) {
            rows.push(['Recent completion', row.fullName, row.levelTitle, row.completedAt || ''])
          }
        }
      }

      if (reportCategory !== 'progress' && attemptAnalytics) {
        rows.push(
          ['Attempt analytics · all time', 'Average attempt accuracy', `${attemptAnalytics.avgAccuracy}%`, ''],
          ['Attempt analytics · all time', 'Attempts', attemptAnalytics.totalAttempts, ''],
          ['Attempt analytics · all time', 'Active lesson time (seconds)', attemptAnalytics.measuredLearningTime?.seconds ?? '', ''],
        )
        for (const row of attemptAnalytics.gradeBreakdown) {
          rows.push([
            'Attempt analytics · all time',
            gradeLabel(row.grade),
            `${row.avgAccuracy}% average accuracy`,
            `${row.attemptedStudentCount} of ${row.studentCount} students attempted`,
          ])
        }
        for (const skill of weakSkills) {
          rows.push(['Unresolved skills', skill.skill, skill.occurrences, `${skill.studentCount} students`])
        }
      }
      downloadCsv(`talkora-reports-${new Date().toISOString().slice(0, 10)}.csv`, rows)
    } catch {
      setError('Report export failed. Please try again.')
    } finally {
      setExportBusy(false)
    }
  }

  return (
    <SchoolShell
      title="Reports & Analytics"
      subtitle={
        isTeacher
          ? 'A clear view of verified progress and learning activity in your teaching scope.'
          : 'A clear view of verified progress and learning activity across your school.'
      }
      workspaceClassName="school-reports-workspace"
    >
      <EvidenceReport key={studentParam || 'cohort'} studentId={studentParam || undefined} />
      <details className="report-advanced a4-noprint" open={!!(levelParam || studentParam)}>
      <summary>Advanced curriculum reports, filters & CSV exports</summary>
      <div className="school-reports">
      <section className="school-reports__hero" aria-labelledby="school-reports-title">
        <div className="school-reports__hero-copy">
          <span className="school-reports__eyebrow">
            <Sparkles size={13} /> LEARNING INTELLIGENCE
          </span>
          <h2 id="school-reports-title">Curriculum progress detail</h2>
          <p>
            Explore verified learning milestones, learner activity, and practice patterns using your authorized
            school data.
          </p>
          <div className="school-reports__hero-meta">
            <span><CalendarDays size={14} /> {currentPeriodLabel}</span>
            <span>
              <i className={`school-reports__status-dot${loading ? ' is-loading' : ''}`} />
              {loading ? 'Updating reports' : lastUpdated
                ? `Updated ${new Intl.DateTimeFormat(undefined, { timeStyle: 'short' }).format(new Date(lastUpdated))}`
                : 'Waiting for report data'}
            </span>
          </div>
        </div>
        <div className="school-reports__hero-actions">
          <button
            className="school-reports__button school-reports__button--hero"
            type="button"
            disabled={loading}
            onClick={() => setReload((value) => value + 1)}
          >
            <RotateCw size={15} className={loading ? 'school-reports__spin' : ''} />
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          <button
            className="school-reports__button school-reports__button--hero"
            type="button"
            disabled={!overview || exportBusy}
            onClick={exportVisibleReport}
          >
            <FileSpreadsheet size={15} /> {exportBusy ? 'Preparing…' : 'Export CSV'}
          </button>
          <button
            className="school-reports__button school-reports__button--hero school-reports__button--print"
            type="button"
            onClick={() => window.print()}
          >
            <Printer size={15} /> Print / PDF
          </button>
        </div>
      </section>

      {error ? (
        <div className="school-reports__error" role="alert">
          {error}{' '}
          <button
            type="button"
            onClick={() => {
              setError('')
              setReload((value) => value + 1)
            }}
          >
            Retry
          </button>
        </div>
      ) : null}

      <section className="school-reports__card school-reports__toolbar" aria-label="Report filters">
        <div className="school-reports__toolbar-heading">
          <div>
            <span className="school-reports__section-kicker">REPORT CONTROLS</span>
            <h2>Refine your view</h2>
          </div>
          <button className="school-reports__reset" type="button" onClick={resetFilters}>
            Reset filters
          </button>
        </div>
        <div className="school-reports__preset-row" role="group" aria-label="Reporting period">
          {([
            ['all', 'All time'],
            ['today', 'Today'],
            ['week', 'Last 7 days'],
            ['month', 'Last 30 days'],
            ['this-month', 'This month'],
            ['last-month', 'Last month'],
          ] as const).map(([preset, label]) => (
            <button
              key={preset}
              className={`school-reports__preset${datePreset === preset ? ' is-active' : ''}`}
              type="button"
              aria-pressed={datePreset === preset}
              onClick={() => applyDatePreset(preset)}
            >
              {label}
            </button>
          ))}
          {datePreset === 'custom' ? (
            <span className="school-reports__custom-label">Custom range</span>
          ) : null}
        </div>
        <div className="school-reports__filter-controls">
          <label>
            <span>From · UTC</span>
            <input
              type="date"
              value={from}
              onChange={(event) => {
                setFrom(event.target.value)
                setDatePreset('custom')
                setPage(1)
                setQuery({ from: event.target.value || null })
              }}
            />
          </label>
          <label>
            <span>To · UTC</span>
            <input
              type="date"
              value={to}
              onChange={(event) => {
                setTo(event.target.value)
                setDatePreset('custom')
                setPage(1)
                setQuery({ to: event.target.value || null })
              }}
            />
          </label>
          <label>
            <span>Grade</span>
            <select
              value={selectedGrade === undefined ? '' : String(selectedGrade)}
              onChange={(event) => {
                const value = event.target.value
                setDivision('')
                setPage(1)
                setQuery({
                  grade: value === '' ? null : value,
                  division: null,
                  levelId: null,
                  state: null,
                  studentId: null,
                })
              }}
            >
              <option value="">All grades</option>
              {Array.from({ length: 11 }, (_, grade) => (
                <option key={grade} value={grade}>
                  {gradeLabel(grade)}
                </option>
              ))}
            </select>
          </label>
          {selectedGrade !== undefined && selectedGrade > 0 ? <label>
            <span>Division</span>
            <select
              value={division}
              onChange={(event) => {
                const value = event.target.value
                const nextDivision = value === 'A' || value === 'B' || value === 'C' || value === 'D' ? value : ''
                setDivision(nextDivision)
                setPage(1)
                setQuery({ division: nextDivision || null })
              }}
            >
              <option value="">All divisions</option>
              {['A', 'B', 'C', 'D'].map((value) => <option key={value} value={value}>Division {value}</option>)}
            </select>
          </label> : null}
          <label>
            <span>Class / section</span>
            <input
              className="school-reports__section-input"
              value={className}
              placeholder="e.g. A"
              onChange={(event) => setClassName(event.target.value)}
              onBlur={() => {
                setPage(1)
                setQuery({ className: className.trim() || null })
              }}
            />
          </label>
          <label>
            <span>Report category</span>
            <select
              value={reportCategory}
              onChange={(event) => {
                const next = event.target.value as ReportCategory
                setReportCategory(next)
                if (next === 'practice') setShowAttemptAnalytics(true)
              }}
            >
              <option value="all">All reports</option>
              <option value="progress">Verified progress</option>
              <option value="practice">Practice &amp; skills</option>
            </select>
          </label>
        </div>
        <div className="school-reports__toolbar-footer">
          <label
            className={`school-reports__compare${!previousRange ? ' is-disabled' : ''}`}
            title={!previousRange ? 'Choose a complete, valid date range to compare periods.' : undefined}
          >
            <input
              type="checkbox"
              checked={comparePrevious}
              disabled={!previousRange}
              onChange={(event) => setComparePrevious(event.target.checked)}
            />
            Compare with previous {from && to ? 'period' : 'range'}
          </label>
          <p className="school-reports__scope">
          Data scope: {currentPeriodLabel}
          {selectedGrade !== undefined ? ` · ${gradeLabel(selectedGrade)}` : ''}
          {className.trim() ? ` · Class / section ${className.trim()}` : ''}
          {levelReport ? ` · Level ${levelReport.level.number}: ${levelReport.level.title}` : ''}
          {overview ? ` · Eligible roster ${overview.metrics.enrolledStudents}` : ''}
          </p>
        </div>
        {comparePrevious && previousRange ? (
          <p className="school-reports__comparison-note" role="status">
            Comparing {previousRange.from} → {previousRange.to}
            {comparisonLoading ? ' · Loading previous period…' : ''}
            {comparisonError ? ` · ${comparisonError}` : ''}
          </p>
        ) : null}
      </section>

      <div className="school-reports__metrics">
        {metrics.map(({ label, value, Icon, support, ratio, comparison }, index) => (
          <article
            className={`school-reports__card school-reports__metric school-reports__metric--tone-${index % 4}`}
            key={label}
          >
            <div className="school-reports__metric-top">
              <span className="school-reports__metric-icon"><Icon size={18} /></span>
              <small>{label}</small>
            </div>
            <strong>{loading && value === '—' ? '…' : value}</strong>
            <p>{support}</p>
            {ratio !== undefined ? (
              <div
                className="school-reports__metric-progress"
                role="img"
                aria-label={`${ratio}% of enrolled students`}
              >
                <span style={{ width: `${ratio}%` }} />
              </div>
            ) : null}
            {comparison !== undefined ? (
              <span className={`school-reports__metric-delta${comparison > 0 ? ' is-up' : comparison < 0 ? ' is-down' : ' is-neutral'}`}>
                {comparison > 0 ? <ArrowUpRight size={13} /> : comparison < 0 ? <ArrowDownRight size={13} /> : <Minus size={13} />}
                {changeLabel(comparison)}
              </span>
            ) : null}
          </article>
        ))}
      </div>

      {reportCategory !== 'practice' ? (
      <div className="school-reports__progress-reports">
      {studentDetail ? (
        <section className="school-reports__card school-reports__detail" aria-label="Student progress detail">
          <div className="school-reports__section-heading">
            <div>
              <button
                className="school-reports__text-button"
                type="button"
                onClick={() => setQuery({ studentId: null })}
              >
                <ArrowLeft size={14} /> Back to report
              </button>
              <h2>
                {studentDetail.student.fullName}{' '}
                <small>
                  · Roll {studentDetail.student.rollNumber} · {gradeLabel(studentDetail.student.grade)}
                  {studentDetail.student.className ? `-${studentDetail.student.className}` : ''}
                </small>
              </h2>
              <p className="school-reports__section-summary">
                {studentDetail.summary.verifiedLevelCompletions} verified completions ·{' '}
                {studentDetail.summary.inProgressLevels} in progress · Last activity{' '}
                {formatUtcDate(studentDetail.summary.lastActivityAt)}
              </p>
            </div>
            <Link
              className="school-reports__text-button"
              href={`/school/students/${studentDetail.student.id}`}
            >
              Open full student profile →
            </Link>
          </div>
          <div className="school-reports__table-scroll">
            <table className="school-reports__table">
              <thead>
                <tr style={{ textAlign: 'left', color: '#69728a', fontSize: 11 }}>
                  <th style={{ padding: '8px 6px' }}>Level</th>
                  <th style={{ padding: '8px 6px' }}>State</th>
                  <th style={{ padding: '8px 6px' }}>Completed</th>
                  <th style={{ padding: '8px 6px' }}>Attempts</th>
                  <th style={{ padding: '8px 6px' }}>Source</th>
                </tr>
              </thead>
              <tbody>
                {studentDetail.levels.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: 12, color: '#69728a' }}>
                      No verified progress recorded for this student yet.
                    </td>
                  </tr>
                ) : (
                  studentDetail.levels.map((row) => (
                    <tr key={`${row.source}-${row.levelId}`} style={{ borderTop: '1px solid #eef0f4' }}>
                      <td style={{ padding: '10px 6px' }}>
                        {row.levelNumber != null ? `L${row.levelNumber} · ` : ''}
                        {row.levelTitle}
                      </td>
                      <td style={{ padding: '10px 6px' }}>{stateLabel(row.state)}</td>
                      <td style={{ padding: '10px 6px' }}>{formatUtcDate(row.completedAt)}</td>
                      <td style={{ padding: '10px 6px' }}>{row.attemptCount}</td>
                      <td style={{ padding: '10px 6px' }}>
                        {row.source === 'kg_alphabet' ? 'KG alphabet' : 'Curriculum progress'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {!studentDetail && levelParam && levelReport ? (
        <section className="school-reports__card school-reports__detail" aria-label="Level completion report">
          <div className="school-reports__section-heading">
            <div>
              <button
                className="school-reports__text-button"
                type="button"
                onClick={() => {
                  setPage(1)
                  setQuery({ levelId: null, state: null })
                }}
              >
                <ArrowLeft size={14} /> Back to grade levels
              </button>
              <h2>
                Level {levelReport.level.number}: {levelReport.level.title}
              </h2>
              <p className="school-reports__section-summary">
                Eligible {levelReport.summary.eligibleStudents} · Completed {levelReport.summary.completed} · In
                progress {levelReport.summary.inProgress} · Not started {levelReport.summary.notStarted} · Rate{' '}
                {levelReport.summary.completionRate == null
                  ? 'unavailable'
                  : `${levelReport.summary.completionRate}%`}
              </p>
            </div>
            <button
              className="school-reports__button school-reports__button--primary"
              type="button"
              disabled={exportBusy}
              onClick={() => void exportLevelCsv()}
            >
              <Download size={14} /> {exportBusy ? 'Exporting…' : 'Export CSV'}
            </button>
          </div>

          <div className="school-reports__state-filters">
            {(
              [
                [undefined, 'All', levelReport.summary.eligibleStudents],
                ['completed', 'Completed', levelReport.summary.completed],
                ['in_progress', 'In progress', levelReport.summary.inProgress],
                ['not_started', 'Not started', levelReport.summary.notStarted],
              ] as const
            ).map(([state, label, count]) => {
              const active = selectedState === state || (!selectedState && state === undefined)
              return (
                <button
                  key={label}
                  className={`school-reports__state-filter${active ? ' is-active' : ''}`}
                  type="button"
                  onClick={() => {
                    setPage(1)
                    setQuery({ state: state || null })
                  }}
                >
                  {label} ({count})
                </button>
              )
            })}
          </div>

          <label className="school-reports__search-label">
            Search roster
            <input
              className="school-reports__input"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
              placeholder="Name or roll number"
            />
          </label>

          <div className="school-reports__table-scroll">
            {levelLoading ? (
              <p className="school-reports__loading-copy">Loading roster…</p>
            ) : (
              <table className="school-reports__table">
                <thead>
                  <tr style={{ textAlign: 'left', color: '#69728a', fontSize: 11 }}>
                    <th style={{ padding: '8px 6px' }}>Student</th>
                    <th style={{ padding: '8px 6px' }}>Roll</th>
                    <th style={{ padding: '8px 6px' }}>Class</th>
                    <th style={{ padding: '8px 6px' }}>State</th>
                    <th style={{ padding: '8px 6px' }}>Completed</th>
                    <th style={{ padding: '8px 6px' }} />
                  </tr>
                </thead>
                <tbody>
                  {levelReport.students.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ padding: 12, color: '#69728a' }}>
                        No students match this filter in your authorized roster.
                      </td>
                    </tr>
                  ) : (
                    levelReport.students.map((row) => (
                      <tr key={row.studentId} style={{ borderTop: '1px solid #eef0f4' }}>
                        <td style={{ padding: '10px 6px', fontWeight: 700 }}>{row.fullName}</td>
                        <td style={{ padding: '10px 6px' }}>{row.rollNumber}</td>
                        <td style={{ padding: '10px 6px' }}>
                          {gradeLabel(row.grade)}
                          {row.className ? `-${row.className}` : ''}
                        </td>
                        <td style={{ padding: '10px 6px' }}>{stateLabel(row.state)}</td>
                        <td style={{ padding: '10px 6px' }}>{formatUtcDate(row.completedAt)}</td>
                        <td style={{ padding: '10px 6px' }}>
                          <button
                            className="school-reports__text-button"
                            type="button"
                            onClick={() => setQuery({ studentId: row.studentId })}
                          >
                            History
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>

          {levelReport.pagination.pages > 1 ? (
            <div className="school-reports__pagination">
              <button
                className="school-reports__button"
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
              >
                Previous
              </button>
              <span className="school-reports__pagination-label">
                Page {levelReport.pagination.page} of {levelReport.pagination.pages}
              </span>
              <button
                className="school-reports__button"
                type="button"
                disabled={page >= levelReport.pagination.pages}
                onClick={() => setPage((value) => value + 1)}
              >
                Next
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      {!studentDetail && !levelParam ? (
        <div className="school-reports__overview-grid">
          <section className="school-reports__card school-reports__panel">
            <div className="school-reports__analytics-heading">
              <div>
                <span className="school-reports__section-kicker">VERIFIED PROGRESS</span>
                <h2 className="school-reports__panel-title">Learner activity by grade</h2>
              </div>
              <div className="school-reports__chart-actions">
                <button
                  type="button"
                  className={`school-reports__view-toggle${gradeView === 'chart' ? ' is-active' : ''}`}
                  aria-pressed={gradeView === 'chart'}
                  onClick={() => setGradeView('chart')}
                >
                  <BarChart3 size={14} /> Chart
                </button>
                <button
                  type="button"
                  className={`school-reports__view-toggle${gradeView === 'table' ? ' is-active' : ''}`}
                  aria-pressed={gradeView === 'table'}
                  onClick={() => setGradeView('table')}
                >
                  <Table2 size={14} /> Table
                </button>
              </div>
            </div>
            <p className="school-reports__panel-description">
              Share of enrolled students with recorded activity in this period. Select a grade to open its levels.
            </p>
            <div className="school-reports__chart-legend">
              <span><i /> Learners with activity / enrolled</span>
              <button type="button" onClick={() => setSortByActivity((value) => !value)}>
                Sort: {sortByActivity ? 'Activity' : 'Grade'}
              </button>
            </div>
            {gradeActivity.length ? (
              gradeView === 'chart' ? (
                <div className="school-reports__grade-chart" aria-label="Activity by grade">
                  {gradeActivity.map((row, index) => (
                    <button
                      key={row.grade}
                      className={`school-reports__grade-chart-row${selectedGrade === row.grade ? ' is-selected' : ''}`}
                      type="button"
                      aria-label={`${gradeLabel(row.grade)}: ${row.activityRate}% activity. View grade levels.`}
                      title={`View ${gradeLabel(row.grade)} levels`}
                      onClick={() => selectGrade(row.grade)}
                      style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }}
                    >
                      <span className="school-reports__grade-chart-label">
                        <b>{gradeLabel(row.grade)}</b>
                        <small>{row.studentsWithLearningActivity} / {row.enrolledStudents} learners</small>
                      </span>
                      <span className="school-reports__grade-chart-track">
                        <span style={{ width: `${row.activityRate}%` }} />
                      </span>
                      <strong>{row.activityRate}%</strong>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="school-reports__table-scroll">
                  <table className="school-reports__table school-reports__grade-table">
                    <thead>
                      <tr>
                        <th>Grade</th>
                        <th>Enrolled</th>
                        <th>Active learners</th>
                        <th>Verified completions</th>
                        <th>In progress</th>
                        <th>Not started</th>
                        <th>Activity rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {gradeActivity.map((row) => (
                        <tr key={row.grade}>
                          <td>
                            <button
                              className="school-reports__table-link"
                              type="button"
                              onClick={() => selectGrade(row.grade)}
                            >
                              {gradeLabel(row.grade)}
                            </button>
                          </td>
                          <td>{row.enrolledStudents}</td>
                          <td>{row.studentsWithLearningActivity}</td>
                          <td>{row.uniqueVerifiedLevelCompletions}</td>
                          <td>{row.studentsInProgress}</td>
                          <td>{row.studentsNotStarted}</td>
                          <td>{row.activityRate}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : (
              <p className="school-reports__empty-note">
                {loading ? 'Loading grade results…' : 'No enrolled students in this scope yet.'}
              </p>
            )}
          </section>

          <section className="school-reports__card school-reports__panel">
            <h2 className="school-reports__panel-title">
              {selectedGrade === undefined ? 'Select a grade to view levels' : `${gradeLabel(selectedGrade)} levels`}
            </h2>
            <p className="school-reports__panel-description">
              Open a level to see who completed it, who is in progress, and who has not started.
            </p>
            {selectedGrade === undefined ? (
              <p className="school-reports__empty-note">
                Choose a grade from the filter or the breakdown on the left.
              </p>
            ) : levels?.levels.length ? (
              levels.levels.map((level) => (
                <button
                  key={level.id}
                  className="school-reports__list-row"
                  type="button"
                  onClick={() => {
                    setPage(1)
                    setQuery({ levelId: level.id, state: null, studentId: null })
                  }}
                >
                  <b>
                    Level {level.number}: {level.title}
                  </b>
                  {level.place ? (
                    <small>{level.place}</small>
                  ) : null}
                </button>
              ))
            ) : (
              <p className="school-reports__empty-note">No published levels for this grade.</p>
            )}
          </section>
        </div>
      ) : null}

      {!studentDetail && !levelParam ? (
        <section className="school-reports__card school-reports__recent">
          <div className="school-reports__analytics-heading">
            <div>
              <span className="school-reports__section-kicker">LATEST MILESTONES</span>
              <h2 className="school-reports__panel-title">Recent verified completions</h2>
            </div>
            <label className="school-reports__recent-search">
              <span className="sr-only">Search recent completions</span>
              <input
                type="search"
                value={recentSearch}
                onChange={(event) => setRecentSearch(event.target.value)}
                placeholder="Search students or levels"
              />
            </label>
          </div>
          <p className="school-reports__panel-description">
            Canonical level completions recorded in the selected report scope.
          </p>
          {overview?.recentCompletions.length ? (
            <div className="school-reports__table-scroll">
              <table className="school-reports__table">
                <thead>
                  <tr style={{ textAlign: 'left', color: '#69728a', fontSize: 11 }}>
                    <th style={{ padding: '8px 6px' }}>Student</th>
                    <th style={{ padding: '8px 6px' }}>Level</th>
                    <th style={{ padding: '8px 6px' }}>When</th>
                    <th style={{ padding: '8px 6px' }} />
                  </tr>
                </thead>
                <tbody>
                  {filteredRecentCompletions.map((row) => (
                    <tr key={`${row.studentId}-${row.levelId}-${row.completedAt}`} style={{ borderTop: '1px solid #eef0f4' }}>
                      <td style={{ padding: '10px 6px' }}>
                        <b>{row.fullName}</b>
                        <small style={{ display: 'block', color: '#69728a' }}>
                          Roll {row.rollNumber}
                          {row.grade != null ? ` · ${gradeLabel(row.grade)}` : ''}
                        </small>
                      </td>
                      <td style={{ padding: '10px 6px' }}>
                        {row.levelNumber != null ? `L${row.levelNumber} · ` : ''}
                        {row.levelTitle}
                      </td>
                      <td style={{ padding: '10px 6px' }}>{formatUtcDate(row.completedAt)}</td>
                      <td style={{ padding: '10px 6px' }}>
                        <button
                          className="school-reports__text-button"
                          type="button"
                          onClick={() => setQuery({ studentId: row.studentId })}
                        >
                          History
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredRecentCompletions.length === 0 ? (
                    <tr><td colSpan={4}>No completions match this search.</td></tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="school-reports__empty-note">
              {loading ? 'Loading completions…' : 'No verified level completions in this scope yet.'}
            </p>
          )}
        </section>
      ) : null}
      </div>
      ) : null}

      <section className="school-reports__insights" aria-labelledby="school-reports-insights-title">
        <div className="school-reports__insights-heading">
          <span className="school-reports__insights-icon"><Sparkles size={17} /></span>
          <div>
            <span className="school-reports__section-kicker">DATA-LED OBSERVATIONS</span>
            <h2 id="school-reports-insights-title">Insights</h2>
          </div>
          <p>Rule-based observations from the report data shown here.</p>
        </div>
        {reportInsights.length ? (
          <div className="school-reports__insight-grid">
            {reportInsights.map((insight) => (
              <article className={`school-reports__insight school-reports__insight--${insight.tone}`} key={insight.title}>
                <span className="school-reports__insight-mark"><Sparkles size={14} /></span>
                <div>
                  <h3>{insight.title}</h3>
                  <p>{insight.detail}</p>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="school-reports__empty-note">
            {loading ? 'Checking available report data…' : 'Insights will appear when the available data supports a useful comparison.'}
          </p>
        )}
      </section>

      {reportCategory !== 'progress' ? (
      <section className="school-reports__card school-reports__analytics">
        <button
          className="school-reports__analytics-toggle"
          type="button"
          onClick={() => setShowAttemptAnalytics((value) => !value)}
        >
          <span className="school-reports__analytics-toggle-title">
            <BarChart3 size={16} />
            <span>
              <b>Practice &amp; skill analytics</b>
              <small>Attempt scores and unresolved skills · all time</small>
            </span>
          </span>
          <span>{showAttemptAnalytics ? 'Hide details' : 'View details'}</span>
        </button>
        {showAttemptAnalytics ? (
          <div className="school-reports__analytics-content">
            <p className="school-reports__panel-description">
              These are all-time practice measurements and are not filtered by the selected reporting period.
            </p>
            <div className="school-reports__analytics-metrics">
              <article className="school-reports__analytics-stat">
                <small>Avg attempt score</small>
                <strong>
                  {attemptAnalytics?.totalAttempts ? `${attemptAnalytics.avgAccuracy}%` : '—'}
                </strong>
                <span>Across {attemptAnalytics?.totalAttempts ?? 0} attempts</span>
              </article>
              <article className="school-reports__analytics-stat">
                <small>Total attempts</small>
                <strong>
                  {attemptAnalytics?.totalAttempts ?? '—'}
                </strong>
                <span>All recorded practice activity</span>
              </article>
              <article className="school-reports__analytics-stat">
                <small>Total learning time</small>
                <strong>{formatLearningDuration(attemptAnalytics?.measuredLearningTime?.seconds)}</strong>
                <span>From recorded attempts</span>
              </article>
            </div>
            {attemptAnalytics?.gradeBreakdown.length ? (
              <div className="school-reports__attempt-breakdown">
                <div>
                  <span className="school-reports__section-kicker">ALL-TIME COMPARISON</span>
                  <h3>Attempt accuracy by grade</h3>
                </div>
                <div className="school-reports__grade-chart" role="list" aria-label="All-time attempt accuracy by grade">
                  {attemptAnalytics.gradeBreakdown.map((row, index) => {
                    const accuracy = Math.max(0, Math.min(100, row.avgAccuracy))
                    return (
                      <div
                        key={row.grade}
                        className="school-reports__grade-chart-row school-reports__grade-chart-row--static"
                        role="listitem"
                        style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }}
                      >
                        <span className="school-reports__grade-chart-label">
                          <b>{gradeLabel(row.grade)}</b>
                          <small>{row.attemptedStudentCount} / {row.studentCount} students attempted</small>
                        </span>
                        <span className="school-reports__grade-chart-track school-reports__grade-chart-track--violet">
                          <span style={{ width: `${accuracy}%` }} />
                        </span>
                        <strong>{row.avgAccuracy}%</strong>
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : null}
            <div className="school-reports__skill-list">
              {weakSkills.length ? (
                weakSkills.map((row) => (
                  <div key={row.skill} className="school-reports__skill-row">
                    <b>{row.skill}</b>
                    <small>
                      {row.occurrences} occurrences · {row.studentCount} students
                    </small>
                  </div>
                ))
              ) : (
                <p className="school-reports__empty-note">No unresolved skill gaps recorded.</p>
              )}
            </div>
            {(selectedGrade === undefined || selectedGrade === 1) && <GuidedLearningInsights division={division || undefined} />}
            <KGAlphabetReport />
            <ReportCsvDownload grade={selectedGrade} division={division || undefined} />
          </div>
        ) : null}
      </section>
      ) : null}
      </div>
      </details>
    </SchoolShell>
  )
}
