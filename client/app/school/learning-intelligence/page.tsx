'use client'

import { useEffect, useState } from 'react'
import { BrainCircuit, RefreshCw, GraduationCap, Activity, Clock3, Target } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { PageHeader, MetricCard, SectionCard, FilterBar, DataTable, ApplicationState, BarChart, TrendChart } from '@/components/educator-ui'
import { learningIntelligenceService, type LearningOverview, type SkillEvidence, type LearningDifficulty, type AICurriculumReadiness } from '@/services/learning-intelligence-service'
import './learning-intelligence.css'

export default function LearningIntelligencePage() {
  const [aiReadiness, setAiReadiness] = useState<AICurriculumReadiness | null>(null)
  const [aiReadinessLoading, setAiReadinessLoading] = useState(true)
  const [overview, setOverview] = useState<LearningOverview | null>(null)
  const [skills, setSkills] = useState<SkillEvidence[]>([])
  const [difficulties, setDifficulties] = useState<LearningDifficulty[]>([])
  const [trendData, setTrendData] = useState<Array<{ period: string; attempts: number; averageAccuracy: number | null }>>([])
  const [grade, setGrade] = useState('')
  const [className, setClassName] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    const params = { grade: grade ? Number(grade) : undefined, className: className || undefined, from: from || undefined, to: to || undefined }
    Promise.all([
      learningIntelligenceService.overview(params),
      learningIntelligenceService.skills(params),
      learningIntelligenceService.difficulties(params),
      learningIntelligenceService.trends(params),
    ]).then(([summary, skillEvidence, difficultyEvidence, trendEvidence]) => {
      if (!active) return
      setOverview(summary)
      setSkills(skillEvidence.skills)
      setDifficulties(difficultyEvidence)
      setTrendData(trendEvidence.data)
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Learning intelligence could not be loaded.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [grade, className, from, to, reload])

  useEffect(() => {
    let active = true
    setAiReadinessLoading(true)
    setAiReadiness(null)
    learningIntelligenceService.aiCurriculumReadiness().then(result => {
      if (active) setAiReadiness(result)
    }).catch(() => { /* independent of the existing school evidence panels */ })
      .finally(() => { if (active) setAiReadinessLoading(false) })
    return () => { active = false }
  }, [reload])

  const clearFilters = () => { setGrade(''); setClassName(''); setFrom(''); setTo('') }

  return (
    <SchoolShell title="Learning Intelligence" subtitle="Evidence-based school learning patterns and academic support." workspaceClassName="learning-intelligence-workspace">
      <main className="learning-intelligence">
        <PageHeader
          title="School Learning Intelligence"
          description="Aggregated evidence from learning records, with no fabricated mastery claims"
          icon={BrainCircuit}
          actions={<button type="button" className="intelligence-action" onClick={() => setReload((value) => value + 1)}><RefreshCw size={16} /> Refresh</button>}
        />
        {error ? <ApplicationState kind="error" title="Learning evidence could not be loaded" description={error} /> : null}
        <SectionCard title="Evidence filters" description="Student scope applies across school-owned records; date filters apply to dated attempts, mistakes, assignments and assessments.">
          <FilterBar
            grade={grade}
            onGradeChange={setGrade}
            grades={Array.from({ length: 11 }, (_, gradeValue) => ({ value: String(gradeValue), label: gradeValue === 0 ? 'KG' : `Grade ${gradeValue}` }))}
            className={className}
            onClassChange={setClassName}
            dateFrom={from}
            dateTo={to}
            onDateFromChange={setFrom}
            onDateToChange={setTo}
            onClear={clearFilters}
          />
        </SectionCard>

        <section className="intelligence-metrics" aria-label="Learning overview">
          <MetricCard label="Active students" value={overview?.activeLearners ?? null} loading={loading} unavailable={!loading && overview == null} icon={GraduationCap} />
          <MetricCard label="Recorded activities" value={overview?.recordedActivities ?? null} loading={loading} unavailable={!loading && overview == null} icon={Activity} />
          <MetricCard label="Verified completions" value={overview?.verifiedCompletions ?? null} loading={loading} unavailable={!loading && overview == null} icon={Target} variant="success" />
          <MetricCard label="Learning accuracy" value={overview?.averageAccuracy == null ? null : `${overview.averageAccuracy}%`} loading={loading} unavailable={overview != null && overview.averageAccuracy == null} supportingText="Attempt-weighted recorded scores" />
          <MetricCard label="Learning time" value={overview?.learningTimeMinutes == null ? null : `${overview.learningTimeMinutes} min`} loading={loading} unavailable={overview != null && overview.learningTimeMinutes == null} icon={Clock3} />
          <MetricCard label="Additional practice indicated" value={overview?.studentsRequiringPractice ?? null} loading={loading} unavailable={!loading && overview == null} supportingText="At least 2 attempts and mean score below 70" variant="warning" />
          <MetricCard label="Students with sufficient evidence" value={overview ? `${overview.studentsWithEvidence} / ${overview.activeLearners}` : null} loading={loading} unavailable={!loading && overview == null} supportingText="Evidence threshold; not a mastery judgment" />
          <MetricCard label="Assessment participation" value={overview?.assessmentParticipationRate == null ? null : `${overview.assessmentParticipationRate}%`} loading={loading} unavailable={overview != null && overview.assessmentParticipationRate == null} supportingText="Submitted or graded recipients" />
          <MetricCard label="Graded assessment average" value={overview?.gradedAssessmentAverage == null ? null : `${overview.gradedAssessmentAverage}%`} loading={loading} unavailable={overview != null && overview.gradedAssessmentAverage == null} supportingText="Normalized to each assessment maximum" />
          <MetricCard label="Assignment participation" value={overview?.assignmentParticipationRate == null ? null : `${overview.assignmentParticipationRate}%`} loading={loading} unavailable={overview != null && overview.assignmentParticipationRate == null} supportingText="Submitted or reviewed recipients" />
          <MetricCard label="Pending grading" value={overview?.pendingGrading ?? null} loading={loading} unavailable={!loading && overview == null} />
          <MetricCard label="Active interventions / plans" value={overview ? `${overview.activeInterventions} / ${overview.activeLearningPlans}` : null} loading={loading} unavailable={!loading && overview == null} supportingText={`Overdue reviews: ${overview?.overdueInterventionReviews ?? '—'}`} />
        </section>

        {grade !== '0' ? <SectionCard title="AI curriculum coverage" description="Non-KG authored validation scopes; this is code coverage, not measured AI accuracy, school release or a student score.">
          {aiReadiness ? <>
            <p>{aiReadiness.guidedAdapters} guided adapters and {aiReadiness.staffSemanticAdapters} staff-only semantic adapters across {aiReadiness.nonKgAddresses} planned non-KG level addresses.</p>
            <ul>
              {aiReadiness.levels.map(level => <li key={level.address}>{level.title}: {level.modelSupportedSpeakingSteps} of {level.totalSpeakingSteps} speaking tasks have model scopes; {level.localOnlySpeakingSteps} local-only.</li>)}
            </ul>
            <p>Live acceptance and educator release approval are separate requirements.</p>
          </> : <p role="status">{aiReadinessLoading ? 'Checking curriculum coverage…' : 'Curriculum coverage unavailable.'}</p>}
        </SectionCard> : null}

        <section className="intelligence-grid">
          <SectionCard title="English skill evidence" description="Classification depends on existing activity type mappings">
            {skills.length ? <BarChart title="Average accuracy by skill" data={skills.map((skill) => ({ label: skill.skill, value: skill.averageAccuracy ?? 0 }))} summary="Scores are averages of recorded attempts for mapped activity types." /> : <ApplicationState kind="insufficient" title="Skill evidence unavailable" description="No mapped activity attempts exist for the selected evidence scope." />}
          </SectionCard>
          <SectionCard title="Recorded learning trend" description="A trend requires timestamped attempt evidence">
            <TrendChart title="Recorded learning activity trend" data={trendData.map((item) => ({ label: item.period, value: item.attempts }))} summary={trendData.length ? 'Weekly recorded ActivityAttempt counts.' : 'No timestamped attempt evidence exists for the selected filters.'} />
          </SectionCard>
        </section>

        <SectionCard title="Common recorded learning difficulties" description="Recurring unresolved mistake records, not medical or developmental judgments">
          <DataTable
            caption="Unresolved mistake records"
            loading={loading}
            error={error || undefined}
            rows={difficulties}
            getRowId={(row) => `${row.skill}-${row.lastOccurredAt}`}
            emptyMessage="No unresolved mistake records exist for the selected filters."
            columns={[
              { id: 'skill', header: 'Recorded skill', accessor: (row) => row.skill },
              { id: 'occurrences', header: 'Recorded occurrences', accessor: (row) => row.occurrences },
              { id: 'students', header: 'Affected students', accessor: (row) => row.studentCount },
              { id: 'last', header: 'Last occurred', accessor: (row) => new Date(row.lastOccurredAt).toLocaleString() },
            ]}
          />
        </SectionCard>

        <SectionCard title="Evidence-based academic recommendations" description="Deterministic suggestions only">
          {difficulties.length ? (
            <ul className="intelligence-recommendations">
              {difficulties.slice(0, 5).map((item) => (
                <li key={`${item.skill}-${item.lastOccurredAt}`}>
                  Repeat available curriculum practice for <strong>{item.skill}</strong>; it has {item.occurrences} recorded occurrences across {item.studentCount} students.
                </li>
              ))}
            </ul>
          ) : <ApplicationState kind="insufficient" title="No recommendation evidence" description="At least one unresolved mistake or sufficient attempt record is required." />}
        </SectionCard>
      </main>
    </SchoolShell>
  )
}

