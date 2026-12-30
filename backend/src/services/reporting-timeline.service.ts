import type { PipelineStage, Types } from 'mongoose'
import { ActivityAttempt } from '../models/ActivityAttempt'
import { KGAlphabetAttempt } from '../models/KGAlphabetAttempt'
import { KGLevel2Attempt } from '../models/KGLevel2Attempt'
import { KGContinuationAttempt } from '../models/KGContinuationAttempt'
import { LearningEvent } from '../models/LearningEvent'
import { LearningTimeDay } from '../models/LearningTimeDay'
import { VoiceSession } from '../models/VoiceSession'
import { Progress } from '../models/Progress'
import { LEARNING_SLOT_MS } from './learning-time-receipt'

const zone = 'Asia/Kolkata'
const day = (date: string | Record<string, unknown>) => ({ $dateToString: { format: '%Y-%m-%d', date, timezone: zone } })
type Daily = { _id: string; students: Types.ObjectId[]; count: number; scored?: number; correct?: number; seconds?: number }
type Scope = { _id: Types.ObjectId; grade: number; division?: string | null }
const dailyPipeline = (match: Record<string, unknown>, kg = false): PipelineStage[] => [
  { $match: match },
  { $group: { _id: day('$createdAt'), students: { $addToSet: '$studentId' }, count: { $sum: 1 },
    scored: { $sum: kg ? { $cond: [{ $in: ['$outcome', ['correct', 'incorrect']] }, 1, 0] } : 1 },
    correct: { $sum: { $cond: [kg ? { $eq: ['$outcome', 'correct'] } : { $eq: ['$correct', true] }, 1, 0] } } } },
]
/** All reads use the authorized roster supplied by evidenceReport. No transcript, raw answer,
 * guided consent record, login duration or inferred historic lesson time is returned. */
