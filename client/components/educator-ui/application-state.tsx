'use client'

import type { LucideIcon } from 'lucide-react'
import { AlertCircle, Database, FolderSearch } from 'lucide-react'
import type { ReactNode } from 'react'
import styles from './educator-ui.module.css'

export function LoadingSkeleton({ count = 3, className = '' }: { count?: number; className?: string }) {
  return (
    <div className={`${styles.root} ${className}`} aria-label="Loading" aria-busy="true" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
      {Array.from({ length: count }, (_, index) => <div className={`${styles.skeleton} ${styles.skeletonMetric}`} key={index} />)}
    </div>
  )
}

export interface ApplicationStateProps {
  kind: 'empty' | 'error' | 'insufficient'
  title: string
  description?: string
  action?: ReactNode
  icon?: LucideIcon
}

export function ApplicationState({ kind, title, description, action, icon }: ApplicationStateProps) {
  const Icon = icon || (kind === 'error' ? AlertCircle : kind === 'insufficient' ? Database : FolderSearch)
  return (
    <div className={`${styles.root} ${styles.state}`} role={kind === 'error' ? 'alert' : 'status'}>
      <span className={styles.stateIcon} aria-hidden="true"><Icon size={22} /></span>
      <h3>{title}</h3>
      {description ? <p>{description}</p> : null}
      {action ? <div className={styles.stateActions}>{action}</div> : null}
    </div>
  )
}

export function Feedback({ kind, children }: { kind: 'success' | 'error'; children: ReactNode }) {
  return (
    <div className={`${styles.root} ${styles.feedback} ${kind === 'success' ? styles.feedbackSuccess : styles.feedbackDanger}`} role={kind === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  )
}
