import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export type SemanticVariant = 'primary' | 'success' | 'warning' | 'danger' | 'neutral' | 'sky'

export type EducatorStatus =
  | 'active'
  | 'completed'
  | 'pending'
  | 'overdue'
  | 'draft'
  | 'scheduled'
  | 'inactive'
  | 'unavailable'

export interface OptionItem {
  value: string
  label: string
}

export interface TableColumn<T> {
  id: string
  header: string
  accessor: (row: T) => ReactNode
  sortable?: boolean
  align?: 'left' | 'center' | 'right'
  className?: string
}

export interface TableAction<T> {
  label: string
  icon?: LucideIcon
  onClick: (row: T) => void
  disabled?: (row: T) => boolean
  ariaLabel?: (row: T) => string
}