export async function reportingTimeline(schoolId: Types.ObjectId, roster: Scope[], from: Date, to: Date) {
  const ids = roster.map(s => s._id)
  const standard = roster.filter(s => s.grade !== 0).map(s => s._id)
  const kg = roster.filter(s => s.grade === 0).map(s => s._id)
  const dates = { $gte: from, $lte: to }
  const kgMatch = { schoolId, studentId: { $in: kg }, createdAt: dates }
  const voiceMatch = { studentId: { $in: standard }, startedAt: dates }
  const dayStart = new Date(from); dayStart.setUTCHours(0, 0, 0, 0)
  const [attempts, kg1, kg2, kgLater, events, voices, slots, progress] = await Promise.all([
    ActivityAttempt.aggregate<Daily>(dailyPipeline({ studentId: { $in: standard }, createdAt: dates })).allowDiskUse(true),
    KGAlphabetAttempt.aggregate<Daily>(dailyPipeline({ ...kgMatch, replay: { $ne: true } }, true)),
    KGLevel2Attempt.aggregate<Daily>(dailyPipeline(kgMatch, true)),
    KGContinuationAttempt.aggregate<Daily>(dailyPipeline(kgMatch, true)),
    LearningEvent.aggregate<Daily & { acknowledgements: number }>([
      { $match: { studentId: { $in: standard }, createdAt: dates, type: { $in: ['lesson_started', 'activity_started', 'activity_completed', 'answer_submitted', 'lesson_completed', 'level_completed', 'voice_session_started', 'voice_session_completed', 'speaking_attempt', 'pronunciation_attempt', 'spoken_step_acknowledged'] } } },
      { $group: { _id: day('$createdAt'), students: { $addToSet: '$studentId' }, count: { $sum: 1 }, acknowledgements: { $sum: { $cond: [{ $eq: ['$type', 'spoken_step_acknowledged'] }, 1, 0] } } } },
    ]).allowDiskUse(true),
    VoiceSession.aggregate<Daily>([
      { $match: voiceMatch },
      // Only completed sessions with a valid server start/end interval contribute.
      { $project: { studentId: 1, startedAt: 1, seconds: { $cond: [
        { $and: [{ $eq: ['$status', 'completed'] }, { $eq: [{ $type: '$endedAt' }, 'date'] }, { $gt: ['$endedAt', '$startedAt'] }, { $lte: ['$endedAt', to] }] },
        { $divide: [{ $subtract: ['$endedAt', '$startedAt'] }, 1000] }, 0,
      ] } } },
      { $group: { _id: day('$startedAt'), students: { $addToSet: '$studentId' }, count: { $sum: 1 }, seconds: { $sum: '$seconds' } } },
    ]).allowDiskUse(true),
    LearningTimeDay.aggregate<Daily>([
      { $match: { schoolId, studentId: { $in: ids }, day: { $gte: dayStart, $lte: to } } },
      { $project: { studentId: 1, slots: { $filter: { input: { $ifNull: ['$slots', []] }, as: 'slot', cond: { $and: [{ $gte: ['$$slot', from.getTime()] }, { $lte: ['$$slot', to.getTime() - LEARNING_SLOT_MS] }] } } } } },
      { $unwind: '$slots' },
      { $group: { _id: day({ $toDate: '$slots' }), students: { $addToSet: '$studentId' }, count: { $sum: 1 }, seconds: { $sum: LEARNING_SLOT_MS / 1000 } } },
    ]).allowDiskUse(true),
    Progress.aggregate<{ _id: Types.ObjectId; inProgress: number; completed: number; lastActivity: Date | null }>([
      { $match: { studentId: { $in: standard } } },
      { $unwind: { path: '$levels', preserveNullAndEmptyArrays: true } },
      { $group: { _id: { student: '$studentId', level: '$levels.levelId' }, completed: { $max: { $cond: [{ $eq: ['$levels.status', 'completed'] }, 1, 0] } }, inProgress: { $max: { $cond: [{ $eq: ['$levels.status', 'in-progress'] }, 1, 0] } }, lastActivity: { $max: '$lastActivityAt' } } },
      { $group: { _id: '$_id.student', completed: { $sum: '$completed' }, inProgress: { $sum: { $cond: [{ $eq: ['$completed', 1] }, 0, '$inProgress'] } }, lastActivity: { $max: '$lastActivity' } } },
    ]).allowDiskUse(true),
  ])
  const rows = new Map<string, { date: string; attempts: number; scored: number; correct: number; classroomEvents: number; speakingSteps: number; voiceSessions: number; voiceSeconds: number; lessonSeconds: number; students: Set<string> }>()
  const rowFor = (key: string) => {
    if (!rows.has(key)) rows.set(key, { date: key, attempts: 0, scored: 0, correct: 0, classroomEvents: 0, speakingSteps: 0, voiceSessions: 0, voiceSeconds: 0, lessonSeconds: 0, students: new Set() })
    return rows.get(key)!
  }
  const activeIds = new Set<string>()
  function merge(row: Daily) {
    const target = rowFor(row._id)
    for (const id of row.students) { target.students.add(String(id)); activeIds.add(String(id)) }
    return target
  }
  for (const row of [...attempts, ...kg1, ...kg2, ...kgLater]) {
    const target = merge(row); target.attempts += row.count; target.scored += row.scored ?? 0; target.correct += row.correct ?? 0
  }
  for (const row of events) { const target = merge(row); target.classroomEvents += row.count; target.speakingSteps += row.acknowledgements }
  for (const row of voices) { const target = merge(row); target.voiceSessions += row.count; target.voiceSeconds += row.seconds ?? 0 }
  for (const row of slots) { const target = merge(row); target.lessonSeconds += row.seconds ?? 0 }
  const offset = 330 * 60_000
  for (let stamp = from.getTime(); stamp <= to.getTime(); stamp += 86_400_000) rowFor(new Date(stamp + offset).toISOString().slice(0, 10))
  const trend = [...rows.values()].sort((a,b) => a.date.localeCompare(b.date)).map(({ students, ...row }) => ({ ...row, activeLearners: students.size, voiceSeconds: Math.round(row.voiceSeconds) }))
  const saved = new Map(progress.map(p => [String(p._id), p]))
  const cohorts = new Map<string, { grade: number; division: string | null; enrolled: number; active: number; completed: number; inProgress: number }>()
  for (const student of roster) {
    const division = student.division || null
    const key = student.grade + ':' + (division || '')
    const cohort = cohorts.get(key) ?? { grade: student.grade, division, enrolled: 0, active: 0, completed: 0, inProgress: 0 }
    cohort.enrolled++; if (activeIds.has(String(student._id))) cohort.active++
    const record = saved.get(String(student._id))
    cohort.completed += record?.completed ?? 0; cohort.inProgress += record?.inProgress ?? 0
    cohorts.set(key, cohort)
  }
  return { trend, activeIds, cohorts: [...cohorts.values()].sort((a,b) => a.grade-b.grade || (a.division || '').localeCompare(b.division || '')),
    cumulative: { completed: progress.reduce((n,r) => n+r.completed,0), inProgress: progress.reduce((n,r) => n+r.inProgress,0), lastActivity: progress.reduce<string | null>((last,r) => r.lastActivity && (!last || r.lastActivity.toISOString() > last) ? r.lastActivity.toISOString() : last,null) } }
}
