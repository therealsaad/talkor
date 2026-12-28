import { describe, expect, it, jest } from '@jest/globals'
import { runIndexMigrations, type StudentIndexCollection } from '../../src/scripts/ensure-indexes'

type MockIndex = { name?: string; unique?: boolean; key?: Record<string, number> }

function createCollection(
  name: string,
  events: string[],
  indexSnapshots: MockIndex[][],
  aggregateResults: Array<Array<{ count: number }>>,
) {
  let indexRead = 0
  let aggregateRead = 0
  const pipelines: unknown[][] = []
  const collection = {
    aggregate: (pipeline: unknown[]) => {
      events.push(`${name}.aggregate`)
      pipelines.push(pipeline)
      const results = aggregateResults[aggregateRead++] ?? []
      return { toArray: async () => results }
    },
    createIndex: jest.fn(async (_keys: unknown, options: { name: string }) => {
      events.push(`${name}.createIndex:${options.name}`)
      return options.name
    }),
    indexes: jest.fn(async () => {
      events.push(`${name}.indexes`)
      return indexSnapshots[indexRead++] ?? []
    }),
    dropIndex: jest.fn(async (indexName: string) => {
      events.push(`${name}.dropIndex:${indexName}`)
    }),
  }
  return {
    collection: collection as unknown as StudentIndexCollection,
    collectionMock: collection,
    pipelines,
  }
}

type GroupStage = {
  $group: {
    _id: Record<string, { $ifNull: [string, null] }>
  }
}

function groupKeyFor(groupKey: GroupStage['$group']['_id'], student: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(groupKey).map(([field, expression]) => {
    const ifNull = expression.$ifNull
    const value = student[ifNull[0].slice(1)]
    return [field, value === null || value === undefined ? ifNull[1] : value]
  }))
}

describe('division-aware Student index preflight', () => {
  it('preflights before any index modification and stops all migrations on Student duplicates', async () => {
    const events: string[] = []
    const activities = createCollection('activity', events, [[
      { name: 'lessonId_1_order_1', unique: false },
    ]], [[]])
    const students = createCollection('student', events, [[
      { name: 'student_roll_per_class_unique_v2', unique: true },
    ]], [[{ count: 2 }]])

    await expect(runIndexMigrations(activities.collection, students.collection, async () => {
      events.push('models.createIndexes')
    }))
      .rejects.toThrow(/Resolve the duplicate key groups/)

    expect(events).toEqual(['student.aggregate'])
    expect(activities.collectionMock.createIndex).not.toHaveBeenCalled()
    expect(activities.collectionMock.dropIndex).not.toHaveBeenCalled()
    expect(students.collectionMock.createIndex).not.toHaveBeenCalled()
    expect(students.collectionMock.dropIndex).not.toHaveBeenCalled()
  })

  it('treats missing and null divisions as equal but keeps distinct non-null divisions separate', async () => {
    const events: string[] = []
    const activities = createCollection('activity', events, [[]], [])
    const students = createCollection('student', events, [[], []], [[]])

    await runIndexMigrations(activities.collection, students.collection, async () => {})

    const groupKey = (students.pipelines[0][0] as GroupStage).$group._id
    expect(groupKey).toEqual({
      schoolId: { $ifNull: ['$schoolId', null] },
      grade: { $ifNull: ['$grade', null] },
      division: { $ifNull: ['$division', null] },
      className: { $ifNull: ['$className', null] },
      rollNumber: { $ifNull: ['$rollNumber', null] },
    })

    const base = { schoolId: 'school', grade: 1, className: '1A', rollNumber: '1' }
    expect(groupKeyFor(groupKey, base)).toEqual(groupKeyFor(groupKey, { ...base, division: null }))
    expect(groupKeyFor(groupKey, { ...base, division: 'A' }))
      .not.toEqual(groupKeyFor(groupKey, { ...base, division: 'B' }))
  })

  it('preserves the clean Activity and v2-to-v3 Student migration sequence', async () => {
    const events: string[] = []
    const activities = createCollection('activity', events, [[
      { name: 'lessonId_1_order_1', unique: false },
    ]], [[]])
    const students = createCollection('student', events, [
      [{ name: 'student_roll_per_class_unique_v2', unique: true }],
      [],
    ], [[]])

    await runIndexMigrations(activities.collection, students.collection, async () => {
      events.push('models.createIndexes')
    })

    const groupKey = (students.pipelines[0][0] as GroupStage).$group._id
    expect(groupKey.division).toEqual({ $ifNull: ['$division', null] })
    expect(events).toEqual([
      'student.aggregate',
      'activity.indexes',
      'activity.aggregate',
      'activity.dropIndex:lessonId_1_order_1',
      'student.createIndex:student_roll_per_division_unique_v3',
      'student.indexes',
      'student.dropIndex:student_roll_per_class_unique_v2',
      'student.indexes',
      'models.createIndexes',
    ])
    expect(students.collectionMock.createIndex).toHaveBeenCalledWith(
      { schoolId: 1, grade: 1, division: 1, className: 1, rollNumber: 1 },
      { unique: true, name: 'student_roll_per_division_unique_v3' },
    )
  })
})
