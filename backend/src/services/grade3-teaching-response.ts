import {
  GRADE3_ABOUT_ME_SKILLS,
} from '../curriculum/grade3-about-me-contract'
import {
  GRADE3_FAMILY_HOME_SKILLS,
} from '../curriculum/grade3-family-home-contract'
import type { AIStructuredResponse } from '../types'

type Grade3Target = {
  label: string
  model: string
  explanation: string
  pronunciation?: string
  example?: string
}

const targets: Record<string, Grade3Target> = {
  [GRADE3_ABOUT_ME_SKILLS.vocabulary[0]]: { label: 'age', model: 'age', pronunciation: 'ayj', explanation: 'Age tells us how many years old we are.', example: 'I am eight years old.' },
  [GRADE3_ABOUT_ME_SKILLS.vocabulary[1]]: { label: 'class', model: 'class', pronunciation: 'klass', explanation: 'Our class is the group that learns together.', example: 'I am in Class 3.' },
  [GRADE3_ABOUT_ME_SKILLS.vocabulary[2]]: { label: 'hobby', model: 'hobby', pronunciation: 'hob-ee', explanation: 'A hobby is something you like to do.', example: 'Drawing is my hobby.' },
  [GRADE3_ABOUT_ME_SKILLS.vocabulary[3]]: { label: 'favourite', model: 'favourite', pronunciation: 'fay-vuh-rit', explanation: 'Your favourite is the one you like best.', example: 'My favourite colour is blue.' },
  [GRADE3_ABOUT_ME_SKILLS.vocabulary[4]]: { label: 'live', model: 'live', pronunciation: 'liv', explanation: 'Live means to have your home somewhere.', example: 'I live in a city.' },
  [GRADE3_ABOUT_ME_SKILLS.vocabulary[5]]: { label: 'school', model: 'school', pronunciation: 'skool', explanation: 'School is a place where we learn.', example: 'I go to school with my friends.' },
  [GRADE3_ABOUT_ME_SKILLS.vocabulary[6]]: { label: 'friend', model: 'friend', pronunciation: 'frend', explanation: 'A friend is someone you like and play with.', example: 'My friend and I play together.' },
  [GRADE3_ABOUT_ME_SKILLS.vocabulary[7]]: { label: 'birthday', model: 'birthday', pronunciation: 'birth-day', explanation: 'Your birthday is one special day each year.', example: 'My birthday is a happy day.' },
  [GRADE3_ABOUT_ME_SKILLS.vocabulary[8]]: { label: 'village', model: 'village', pronunciation: 'vil-ij', explanation: 'A village is a small place where people live.', example: 'My grandparents live in a village.' },
  [GRADE3_ABOUT_ME_SKILLS.vocabulary[9]]: { label: 'city', model: 'city', pronunciation: 'sit-ee', explanation: 'A city is a big place where many people live.', example: 'I live in a city.' },
  [GRADE3_FAMILY_HOME_SKILLS.vocabulary[0]]: { label: 'family', model: 'family', pronunciation: 'fam-uh-lee', explanation: 'A family is a group of people who care for one another.', example: 'My family eats dinner together.' },
  [GRADE3_FAMILY_HOME_SKILLS.vocabulary[1]]: { label: 'mother', model: 'mother', pronunciation: 'muh-thur', explanation: 'Your mother is a parent in your family.', example: 'My mother reads with me.' },
  [GRADE3_FAMILY_HOME_SKILLS.vocabulary[2]]: { label: 'father', model: 'father', pronunciation: 'fah-thur', explanation: 'Your father is a parent in your family.', example: 'My father helps me water the plants.' },
  [GRADE3_FAMILY_HOME_SKILLS.vocabulary[3]]: { label: 'sister', model: 'sister', pronunciation: 'sis-tur', explanation: 'A sister shares one or both parents with you.', example: 'My sister and I play a game.' },
  [GRADE3_FAMILY_HOME_SKILLS.vocabulary[4]]: { label: 'brother', model: 'brother', pronunciation: 'bruh-thur', explanation: 'A brother shares one or both parents with you.', example: 'My brother likes to draw.' },
  [GRADE3_FAMILY_HOME_SKILLS.vocabulary[5]]: { label: 'grandmother', model: 'grandmother', pronunciation: 'grand-muh-thur', explanation: 'Your grandmother is the mother of one of your parents.', example: 'My grandmother tells me a story.' },
  [GRADE3_FAMILY_HOME_SKILLS.vocabulary[6]]: { label: 'grandfather', model: 'grandfather', pronunciation: 'grand-fah-thur', explanation: 'Your grandfather is the father of one of your parents.', example: 'My grandfather grows flowers.' },
  [GRADE3_FAMILY_HOME_SKILLS.vocabulary[7]]: { label: 'cousin', model: 'cousin', pronunciation: 'kuh-zin', explanation: 'A cousin is a child of your aunt or uncle.', example: 'My cousin visits us.' },
  [GRADE3_FAMILY_HOME_SKILLS.vocabulary[8]]: { label: 'home', model: 'home', pronunciation: 'hohm', explanation: 'Home is the place where you live.', example: 'I help to keep my home tidy.' },
  [GRADE3_FAMILY_HOME_SKILLS.vocabulary[9]]: { label: 'room', model: 'room', pronunciation: 'room', explanation: 'A room is one part of a home.', example: 'There is a table in the room.' },
  [GRADE3_FAMILY_HOME_SKILLS.vocabulary[10]]: { label: 'kitchen', model: 'kitchen', pronunciation: 'kich-in', explanation: 'A kitchen is a room where people prepare food.', example: 'We make a snack in the kitchen.' },
  [GRADE3_FAMILY_HOME_SKILLS.vocabulary[11]]: { label: 'bedroom', model: 'bedroom', pronunciation: 'bed-room', explanation: 'A bedroom is a room where someone sleeps.', example: 'My book is in the bedroom.' },
  [GRADE3_FAMILY_HOME_SKILLS.vocabulary[12]]: { label: 'garden', model: 'garden', pronunciation: 'gar-dn', explanation: 'A garden is a place where plants and flowers can grow.', example: 'We see flowers in the garden.' },
  [GRADE3_ABOUT_ME_SKILLS.sentencePatterns[0]]: { label: 'your name', model: 'My name is Riya.', explanation: 'Say “My name is” and then a name. You can make one up.' },
  [GRADE3_ABOUT_ME_SKILLS.sentencePatterns[1]]: { label: 'your age', model: 'I am eight years old.', explanation: 'Say “I am”, an age, and “years old”.' },
  [GRADE3_ABOUT_ME_SKILLS.sentencePatterns[2]]: { label: 'your class', model: 'I am in Class 3.', explanation: 'Say “I am in Class 3”.' },
  [GRADE3_ABOUT_ME_SKILLS.sentencePatterns[3]]: { label: 'where you live', model: 'I live in a city.', explanation: 'Say “I live in” and a place. You can choose a village or city.' },
  [GRADE3_ABOUT_ME_SKILLS.sentencePatterns[4]]: { label: 'a hobby', model: 'My favourite hobby is drawing.', explanation: 'Say “My favourite hobby is” and an activity.' },
  [GRADE3_FAMILY_HOME_SKILLS.sentencePatterns[0]]: { label: 'a family member', model: 'This is my sister.', explanation: 'Say “This is my” and a family member.' },
  [GRADE3_FAMILY_HOME_SKILLS.sentencePatterns[1]]: { label: 'who lives with you', model: 'I live with my family.', explanation: 'Say “I live with my” and a person or family.' },
  [GRADE3_FAMILY_HOME_SKILLS.sentencePatterns[2]]: { label: 'a family activity', model: 'My family and I read a story.', explanation: 'Say “My family and I” and something you do together.' },
  [GRADE3_FAMILY_HOME_SKILLS.sentencePatterns[3]]: { label: 'what is in a room', model: 'There is a table in the kitchen.', explanation: 'Say “There is a” and name something in a room.' },
  [GRADE3_FAMILY_HOME_SKILLS.sentencePatterns[4]]: { label: 'where something is', model: 'The book is in the bedroom.', explanation: 'Say “The” and name something, then say where it is.' },
  [GRADE3_ABOUT_ME_SKILLS.rolePlays[0]]: { label: 'your age', model: 'I am eight years old.', explanation: 'How old are you? You can make up an age.' },
  [GRADE3_ABOUT_ME_SKILLS.rolePlays[1]]: { label: 'your class', model: 'I am in Class 3.', explanation: 'What class are you in?' },
  [GRADE3_ABOUT_ME_SKILLS.rolePlays[2]]: { label: 'a hobby', model: 'My favourite hobby is drawing.', explanation: 'What do you enjoy doing?' },
  [GRADE3_ABOUT_ME_SKILLS.rolePlays[3]]: { label: 'a favourite colour', model: 'My favourite colour is blue.', explanation: 'What is your favourite colour?' },
  [GRADE3_ABOUT_ME_SKILLS.rolePlays[4]]: { label: 'where you live', model: 'I live in a city.', explanation: 'Do you live in a village or a city?' },
  [GRADE3_ABOUT_ME_SKILLS.rolePlays[5]]: { label: 'something at school', model: 'I like reading at school.', explanation: 'What is one thing you like about learning at school?' },
  [GRADE3_ABOUT_ME_SKILLS.rolePlays[6]]: { label: 'a friend', model: 'My friend and I like to play.', explanation: 'What do you like doing with a friend?' },
  [GRADE3_FAMILY_HOME_SKILLS.rolePlays[0]]: { label: 'a family member', model: 'This is my cousin. We like to draw.', explanation: 'Tell me about one family member. You may make up a family.' },
  [GRADE3_FAMILY_HOME_SKILLS.rolePlays[1]]: { label: 'a family activity', model: 'My family and I read a story.', explanation: 'What is one kind thing a family can do together?' },
  [GRADE3_FAMILY_HOME_SKILLS.rolePlays[2]]: { label: 'a room', model: 'There is a table in the kitchen.', explanation: 'Show a friend one room in an imaginary home.' },
  [GRADE3_FAMILY_HOME_SKILLS.rolePlays[3]]: { label: 'a bedroom', model: 'The bed is in the bedroom.', explanation: 'Where might you find a bed or a pillow?' },
  [GRADE3_FAMILY_HOME_SKILLS.rolePlays[4]]: { label: 'helping at home', model: 'I put my book in the room.', explanation: 'What can you do to help keep a home tidy?' },
  [GRADE3_FAMILY_HOME_SKILLS.rolePlays[5]]: { label: 'a garden', model: 'I see flowers in the garden.', explanation: 'What might you see or do in a garden?' },
  [GRADE3_FAMILY_HOME_SKILLS.rolePlays[6]]: { label: 'welcoming a guest', model: 'Welcome! This is the living room.', explanation: 'Welcome a friend to your pretend home and show them a room.' },
}

