import type { LevelActivity, SuggestedActivity } from '../../../types'

export const ABOUT_ME_UNIT_PLAN = {
  id: 'g03-l01',
  title: 'About Me',
  term: 1,
  sessionMinutes: 10,
  sessionsPerWeek: { minimum: 3, maximum: 4 },
  marathiSupport: {
    level: 'medium',
    trigger: 'when-stuck',
    prompt: 'तुला अडचण आल्यास मी मराठीत मदत करेन. आपण पुन्हा इंग्रजीत प्रयत्न करू.',
  },
  vocabulary: [
    'age', 'class', 'hobby', 'favourite', 'live',
    'school', 'friend', 'birthday', 'village', 'city',
  ],
  vocabularyCards: [
    { word: 'age', pronunciation: 'ayj', meaning: 'Age tells us how many years old we are.', example: 'I am eight years old.' },
    { word: 'class', pronunciation: 'klass', meaning: 'Our class is the group that learns together.', example: 'I am in Class 3.' },
    { word: 'hobby', pronunciation: 'hob-ee', meaning: 'A hobby is something you like to do.', example: 'Drawing is my hobby.' },
    { word: 'favourite', pronunciation: 'fay-vuh-rit', meaning: 'Your favourite is the one you like best.', example: 'My favourite colour is blue.' },
    { word: 'live', pronunciation: 'liv', meaning: 'Live means to have your home somewhere.', example: 'I live in a city.' },
    { word: 'school', pronunciation: 'skool', meaning: 'School is a place where we learn.', example: 'I go to school with my friends.' },
    { word: 'friend', pronunciation: 'frend', meaning: 'A friend is someone you like and play with.', example: 'My friend and I play together.' },
    { word: 'birthday', pronunciation: 'birth-day', meaning: 'Your birthday is one special day each year.', example: 'My birthday is a happy day.' },
    { word: 'village', pronunciation: 'vil-ij', meaning: 'A village is a small place where people live.', example: 'My grandparents live in a village.' },
    { word: 'city', pronunciation: 'sit-ee', meaning: 'A city is a big place where many people live.', example: 'I live in a city.' },
  ],
  pronunciationTargets: {
    clusters: [
      { word: 'friend', sound: 'fr' },
      { word: 'school', sound: 'sk' },
      { word: 'class', sound: 'kl' },
    ],
    endings: [
      { word: 'age', sound: '-ge' },
      { word: 'class', sound: '-ss' },
      { word: 'friend', sound: '-nd' },
    ],
  },
  grammar: 'Present simple: My name is…; I am… years old; I live in…; My favourite hobby is…',
  sentencePatterns: [
    { label: 'Name', pattern: 'My name is ___.', example: 'My name is Riya.' },
    { label: 'Age', pattern: 'I am ___ years old.', example: 'I am eight years old.' },
    { label: 'Class', pattern: 'I am in Class 3.', example: 'I am in Class 3.' },
    { label: 'Home', pattern: 'I live in a village/city.', example: 'I live in a city.' },
    { label: 'Favourite hobby', pattern: 'My favourite hobby is ___.', example: 'My favourite hobby is drawing.' },
  ],
  guidedPractice: [
    'Choose a real or made-up name: My name is ___.',
    'Choose a familiar place: I live in a village/city.',
    'Complete the idea: My favourite hobby is ___.',
  ],
  modelIntroduction: [
    'My name is Riya.',
    'I am eight years old.',
    'I am in Class 3.',
    'I live in a city.',
    'My favourite hobby is drawing.',
  ],
  reviewActivity: 'Say any five target words. Then complete one sentence starter and retell your introduction without the model.',
  privacyNote: 'Invite a made-up name, age, or place if preferred. Never ask for a full birth date, exact address, or school name.',
  weeks: [
    {
      week: 1,
      stage: 'Learn',
      objective: 'Meet the ten target words and practise consonant clusters and clear word endings.',
      teacherPrompt: 'Listen to each word, then choose or repeat five: age, class, hobby, favourite, live, school, friend, birthday, village, city.',
      successCriteria: 'The learner can recognize or repeat target words without pronunciation or accent scoring.',
    },
    {
      week: 2,
      stage: 'Use',
      objective: 'Build short present-simple sentences with optional models and Marathi help when stuck.',
      teacherPrompt: 'Complete: My name is… I am… years old. I am in Class 3. I live in a village/city. My favourite hobby is…',
      successCriteria: 'The learner attempts personal-information sentence patterns; fictional details are welcome.',
    },
    {
      week: 3,
      stage: 'Perform',
      objective: 'Practise an introduction in a friendly new-classmate role-play.',
      teacherPrompt: 'Introduce yourself to a new classmate in five sentences. You may use a made-up identity.',
      successCriteria: 'The learner communicates five connected introduction sentences, with support available.',
    },
    {
      week: 4,
      stage: 'Review',
      objective: 'Recall target vocabulary and prepare for the unit check.',
      teacherPrompt: 'Say five target words, then practise your five-sentence introduction once without a model.',
      successCriteria: 'The learner recalls five target words and attempts the speaking task.',
    },
  ],
  unitCheck: {
    task: 'Say five target words and introduce yourself in five simple sentences.',
    successCriteria: 'The existing transcript evaluator verifies target vocabulary and the taught sentence patterns. Accent and acoustic pronunciation are not scored.',
    progressionRule: 'Complete only after the supported evaluator verifies both vocabulary and sentence evidence; otherwise practise the missing part and try again.',
    scoringStatus: 'Evidence only. No numeric pronunciation score or acoustic pronunciation analysis.',
  },
} as const

