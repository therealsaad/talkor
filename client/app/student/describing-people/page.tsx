'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { apiClient } from '@/lib/api-client'
import { TalkoraLoader } from '@/components/student/talkora-loader'
import { DescribingPeopleClassroom } from '@/features/lessons/grades/class-05/level-01/DescribingPeopleClassroom'

type StudentState = {
  levelId: string
  cursor: number
  total: number
  complete: boolean
  replayMode: boolean
  replayCount: number
  sessionId: string | null
}

const ENDPOINT = '/spoken-v2-student/describing-people'

export default function DescribingPeopleStudentPage() {
  const router = useRouter()
  const [state, setState] = useState<StudentState | null>(null)
  const [error, setError] = useState('')
  const [runMode, setRunMode] = useState<'learning' | 'replay'>('learning')

  useEffect(() => {
    const query = new URLSearchParams(window.location.search)
    const wantsReplay = query.get('mode') === 'replay'
    setRunMode(wantsReplay ? 'replay' : 'learning')

    const controller = new AbortController()
    const path = wantsReplay ? `${ENDPOINT}/replay/start` : `${ENDPOINT}/start`
    void apiClient<StudentState>(path, { method: 'POST', signal: controller.signal })
      .then(result => {
        if (!controller.signal.aborted) {
          setState(result)
          if (result.replayMode) setRunMode('replay')
        }
      })
      .catch(cause => {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'Class 5 Level 1 is not published for your account yet. Ask your teacher for help.',
          )
        }
      })
    return () => controller.abort()
  }, [])

  if (error) {
    return (
      <main
        role="alert"
        style={{
          minHeight: '100dvh',
          display: 'grid',
          placeContent: 'center',
          textAlign: 'center',
          padding: 32,
          gap: 16,
          background: 'linear-gradient(135deg, #0ea5e9, #14b8a6)',
          color: '#ffffff',
        }}
      >
        <h1 style={{ margin: 0 }}>Describing People isn&apos;t open yet</h1>
        <p style={{ margin: 0, maxWidth: 480 }}>{error}</p>
        <button
          type="button"
          onClick={() => router.replace('/student/levels')}
          style={{
            justifySelf: 'center',
            padding: '12px 24px',
            borderRadius: 999,
            border: 0,
            background: '#ffffff',
            color: '#0f172a',
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          Back to Journey Map
        </button>
      </main>
    )
  }

  if (!state) {
    return <TalkoraLoader message="Miss Julie is opening the Friendship Campus…" />
  }

  return (
    <DescribingPeopleClassroom
      key={`${runMode}:${state.cursor}`}
      audience="student"
      initialCursor={state.cursor}
      runMode={runMode}
      onReplay={() => {
        setError('')
        void apiClient<StudentState>(`${ENDPOINT}/replay/start`, { method: 'POST' })
          .then(next => { setRunMode('replay'); setState(next) })
          .catch(() => setError('Replay is temporarily unavailable. Please return to your journey map.'))
      }}
      onCompletedAll={() => {
        void apiClient<StudentState>(`${ENDPOINT}/`, { method: 'GET' })
          .then(next => setState(next))
          .catch(() => { /* Saved state remains safe on server. */ })
      }}
    />
  )
}
