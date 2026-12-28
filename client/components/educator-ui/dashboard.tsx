'use client'

import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import styles from './educator-ui.module.css'
import type { SemanticVariant } from './types'

export interface MetricCardProps {
  label: string
  value: string | number | null | undefined
  supportingText?: string
  trend?: string
  icon?: LucideIcon
  variant?: SemanticVariant
  loading?: boolean
  unavailable?: boolean
}

export function MetricCard({
  label,
  value,
  supportingText,
  trend,
  icon: Icon,
  variant = 'primary',
  loading = false,
  unavailable = false,
}: MetricCardProps) {
  const isInvalidNumericValue =
    typeof value === 'number' && (!Number.isFinite(value) || value < 0)
  const displayValue =
    unavailable || isInvalidNumericValue
      ? 'Unavailable'
      : value == null || value === ''
        ? '—'
        : value
  return (
    <article className={`${styles.root} ${styles.card} ${styles.metricCard} ${styles[variant] || ''}`} aria-busy={loading}>
      <div className={styles.metricCardTop}>
        <span className={styles.metricLabel}>{label}</span>
        {Icon ? <span className={styles.metricIcon} aria-hidden="true"><Icon size={18} /></span> : null}
      </div>
      {loading ? <span className={`${styles.skeleton} ${styles.skeletonText}`} aria-label="Loading metric" /> : (
        <div className={styles.metricValueRow}>
          <strong className={styles.metricValue}>{displayValue}</strong>
          {trend ? <span className={styles.metricTrend}>{trend}</span> : null}
        </div>
      )}
      {supportingText ? <span className={styles.metricSupport}>{supportingText}</span> : null}
    </article>
  )
}

export interface SectionCardProps {
  title: string
  description?: string
  actions?: ReactNode
  children: ReactNode
}

export function SectionCard({ title, description, actions, children }: SectionCardProps) {
  return (
    <section className={`${styles.root} ${styles.card}`}>
      <header className={styles.sectionCardHeader}>
        <div>
          <h2>{title}</h2>
          {description ? <p className={styles.sectionCardDescription}>{description}</p> : null}
        </div>
        {actions ? <div className={styles.sectionCardActions}>{actions}</div> : null}
      </header>
      <div className={styles.sectionCardBody}>{children}</div>
    </section>
  )
}

export interface ProgressIndicatorProps {
  value?: number | null
  label: string
  supportingText?: string
  unavailable?: boolean
}

export function ProgressIndicator({ value, label, supportingText, unavailable = false }: ProgressIndicatorProps) {
  if (unavailable || value == null || !Number.isFinite(value)) {
    return (
      <div className={`${styles.root} ${styles.unavailable}`} role="status">
        <div className={styles.progressLabelRow}><span className={styles.progressLabel}>{label}</span><span>Unavailable</span></div>
        {supportingText ? <p className={styles.progressSupport}>{supportingText}</p> : null}
      </div>
    )
  }
  const safeValue = Math.min(100, Math.max(0, value))
  return (
    <div className={styles.root}>
      <div className={styles.progressLabelRow}>
        <span className={styles.progressLabel}>{label}</span>
        <span className={styles.progressValue}>{Math.round(safeValue)}%</span>
      </div>
      <div
        className={styles.progressTrack}
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(safeValue)}
        aria-valuetext={`${Math.round(safeValue)} percent`}
      >
        <div className={styles.progressFill} style={{ width: `${safeValue}%` }} />
      </div>
      {supportingText ? <p className={styles.progressSupport}>{supportingText}</p> : null}
    </div>
  )
}
