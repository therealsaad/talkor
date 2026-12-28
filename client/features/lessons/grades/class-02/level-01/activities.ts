import type { LevelActivity, SuggestedActivity } from '../../../types'

/** Curriculum publication stays closed until an educator verifies and authors the approved contract. */
export const activities: LevelActivity[] = []

export type LessonPhase = 'Introduce' | 'Explain' | 'Demonstrate' | 'Listen' | 'Practise' | 'Adapt' | 'Assess' | 'Save progress'
export type DraftTeachingBeat = {
  id: string
  phase: LessonPhase
  environment: 'holiday-trail' | 'school-gate' | 'word-grove' | 'listening-meadow' | 'story-bridge' | 'home-garden'
  sceneObject: 'gate' | 'postcard' | 'trunk' | 'bird' | 'path' | 'flower' | 'flag' | 'home'
  title: string
  objective: string
  dialogue: string
  prompt: string
  expectedResponses: string[]
  acceptableVariations: string[]
  assistance: { en: string; hi: string; mr: string }
  englishModel: string
  hints: [string, string, string]
  incorrectAnswer: string
  silence: string
  unexpectedQuestion: string
  animation: 'welcome' | 'pointing' | 'explaining' | 'listening' | 'thinking' | 'encouraging' | 'celebrating' | 'dancing' | 'rhythm'
  objects: string[]
  activityKeys: string[]
  fixedAudioIds?: string[]
  dynamicVoice: 'none' | 'contextual-azure'
  evidence: string
  completion: string
  sourceStatus: 'original-draft-unverified' | 'official-source-prompt-paraphrase' | 'official-source-vocabulary' | 'official-source-rhyme-topic' | 'original-inspired-by-source'
  sourcePages: number[]
  status: 'blocked-unreviewed'
}

/**
 * Original Talkora screenplay proposal. It is not a transcription, summary or claim about
 * Balbharati 1.1. Each beat is blocked from student delivery until teacher review.
 */
