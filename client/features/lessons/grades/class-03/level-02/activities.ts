import type { LevelActivity, SuggestedActivity } from '../../../types'

export const MY_FAMILY_HOME_UNIT_PLAN = {
  id: 'g03-l02',
  title: 'My Family and Home',
  term: 1,
  sessionMinutes: 10,
  vocabularyCards: [
    { word: 'family', pronunciation: 'fam-uh-lee', meaning: 'A family is a group of people who care for one another.', example: 'My family eats dinner together.' },
    { word: 'mother', pronunciation: 'muh-thur', meaning: 'Your mother is a parent in your family.', example: 'My mother reads with me.' },
    { word: 'father', pronunciation: 'fah-thur', meaning: 'Your father is a parent in your family.', example: 'My father helps me water the plants.' },
    { word: 'sister', pronunciation: 'sis-tur', meaning: 'A sister is a girl or woman who has the same parent or parents as you.', example: 'My sister and I play a game.' },
    { word: 'brother', pronunciation: 'bruh-thur', meaning: 'A brother is a boy or man who has the same parent or parents as you.', example: 'My brother likes to draw.' },
    { word: 'grandmother', pronunciation: 'grand-muh-thur', meaning: 'Your grandmother is the mother of one of your parents.', example: 'My grandmother tells me a story.' },
    { word: 'grandfather', pronunciation: 'grand-fah-thur', meaning: 'Your grandfather is the father of one of your parents.', example: 'My grandfather grows flowers.' },
    { word: 'cousin', pronunciation: 'kuh-zin', meaning: 'A cousin is a child of your aunt or uncle.', example: 'My cousin visits us.' },
    { word: 'home', pronunciation: 'hohm', meaning: 'Home is the place where you live and feel at home.', example: 'I help to keep my home tidy.' },
    { word: 'room', pronunciation: 'room', meaning: 'A room is one part of a home.', example: 'There is a table in the room.' },
    { word: 'kitchen', pronunciation: 'kich-in', meaning: 'A kitchen is a room where people prepare food.', example: 'We make a snack in the kitchen.' },
    { word: 'bedroom', pronunciation: 'bed-room', meaning: 'A bedroom is a room where someone sleeps.', example: 'My book is in the bedroom.' },
    { word: 'garden', pronunciation: 'gar-dn', meaning: 'A garden is a place where plants and flowers can grow.', example: 'We see flowers in the garden.' },
  ],
  sentencePatterns: [
    { label: 'Family member', pattern: 'This is my ___.', example: 'This is my sister.' },
    { label: 'People at home', pattern: 'I live with my ___.', example: 'I live with my family.' },
    { label: 'Family activity', pattern: 'My family and I ___.', example: 'My family and I play a game.' },
    { label: 'Rooms', pattern: 'There is a ___ in my home.', example: 'There is a kitchen in my home.' },
    { label: 'Where things are', pattern: 'The ___ is in the ___.', example: 'The book is in the bedroom.' },
  ],
  rolePlayPrompts: [
    { label: 'Meet my family', question: 'Tell me about one family member. You may make up a family.', frame: 'This is my cousin. We like to draw.' },
    { label: 'A family activity', question: 'What is one kind thing a family can do together?', frame: 'My family and I read a story.' },
    { label: 'Show a room', question: 'Show a friend one room in an imaginary home. What is in it?', frame: 'There is a table in the kitchen.' },
    { label: 'Find a place', question: 'Where might you find a bed or a pillow?', frame: 'The bed is in the bedroom.' },
    { label: 'At home', question: 'What can you do to help keep a home tidy?', frame: 'I put my book in the room.' },
    { label: 'Garden visit', question: 'What might you see or do in a garden?', frame: 'I see flowers in the garden.' },
    { label: 'Guest role-play', question: 'A friend visits your pretend home. Welcome them and show them a room.', frame: 'Welcome! This is the living room.' },
  ],
  review: 'Say five family or home words. Then choose two sentence patterns and describe an imaginary home.',
  unitCheck: {
    task: 'Use five family and home words in three simple sentences.',
    successCriteria: 'The supported evaluator checks for the taught vocabulary and sentence evidence. Accent and acoustic pronunciation are not scored.',
    retry: 'If a word or sentence is unclear, Miss Julie models it and invites another spoken try.',
  },
  privacyNote: 'Children may use an imaginary family and home. Never ask for a full address or private family details.',
} as const

const draftActivities: LevelActivity[] = [
  {
    id: 'g03-l02-learn-family-home-words',
    type: 'listen-and-find',
    prompt: 'Learn the family and home words one at a time. Listen to Miss Julie, see each word and meaning, then say it before moving on.',
    successCriteria: 'The next vocabulary word opens only after the current word has been heard and attempted.',
    difficulty: 1,
    approved: false,
  },
  {
    id: 'g03-l02-use-family-home-sentences',
    type: 'sentence-builder',
    prompt: 'Practise the five sentence patterns with family and home words. Listen to each example, then say your own sentence.',
    successCriteria: 'The learner communicates a sentence using the current pattern; a model and retry remain available.',
    difficulty: 1,
    approved: false,
  },
  {
    id: 'g03-l02-perform-family-home-roleplay',
    type: 'role-play',
    prompt: 'Role-play a friendly visit to an imaginary home. Answer the seven short prompts using family and room words.',
    successCriteria: 'The learner makes a spoken attempt for each prompt; unclear responses receive a kind model and retry.',
    difficulty: 2,
    approved: false,
  },
  {
    id: 'g03-l02-review-family-home',
    type: 'listen-and-answer',
    prompt: MY_FAMILY_HOME_UNIT_PLAN.review,
    successCriteria: 'Recall five target words and use two taught sentence patterns without an answer key.',
    difficulty: 2,
    approved: false,
  },
  {
    id: 'g03-l02-unit-check',
    type: 'speaking-reflection',
    prompt: MY_FAMILY_HOME_UNIT_PLAN.unitCheck.task,
    successCriteria: `${MY_FAMILY_HOME_UNIT_PLAN.unitCheck.successCriteria} ${MY_FAMILY_HOME_UNIT_PLAN.unitCheck.retry}`,
    difficulty: 2,
    approved: false,
  },
]

/** Authoring definitions only; publication and student access use database-owned records. */
export const activities: LevelActivity[] = draftActivities

export const suggestedActivities: SuggestedActivity[] = [
  {
    label: 'Learn: Family and home words',
    mode: 'listen-and-find',
    educatorNote: 'Use the 13 authored word cards in sequence. Each card includes a meaning, pronunciation guide and spoken example.',
  },
  {
    label: 'Use: Sentence patterns',
    mode: 'sentence-builder',
    educatorNote: 'Practise all five patterns with imaginary details as an option. Listen, speak, receive feedback and retry.',
  },
  {
    label: 'Perform: Visit an imaginary home',
    mode: 'role-play',
    educatorNote: 'Use all seven role-play prompts. Do not ask for a real address or private family details.',
  },
  {
    label: 'Review: Recall and describe',
    mode: 'listen-and-answer',
    educatorNote: MY_FAMILY_HOME_UNIT_PLAN.review,
  },
  {
    label: 'Unit Check: Speak about family and home',
    mode: 'speaking-reflection',
    educatorNote: `${MY_FAMILY_HOME_UNIT_PLAN.unitCheck.task} ${MY_FAMILY_HOME_UNIT_PLAN.unitCheck.successCriteria} ${MY_FAMILY_HOME_UNIT_PLAN.unitCheck.retry}`,
  },
]
