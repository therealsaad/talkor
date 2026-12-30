import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { formatLearningDuration } from '../../lib/learning-duration.ts'
test('unmeasured is distinct from zero, and totals preserve seconds', () => {
  assert.equal(formatLearningDuration(null), 'No time recorded')
  assert.equal(formatLearningDuration(undefined), 'No time recorded')
  assert.equal(formatLearningDuration(0), '0s')
  assert.equal(formatLearningDuration(30), '30s')
  assert.equal(formatLearningDuration(90), '1m 30s')
  assert.equal(formatLearningDuration(3630), '1h 30s')
})
test('report print excludes portal chrome and preserves palette/motion settings', () => {
  const css = readFileSync(new URL('../../app/educator.css', import.meta.url), 'utf8')
  assert.match(css, /@page\s*\{\s*size: A4/)
  assert.match(css, /\.educator-shell:has\(\.a4-report\) \.educator-topbar/)
  assert.match(css, /prefers-reduced-motion: reduce/)
  assert.match(css, /overflow-y: auto/)
})

test('report has accessible interactive history and a multi-page printable layout', () => {
  const report = readFileSync(new URL('../../components/school/evidence-report.tsx', import.meta.url), 'utf8')
  const css = readFileSync(new URL('../../app/educator.css', import.meta.url), 'utf8')
  assert.match(report, /Last 90 days/)
  assert.match(report, /aria-pressed=\{metric === x.key\}/)
  assert.match(report, /View activity data/)
  assert.match(report, /window\.setInterval\(refresh, 60_000\)/)
  assert.match(css, /scrollbar-color: rgba\(255,255,255,\.24\) transparent/)
  assert.match(css, /break-inside:auto/)
})
