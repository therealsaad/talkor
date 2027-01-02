'use client'

import { StaffCurriculumPreviewGuard } from '../../../StaffCurriculumPreviewGuard'
import type { LevelExperienceProps } from '../../../registry'
import { HealthDoctorClassroom } from './HealthDoctorClassroom'

/** Staff-only Class 5 Level 2 classroom preview (Health and the Doctor — CEFR A2).
 * Renders the exact same component as the student classroom so teacher and student
 * experiences stay 100% identical while staff preview never mutates student progress. */
export default function LevelExperience({
  division,
}: LevelExperienceProps & { division?: 'A' | 'B' | 'C' | 'D' }) {
  return (
    <StaffCurriculumPreviewGuard grade={5} division={division}>
      <HealthDoctorClassroom audience="staff" />
    </StaffCurriculumPreviewGuard>
  )
}
