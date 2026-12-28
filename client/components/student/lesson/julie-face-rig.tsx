'use client'

import { useEffect, useRef, useState } from 'react'
import { currentTeacherViseme, VISEME_EVENT } from '@/services/progressive-support-audio'
import { deformMouthPatch, JULIE_SPEAKING_ASSET, MOUTH_PATCH, mouthPose, RIG_HEIGHT, RIG_WIDTH } from '@/lib/julie-face-rig'

type RigData = { context: CanvasRenderingContext2D; original: ImageData; cache: Map<number, ImageData> }

/** Only mounted by the explicit Class 2 feature flag. Same artwork, same
 * aspect ratio. Missing image, canvas support or real visemes = legacy pose.
 * No student data, network service or new graphics dependency. */
export function JulieFaceRig({ speaking, onVisibleChange }: {
  speaking: boolean; onVisibleChange: (visible: boolean) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const rig = useRef<RigData | null>(null)
  const [ready, setReady] = useState(false)
  const [id, setId] = useState<number | null>(null)
  const [seen, setSeen] = useState(false)
  const [failed, setFailed] = useState(false)
  const [drawn, setDrawn] = useState(false)

  useEffect(() => {
    let cancelled = false
    const picture = new window.Image()
    picture.onload = () => {
      if (cancelled || !canvas.current) return
      try {
        if (Math.abs(picture.naturalWidth / picture.naturalHeight - RIG_WIDTH / RIG_HEIGHT) > .001)
          throw new Error('Uncalibrated pose')
        const context = canvas.current.getContext('2d', { willReadFrequently: true })
        if (!context) throw new Error('Canvas unavailable')
        context.clearRect(0, 0, RIG_WIDTH, RIG_HEIGHT)
        context.drawImage(picture, 0, 0, RIG_WIDTH, RIG_HEIGHT)
        const { x,y,width,height } = MOUTH_PATCH
        rig.current = { context, original: context.getImageData(x,y,width,height), cache: new Map() }
        setReady(true)
      } catch { setFailed(true) }
    }
    picture.onerror = () => { if (!cancelled) setFailed(true) }
    picture.src = JULIE_SPEAKING_ASSET
    return () => { cancelled = true; picture.onload = null; picture.onerror = null; rig.current = null }
  }, [])

  useEffect(() => {
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: unknown; phase?: string }>).detail
      if (detail?.phase === 'start' || detail?.phase === 'end') {
        setSeen(false); setId(null); return
      }
      const value = detail?.id
      if (typeof value === 'number' && mouthPose(value)) { setSeen(true); setId(value) }
      else setId(null)
    }
    window.addEventListener(VISEME_EVENT, listener)
    const snapshot = currentTeacherViseme()
    if (snapshot?.seen) { setSeen(true); setId(snapshot.id) }
    return () => window.removeEventListener(VISEME_EVENT, listener)
  }, [])
  useEffect(() => { if (!speaking) { setSeen(false); setId(null) } }, [speaking])

  const active = speaking && seen && ready && !failed
  useEffect(() => {
    if (!active || !rig.current) { setDrawn(false); onVisibleChange(false); return }
    try {
      const data = rig.current
      // Pause/stale timing closes the mouth instead of inventing phonemes.
      const shape = id ?? 0
      let patch = data.cache.get(shape)
      if (!patch) {
        const pose = mouthPose(shape)
        if (!pose) throw new Error('Invalid viseme')
        patch = data.context.createImageData(MOUTH_PATCH.width, MOUTH_PATCH.height)
        patch.data.set(deformMouthPatch(data.original.data, pose))
        data.cache.set(shape, patch)
      }
      data.context.putImageData(patch, MOUTH_PATCH.x, MOUTH_PATCH.y)
      setDrawn(true)
      onVisibleChange(true)
    } catch { setFailed(true); setDrawn(false); onVisibleChange(false) }
  }, [active, id, onVisibleChange])
  useEffect(() => () => onVisibleChange(false), [onVisibleChange])

  return <canvas ref={canvas} width={RIG_WIDTH} height={RIG_HEIGHT}
    className="lesson-julie-img" aria-hidden="true" data-julie-face-rig={active && drawn ? 'active' : 'idle'}
    style={{ display: active && drawn ? undefined : 'none', objectFit: 'contain', maxWidth: '100%', aspectRatio: '4 / 5' }} />
}
