import type { ReactNode } from 'react'
import { StaffCurriculumPreviewGuard } from '@/features/lessons/StaffCurriculumPreviewGuard'

export default function KGPreviewLayout({ children }: { children: ReactNode }) {
  return <StaffCurriculumPreviewGuard grade={0}>{children}</StaffCurriculumPreviewGuard>
}
