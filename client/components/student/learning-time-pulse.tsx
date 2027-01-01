'use client'

import { useEffect } from 'react'
import { apiClient, LEARNING_ACTIVITY_EVENT, hasRecentLearningActivity } from '@/lib/api-client'

/** Only actual learning surfaces, never login, maps, reports, dashboards or KG. */
export function isMeasuredLessonPath(path: string) {
  return /^\/student\/lesson\/[^/]+\/?$/.test(path) ||
    /^\/student\/(describing-people|likes-and-dislikes|greetings|my-home|toys-and-play|class-1\/colours|practice\/(talk|revision))\/?$/.test(path)
}

/** Foreground engagement estimate. Stops on hidden/unfocused tabs, navigation,
 * disconnects, and inactivity. No microphone, transcripts, or extra permissions. */
export function LearningTimePulse({ path, enabled }: { path: string; enabled: boolean }) {
  useEffect(() => {
    if (!enabled || !isMeasuredLessonPath(path)) return
    let running = true
    let pageHidden = false
    let generation = 0
    let receipt: string | null = null
    let timer: number | undefined
    let pending = false
    let authorized = hasRecentLearningActivity(path)
    let lastActivity = authorized ? Date.now() : 0
    const active = () => authorized && document.visibilityState === 'visible' && document.hasFocus() && (
      Date.now() - lastActivity <= 180_000 ||
      [...document.querySelectorAll<HTMLMediaElement>('audio,video')].some(media => !media.paused && !media.ended)
    )
    function schedule(delay: number) {
      window.clearTimeout(timer)
      if (running && !pageHidden) timer = window.setTimeout(() => { void pulse() }, delay)
    }
    async function pulse() {
      if (!running || pageHidden || pending) return
      if (!active()) { receipt = null; if (authorized) schedule(5000); return }
      pending = true
      const epoch = generation
      try {
        const data = await apiClient<{ receipt: string | null }>('/students/me/learning-time', {
          method: 'POST', body: JSON.stringify({ receipt }),
        })
        if (running && generation === epoch && active()) receipt = data.receipt
      } catch {
        // Never queue/backdate offline time. Failure must not interrupt teaching.
        receipt = null
      } finally {
        pending = false
        schedule(receipt ? 30_500 : 5000)
      }
    }
    function reset() {
      generation++
      receipt = null
      window.clearTimeout(timer)
      if (running && active()) { if (!pending && !pageHidden) void pulse() }
      else if (authorized) schedule(5000)
    }
    function stopOnPageHide() { pageHidden = true; generation++; receipt = null; window.clearTimeout(timer) }
    function resumeOnPageShow() { pageHidden = false; reset() }
    function markActivity() {
      if (!authorized) return
      const wasIdle = Date.now() - lastActivity > 180_000
      lastActivity = Date.now()
      if (wasIdle && active()) reset()
    }
    function markAuthorized(event: Event) {
      if ((event as CustomEvent<{ path: string }>).detail?.path !== path) return
      const first = !authorized
      authorized = true
      if (first) { lastActivity = Date.now(); reset() }
      else markActivity()
    }
    window.addEventListener(LEARNING_ACTIVITY_EVENT, markAuthorized)
    document.addEventListener('visibilitychange', reset)
    window.addEventListener('focus', reset)
    window.addEventListener('blur', reset)
    window.addEventListener('pagehide', stopOnPageHide)
    window.addEventListener('pageshow', resumeOnPageShow)
    for (const event of ['pointerdown', 'keydown', 'touchstart', 'play']) document.addEventListener(event, markActivity, true)
    if (authorized) reset()
    return () => {
      running = false; generation++; receipt = null; window.clearTimeout(timer)
      window.removeEventListener(LEARNING_ACTIVITY_EVENT, markAuthorized)
      document.removeEventListener('visibilitychange', reset)
      window.removeEventListener('focus', reset)
      window.removeEventListener('blur', reset)
      window.removeEventListener('pagehide', stopOnPageHide)
      window.removeEventListener('pageshow', resumeOnPageShow)
      for (const event of ['pointerdown', 'keydown', 'touchstart', 'play']) document.removeEventListener(event, markActivity, true)
    }
  }, [path, enabled])
  return null
}
