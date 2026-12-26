'use client'

import { useEffect, useState } from 'react'
import { ActivityEngine } from '@/components/lessons/activity-engine'
import type { ActivityItem } from '@/services/curriculum-service'
import { activities } from './activities'
import { config } from './config'
import { voiceService } from '@/services/voice-service'
import styles from './about-me-staff-preview.module.css'

const stages = ['Learn', 'Use', 'Perform', 'Review', 'Unit Check'] as const
const activityStages: ActivityItem['stage'][] = [
  'LISTEN_REPEAT',
  'PRACTICE_ZONE',
  'ROLEPLAY',
  'PRACTICE_ZONE',
  'FINAL_TALK',
]

const staffDemoActivities: ActivityItem[] = activities.map((activity, index) => ({
  id: activity.id,
  activityKey: activity.id,
  lessonId: `draft:${config.id}`,
  order: index + 1,
  type: 'SPEAKING',
  stage: activityStages[index],
  title: stages[index],
  prompt: activity.prompt,
  teacherPrompt: index === 0
    ? 'Hello! I am Miss Julie. Welcome to About Me. We will learn words and sentences to introduce ourselves. Made-up details are welcome.'
    : activity.prompt,
  difficulty: activity.difficulty === 1 ? 'easy' : 'medium',
  xp: 0,
  estimatedSeconds: 120,
  voiceEnabled: true,
  aiEnabled: false,
  allowMic: true,
}))

export default function LevelExperience() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let mounted = true
    void voiceService.unlockPlayback().finally(() => {
      if (mounted) setReady(true)
    })
    return () => { mounted = false }
  }, [])

  return (
    <div className={`${styles.demoExperience} ${styles.demoExperienceDirect}`} data-testid="grade3-about-me-live-demo">
      {!ready ? <div className={styles.directLoading} role="status">Opening About Me…</div> : null}
      <ActivityEngine
        activities={staffDemoActivities}
        experienceId={config.id}
        levelNumber={config.level}
        levelTitle={config.title}
        syllabusName="About Me"
        studentName="Friend"
        backgroundSrc="/lessons/class-03/classroom-background.webp"
        localDraftAcceptance
      />
    </div>
  )
}