export const PERFORM_PROMPTS = [
  { label: 'Age', question: 'How old are you? You may use a made-up age.', frame: 'I am eight years old.' },
  { label: 'Class', question: 'What class are you in?', frame: 'I am in Class 3.' },
  { label: 'Hobby', question: 'What do you enjoy doing?', frame: 'My favourite hobby is drawing.' },
  { label: 'Favourite colour', question: 'What is your favourite colour?', frame: 'My favourite colour is blue.' },
  { label: 'Place', question: 'Do you live in a village or a city?', frame: 'I live in a city.' },
  { label: 'School', question: 'What is one thing you like about learning at school?', frame: 'I like reading at school.' },
  { label: 'Friend', question: 'What do you like doing with a friend?', frame: 'My friend and I like to play.' },
] as const

const draftActivities: LevelActivity[] = [
  {
    id: 'g03-l01-week1-learn-words',
    type: 'listen-and-find',
    prompt: ABOUT_ME_UNIT_PLAN.weeks[0].teacherPrompt,
    successCriteria: ABOUT_ME_UNIT_PLAN.weeks[0].successCriteria,
    difficulty: 1,
    approved: false,
  },
  {
    id: 'g03-l01-week2-use-sentences',
    type: 'sentence-builder',
    prompt: ABOUT_ME_UNIT_PLAN.weeks[1].teacherPrompt,
    successCriteria: ABOUT_ME_UNIT_PLAN.weeks[1].successCriteria,
    difficulty: 1,
    approved: false,
  },
  {
    id: 'g03-l01-week3-perform-introduction',
    type: 'role-play',
    prompt: ABOUT_ME_UNIT_PLAN.weeks[2].teacherPrompt,
    successCriteria: ABOUT_ME_UNIT_PLAN.weeks[2].successCriteria,
    difficulty: 2,
    approved: false,
  },
  {
    id: 'g03-l01-week4-review',
    type: 'listen-and-answer',
    prompt: ABOUT_ME_UNIT_PLAN.weeks[3].teacherPrompt,
    successCriteria: ABOUT_ME_UNIT_PLAN.weeks[3].successCriteria,
    difficulty: 2,
    approved: false,
  },
  {
    id: 'g03-l01-unit-check',
    type: 'speaking-reflection',
    prompt: ABOUT_ME_UNIT_PLAN.unitCheck.task,
    successCriteria: `${ABOUT_ME_UNIT_PLAN.unitCheck.successCriteria} ${ABOUT_ME_UNIT_PLAN.unitCheck.progressionRule}`,
    difficulty: 2,
    approved: false,
  },
]

/** Draft authoring records remain unavailable to students until approved and published. */
export const activities: LevelActivity[] = draftActivities

/** Preview choices explain the four-week sequence and separate unit-check step. */
export const suggestedActivities: SuggestedActivity[] = [
  ...ABOUT_ME_UNIT_PLAN.weeks.map((week) => ({
    label: `Week ${week.week}: ${week.stage}`,
    mode: week.stage === 'Learn' ? 'listen-and-find' as const
      : week.stage === 'Use' ? 'sentence-builder' as const
        : week.stage === 'Perform' ? 'role-play' as const
          : 'listen-and-answer' as const,
    educatorNote: `${week.objective} ${week.teacherPrompt} ${week.successCriteria} ${ABOUT_ME_UNIT_PLAN.marathiSupport.prompt}`,
  })),
  {
    label: 'Week 4: Unit Check',
    mode: 'speaking-reflection',
    educatorNote: `${ABOUT_ME_UNIT_PLAN.unitCheck.task} ${ABOUT_ME_UNIT_PLAN.unitCheck.successCriteria} ${ABOUT_ME_UNIT_PLAN.unitCheck.progressionRule} ${ABOUT_ME_UNIT_PLAN.unitCheck.scoringStatus}`,
  },
]
