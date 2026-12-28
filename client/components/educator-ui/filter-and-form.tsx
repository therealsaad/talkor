'use client'

import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { Search, X } from 'lucide-react'
import styles from './educator-ui.module.css'
import type { OptionItem } from './types'

export interface FilterBarProps {
  search?: string
  onSearchChange?: (value: string) => void
  searchPlaceholder?: string
  grade?: string
  onGradeChange?: (value: string) => void
  grades?: OptionItem[]
  className?: string
  onClassChange?: (value: string) => void
  classes?: OptionItem[]
  teacher?: string
  onTeacherChange?: (value: string) => void
  teachers?: OptionItem[]
  dateFrom?: string
  dateTo?: string
  onDateFromChange?: (value: string) => void
  onDateToChange?: (value: string) => void
  onClear?: () => void
  clearDisabled?: boolean
  children?: ReactNode
}

export function FilterBar({
  search,
  onSearchChange,
  searchPlaceholder = 'Search',
  grade,
  onGradeChange,
  grades,
  className,
  onClassChange,
  classes,
  teacher,
  onTeacherChange,
  teachers,
  dateFrom,
  dateTo,
  onDateFromChange,
  onDateToChange,
  onClear,
  clearDisabled = false,
  children,
}: FilterBarProps) {
  return (
    <div className={`${styles.root} ${styles.filterBar}`} role="search" aria-label="Filters">
      {onSearchChange ? (
        <label className={styles.filterField}>
          <span>Search</span>
          <span className={styles.searchWrap}>
            <Search className={styles.searchIcon} size={16} aria-hidden="true" />
            <input className={`${styles.filterControl} ${styles.searchInput}`} value={search || ''} onChange={(event) => onSearchChange(event.target.value)} placeholder={searchPlaceholder} />
          </span>
        </label>
      ) : null}
      {onGradeChange ? (
        <label className={styles.filterField}>
          <span>Grade</span>
          <select className={styles.filterControl} value={grade || ''} onChange={(event) => onGradeChange(event.target.value)}>
            <option value="">All grades</option>
            {(grades || []).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
      ) : null}
      {onClassChange ? (
        <label className={styles.filterField}>
          <span>Class</span>
          <select className={styles.filterControl} value={className || ''} onChange={(event) => onClassChange(event.target.value)}>
            <option value="">All classes</option>
            {(classes || []).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
      ) : null}
      {onTeacherChange ? (
        <label className={styles.filterField}>
          <span>Teacher</span>
          <select className={styles.filterControl} value={teacher || ''} onChange={(event) => onTeacherChange(event.target.value)}>
            <option value="">All teachers</option>
            {(teachers || []).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
      ) : null}
      {onDateFromChange ? (
        <label className={styles.filterField}>
          <span>From</span>
          <input type="date" className={styles.filterControl} value={dateFrom || ''} onChange={(event) => onDateFromChange(event.target.value)} />
        </label>
      ) : null}
      {onDateToChange ? (
        <label className={styles.filterField}>
          <span>To</span>
          <input type="date" className={styles.filterControl} value={dateTo || ''} onChange={(event) => onDateToChange(event.target.value)} />
        </label>
      ) : null}
      {children}
      {onClear ? (
        <button type="button" className={styles.clearButton} onClick={onClear} disabled={clearDisabled}>
          <X size={14} aria-hidden="true" /> Clear
        </button>
      ) : null}
    </div>
  )
}

export interface FormFieldProps {
  label: string
  htmlFor: string
  required?: boolean
  helpText?: string
  validationMessage?: string
  invalid?: boolean
  children: ReactNode
}

export function FormField({ label, htmlFor, required = false, helpText, validationMessage, invalid = false, children }: FormFieldProps) {
  const describedBy = [
    helpText ? `${htmlFor}-help` : '',
    validationMessage ? `${htmlFor}-error` : '',
  ].filter(Boolean).join(' ') || undefined
  const associatedChild = isValidElement(children)
    ? cloneElement(children as ReactElement<Record<string, unknown>>, {
        'aria-describedby': describedBy,
        'aria-invalid': invalid || Boolean(validationMessage) ? true : undefined,
        'aria-required': required ? true : undefined,
      })
    : children
  return (
    <div className={`${styles.root} ${styles.formField}`}>
      <label className={styles.formLabel} htmlFor={htmlFor}>
        {label}{required ? <span className={styles.required} aria-hidden="true">*</span> : null}
        {required ? <span className="sr-only"> (required)</span> : null}
      </label>
      {associatedChild}
      {helpText ? <span className={styles.helpText} id={`${htmlFor}-help`}>{helpText}</span> : null}
      {validationMessage ? <span className={styles.validationMessage} id={`${htmlFor}-error`} role="alert">{validationMessage}</span> : null}
    </div>
  )
}