export function buildGrade3TeachingResponse(input: {
  skill: string
  verified: boolean
  nextSkill?: string
}): AIStructuredResponse {
  const target = targets[input.skill]
  const next = input.nextSkill ? targets[input.nextSkill] : undefined
  if (!target) {
    const goal = input.skill.replace(/^(about_me|family_home)\./, '').replace(/_/g, ' ')
    return {
      message: input.verified
        ? `Well done! You completed the ${goal} part.`
        : `Good try. Please try the ${goal} part again. You can use short English sentences.`,
      emotion: input.verified ? 'delighted' : 'gentle_correction',
      responseQuality: input.verified ? 'STRONG' : 'PARTIAL',
      corrections: [],
      followUpQuestion: input.verified && next ? `Next, let's practise ${next.label}.` : null,
      memoryUpdates: [],
      xpAwarded: 0,
      teachingAction: input.verified ? 'ACKNOWLEDGE' : 'GIVE_HINT',
      activityComplete: false,
      shouldRetry: !input.verified,
      detectedSkills: input.verified ? [input.skill] : [],
      remainingSkills: next ? [next.label] : [],
      teachingSource: 'DETERMINISTIC',
    }
  }
  const message = input.verified
    ? `Wonderful! I heard ${target.label}. ${target.explanation}${target.pronunciation ? ` Say it slowly: ${target.pronunciation}.` : ''}${target.example ? ` For example, ${target.example}` : ''}${next ? ` Next, let's practise ${next.label}.` : ''}`
    : `Good try. Listen: ${target.model}. ${target.explanation}${target.pronunciation ? ` Say it slowly: ${target.pronunciation}.` : ''}${target.example ? ` For example, ${target.example}` : ''} Please try ${target.model} with me.`
  return {
    message: message.slice(0, 500),
    emotion: input.verified ? 'delighted' : 'gentle_correction',
    responseQuality: input.verified ? 'STRONG' : 'PARTIAL',
    corrections: [],
    followUpQuestion: input.verified && next ? `Can you try ${next.label}?` : null,
    memoryUpdates: [],
    xpAwarded: 0,
    teachingAction: input.verified ? 'ACKNOWLEDGE' : 'GIVE_HINT',
    modelSentence: target.model,
    activityComplete: false,
    shouldRetry: !input.verified,
    detectedSkills: input.verified ? [input.skill] : [],
    remainingSkills: next ? [next.label] : [],
    teachingSource: 'DETERMINISTIC',
  }
}
