'use client'

import { useState, type FormEvent } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Keyboard,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Square,
  Volume2,
  Waves,
} from 'lucide-react'
import styles from './describing-people.module.css'

export type Class5MicState =
  | 'teaching'
  | 'listening'
  | 'detecting'
  | 'thinking'
  | 'retry'
  | 'accepted'
  | 'paused'
  | 'error'

export type SentenceMode = 'demo' | 'guided' | 'independent' | 'assessment'

type Props = {
  micState: Class5MicState
  locale: 'en' | 'hi' | 'mr'
  amplitude: number // 0..1 real mic RMS (never fake!)
  sentenceMode: SentenceMode
  sentenceTemplate: string
  demoSentence: string | null
  coreWords: readonly string[]
  hintLevel: number
  hints: readonly string[]
  partialTranscript: string
  finalTranscript: string
  feedbackMessage: string
  muted: boolean
  canManualFinish: boolean
  onMicClick: () => void
  onManualFinish: () => void
  onToggleMute: () => void
  onAccessibleSubmit: (text: string) => void
  onPreviewState?: (state: Class5MicState) => void
  showStatePreview?: boolean
}

const STATE_META: Record<
  Class5MicState,
  { color: string; label: Record<'en' | 'hi' | 'mr', string>; sub: Record<'en' | 'hi' | 'mr', string> }
> = {
  teaching: {
    color: 'teaching',
    label: { en: 'Miss Julie is speaking', hi: 'मिस जूली बोल रही हैं', mr: 'मिस ज्युली बोलत आहेत' },
    sub: { en: 'Listen closely — mic opens automatically after', hi: 'ध्यान से सुनो — इसके बाद माइक अपने-आप खुलेगा', mr: 'लक्ष देऊन ऐका — नंतर माइक आपोआप उघडेल' },
  },
  listening: {
    color: 'listening',
    label: { en: 'Your turn! Speak now', hi: 'तुम्हारी बारी! अब बोलो', mr: 'तुझी पाळी! आता बोल' },
    sub: { en: 'Speak naturally in English — brief pauses are okay', hi: 'सहज अंग्रेज़ी में बोलो — थोड़ा रुकना ठीक है', mr: 'सहज इंग्रजीत बोल — थोडे थांबणे चालते' },
  },
  detecting: {
    color: 'detecting',
    label: { en: 'Listening to you…', hi: 'तुम्हारी आवाज़ सुन रही हूँ…', mr: 'तुझा आवाज ऐकत आहे…' },
    sub: { en: 'Keep speaking — stops automatically when you finish', hi: 'बोलते रहो — पूरा होने पर अपने-आप रुकेगा', mr: 'बोलत राहा — पूर्ण झाल्यावर आपोआप थांबेल' },
  },
  thinking: {
    color: 'thinking',
    label: { en: 'Miss Julie is thinking…', hi: 'मिस जूली सोच रही हैं…', mr: 'मिस ज्युली विचार करत आहेत…' },
    sub: { en: 'Checking meaning, vocabulary & grammar with Qwen', hi: 'अर्थ, शब्द और व्याकरण जाँचा जा रहा है', mr: 'अर्थ, शब्द आणि व्याकरण तपासत आहे' },
  },
  retry: {
    color: 'retry',
    label: { en: 'Let’s try once more!', hi: 'एक बार फिर कोशिश करें!', mr: 'एकदा पुन्हा प्रयत्न करूया!' },
    sub: { en: 'Use the hint below — mic opens automatically', hi: 'नीचे दिया संकेत देखो — माइक अपने-आप खुलेगा', mr: 'खालील मदत पहा — माइक आपोआप उघडेल' },
  },
  accepted: {
    color: 'accepted',
    label: { en: 'Wonderful speaking!', hi: 'बहुत अच्छा बोला!', mr: 'शाब्बास! छान बोललेस!' },
    sub: { en: 'Moving to the next adventure scene…', hi: 'अगले दृश्य पर जा रहे हैं…', mr: 'पुढच्या दृश्यावर जात आहोत…' },
  },
  paused: {
    color: 'paused',
    label: { en: 'Ready when you are', hi: 'जब तैयार हों तब शुरू करें', mr: 'तयार झाल्यावर सुरू करा' },
    sub: { en: 'Tap the big mic to start hands-free speaking', hi: 'बोलना शुरू करने के लिए बड़ा माइक दबाओ', mr: 'बोलणे सुरू करण्यासाठी मोठा माइक दाबा' },
  },
  error: {
    color: 'error',
    label: { en: 'Mic or connection issue', hi: 'माइक या कनेक्शन की समस्या', mr: 'माइक किंवा कनेक्शनची अडचण' },
    sub: { en: 'Tap mic to retry or use accessible typing', hi: 'फिर कोशिश करो या नीचे टाइप करो', mr: 'पुन्हा प्रयत्न करा किंवा खाली टाइप करा' },
  },
}

