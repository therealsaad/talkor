'use client'

import { useEffect, useRef, useState } from 'react'
import { AnimatedMissJulie, type MissJulieState } from '../level-01/components/AnimatedMissJulie'

const animationSources: Record<MissJulieState, string> = {
  idle: '/lessons/kg/level-07/julie-mp4/idle.mp4',
  speaking: '/lessons/kg/level-07/julie-mp4/speaking.mp4',
  listening: '/lessons/kg/level-07/julie-mp4/listening.mp4',
  thinking: '/lessons/kg/level-07/julie-mp4/thinking.mp4',
  pointing: '/lessons/kg/level-07/julie-mp4/pointing.mp4',
  encouraging: '/lessons/kg/level-07/julie-mp4/encouraging.mp4',
  celebrating: '/lessons/kg/level-07/julie-mp4/celebrating.mp4',
}

function keyGreenScreen(context: CanvasRenderingContext2D, width: number, height: number) {
  const frame = context.getImageData(0, 0, width, height)
  const pixels = frame.data
  const lowKey = 40
  const highKey = 150

  for (let index = 0; index < pixels.length; index += 4) {
    const red = pixels[index]
    const green = pixels[index + 1]
    const blue = pixels[index + 2]
    const keyStrength = green - Math.max(red, blue)
    if (keyStrength <= lowKey) continue

    const amount = Math.min(1, (keyStrength - lowKey) / (highKey - lowKey))
    const smoothAmount = amount * amount * (3 - 2 * amount)
    const alpha = Math.round(255 * (1 - smoothAmount))
    pixels[index + 3] = alpha
    pixels[index + 1] = Math.min(
      green,
      Math.round(Math.max(red, blue) + (green - Math.max(red, blue)) * (alpha / 255)),
    )
  }

  context.putImageData(frame, 0, 0)
}

export function Level7MissJulie({ state, reducedMotion }: { state: MissJulieState; reducedMotion: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [readyState, setReadyState] = useState<MissJulieState | null>(null)

  useEffect(() => {
    const video = videoRef.current
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d', { willReadFrequently: true })
    if (!video || !canvas || !context) return

    let cancelled = false
    let videoFrameCallback: number | null = null
    let animationFrame: number | null = null

    const stopFrameLoop = () => {
      if (videoFrameCallback !== null && typeof video.cancelVideoFrameCallback === 'function') {
        video.cancelVideoFrameCallback(videoFrameCallback)
        videoFrameCallback = null
      }
      if (animationFrame !== null) {
        window.clearTimeout(animationFrame)
        animationFrame = null
      }
    }

    if (reducedMotion) {
      video.pause()
      video.removeAttribute('src')
      video.load()
      return () => {
        cancelled = true
        stopFrameLoop()
      }
    }

    const drawFrame = () => {
      if (cancelled || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
      }
      context.drawImage(video, 0, 0, canvas.width, canvas.height)
      keyGreenScreen(context, canvas.width, canvas.height)
      setReadyState(state)

      if (typeof video.requestVideoFrameCallback === 'function') {
        videoFrameCallback = video.requestVideoFrameCallback(drawFrame)
      } else {
        animationFrame = window.setTimeout(drawFrame, 80)
      }
    }

    const handleLoadedData = () => {
      void video.play().then(() => {
        if (!cancelled) drawFrame()
      }).catch(() => {
        if (!cancelled) setReadyState(null)
      })
    }
    const handleError = () => {
      stopFrameLoop()
      setReadyState(null)
    }

    video.addEventListener('loadeddata', handleLoadedData)
    video.addEventListener('error', handleError)
    video.src = animationSources[state]
    video.load()

    return () => {
      cancelled = true
      stopFrameLoop()
      video.removeEventListener('loadeddata', handleLoadedData)
      video.removeEventListener('error', handleError)
      video.pause()
    }
  }, [reducedMotion, state])

  const isAnimationReady = readyState === state && !reducedMotion
  return (
    <div className={`kg7-miss-julie${isAnimationReady ? ' is-animation-ready' : ''}${reducedMotion ? ' is-reduced-motion' : ''}`} data-animation-state={state}>
      <AnimatedMissJulie state={state} reducedMotion />
      <video ref={videoRef} className="kg7-miss-julie__source" muted playsInline loop preload="auto" aria-hidden="true" />
      <canvas ref={canvasRef} className="kg7-miss-julie__canvas" aria-hidden="true" />
    </div>
  )
}
