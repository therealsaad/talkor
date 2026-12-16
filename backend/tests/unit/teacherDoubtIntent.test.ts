import {directTeachingDoubt,teacherIdentityQuestion,teacherIdentityReply,matchesTeacherIdentity} from '../../src/curriculum/spoken-v2/teacher-doubt-intent'
describe('teacher doubt intent',()=>{
 it('recognizes direct questions and classroom help in all supported languages',()=>{
  for(const question of ['What is a bag?','How do I say it','Mujhe samajh nahi aaya','मला समजलं नाही','किताब का मतलब क्या है'])expect(directTeachingDoubt(question)).toBe(true)
  expect(directTeachingDoubt('This is a bag')).toBe(false)
  expect(directTeachingDoubt('Good morning')).toBe(false)
 })
 it('recognizes teacher identity without mistaking a student introduction for a question',()=>{
  expect(teacherIdentityQuestion('Who are you?','en')).toBe('en')
  expect(teacherIdentityQuestion('Aapka naam kya hai','en')).toBe('hi')
  expect(teacherIdentityQuestion('तुमचं नाव काय आहे','en')).toBe('mr')
  expect(teacherIdentityQuestion('My name is Sam','en')).toBeNull()
  for(const locale of ['en','hi','mr'] as const){
   expect(matchesTeacherIdentity(teacherIdentityReply(locale),locale)).toBe(true)
   expect(matchesTeacherIdentity('Good morning',locale)).toBe(false)
  }
 })
})
