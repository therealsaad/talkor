'use client'

import Image from 'next/image'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { talkoraAssets } from '@/config/talkora-assets'
import { JULIE_SPEAKING_ASSET } from '@/lib/julie-face-rig'
import { JulieFaceRig } from './julie-face-rig'

export type JulieVisualState =
  | 'greeting' | 'teaching' | 'curious' | 'listening' | 'thinking'
  | 'speaking' | 'encouraging' | 'gentle-correction' | 'modeling'
  | 'surprised' | 'proud' | 'celebrating'

function poseForState(state: JulieVisualState): keyof typeof talkoraAssets.julie {
  switch (state) {
    case 'greeting': return 'welcome'
    case 'listening':
    case 'curious': return 'listening'
    case 'thinking': return 'thinking'
    case 'speaking': return 'speaking'
    case 'teaching': return 'teaching'
    case 'encouraging':
    case 'gentle-correction': return 'encouraging'
    case 'modeling': return 'reading'
    case 'proud': return 'proud'
    case 'celebrating': return 'celebrate'
    case 'surprised': return 'correct'
    default: return 'standing'
  }
}

/** Asset-based state animation, not live lip-sync or a video avatar. */
export function MissJulieCharacter({
  state = 'teaching',
  isSpeaking = false,
  poseSrcOverride,
  animationSrcOverride,
  enableFaceRig = false,
}: {
  state?: JulieVisualState
  isSpeaking?: boolean
  poseSrcOverride?: string
  animationSrcOverride?: string | null
  enableFaceRig?: boolean
}) {
  const reducedMotion = useReducedMotion()
  const poseKey = isSpeaking ? 'speaking' : poseForState(state)
  const pose = poseSrcOverride || talkoraAssets.julie[poseKey] || talkoraAssets.julie.standing
  const animationName = isSpeaking || state === 'speaking'
    ? 'speaking'
    : state === 'celebrating' || state === 'proud'
      ? 'celebrating'
      : state === 'listening' || state === 'curious'
        ? 'listening'
        : state === 'thinking'
          ? 'thinking'
          : state === 'modeling'
            ? 'pointing'
            : state === 'encouraging' || state === 'gentle-correction'
              ? 'encouraging'
              : 'idle'
  const animationSrc = reducedMotion
    ? null
    : animationSrcOverride === undefined
      ? `/miss-julie-animations/transparent/${animationName}.webm`
      : animationSrcOverride
  const [animationReady, setAnimationReady] = useState(false)
  const [rigVisible, setRigVisible] = useState(false)
  const rigAllowed = enableFaceRig && !reducedMotion && isSpeaking && pose === JULIE_SPEAKING_ASSET
  const showRig = rigAllowed && rigVisible
  const chipLabel = isSpeaking ? 'Speaking' : state === 'listening' ? 'Listening to you'
    : state === 'thinking' ? 'Thinking…'
    : state === 'celebrating' || state === 'proud' ? 'Celebrating!'
    : state === 'encouraging' || state === 'gentle-correction' ? 'Encouraging'
    : 'Miss Julie'

  useEffect(() => {
    setAnimationReady(false)
  }, [animationSrc])

  return (
    <div className="lesson-character-figure lesson-character-figure--julie" data-julie-state={isSpeaking ? 'speaking' : state}>
      <div className="lesson-character-aura" aria-hidden="true" />
      <div className="lesson-character-shadow" aria-hidden="true" />
      <AnimatePresence mode="sync" initial={false}>
        <motion.div
          key={pose}
          className={`lesson-julie-art${animationReady && !showRig ? ' has-transparent-animation' : ''}`}
          initial={reducedMotion ? { opacity: 1 } : { opacity: 0, x: 10, scale: .98 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -8, scale: .99 }}
          transition={{ duration: reducedMotion ? 0 : .25 }}
        >
          <motion.div
            animate={isSpeaking && !reducedMotion ? { y: [0, -3, 0] } : { y: 0 }}
            transition={{ duration: 1.1, repeat: isSpeaking && !reducedMotion ? Infinity : 0, ease: 'easeInOut' }}
          >
            <Image
              src={pose}
              alt={`Miss Julie ${chipLabel.toLowerCase()}`}
              width={440}
              height={580}
              priority={poseKey === 'welcome'}
              sizes="(max-width: 640px) 60vw, (max-width: 1024px) 36vw, 440px"
              className="lesson-julie-img"
              style={showRig ? { display: 'none' } : undefined}
            />
            {rigAllowed && <JulieFaceRig speaking={isSpeaking} onVisibleChange={setRigVisible} />}
            {animationSrc && !showRig ? <video
              key={animationSrc}
              className="lesson-julie-animation"
              src={animationSrc}
              autoPlay
              loop
              muted
              playsInline
              preload="auto"
              aria-hidden="true"
              onCanPlay={() => setAnimationReady(true)}
              onPlaying={() => setAnimationReady(true)}
              onError={() => setAnimationReady(false)}
            /> : null}
          </motion.div>
        </motion.div>
      </AnimatePresence>
      <div className="lesson-julie-state-chip" aria-live="polite">
        <span className="lesson-julie-state-dot" aria-hidden="true" />
        <span>{chipLabel}</span>
      </div>
    </div>
  )
}
