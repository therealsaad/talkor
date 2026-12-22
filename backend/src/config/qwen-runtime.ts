/** Single installed classroom Qwen contract; remote/legacy providers remain separate. */
export const CANONICAL_QWEN_MODEL = 'qwen3:4b-instruct'
export const CANONICAL_QWEN_CONTEXT = 16384

export function canonicalQwenConfigured(): boolean {
  return (process.env.TALKORA_QWEN_EXPECTED_MODEL ?? CANONICAL_QWEN_MODEL).trim() === CANONICAL_QWEN_MODEL
}

export function class2LocalQwenConfigured(): boolean {
  return canonicalQwenConfigured() &&
    (process.env.CLASS2_LOCAL_QWEN_MODEL ?? CANONICAL_QWEN_MODEL).trim() === CANONICAL_QWEN_MODEL
}
