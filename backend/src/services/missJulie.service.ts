import { Types } from 'mongoose'
import { Activity } from '../models/Activity'
import { Conversation, IConversation } from '../models/Conversation'
import { MissJulieContext } from '../providers/ai/AIProvider'
import { getAIProvider } from '../providers/ai'
import { env } from '../config/env'
import { aiTimingLabels, configuredAIModel, createTurnTimer } from './kg-turn-timing'
import { randomUUID } from 'node:crypto'
import { ApiError } from '../utils/ApiError'
import { ProgressService } from './progress.service'
import { detectStudentSkills, masteryFor, mergeEvidence, nextRetryState } from './pedagogy.service'
import { MemoryService } from './memory.service'
import { MistakeService } from './mistake.service'
import { StudentContextService } from './student-context.service'
import { finalizeConversationTeacherResponse } from './conversationTurns'
import { firstDaySceneSkills } from './first-day-evidence'
import { guardFirstDayPoemTurn, isFirstDayPoemScene } from './class1-poem-teacher-guard'
import { class1ExplanationLanguage } from '../providers/ai/class1-language'
import { scaffoldFirstDayPractice } from './first-day-practice-scaffold'
import { observeGentlePoem, gentlePoemTeacherResponse, observeGentlePoemFinale, gentlePoemFinaleResponse } from './gentle-first-day-poem'
import { logger } from '../utils/logger'
import type { AIStructuredResponse } from '../types'
import { CurriculumAccessService } from './curriculum-access.service'
import { assertApprovedClass2VoiceActivity } from './class2-voice-authorization'
import type { Class2LessonContract } from '../schemas/class2-lesson.schema'
import { buildClass2GroundedContext } from './class2-grounded-context'
import { generateSharedSupport, supportResponse } from '../providers/ai/shared-grounded-coach'
import { buildClass2DeterministicResponse, type Class2EvidenceKind } from './class2-deterministic-teaching'
import { validateTeacherResponseForSynthesis } from './grade-teaching-profile'
import { getGrade3AboutMeActivitySpec } from '../curriculum/grade3-about-me-contract'
import { detectGrade3AboutMeSkills } from './grade3-about-me-evaluation'
import { getGrade3FamilyHomeActivitySpec } from '../curriculum/grade3-family-home-contract'
import { detectGrade3FamilyHomeSkills } from './grade3-family-home-evaluation'
import { buildGrade3TeachingResponse } from './grade3-teaching-response'

