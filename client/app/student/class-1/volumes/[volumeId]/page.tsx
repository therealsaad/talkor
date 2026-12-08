'use client'

import { useParams } from 'next/navigation'

import { Class1VolumePlayer } from '@/features/class1-volumes/class1-volume-player'

export default function Class1VolumePage() {
  const params = useParams()
  const volumeId = typeof params.volumeId === 'string' ? params.volumeId : ''

  if (!volumeId) return null
  return <Class1VolumePlayer key={volumeId} volumeId={volumeId} />
}