export const draftLessonFlow: readonly DraftTeachingBeat[] = [
  {
    id: 'welcome', phase: 'Introduce', environment: 'holiday-trail', sceneObject: 'gate', title: 'Welcome back, explorer!',
    objective: 'Build comfort speaking one familiar English sentence after the break.',
    dialogue: 'Hello, explorer! My shoes are ready for school. I hope they remember the way!',
    prompt: 'How are you today?', expectedResponses: ['I am happy.', 'I am good.', 'I feel excited.'], acceptableVariations: ['I feel fine.', 'I am okay.'],
    assistance: { en: 'You can tell me one feeling.', hi: 'बताइए, आप कैसे हैं।', mr: 'तुम्ही कसे आहात ते सांगा.' },
    englishModel: 'I feel happy today.', hints: ['Choose a feeling: happy, calm, or excited.', 'Start with “I feel…”.', 'Say: “I feel happy today.”'],
    incorrectAnswer: 'Thank you for telling me. You can name one feeling, or say “I feel okay.”', silence: 'I will wait. Take your time. You may also say “I feel happy.”',
    unexpectedQuestion: 'That is an interesting question. I will answer briefly, then we can return to how you feel today.',
    animation: 'welcome', objects: ['garden gate', 'school bag'], activityKeys: ['class2-l01-v1-welcome-feeling'], dynamicVoice: 'contextual-azure', evidence: 'A voluntary spoken feeling phrase; no mood inference.', completion: 'Learner speaks or chooses to continue without a response.', sourceStatus: 'original-draft-unverified', sourcePages: [], status: 'blocked-unreviewed',
  },
  {
    id: 'holiday-memory', phase: 'Explain', environment: 'word-grove', sceneObject: 'postcard', title: 'Discover the word holiday',
    objective: 'Explain the page-one word holiday.',
    dialogue: 'Holiday means days when school is closed. Let us find the word that names those days.',
    prompt: 'What does the word holiday mean?', expectedResponses: ['Days when we do not go to school.', 'A holiday.'], acceptableVariations: ['Days off from school.', 'When school is closed.'],
    assistance: { en: 'Think of days away from school.', hi: 'छुट्टी का अर्थ है स्कूल बंद रहने के दिन।', mr: 'सुट्टी म्हणजे शाळा बंद असलेले दिवस.' },
    englishModel: 'A holiday is a day when school is closed.', hints: ['Think of days away from school.', 'Look at the holiday sun.', 'A holiday is a day when school is closed.'],
    incorrectAnswer: 'Thank you for telling me. Your feeling can be different from mine.', silence: 'Take your time. You can answer with one word, or skip this question.',
    unexpectedQuestion: 'I can answer one short question about the picture. Then we can find the word holiday.',
    animation: 'pointing', objects: ['postcard', 'travel trunk'], activityKeys: ['class2-l01-v1-vocab-holiday'], dynamicVoice: 'contextual-azure', evidence: 'A holiday vocabulary meaning check; no mood inference or correctness score.', completion: 'Response or voluntary skip; support is not a requirement.', sourceStatus: 'official-source-prompt-paraphrase', sourcePages: [1], status: 'blocked-unreviewed',
  },
  {
    id: 'return-to-school', phase: 'Demonstrate', environment: 'school-gate', sceneObject: 'gate', title: 'The school gate is open',
    objective: 'Use a short present-tense sentence about returning to school.',
    dialogue: 'The gate is open. My blue blazer is ready. I nearly brought a spoon instead of my pointer!',
    prompt: 'Where are we going today?', expectedResponses: ['We are going to school.', 'I am going to school.'], acceptableVariations: ['We are at school.', 'I am back at school.'],
    assistance: { en: 'Name the place we are visiting.', hi: 'आज हम कहाँ जा रहे हैं?', mr: 'आज आपण कुठे जात आहोत?' },
    englishModel: 'I am going to school.', hints: ['Think of the place behind the gate.', 'Start with “I am going…”.', 'Say: “I am going to school.”'],
    incorrectAnswer: 'That place may be part of your story. Today our picture shows a school.', silence: 'I will wait quietly. The gate is not going anywhere.',
    unexpectedQuestion: 'I can help with one school question. Then we will say where we are going.',
    animation: 'explaining', objects: ['garden gate', 'school bag', 'path'], activityKeys: ['class2-l01-v1-chapter-school-return'], dynamicVoice: 'contextual-azure', evidence: 'A non-scored formative check after vocabulary and listening input.', completion: 'Learner responds or chooses to continue.', sourceStatus: 'original-draft-unverified', sourcePages: [], status: 'blocked-unreviewed',
  },
  {
    id: 'vocabulary-discovery', phase: 'Explain', environment: 'word-grove', sceneObject: 'trunk', title: 'Discover five new words',
    objective: 'Understand and try the page-one vocabulary: holiday, glad, uniform, class teacher, everything.',
    dialogue: 'Holiday means days away from school. Glad means happy. A uniform is our school outfit. A class teacher teaches our class. Everything means all the things.',
    prompt: 'Which word matches each meaning: holiday, glad, uniform, class teacher, or everything?', expectedResponses: ['holiday', 'glad', 'uniform', 'class teacher', 'everything'], acceptableVariations: ['A holiday.', 'I am glad.', 'My uniform.', 'Class teacher.', 'Everything.'],
    assistance: { en: 'Pick one word. I can explain it with a picture.', hi: 'एक शब्द चुनें। मैं चित्र से उसका अर्थ समझाऊँगी।', mr: 'एक शब्द निवडा. मी चित्रातून त्याचा अर्थ समजावून सांगेन.' },
    englishModel: 'I am glad to be back at school.', hints: ['Look at the five word pictures.', 'Choose one word and say it slowly.', 'Try: “I am glad.”'],
    incorrectAnswer: 'That is okay. I will model one word, and we can move on without repeating it many times.', silence: 'You may listen first. There is no need to answer every word.',
    unexpectedQuestion: 'I can answer one short word question, then we can continue exploring.',
    animation: 'pointing', objects: ['holiday sun', 'glad face', 'uniform', 'class teacher', 'everything basket'], activityKeys: ['class2-l01-v1-vocab-glad', 'class2-l01-v1-vocab-uniform', 'class2-l01-v1-vocab-class-teacher', 'class2-l01-v1-vocab-everything'], dynamicVoice: 'contextual-azure', evidence: 'Five separate meaning checks for page-one vocabulary, using one picture cue per word.', completion: 'Learner tries a word, hears its model, or opts to move on.', sourceStatus: 'official-source-vocabulary', sourcePages: [1], status: 'blocked-unreviewed',
  },
  {
    id: 'chapter-explanation', phase: 'Listen', environment: 'listening-meadow', sceneObject: 'postcard', title: 'Listen for the school-day details',
    objective: 'Prepare learners to listen to and respond to the page-one rhyme without reproducing its text in Talkora.',
    dialogue: 'The textbook invites learners to listen and sing. This draft uses two original spoken details, not the unreviewed textbook rhyme.',
    prompt: 'What colour was the blazer in our spoken line?', expectedResponses: ['Blue.', 'The blazer is blue.'], acceptableVariations: ['It is blue.'],
    assistance: { en: 'Listen once, then choose one school thing.', hi: 'एक बार सुनें, फिर स्कूल की एक वस्तु चुनें।', mr: 'एकदा ऐका, मग शाळेची एक वस्तू निवडा.' },
    englishModel: 'The blazer was blue.', hints: ['Listen for the colour word.', 'Think of the colour of the sky.', 'The blazer was blue.'],
    incorrectAnswer: 'You may remember a different part. I can replay the original spoken line once.', silence: 'Take your time. I will wait without repeating the question.',
    unexpectedQuestion: 'I can answer one short question, then we can listen again or continue.',
    animation: 'explaining', objects: ['shoes', 'bag', 'uniform', 'books', 'class teacher'], activityKeys: ['class2-l01-v1-listening-blazer-colour'], dynamicVoice: 'contextual-azure', evidence: 'Recall of a spoken detail after original input; the textbook rhyme remains unreviewed and absent.', completion: 'Learner recalls one item or opts to replay the original line.', sourceStatus: 'official-source-rhyme-topic', sourcePages: [1], status: 'blocked-unreviewed',
  },
  {
    id: 'guided-listening', phase: 'Listen', environment: 'listening-meadow', sceneObject: 'bird', title: 'Listen, then name a new thing',
    objective: 'Listen to a short teacher-reviewed recording of the source rhyme when available; use an original Talkora line in this development draft.',
    dialogue: 'Listen to my original line: “My new bag is ready for school.” I will say it with a gentle rhythm, not sing it.',
    prompt: 'What is ready for school?', expectedResponses: ['The bag.', 'A new bag.', 'My new bag.'], acceptableVariations: ['Bag.', 'The school bag.'],
    assistance: { en: 'Listen for the thing that carries books.', hi: 'किताबें ले जाने वाली वस्तु सुनें।', mr: 'पुस्तके नेणारी वस्तू ऐका.' },
    englishModel: 'My new bag is ready.', hints: ['I named something to carry books.', 'It starts with “b”.', 'The answer is “my new bag.”'],
    incorrectAnswer: 'You heard another word, and that is okay. I can replay the original line once.', silence: 'The line can be replayed once. I will wait without repeating the question.',
    unexpectedQuestion: 'I can answer one short question, then we can listen again or continue.',
    animation: 'listening', objects: ['listening bird', 'new bag', 'book'], activityKeys: ['class2-l01-v1-listening-bag'], dynamicVoice: 'contextual-azure', evidence: 'Recall of one named item after an original line; textbook audio remains pending review.', completion: 'Learner recalls the item, requests one replay, or opts to continue.', sourceStatus: 'original-inspired-by-source', sourcePages: [1], status: 'blocked-unreviewed',
  },
  {
    id: 'guided-speaking', phase: 'Practise', environment: 'story-bridge', sceneObject: 'path', title: 'Name what you brought',
    objective: 'Practise the textbook’s first-day question in an original, low-pressure speaking turn.',
    dialogue: 'You may choose one new school thing. My tiny notebook is ready to listen!',
    prompt: 'What new thing did you bring on your first day of school?', expectedResponses: ['I brought a new bag.', 'I brought new books.', 'I brought my uniform.', 'I brought new shoes.'], acceptableVariations: ['My new bag.', 'New books.', 'I have a new uniform.', 'Any truthful child response about something brought.'],
    assistance: { en: 'Choose one thing and say “I brought…”.', hi: 'एक वस्तु चुनें और “I brought…” से कहें.', mr: 'एक वस्तू निवडा आणि “I brought…” असे म्हणा.' },
    englishModel: 'I brought a new bag.', hints: ['Think of a school thing you brought.', 'Start with “I brought…”.', 'Try: “I brought a new bag.”'],
    incorrectAnswer: 'Thank you. Your own answer is welcome; there may be many different new things.', silence: 'I will give you time. You can answer with one word or skip.',
    unexpectedQuestion: 'I can answer one short question. Then you can name any thing you brought.',
    animation: 'listening', objects: ['path', 'shoes', 'bag', 'uniform', 'books'], activityKeys: ['class2-l01-v1-sentence-frame-brought'], dynamicVoice: 'contextual-azure', evidence: 'Sentence-frame practice is supported evidence, not independent mastery.', completion: 'One attempt or explicit skip; never blocked in a correction loop.', sourceStatus: 'official-source-prompt-paraphrase', sourcePages: [1], status: 'blocked-unreviewed',
  },
  {
    id: 'adaptive-help', phase: 'Adapt', environment: 'story-bridge', sceneObject: 'flower', title: 'Guided speaking',
    objective: 'Offer proportionate language scaffolding and return to English practice.',
    dialogue: 'Would a picture, a word, or a short model help? You are the captain of this tiny learning boat.',
    prompt: 'Would you like a picture clue, a word clue, or my short model?', expectedResponses: ['Picture clue.', 'Word clue.', 'Show me the model.'], acceptableVariations: ['Picture.', 'Word.', 'Model, please.'],
    assistance: { en: 'Choose the kind of clue you want.', hi: 'आपको चित्र, शब्द या उदाहरण वाला वाक्य चाहिए?', mr: 'तुम्हाला चित्र, शब्द की नमुना वाक्य हवे?' },
    englishModel: 'Please show me a word clue.', hints: ['You can choose picture, word, or model.', 'Say “word” if you want one word.', 'Say: “Please show me a word clue.”'],
    incorrectAnswer: 'No problem. I can show the picture clue first, then return to English.', silence: 'It is okay to wait. I will keep the choices visible.',
    unexpectedQuestion: 'I can answer one short question about the clues. You can choose again afterwards.',
    animation: 'thinking', objects: ['flower clue', 'word pebble', 'picture pebble'], activityKeys: ['class2-l01-v1-guided-speaking-brought'], dynamicVoice: 'contextual-azure', evidence: 'Guided speaking accepts support; a supported answer is not counted as independent mastery.', completion: 'One attempt or explicit skip; language support never blocks progression.', sourceStatus: 'original-draft-unverified', sourcePages: [], status: 'blocked-unreviewed',
  },
  {
    id: 'comprehension-check', phase: 'Assess', environment: 'story-bridge', sceneObject: 'flag', title: 'Show what you remember',
    objective: 'Share one original feeling sentence without a model before the attempt.',
    dialogue: 'We have seen the postcard, the gate, and the school bag. Let us take one gentle memory trip!',
    prompt: 'Tell me one sentence about how you feel about school today. No model first.', expectedResponses: ['I feel happy.', 'I am excited.', 'I feel glad to be back.'], acceptableVariations: ['I feel okay.', 'I am happy at school.', 'I like school.', 'I feel a little shy.'],
    assistance: { en: 'You may answer in your own words.', hi: 'आप अपने शब्दों में उत्तर दे सकते हैं.', mr: 'तुम्ही तुमच्या शब्दांत उत्तर देऊ शकता.' },
    englishModel: 'I feel happy.', hints: ['Use I feel and one feeling word.', 'There is no single right answer.', 'A model is available only after your first try.'],
    incorrectAnswer: 'Thanks for trying. We can revisit the picture; this is one check, not a test to fear.', silence: 'There is no hurry. I will wait, then offer the picture clue.',
    unexpectedQuestion: 'I will answer one short question, then you can tell me what you remember.',
    animation: 'listening', objects: ['story flag', 'school gate', 'postcard'], activityKeys: ['class2-l01-v1-independent-feeling'], dynamicVoice: 'contextual-azure', evidence: 'Only this activity may claim an original independent English response; no model is offered before the attempt.', completion: 'One response or voluntary skip. This draft cannot save or grade.', sourceStatus: 'original-draft-unverified', sourcePages: [], status: 'blocked-unreviewed',
  },
  {
    id: 'homework-conclusion', phase: 'Save progress', environment: 'home-garden', sceneObject: 'home', title: 'A little story to share',
    objective: 'Close warmly and invite low-pressure speaking practice at home.',
    dialogue: 'You explored our story today. Tell someone at home one thing you did in your holiday.',
    prompt: 'What sentence would you like to share at home?', expectedResponses: ['I played with my family.', 'I visited my grandparents.', 'I went to a park.'], acceptableVariations: ['Any relevant original short holiday sentence.'],
    assistance: { en: 'Choose a sentence you would like to remember.', hi: 'घर पर बताने के लिए एक वाक्य चुनें.', mr: 'घरी सांगण्यासाठी एक वाक्य निवडा.' },
    englishModel: 'I had fun with my family.', hints: ['Think of one happy memory.', 'Start with “I…”.', 'Try: “I had fun with my family.”'],
    incorrectAnswer: 'Your own memory is welcome. We can use a short model if you prefer.', silence: 'You may simply listen to the closing line. Goodbye for now!',
    unexpectedQuestion: 'I can answer a quick closing question, then we will finish our visit.',
    animation: 'celebrating', objects: ['home marker', 'postcard', 'garden gate'], activityKeys: [], dynamicVoice: 'contextual-azure', evidence: 'Homework is shown from the approved lesson contract after server-owned activity completion; the home marker is not evidence.', completion: 'Session ends after the line or learner chooses to leave.', sourceStatus: 'original-draft-unverified', sourcePages: [], status: 'blocked-unreviewed',
  },
]

// Proposed immutable line IDs only. They are not audio assets or approval.
for (const beat of draftLessonFlow) {
  beat.fixedAudioIds = beat.id === 'homework-conclusion'
    ? [1, 2, 3].map(index => `class2-l01-v1-homework-${index}-v1`)
    : beat.activityKeys.flatMap(key => ['narration', 'prompt', 'model', 'hint-hi', 'hint-mr', 'recovery', 'silence', 'unexpected-question']
      .map(suffix => `${key}-${suffix}-v1`))
}

/** Existing visual preview labels; never sent to scoring, completion, or curriculum publication. */
export const suggestedActivities: SuggestedActivity[] = draftLessonFlow.map(moment => ({
  label: `${moment.phase}: ${moment.title}`,
  mode: moment.phase === 'Practise' ? 'guided-dialogue' : 'picture-choice',
  educatorNote: `${moment.objective} ${moment.evidence}`,
}))
