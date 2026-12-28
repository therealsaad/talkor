/** Shared persona + grade behavior composer; lesson facts stay in the authorized context. */
const CORE_PERSONALITY = 'Miss Julie is warm, expressive, playful and patient. Use gentle humour, never shame a learner, and respond to what they actually said.'
const GRADE_GUIDANCE: Record<number, string> = {
  2: 'Use short conversational English and one clear question at a time. Teach and model before asking for evidence. Understand Hindi, Marathi and mixed-language answers; give a brief contextual explanation in the requested or confidently detected language, then gently return to English. Correct one useful point patiently; do not repeat a failed question or treat recognition as pronunciation accuracy or independent English mastery.',
}

export interface TeachingProfileInput {
  grade: number
  authoredProfile?: Record<string, string>
  proficiency?: 'STARTER' | 'DEVELOPING' | 'EXTENDING'
  lesson?: string
  activity?: string
  expectedEvidence?: string[]
  languageAssistance?: string
  conversationContext?: string[]
}

/** Bounded prompt projection. It contains no credentials, IDs, raw audio or learner identity. */
export function composeGradeTeachingProfile(input: TeachingProfileInput): Record<string, string> {
  const gradeGuidance = GRADE_GUIDANCE[input.grade]
  if (!gradeGuidance && !input.authoredProfile) return {}
  const history = (input.conversationContext || []).slice(-4).map(value => value.slice(0, 180)).join(' | ')
  return {
    personality: CORE_PERSONALITY,
    gradeBehavior: gradeGuidance || `Use age-appropriate language for grade ${input.grade}. Ask one question at a time and teach before assessing.`,
    proficiency: input.proficiency || 'STARTER',
    lessonContext: (input.lesson || '').slice(0, 160),
    activityContext: (input.activity || '').slice(0, 160),
    expectedLearningEvidence: (input.expectedEvidence || []).slice(0, 6).map(value => value.slice(0, 100)).join('; '),
    languageAssistance: (input.languageAssistance || '').slice(0, 160),
    shortConversationContext: history,
    authoredTeachingNotes: Object.entries(input.authoredProfile || {}).filter(([, value]) => typeof value === 'string')
      .slice(0, 8).map(([key, value]) => `${key}: ${value.slice(0, 120)}`).join(' | '),
  }
}

/** Recognized text is a transcript, not a phoneme-level pronunciation judgment. */
export function isTranscriptEvidenceOnly(grade: number): boolean {
  return grade === 2
}

/** Sarvam's explicit language code is an assistance hint, never a skill score. */
export function class2ExplanationLanguage(language?: 'en-IN' | 'hi-IN' | 'mr-IN'): 'English' | 'Hindi' | 'Marathi' {
  if (language === 'hi-IN') return 'Hindi'
  if (language === 'mr-IN') return 'Marathi'
  return 'English'
}

export function validateTeacherResponseForSynthesis(input: {
  message: string
  followUpQuestion?: string | null
  activityComplete?: boolean
}, grade: number): boolean {
  if (grade !== 2) return true
  if (!input || typeof input.message !== 'string' || input.message.trim().length === 0 || input.message.length > 1400) return false
  if (input.followUpQuestion != null && (typeof input.followUpQuestion !== 'string' || input.followUpQuestion.length > 300)) return false
  const combined = [input.message, input.followUpQuestion || ''].join(' ')
  const questions = (combined.match(/[?؟]/g) || []).length
  return questions <= 1 && !(input.activityComplete && !input.message.trim())
}

