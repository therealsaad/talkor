'use client'

import { useId } from 'react'
import styles from './educator-ui.module.css'
import { ApplicationState } from './application-state'

export interface ChartDatum {
  label: string
  value: number
}

export interface BarChartProps {
  data: ChartDatum[]
  title: string
  summary?: string
  height?: number
}

export function BarChart({ data, title, summary, height = 220 }: BarChartProps) {
  const chartTitleId = useId()
  const validData = data.filter((datum) =>
    Number.isFinite(datum.value) && datum.value >= 0 && datum.label.trim().length > 0
  )
  if (!validData.length) {
    return <div className={`${styles.root} ${styles.chart} ${styles.chartEmpty}`}><ApplicationState kind="insufficient" title="Insufficient data" description="There is no chart evidence for this view." /></div>
  }
  const width = 640
  const chartHeight =
    Number.isFinite(height) ? Math.max(180, Math.min(480, height)) : 220
  const max = Math.max(1, ...validData.map((datum) => datum.value))
  const plotWidth = 560
  const slot = plotWidth / validData.length
  return (
    <figure className={`${styles.root} ${styles.chart}`} aria-label={title}>
      <svg className={styles.chartSvg} viewBox={`0 0 ${width} ${chartHeight}`} role="img" aria-labelledby={chartTitleId}>
        <title id={chartTitleId}>{title}</title>
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = 20 + (chartHeight - 55) * (1 - ratio)
          return <line key={ratio} x1="52" x2="620" y1={y} y2={y} className={styles.chartGrid} />
        })}
        {validData.map((datum, index) => {
          const barHeight = (datum.value / max) * (chartHeight - 55)
          const x = 62 + index * slot + slot * 0.18
          const barWidth = Math.max(10, slot * 0.64)
          return (
            <g key={`${datum.label}-${index}`}>
              <rect x={x} y={chartHeight - 35 - barHeight} width={barWidth} height={barHeight} rx="5" className={styles.chartBar} />
              <text x={x + barWidth / 2} y={chartHeight - 17} textAnchor="middle" className={styles.chartLabel}>{datum.label}</text>
              <text x={x + barWidth / 2} y={chartHeight - 40 - barHeight} textAnchor="middle" className={styles.chartLabel}>{datum.value}</text>
            </g>
          )
        })}
      </svg>
      {summary ? <figcaption className={styles.chartSummary}>{summary}</figcaption> : null}
    </figure>
  )
}

export interface TrendChartProps {
  data: ChartDatum[]
  title: string
  summary?: string
}

export function TrendChart({ data, title, summary }: TrendChartProps) {
  const chartTitleId = useId()
  const validData = data.filter((datum) =>
    Number.isFinite(datum.value) && datum.value >= 0 && datum.label.trim().length > 0
  )
  if (!validData.length) {
    return <div className={`${styles.root} ${styles.chart} ${styles.chartEmpty}`}><ApplicationState kind="insufficient" title="Insufficient data" description="There is no trend evidence for this view." /></div>
  }
  const width = 640
  const height = 220
  const max = Math.max(1, ...validData.map((datum) => datum.value))
  const step = validData.length > 1 ? 560 / (validData.length - 1) : 0
  const points = validData.map((datum, index) => {
    const x = 62 + index * step
    const y = 185 - (datum.value / max) * 150
    return { x, y, datum }
  })
  return (
    <figure className={`${styles.root} ${styles.chart}`} aria-label={title}>
      <svg className={styles.chartSvg} viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={chartTitleId}>
        <title id={chartTitleId}>{title}</title>
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => <line key={ratio} x1="52" x2="620" y1={185 - ratio * 150} y2={185 - ratio * 150} className={styles.chartGrid} />)}
        {points.length > 1 ? <polyline points={points.map((point) => `${point.x},${point.y}`).join(' ')} className={styles.chartLine} /> : null}
        {points.map((point, index) => (
          <g key={`${point.datum.label}-${index}`}>
            <circle cx={point.x} cy={point.y} r="5" className={styles.chartPoint} />
            <text x={point.x} y="205" textAnchor="middle" className={styles.chartLabel}>{point.datum.label}</text>
          </g>
        ))}
      </svg>
      {summary ? <figcaption className={styles.chartSummary}>{summary}</figcaption> : null}
    </figure>
  )
}

export interface DonutChartProps {
  value: number | null | undefined
  label: string
  summary?: string
  unavailable?: boolean
}

export function DonutChart({ value, label, summary, unavailable = false }: DonutChartProps) {
  if (unavailable || value == null || !Number.isFinite(value)) {
    return <div className={`${styles.root} ${styles.chart} ${styles.chartEmpty}`}><ApplicationState kind="insufficient" title="Unavailable" description={summary || 'A percentage cannot be calculated from the available evidence.'} /></div>
  }
  const safeValue = Math.min(100, Math.max(0, value))
  const radius = 58
  const circumference = 2 * Math.PI * radius
  const offset = circumference * (1 - safeValue / 100)
  return (
    <figure className={`${styles.root} ${styles.chart}`} aria-label={`${label}: ${Math.round(safeValue)} percent`}>
      <svg className={styles.chartSvg} viewBox="0 0 180 180" role="img" aria-label={`${label}: ${Math.round(safeValue)} percent`}>
        <circle cx="90" cy="90" r={radius} fill="none" stroke="var(--talkora-sky-soft, #BAE6FD)" strokeWidth="16" />
        <circle cx="90" cy="90" r={radius} fill="none" stroke="var(--talkora-primary, #168BFF)" strokeWidth="16" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={offset} transform="rotate(-90 90 90)" />
        <text x="90" y="86" textAnchor="middle" fontSize="26" fontWeight="800" fill="var(--talkora-text, #102A43)">{Math.round(safeValue)}%</text>
        <text x="90" y="108" textAnchor="middle" fontSize="12" fill="var(--talkora-text-muted, #64748B)">{label}</text>
      </svg>
      {summary ? <figcaption className={styles.chartSummary}>{summary}</figcaption> : null}
    </figure>
  )
}
