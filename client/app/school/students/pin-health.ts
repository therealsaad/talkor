import type { StudentPinHealth } from '@/services/school-service'

type Health = StudentPinHealth | 'unavailable' | null
export function pinHealthLabel(status: Health): string {
  switch (status) {
    case 'current_lookup': return 'PIN lookup current'
    case 'legacy_unverified': return 'Legacy PIN lookup'
    case 'missing_lookup': return 'PIN recovery needed'
    case 'invalid_lookup': return 'PIN recovery needed'
    case 'inactive': return 'Account inactive'
    case 'unavailable': return 'PIN status unavailable'
    default: return 'Checking PIN status…'
  }
}
export function pinHealthColor(status: Health): string {
  if (status === 'current_lookup') return '#166534'
  if (status === 'missing_lookup' || status === 'invalid_lookup' || status === 'legacy_unverified') return '#9a3412'
  return '#475569'
}