const KNOWN_ADJECTIVES = new Set([
  'tall', 'taller', 'short', 'shorter', 'kind', 'kinder', 'funny', 'funnier',
  'honest', 'strong', 'stronger', 'shy', 'shyer', 'curly', 'curlier',
  'friendly', 'friendlier', 'helpful', 'cheerful', 'patient', 'polite',
  'brave', 'creative', 'quiet', 'quieter', 'talkative', 'caring',
  'generous', 'responsible', 'hardworking', 'respectful', 'nice', 'good',
  'happy', 'smart', 'sweet', 'warm', 'calm', 'gentle',
  'headache', 'cough', 'fever', 'pain', 'medicine', 'prescription',
  'patient', 'rest', 'injection', 'hospital', 'doctor', 'nurse',
  'clinic', 'symptom', 'advice', 'water', 'healthy', 'sleep',
  'thermometer', 'stethoscope', 'appointment',
])

const KNOWN_NAMES = new Set(['aarav', 'riya', 'meera', 'kabir', 'anaya', 'aditya', 'arjun', 'kavya'])

/** Extracts matching descriptive words from a finalized transcript to animate into sentence blanks. */
function extractBlankFills(transcript: string, coreWords: readonly string[], slotCount: number): string[] {
  if (!transcript.trim() || slotCount <= 0) return []
  const coreSet = new Set(coreWords.map(w => w.toLowerCase()))
  const tokens = transcript
    .toLowerCase()
    .replace(/[^a-z\s'-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)

  const picked: string[] = []
  const seen = new Set<string>()
  for (const tok of tokens) {
    if ((coreSet.has(tok) || KNOWN_ADJECTIVES.has(tok) || KNOWN_NAMES.has(tok)) && !seen.has(tok)) {
      seen.add(tok)
      picked.push(KNOWN_NAMES.has(tok) ? tok.charAt(0).toUpperCase() + tok.slice(1) : tok)
      if (picked.length >= slotCount) break
    }
  }
  return picked
}

function StateIcon({ state }: { state: Class5MicState }) {
  switch (state) {
    case 'teaching':
      return <Volume2 className={styles.micGlyph} aria-hidden="true" />
    case 'listening':
      return <Mic className={styles.micGlyph} aria-hidden="true" />
    case 'detecting':
      return <Waves className={styles.micGlyph} aria-hidden="true" />
    case 'thinking':
      return <Loader2 className={`${styles.micGlyph} ${styles.spin}`} aria-hidden="true" />
    case 'retry':
      return <RotateCcw className={styles.micGlyph} aria-hidden="true" />
    case 'accepted':
      return <CheckCircle2 className={styles.micGlyph} aria-hidden="true" />
    case 'paused':
      return <MicOff className={styles.micGlyph} aria-hidden="true" />
    case 'error':
      return <AlertCircle className={styles.micGlyph} aria-hidden="true" />
  }
}

function renderTemplateWithBlanks(template: string, fills: string[], filledState: boolean) {
  const parts = template.split(/(___)/g)
  let blankIdx = 0
  return parts.map((part, i) => {
    if (part !== '___') return <span key={i}>{part}</span>
    const word = fills[blankIdx]
    blankIdx += 1
    if (word && filledState) {
      return (
        <span key={i} className={styles.sentenceBlankFilled} aria-label={`filled blank ${word}`}>
          {word}
        </span>
      )
    }
    return (
      <span key={i} className={styles.sentenceBlank} aria-label="blank">
        <span className={styles.blankShimmer} />
      </span>
    )
  })
}

export function SmartMicDock({
  micState,
  locale,
  amplitude,
  sentenceMode,
  sentenceTemplate,
  demoSentence,
  coreWords,
  hintLevel,
  hints,
  partialTranscript,
  finalTranscript,
  feedbackMessage,
  muted,
  canManualFinish,
  onMicClick,
  onManualFinish,
  onToggleMute,
  onAccessibleSubmit,
  onPreviewState,
  showStatePreview = false,
}: Props) {
  const [showKeyboard, setShowKeyboard] = useState(false)
  const [typedText, setTypedText] = useState('')
  const meta = STATE_META[micState]
  const safeAmp = micState === 'detecting' ? Math.max(0.08, Math.min(1, amplitude)) : micState === 'listening' ? Math.max(0, Math.min(0.35, amplitude)) : 0
  const ringScale = 1 + safeAmp * 0.28

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    const clean = typedText.trim()
    if (!clean) return
    onAccessibleSubmit(clean)
    setTypedText('')
    setShowKeyboard(false)
  }

  const isAssessment = sentenceMode === 'assessment'
  const showStarter = !isAssessment && (sentenceMode === 'guided' || (sentenceMode === 'independent' && hintLevel >= 1))
  const showDemo = !isAssessment && sentenceMode === 'demo' && demoSentence
  const blankCount = (sentenceTemplate.match(/___/g) || []).length
  const fills = !isAssessment && (micState === 'accepted' || micState === 'retry') && finalTranscript
    ? extractBlankFills(finalTranscript, coreWords, blankCount)
    : []

  return (
    <section className={styles.micDock} aria-label="Speaking microphone and live sentence builder">
      <div className={styles.micRow}>
        <button
          type="button"
          className={styles.sideControlBtn}
          onClick={onToggleMute}
          aria-pressed={muted}
          aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
        >
          {muted ? <MicOff size={18} /> : <Mic size={18} />}
          <span>{muted ? 'Mic Muted' : 'Auto Mic ON'}</span>
        </button>

        <div className={styles.micWrapper} data-mic-state={meta.color}>
          <span
            className={styles.micOuterRing}
            aria-hidden="true"
            style={{ transform: `scale(${ringScale})` }}
          />
          <span className={styles.micPulseRing} aria-hidden="true" />
          <button
            type="button"
            className={styles.micButton}
            onClick={onMicClick}
            data-mic-state={meta.color}
            aria-label={meta.label[locale]}
            aria-live="polite"
          >
            <StateIcon state={micState} />
          </button>
          {(micState === 'listening' || micState === 'detecting') && (
            <div className={styles.ampBars} aria-hidden="true">
              {[0.55, 0.9, 1, 0.85, 0.6].map((weight, i) => (
                <i
                  key={i}
                  style={{
                    height: `${Math.max(6, Math.round(6 + safeAmp * weight * 28))}px`,
                  }}
                />
              ))}
            </div>
          )}
        </div>

        <div className={styles.rightControls}>
          {canManualFinish ? (
            <button
              type="button"
              className={`${styles.sideControlBtn} ${styles.finishBtn}`}
              onClick={onManualFinish}
              aria-label="Finish speaking turn"
            >
              <Square size={16} />
              <span>Done</span>
            </button>
          ) : (
            <button
              type="button"
              className={styles.sideControlBtn}
              onClick={() => setShowKeyboard(prev => !prev)}
              aria-expanded={showKeyboard}
              aria-label="Type answer for accessibility"
              title="Accessible typing input (does not count as pronunciation evidence)"
            >
              <Keyboard size={18} />
              <span>Type</span>
            </button>
          )}
        </div>
      </div>

      <div className={styles.micStatusLine} data-mic-state={meta.color} role="status" aria-live="polite">
        <strong>{meta.label[locale]}</strong>
        <span>{meta.sub[locale]}</span>
      </div>

      <div className={styles.sentenceArea} data-mic-state={meta.color} data-mode={sentenceMode}>
        {partialTranscript ? (
          <p className={styles.liveTranscript}>
            <span className={styles.transcriptBadge}>Hearing…</span>{' '}
            <em className={styles.provisionalText}>{partialTranscript}</em>
            <span className={styles.cursor} aria-hidden="true" />
          </p>
        ) : showStarter && sentenceTemplate && fills.length > 0 && (micState === 'accepted' || micState === 'retry') ? (
          <div className={styles.finalTranscriptBlock}>
            <p className={styles.sentenceStarter}>
              {renderTemplateWithBlanks(sentenceTemplate, fills, true)}
            </p>
            <p className={styles.inlineFeedback}>
              <strong>You said:</strong> “{finalTranscript}”
              {feedbackMessage ? ` · ${feedbackMessage}` : ''}
            </p>
          </div>
        ) : finalTranscript && (micState === 'accepted' || micState === 'retry' || micState === 'thinking') ? (
          <div className={styles.finalTranscriptBlock}>
            <p className={styles.liveTranscript}>
              <span className={styles.transcriptBadgeFinal}>You said</span>{' '}
              <span>{finalTranscript}</span>
            </p>
            {feedbackMessage && <p className={styles.inlineFeedback}>{feedbackMessage}</p>}
          </div>
        ) : showDemo ? (
          <p className={styles.sentenceStarter}>
            <span className={styles.sentenceTag}>Say together</span>{' '}
            <span>{demoSentence}</span>
            <span className={styles.cursor} aria-hidden="true" />
          </p>
        ) : showStarter && sentenceTemplate ? (
          <p className={styles.sentenceStarter}>
            {renderTemplateWithBlanks(sentenceTemplate, [], false)}
            <span className={styles.cursor} aria-hidden="true" />
          </p>
        ) : isAssessment ? (
          <p className={styles.sentencePromptOnly}>
            Final Assessment — speak your own 6 sentences comparing both characters. No answers shown.
          </p>
        ) : (
          <p className={styles.sentencePromptOnly}>
            {hints[Math.min(hintLevel, Math.max(0, hints.length - 1))] || 'Speak naturally in complete English sentences.'}
            <span className={styles.cursor} aria-hidden="true" />
          </p>
        )}

        {showStarter && hintLevel >= 2 && hints[Math.min(hintLevel - 1, hints.length - 1)] && (
          <p className={styles.hintStrip}>💡 {hints[Math.min(hintLevel - 1, hints.length - 1)]}</p>
        )}
      </div>

      {showKeyboard && (
        <form className={styles.accessibleForm} onSubmit={handleSubmit}>
          <label htmlFor="c5-accessible-input" className={styles.srOnly}>
            Accessible text answer (does not count as pronunciation score)
          </label>
          <input
            id="c5-accessible-input"
            type="text"
            value={typedText}
            onChange={e => setTypedText(e.target.value)}
            placeholder="Type your English sentence (accessibility option — not scored for pronunciation)…"
            maxLength={600}
            className={styles.accessibleInput}
          />
          <button type="submit" className={styles.accessibleSend} aria-label="Submit typed answer">
            <Send size={16} />
            <span>Check</span>
          </button>
        </form>
      )}

      {showStatePreview && onPreviewState && (
        <div className={styles.statePreviewBar} role="group" aria-label="Preview microphone states">
          <span>Preview:</span>
          {(['teaching', 'listening', 'detecting', 'thinking', 'retry', 'accepted'] as Class5MicState[]).map(s => (
            <button
              key={s}
              type="button"
              data-active={micState === s}
              data-mic-state={s}
              onClick={() => onPreviewState(s)}
            >
              {s === 'teaching'
                ? 'Teaching'
                : s === 'listening'
                  ? 'Listening'
                  : s === 'detecting'
                    ? 'Speaking'
                    : s === 'thinking'
                      ? 'Thinking'
                      : s === 'retry'
                        ? 'Retry'
                        : 'Correct'}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
