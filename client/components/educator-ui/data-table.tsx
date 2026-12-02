'use client'

import styles from './educator-ui.module.css'
import type { TableAction, TableColumn } from './types'

export type SortDirection = 'asc' | 'desc'

export interface DataTableProps<T> {
  columns: TableColumn<T>[]
  rows: T[]
  getRowId: (row: T) => string
  actions?: TableAction<T>[]
  loading?: boolean
  error?: string
  emptyMessage?: string
  sortColumnId?: string
  sortDirection?: SortDirection
  onSort?: (columnId: string, direction: SortDirection) => void
  caption?: string
}

export function DataTable<T>({
  columns,
  rows,
  getRowId,
  actions,
  loading = false,
  error,
  emptyMessage = 'No records to display.',
  sortColumnId,
  sortDirection,
  onSort,
  caption,
}: DataTableProps<T>) {
  function toggleSort(column: TableColumn<T>) {
    if (!column.sortable || !onSort) return
    onSort(column.id, sortColumnId === column.id && sortDirection === 'asc' ? 'desc' : 'asc')
  }

  return (
    <div className={`${styles.root} ${styles.tableWrap}`}>
      <table className={styles.table}>
        {caption ? <caption style={{ textAlign: 'left', padding: '8px 12px', color: 'var(--talkora-text-muted, #64748B)' }}>{caption}</caption> : null}
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.id} scope="col" style={{ textAlign: column.align || 'left' }}>
                {column.sortable && onSort ? (
                  <button
                    type="button"
                    className={styles.sortButton}
                    onClick={() => toggleSort(column)}
                    aria-label={`Sort by ${column.header}${sortColumnId === column.id ? `, currently ${sortDirection}` : ''}`}
                  >
                    {column.header}{sortColumnId === column.id ? sortDirection === 'asc' ? ' ↑' : ' ↓' : ''}
                  </button>
                ) : column.header}
              </th>
            ))}
            {actions?.length ? <th scope="col" className={styles.actionsCell}>Actions</th> : null}
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr><td colSpan={columns.length + (actions?.length ? 1 : 0)}><div className={styles.tableState} role="status">Loading records…</div></td></tr>
          ) : error ? (
            <tr><td colSpan={columns.length + (actions?.length ? 1 : 0)}><div className={styles.tableState} role="alert">{error}</div></td></tr>
          ) : rows.length === 0 ? (
            <tr><td colSpan={columns.length + (actions?.length ? 1 : 0)}><div className={styles.tableState} role="status">{emptyMessage}</div></td></tr>
          ) : rows.map((row) => (
            <tr key={getRowId(row)}>
              {columns.map((column) => (
                <td key={column.id} style={{ textAlign: column.align || 'left' }} className={column.className}>{column.accessor(row)}</td>
              ))}
              {actions?.length ? (
                <td className={styles.actionsCell}>
                  {actions.map((action) => {
                    const Icon = action.icon
                    const disabled = action.disabled?.(row) || false
                    return (
                      <button
                        type="button"
                        key={action.label}
                        className={styles.actionButton}
                        disabled={disabled}
                        onClick={() => action.onClick(row)}
                        aria-label={action.ariaLabel?.(row) || action.label}
                      >
                        {Icon ? <Icon size={14} aria-hidden="true" /> : null}{' '}{action.label}
                      </button>
                    )
                  })}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
