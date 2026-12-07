import { z } from 'zod'
import { CLASS2_NARRATION_VOICE } from './class2-narration-manifest'

/** Operator-owned authored scripts only; no runtime child messages or generated feedback. */
const manifestSchema = z.object({
  grade: z.number().int().min(0).max(10),
  level: z.number().int().min(1).max(10),
  version: z.string().regex(/^v[1-9]\d{0,3}$/),
  source: z.literal('authored-curriculum'),
  language: z.literal('en-IN'),
  lines: z.array(z.object({
    id: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,79}$/),
    text: z.string().trim().min(1).max(600),
    activityIds: z.array(z.string().regex(/^[a-zA-Z0-9_-]{1,96}$/)).min(1).max(20),
  }).strict()).min(1).max(500),
}).strict().refine(pack => new Set(pack.lines.map(line => line.id)).size === pack.lines.length, 'Duplicate audio ID')

export function buildPriyaCurriculumManifest(raw: unknown) {
  const pack = manifestSchema.parse(raw)
  const grade = String(pack.grade).padStart(2, '0')
  const level = String(pack.level).padStart(2, '0')
  // Separate canonical versioned path. Authoring alone never binds these keys to a lesson.
  const prefix = pack.grade === 0 ? `kg/level-${pack.level}/miss-julie/${pack.version}`
    : `class-${grade}/level-${level}/${pack.version}`
  return { grade: pack.grade, level: pack.level, version: pack.version,
    lessonKey: `g${grade}-l${level}`, lines: pack.lines.map(line => ({
      ...line, kind: 'curriculum_static' as const, scope: 'activity' as const,
      output: line.id + '.mp3', s3Key: prefix + '/' + line.id + '.mp3',
      voicePreset: CLASS2_NARRATION_VOICE.id,
    })) }
}
