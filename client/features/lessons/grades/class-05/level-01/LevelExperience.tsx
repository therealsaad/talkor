'use client'

import { StaffCurriculumPreviewGuard } from '../../../StaffCurriculumPreviewGuard'
import type { LevelExperienceProps } from '../../../registry'
import { DescribingPeopleClassroom } from './DescribingPeopleClassroom'

/** Staff-only Class 5 Level 1 classroom preview (Describing People — CEFR A2).
 * Uses the exact same visual classroom component intended for students, while
 * keeping publication gated until curriculum sign-off, S3 media upload, and live
 * voice certification complete. */
export default function LevelExperience({
  division,
}: LevelExperienceProps & { division?: 'A' | 'B' | 'C' | 'D' }) {
  return (
    <StaffCurriculumPreviewGuard grade={5} division={division}>
      <DescribingPeopleClassroom audience="staff" />
    </StaffCurriculumPreviewGuard>
  )
}
