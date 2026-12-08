import { vowelsVolume } from './g01-v01'
import { twoLetterWordsVolume } from './g01-v02'
import type { Class1VolumeDefinition, Class1VolumeStudentActivity } from './types'

export const class1Volumes: readonly Class1VolumeDefinition[] = [vowelsVolume, twoLetterWordsVolume]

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
  const base: Class1VolumeStudentActivity = {
    id: activity.id,
    order: activity.order,
    type: activity.type,
    title: activity.title,
    prompt: activity.prompt,
    instruction: activity.instruction,
    required: activity.required !== false,
  }
  if ('spokenPrompt' in activity && activity.spokenPrompt) {
    base.spokenPrompt = activity.spokenPrompt
  }
  if (activity.type === 'MCQ') {
    base.choices = [...activity.choices]
  } else if (activity.type === 'LISTENING_CHOICE' || activity.type === 'MISSING_LETTER' || activity.type === 'SENTENCE_COMPLETION') {
    base.choices = activity.choices.map((item) => ({ id: item.id, label: item.label }))
    if (activity.type === 'MISSING_LETTER') base.pattern = activity.pattern
    if (activity.type === 'SENTENCE_COMPLETION') base.sentenceParts = [activity.sentenceParts[0], activity.sentenceParts[1]]
  } else if (activity.type === 'LETTER_ORDER') {
    base.letters = [...activity.letters]
  } else if (activity.type === 'MULTIPLE_SELECT') {
    base.choices = activity.choices.map((item) => ({ id: item.id, label: item.label }))
  } else if (activity.type === 'MATCHING') {
    base.matchingLefts = activity.pairs.map((pair) => pair.left)
    base.matchingRights = [...activity.pairs].reverse().map((pair) => pair.right)
  } else if (activity.type === 'SPEAK_PROMPT') {
    base.phrase = activity.phrase
  } else if (activity.type === 'SEQUENTIAL_SPEAK') {
    base.phrases = [...activity.phrases]
  }
  return base
}
