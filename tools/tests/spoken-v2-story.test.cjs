const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const test=require('node:test')
const root=path.resolve(__dirname,'../..')
const read=p=>fs.readFileSync(path.join(root,p),'utf8')
const plan=JSON.parse(read('client/features/lessons/spoken-v2/worlds/hello-and-me.json'))
const catalog=JSON.parse(read('backend/src/curriculum/spoken-v2/catalog.json'))
const overlay=JSON.parse(read('backend/src/curriculum/spoken-v2/localization.json'))
test('reference story matches canonical 16 sessions and vocabulary, with three languages',()=>{
 assert.equal(plan.sessions.length,16)
 assert.deepEqual(plan.vocabulary,overlay.units.find(x=>x.id===plan.levelId).vocabulary)
 for(let i=0;i<16;i++){
  const s=plan.sessions[i],c=catalog.referenceSessions[i]
  for(const key of ['id','week','order','module','prompt','independent','words'])assert.deepEqual(s[key],c[key])
  assert.ok(s.instruction.en&&s.instruction.mr&&s.instruction.hi)
  if(s.independent||s.recall)assert.equal(s.model,null)
 }
 assert.equal(new Set(plan.sessions.map(s=>s.scene)).size,4)
})
test('only staff preview, no microphone, progress, or student publishing',()=>{
 const view=read('client/features/lessons/spoken-v2/worlds/HelloAndMePreview.tsx')
 assert.match(view,/role!=='TEACHER'&&role!=='SCHOOL_ADMIN'/)
 assert.doesNotMatch(view,/MediaRecorder|navigator\.mediaDevices|progressService|localStorage|sessionStorage|fetch\(/)
 assert.match(view,/canShowModel\(step\)/)
 assert.match(read('client/features/lessons/spoken-v2/worlds/hello-and-me.module.css'),/prefers-reduced-motion/)
 const route=read('client/app/school/spoken-v2/story/[id]/page.tsx')
 assert.match(route,/id!=='spoken-v2-g01-l01'/)
})
