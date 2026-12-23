import { homePrompts } from '../curriculum/spoken-v2/my-home'
import { toyPrompts } from '../curriculum/spoken-v2/toys-and-play'
import intro from '../curriculum/spoken-v2/toys-intro.json'
import { classTwoPractice } from './class-two-practice'

export const homePractice = classTwoPractice({
  number: 2, title: 'my home', field: 'homePractice', prefix: 'home',
  prompts: homePrompts, accepted: true, duration: 80,
})

export const toysPractice = classTwoPractice({
  number: 3, title: 'toys and play', field: 'toysPractice', prefix: 'toys',
  prompts: toyPrompts, accepted: intro.accepted, duration: intro.durationSeconds,
})
