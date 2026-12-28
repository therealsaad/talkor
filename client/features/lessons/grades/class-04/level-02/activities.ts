import type { LevelActivity, SuggestedActivity } from '../../../types'

// Student activities remain unavailable until the introduction and release are approved.
export const activities: LevelActivity[] = []
export const suggestedActivities: SuggestedActivity[] = [
  { label: 'Learn market words', mode: 'listen-and-answer', educatorNote: 'Name people, money, quantities and produce.' },
  { label: 'Use wh-questions', mode: 'sentence-builder', educatorNote: 'Ask prices and request half a kilo.' },
  { label: 'Perform a market role-play', mode: 'role-play', educatorNote: 'Ask three questions and buy two items independently.' },
  { label: 'Review and unit check', mode: 'listen-and-answer', educatorNote: 'Check P, T, K and plural endings. Ask a new price question.' },
]
