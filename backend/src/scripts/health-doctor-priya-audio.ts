import 'dotenv/config'
/** Class 5 Level 2 — Health and the Doctor Priya v7 narration generator & S3 verifier.
 * Generates warm, longer, polite Miss Julie narration clips matching health-and-doctor.json
 * hashes so S3-first playback hits cleanly in production (with Azure TTS fallback).
 *
 * Dry run by default. Local development/staging only; never writes to MongoDB.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'
import {
  HEALTH_DOCTOR_DATA,
  HEALTH_DOCTOR_REVISION,
  buildHealthDoctorAudioKey,
} from '../curriculum/spoken-v2/health-and-doctor'
import { SPOKEN_PRIYA_VOICE } from '../curriculum/spoken-v2/fixed-narration-manifest'
import { parsePriyaHealth, checkPriyaHealth } from '../services/priya-tts-health'
import { hasExpectedAudioHeader } from '../services/voice-audio-format'
import { S3Service } from '../services/S3Service'
import { fetchPriya } from '../config/voice-service-origins'

type NarrationItem = {
  id: string
  category: 'session' | 'core-vocab' | 'extended-vocab' | 'sound-word'
  text: string
  textHash: string
  voice: typeof SPOKEN_PRIYA_VOICE
  language: 'en-IN'
  revision: string
  tempo: 1
  output: string
  s3Key: string
}

const sha256 = (b: Buffer | string) => createHash('sha256').update(b).digest('hex')

function buildItems(): NarrationItem[] {
  const rev = HEALTH_DOCTOR_REVISION
  const items: NarrationItem[] = []
  const make = (id: string, category: NarrationItem['category'], text: string): NarrationItem => {
    const key = buildHealthDoctorAudioKey(id, text, rev)
    return {
      id,
      category,
      text,
      textHash: key.textHash,
      voice: SPOKEN_PRIYA_VOICE,
      language: 'en-IN',
      revision: rev,
      tempo: 1,
      output: key.output,
      s3Key: key.s3Key,
    }
  }

  for (const s of HEALTH_DOCTOR_DATA.sessions) {
    items.push(make(s.id, 'session', s.teacherPrompt.en))
  }
  for (const v of HEALTH_DOCTOR_DATA.coreVocabulary) {
    items.push(
      make(
        `spoken-v2-g05-l02-vocab-${v.word}`,
        'core-vocab',
        `Let us politely learn the word ${v.word}. ${v.meaningEn} For example: ${v.example} ${v.misunderstandingHint}`,
      ),
    )
  }
  for (const v of HEALTH_DOCTOR_DATA.extendedVocabulary) {
    items.push(
      make(
        `spoken-v2-g05-l02-ext-${v.word}`,
        'extended-vocab',
        `Here is a helpful bonus word: ${v.word}. ${v.meaningEn} Thank you for listening so carefully.`,
      ),
    )
  }
  for (const w of [
    ...HEALTH_DOCTOR_DATA.pronunciationLab.pSounds.words,
    ...HEALTH_DOCTOR_DATA.pronunciationLab.tkSounds.words,
  ]) {
    items.push(
      make(
        `spoken-v2-g05-l02-sound-${w}`,
        'sound-word',
        `Please listen gently and say: ${w}. Once more, nice and clear: ${w}.`,
      ),
    )
  }
  return items
}

function validLocal(line: NarrationItem, bytes: Buffer, meta: Record<string, unknown>) {
  return (
    meta.voice === line.voice &&
    meta.textHash === line.textHash &&
    meta.sha256 === sha256(bytes) &&
    meta.language === line.language &&
    meta.revision === line.revision &&
    meta.tempo === line.tempo &&
    bytes.length <= 4 * 1024 * 1024 &&
    hasExpectedAudioHeader(bytes, 'audio/wav')
  )
}

async function main() {
  const args = process.argv.slice(2)
  const generate = args.includes('--generate')
  const upload = args.includes('--upload')
  const checkLocal = args.includes('--check-local')
  const verify = args.includes('--verify')
  const all = args.includes('--all')
  const onlySessions = args.includes('--sessions-only')
  const ops = [generate, upload, checkLocal, verify].filter(Boolean)
  if (ops.length > 1) throw Error('Choose only one operation: --generate | --check-local | --upload | --verify')

  const outIdx = args.indexOf('--out')
  const dir = path.resolve(
    outIdx >= 0 && args[outIdx + 1]
      ? args[outIdx + 1]
      : `tmp/spoken-v2-health-doctor-${HEALTH_DOCTOR_REVISION}`,
  )

  const catalog = buildItems()
  const scoped = onlySessions ? catalog.filter(i => i.category === 'session') : catalog
  const lines = all || onlySessions ? scoped : scoped.slice(0, 1)

  if (!generate && !upload && !checkLocal && !verify) {
    console.log(JSON.stringify({
      mode: 'dry-run',
      voice: SPOKEN_PRIYA_VOICE,
      revision: HEALTH_DOCTOR_REVISION,
      outputDir: dir,
      totalCatalogClips: catalog.length,
      selectedCount: lines.length,
      lines,
    }, null, 2))
    return
  }

  if (process.env.NODE_ENV === 'production') throw Error('Local development/staging only')

  const readLocal = async () => {
    const files = await Promise.all(lines.map(async line => {
      const dest = path.join(dir, line.output)
      const bytes = await fs.readFile(dest)
      const meta = JSON.parse(await fs.readFile(dest + '.json', 'utf8'))
      if (!validLocal(line, bytes, meta)) throw Error('Invalid narration provenance: ' + line.id)
      return { line, bytes, digest: sha256(bytes) }
    }))
    const reviewHash = sha256(JSON.stringify(files.map(({ line, digest }) => ({
      key: line.s3Key,
      sha256: digest,
      textHash: line.textHash,
      tempo: line.tempo,
    }))))
    return { files, reviewHash }
  }

  if (checkLocal) {
    const { files, reviewHash } = await readLocal()
    console.log(JSON.stringify({ mode: 'local-check', revision: HEALTH_DOCTOR_REVISION, count: files.length, reviewHash }, null, 2))
    return
  }

  if (generate) {
    if (process.env.TALKORA_SPOKEN_V2_GENERATE !== 'YES') {
      throw Error('Set TALKORA_SPOKEN_V2_GENERATE=YES to confirm Priya TTS generation')
    }
    const probe = await fetchPriya('/health', { redirect: 'error', signal: AbortSignal.timeout(7000) })
    if (!probe.ok) throw Error(`Priya health unavailable (HTTP ${probe.status}). Check AI_SERVICE_URL / Priya TTS server.`)
    const health = parsePriyaHealth(await probe.json())
    const issues = checkPriyaHealth(health)
    if (health.voiceId !== SPOKEN_PRIYA_VOICE) throw Error(`Exact Priya v7 not ready: got ${health.voiceId}`)
    if (issues.length) throw Error('Exact Priya v7 not ready: ' + issues.join('; '))

    await fs.mkdir(dir, { recursive: true })
    for (const line of lines) {
      const dest = path.join(dir, line.output)
      let existing: Buffer | undefined
      try {
        existing = await fs.readFile(dest)
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
      }
      if (existing) {
        const meta = JSON.parse(await fs.readFile(dest + '.json', 'utf8'))
        if (!validLocal(line, existing, meta)) throw Error(`Invalid existing local file for ${line.id}; use a clean --out folder`)
        console.log('EXISTS', line.id)
        continue
      }

      const response = await fetchPriya('/v1/tts', {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          ...(process.env.AI_SERVICE_API_KEY ? { 'X-Service-API-Key': process.env.AI_SERVICE_API_KEY } : {}),
        },
        body: JSON.stringify({ text: line.text, voice: SPOKEN_PRIYA_VOICE, language: 'en-IN' }),
        signal: AbortSignal.timeout(900000),
      })
      if (!response.ok) throw Error(`Priya generation failed for ${line.id}: HTTP ${response.status}`)
      const bytes = Buffer.from(await response.arrayBuffer())
      if (!bytes.length || bytes.length > 4 * 1024 * 1024 || !hasExpectedAudioHeader(bytes, 'audio/wav')) {
        throw Error(`Invalid WAV received from Priya for ${line.id}`)
      }
      await fs.writeFile(dest, bytes, { flag: 'wx' })
      await fs.writeFile(
        dest + '.json',
        JSON.stringify({
          voice: line.voice,
          textHash: line.textHash,
          sha256: sha256(bytes),
          language: line.language,
          revision: line.revision,
          tempo: line.tempo,
        }),
        { flag: 'wx' },
      )
      console.log('GENERATED', line.id, `${bytes.length} bytes`)
    }
    console.log('DONE. Next: run with --check-local --all to compute reviewHash before S3 upload.')
    return
  }

  if (upload && (process.env.TALKORA_SPOKEN_V2_S3_WRITE !== 'YES' || process.env.TALKORA_SPOKEN_V2_AUDIO_CHECKED !== 'YES')) {
    throw Error('Set TALKORA_SPOKEN_V2_S3_WRITE=YES and TALKORA_SPOKEN_V2_AUDIO_CHECKED=YES before uploading to S3')
  }
  const { files, reviewHash } = await readLocal()
  if (upload && process.env.TALKORA_SPOKEN_V2_REVIEW_HASH !== reviewHash) {
    throw Error(`Set TALKORA_SPOKEN_V2_REVIEW_HASH=${reviewHash} after listening/checking local files`)
  }

  const verifyObject = async (item: (typeof files)[number]) => {
    const { line, bytes, digest } = item
    const existing = await S3Service.headAudio(line.s3Key)
    if (!existing) return false
    if (existing.sha256 !== digest || existing.contentLength !== bytes.length || existing.contentType !== 'audio/wav' || existing.serverSideEncryption !== 'AES256') {
      throw Error(`Existing S3 object differs; bump revision, never overwrite: ${line.id}`)
    }
    const remote = await S3Service.getAudio(line.s3Key)
    if (!remote || remote.length !== bytes.length || sha256(remote) !== digest || !hasExpectedAudioHeader(remote, 'audio/wav')) {
      throw Error(`Remote byte verification failed: ${line.id}`)
    }
    return true
  }

  const missing: typeof files = []
  for (const item of files) {
    if (await verifyObject(item)) console.log('VERIFIED', item.line.id)
    else missing.push(item)
  }
  if (verify && missing.length) {
    throw Error('Missing S3 objects: ' + missing.map(i => i.line.id).join(', '))
  }
  if (upload) {
    for (const item of missing) {
      const { line, bytes, digest } = item
      await S3Service.putAudio(
        line.s3Key,
        bytes,
        'audio/wav',
        { sha256: digest, voice: line.voice, textsha256: line.textHash, revision: line.revision, tempo: String(line.tempo) },
        '*',
      )
      if (!await verifyObject(item)) throw Error('Uploaded object not found: ' + line.id)
      console.log('UPLOADED AND VERIFIED', line.id)
    }
  }
}

main().catch(err => {
  console.error(err instanceof Error ? err.message : String(err))
  process.exit(1)
})
