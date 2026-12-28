import type { JulieVisualState } from '@/components/student/lesson/miss-julie-character'

export type ScenePoint = { x: number; y: number }
export type SceneHotspot = {
  id: 'gate' | 'postcard' | 'trunk' | 'bird' | 'flower' | 'home'
  label: string
  destination: ScenePoint
  phaseIndex: number
}

/** Visual-only draft scene contract. Hotspots never create learning evidence. */
export const class2GardenScene = {
  id: 'class2-garden-draft',
  layers: [
    { id: 'sky', depth: 0.08, asset: null },
    { id: 'distant-hills', depth: 0.2, asset: null },
    { id: 'garden', depth: 0.32, asset: null },
    { id: 'path', depth: 0.58, asset: null },
    { id: 'foreground', depth: 0.82, asset: null },
  ],
  character: { initial: { x: 50, y: 88 }, minX: 8, maxX: 82, scale: 1, facing: 'student' as const },
  transitionMs: 720,
  hotspots: [
    { id: 'gate', label: 'Garden gate', destination: { x: 19, y: 87 }, phaseIndex: 0 },
    { id: 'postcard', label: 'Postcard', destination: { x: 34, y: 85 }, phaseIndex: 1 },
    { id: 'trunk', label: 'Travel trunk', destination: { x: 76, y: 87 }, phaseIndex: 2 },
    { id: 'bird', label: 'Garden bird', destination: { x: 66, y: 77 }, phaseIndex: 3 },
    { id: 'flower', label: 'Garden flower', destination: { x: 47, y: 87 }, phaseIndex: 5 },
    { id: 'home', label: 'Garden home marker', destination: { x: 80, y: 84 }, phaseIndex: 7 },
  ] satisfies SceneHotspot[],
  characterState: {
    arrive: 'greeting', notice: 'modeling', model: 'modeling', listen: 'listening',
    try: 'encouraging', adapt: 'thinking', assess: 'modeling', save: 'greeting',
  } satisfies Record<string, JulieVisualState>,
} as const

export function clampSceneX(value: number, min = 8, max = 82): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : 50))
}

export function directionBetween(from: number, to: number): 'left' | 'right' {
  return to < from ? 'left' : 'right'
}
