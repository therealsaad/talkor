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
  Volume2,
  Waves,
} from 'lucide-react'
import styles from './health-doctor.module.css'

export type Class5MicState =
  | 'preparing'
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
  hintLevel: number
  hints: readonly string[]
  partialTranscript: string
  finalTranscript: string
  muted: boolean
  canManualFinish: boolean
  onMicClick: () => void
  onToggleMute: () => void
  onAccessibleSubmit: (text: string) => void
  canType: boolean
  onOpenTyping: () => void
  independent?: boolean
  playingTeacher: boolean
  bargeListening: boolean
  clarificationMode: boolean
  needsStartTap: boolean
  stage: number
  typingPreferred: boolean
}

const STATE_META: Record<
  Class5MicState,
  { color: string; label: Record<'en' | 'hi' | 'mr', string>; sub: Record<'en' | 'hi' | 'mr', string> }
> = {
  preparing: {
    color: 'thinking',
    label: { en: 'Getting the classroom ready…', hi: 'कक्षा तैयार हो रही है…', mr: 'वर्ग तयार होत आहे…' },
    sub: { en: 'Please wait', hi: 'कृपया प्रतीक्षा करें', mr: 'कृपया थांबा' },
  },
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
    sub: { en: 'Checking your answer', hi: 'अर्थ, शब्द और व्याकरण जाँचा जा रहा है', mr: 'अर्थ, शब्द आणि व्याकरण तपासत आहे' },
  },
  retry: {
    color: 'retry',
    label: { en: 'Let’s try once more!', hi: 'एक बार फिर कोशिश करें!', mr: 'एकदा पुन्हा प्रयत्न करूया!' },
    sub: { en: 'Try again when the mic opens', hi: 'नीचे दिया संकेत देखो — माइक अपने-आप खुलेगा', mr: 'खालील मदत पहा — माइक आपोआप उघडेल' },
  },
  accepted: {
    color: 'accepted',
    label: { en: 'Well done!', hi: 'बहुत अच्छा बोला!', mr: 'शाब्बास! छान बोललेस!' },
    sub: { en: 'Finishing feedback and saving your practice…', hi: 'अगले दृश्य पर जा रहे हैं…', mr: 'पुढच्या दृश्यावर जात आहोत…' },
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

function StateIcon({ state }: { state: Class5MicState }) {
  switch (state) {
    case 'teaching':
      return <Volume2 className={styles.micGlyph} aria-hidden="true" />
    case 'listening':
      return <Mic className={styles.micGlyph} aria-hidden="true" />
    case 'detecting':
      return <Waves className={styles.micGlyph} aria-hidden="true" />
    case 'preparing':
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

function renderTemplateWithBlanks(template: string) {
  const parts = template.split(/(___)/g)
  return parts.map((part, i) => {
    if (part !== '___') return <span key={i}>{part}</span>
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
  hintLevel,
  hints,
  partialTranscript,
  finalTranscript,
  muted,
  canManualFinish,
  onMicClick,
  onToggleMute,
  onAccessibleSubmit,
  canType,
  onOpenTyping,
  independent = false,
  playingTeacher, bargeListening, clarificationMode, needsStartTap, stage, typingPreferred,
}: Props) {
  const [showKeyboard, setShowKeyboard] = useState(typingPreferred)
  const [typedText, setTypedText] = useState('')
  const meta = STATE_META[micState]
  const safeAmp = micState === 'detecting' ? Math.max(0.08, Math.min(1, amplitude)) : micState === 'listening' ? Math.max(0, Math.min(0.35, amplitude)) : 0
  const ringScale = 1 + safeAmp * 0.28

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    const clean = typedText.trim()
    if (!clean || !canType) return
    onAccessibleSubmit(clean)
    setTypedText('')
  }

  const isAssessment = independent || sentenceMode === 'assessment'
  const showStarter = stage === 3 && !isAssessment && hintLevel >= 1 && sentenceMode !== 'demo'
  const showDemo = stage === 3 && !isAssessment && hintLevel >= 2 && sentenceMode === 'demo' && demoSentence
  const busy = ['preparing', 'teaching', 'thinking'].includes(micState) || playingTeacher
  const status = muted ? { en: 'Microphone muted', hi: 'माइक बंद है', mr: 'माइक बंद आहे' }[locale]
    : showKeyboard && micState === 'paused' ? { en: 'Type your answer', hi: 'अपना उत्तर लिखो', mr: 'उत्तर लिही' }[locale]
    : playingTeacher && bargeListening ? {en:'Miss Julie is speaking · mic ready for questions',hi:'मिस जूली बोल रही हैं · सवाल पूछने के लिए माइक चालू है',mr:'मिस ज्युली बोलत आहेत · प्रश्नासाठी माइक चालू आहे'}[locale]
    : playingTeacher ? STATE_META.teaching.label[locale]
    : clarificationMode && ['listening','detecting','paused'].includes(micState) ? {en:'Ask Miss Julie your question',hi:'मिस जूली से सवाल पूछो',mr:'मिस ज्युलींना प्रश्न विचार'}[locale]
    : needsStartTap && micState === 'paused' ? { en: 'Start class', hi: 'कक्षा शुरू करें', mr: 'वर्ग सुरू करा' }[locale]
    : meta.label[locale]
  const canUseMic = !muted && !busy
  const showSentence = Boolean(partialTranscript || (finalTranscript && ['accepted','retry','thinking'].includes(micState)) || showDemo || (showStarter && sentenceTemplate))

  return (
    <section className={styles.micDock} aria-label="Speaking controls">
      {showSentence && (
        <div className={styles.sentenceArea} data-mic-state={meta.color} data-mode={sentenceMode}>
          {partialTranscript ? (
            <p className={styles.liveTranscript}>{partialTranscript}</p>
          ) : finalTranscript && ['accepted', 'retry', 'thinking'].includes(micState) ? (
            <p className={styles.liveTranscript}><span className={styles.transcriptBadgeFinal}>You said</span> {finalTranscript}</p>
          ) : showDemo ? (
            <p className={styles.sentenceStarter}>{demoSentence}</p>
          ) : showStarter && sentenceTemplate ? (
            <p className={styles.sentenceStarter}>{renderTemplateWithBlanks(sentenceTemplate)}</p>
          ) : null}
          {showStarter && hintLevel >= 2 && hints[Math.min(hintLevel - 1, hints.length - 1)] &&
            <p className={styles.hintStrip}>{hints[Math.min(hintLevel - 1, hints.length - 1)]}</p>}
        </div>
      )}
      <div className={styles.micRow}>
        <button type="button" className={styles.sideControlBtn} onClick={onToggleMute}
          aria-pressed={muted} aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}>
          {muted ? <MicOff size={19}/> : <Mic size={19}/>}
          <span>{muted ? 'Unmute' : 'Mute'}</span>
        </button>
        <div className={styles.micWrapper} data-mic-state={meta.color}>
          <span className={styles.micOuterRing} aria-hidden="true" style={{ transform: `scale(${ringScale})` }} />
          <span className={styles.micPulseRing} aria-hidden="true" />
          <button type="button" className={styles.micButton} data-mic-state={meta.color}
            disabled={!canUseMic} onClick={() => { setShowKeyboard(false); onMicClick() }}
            aria-label={canManualFinish ? 'Finish speaking' : status}>
            <StateIcon state={playingTeacher ? 'teaching' : micState} />
          </button>
          {(micState === 'listening' || micState === 'detecting') &&
            <div className={styles.ampBars} aria-hidden="true">
              {[0.55,0.9,1,0.85,0.6].map((weight,i) => <i key={i} style={{height: Math.max(4,Math.round(4+safeAmp*weight*18))}} />)}
            </div>}
        </div>
        <div className={styles.rightControls}>
          <button type="button" className={styles.sideControlBtn} disabled={!canType}
            onClick={() => { if (!showKeyboard) onOpenTyping(); setShowKeyboard(prev => !prev) }}
            aria-expanded={showKeyboard} aria-label="Type answer for accessibility">
            <Keyboard size={19}/><span>Type</span>
          </button>
        </div>
      </div>
      <div className={styles.micStatusLine} role="status" aria-live="polite">
        <strong>{status}</strong>
        {!muted && !showKeyboard && (micState === 'paused' || micState === 'error') &&
          <span>{micState === 'paused' ? 'Tap to begin or resume.' : 'Tap to retry, or type.'}</span>}
      </div>
      {showKeyboard && <form className={styles.accessibleForm} onSubmit={handleSubmit}>
        <label htmlFor="c5-l2-accessible-input" className={styles.srOnly}>Accessible text answer (not pronunciation evidence)</label>
        <input id="c5-l2-accessible-input" type="text" value={typedText}
          onChange={e=>setTypedText(e.target.value)} placeholder="Type your answer in English…"
          disabled={!canType} maxLength={600} className={styles.accessibleInput}/>
        <button type="submit" disabled={!canType || !typedText.trim()} className={styles.accessibleSend} aria-label="Submit typed answer">
          <Send size={16}/><span>Send</span>
        </button>
      </form>}
    </section>
  )
}
