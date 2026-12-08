const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readLevelConfig } = require('../read-level-config.cjs');
test('110-level verifier reads the shared Class 2 TypeScript contract without duplicating its objectives', () => {
  const config = readLevelConfig(path.resolve(__dirname, '../../client/features/lessons/grades/class-02/level-01/config.ts'));
  assert.equal(config.id, 'g02-l01');
  assert.equal(config.syllabus.objectives.length, 7);
  assert.equal(config.studentPlayable, false);
  assert.equal(config.syllabus.syllabusVerified, false);
});
