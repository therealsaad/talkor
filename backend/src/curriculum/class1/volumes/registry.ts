import { vowelsVolume } from './g01-v01'
import type { Class1VolumeDefinition, Class1VolumeStudentActivity } from './types'

export const class1Volumes: readonly Class1VolumeDefinition[] = [vowelsVolume]

export function getPublishedClass1Volumes(): Class1VolumeDefinition[] {
  return class1Volumes
    .filter((volume) => volume.status === 'published')
    .slice()
    .sort((left, right) => left.order - right.order)
}

export function findClass1Volume(volumeId: string): Class1VolumeDefinition | undefined {
  return getPublishedClass1Volumes().find((volume) => volume.id === volumeId)
}

export function toStudentActivity(
  volume: Class1VolumeDefinition,
  activity: Class1VolumeDefinition['activities'][number],
): Class1VolumeStudentActivity {
  return {
    id: activity.id,
    order: activity.order,
    type: activity.type,
    title: activity.title,
    prompt: activity.prompt,
    ...(activity.type === 'MCQ' ? { choices: [...activity.choices] } : { phrase: activity.phrase }),
    required: activity.required !== false,
  }
}
