const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const read = file => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8')
const worlds = 'client/features/lessons/grades/class-02/level-01/'
const unit = JSON.parse(read(worlds + 'greetings-draft.json'))
const source = 'backend/src/curriculum/spoken-v2/'
const catalog = JSON.parse(read(source + 'catalog.json'))
const translations = JSON.parse(read(source + 'localization.json'))
const id = 'spoken-v2-g02-l01'

test('Class 2 draft matches the unpublished catalog and both language overlays', () => {
  const levels = catalog.levels.filter(l => l.grade === 2)
  assert.equal(levels.length, 8)
  assert.equal(unit.levelId, id)
  assert.equal(unit.standard, 'Pre-A1')
  const level = levels.find(l => l.id === id)
  assert.equal(level.contentStatus, 'planned')
  assert.equal(unit.vocabulary.length, 10)
  assert.deepEqual(unit.vocabulary.map(w => w.en), level.vocabulary)
  assert.deepEqual(unit.vocabulary.map(({en,hi,mr}) => ({en,hi,mr})),
    translations.units.find(l => l.id === id).vocabulary)
  for (const word of unit.vocabulary) {
    for (const field of ['dialogue','example','sound','prop','praise','retry']) assert.ok(word[field].trim())
    for (const lang of ['en','hi','mr']) assert.ok(word.meaning[lang].trim())
    assert.ok(word.example.toLowerCase().includes(word.en))
  }
})

test('16 teaching prompts cover the blueprint, short vowels, chants and both question patterns', () => {
  assert.equal(unit.sessions.length, 16)
  const targets = new Set()
  unit.sessions.forEach((step,i) => {
    assert.equal(step.id, id+'-s'+String(i+1).padStart(2,'0'))
    assert.equal(step.week, 1+Math.floor(i/4))
    assert.ok(step.minutes>=5 && step.minutes<=7)
    assert.ok(step.question && step.locale.hi && step.locale.mr && step.activity)
    assert.ok(step.words.length)
    if (step.independent || step.recall) assert.equal(step.model, null)
    else {
      assert.ok(step.model)
      step.words.forEach(word => targets.add(word))
    }
  })
  assert.deepEqual(targets, new Set(unit.vocabulary.map(w=>w.en)))
  const models = unit.sessions.map(s=>s.model).join(' ')
  for (const phrase of ['Good morning, teacher.', 'May I come in?', 'Can I', 'Good night']) assert.ok(models.includes(phrase))
  assert.ok(unit.sessions.some(s => s.module==='chant' && s.question.includes('short')))
})

test('independent assessment has five distinct cues, entry task and separate four-point rubrics', () => {
  const check = unit.sessions.at(-1)
  assert.ok(check.independent && check.module==='assessment')
  const {items,task,pronunciation,vocabulary} = unit.assessment
  assert.deepEqual(items.map(i=>i.target),check.words)
  assert.equal(new Set(check.words).size,5)
  for (const item of items) assert.ok(!item.cue.toLowerCase().includes(item.target))
  assert.match(task,/Greet.*ask to enter/)
  for (const rubric of [pronunciation,vocabulary]) {
    assert.equal(rubric.minimum,3)
    assert.equal(rubric.levels.length,4)
  }
})

test('preview is staff gated, with shared staff voice and no scoring or storage side effects', () => {
  const ui = read(worlds+'GreetingsPreview.tsx')
  assert.match(ui,/status !== 'authenticated'.*role !== 'TEACHER' && role !== 'SCHOOL_ADMIN'/)
  assert.match(ui,/canShowModel\(step\)/)
  assert.match(ui,/intro \? <StudentFilm mapHref=\{student /)
  assert.doesNotMatch(ui,/Preview teaching|<video[^>]* controls(?!=)/)
  assert.match(ui,/if \(student\) await finishFilm!\(\)/)
  const studentFilm=ui.slice(ui.indexOf('function StudentFilm('),ui.indexOf('export function Classroom('))
  assert.match(studentFilm,/controls=\{false\}/)
  assert.match(studentFilm,/onSeeking=/)
  assert.match(studentFilm,/onKeyDown=\{e=>e\.preventDefault\(\)\}/)
  assert.match(studentFilm,/onEnded=\{e=>/)
  assert.doesNotMatch(studentFilm,/<video[^>]*controls(?!=)/)
  assert.match(ui,/useStoryVoice\(id, locale, student\?'student':'staff', undefined, !intro\)/)
  const media = path.resolve(__dirname,'../../client/public/lessons/spoken-v2/class-02/level-01/greetings-and-manners-introduction.mp4')
  assert.equal(fs.statSync(media).size,9115492)
  assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(media)).digest('hex'),
    '96dfb43617d6711ab6ab05aef296aeb86207388e3be3b4b1cd605a3b918b00b8')
  const sessions=JSON.parse(read(source+'greetings-turns.json'))
  assert.deepEqual(sessions.map(s=>s.id),unit.sessions.map(s=>s.id))
  for(const s of sessions.filter(s=>s.independent))assert.ok(s.turns.every(t=>t.model===null))
  assert.doesNotMatch(ui,/localStorage|sessionStorage|fetch\(|progressService|MediaRecorder|assessment\.expected/)
  const layout=read(worlds+'greetings.module.css')
  assert.match(layout,/@media\(min-width:821px\)/)
  assert.match(layout,/@media\(max-width:820px\)/)
  assert.match(layout,/grid-template-columns:minmax\(0,\.92fr\) minmax\(0,1\.08fr\)/)
  for (const file of ['client/app/school/spoken-v2/story/[id]/page.tsx','client/features/lessons/SpokenCurriculumPlan.tsx']) assert.ok(read(file).includes(id))
  assert.match(read(source+'teaching-registry.ts'),/prompts:greetingsPrompts/)
  assert.match(layout,/prefers-reduced-motion/)
})
