'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { gsap } from 'gsap'
import { MotionPathPlugin } from 'gsap/MotionPathPlugin'
import { Bird, DoorOpen, Flag, Flower2, House, Mail, Route, Luggage, type LucideIcon } from 'lucide-react'
import { MissJulieCharacter, type JulieVisualState } from '@/components/student/lesson/miss-julie-character'
import { draftLessonFlow } from './activities'
import { config } from './config'
import { class2TeachingProfile } from './teaching-profile'
import { class2AnimationClip } from './class2-animation-assets'
import { clampSceneX, directionBetween, type ScenePoint } from './scene-config'
import { class2TeachingScenes } from './scene-catalog'
import styles from './immersive-class2.module.css'

type VoiceHarnessRuntime = {
  status: string; error: string; online: boolean; characterState: JulieVisualState; teacherCaption: string; teacherCaptionLanguage: 'en-IN' | 'hi-IN' | 'mr-IN'
  start: () => void; stopRecording: () => void; interrupt: () => void; resumePendingAudio: () => void; replayTeacherAudio: () => void
}

const objectIcons: Record<string, LucideIcon> = {
  gate: DoorOpen, postcard: Mail, trunk: Luggage, bird: Bird,
  path: Route, flower: Flower2, flag: Flag, home: House,
}
gsap.registerPlugin(MotionPathPlugin)
const movementDuration = (from: ScenePoint, to: ScenePoint, width: number, height: number) => {
  const distance = Math.hypot(width * (to.x - from.x) / 100, height * (to.y - from.y) / 100)
  return Math.min(1.55, Math.max(.45, distance / 480))
}
const pathBetween = (startX: number, startY: number, endX: number, endY: number) => [
  { x: startX, y: startY },
  { x: startX + (endX - startX) * .52, y: startY + (endY - startY) * .52 - Math.min(14, Math.abs(endX - startX) * .018) },
  { x: endX, y: endY },
]
const bubbleLeftFor = (x: number) => x < 48 ? '54%' : '4%'
const bubbleBottomFor = (y: number) => `${Math.max(35, Math.min(58, 100 - y + 25))}%`

const visualStateForBeat = (animation: string): JulieVisualState => ({
  welcome: 'greeting', pointing: 'modeling', explaining: 'teaching', listening: 'listening',
  thinking: 'thinking', encouraging: 'encouraging', celebrating: 'encouraging', dancing: 'teaching', rhythm: 'teaching',
}[animation] as JulieVisualState || 'teaching')

function activeVoiceState(runtime?: VoiceHarnessRuntime): JulieVisualState | undefined {
  if (!runtime) return undefined
  if (runtime.status === 'listening' || runtime.status === 'processing' || runtime.status === 'connecting' || runtime.status === 'speaking') return runtime.characterState
  if (runtime.status === 'interrupted' || runtime.status === 'offline' || runtime.status === 'error') return 'encouraging'
  return undefined
}

