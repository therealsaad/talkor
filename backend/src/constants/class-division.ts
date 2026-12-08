export const CLASS_DIVISIONS = ['A', 'B', 'C', 'D'] as const

export type ClassDivision = typeof CLASS_DIVISIONS[number]

export function isClassDivision(value: unknown): value is ClassDivision {
  return typeof value === 'string' && CLASS_DIVISIONS.some((division) => division === value)
}
