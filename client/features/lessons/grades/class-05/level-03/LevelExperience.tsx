'use client'

import { StaffCurriculumPreviewGuard } from '../../../StaffCurriculumPreviewGuard'
import type { LevelExperienceProps } from '../../../registry'
import { ShoppingBargainingClassroom } from './ShoppingBargainingClassroom'

/** Staff-only Class 5 Level 3 classroom preview (Shopping and Bargaining — CEFR A2).
 * Renders the exact same component as the student classroom so teacher and student
 * experiences stay identical while staff preview never mutates student progress. */
export default function LevelExperience({
  division,
}: LevelExperienceProps & { division?: 'A' | 'B' | 'C' | 'D' }) {
  return (
    <StaffCurriculumPreviewGuard grade={5} division={division}>
      <ShoppingBargainingClassroom audience="staff" />
    </StaffCurriculumPreviewGuard>
  )
}
