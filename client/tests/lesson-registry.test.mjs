import assert from 'node:assert/strict'
import { access, readFile } from 'node:fs/promises'
import { test } from 'node:test'
import ts from 'typescript'

const root = new URL('../', import.meta.url)
const read = (path) => readFile(new URL(path, root), 'utf8')
const registrySource = await read('features/lessons/registry.ts')
const compiled = ts.transpileModule(registrySource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

const canonicalExperience = function CanonicalKGLevel1() {}
const moduleFor = (request) => {
  const match = /^\.\/grades\/(kg|class-(\d{2}))\/level-(\d{2})$/.exec(request)
  if (!match) throw new Error(`Unexpected registry import: ${request}`)
  const grade = match[1] === 'kg' ? 0 : Number(match[2])
  const level = Number(match[3])
  const playable = grade === 0 && level === 1
  return {
    config: {
      id: `g${String(grade).padStart(2, '0')}-l${String(level).padStart(2, '0')}`,
      grade,
      level,
      editorialStatus: playable ? 'existing-runtime' : 'draft',
      studentPlayable: playable,
      staffOnlyPreview: !playable,
      ...(grade === 0 && level === 6 ? { studentReleaseGate: 'kg-level6-principal-approval' } : {}),
    },
    LevelExperience: playable ? canonicalExperience : function DraftOnlyExperience() {},
  }
}
const registry = {}
new Function('exports', 'require', compiled)(registry, moduleFor)

test('registry contains exactly the 110 canonical grade and level addresses', () => {
  const expected = []
  for (let grade = 0; grade <= 10; grade++) {
    for (let level = 1; level <= 10; level++) expected.push(registry.workspaceId(grade, level))
  }
  assert.equal(registry.WORKSPACE_ADDRESSES.length, 110)
  assert.equal(new Set(registry.WORKSPACE_ADDRESSES).size, 110)
  assert.deepEqual([...registry.WORKSPACE_ADDRESSES].sort(), expected.sort())
  assert.equal(registry.workspaceId(-1, 1), null)
  assert.equal(registry.workspaceId(0, 11), null)
})

test('KG Level 1 resolves to the canonical playable implementation and drafts stay locked', async () => {
  const workspace = await registry.loadStudentWorkspace(0, 1)
  assert.equal(workspace.config.id, 'g00-l01')
  assert.equal(workspace.LevelExperience, canonicalExperience)
  await assert.rejects(registry.loadStudentWorkspace(0, 2), /not available to students/)
  await assert.rejects(registry.loadStudentWorkspace(0, 3), /not available to students/)
  await assert.rejects(registry.loadStudentWorkspace(4, 1), /not available to students/)
  const gatedLevel6 = await registry.loadStudentWorkspace(0, 6)
  assert.equal(gatedLevel6.config.studentPlayable, false)
  assert.equal(gatedLevel6.config.studentReleaseGate, 'kg-level6-principal-approval')
})

test('student lessons keep the shared bridge while old staff URLs use the isolated explorer', async () => {
  const [route, bridge, canonical, preview, level1Preview, activityPreview, config] = await Promise.all([
    read('app/student/kg/page.tsx'),
    read('features/lessons/RegisteredLevelExperience.tsx'),
    read('features/lessons/grades/kg/level-01/LevelExperience.tsx'),
    read('app/school/kg-preview/page.tsx'),
    read('app/school/kg-preview/level-1/page.tsx'),
    read('app/school/kg-preview/level-3/[letter]/page.tsx'),
    read('features/lessons/grades/kg/level-01/config.ts'),
  ])
  assert.match(route, /RegisteredLevelExperience/)
  assert.match(route, /grade=\{0\}/)
  assert.match(route, /level=\{1\}/)
  assert.doesNotMatch(route, /function KGAlphabetLesson\(/)
  assert.match(bridge, /loadStudentWorkspace\(grade, level\)/)
  assert.match(canonical, /export function KGAlphabetLesson/)
  assert.doesNotMatch(canonical, /LevelDraftPreview/)
  assert.match(preview, /CurriculumExplorerPage/)
  assert.doesNotMatch(preview, /requestKGMicrophone|MediaRecorder|<Level\d?Experience/)
  assert.match(level1Preview, /CurriculumExplorerPage/)
  assert.doesNotMatch(level1Preview, /requestKGMicrophone|MediaRecorder|<Level\d?Experience/)
  assert.match(level1Preview, /initialLevel=\{1\}/)
  assert.match(activityPreview, /CurriculumExplorerPage/)
  assert.doesNotMatch(activityPreview, /requestKGMicrophone|MediaRecorder|<Level\d?Experience/)
  assert.match(activityPreview, /initialLevel=\{3\}/)
  assert.match(config, /"studentPlayable": true/)
  assert.match(config, /"staffOnlyPreview": false/)
})

test('KG Level 3 stays a student-locked draft while its legacy staff URL opens read-only rehearsal', async () => {
  const [route, intro, config] = await Promise.all([
    read('app/school/kg-preview/level-3/[letter]/page.tsx'),
    read('app/school/kg-preview/level-3/page.tsx'),
    read('features/lessons/grades/kg/level-03/config.ts'),
  ])
  assert.match(route, /CurriculumExplorerPage/)
  assert.match(route, /initialLevel=\{3\}/)
  assert.doesNotMatch(route, /requestKGMicrophone|MediaRecorder|<Level\d?Experience/)
  assert.match(intro, /CurriculumExplorerPage/)
  assert.doesNotMatch(intro, /requestKGMicrophone|MediaRecorder|<Level\d?Experience/)
  assert.match(intro, /initialLevel=\{3\}/)
  assert.match(config, /"studentPlayable": false/)
  assert.match(config, /"staffOnlyPreview": true/)
  assert.match(config, /"editorialStatus": "draft"/)
  await assert.rejects(registry.loadStudentWorkspace(0, 3), /not available to students/)
})

test('old KG lesson implementation paths were removed after imports moved', async () => {
  for (const path of [
    'components/student/kg/animated-miss-julie.tsx',
    'components/student/kg/kg-alphabet-map.tsx',
    'services/kg-alphabet-service.ts',
    'services/kg-alphabet-preview.ts',
    'hooks/use-kg-ambience.ts',
    'lib/kg-ambience.ts',
    'lib/kg-request.ts',
  ]) {
    await assert.rejects(access(new URL(path, root)))
  }
})
