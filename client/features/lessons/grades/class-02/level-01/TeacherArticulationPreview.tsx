'use client'
import { useEffect, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import { VISEME_EVENT } from '@/services/progressive-support-audio'

// An explicit articulation aid, not a rigged face. The existing teacher
// video remains untouched until production mouth assets are available.
export function TeacherArticulationPreview({ speaking }: { speaking: boolean }) {
  const [id, setId] = useState<number | null>(null)
  const reducedMotion = useReducedMotion()
  useEffect(() => {
    const receive = (event: Event) => {
      const value = (event as CustomEvent<{ id: number | null }>).detail?.id
      setId(typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 21 ? value : null)
    }
    window.addEventListener(VISEME_EVENT, receive)
    return () => window.removeEventListener(VISEME_EVENT, receive)
  }, [])
  useEffect(() => { if (!speaking) setId(null) }, [speaking])
  if (!speaking || reducedMotion || id === null) return null
  const closed = id === 0 || id === 21
  const rounded = [7, 8, 10, 11].includes(id)
  const open = [1, 2, 3, 4, 9].includes(id)
  const rx = closed ? 21 : rounded ? 9 : 19
  const ry = closed ? 2 : rounded ? 12 : open ? 13 : 6
  return <div aria-hidden="true" data-teacher-viseme={id} style={{ position: 'absolute', right: 12, bottom: 12,
    borderRadius: 12, background: 'rgba(255,255,255,.92)', padding: '4px 8px', color: '#402b43',
    textAlign: 'center', fontSize: 10, pointerEvents: 'none' }}>
    <svg viewBox="0 0 56 36" width="48" height="32">
      <ellipse cx="28" cy="18" rx={rx} ry={ry} fill="#9a3755" />
      {!closed && <ellipse cx="28" cy="18" rx={Math.max(2, rx - 4)} ry={Math.max(2, ry - 3)} fill="#351c2c" />}
    </svg>
    <div>Speech shapes</div>
  </div>
}