export default function ImmersiveClass2Preview({ voiceHarness, initialMomentIndex = 0, onMomentChange, demoVisualState }: { voiceHarness?: VoiceHarnessRuntime; initialMomentIndex?: number; onMomentChange?: (index: number) => void; demoVisualState?: JulieVisualState }) {
  const [index, setIndex] = useState(initialMomentIndex)
  const [position, setPosition] = useState<ScenePoint>(class2TeachingScenes[initialMomentIndex].destination)
  const [facing, setFacing] = useState<'left' | 'right'>('right')
  const [julieState, setJulieState] = useState<JulieVisualState>('greeting')
  const [positioning, setPositioning] = useState(false)
  const reducedMotion = useReducedMotion()
  const worldRef = useRef<HTMLElement>(null)
  const julieRef = useRef<HTMLDivElement>(null)
  const julieRigRef = useRef<HTMLDivElement>(null)
  const bubbleRef = useRef<HTMLDivElement>(null)
  const hotspotRef = useRef<HTMLButtonElement>(null)
  const sceneLayersRef = useRef<HTMLDivElement>(null)
  const enteredRef = useRef(false)
  const positionRef = useRef<ScenePoint>(class2TeachingScenes[initialMomentIndex].destination)
  const movementTimelineRef = useRef<gsap.core.Timeline | null>(null)
  const breathingTimelineRef = useRef<gsap.core.Timeline | null>(null)
  const sceneTimelineRef = useRef<gsap.core.Tween | null>(null)
  const hotspotTimelineRef = useRef<gsap.core.Timeline | null>(null)
  const moment = draftLessonFlow[index]
  const scene = class2TeachingScenes[index]
  const blocked = moment.status === 'blocked-unreviewed'
  const progress = useMemo(() => `${index + 1} of ${draftLessonFlow.length}`, [index])
  const runtimeState = activeVoiceState(voiceHarness)
  const visibleJulieState = runtimeState || demoVisualState || (positioning ? 'teaching' : julieState)
  const julieClip = class2AnimationClip(visibleJulieState, facing)

  const leftFor = useCallback((x: number) => {
    const stage = worldRef.current
    const character = julieRef.current
    if (!stage || !character) return 0
    return Math.max(8, Math.min(stage.clientWidth - character.offsetWidth - 8, stage.clientWidth * clampSceneX(x, 4, 94) / 100))
  }, [])

  const bottomFor = useCallback((y: number) => {
    const stage = worldRef.current
    const character = julieRef.current
    if (!stage || !character) return 0
    const ground = stage.clientHeight * (1 - Math.min(94, Math.max(52, y)) / 100)
    return Math.max(8, Math.min(stage.clientHeight - character.offsetHeight * .32, ground))
  }, [])

  const goTo = useCallback((
    destination: ScenePoint,
    finalState: JulieVisualState = 'modeling',
    scenePassage?: { exitTo: 'left' | 'right'; enterFrom: 'left' | 'right' },
  ) => {
    const character = julieRef.current
    const rig = julieRigRef.current
    const bubble = bubbleRef.current
    const next = { x: clampSceneX(destination.x, 4, 94), y: Math.min(94, Math.max(52, destination.y)) }
    const stage = worldRef.current
    const renderedX = character ? Number(gsap.getProperty(character, 'x')) : Number.NaN
    const renderedY = character ? Number(gsap.getProperty(character, 'y')) : Number.NaN
    const targetX = leftFor(next.x)
    const targetY = -bottomFor(next.y)
    const actualFrom = stage && character && Number.isFinite(renderedX) && Number.isFinite(renderedY)
      ? {
        x: Math.max(0, Math.min(100, renderedX / stage.clientWidth * 100)),
        y: Math.max(0, Math.min(100, 100 + renderedY / stage.clientHeight * 100)),
      }
      : positionRef.current
    const direction = scenePassage
      ? scenePassage.exitTo
      : stage && character && Number.isFinite(renderedX)
        ? leftFor(next.x) < renderedX ? 'left' : 'right'
        : directionBetween(actualFrom.x, next.x)
    setFacing(direction)
    movementTimelineRef.current?.kill()
    if (!character) { positionRef.current = next; setPosition(next); setJulieState(finalState); return }
    if (reducedMotion) {
      gsap.set(character, { x: leftFor(next.x), y: -bottomFor(next.y) })
      if (rig) gsap.set(rig, { y: 0 })
      if (bubble) gsap.set(bubble, { left: bubbleLeftFor(next.x), bottom: bubbleBottomFor(next.y) })
      positionRef.current = next; setPosition(next); setPositioning(false); setJulieState(finalState)
      return
    }

    // MotionPathPlugin cannot measure a path with zero length. Keep hotspot
    // activation safe when Julie is already standing at that destination.
    if (!scenePassage && Number.isFinite(renderedX) && Number.isFinite(renderedY)
      && Math.hypot(targetX - renderedX, targetY - renderedY) < 1) {
      gsap.set(character, { x: targetX, y: targetY })
      if (rig) gsap.set(rig, { y: 0 })
      if (bubble) gsap.set(bubble, { left: bubbleLeftFor(next.x), bottom: bubbleBottomFor(next.y) })
      positionRef.current = next; setPosition(next); setPositioning(false); setJulieState(finalState)
      return
    }

    // There is no walking loop. This is a short, named positioning glide with one gentle body settle.
    setPositioning(true)
    const duration = movementDuration(actualFrom, next, stage?.clientWidth || 0, stage?.clientHeight || 0)
    const timeline = gsap.timeline({ onComplete: () => {
      positionRef.current = next
      setPosition(next)
      setPositioning(false)
      setJulieState(finalState)
    } })
    if (scenePassage) {
      const outside = scenePassage.exitTo === 'left'
        ? -character.offsetWidth - 20
        : (stage?.clientWidth || 0) + 20
      const entry = scenePassage.enterFrom === 'left'
        ? -character.offsetWidth - 20
        : (stage?.clientWidth || 0) + 20
      const entranceDuration = Math.min(1.55, Math.max(.45, Math.hypot(targetX - entry, targetY + bottomFor(next.y)) / 480))
      const exitDuration = .3
      timeline.to(character, { x: outside, duration: exitDuration, ease: 'power2.in', overwrite: true }, 0)
      timeline.add(() => setFacing(scenePassage.enterFrom === 'left' ? 'right' : 'left'), exitDuration)
      timeline.set(character, { x: entry, y: targetY }, exitDuration + .01)
      timeline.to(character, { motionPath: { path: pathBetween(entry, targetY, targetX, targetY), curviness: .18 }, duration: entranceDuration, ease: 'power2.out' }, exitDuration + .02)
      if (rig) timeline.to(rig, { y: -3, duration: entranceDuration * .4, ease: 'sine.out' }, exitDuration + .02)
        .to(rig, { y: 0, duration: entranceDuration * .6, ease: 'sine.in' }, exitDuration + .02 + entranceDuration * .4)
      if (bubble) timeline.to(bubble, { left: bubbleLeftFor(next.x), bottom: bubbleBottomFor(next.y), duration: entranceDuration * .75, ease: 'power2.out' }, exitDuration + .02)
    } else {
      const currentX = Number(gsap.getProperty(character, 'x'))
      const currentY = Number(gsap.getProperty(character, 'y'))
      const startX = Number.isFinite(currentX) ? currentX : leftFor(positionRef.current.x)
      const startY = Number.isFinite(currentY) ? currentY : -bottomFor(positionRef.current.y)
      timeline.to(character, { motionPath: { path: pathBetween(startX, startY, targetX, targetY), curviness: .18 }, duration, ease: 'power2.inOut', overwrite: true }, 0)
      if (rig) timeline.to(rig, { y: -3, duration: duration * .42, ease: 'sine.out' }, 0).to(rig, { y: 0, duration: duration * .58, ease: 'sine.in' }, duration * .42)
      if (bubble) timeline.to(bubble, { left: bubbleLeftFor(next.x), bottom: bubbleBottomFor(next.y), duration, ease: 'power2.inOut', overwrite: true }, 0)
    }
    movementTimelineRef.current = timeline
  }, [bottomFor, leftFor, reducedMotion])

  useEffect(() => {
    const character = julieRef.current
    const rig = julieRigRef.current
    const bubble = bubbleRef.current
    const stage = worldRef.current
    if (!character || !stage) return
    const destination = class2TeachingScenes[initialMomentIndex].destination
    if (enteredRef.current) {
      gsap.set(character, { x: leftFor(positionRef.current.x), y: -bottomFor(positionRef.current.y) })
    } else {
    const startX = leftFor(destination.x)
    const startBottom = bottomFor(destination.y)
    const fromRight = class2TeachingScenes[0].environment.entrance === 'right'
    const outsideLeft = -character.offsetWidth - 20
    const outsideRight = stage.clientWidth + 20
    const enterDirection = fromRight ? 'left' : 'right'
    setFacing(enterDirection)
    if (bubble) gsap.set(bubble, { left: bubbleLeftFor(destination.x), bottom: bubbleBottomFor(destination.y) })
    if (reducedMotion) {
      gsap.set(character, { x: startX, y: -startBottom })
      if (rig) gsap.set(rig, { y: 0 })
      positionRef.current = destination
      setPosition(destination)
      setJulieState('greeting')
      enteredRef.current = true
    } else {
      gsap.set(character, { x: fromRight ? outsideRight : outsideLeft, y: -startBottom })
      movementTimelineRef.current?.kill()
      movementTimelineRef.current = gsap.timeline({ onComplete: () => {
        positionRef.current = destination
        setPosition(destination)
        setJulieState('greeting')
        enteredRef.current = true
      } }).to(character, {
        motionPath: { path: pathBetween(fromRight ? outsideRight : outsideLeft, -startBottom, startX, -startBottom), curviness: .18 },
        duration: .9, ease: 'power2.out',
      })
    }
    }
    let observedWidth = stage.clientWidth
    let observedHeight = stage.clientHeight
    const resize = new ResizeObserver(() => {
      if (stage.clientWidth === observedWidth && stage.clientHeight === observedHeight) return
      observedWidth = stage.clientWidth; observedHeight = stage.clientHeight
      movementTimelineRef.current?.kill()
      setPositioning(false)
      if (!enteredRef.current) {
        // A viewport change can interrupt the first entrance glide. Finish the
        // entrance in the new layout so Julie does not remain in an in-between
        // pose with the entrance state still active.
        gsap.set(character, { x: leftFor(destination.x), y: -bottomFor(destination.y) })
        positionRef.current = destination
        setPosition(destination)
        setJulieState('greeting')
        enteredRef.current = true
        if (bubble) gsap.set(bubble, { left: bubbleLeftFor(destination.x), bottom: bubbleBottomFor(destination.y) })
        return
      }
      enteredRef.current = true
      gsap.set(character, { x: leftFor(positionRef.current.x), y: -bottomFor(positionRef.current.y) })
      if (bubble) gsap.set(bubble, { left: bubbleLeftFor(positionRef.current.x), bottom: bubbleBottomFor(positionRef.current.y) })
    })
    resize.observe(stage)
    return () => { resize.disconnect(); movementTimelineRef.current?.kill(); breathingTimelineRef.current?.kill(); gsap.killTweensOf(character); if (rig) gsap.killTweensOf(rig) }
  }, [bottomFor, leftFor, reducedMotion])

  useEffect(() => {
    const rig = julieRigRef.current
    breathingTimelineRef.current?.kill()
    if (!rig || reducedMotion || ['positioning', 'listening', 'thinking', 'speaking'].includes(visibleJulieState)) return
    gsap.set(rig, { transformOrigin: '50% 100%', scaleY: 1 })
    const timeline = gsap.timeline({ repeat: -1, yoyo: true })
    timeline.to(rig, { scaleY: 1.012, duration: 1.8, ease: 'sine.inOut' })
    breathingTimelineRef.current = timeline
    return () => { timeline.kill() }
  }, [reducedMotion, visibleJulieState])

  useEffect(() => {
    const nextScene = class2TeachingScenes[(index + 1) % class2TeachingScenes.length]
    const image = new Image()
    image.decoding = 'async'
    image.src = nextScene.environment.background
    return () => { image.onload = null; image.onerror = null }
  }, [index])

  useEffect(() => {
    const hotspot = hotspotRef.current
    hotspotTimelineRef.current?.kill()
    if (!hotspot || reducedMotion) return
    const timeline = gsap.timeline()
    const animation = scene.objectAnimation
    if (animation === 'tilt-to-notice') timeline.fromTo(hotspot, { rotate: -4, scale: .96 }, { rotate: 3, scale: 1.04, duration: .24, repeat: 1, yoyo: true, ease: 'sine.inOut' })
    else if (animation === 'float-to-notice') timeline.fromTo(hotspot, { y: 5, scale: .96 }, { y: -7, scale: 1.04, duration: .3, repeat: 1, yoyo: true, ease: 'sine.inOut' })
    else if (animation === 'glow-to-notice') timeline.fromTo(hotspot, { scale: .94, filter: 'drop-shadow(0 0 0 rgba(255,220,120,0))' }, { scale: 1.05, filter: 'drop-shadow(0 0 18px rgba(255,220,120,.9))', duration: .28, repeat: 1, yoyo: true, ease: 'sine.inOut' })
    else timeline.fromTo(hotspot, { scale: .92 }, { scale: 1.06, duration: .24, repeat: 1, yoyo: true, ease: 'sine.inOut' })
    hotspotTimelineRef.current = timeline
    return () => { timeline.kill() }
  }, [index, reducedMotion, scene.objectAnimation])

  useEffect(() => () => {
    movementTimelineRef.current?.kill()
    breathingTimelineRef.current?.kill()
    sceneTimelineRef.current?.kill()
    hotspotTimelineRef.current?.kill()
  }, [])

  const moveParallax = (event: PointerEvent<HTMLElement>) => {
    if (reducedMotion || event.pointerType === 'touch') return
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = (event.clientX - bounds.left) / bounds.width - .5
    const y = (event.clientY - bounds.top) / bounds.height - .5
    sceneLayersRef.current?.style.setProperty('--scene-pan-x', `${x * -7}px`)
    sceneLayersRef.current?.style.setProperty('--scene-pan-y', `${y * -4}px`)
  }

  const selectMoment = (nextIndex: number) => {
    const safeIndex = (nextIndex + draftLessonFlow.length) % draftLessonFlow.length
    const nextMoment = draftLessonFlow[safeIndex]
    const nextScene = class2TeachingScenes[safeIndex]
    sceneTimelineRef.current?.kill()
    if (sceneLayersRef.current && safeIndex !== index && !reducedMotion) {
      const direction = safeIndex > index ? 1 : -1
      sceneTimelineRef.current = gsap.fromTo(sceneLayersRef.current, { x: direction * 18, autoAlpha: .75 }, { x: 0, autoAlpha: 1, duration: .4, ease: 'power2.out', overwrite: true })
    }
    const scenePassage = nextScene.environment.id !== scene.environment.id
      ? { exitTo: scene.environment.exit, enterFrom: nextScene.environment.entrance }
      : undefined
    setIndex(safeIndex)
    onMomentChange?.(safeIndex)
    goTo(nextScene.destination, visualStateForBeat(nextMoment.animation), scenePassage)
  }

  const JulieIcon = objectIcons[moment.sceneObject] || Mail

  return <main className={styles.preview} aria-label="Class 2 lesson design preview">
    <header className={styles.header}>
      <div className={styles.brand}><span className={styles.brandMark} aria-hidden="true">✿</span><span>Talkora <small>TEACHER PREVIEW</small></span></div>
      <div className={styles.draftPill}><span aria-hidden="true">●</span> DRAFT · NOT PLAYABLE</div>
      <div className={styles.grade}>{config.gradeLabel}<span>LEVEL 01</span></div>
    </header>

    <section ref={worldRef} className={styles.world} data-environment={scene.environment.id} data-scene-index={index} onPointerMove={moveParallax} aria-label={`${scene.environment.label}, generated scene concept artwork pending review`}>
      <div ref={sceneLayersRef} className={styles.environmentLayers} data-environment={scene.environment.id} aria-hidden="true">
        <AnimatePresence initial={false} mode="sync">
          <motion.div
            key={scene.environment.background}
            className={styles.sceneArtwork}
            data-scene-artwork=""
            style={{ backgroundImage: `linear-gradient(180deg, rgba(22,54,63,.04), rgba(22,54,63,.02) 45%, rgba(22,54,63,.16)), url("${scene.environment.background}")` }}
            initial={reducedMotion ? false : { opacity: .4 }}
            animate={{ opacity: 1 }}
            exit={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : .46, ease: 'easeOut' }}
          />
        </AnimatePresence>
        <div className={styles.sceneAtmosphere} />
        <div className={styles.foregroundDepth} />
        <div className={styles.environmentLabel}>{scene.environment.label} · GENERATED CONCEPT ART</div>
      </div>

      <div className={styles.worldTitle}><p>A little story begins</p><h1>{config.title}</h1><span>Provisional lesson · educator review pending</span></div>

      <button ref={hotspotRef} className={`${styles.sceneObject} ${styles[moment.sceneObject]}`} type="button" aria-label={`Move Miss Julie to ${moment.objects[0]} for ${moment.title}`} onClick={() => goTo(scene.destination, visualStateForBeat(moment.animation))}>
        <JulieIcon size={46} strokeWidth={2.1} aria-hidden="true" />
        <small>{moment.objects[0]}</small>
      </button>

      <div ref={julieRef} className={styles.julieWrap} data-positioning={positioning ? 'true' : 'false'} data-julie-motion={visibleJulieState} data-julie-x={position.x} data-julie-y={position.y}>
        <div ref={julieRigRef} className={styles.julieRig} data-facing={facing} style={{ transform: `scaleX(${facing === 'left' ? -1 : 1})` }}>
          <MissJulieCharacter state={visibleJulieState} poseSrcOverride={julieClip?.pose} animationSrcOverride={reducedMotion ? null : julieClip?.src} />
        </div>
      </div>

      <div ref={bubbleRef} className={styles.speechBubble} style={{ left: bubbleLeftFor(position.x), bottom: bubbleBottomFor(position.y), '--caption-left': bubbleLeftFor(position.x), '--caption-bottom': bubbleBottomFor(position.y) } as CSSProperties} role="group" aria-label="Caption for Miss Julie">
        <span className={styles.captionLabel}>{voiceHarness?.teacherCaption ? 'MISS JULIE · LIVE CAPTION' : 'CAPTION · DRAFT SCRIPT'}</span>
        <AnimatePresence mode="wait" initial={false}><motion.p key={voiceHarness?.teacherCaption || moment.id} lang={(voiceHarness?.teacherCaptionLanguage || 'en-IN').startsWith('hi') ? 'hi' : (voiceHarness?.teacherCaptionLanguage || 'en-IN').startsWith('mr') ? 'mr' : 'en'} aria-live="polite" initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -4 }} transition={{ duration: reducedMotion ? 0 : .18 }}>{voiceHarness?.teacherCaption || moment.dialogue}</motion.p></AnimatePresence>
      </div>

      {voiceHarness ? <div className={styles.voiceControls} aria-label="Local authenticated voice harness">
        <span className={styles.voiceStatus} aria-live="polite">{voiceHarness.online ? voiceHarness.status : 'offline'}{voiceHarness.error ? ` · ${voiceHarness.error}` : ''}</span>
        {voiceHarness.status === 'listening' ? <button type="button" onClick={voiceHarness.stopRecording}>Finish speaking</button> : <button type="button" onClick={voiceHarness.start} disabled={!voiceHarness.online || voiceHarness.status === 'processing' || voiceHarness.status === 'connecting'}>{voiceHarness.status === 'error' || voiceHarness.status === 'offline' ? 'Try again' : 'Speak to Miss Julie'}</button>}
        {voiceHarness.status === 'speaking' ? <button type="button" onClick={voiceHarness.interrupt}>Stop reply</button> : null}
        <button type="button" onClick={voiceHarness.replayTeacherAudio}>Replay reply</button>
        <button type="button" onClick={voiceHarness.resumePendingAudio}>Resume pending reply</button>
      </div> : null}

      <div className={styles.sceneLabel} aria-live="polite">
        <div className={styles.phase}>{moment.phase}</div>
        <AnimatePresence mode="wait" initial={false}><motion.div key={moment.id} className={styles.moment} initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -8 }} transition={{ duration: reducedMotion ? 0 : .2 }}><h2>{moment.title}</h2><p>{moment.objective}</p></motion.div></AnimatePresence>
        <p className={styles.locked}>{blocked ? 'Preview only · requires reviewed content and authorized activity' : 'Concept preview · not approved curriculum'}</p>
      </div>

      <nav className={styles.controls} aria-label="Lesson concept moments">
        <button type="button" className={styles.arrow} onClick={() => selectMoment(index - 1)} aria-label="Previous moment">‹</button>
        <div className={styles.dots} role="group" aria-label={`Moment ${progress}`}>{draftLessonFlow.map((item, itemIndex) => <button key={item.id} type="button" aria-label={`${item.phase}: ${item.title}`} aria-pressed={itemIndex === index} className={`${styles.dot} ${itemIndex === index ? styles.activeDot : ''}`} onClick={() => selectMoment(itemIndex)} />)}</div>
        <span className={styles.counter}>{progress}</span>
        <button type="button" className={styles.arrow} onClick={() => selectMoment(index + 1)} aria-label="Next moment">›</button>
      </nav>
      <div className={styles.support}><JulieIcon size={18} aria-hidden="true" /><span>Scene focus · {moment.sceneObject}</span></div>
      <span className={styles.movementStatus} aria-live="polite">{positioning ? 'Miss Julie is moving to the next spot' : visibleJulieState === 'listening' ? 'Miss Julie is listening' : visibleJulieState === 'thinking' ? 'Miss Julie is thinking' : visibleJulieState === 'speaking' ? 'Miss Julie is speaking' : 'Miss Julie is ready'}</span>
    </section>

    <footer className={styles.footer}>
      <span className={styles.previewNote}>{voiceHarness ? 'Local harness only · mic audio goes to the configured local backend.' : 'Nothing is recorded, graded, sent to AI, or saved in this preview.'}</span>
      <span className={styles.supportLine}>Teaching profile: {class2TeachingProfile.reviewStatus} · Hindi / Marathi support planned</span>
    </footer>
  </main>
}
