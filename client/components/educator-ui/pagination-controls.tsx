'use client'

import styles from './educator-ui.module.css'

export interface PaginationControlsProps {
  currentPage: number
  totalPages: number
  onPageChange: (page: number) => void
  pageSize?: number
  pageSizeOptions?: number[]
  onPageSizeChange?: (pageSize: number) => void
  itemCountLabel?: string
}

export function PaginationControls({
  currentPage,
  totalPages,
  onPageChange,
  pageSize,
  pageSizeOptions = [10, 20, 50],
  onPageSizeChange,
  itemCountLabel,
}: PaginationControlsProps) {
  const safePage =
    Number.isFinite(currentPage) ? Math.max(1, Math.floor(currentPage)) : 1
  const safePages =
    Number.isFinite(totalPages) ? Math.max(1, Math.floor(totalPages)) : 1
  const clampedPage = Math.min(safePage, safePages)
  return (
    <nav className={`${styles.root} ${styles.pagination}`} aria-label="Pagination">
      <div>
        {itemCountLabel ? <span className={styles.pageSummary}>{itemCountLabel}</span> : null}
      </div>
      <div className={styles.paginationControls}>
        {pageSize !== undefined && onPageSizeChange ? (
          <label>
            <span className="sr-only">Rows per page</span>
            <select
              className={styles.pageSizeSelect}
              value={pageSize}
              onChange={(event) => onPageSizeChange(Number(event.target.value))}
              aria-label="Rows per page"
            >
              {pageSizeOptions.map((option) => <option key={option} value={option}>{option} / page</option>)}
            </select>
          </label>
        ) : null}
        <button type="button" className={styles.pageButton} disabled={clampedPage <= 1} onClick={() => onPageChange(Math.max(1, clampedPage - 1))} aria-label="Previous page">Previous</button>
        <span className={styles.pageSummary} aria-live="polite">Page {clampedPage} of {safePages}</span>
        <button type="button" className={styles.pageButton} disabled={clampedPage >= safePages} onClick={() => onPageChange(Math.min(safePages, clampedPage + 1))} aria-label="Next page">Next</button>
      </div>
    </nav>
  )
}
