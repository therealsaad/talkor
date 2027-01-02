'use client'

import { useEffect, useState } from 'react'
import { ActivityEngine } from '@/components/lessons/activity-engine'
import type { ActivityItem } from '@/services/curriculum-service'
import { activities } from './activities'
import { config } from './config'
import { voiceService } from '@/services/voice-service'
import styles from '../level-01/about-me-staff-preview.module.css'

const stages = ['Learn', 'Use', 'Perform', 'Review', 'Unit Check'] as const
const stagesByIndex: ActivityItem['stage'][] = ['LISTEN_REPEAT', 'PRACTICE_ZONE', 'ROLEPLAY', 'PRACTICE_ZONE', 'FINAL_TALK']

const staffActivities: ActivityItem[] = activities.map((activity, index) => ({
  id: activity.id,
  activityKey: activity.id,
  lessonId: `draft:${config.id}`,
  order: index + 1,
  type: 'SPEAKING',
  stage: stagesByIndex[index],
  title: stages[index],
  prompt: activity.prompt,
  teacherPrompt: index === 0
    ? 'Hello! I am Miss Julie. Welcome to My Family and Home.'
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
  return <div className={`${styles.demoExperience} ${styles.demoExperienceDirect}`} data-testid="grade3-family-home-live-demo">
    {!ready ? <div className={styles.directLoading} role="status">Opening My Family and Home…</div> : null}
    <ActivityEngine
      activities={staffActivities}
      experienceId={config.id}
      levelNumber={config.level}
      levelTitle={config.title}
      syllabusName="My Family and Home"
      studentName="Friend"
      backgroundSrc="/lessons/class-03/classroom-background.webp"
      localDraftAcceptance
    />
  </div>
}
