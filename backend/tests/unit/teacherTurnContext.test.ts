import {issueTeacherContext,readTeacherContext} from '../../src/services/teacher-turn-context'
import {vocabularyQuestion,vocabularyFollowUp,classroomVocabularyTopics} from '../../src/curriculum/spoken-v2/vocabulary-questions'
import jwt from 'jsonwebtoken'
import {env} from '../../src/config/env'
const scope={activity:'test-school:test-student:lesson:revision',step:'step-one',authorization:'synthetic-auth-A',promptTicket:'synthetic-prompt-A'}
const context={kind:'vocabulary' as const,topic:'bag',attempts:1}
describe('reusable teacher context',()=>{
 it('keeps only an approved topic and rejects scope changes',()=>{
  const token=issueTeacherContext(scope,context,classroomVocabularyTopics)!
  expect(readTeacherContext(scope,token,classroomVocabularyTopics)).toEqual(context)
  for(const change of [{activity:'other-school:other-student'},{step:'step-two'},{authorization:'synthetic-auth-B'},{promptTicket:'synthetic-prompt-B'}])
   expect(readTeacherContext({...scope,...change},token,classroomVocabularyTopics)).toBeNull()
  expect(readTeacherContext(scope,token,['book'])).toBeNull()
  expect(readTeacherContext(scope,token+'x',classroomVocabularyTopics)).toBeNull()
  expect(issueTeacherContext(scope,{...context,topic:'not-in-lesson'},classroomVocabularyTopics)).toBeUndefined()
  expect(issueTeacherContext(scope,{...context,attempts:13},classroomVocabularyTopics)).toBeUndefined()
 })
 it('expires and never acts as an advancement receipt',()=>{
  const token=issueTeacherContext(scope,context,classroomVocabularyTopics)!
  const payload=jwt.decode(token) as Record<string,unknown>
  expect(payload.scope).toBe('teacher-context-v1')
  expect(payload).not.toHaveProperty('key')
  expect(payload).not.toHaveProperty('cursor')
  expect(payload).not.toHaveProperty('authorization')
  expect(payload).not.toHaveProperty('activity')
  expect(payload).not.toHaveProperty('promptTicket')
  const expired=jwt.sign({...payload,exp:1},env.jwtSecret,{algorithm:'HS256'})
  expect(readTeacherContext(scope,expired,classroomVocabularyTopics)).toBeNull()
 })
 it('answers follow-up language and repetition requests with the last topic only',()=>{
  expect(vocabularyQuestion('What is a bag?','en')?.words).toEqual(['bag'])
  expect(vocabularyFollowUp('And in Marathi?','en','bag')).toMatchObject({locale:'mr',words:['bag']})
  expect(vocabularyFollowUp('Aur Hindi mein?','en','bag')?.message).toContain('बस्ता')
  expect(vocabularyFollowUp('Say it again','en','bag')?.englishReturn).toBe('This is my bag.')
  expect(vocabularyFollowUp('What is a book?','en','bag')).toBeNull()
  expect(vocabularyQuestion('What is a book?','en')?.words).toEqual(['book'])
  expect(vocabularyFollowUp('And in Marathi?','en',undefined)).toBeNull()
 })
})
