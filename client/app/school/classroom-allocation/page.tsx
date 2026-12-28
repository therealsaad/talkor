'use client'

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { AlertTriangle, ArrowRight, ArrowRightLeft, Download, History, School, UserRoundCog, Users, X } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { schoolService, type ClassroomAllocationView } from '@/services/school-service'
import styles from '../school-admin-modules.module.css'

function assignmentKey(classId: string, sectionName?: string | null, division?: string | null) {
  return `${classId}::${sectionName || ''}::${division || ''}`
}

export default function ClassroomAllocationPage() {
  const [data, setData] = useState<ClassroomAllocationView | null>(null)
  const [teacherId, setTeacherId] = useState('')
  const [classId, setClassId] = useState('')
  const [sectionName, setSectionName] = useState('')
  const [division, setDivision] = useState('')
  const [confirmReassignment, setConfirmReassignment] = useState(false)
  const [teacherFilter, setTeacherFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const load = useCallback(async () => {
    setError('')
    try {
      const current = await schoolService.getClassroomAllocation()
      setData(current)
      setClassId((value) => value || current.classes[0]?.id || '')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Teacher and classroom allocations could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const selectedClass = data?.classes.find((klass) => klass.id === classId)
  const availableSections = useMemo(
    () => selectedClass?.sections.filter((section) =>
      section.className && (!division || section.division === division),
    ) || [],
    [division, selectedClass],
  )
  const targetKey = assignmentKey(classId, sectionName, division)
  const conflicts = useMemo(() => {
    if (!data || !classId) return []
    return data.teachers.flatMap((teacher) => {
      if (teacher.id === teacherId) return []
      return teacher.assignedClasses
        .filter((assignment) => assignment.grade > 0 &&
          assignment.classId === classId &&
          (!sectionName || !assignment.sectionName || assignment.sectionName === sectionName) &&
          (!division || !assignment.division || assignment.division === division))
        .map((assignment) => ({ teacher, assignment }))
    })
  }, [classId, data, division, sectionName, teacherId])
  const selectedTeacherExisting = data?.teachers.find((teacher) => teacher.id === teacherId)
    ?.assignedClasses.some((assignment) =>     assignmentKey(assignment.classId, assignment.sectionName, assignment.division) === targetKey) || false
  const ownOverlap = data?.teachers.find((teacher) => teacher.id === teacherId)?.assignedClasses
    .some((assignment) => assignment.classId === classId &&
      (!sectionName || !assignment.sectionName || assignment.sectionName === sectionName) &&
      (!division || !assignment.division || assignment.division === division) &&
      assignmentKey(assignment.classId, assignment.sectionName, assignment.division) !== targetKey) || false
  const filteredTeachers = (data?.teachers || []).filter((teacher) =>
    `${teacher.name} ${teacher.email}`.toLowerCase().includes(teacherFilter.trim().toLowerCase()))
  const totalActiveLearners = (data?.sections || []).reduce((sum, section) => sum + section.activeStudentCount, 0)
  const allocatedCount = (data?.teachers || []).reduce((sum, teacher) => sum + teacher.assignedClasses.length, 0)
  const activeTeacherCount = (data?.teachers || []).filter((teacher) => teacher.status === 'active').length
  const unallocatedTeacherCount = (data?.teachers || []).filter((teacher) => teacher.status === 'active' && teacher.assignedClasses.length === 0).length

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!teacherId || !classId || saving) return
    if (conflicts.length && !confirmReassignment) {
      setError('Review the conflicting teacher assignments and confirm reassignment before continuing.')
      return
    }
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const updated = await schoolService.assignClassroom({
        teacherId,
        classId,
        ...(sectionName ? { sectionName } : {}),
        ...(division ? { division: division as 'A' | 'B' | 'C' | 'D' } : {}),
        replaceConflicts: conflicts.length > 0 && confirmReassignment,
      })
      setData(updated)
      setConfirmReassignment(false)
      setMessage(conflicts.length ? 'Classroom reassigned and audit history recorded.' : 'Classroom assignment saved.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The teacher assignment could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  async function unassign(input: { teacherId: string; classId: string; sectionName?: string | null; division?: 'A' | 'B' | 'C' | 'D' | null }, name: string) {
    const grade = data?.classes.find((item) => item.id === input.classId)?.grade
    const target = `Grade ${grade}${input.division ? ` · Division ${input.division}` : ''}${input.sectionName ? ` · ${input.sectionName}` : ' · all sections'}`
    if (!window.confirm(`Remove ${name} from ${target}? This updates the teacher's assignment only; it does not change student records.`)) return
    setSaving(true)
    setError('')
    setMessage('')
    try {
      setData(await schoolService.unassignClassroom({
        teacherId: input.teacherId,
        classId: input.classId,
        ...(input.sectionName ? { sectionName: input.sectionName } : {}),
        ...(input.division ? { division: input.division } : {}),
      }))
      setMessage('Classroom assignment removed and audit history recorded.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The classroom assignment could not be removed.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <SchoolShell title="Teacher & Classroom Allocation" subtitle="Assign active school teachers to supported grades or existing student sections without changing student records.">
      <main className={styles.page}>
        {error ? <div className={styles.alert} role="alert"><AlertTriangle size={16} /> {error}</div> : null}
        {message ? <div className={styles.success} role="status">{message}</div> : null}
        <section className={styles.dataGrid} aria-label="Allocation summary">
          <div className={styles.metric}><span className={styles.metricLabel}>Active roster learners</span><strong className={styles.metricValue}>{loading ? '…' : totalActiveLearners}</strong></div>
          <div className={styles.metric}><span className={styles.metricLabel}>Active teachers</span><strong className={styles.metricValue}>{loading ? '…' : activeTeacherCount}</strong></div>
          <div className={styles.metric}><span className={styles.metricLabel}>Unallocated active teachers</span><strong className={styles.metricValue}>{loading ? '…' : unallocatedTeacherCount}</strong></div>
          <div className={styles.metric}><span className={styles.metricLabel}>Class / division assignments</span><strong className={styles.metricValue}>{loading ? '…' : allocatedCount}</strong></div>
          <div className={styles.metric}><span className={styles.metricLabel}>Supported grade groups</span><strong className={styles.metricValue}>{loading ? '…' : data?.classes.length ?? 0}</strong></div>
          <button
            type="button"
            className={styles.buttonSecondary}
            onClick={() => {
              setError('')
              void schoolService.downloadClassroomAllocationCsv().catch((reason: unknown) => {
                setError(reason instanceof Error ? reason.message : 'Classroom allocation could not be exported.')
              })
            }}
          ><Download size={15} /> Export allocation CSV</button>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div>
              <h2><UserRoundCog size={19} /> Assign a teacher</h2>
              <p>Division assignments are separate from legacy section labels. A section must already appear in the selected division's school roster; leaving both filters blank assigns the full grade.</p>
            </div>
          </div>
          <form onSubmit={(event) => void assign(event)} className={styles.page}>
            <div className={styles.formGrid}>
              <label className={styles.label}>Active school teacher
                <select className={styles.select} required value={teacherId} onChange={(event) => { setTeacherId(event.target.value); setConfirmReassignment(false) }}>
                  <option value="">Select a teacher</option>
                  {(data?.teachers || []).filter((teacher) => teacher.status === 'active').map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.name} · {teacher.email}</option>)}
                </select>
              </label>
              <label className={styles.label}>Grade
                <select className={styles.select} required value={classId} onChange={(event) => { setClassId(event.target.value); setSectionName(''); setConfirmReassignment(false) }}>
                  <option value="">Select a grade</option>
                  {(data?.classes || []).map((klass) => <option key={klass.id} value={klass.id}>Grade {klass.grade} · {klass.name}</option>)}
                </select>
              </label>
              <label className={styles.label}>Division
                <select className={styles.select} value={division} onChange={(event) => { setDivision(event.target.value); setSectionName(''); setConfirmReassignment(false) }}>
                  <option value="">All divisions</option>
                  {['A', 'B', 'C', 'D'].map((value) => <option key={value} value={value}>Division {value}</option>)}
                </select>
              </label>
              <label className={styles.label}>Legacy section label
                <select className={styles.select} value={sectionName} onChange={(event) => { setSectionName(event.target.value); setConfirmReassignment(false) }}>
                  <option value="">Grade-wide · all sections</option>
                  {availableSections.map((section) => <option key={section.className || ''} value={section.className || ''}>{section.className} · {section.activeStudentCount} active students</option>)}
                </select>
              </label>
              <div className={styles.label}>
                <span>Current selection</span>
                <div className={styles.info}>{selectedClass ? `Grade ${selectedClass.grade} · ${division ? `Division ${division}` : 'all divisions'} · ${sectionName || 'all legacy sections'}` : 'Choose a grade to continue.'}</div>
              </div>
            </div>

            {selectedTeacherExisting ? <div className={styles.info}>This teacher already has this exact allocation. No changes will be made.</div> : null}
            {ownOverlap ? <div className={styles.alert}>This teacher already has an overlapping grade-wide or section allocation. Remove that assignment first to avoid duplicate coverage.</div> : null}
            {conflicts.length ? (
              <div className={styles.alert}>
                <strong>Potentially overlapping assignments</strong>
                <ul style={{ margin: '7px 0 0', paddingLeft: 20 }}>
                  {conflicts.map(({ teacher, assignment }) => <li key={`${teacher.id}-${assignmentKey(assignment.classId, assignment.sectionName)}`}>{teacher.name} currently covers {assignment.sectionName ? `section ${assignment.sectionName}` : 'the full grade'}.</li>)}
                </ul>
                <label className={styles.checkItem} style={{ marginTop: 10, color: '#8a2437' }}>
                  <input type="checkbox" checked={confirmReassignment} onChange={(event) => setConfirmReassignment(event.target.checked)} />
                  I confirm this reassignment. Existing overlapping assignments will be removed atomically and logged.
                </label>
              </div>
            ) : null}
            <div className={styles.actions}>
              <button type="submit" className={styles.button} disabled={saving || !teacherId || !classId || selectedTeacherExisting || ownOverlap || (conflicts.length > 0 && !confirmReassignment)}>
                <ArrowRightLeft size={15} /> {saving ? 'Saving…' : conflicts.length ? 'Confirm reassignment' : 'Save allocation'}
              </button>
            </div>
          </form>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div><h2><Users size={19} /> Current allocations</h2><p>KG-A is intentionally excluded from regular grade allocation and remains managed through the dedicated KG-A teacher workflow.</p></div>
            <Link href="/school/kg-management" className={styles.buttonSecondary}>KG-A management <ArrowRight size={14} /></Link>
          </div>
          <div className={styles.filters}>
            <label className={styles.label} style={{ minWidth: 250 }}>Filter teachers<input className={styles.field} value={teacherFilter} onChange={(event) => setTeacherFilter(event.target.value)} placeholder="Name or email" /></label>
          </div>
          {loading ? <div className={styles.empty} role="status">Loading teacher assignments…</div> : null}
          <div className={styles.cards}>
            {filteredTeachers.map((teacher) => (
              <article className={styles.card} key={teacher.id}>
                <div className={styles.panelHeading} style={{ marginBottom: 10 }}>
                  <div><h3>{teacher.name}</h3><p>{teacher.email}{teacher.contactNumber ? ` · ${teacher.contactNumber}` : ''}</p></div>
                  <span className={`${styles.badge} ${teacher.status !== 'active' ? styles.badgeMuted : ''}`}>{teacher.status}</span>
                </div>
                {teacher.assignedClasses.length ? (
                  <div style={{ display: 'grid', gap: 8 }}>
                    {teacher.assignedClasses.map((assignment) => (
                          <div key={assignmentKey(assignment.classId, assignment.sectionName, assignment.division)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: 10, background: '#f6faff', borderRadius: 10 }}>
                            <span className={styles.muted}><strong>Grade {assignment.grade} · {assignment.className}</strong>{assignment.division ? ` · Division ${assignment.division}` : ' · All divisions'}{assignment.sectionName ? ` · Section ${assignment.sectionName}` : ''}</span>
                            <button type="button" className={styles.buttonDanger} disabled={saving} aria-label={`Remove ${teacher.name} from Grade ${assignment.grade}${assignment.division ? ` Division ${assignment.division}` : ''}`} onClick={() => void unassign({ teacherId: teacher.id, classId: assignment.classId, sectionName: assignment.sectionName, division: assignment.division }, teacher.name)}><X size={14} /> Remove</button>
                      </div>
                    ))}
                  </div>
                ) : <div className={styles.empty}>No grade or section allocation.</div>}
              </article>
            ))}
          </div>
          {!loading && filteredTeachers.length === 0 ? <div className={styles.empty}>No teachers match this filter.</div> : null}
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeading}><div><h2><School size={19} /> Actual school roster groups</h2><p>These groups are derived from real student records, not from invented classroom entities. Counts distinguish all records from active learners.</p></div></div>
          {data?.sections.length ? (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th>Grade</th><th>Section / division</th><th>Roster records</th><th>Active learners</th></tr></thead>
                <tbody>{data.sections.map((section) => (
                  <tr key={`${section.grade}-${section.className || 'unsectioned'}-${section.division || 'unassigned'}`}>
                    <td>Grade {section.grade}</td>
                    <td>{section.className || 'Unsectioned'}{section.division ? ` · Division ${section.division}` : ''}</td>
                    <td>{section.studentCount}</td>
                    <td>{section.activeStudentCount}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <div className={styles.empty}>No non-KG student roster groups exist yet.</div>}
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeading}><div><h2><History size={19} /> Assignment history</h2><p>Recent transactional assignment changes recorded by this school.</p></div></div>
          {data?.history.length ? (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th>When</th><th>Change</th><th>Teacher</th><th>Previous teacher</th><th>Grade / section</th></tr></thead>
                <tbody>{data.history.map((item) => <tr key={item.id}>
                  <td>{new Date(item.createdAt).toLocaleString()}</td>
                  <td><span className={styles.badge}>{item.operation}</span></td>
                  <td>{item.teacherName || 'Teacher record unavailable'}</td>
                  <td>{item.previousTeacherName || '—'}</td>
                  <td>{item.grade === null ? '—' : `Grade ${item.grade}`} {item.division ? `· Division ${item.division}` : ''} {item.sectionName ? `· ${item.sectionName}` : item.grade !== null ? '· all sections' : ''}</td>
                </tr>)}</tbody>
              </table>
            </div>
          ) : <div className={styles.empty}>No assignment history has been recorded yet.</div>}
        </section>
      </main>
    </SchoolShell>
  )
}
