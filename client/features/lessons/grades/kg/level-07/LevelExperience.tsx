'use client'
import { useState } from 'react'
import { LevelDraftPreview } from '../../../LevelDraftPreview'
import { config } from './config'
import { activities, suggestedActivities } from './activities'
import { interactions } from './interactions'
import { Level7ClassroomPreview } from './Level7ClassroomPreview'

/** Staff-only Level 7 preview; do not route students to unfinished lessons. */
export default function LevelExperience() {
  const [showAuthoringDraft, setShowAuthoringDraft] = useState(false)

  if (showAuthoringDraft) {
    return (
      <>
        <button className="kg7-return-button" type="button" onClick={() => setShowAuthoringDraft(false)}>
          Return to Two-Letter Words preview
        </button>
        <LevelDraftPreview config={config} activities={activities} suggestedActivities={suggestedActivities} interactions={interactions} />
      </>
    )
  }

  return <Level7ClassroomPreview onOpenAuthoringDraft={() => setShowAuthoringDraft(true)} />
}
