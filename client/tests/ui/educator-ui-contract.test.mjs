import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const root = new URL('../../components/educator-ui/', import.meta.url)

test('educator UI exports the isolated component library', async () => {
  const [barrel, pageHeader, dashboard, table, status, pagination, filters, dialog, state, charts] = await Promise.all([
    readFile(new URL('index.ts', root), 'utf8'),
    readFile(new URL('page-header.tsx', root), 'utf8'),
    readFile(new URL('dashboard.tsx', root), 'utf8'),
    readFile(new URL('data-table.tsx', root), 'utf8'),
    readFile(new URL('status-indicator.tsx', root), 'utf8'),
    readFile(new URL('pagination-controls.tsx', root), 'utf8'),
    readFile(new URL('filter-and-form.tsx', root), 'utf8'),
    readFile(new URL('dialog.tsx', root), 'utf8'),
    readFile(new URL('application-state.tsx', root), 'utf8'),
    readFile(new URL('charts.tsx', root), 'utf8'),
  ])
  const source = [barrel, pageHeader, dashboard, table, status, pagination, filters, dialog, state, charts].join('\n')
  for (const exportName of [
    'PageHeader',
    'MetricCard',
    'SectionCard',
    'ProgressIndicator',
    'DataTable',
    'StatusIndicator',
    'PaginationControls',
    'FilterBar',
    'FormField',
    'ConfirmDialog',
    'LoadingSkeleton',
    'ApplicationState',
    'BarChart',
    'TrendChart',
    'DonutChart',
  ]) {
    assert.match(source, new RegExp(exportName))
  }
})

test('educator UI uses the approved theme fallbacks', async () => {
  const css = await readFile(new URL('educator-ui.module.css', root), 'utf8')
  for (const token of [
    '--talkora-primary',
    '--talkora-primary-dark',
    '--talkora-ocean',
    '--talkora-sky',
    '--talkora-sky-soft',
    '--talkora-mint',
    '--talkora-background',
    '--talkora-surface',
    '--talkora-text',
    '--talkora-text-muted',
    '--talkora-border',
    '--talkora-success',
    '--talkora-warning',
    '--talkora-danger',
  ]) {
    assert.ok(css.includes(token), `missing theme fallback ${token}`)
  }
})

test('chart and progress components have insufficient-data handling', async () => {
  const [charts, dashboard] = await Promise.all([
    readFile(new URL('charts.tsx', root), 'utf8'),
    readFile(new URL('dashboard.tsx', root), 'utf8'),
  ])
  assert.match(charts, /Insufficient data/)
  assert.match(charts, /value == null/)
  assert.match(dashboard, /unavailable/)
  assert.match(dashboard, /!Number\.isFinite/)
})

test('numeric components harden invalid values and pagination inputs', async () => {
  const [dashboard, pagination, charts] = await Promise.all([
    readFile(new URL('dashboard.tsx', root), 'utf8'),
    readFile(new URL('pagination-controls.tsx', root), 'utf8'),
    readFile(new URL('charts.tsx', root), 'utf8'),
  ])
  assert.match(dashboard, /isInvalidNumericValue/)
  assert.match(pagination, /Number\.isFinite/)
  assert.match(pagination, /Math\.min\(safePage/)
  assert.match(charts, /datum\.value >= 0/)
  assert.match(charts, /useId/)
})

test('dialog accessibility uses a unique title ID for each instance', async () => {
  const [wrapper, primitive] = await Promise.all([
    readFile(new URL('dialog.tsx', root), 'utf8'),
    readFile(new URL('../../components/portal/portal-dialog.tsx', import.meta.url), 'utf8'),
  ])
  assert.doesNotMatch(wrapper, /portal-dialog-title/)
  assert.match(primitive, /const titleId = useId\(\)/)
  assert.match(primitive, /aria-labelledby=\{titleId\}/)
  assert.match(primitive, /<h2 id=\{titleId\}/)
})
