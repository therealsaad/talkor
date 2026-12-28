const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ts = require('../../client/node_modules/typescript');
const root = path.resolve(__dirname, '../..');
const directory = path.join(root, 'client/features/lessons/grades/class-02/level-01');
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  if (file.endsWith('.json')) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const exports = {};
  cache.set(file, exports);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { exports, require: spec => {
    const target = path.resolve(path.dirname(file), spec);
    assert.ok(!path.relative(root, target).startsWith('..'));
    return load(path.extname(target) ? target : target + '.ts');
  } }, { timeout: 1000 });
  return exports;
}
const contract = load(path.join(root, 'artifacts/class2-education-quality/g02-l01-contract-draft.json'));
test('D1–D9: contract coverage, ordering, independent task and closed publication gates', () => {
  const { config } = load(path.join(directory, 'config.ts'));
  const { draftLessonFlow: beats } = load(path.join(directory, 'activities.ts'));
  const { class2TeachingScenes: scenes, class2SceneEnvironments: environments } = load(path.join(directory, 'scene-catalog.ts'));
  assert.equal(contract.objectives.length, 7); assert.equal(contract.activities.length, 12); assert.equal(contract.homework.length, 3);
  assert.equal(config.learningPolicy.homeworkRequired, true); assert.equal(config.studentPlayable, false); assert.equal(config.staffOnlyPreview, true);
  assert.equal(contract.reviewStatus, 'draft'); assert.equal(contract.source.status, 'unverified');
  assert.equal(beats.length, 10); assert.equal(scenes.length, 10); assert.equal(Object.keys(environments).length, 6);
  const keys = new Set(contract.activities.map(a => a.key));
  assert.equal(new Set(scenes.flatMap(s => s.activityIds)).size, 12);
  for (const scene of scenes) for (const key of scene.activityIds) assert.ok(keys.has(key));
  assert.equal(contract.activities.filter(a => a.key.includes('-vocab-')).length, 5);
  for (const a of contract.activities.filter(a => a.key.includes('-vocab-'))) assert.ok(a.teachingIntroduction);
  assert.ok(contract.activities.some(a => a.key.includes('sentence-frame') && a.type === 'SPEAKING'));
  const independent = contract.activities.find(a => a.key.includes('independent-feeling'));
  assert.deepEqual(independent.evidence, ['INDEPENDENT_ENGLISH_RESPONSE']);
  assert.doesNotMatch(independent.prompt, /repeat|say after me/i);
  assert.ok(contract.activities.findIndex(a => a.type === 'LISTENING') < contract.activities.findIndex(a => a.key.endsWith('chapter-school-return')));
  assert.match(beats.find(b => b.id === 'holiday-memory').objective, /holiday/);
  assert.doesNotMatch(beats.find(b => b.id === 'holiday-memory').prompt, /feel/);
});
test('D1/D8: every draft audio line binds to a real activity or homework and includes recovery slots', () => {
  const { class2AudioProductionManifest: lines } = load(path.join(directory, 'audio-production-manifest.ts'));
  const { draftLessonFlow: beats } = load(path.join(directory, 'activities.ts'));
  assert.equal(lines.length, contract.activities.length * 8 + contract.homework.length);
  assert.equal(new Set(lines.map(l => l.audioId)).size, lines.length);
  for (const a of contract.activities) {
    const own = lines.filter(l => l.activityId === a.key);
    assert.equal(own.length, 8);
    for (const suffix of ['recovery', 'silence', 'unexpected-question']) assert.ok(own.some(l => l.audioId === `${a.key}-${suffix}-v1`));
  }
  for (const beat of beats) {
    const own = lines.filter(l => beat.activityKeys.includes(l.activityId) || beat.id === 'homework-conclusion' && l.homeworkIndex);
    assert.deepEqual(Array.from(beat.fixedAudioIds || []).sort(), Array.from(own, l => l.audioId).sort());
  }
  for (const line of lines) { assert.equal(line.cacheEligible, false); assert.equal(line.reviewStatus, 'draft-unreviewed'); }
});
