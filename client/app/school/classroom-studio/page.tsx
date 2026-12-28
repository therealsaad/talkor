'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, Maximize2, Pause, Play, RotateCcw, ShieldCheck } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { JulieAvatar } from '@/features/curriculum-explorer/JulieAvatar'
import { classroomSelectionKey } from '@/lib/classroom-selection'
import {
  teacherPortalService,
  type TeacherClassroom,
  type TeacherCurriculum,
  type TeacherLessonDetail,
  type TeacherTeachingSession,
} from '@/services/teacher-portal-service'
import styles from '../teacher-portal.module.css'

export default function ClassroomStudioPage() {
  const [classrooms, setClassrooms] = useState<TeacherClassroom[]>([])
  const [selectedClassroomKey, setSelectedClassroomKey] = useState('')
  const [selectedClassId, setSelectedClassId] = useState('')
  const [selectedDivision, setSelectedDivision] = useState<'A' | 'B' | 'C' | 'D' | ''>('')
  const [selectedSectionName, setSelectedSectionName] = useState('')
  const [selectedLessonId, setSelectedLessonId] = useState('')
  const [curriculum, setCurriculum] = useState<TeacherCurriculum | null>(null)
  const [lessonDetail, setLessonDetail] = useState<TeacherLessonDetail | null>(null)
  const [activeSession, setActiveSession] = useState<TeacherTeachingSession | null>(null)
  const [recentSessions, setRecentSessions] = useState<TeacherTeachingSession[]>([])
  const [previewActivityId, setPreviewActivityId] = useState('')
  const [sessionNotes, setSessionNotes] = useState('')
  const [notesSaving, setNotesSaving] = useState(false)
  const [confirmCoverage, setConfirmCoverage] = useState(false)
  const [presenting, setPresenting] = useState(false)
  const studioRef = useRef<HTMLElement>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const requestedClassId = params.get('classId') || ''
    const requestedLessonId = params.get('lessonId') || ''
    const requestedSectionName = params.get('sectionName') || ''
    const divisionParam = params.get('division')
    const requestedDivision = divisionParam === 'A' || divisionParam === 'B' || divisionParam === 'C' || divisionParam === 'D'
      ? divisionParam
      : ''
    let active = true
    setLoading(true)
    void Promise.all([
      teacherPortalService.getClassrooms(),
      teacherPortalService.getSessions(),
    ]).then(([assigned, sessions]) => {
      if (!active) return
      setClassrooms(assigned)
      setRecentSessions(sessions.filter((session) => session.status !== 'active').slice(0, 5))
      const current = sessions.find((session) => session.status === 'active') || null
      setActiveSession(current)
      setSessionNotes(current?.notes || '')
      const classId = current?.classId || requestedClassId || assigned[0]?.classId || ''
      setSelectedClassId(classId)
      const requestedDivisionValue = current?.division || requestedDivision || ''
      const requestedSection = current?.sectionName || requestedSectionName
      const selectedClassroom = assigned.find((classroom) =>
        classroom.classId === classId &&
        (!requestedDivisionValue || !classroom.division || classroom.division === requestedDivisionValue) &&
        classroom.sectionName === (requestedSection || null),
      ) || assigned.find((classroom) =>
        classroom.classId === classId &&
        (!requestedDivisionValue || !classroom.division || classroom.division === requestedDivisionValue),
      )
      const division = requestedDivisionValue || selectedClassroom?.division || ''
      setSelectedClassroomKey(selectedClassroom ? classroomSelectionKey(selectedClassroom) : '')
      setSelectedDivision(division)
      setSelectedSectionName(selectedClassroom?.sectionName || requestedSection)
      setSelectedLessonId(current?.lessonId || requestedLessonId)
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Your assigned classrooms could not be loaded.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!selectedClassId) {
      setCurriculum(null)
      return
    }
    let active = true
    setError('')
    void teacherPortalService.getCurriculum(selectedClassId, selectedDivision || undefined)
      .then((items) => {
        if (!active) return
        const selected = items[0] || null
        setCurriculum(selected)
        const foundRequested = selected?.levels.some((level) =>
          level.lessons.some((lesson) => lesson.id === selectedLessonId),
        )
        setSelectedLessonId((currentLessonId) => foundRequested
          ? currentLessonId
          : selected?.levels.flatMap((level) => level.lessons)[0]?.id || '')
      })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Published curriculum could not be loaded.') })
    return () => { active = false }
  }, [selectedClassId, selectedDivision])

  useEffect(() => {
    if (!selectedClassId || !selectedLessonId) {
      setLessonDetail(null)
      return
    }
    let active = true
    void teacherPortalService.getLesson(selectedClassId, selectedLessonId, selectedDivision || undefined)
      .then((detail) => { if (active) setLessonDetail(detail) })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'The published lesson could not be loaded.') })
    return () => { active = false }
  }, [selectedClassId, selectedDivision, selectedLessonId])

  const activities = lessonDetail?.lesson.activities || []
  const currentActivityId = activeSession?.currentActivityId || previewActivityId
  const currentIndex = activities.findIndex((activity) => activity.id === currentActivityId)
  const visibleIndex = currentIndex >= 0 ? currentIndex : 0
  const currentActivity = activities[visibleIndex]
  const assignedClassroom = classrooms.find((classroom) => classroomSelectionKey(classroom) === selectedClassroomKey)
  const canStart = Boolean(lessonDetail && !activeSession && lessonDetail.lesson.id === selectedLessonId)

  async function beginSession() {
    if (!lessonDetail || saving) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const session = await teacherPortalService.startSession({
        classId: selectedClassId,
        ...(selectedSectionName ? { sectionName: selectedSectionName } : {}),
        ...(selectedDivision ? { division: selectedDivision } : {}),
        lessonId: lessonDetail.lesson.id,
      })
      setSessionNotes(session.notes)
      setActiveSession(session)
      setConfirmCoverage(false)
      const selectedActivity = activities[visibleIndex]
      if (selectedActivity && selectedActivity.id !== session.currentActivityId) {
        setActiveSession(await teacherPortalService.setSessionPosition(session.id, selectedActivity.id))
      }
      setNotice('Classroom session started. This presenter does not record student responses or change learner progress.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The classroom session could not be started.')
    } finally {
      setSaving(false)
    }
  }

  async function saveSessionNotes() {
    if (!activeSession || notesSaving) return
    setNotesSaving(true)
    setError('')
    try {
      const updated = await teacherPortalService.saveSessionNotes(activeSession.id, sessionNotes)
      setActiveSession(updated)
      setSessionNotes(updated.notes)
      setNotice('Teaching notes saved privately to this classroom session.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Teaching notes could not be saved.')
    } finally {
      setNotesSaving(false)
    }
  }

  async function togglePresentation() {
    const stage = studioRef.current
    if (!stage) return
    setError('')
    try {
      if (document.fullscreenElement === stage) await document.exitFullscreen()
      else await stage.requestFullscreen()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Fullscreen presentation is unavailable in this browser.')
    }
  }

  async function changeActivity(index: number) {
    if (saving) return
    const activity = activities[index]
    if (!activity) return
    if (!activeSession) {
      setPreviewActivityId(activity.id)
      return
    }
    setSaving(true)
    setError('')
    try {
      setActiveSession(await teacherPortalService.setSessionPosition(activeSession.id, activity.id))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The current presentation step could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  async function finishSession() {
    if (!activeSession || !confirmCoverage || saving) return
    setSaving(true)
    setError('')
    try {
      await teacherPortalService.completeSession(activeSession.id)
      const sessions = await teacherPortalService.getSessions()
      setRecentSessions(sessions.filter((session) => session.status !== 'active').slice(0, 5))
      setActiveSession(null)
      setSessionNotes('')
      setConfirmCoverage(false)
      setNotice('Delivery was recorded as teacher-reported. Student progress and assessment records were not changed.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The teaching session could not be completed.')
    } finally {
      setSaving(false)
    }
  }

  async function endWithoutReporting() {
    if (!activeSession || saving) return
    if (!window.confirm('End this session without reporting that the lesson was taught?')) return
    setSaving(true)
    setError('')
    try {
      await teacherPortalService.cancelSession(activeSession.id)
      setActiveSession(null)
      setSessionNotes('')
      setConfirmCoverage(false)
      setNotice('Session ended without reporting lesson delivery.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The session could not be ended.')
    } finally {
      setSaving(false)
    }
  }

  const activityPrompt = currentActivity?.teacherPrompt || currentActivity?.instruction || currentActivity?.prompt || ''
  const currentObjectives = lessonDetail?.level.learningObjectives || []

  useEffect(() => {
    const syncFullscreen = () => setPresenting(document.fullscreenElement === studioRef.current)
    document.addEventListener('fullscreenchange', syncFullscreen)
    return () => document.removeEventListener('fullscreenchange', syncFullscreen)
  }, [])

  return (
    <SchoolShell title="Classroom Teaching Studio" subtitle="Present approved, published Talkora lessons to your assigned class. No student answers, microphone input, or progress updates are recorded.">
      <main className={styles.page}>
        {error ? <div className={styles.alert} role="alert">{error}</div> : null}
        {notice ? <div className={styles.info} role="status">{notice}</div> : null}
        {loading ? <div className={styles.empty} role="status">Loading your assigned teaching workspace…</div> : null}

        {activeSession ? <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div><h2>Session in progress</h2><p>{activeSession.grade === 0 ? 'Kindergarten' : `Grade ${activeSession.grade}`} · {activeSession.className}{activeSession.division ? ` · Division ${activeSession.division}` : ''}{activeSession.sectionName ? ` · ${activeSession.sectionName}` : ''} · Started {new Date(activeSession.startedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p></div>
            <div className={styles.actions}>
              <span className={styles.badge}>Resume available</span>
              <button type="button" className={styles.buttonQuiet} onClick={() => void endWithoutReporting()} disabled={saving}>End without report</button>
              <Link className={styles.buttonQuiet} href="/school/teacher-dashboard">Pause &amp; leave</Link>
            </div>
          </div>
          <p className={styles.muted}>Continue the saved classroom presentation or end it without reporting delivery.</p>
        </section> : null}

        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div><h2>Choose an assigned classroom and published lesson</h2><p>Curriculum access is verified on the server against your current teacher assignment.</p></div>
          </div>
          {!classrooms.length && !loading ? <div className={styles.empty}>No active classroom assignment is available. If you teach KG-A, its primary-teacher assignment must be confirmed by your school administrator.</div> : null}
          <div className={styles.filters}>
            <label className={styles.label}>Assigned class
              <select className={styles.select} value={selectedClassroomKey} disabled={Boolean(activeSession) || !classrooms.length} onChange={(event) => {
                const nextClassroom = classrooms.find((classroom) => classroomSelectionKey(classroom) === event.target.value)
                if (!nextClassroom) return
                setSelectedClassroomKey(classroomSelectionKey(nextClassroom))
                setSelectedClassId(nextClassroom.classId)
                setSelectedDivision(nextClassroom.division || '')
                setSelectedSectionName(nextClassroom.sectionName || '')
                setSelectedLessonId('')
              }}>
                {classrooms.map((classroom) => <option key={classroomSelectionKey(classroom)} value={classroomSelectionKey(classroom)}>{classroom.grade === 0 ? 'Kindergarten' : `Grade ${classroom.grade}`} · {classroom.className}{classroom.division ? ` · Division ${classroom.division}` : ''}{classroom.sectionName ? ` · ${classroom.sectionName}` : ''}</option>)}
              </select>
            </label>
            {assignedClassroom?.sectionOptions.length ? <label className={styles.label}>Section
              <select className={styles.select} value={selectedSectionName} disabled={Boolean(activeSession) || Boolean(assignedClassroom.sectionName)} onChange={(event) => setSelectedSectionName(event.target.value)}>
                {!assignedClassroom.sectionName ? <option value="">All assigned sections</option> : null}
                {assignedClassroom.sectionOptions.map((section) => <option key={section} value={section}>{section}</option>)}
              </select>
            </label> : null}
            {assignedClassroom?.sectionOptions.length ? <span className={styles.info}>Assigned section{assignedClassroom.sectionOptions.length === 1 ? '' : 's'}: {assignedClassroom.sectionOptions.join(', ')}</span> : null}
          </div>
          {curriculum?.levels.length ? <div className={styles.cards}>
            {curriculum.levels.map((level) => <article className={styles.card} key={level.id}>
              <h3>Level {level.number} · {level.title}</h3>
              <p className={styles.muted}>Term {level.term} · {level.lessons.length} published lessons</p>
              {level.learningObjectives.length ? <p className={styles.statusText}>{level.learningObjectives.join(' · ')}</p> : null}
              <div style={{ display: 'grid', gap: 7, marginTop: 12 }}>
                {level.lessons.map((lesson) => <button
                  type="button"
                  key={lesson.id}
                  className={styles.buttonSecondary}
                  disabled={Boolean(activeSession)}
                  aria-pressed={selectedLessonId === lesson.id}
                  onClick={() => setSelectedLessonId(lesson.id)}
                  style={{ justifyContent: 'space-between', textAlign: 'left', background: selectedLessonId === lesson.id ? '#e5f4ff' : undefined }}
                >
                  <span>{lesson.order}. {lesson.title}</span><span className={styles.statusText}>{lesson.activityCount} steps</span>
                </button>)}
              </div>
            </article>)}
          </div> : curriculum && !curriculum.levels.length ? <div className={styles.empty}>No active published lessons are available for this assigned classroom.</div> : null}
        </section>

        {lessonDetail ? <section className={`${styles.panel} ${presenting ? styles.studioFullscreen : ''}`} ref={studioRef}>
          <div className={styles.panelHeading}>
            <div><h2>{lessonDetail.lesson.title}</h2><p>{lessonDetail.level.title} · {lessonDetail.lesson.estimatedMinutes} estimated minutes · {activities.length} presentation steps</p></div>
            <div className={styles.actions}>
              {activeSession ? <span className={styles.badge}><ShieldCheck size={12} /> Session active</span> : null}
              <button type="button" className={styles.buttonQuiet} aria-pressed={presenting} onClick={() => void togglePresentation()}><Maximize2 size={14} /> {presenting ? 'Exit presentation mode' : 'Presentation mode'}</button>
              {!activeSession ? <button type="button" className={styles.button} onClick={() => void beginSession()} disabled={!canStart || saving}><Play size={14} /> {saving ? 'Starting…' : 'Start class session'}</button> : null}
            </div>
          </div>
          {activeSession && activeSession.lessonId !== lessonDetail.lesson.id ? <div className={styles.info}>An active session belongs to another lesson. Resume that session or end it before choosing another lesson.</div> : null}
          <div className={`${styles.studioStage} ${presenting ? styles.studioStagePresenting : ''}`} aria-label="Teacher-controlled lesson presentation">
            <JulieAvatar pose="pointing" />
            <div className={styles.studioContent}>
              <span className={styles.badge}>{currentActivity ? `${currentActivity.type.replaceAll('_', ' ')} · Step ${visibleIndex + 1} of ${activities.length}` : 'Lesson introduction'}</span>
              <h2>{currentActivity?.title || lessonDetail.lesson.title}</h2>
              {lessonDetail.lesson.teacherIntroduction ? <p className={styles.muted}>{lessonDetail.lesson.teacherIntroduction}</p> : null}
              {currentActivity ? <p className={styles.studioPrompt}>{activityPrompt}</p> : <p className={styles.studioPrompt}>Use this lesson introduction to guide your class discussion.</p>}
              {currentActivity?.instruction && currentActivity.teacherPrompt && currentActivity.instruction !== currentActivity.teacherPrompt
                ? <p className={styles.muted}>{currentActivity.instruction}</p>
                : null}
              {currentObjectives.length ? <div className={styles.info}><strong>Lesson objectives</strong><ul>{currentObjectives.map((objective) => <li key={objective}>{objective}</li>)}</ul></div> : null}
              <div className={styles.info}>No approved media is mapped to this published lesson yet. <Link href={`/school/resource-library?lessonId=${encodeURIComponent(lessonDetail.lesson.id)}`}>Browse its text resources</Link>.</div>
              <div className={styles.statusText}>Teacher-controlled presentation · no microphone, student answers, or automatic grading</div>
            </div>
          </div>
          <div className={styles.studioActions}>
            <div className={styles.actions}>
              <button type="button" className={styles.buttonSecondary} disabled={visibleIndex <= 0 || saving} onClick={() => void changeActivity(visibleIndex - 1)}><ArrowLeft size={14} /> Previous</button>
              <button type="button" className={styles.buttonSecondary} disabled={visibleIndex >= activities.length - 1 || saving} onClick={() => void changeActivity(visibleIndex + 1)}>Next <ArrowRight size={14} /></button>
            </div>
            {activeSession ? <div className={styles.actions}>
              <button type="button" className={styles.buttonQuiet} onClick={() => void endWithoutReporting()} disabled={saving}><Pause size={14} /> End without report</button>
              <label className={styles.statusText} style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <input type="checkbox" checked={confirmCoverage} onChange={(event) => setConfirmCoverage(event.target.checked)} />
                I taught this lesson to this class
              </label>
              <button type="button" className={styles.button} disabled={!confirmCoverage || saving} onClick={() => void finishSession()}><ShieldCheck size={14} /> Mark taught</button>
            </div> : null}
          </div>
          {activeSession ? <div className={styles.formGrid} style={{ marginTop: 16 }}>
            <label className={`${styles.label} ${styles.fullWidth}`}>Private teaching notes
              <textarea className={styles.textarea} maxLength={4000} value={sessionNotes} onChange={(event) => setSessionNotes(event.target.value)} />
            </label>
            <div className={styles.actions}>
              <button type="button" className={styles.buttonSecondary} disabled={notesSaving || sessionNotes === activeSession.notes} onClick={() => void saveSessionNotes()}>{notesSaving ? 'Saving notes…' : 'Save notes'}</button>
            </div>
          </div> : null}
          {activeSession ? <p className={styles.info} style={{ marginTop: 14 }}>Only the teacher's explicit “Mark taught” confirmation is reported to Curriculum Monitoring. This is not a student mastery or completion record.</p> : null}
        </section> : null}

        {recentSessions.length ? <section className={styles.panel}>
          <div className={styles.panelHeading}><div><h2><RotateCcw size={17} /> Recent teacher sessions</h2><p>Teacher-reported sessions are separate from student learning progress.</p></div></div>
          <div className={styles.cards}>{recentSessions.map((session) => <article className={styles.card} key={session.id}>
            <h3>{session.grade === 0 ? 'Kindergarten' : `Grade ${session.grade}`} · {session.className}</h3>
            <p className={styles.muted}>{new Date(session.completedAt || session.startedAt).toLocaleString()} · {session.reportedCoverage ? 'Teacher-reported taught' : 'Ended without report'}</p>
            <Link href={`/school/classroom-studio?classId=${encodeURIComponent(session.classId)}&lessonId=${encodeURIComponent(session.lessonId)}`}>Review published lesson</Link>
          </article>)}</div>
        </section> : null}
      </main>
    </SchoolShell>
  )
}
