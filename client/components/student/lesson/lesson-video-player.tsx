'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { getLessonVideoPlayback, type LessonVideoPlayback } from '@/services/lesson-video-service'

export function LessonVideoPlayer({
  assetId,
  title,
}: {
  assetId: string
  title: string
}) {
  const [playerState, setPlayerState] = useState<{
    assetId: string
    playback: LessonVideoPlayback | null
    loading: boolean
    error: string
  } | null>(null)
  const currentState = playerState?.assetId === assetId ? playerState : null
  const playback = currentState?.playback ?? null
  const loading = currentState?.loading ?? true
  const error = currentState?.error ?? ''
  const videoRef = useRef<HTMLVideoElement>(null)
  const requestIdRef = useRef(0)
  const refreshUsedRef = useRef(false)
  const resumeAtRef = useRef<number | null>(null)
  const resumePlayingRef = useRef(false)

  const fetchPlayback = useCallback(async (requestId: number) => {
    try {
      const next = await getLessonVideoPlayback(assetId)
      if (requestId === requestIdRef.current) {
        setPlayerState({ assetId, playback: next, loading: false, error: '' })
      }
    } catch {
      if (requestId === requestIdRef.current) {
        setPlayerState({
          assetId,
          playback: null,
          loading: false,
          error: 'The lesson video is unavailable. Check your connection and try again.',
        })
      }
    }
  }, [assetId])

  useEffect(() => {
    refreshUsedRef.current = false
    resumeAtRef.current = null
    const requestId = ++requestIdRef.current
    void fetchPlayback(requestId)
    return () => { requestIdRef.current++ }
  }, [fetchPlayback])

  const requestPlayback = () => {
    const requestId = ++requestIdRef.current
    setPlayerState({ assetId, playback: null, loading: true, error: '' })
    void fetchPlayback(requestId)
  }

  const reportError = (message: string) => {
    setPlayerState((current) => current?.assetId === assetId
      ? { ...current, error: message }
      : { assetId, playback: null, loading: false, error: message })
  }

  const refreshExpiredPlayback = () => {
    const video = videoRef.current
    if (refreshUsedRef.current) {
      reportError('The video link expired. Reload the video to continue.')
      return
    }
    refreshUsedRef.current = true
    resumeAtRef.current = video?.currentTime ?? 0
    resumePlayingRef.current = Boolean(video && !video.paused && !video.ended)
    requestPlayback()
  }

  const retry = () => {
    refreshUsedRef.current = false
    if (videoRef.current) resumeAtRef.current = videoRef.current.currentTime
    resumePlayingRef.current = false
    void requestPlayback()
  }

  const resumeAfterRefresh = () => {
    const video = videoRef.current
    const resumeAt = resumeAtRef.current
    if (!video || resumeAt === null) return
    resumeAtRef.current = null
    if (Number.isFinite(video.duration) && video.duration > 0) {
      video.currentTime = Math.min(resumeAt, video.duration)
    }
    if (resumePlayingRef.current) {
      resumePlayingRef.current = false
      void video.play().catch(() => reportError('Tap Play to resume the lesson video.'))
    }
  }

  return (
    <section aria-label={title}>
      {playback ? (
        <video
          key={playback.url}
          ref={videoRef}
          src={playback.url}
          controls
          playsInline
          preload="metadata"
          onError={refreshExpiredPlayback}
          onLoadedMetadata={resumeAfterRefresh}
          onPlaying={() => { refreshUsedRef.current = false }}
          aria-label={title}
        />
      ) : null}
      {loading ? <p role="status">Loading lesson video…</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      {!loading && error ? <button type="button" onClick={retry}>Reload video</button> : null}
    </section>
  )
}
