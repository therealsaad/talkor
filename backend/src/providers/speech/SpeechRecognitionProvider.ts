export interface SpeechRecognitionProvider {
  name: string
  /** Transcribes audio (base64) to text; an empty transcript means no speech was detected. */
  transcribe(input: {
    audioBase64: string
    mimeType?: string
    durationMs?: number
    signal?: AbortSignal
    detectLanguage?: boolean
    languageCode?: 'en-IN' | 'hi-IN' | 'mr-IN'
  }): Promise<{
    transcript: string | null
    available: boolean
    languageCode?: 'en-IN' | 'hi-IN' | 'mr-IN'
    confidence?: number
    latencyMs?: number
    provider?: string
    model?: string
  }>
}
