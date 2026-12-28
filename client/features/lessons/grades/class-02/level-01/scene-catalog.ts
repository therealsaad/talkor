import contract from '../../../../../../artifacts/class2-education-quality/g02-l01-contract-draft.json'
import { draftLessonFlow } from './activities'

export type Class2SceneEnvironment = {
  id: string
  label: string
  background: string
  status: 'generated-review-required'
  layers: readonly { id: string; depth: number; treatment: string }[]
  entrance: 'left' | 'right'
  exit: 'left' | 'right'
  camera: 'soft-pan' | 'parallax-drift'
}

export type Class2SceneDirectorCue = {
  destination: { x: number; y: number }
  entranceAnimation: 'arrive-from-left' | 'arrive-from-right' | 'stay-in-scene'
  gesture: 'greeting' | 'pointing' | 'explaining' | 'listening' | 'thinking' | 'encouraging' | 'celebration'
  objectAnimation: 'spotlight' | 'tilt-to-notice' | 'float-to-notice' | 'glow-to-notice'
  captionPlacement: 'opposite-character'
  audioReference: string
  audioReferences: string[]
  listeningState: 'voice-runtime-only'
  feedbackAnimation: 'server-verified-success-only'
  transition: 'crossfade-pan' | 'crossfade'
  reducedMotionAlternative: 'instant-position-and-fade'
}

/** Generated base plates remain subject to educator and art review. */
export const class2SceneEnvironments: Record<string, Class2SceneEnvironment> = {
  'holiday-trail': { id: 'holiday-trail', label: 'Holiday Memory Trail', background: '/lessons/class-02/level-01/backgrounds/holiday-trail.webp', status: 'generated-review-required', layers: [
    { id: 'painted-background', depth: .08, treatment: 'painted sky, hills and distant garden in one reviewed-draft plate' }, { id: 'atmosphere', depth: .3, treatment: 'soft light veil and camera drift' }, { id: 'teacher', depth: .62, treatment: 'Miss Julie on the path' }, { id: 'interactive-prop', depth: .82, treatment: 'keyboard-accessible scene hotspot' },
  ], entrance: 'right', exit: 'left', camera: 'parallax-drift' },
  'school-gate': { id: 'school-gate', label: 'School Gate', background: '/lessons/class-02/level-01/backgrounds/school-gate.webp', status: 'generated-review-required', layers: [
    { id: 'painted-background', depth: .08, treatment: 'school, gate, yard and path in one reviewed-draft plate' }, { id: 'atmosphere', depth: .3, treatment: 'soft morning light veil and camera drift' }, { id: 'teacher', depth: .62, treatment: 'Miss Julie on the path' }, { id: 'interactive-prop', depth: .82, treatment: 'keyboard-accessible gate hotspot' },
  ], entrance: 'left', exit: 'right', camera: 'soft-pan' },
  'word-grove': { id: 'word-grove', label: 'Word Discovery Grove', background: '/lessons/class-02/level-01/backgrounds/word-grove.webp', status: 'generated-review-required', layers: [
    { id: 'painted-background', depth: .08, treatment: 'grove, clearing and path in one reviewed-draft plate' }, { id: 'atmosphere', depth: .3, treatment: 'soft dappled light veil and camera drift' }, { id: 'teacher', depth: .62, treatment: 'Miss Julie in the clearing' }, { id: 'interactive-prop', depth: .82, treatment: 'keyboard-accessible word hotspot' },
  ], entrance: 'right', exit: 'left', camera: 'parallax-drift' },
  'listening-meadow': { id: 'listening-meadow', label: 'Listening Meadow', background: '/lessons/class-02/level-01/backgrounds/listening-meadow.webp', status: 'generated-review-required', layers: [
    { id: 'painted-background', depth: .08, treatment: 'open meadow, distant hills and flower borders in one reviewed-draft plate' }, { id: 'atmosphere', depth: .3, treatment: 'soft daylight veil and camera drift' }, { id: 'teacher', depth: .62, treatment: 'Miss Julie in the open meadow' }, { id: 'interactive-prop', depth: .82, treatment: 'keyboard-accessible listening hotspot' },
  ], entrance: 'left', exit: 'right', camera: 'soft-pan' },
  'story-bridge': { id: 'story-bridge', label: 'Story Bridge', background: '/lessons/class-02/level-01/backgrounds/story-bridge.webp', status: 'generated-review-required', layers: [
    { id: 'painted-background', depth: .08, treatment: 'bridge, stream, hills and path in one reviewed-draft plate' }, { id: 'atmosphere', depth: .3, treatment: 'soft afternoon light veil and camera drift' }, { id: 'teacher', depth: .62, treatment: 'Miss Julie by the bridge path' }, { id: 'interactive-prop', depth: .82, treatment: 'keyboard-accessible path hotspot' },
  ], entrance: 'right', exit: 'left', camera: 'soft-pan' },
  'home-garden': { id: 'home-garden', label: 'Home Garden', background: '/lessons/class-02/level-01/backgrounds/home-garden.webp', status: 'generated-review-required', layers: [
    { id: 'painted-background', depth: .08, treatment: 'home, garden and stepping-stone path in one reviewed-draft plate' }, { id: 'atmosphere', depth: .3, treatment: 'soft golden light veil and camera drift' }, { id: 'teacher', depth: .62, treatment: 'Miss Julie in the garden' }, { id: 'interactive-prop', depth: .82, treatment: 'keyboard-accessible home hotspot' },
  ], entrance: 'left', exit: 'right', camera: 'parallax-drift' },
}

