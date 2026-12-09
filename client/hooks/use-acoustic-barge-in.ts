'use client'
import { useEffect, useRef, useState } from 'react'
import { AUTH_INVALIDATED_EVENT, getStoredToken } from '@/lib/api-client'
import { startAcousticMonitor } from '@/lib/acoustic-barge-in'

/** Explicit, in-memory per-lesson permission. Never starts during ordinary
 * narration or final/receipt-bound audio, and never uploads detector samples. */
export function useAcousticBargeIn(input: {
  available: boolean; eligible: boolean; activityId?: string; turnId?: string;
  isPlaying: () => boolean; isEligibleNow: () => boolean; onTrigger: (candidateAt: number) => void
}) {
  const [consent, setConsent] = useState(false)
  const [listening, setListening] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const owner = useRef<string | null>(null)
  const latest = useRef(input)
  latest.current = input
  const stop = useRef<(() => void) | null>(null)
  const disable = () => {
    owner.current = null
    stop.current?.(); stop.current = null
    setConsent(false); setListening(false)
  }
  useEffect(() => {
    const invalidate = () => disable()
    const hidden = () => { if (document.visibilityState !== 'visible') disable() }
    window.addEventListener(AUTH_INVALIDATED_EVENT, invalidate)
    window.addEventListener('pagehide', invalidate)
    window.addEventListener('storage', invalidate)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      owner.current = null; stop.current?.(); stop.current = null
      window.removeEventListener(AUTH_INVALIDATED_EVENT, invalidate)
      window.removeEventListener('pagehide', invalidate)
      window.removeEventListener('storage', invalidate)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [])
  useEffect(() => {
    if (!input.available) { disable(); return }
    if (!consent || !input.eligible || !input.turnId || !owner.current) return
    const token = owner.current, turnId = input.turnId, activityId = input.activityId
    const isCurrent = () => token === owner.current && token === getStoredToken() &&
      latest.current.available && latest.current.eligible && latest.current.isEligibleNow() &&
      latest.current.turnId === turnId && latest.current.activityId === activityId
    const monitor = startAcousticMonitor({
      isCurrent, isPlaying: () => latest.current.isPlaying(),
      onReady: () => { if (isCurrent()) setListening(true) },
      onTrigger: candidateAt => {
        if (!isCurrent()) return
        setListening(false)
        latest.current.onTrigger(candidateAt)
      },
      onStopped: () => setListening(false),
      onUnavailable: () => { setUnavailable(true); disable() },
    })
    stop.current = monitor.stop
    return () => { monitor.stop(); if (stop.current === monitor.stop) stop.current = null; setListening(false) }
  }, [input.available, input.eligible, input.activityId, input.turnId, consent])
  return {
    enabled: consent, listening, unavailable,
    toggle: () => {
      if (consent) { disable(); return }
      const token = getStoredToken()
      if (!input.available || !token || document.visibilityState !== 'visible') return
      owner.current = token; setUnavailable(false); setConsent(true)
    },
  }
}
