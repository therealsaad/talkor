'use client'

import type { ReactNode } from 'react'
import { PortalDialog } from '@/components/portal/portal-dialog'
import styles from './educator-ui.module.css'

export interface ConfirmDialogProps {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  confirmLabel?: string
  cancelLabel?: string
  onConfirm: () => void
  loading?: boolean
  destructive?: boolean
  children?: ReactNode
}

export function ConfirmDialog({
  open,
  onClose,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  onConfirm,
  loading = false,
  destructive = false,
  children,
}: ConfirmDialogProps) {
  return (
    <PortalDialog isOpen={open} onClose={loading ? () => undefined : onClose} title={title} subtitle={description} maxWidth={520}>
      {children}
      <div className={styles.root}>
        <div className={styles.dialogActions}>
          <button type="button" className={styles.dialogButton} onClick={onClose} disabled={loading}>{cancelLabel}</button>
          <button
            type="button"
            className={`${styles.dialogButton} ${destructive ? styles.dialogDanger : styles.dialogPrimary}`}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </PortalDialog>
  )
}