const destinations = [
  { x: 19, y: 87 }, { x: 34, y: 85 }, { x: 76, y: 87 }, { x: 66, y: 77 }, { x: 47, y: 86 },
  { x: 25, y: 77 }, { x: 54, y: 86 }, { x: 72, y: 80 }, { x: 40, y: 85 }, { x: 80, y: 84 },
] as const

const objectCue = (object: string): Class2SceneDirectorCue['objectAnimation'] => {
  if (object === 'gate' || object === 'flag') return 'tilt-to-notice'
  if (object === 'bird' || object === 'path') return 'float-to-notice'
  if (object === 'flower' || object === 'home') return 'glow-to-notice'
  return 'spotlight'
}

const entersNewEnvironment = (index: number) =>
  index === 0 || draftLessonFlow[index - 1]?.environment !== draftLessonFlow[index]?.environment

/** Visual-only director data. It never grades answers or changes progress. */
export const class2TeachingScenes: (Class2SceneDirectorCue & {
  beatId: string; activityIds: string[]; environment: Class2SceneEnvironment; objects: string[]; status: string
})[] = draftLessonFlow.map((beat, index) => {
  const environment = class2SceneEnvironments[beat.environment]
  const entranceAnimation = entersNewEnvironment(index)
    ? environment.entrance === 'left' ? 'arrive-from-left' as const : 'arrive-from-right' as const
    : 'stay-in-scene' as const
  const gesture = beat.animation === 'welcome' ? 'greeting' as const
    : beat.animation === 'explaining' ? 'explaining' as const
      : beat.animation === 'listening' ? 'listening' as const
        : beat.animation === 'thinking' ? 'thinking' as const
          : beat.animation === 'encouraging' ? 'encouraging' as const
          : beat.animation === 'celebrating' ? 'encouraging' as const
            : beat.animation === 'dancing' || beat.animation === 'rhythm' ? 'explaining' as const
              : 'pointing' as const
  const audioReferences = beat.activityKeys.length
    ? beat.activityKeys.map(activityKey => `${activityKey}-narration-v1`)
    : contract.homework.map((_, homeworkIndex) => `class2-l01-v1-homework-${homeworkIndex + 1}-v1`)
  return {
    beatId: beat.id,
    activityIds: beat.activityKeys,
    environment,
    destination: destinations[index],
    entranceAnimation,
    gesture,
    objectAnimation: objectCue(beat.sceneObject),
    captionPlacement: 'opposite-character',
    audioReference: audioReferences[0],
    audioReferences,
    listeningState: 'voice-runtime-only',
    feedbackAnimation: 'server-verified-success-only',
    transition: environment.camera === 'parallax-drift' ? 'crossfade-pan' : 'crossfade',
    reducedMotionAlternative: 'instant-position-and-fade',
    objects: beat.objects,
    status: beat.status,
  }
})
