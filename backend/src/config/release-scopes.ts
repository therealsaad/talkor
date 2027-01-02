/** One registry for all grade/level addresses. New adapters require code review; KG is excluded. */
export const DELEGATED_SCOPES = {
  'class2-sequence-r1': { grade: 2, levels: [1, 2, 3], mode: 'sequence' },
  'class4-parallel-r1': { grade: 4, levels: [1, 2], mode: 'parallel-legacy-preserving' },
  'class5-shopping-bargaining-r1': { grade: 5, levels: [3], mode: 'specialized-classroom' },
  'class5-health-doctor-r1': { grade: 5, levels: [2], mode: 'specialized-classroom' },
  'class5-describing-people-r1': { grade: 5, levels: [1], mode: 'specialized-classroom' },
  'class6-directions-teaching-only-r1': { grade: 6, levels: [2], mode: 'teaching-only' },
  'class6-teaching-only-r1': { grade: 6, levels: [1], mode: 'teaching-only' },
} as const
export type DelegatedScope = keyof typeof DELEGATED_SCOPES
export function isDelegatedScope(value: string): value is DelegatedScope {
  return Object.prototype.hasOwnProperty.call(DELEGATED_SCOPES, value)
}
export function releaseInventory() {
  return Array.from({ length: 110 }, (_, i) => {
    const grade = Math.floor(i / 10), level = (i % 10) + 1
    const adapter = (Object.keys(DELEGATED_SCOPES) as DelegatedScope[]).find(key => {
      const scope = DELEGATED_SCOPES[key]
      return scope.grade === grade && (scope.levels as readonly number[]).includes(level)
    })
    return { grade, level, id: 'g' + String(grade).padStart(2, '0') + '-l' + String(level).padStart(2, '0'),
      delegatedScope: adapter ?? null, status: grade === 0 ? 'KG_PROTECTED' : adapter ? 'ADAPTER_REGISTERED' : 'ADAPTER_REQUIRED' }
  })
}

