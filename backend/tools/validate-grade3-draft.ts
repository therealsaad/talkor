// Offline schema validation. No connection is opened and no document is saved.
import fs from 'node:fs'
import path from 'node:path'
import { Types } from 'mongoose'
import { CurriculumClass } from '../src/models/CurriculumClass'
import { Level } from '../src/models/Level'
import { Lesson } from '../src/models/Lesson'
import { Activity } from '../src/models/Activity'
const draft = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../docs/database-audit/grade3-publication-draft.json'), 'utf8'))
const ids = new Map<string, Types.ObjectId>()
const get = (key: string) => { if (!ids.has(key)) ids.set(key, new Types.ObjectId()); return ids.get(key)! }
const errors: string[] = []
function check(Model: any, data: any) { const e = new Model(data).validateSync(); if (e) errors.push(e.message) }
check(CurriculumClass, { ...draft.class, _id: get('g03') })
for (const l of draft.levels) check(Level, { ...l, _id: get(l.key), classId: get(l.classKey), requiredLevelId: l.requiredLevelKey ? get(l.requiredLevelKey) : undefined })
for (const l of draft.lessons) check(Lesson, { ...l, _id: get(l.key), levelId: get(l.levelKey) })
for (const a of draft.activities) check(Activity, { ...a, lessonId: get(a.lessonKey) })
const report = { mode: 'OFFLINE_ONLY', checked: 1 + draft.levels.length + draft.lessons.length + draft.activities.length, errors, runtimeAndEducatorApproval: 'PENDING', persistentIdsAssigned: false }
fs.writeFileSync(path.resolve(__dirname, '../../docs/database-audit/grade3-schema-validation.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))
process.exitCode = errors.length ? 1 : 0
