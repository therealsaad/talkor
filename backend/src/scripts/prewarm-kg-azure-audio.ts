import 'dotenv/config'
import { getKGPrewarmPlan } from './kg-azure-prewarm-plan'

/**
 * Default is a zero-cost planning report. The former command immediately
 * incurred Azure/S3 operations whenever keys were configured, contrary to the
 * mandatory school approval gate. --apply is an explicit reviewed operator step.
 */
async function main() {
  const arguments_ = process.argv.slice(2)
  if (arguments_.some(value => !['--dry-run', '--apply'].includes(value)) ||
      (arguments_.includes('--dry-run') && arguments_.includes('--apply'))) {
    throw new Error('Usage: pnpm run kg:azure:warm (dry run), or pnpm exec tsx src/scripts/prewarm-kg-azure-audio.ts --apply')
  }

  const plan = getKGPrewarmPlan()
  const levels = Object.fromEntries(
    [1, 2, 3, 4, 5].map(level => [level, plan.lines.filter(line => line.level === level).length]),
  )
  const apply = arguments_.includes('--apply')
  // Never print secrets or the actual child-facing lines into CI logs.
  console.log(JSON.stringify({
    mode: apply ? 'approved-apply' : 'DRY_RUN_NO_PROVIDER_CALLS',
    contentSha256: plan.manifestSha256,
    fixedLineCount: plan.lines.length,
    levels,
    profile: plan.voiceProfile,
  }))
  if (!apply) {
    console.log('DRY RUN: no Azure synthesis, S3 reads/writes or credential access.')
    console.log('Legacy Azure prewarm is report-only. New recordings use Priya.')
    return
  }

  throw new Error('Azure prerecorded batches are retired. Use the reviewed Priya curriculum audio pipeline; existing S3 assets are unchanged.')
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : 'KG warmup failed')
  process.exitCode = 1
})
