import type { JulieVisualState } from '@/components/student/lesson/miss-julie-character'

const root = '/lessons/class-02/level-01/character/alpha/'
const still = '/miss-julie/'
export type Class2ClipSpec = { src: string | null; fallback: string | null; pose: string }

const clips: Partial<Record<JulieVisualState, Class2ClipSpec>> = {
  greeting: { src: null, fallback: null, pose: `${still}waving.webp` },
  speaking: { src: `${root}speaking.webm`, fallback: null, pose: `${still}speaking.webp` },
  listening: { src: `${root}listening.webm`, fallback: null, pose: `${still}listening.webp` },
  thinking: { src: `${root}thinking.webm`, fallback: null, pose: `${still}thinking.webp` },
  teaching: { src: null, fallback: null, pose: `${still}teaching.webp` },
  encouraging: { src: `${root}encouraging.webm`, fallback: null, pose: `${still}encouraging.webp` },
  'gentle-correction': { src: `${root}encouraging.webm`, fallback: null, pose: `${still}encouraging.webp` },
  curious: { src: `${root}listening.webm`, fallback: null, pose: `${still}listening.webp` },
  modeling: { src: `${root}pointing.webm`, fallback: null, pose: `${still}modeling.webp` },
  celebrating: { src: `${root}celebrating.webm`, fallback: null, pose: `${still}celebrating.webp` },
  proud: { src: `${root}celebrating.webm`, fallback: null, pose: `${still}proud.webp` },
}

/**
 * These locally keyed VP9 clips are derived from the green-screen originals.
 * No walking, wave, dance, or rhythmic loop exists; those states use approved
 * still poses and the explicitly named GSAP positioning fallback.
 */
export function class2AnimationClip(state: JulieVisualState, facing: 'left' | 'right'): Class2ClipSpec | undefined {
  const clip = clips[state]
  if (state === 'modeling' && facing === 'left' && clip) return { ...clip, pose: `${still}modeling.webp` }
  return clip
}
