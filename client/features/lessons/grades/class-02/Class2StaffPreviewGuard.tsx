'use client'

import type { ReactNode } from 'react'
import { StaffCurriculumPreviewGuard } from '../../StaffCurriculumPreviewGuard'

export function Class2StaffPreviewGuard({
  children,
  division,
}: {
  children: ReactNode
  division?: 'A' | 'B' | 'C' | 'D'
}) {
  return <StaffCurriculumPreviewGuard grade={2} division={division}>{children}</StaffCurriculumPreviewGuard>
}
