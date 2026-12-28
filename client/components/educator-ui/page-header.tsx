'use client'

import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import styles from './educator-ui.module.css'

export interface PageHeaderProps {
  title: string
  description?: string
  icon?: LucideIcon
  actions?: ReactNode
}

export function PageHeader({ title, description, icon: Icon, actions }: PageHeaderProps) {
  return (
    <header className={`${styles.root} ${styles.pageHeader}`}>
      <div className={styles.pageHeaderCopy}>
        {Icon ? <span className={styles.pageHeaderIcon} aria-hidden="true"><Icon size={20} /></span> : null}
        <div>
          <h1>{title}</h1>
          {description ? <p>{description}</p> : null}
        </div>
      </div>
      {actions ? <div className={styles.pageHeaderActions}>{actions}</div> : null}
    </header>
  )
}
