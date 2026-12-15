import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
const shared = await read('../../features/lessons/grades/kg/future-level-drafts.ts')
const class1Plan = await read('../../features/lessons/grades/class-01/level-02/teaching-plan.ts')
const class1Activities = await read('../../features/lessons/grades/class-01/level-02/activities.ts')
const class1Config = await read('../../features/lessons/grades/class-01/level-02/config.ts')
const kgCatalog = await read('../../../backend/src/kg/student-continuation-catalog.ts')
const kgContinuationController = await read('../../../backend/src/controllers/kg-continuation.controller.ts')
const level6StudentRoute = await read('../../app/student/kg/level-6/page.tsx')
const studentResume = await read('../../app/student/continue/page.tsx')

test('KG Level 6 stays unpublished and uses the principal-approved student release gate while KG7–10 remain drafts', async () => {
  assert.match(shared, /export const KG_FUTURE_DRAFTS/)
  assert.match(shared, /approved: false/)
  assert.match(shared, /introStoryboard:/)
  assert.match(shared, /visualBriefs:/)
  assert.match(shared, /teacherReview:/)
  assert.match(shared, /evidence: 'Spoken homework/)
  assert.match(shared, /no family evidence submission|non-recorded speaking homework|no family recording/)
  const level6Activities = await read('../../features/lessons/grades/kg/level-06/activities.ts')
  const level6Config = await read('../../features/lessons/grades/kg/level-06/config.ts')
  const level6Experience = await read('../../features/lessons/grades/kg/level-06/LevelExperience.tsx')
  const level6StudentExperience = await read('../../features/lessons/grades/kg/level-06/StudentExperience.tsx')
  assert.match(level6Activities, /'A', 'E', 'I', 'O', 'U'/)
  assert.match(level6Config, /"studentPlayable": false/)
  assert.match(level6Config, /"staffOnlyPreview": true/)
  assert.match(level6Config, /"studentReleaseGate": "kg-level6-principal-approval"/)
  assert.match(level6Experience, /<video[\s\S]*?src=\{videoUrl\}[\s\S]*?controls[\s\S]*?playsInline[\s\S]*?aria-label="KG Level 6 vowels introduction preview"/)
  assert.match(level6StudentExperience, /Say the vowel/)
  assert.match(level6StudentExperience, /completeIntro\(6, true, videoTicket\)/)
  assert.match(level6StudentExperience, /kgContinuationStudentService\.acknowledge\(6/)
  assert.match(level6StudentExperience, /updated\.activity\.letter/)
  assert.match(level6StudentExperience, /microphoneFailureMessage/)
  assert.match(level6StudentRoute, /level=\{6\}/)
  assert.match(level6StudentRoute, /studentMode: true/)
  assert.doesNotMatch(level6StudentExperience, /Next vowel|Next letter/)
  assert.doesNotMatch(level6Experience, /family/)

  for (let level = 7; level <= 10; level++) {
    const next = level === 10
      ? 'export function kgFutureDraft'
      : 'level: ' + (level + 1) + ','
    const start = shared.indexOf('level: ' + level + ',')
    assert.ok(start >= 0, 'missing level ' + level)
    const end = level === 10
      ? shared.indexOf('export function kgFutureDraft', start + 10)
      : shared.indexOf(next, start + 10)
    assert.ok(end > start, 'missing next stage ' + level)
    const section = shared.slice(start, end)
    assert.equal((section.match(/\{ mode: '/g) || []).length, 8, 'need 8 real authored beats at KG' + level)
    assert.match(section, /mode: 'tap-picture'/)
    assert.match(section, /mode: 'repeat-after-julie'/)
    assert.match(section, /mode: 'listen-and-find'/)
    assert.match(section, /mode: 'guided-dialogue'/)
    const code = String(level).padStart(2, '0')
    const [activities, config, interactions, assets] = await Promise.all([
      read('../../features/lessons/grades/kg/level-' + code + '/activities.ts'),
      read('../../features/lessons/grades/kg/level-' + code + '/config.ts'),
      read('../../features/lessons/grades/kg/level-' + code + '/interactions.ts'),
      read('../../features/lessons/grades/kg/level-' + code + '/assets.json'),
    ])
    assert.ok(activities.includes('kgFutureDraftActivities(' + level + ')'))
    assert.match(config, /"studentPlayable": false/)
    assert.match(config, /"syllabusVerified": false/)
    assert.match(config, /"introMustComplete": true/)
    assert.match(interactions, /"guided-dialogue"/)
    if (level === 7) {
      assert.match(assets, /"introVideo": "\/lessons\/kg\/level-07\/two-letter-words-intro\.mp4"/)
      assert.match(assets, /"images": \[\s*"\/lessons\/kg\/level-07\/classroom-background\.png"\s*\]/)
    } else {
      assert.match(assets, /"introVideo": null/)
      assert.match(assets, /"images": \[\]/)
    }
  }
})

test('KG Level 6 uses principal approval and preserves the environment-gated Level 7 pilot', () => {
  assert.match(kgCatalog, /KG_LEVEL7_STUDENT_ENABLED = process\.env\.KG_LEVEL7_STUDENT_ENABLED !== 'false'/)
  assert.match(kgCatalog, /KG_CONTINUATION_LEVELS = \(KG_LEVEL7_STUDENT_ENABLED \? \[3, 4, 5, 6, 7\] : \[3, 4, 5, 6\]\)/)
  assert.match(kgContinuationController, /level === 6 && !level6ReleaseApproved/)
  assert.match(kgContinuationController, /level !== 6 \|\| level6Released/)
  assert.match(studentResume, /nextKGStudentRoute\(\)/)
})

test('Class 1 Balbharati 1.2–1.6 draft has references, optional bilingual scaffolds, new revision and no student publication', () => {
  for (const chapter of ['1.2', '1.3', '1.4', '1.5', '1.6']) {
    assert.ok(class1Plan.includes("chapter: '" + chapter + "'"), 'missing ' + chapter)
  }
  assert.match(class1Plan, /hintHi/)
  assert.match(class1Plan, /hintMr/)
  assert.match(class1Plan, /CLASS1_LEVEL2_STORYBOARD/)
  assert.match(class1Plan, /CLASS1_LEVEL2_ART_BRIEFS/)
  assert.equal((class1Plan.match(/approved: false \}/g) || []).length, 6)
  assert.match(class1Activities, /\.\.\.class1DraftActivities\(2\)/)
  assert.match(class1Activities, /\.\.\.CLASS1_LEVEL2_REVIEW_ACTIVITIES/)
  assert.match(class1Config, /"studentPlayable": false/)
  assert.match(class1Config, /"syllabusVerified": false/)
  assert.match(class1Config, /"introMustComplete": true/)
})
