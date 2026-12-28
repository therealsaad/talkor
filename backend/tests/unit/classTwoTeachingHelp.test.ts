import {classTwoTeachingHelp} from '../../src/curriculum/spoken-v2/class-two-teaching-help'
const prompt={question:'We cook in the kitchen.',localizedQuestion:'हम रसोई में खाना बनाते हैं।',model:'This is my kitchen.',independent:false}
test('explicit help repeats reviewed curriculum without producing an acceptance',()=>{
 for(const [query,locale] of [['please repeat','en'],['mujhe samajh nahi aaya','hi'],['पुन्हा सांगा','mr']] as const){
  const reply=classTwoTeachingHelp(query,locale,prompt)
  expect(reply).toMatchObject({heard:true,retry:true,advance:false})
  expect((reply?.message||'')+' '+(reply?.englishReturn||'')).toContain(prompt.model)
 }
 expect(classTwoTeachingHelp('kitchen?','en',prompt)).toBeNull()
 expect(classTwoTeachingHelp('This is my kitchen.','en',prompt)).toBeNull()
})
test('independent recall repeats only the question, never the model or native hint',()=>{
 const reply=classTwoTeachingHelp('please repeat','hi',{...prompt,question:'Describe four things in a room.',independent:true})
 expect(reply).toMatchObject({advance:false,englishReturn:'Describe four things in a room.'})
 expect(JSON.stringify(reply)).not.toContain(prompt.model)
 expect(JSON.stringify(reply)).not.toContain(prompt.localizedQuestion)
})
