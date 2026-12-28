import { performance } from 'node:perf_hooks'
import { env } from '../config/env'
import { guidedSteps } from '../curriculum/spoken-v2/guided-classroom'
import { classroomGreeting } from '../curriculum/spoken-v2/classroom-greetings'
import { guidedSocialReply, guidedConversation } from '../services/guided-classroom-conversation'
import { teacherContractVersion } from '../services/teacher-brain-client'

async function main() {
    if (env.isProd || process.env.TALKORA_GUIDED_LOAD_TEST_ACK !== 'LOCAL_SYNTHETIC') throw Error('Use explicit LOCAL_SYNTHETIC acknowledgement on a non-production local brain')
    if (process.env.TALKORA_TEACHER_CONTRACT_V2 !== 'true' || process.env.TALKORA_GUIDED_QWEN_ENABLED !== 'true' || process.env.TALKORA_GUIDED_CONVERSATION_ENABLED !== 'true') throw Error('Enable the versioned local Qwen contract and both conversation flags')
    const concurrency = Number(process.env.TALKORA_GUIDED_LOAD_CONCURRENCY || 2), total = Number(process.env.TALKORA_GUIDED_LOAD_TURNS || 12)
    if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 8 || !Number.isInteger(total) || total < 1 || total > 40) throw Error('Concurrency must be 1–8 and turns 1–40')
    const step = guidedSteps.find(s => s.id.endsWith('s04-t06'))!
    const scenarios = [{ id: 'greeting-en', text: 'Assalamualaikum', locale: 'en' }, { id: 'greeting-hi', text: 'आप कैसे हैं', locale: 'hi' }, { id: 'greeting-mr', text: 'नमस्कार', locale: 'mr' }, { id: 'definition-en', text: 'What is a bag?', locale: 'en' }, { id: 'definition-hi', text: 'बैग क्या है', locale: 'hi' }, { id: 'definition-mr', text: 'दप्तर म्हणजे काय', locale: 'mr' }] as const
    let next = 0, valid = 0
    const timings: number[] = [], failures: Record<string, number> = {}
    await Promise.all(Array.from({ length: concurrency }, async () => {
        while (true) {
            const i = next++
            if (i >= total) return
            const scenario = scenarios[i % scenarios.length], start = performance.now(), signal = AbortSignal.timeout(9000)
            try {
                const greeting = classroomGreeting(scenario.text, scenario.locale)
                const result = greeting ? await guidedSocialReply(step, greeting, signal) : await guidedConversation(step, scenario.text, scenario.locale, signal)
                const passed = typeof result === 'string' ? !!result : result?.source === 'QWEN_CONVERSATION'
                if (passed) valid++; else failures[scenario.id] = (failures[scenario.id] || 0) + 1
            } catch { failures[scenario.id] = (failures[scenario.id] || 0) + 1 }
            finally { timings.push(performance.now() - start) }
        }
    }))
    timings.sort((a, b) => a - b)
    const percentile = (p: number) => Math.round(timings[Math.min(timings.length - 1, Math.ceil(timings.length * p) - 1)] || 0)
    console.log(JSON.stringify({ contract: teacherContractVersion(), concurrency, total, validatedQwenReplies: valid, failedOrFallback: total - valid, failures, p50Ms: percentile(.5), p95Ms: percentile(.95), maxMs: percentile(1), scope: 'Local synthetic model-only probe; not classroom, semantic correctness, STT/TTS or school capacity certification' }, null, 2))
    if (valid !== total) process.exitCode = 1
}
void main().catch(error => { console.error(error instanceof Error ? error.message : 'Synthetic probe failed'); process.exitCode = 1 })
