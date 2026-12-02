'use client'

import styles from './educator-ui.module.css'
import type { EducatorStatus } from './types'

export interface StatusIndicatorProps {
  status: EducatorStatus | string
  label?: string
}

export function StatusIndicator({ status, label }: StatusIndicatorProps) {
  const normalized = status.toLowerCase().replace(/[_\s-]+/g, '')
  let className = styles.statusInactive
  if (normalized === 'active' || normalized === 'completed') className = styles.statusActive
  else if (normalized === 'pending' || normalized === 'scheduled') className = styles.statusPending
  else if (normalized === 'overdue') className = styles.statusOverdue
  else if (normalized === 'draft') className = styles.statusDraft
  else if (normalized === 'unavailable') className = styles.statusUnavailable
  const readable = label || status.replace(/[_-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
  return (
    <span className={`${styles.root} ${styles.status} ${className}`}>
      <span className={styles.statusDot} aria-hidden="true" />
      {readable}
    </span>
  )
}