function detectedConcepts(message: string): string[] {
  const text = message.toLowerCase()
  const concepts: string[] = []
  if (/\b(favou?rite|like .+ (best|most))\b/.test(text)) concepts.push('state_favourite')
  if (/\b(with|at|on|after|before|during)\b/.test(text)) concepts.push('answer_follow_up')
  if (/\b(because|since|so that)\b/.test(text)) concepts.push('give_reason')
  if (/\b(same|different|both|that'?s okay)\b/.test(text)) concepts.push('respect_difference')
  if (/\b(would like|please|order)\b/.test(text)) concepts.push('place_order')
  if (/\b(water|juice|tea|drink)\b/.test(text)) concepts.push('order_drink')
  if (/\b(thank you|thanks|goodbye)\b/.test(text)) concepts.push('close_politely')
  if (/\bmy name is\b/.test(text)) concepts.push('name')
  if (/\bfavou?rite food\b/.test(text)) concepts.push('favourite_food')
  if (/\bfavou?rite sport\b|\b(cricket|football|badminton|basketball)\b/.test(text)) concepts.push('favourite_sport')
  if (/\bfavou?rite subject\b|\b(english|maths?|science|evs|p\.?e\.?)\b/.test(text)) concepts.push('favourite_subject')
  if (/\bwith (my )?(friend|friends|cousin|cousins|brother|sister|family)\b/.test(text)) concepts.push('sport_company')
  if (/\bbecause\b/.test(text)) concepts.push('sport_reason')
  if (/\bfavou?rite place\b/.test(text)) concepts.push('favourite_place')
  if (/\b(play|read|walk|visit|go|eat|study)\b.*\b(there|park|library|market|school|home)\b/.test(text)) concepts.push('place_activity')
  if (/\bfavou?rite animal\b|\b(tiger|lion|dog|cat|elephant|rabbit)\b/.test(text)) concepts.push('favourite_animal')
  if (/\b(they|it) (are|is)\b|\bbecause\b/.test(text)) concepts.push('animal_reason')
  if (/\bfavou?rite festival\b|\b(eid|diwali|christmas|holi|onam)\b/.test(text)) concepts.push('favourite_festival')
  if (/\bcelebrate\b|\b(special food|with my family|decorate|visit|pray)\b/.test(text)) concepts.push('festival_celebration')
  if (/\b(english|maths?|science|evs|p\.?e\.?)\b.*\bbecause\b|\b(stories|storybooks|sums|problems|experiments|writing|exercise|games)\b/.test(text)) concepts.push('subject_reason')
  if (/\bfavou?rite (place|animal|festival)\b/.test(text)) concepts.push('extended_favourite')
  if (/\b(i like|i don'?t like|it'?s not for me)\b/.test(text)) concepts.push('state_preference')
  return concepts
}

export const MissJulieService = {
  /**
   * Builds compact tutor context using StudentContextService.
   */
  async buildContext(
    studentId: string,
    input: {
      message?: string
      lessonId?: string
      activityId?: string
      promptContext?: string
      currentTarget?: string
    },
  ): Promise<MissJulieContext & { classId?: string }> {
    return StudentContextService.buildContext(studentId, {
      message: input.message,
      lessonId: input.lessonId,
      activityId: input.activityId,
      promptContext: input.promptContext || 'conversation',
      currentTarget: input.currentTarget,
    })
  },

  /**
   * Start or resume a conversation session with Miss Julie.
   * Generates a personalized greeting based on real MongoDB student data.
   */
  async startConversation(
    studentId: string,
    input: {
      lessonId?: string
      activityId?: string
      mode?: 'FREE_TALK' | 'LESSON' | 'PRACTICE'
    } = {},
  ) {
    const context = await StudentContextService.buildContext(studentId, {
      lessonId: input.lessonId,
      activityId: input.activityId,
      promptContext: 'greeting',
    })

    // Check for existing active conversation
    let conversation: IConversation | null = null
    if (input.activityId) {
      conversation = await Conversation.findOne({
        studentId: new Types.ObjectId(studentId),
        activityId: new Types.ObjectId(input.activityId),
        status: 'ACTIVE',
      })
    } else if (input.lessonId) {
      conversation = await Conversation.findOne({
        studentId: new Types.ObjectId(studentId),
        lessonId: new Types.ObjectId(input.lessonId),
        status: 'ACTIVE',
      }).sort('-updatedAt')
    } else {
      conversation = await Conversation.findOne({
        studentId: new Types.ObjectId(studentId),
        mode: input.mode || 'FREE_TALK',
        status: 'ACTIVE',
      }).sort('-updatedAt')
    }

    // If active conversation already has messages, return current state
    if (conversation && conversation.messages.length > 0) {
      const lastMsg = conversation.messages[conversation.messages.length - 1]
      return {
        conversationId: conversation._id.toString(),
        message: lastMsg.role === 'missJulie' ? lastMsg.content : `Welcome back, ${context.studentName}! Ready to continue?`,
        emotion: lastMsg.emotion || 'welcome',
        followUpQuestion: null,
        suggestedResponses: ['I am ready!', 'Hello Miss Julie!', 'Tell me what to do'],
        conversation: {
          id: conversation._id.toString(),
          status: conversation.status,
          turnCount: conversation.turnCount,
          messagesCount: conversation.messages.length,
        },
      }
    }

    // Generate intelligent personalized opening greeting using Qwen
    let greetingText: string
    let greetingEmotion: string = 'welcome'

    if (context.isFirstSession) {
      greetingText = `Hi ${context.studentName}! I'm Miss Julie. I am so excited to learn English with you today! What is your favourite thing to do?`
    } else if (context.memoryFacts && context.memoryFacts.length > 0) {
      const firstFact = context.memoryFacts[0]
      if (firstFact.includes('favouriteSport') || firstFact.toLowerCase().includes('cricket')) {
        greetingText = `Welcome back, ${context.studentName}! Ready to practice English and talk about sports today?`
      } else if (context.recentMistakes && context.recentMistakes.length > 0) {
        greetingText = `Welcome back, ${context.studentName}! It is wonderful to see you again. Shall we do a quick speaking warmup together?`
      } else {
        greetingText = `Welcome back, ${context.studentName}! You're doing great on your Talkora adventure. What would you like to talk about today?`
      }
    } else {
      greetingText = `Hi ${context.studentName}! Welcome back to Talkora. I'm right here with you. How are you feeling today?`
    }

    // Create the conversation document
    conversation = await Conversation.create({
      studentId: new Types.ObjectId(studentId),
      lessonId: input.lessonId ? new Types.ObjectId(input.lessonId) : undefined,
      activityId: input.activityId ? new Types.ObjectId(input.activityId) : undefined,
      mode: input.mode || (input.activityId || input.lessonId ? 'LESSON' : 'FREE_TALK'),
      status: 'ACTIVE',
      turnCount: 0,
      messages: [
        {
          role: 'missJulie',
          content: greetingText,
          emotion: greetingEmotion,
          createdAt: new Date(),
        },
      ],
    })

    return {
      conversationId: conversation._id.toString(),
      message: greetingText,
      emotion: greetingEmotion,
      followUpQuestion: null,
      suggestedResponses: ['I am doing great!', 'I want to practice English', 'Tell me a story'],
      conversation: {
        id: conversation._id.toString(),
        status: conversation.status,
        turnCount: conversation.turnCount,
        messagesCount: conversation.messages.length,
      },
    }
  },

  /**
   * Main conversation turn:
   * Authenticated Student + Transcript -> Qwen AI -> Structured Result -> Memory & Mistakes -> Response
   */
  async converse(
    studentId: string,
    input: {
      message: string
      conversationId?: string
      lessonId?: string
      activityId?: string
      context?: string
      inputMode?: 'OPTION' | 'MIC' | 'TEXT'
      currentTarget?: string
      preferredExplanationLanguage?: 'English' | 'Hindi' | 'Marathi'
      deterministicResponse?: AIStructuredResponse
      class2DraftAcceptance?: boolean
      class2DraftPracticeOnly?: boolean
      class2EvidenceKind?: string
    },
  ) {
    // An ID-only resume inherits the saved curriculum scope before any context
    // is built. It cannot evade a new PIN visit's introduction/access gates.
    let existingConversation: IConversation | null = null
    if (input.conversationId) {
      if (!Types.ObjectId.isValid(input.conversationId)) throw ApiError.badRequest('Invalid conversation ID')
      existingConversation = await Conversation.findOne({
        _id: new Types.ObjectId(input.conversationId), studentId: new Types.ObjectId(studentId),
      })
      if (!existingConversation) throw ApiError.notFound('Conversation not found')
      input = { ...input,
        lessonId: input.lessonId || existingConversation.lessonId?.toString(),
        activityId: input.activityId || existingConversation.activityId?.toString(),
      }
    }
    const studentContext = await StudentContextService.buildContext(studentId, {
      message: input.message,
      lessonId: input.lessonId,
      activityId: input.activityId,
      promptContext: input.context || 'conversation',
      currentTarget: input.currentTarget,
      preferredExplanationLanguage: input.preferredExplanationLanguage,
    })

    const activity = input.activityId ? await Activity.findById(input.activityId).lean() : null
    const isClass2Teaching = activity?.activityKey?.startsWith('class2-l01-v1-') === true
    let class2TeachingContract: Class2LessonContract | undefined
    if (isClass2Teaching) {
      const access = await CurriculumAccessService.assertActivity(studentId, input.activityId!)
      const contract = access.isClass2DraftAcceptance ? access.class2DraftContract : assertApprovedClass2VoiceActivity({
        studentGrade: access.studentGrade, classGrade: access.classGrade, levelNumber: access.level.number,
        activityKey: activity!.activityKey, lessonSettings: access.lesson.settings, activityType: activity!.type,
        aiEnabled: activity!.aiEnabled, conversationMode: activity!.metadata?.conversationMode,
      })
      if (!contract) throw ApiError.activityUnavailable('Class 2 contract unavailable')
      class2TeachingContract = contract
      const authored = contract.activities.find(item => item.key === activity!.activityKey)!
      studentContext.julieProfile = { ...studentContext.julieProfile,
        introduction: authored.teachingIntroduction || authored.listeningInput || contract.chapterIntroduction,
        englishModel: authored.expectedAnswers[0], hint: authored.multilingualHints.en || '',
        hindi: authored.multilingualHints.hi || '', marathi: authored.multilingualHints.mr || '',
        evidence: authored.evidence.join(', '), lessonBoundary: 'Class 2 Holidays Are Over only; no assessment authority' }
      input = { ...input, class2DraftAcceptance: access.isClass2DraftAcceptance }
    }
    // Legacy activity-only conversations predate a saved lessonId. The activity
    // has just passed authorization and intro enforcement through buildContext.
    if (input.conversationId && activity && !input.lessonId)
      input = { ...input, lessonId: activity.lessonId.toString() }

    // Load active conversation
    if (!input.conversationId && input.activityId) {
      existingConversation = await Conversation.findOne({
        studentId: new Types.ObjectId(studentId),
        activityId: new Types.ObjectId(input.activityId),
        status: 'ACTIVE',
      })
    } else if (!input.conversationId && input.lessonId) {
      existingConversation = await Conversation.findOne({
        studentId: new Types.ObjectId(studentId),
        lessonId: new Types.ObjectId(input.lessonId),
        status: 'ACTIVE',
      }).sort('-updatedAt')
    } else if (!input.conversationId) {
      existingConversation = await Conversation.findOne({
        studentId: new Types.ObjectId(studentId),
        status: 'ACTIVE',
      }).sort('-updatedAt')
    }

    if (existingConversation && existingConversation.status !== 'ACTIVE') {
      throw ApiError.conflict('Conversation is complete. Start a new practice session.')
    }
    if (existingConversation && (
      (input.activityId && String(existingConversation.activityId) !== input.activityId) ||
      (input.lessonId && String(existingConversation.lessonId ||
        (String(existingConversation.activityId) === String(activity?._id) ? activity?.lessonId : undefined)) !== input.lessonId)
    )) throw ApiError.curriculumAccess()

    if (
      input.activityId &&
      !existingConversation &&
      (await Conversation.exists({
        studentId: new Types.ObjectId(studentId),
        activityId: new Types.ObjectId(input.activityId),
        status: 'COMPLETED',
      }))
    ) {
      throw ApiError.activityCompleted()
    }

    const priorGoals = existingConversation?.goalState || []
    const isFirstDayScene = activity?.metadata?.digitalType === 'FIRST_DAY_VOICE_SCENE'
    const grade3AboutMeActivity = getGrade3AboutMeActivitySpec(activity?.activityKey)
    const grade3FamilyHomeActivity = getGrade3FamilyHomeActivitySpec(activity?.activityKey)
    const grade3Activity = grade3AboutMeActivity || grade3FamilyHomeActivity
    const isGrade3Activity = Boolean(grade3Activity)
    const isGoldEpisode = isGrade3Activity || Array.isArray(activity?.metadata?.masteryEvidence)
    const goal = grade3Activity?.conversationGoal || activity?.conversationGoal
    const required = [...(goal?.requiredConcepts || [])]
    const expectedGrade3Skill = required.find((skill) => !priorGoals.includes(skill))
    const nextGrade3Skill = required.find((skill) =>
      !priorGoals.includes(skill) && skill !== expectedGrade3Skill)
    const grade3Skills = input.inputMode === 'MIC'
      ? grade3AboutMeActivity
        ? detectGrade3AboutMeSkills(activity?.activityKey, input.message)
        : grade3FamilyHomeActivity
          ? detectGrade3FamilyHomeSkills(activity?.activityKey, input.message)
          : []
      : []
    const turnSkills = isFirstDayScene
      ? firstDaySceneSkills(String(activity?.metadata?.sceneKey || ''), input.message)
      : isGrade3Activity
        ? (expectedGrade3Skill && grade3Skills.includes(expectedGrade3Skill) ? [expectedGrade3Skill] : [])
        : isGoldEpisode
          ? detectStudentSkills(input.message)
          : detectedConcepts(input.message)
    const goalState = [...new Set([...priorGoals, ...turnSkills])]
    const nextTurn = (existingConversation?.turnCount || 0) + 1

    // Mastery is checked before deciding whether to keep the child in the same
    // conversation. This prevents the old "always five turns" loop.
    const priorRetry = existingConversation?.retryState?.waiting
      ? existingConversation.retryState
      : undefined
    if (class2TeachingContract && activity?.activityKey) {
      if (process.env.CLASS2_SHARED_BRAIN_ENABLED === 'true') {
        const evidence = existingConversation?.skillEvidence || []
        studentContext.class2Context = buildClass2GroundedContext({
          contract: class2TeachingContract, activityKey: activity.activityKey,
          attempts: existingConversation?.turnCount || 0,
          learningRecall: studentContext.learningRecall,
          supported: evidence.filter(item => item.support === 'SUPPORTED').length,
          independent: evidence.filter(item => item.support === 'INDEPENDENT').length,
        })
      }
      // Rebuild the actual authored hint at the saved attempt, not just its label.
      input.deterministicResponse = buildClass2DeterministicResponse({
        contract: class2TeachingContract, activityKey: activity.activityKey, transcript: input.message,
        language: studentContext.preferredExplanationLanguage === 'Hindi' ? 'Hindi'
          : studentContext.preferredExplanationLanguage === 'Marathi' ? 'Marathi' : 'English',
        attempt: priorRetry?.attempt || 0,
        verifiedEvidence: input.class2EvidenceKind as Class2EvidenceKind | undefined,
        practiceOnly: input.class2DraftAcceptance && input.class2DraftPracticeOnly,
      })
    }
    // Each short word is evidence for the current authorized two-line pair.
    // Only two DISTINCT microphone turns can complete it with support;
    // the original full-pair matcher still determines independent mastery.
    const gentlePoem = isFirstDayScene ? observeGentlePoem({
      context: studentContext.teachingContext,
      transcript: input.message,
      previous: priorRetry?.gentlePoem,
      inputMode: input.inputMode,
    }) : undefined
    const gentleFinaleSupport = isFirstDayScene && observeGentlePoemFinale({
      context: studentContext.teachingContext,
      transcript: input.message,
      inputMode: input.inputMode,
    })
    const gentleSupportComplete = Boolean(gentlePoem?.completedWithSupport || gentleFinaleSupport) &&
      !turnSkills.includes('first_day_english_attempt')

    const skillEvidence = isGoldEpisode
      ? mergeEvidence(
          existingConversation?.skillEvidence || [],
          turnSkills,
          input.message,
          nextTurn,
          priorRetry,
          input.inputMode || 'TEXT',
        )
      : existingConversation?.skillEvidence || []

    const lessonConversation = Boolean(
      activity?.metadata?.conversationMode === 'OPEN' &&
      input.lessonId &&
      input.activityId,
    )
    // In a voice-first beginner scene, the first demonstrated English word
    // counts. Keeping a child for two mandatory turns after a correct answer
    // feels like the teacher ignored them. Other grades keep their original
    // conversation pacing and mastery requirements.
    const minTurns = isFirstDayScene ? 1 : Math.max(1, goal?.minTurns || 2)
    const maxTurns = Math.max(minTurns, goal?.maxTurns || activity?.maxConversationTurns || 5)
    const demonstratedRequiredSkills = required.length === 0
      ? nextTurn >= minTurns
      : isGoldEpisode
        ? required.every((skill) => skillEvidence.some((item) => item.skill === skill))
        : required.every((item) => goalState.includes(item))
    const independentLessonTurn = isGrade3Activity
      ? Boolean(nextTurn >= minTurns && demonstratedRequiredSkills)
      : Boolean(
        (nextTurn >= minTurns && demonstratedRequiredSkills &&
          // Help or silence on the current turn is never independent evidence.
          (!isFirstDayScene || turnSkills.includes('first_day_english_attempt'))) ||
        (nextTurn >= maxTurns && (!isFirstDayScene ||
          (demonstratedRequiredSkills && turnSkills.includes('first_day_english_attempt')))),
      )
    const finalLessonTurn = isClass2Teaching
      ? Boolean(lessonConversation && (input.class2EvidenceKind || input.class2DraftPracticeOnly))
      : Boolean(lessonConversation && (independentLessonTurn || gentleSupportComplete))

    const freeTalkConversation = !input.lessonId && !input.activityId && (!existingConversation || existingConversation.mode === 'FREE_TALK')
    const finalFreeTalkTurn = freeTalkConversation && nextTurn >= 5
    const finalTurn = finalLessonTurn || finalFreeTalkTurn

    // All student turns honor the same explicit AI_PROVIDER setting. This
    // avoids free-talk silently requiring a second, unconfigured provider.
    // The canonical poem scene MUST win over stale two-letter-word defaults
    // from an outdated Python 8002 process. Reject broken Mongo scene identity
    // rather than showing a published poem while teaching an unrelated word.
    const poemKey = String(activity?.metadata?.sceneKey || '')
    const poemActivity = String(activity?.activityKey || '').startsWith('class1-l01-v4-poem-')
    if (poemActivity && (!isFirstDayPoemScene(poemKey) ||
      activity?.activityKey !== 'class1-l01-v4-' + poemKey)) {
      throw ApiError.provider('FIRST_DAY_POEM_SCENE_NOT_AUTHORED')
    }
    const guidedResponse = gentleFinaleSupport
      ? gentlePoemFinaleResponse(class1ExplanationLanguage(studentContext))
      : gentlePoem && gentlePoem.kind !== 'unclear'
        ? gentlePoemTeacherResponse(gentlePoem, class1ExplanationLanguage(studentContext))
        : undefined
    let response: AIStructuredResponse
    const aiRequestId = randomUUID()
    const aiProvider = getAIProvider(studentContext)
    const configuredProvider = process.env.TALKORA_CLASS1_QWEN_PILOT === 'true' && studentContext.grade === 1 &&
      studentContext.levelId === 'g01-l01' ? 'qwen' : env.aiProvider
    const labels = aiTimingLabels({ provider: aiProvider.name,
      model: configuredAIModel(configuredProvider, { qwen: env.qwenModel, groq: env.conversationGroqModel,
        openai: 'gpt-4o-mini' }), grade: studentContext.grade, levelId: studentContext.levelId })
    const aiTimer = createTurnTimer()
    let aiOutcome: 'success' | 'failure' = 'success'
    if (isGrade3Activity && expectedGrade3Skill) {
      const verified = turnSkills.includes(expectedGrade3Skill)
      response = buildGrade3TeachingResponse({
        skill: expectedGrade3Skill,
        verified,
        nextSkill: verified ? nextGrade3Skill : undefined,
      })
    } else if (isClass2Teaching && input.deterministicResponse) {
      response = input.deterministicResponse
      // Correct/verified answers never wait for a model or get replaced with
      // a contradictory correction. Use adaptive language only for the first
      // unresolved turn; subsequent retries use the progressive authored hint.
      if (response.shouldRetry && !finalTurn && !priorRetry &&
          (process.env.CLASS2_SHARED_BRAIN_ENABLED === 'true' ? Boolean(studentContext.class2Context) :
            (process.env.CLASS2_LOCAL_QWEN_ENABLED === 'true' || !input.class2DraftAcceptance))) {
        try {
          const generated = await aiTimer.time('llm', () => aiProvider.generate(studentContext))
          if (validateTeacherResponseForSynthesis(generated, 2)) {
            // Only language is adaptive. Node owns every learning decision.
            response = { ...response, message: generated.message, followUpQuestion: generated.followUpQuestion || null, teachingSource: 'AI' }
          }
        } catch { aiOutcome = 'failure'; /* Keep the authored teaching fallback; never invent success. */ }
      }
    } else if (studentContext.sharedContext && !finalTurn && lessonConversation && !isFirstDayScene && !isClass2Teaching) {
      // The explicitly reviewed support-only packet can adjust wording; it
      // cannot replace any existing assessment or final-turn decisions.
      const packet = studentContext.sharedContext
      try {
        response = await aiTimer.time('llm', () => generateSharedSupport(studentContext))
      } catch {
        aiOutcome = 'failure'
        const language = studentContext.preferredExplanationLanguage
        const hint = language === 'Hindi' || language === 'hi' ? packet.hints.hi :
          language === 'Marathi' || language === 'mr' ? packet.hints.mr : packet.hints.en
        response = supportResponse(hint || packet.hints.en || packet.introduction || packet.question.slice(0, 240), 'DETERMINISTIC')
      }
    } else if (guidedResponse) {
      response = guidedResponse
    } else if (poemKey === 'poem-full' && isFirstDayScene &&
      !turnSkills.includes('first_day_english_attempt')) {
      // Use the existing authored finale guidance without spending an AI call.
      response = guardFirstDayPoemTurn(poemKey, input.message, class1ExplanationLanguage(studentContext))
    } else {
      try {
        response = await aiTimer.time('llm', () => aiProvider.generate(studentContext))
        if (poemActivity) {
          response = guardFirstDayPoemTurn(
            poemKey, input.message, class1ExplanationLanguage(studentContext), response)
        }
      } catch (error) {
        aiOutcome = 'failure'
        if (!poemActivity) {
          const failedTiming = aiTimer.finish()
          logger.warn('AI turn timing', { requestId: aiRequestId, phase: 'ai', ...labels,
            llm: failedTiming.steps.llm, outcome: aiOutcome })
          throw error
        }
        // No transcript, student name, secret or provider response is logged.
        logger.warn('Class 1 poem AI bridge failed; keeping authored scene lines', { sceneKey: poemKey })
        // A reviewed, syllabus-scoped fallback is preferable to making children
        // repeat "at" or wait indefinitely when Ollama cannot teach the poem.
        // Node alone still decides completion from independent transcript evidence.
        response = guardFirstDayPoemTurn(
          poemKey, input.message, class1ExplanationLanguage(studentContext))
      }
    }
    const aiCompletedTiming = aiTimer.finish()
    logger[aiOutcome === 'success' ? 'info' : 'warn']('AI turn timing', { requestId: aiRequestId,
      phase: 'ai', ...labels, llm: aiCompletedTiming.steps.llm, outcome: aiOutcome })
    const priorPractice = priorRetry?.practiceScaffold
    const practice = isFirstDayScene && !finalTurn && !guidedResponse ? scaffoldFirstDayPractice({
      context: studentContext.teachingContext, transcript: input.message,
      language: class1ExplanationLanguage(studentContext), response,
      previous: priorRetry && { waiting: priorRetry.waiting, attempt: priorRetry.attempt,
        practiceScaffold: priorPractice && { version: priorPractice.version, contentHash: priorPractice.contentHash,
          stage: priorPractice.stage, lineIndex: priorPractice.lineIndex, misses: priorPractice.misses } },
    }) : undefined
    if (practice) response = practice.response
    response = finalizeConversationTeacherResponse(response, finalTurn)
    if (lessonConversation || freeTalkConversation) response.activityComplete = finalTurn
    const teacherContent = [response.message, response.followUpQuestion].filter(Boolean).join(' ')

    // Educational logic & Mastery determination
    const bounded = finalTurn ||
      (isGrade3Activity && nextTurn >= maxTurns) ||
      (!lessonConversation && nextTurn >= maxTurns)

    const calculatedMasteryStatus = isGoldEpisode
      ? masteryFor(required, skillEvidence, bounded)
      : required.length > 0 && required.every((item) => goalState.includes(item)) &&
        nextTurn >= (isFirstDayScene ? 1 : (goal?.minTurns || 1))
        ? 'MASTERED'
        : bounded && required.length > 0
          ? 'NEEDS_PRACTICE'
          : 'IN_PROGRESS'
    const masteryStatus = finalFreeTalkTurn
      ? 'COMPLETED_WITH_SUPPORT'
      : lessonConversation
      ? finalLessonTurn
        ? gentleSupportComplete ? 'COMPLETED_WITH_SUPPORT'
          : calculatedMasteryStatus === 'MASTERED' ? 'MASTERED' : 'COMPLETED_WITH_SUPPORT'
        : isGrade3Activity && bounded ? calculatedMasteryStatus : 'IN_PROGRESS'
      : calculatedMasteryStatus

    const completed = masteryStatus === 'MASTERED' || masteryStatus === 'COMPLETED_WITH_SUPPORT'
    const requiresRemediation = masteryStatus === 'NEEDS_PRACTICE'
    const waitingActions = [
      'GENTLE_CORRECTION',
      'MODEL_SENTENCE',
      'MODEL_FULL_SENTENCE',
      'WAIT_FOR_REPEAT',
      'GIVE_HINT',
      'RETRY',
    ]
    const shouldRetry = !finalTurn && Boolean(
      response.shouldRetry ||
        waitingActions.includes(response.teachingAction || '') ||
        requiresRemediation,
    )

    const nextRetry = nextRetryState({
      previous: priorRetry,
      shouldRetry,
      hintLevel: response.hintLevel,
      targetSkill:
        response.remainingSkills?.[0] ||
        studentContext.remainingConcepts?.[0] ||
        required.find((skill) => !skillEvidence.some((item) => item.skill === skill)),
      originalUtterance: input.message,
      modelSentence: response.modelSentence,
    })
    const retryState = nextRetry || gentlePoem
      ? {
          ...(nextRetry || { waiting: false, targetSkill: '', attempt: 0,
            hintLevel: 0, originalUtterance: '' }),
          ...(practice ? { practiceScaffold: practice.state } : {}),
          // Preserve bounded, authored word evidence across a browser refresh.
          // Neither this field nor the client chooses mastery or XP.
          ...(gentlePoem ? { gentlePoem: gentlePoem.state } : {}),
        } : undefined

    const freeTalkSummary = finalFreeTalkTurn
      ? `Student conversed for ${nextTurn} turns. Key topics discussed: ${[
          ...(existingConversation?.messages.filter((message) => message.role === 'student').map((message) => message.content) || []),
          input.message,
        ].slice(-4).join('; ').slice(0, 300)}`
      : undefined

    // Persist conversation update
    const conversation = await Conversation.findOneAndUpdate(
      existingConversation
        ? { _id: existingConversation._id }
        : {
            studentId: new Types.ObjectId(studentId),
            lessonId: input.lessonId ? new Types.ObjectId(input.lessonId) : undefined,
            activityId: input.activityId ? new Types.ObjectId(input.activityId) : undefined,
            status: 'ACTIVE',
          },
      {
        $push: {
          messages: {
            $each: [
              {
                role: 'student',
                content: input.message,
                inputMode: input.inputMode || 'TEXT',
                createdAt: new Date(),
              },
              {
                role: 'missJulie',
                content: teacherContent,
                emotion: response.emotion,
                createdAt: new Date(),
              },
            ],
            $slice: -40,
          },
        },
        $set: {
          turnCount: nextTurn,
          goalState,
          skillEvidence,
          retryState: retryState || {
            waiting: false,
            targetSkill: '',
            attempt: 0,
            hintLevel: 0,
            originalUtterance: '',
          },
          masteryStatus,
          status: completed && !isFirstDayScene && (!isClass2Teaching || input.class2DraftAcceptance) ? 'COMPLETED' : 'ACTIVE',
          ...(completed && !isFirstDayScene && (!isClass2Teaching || input.class2DraftAcceptance) ? { completedAt: new Date() } : {}),
          ...(freeTalkSummary ? { summary: freeTalkSummary } : {}),
        },
      },
      { upsert: true, new: true },
    )

    // Complete lesson activity attempt if applicable
    if (completed && !isFirstDayScene && !isClass2Teaching && !input.class2DraftAcceptance && activity && input.activityId && input.lessonId) {
      const score = masteryStatus === 'MASTERED' ? 90 : masteryStatus === 'COMPLETED_WITH_SUPPORT' ? 75 : 55
      await ProgressService.submitAttempt({
        studentId,
        activityId: input.activityId,
        answer: input.message,
        startedAt: conversation.createdAt,
        hintsUsed: Math.max(0, priorRetry?.hintLevel || 0),
        idempotencyKey: `conversation:${conversation._id}`,
        evaluation: { score, feedback: 'Conversation goals demonstrated.' },
      })
    }

    // Persist personal and learning memories
    if (!input.class2DraftAcceptance) {
      await MemoryService.persistVerifiedPersonalFacts({
        studentId,
        transcript: input.message,
        inputMode: input.inputMode || 'TEXT',
        activityId: input.activityId,
        conversationId: conversation._id.toString(),
        turn: nextTurn,
      })
    }

    if (!input.class2DraftAcceptance && skillEvidence.length > 0) {
      await MemoryService.persistLearningEvidence({
        studentId,
        activityId: input.activityId,
        conversationId: conversation._id.toString(),
        evidence: skillEvidence,
      })
    }

    // Apply Qwen-suggested memories if valid
    if (!input.class2DraftAcceptance && response.memoryUpdates && response.memoryUpdates.length > 0) {
      await MemoryService.applyMemorySuggestions({
        studentId,
        suggestions: response.memoryUpdates,
        conversationId: conversation._id.toString(),
        activityId: input.activityId,
        turn: nextTurn,
        transcript: input.message,
      })
    }

    // Record mistakes if Qwen detected language mistakes
    if (!input.class2DraftAcceptance && response.correction?.needed && response.correction.original) {
      await MistakeService.recordMistake(studentId, {
        skill: response.correction.explanation || response.teachingAction || 'grammar',
        expected: response.correction.corrected || '',
        actual: response.correction.original || input.message,
        activityId: input.activityId,
        lessonId: input.lessonId,
        type: 'conversation',
      })
    } else if (!input.class2DraftAcceptance && response.corrections && response.corrections.length > 0) {
      await MistakeService.recordMistake(studentId, {
        skill: 'grammar_or_pronunciation',
        expected: response.corrections[0] || '',
        actual: input.message,
        activityId: input.activityId,
        lessonId: input.lessonId,
        type: 'conversation',
      })
    } else if (priorRetry && !shouldRetry) {
      // If student previously had a mistake retry and now answered correctly, resolve the mistake!
      if (priorRetry.targetSkill) {
        await MistakeService.resolveMistake(studentId, priorRetry.targetSkill)
      }
    }

    return {
      ...response,
      message: response.message,
      emotion: response.emotion,
      shouldRetry,
      hintLevel: retryState?.hintLevel || 0,
      followUpQuestion: response.followUpQuestion,
      conversation: {
        id: conversation._id.toString(),
        status: conversation.status,
        turnCount: conversation.turnCount,
        achievedConcepts: conversation.goalState,
        requiredConcepts: required,
        skillEvidence: conversation.skillEvidence,
        retryState: conversation.retryState,
        masteryStatus: conversation.masteryStatus,
        complete: conversation.status === 'COMPLETED',
      },
    }
  },

  /**
   * End a conversation session and generate a concise summary for future session continuity.
   */
  async endConversation(studentId: string, conversationId: string) {
    const conversation = await Conversation.findOne({
      _id: new Types.ObjectId(conversationId),
      studentId: new Types.ObjectId(studentId),
    })

    if (!conversation) throw ApiError.notFound('Conversation not found')

    if (conversation.status !== 'COMPLETED') {
      conversation.status = 'COMPLETED'
      conversation.completedAt = new Date()
    }

    // If summary doesn't exist yet and there are messages, create a compact summary
    if (!conversation.summary && conversation.messages.length > 1) {
      const studentMessages = conversation.messages
        .filter((m) => m.role === 'student')
        .map((m) => m.content)
      const topics = studentMessages.slice(-4).join('; ')
      conversation.summary = `Student conversed for ${conversation.turnCount} turns. Key topics discussed: ${topics.slice(0, 300)}.`
    }

    await conversation.save()

    return {
      conversationId: conversation._id.toString(),
      status: conversation.status,
      summary: conversation.summary,
      completedAt: conversation.completedAt,
    }
  },
}
