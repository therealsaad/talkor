import { Student } from '../models/Student'
import { CurriculumClass } from '../models/CurriculumClass'
import { Progress } from '../models/Progress'
import { MistakeRecord } from '../models/MistakeRecord'
import { Conversation } from '../models/Conversation'
import { StudentMemory } from '../models/StudentMemory'
import { ActivityAttempt } from '../models/ActivityAttempt'
import { MissJulieContext } from '../providers/ai/AIProvider'
import { ApiError } from '../utils/ApiError'
import { CurriculumAccessService } from './curriculum-access.service'
import { MemoryService } from './memory.service'
import { learningRecallGuidance } from './learning-recall'
import { projectSharedGroundedContext } from './shared-grounded-context'
import { assertFirstDayIntro } from './class1-intro-eligibility'
import { buildLessonTeachingContext, selectLessonSupport } from './lesson-teaching-context'

export interface CompactTutorContext extends MissJulieContext {
  classId?: string
  isFirstSession?: boolean
  lastSessionSummary?: string
  studentXp?: number
  studentStreak?: number
  completedLessonsCount?: number
}

/**
 * StudentContextService is the READ-ONLY assembly layer that gathers real MongoDB student state
 * (profile, curriculum progress, persistent memories, active weaknesses, and previous conversation summary)
 * into a compact, token-efficient structure for Qwen / Miss Julie.
 *
 * It NEVER mutates the database. It NEVER passes raw secrets, passwords, or enormous unstructured histories.
 */
export const StudentContextService = {
  async buildContext(
    studentId: string,
    options: {
      message?: string
      lessonId?: string
      activityId?: string
      promptContext?: string
      currentTarget?: string
      preferredExplanationLanguage?: 'English' | 'Hindi' | 'Marathi'
    } = {},
  ): Promise<CompactTutorContext> {
    const student = await Student.findById(studentId).lean()
    if (!student) throw ApiError.notFound('Student not found')

    // Reuse the authorized records instead of querying an independently supplied
    // lesson and activity again. A caller cannot mix two lesson identities.
    let access: Awaited<ReturnType<typeof CurriculumAccessService.assertLesson>> | null = null
    let activity: Awaited<ReturnType<typeof CurriculumAccessService.assertActivity>>['activity'] | undefined
    if (options.activityId) {
      const authorized = await CurriculumAccessService.assertActivity(studentId, options.activityId)
      access = authorized
      activity = authorized.activity
    } else if (options.lessonId) {
      access = await CurriculumAccessService.assertLesson(studentId, options.lessonId)
    }
    if (access && options.lessonId && String(access.lesson._id) !== options.lessonId)
      throw ApiError.curriculumAccess()
    if (access && !options.activityId) {
      await assertFirstDayIntro({ studentId, schoolId: String(student.schoolId),
        authVersion: student.authVersion || 0, grade: student.grade,
        lessonId: String(access.lesson._id), settings: access.lesson.settings, lessonOnly: true })
    }
    const lesson = access?.lesson
    const level = access?.level

    const klass = await CurriculumClass.findOne({ grade: student.grade }).lean()

    let canonicalLevelId: string | undefined
    let levelTitle = 'Talkora Adventure'
    let lessonTitle = 'English Practice'
    let activityTitle: string | undefined
    let activityTarget: string | undefined
    let unitNumber: number | undefined
    let stage: string | undefined
    let allowedVocabulary: string[] = []
    let learningObjectives: string[] = []
    let requiredConcepts: string[] = []
    let sceneKey: string | undefined
    let digitalType: string | undefined
    let julieProfile: Record<string, string> | undefined

    if (lesson) {
      lessonTitle = lesson.title
      if (level) {
        levelTitle = level.title
        // Use the actual authorized MongoDB lesson's level; never infer from grade alone.
        if (student.grade === 1 && level.number === 1 && String(level.classId) === String(klass?._id)) {
          canonicalLevelId = 'g01-l01'
        }
        if (student.grade === 2 && level.number === 1 && lesson.settings?.experienceId === 'g02-l01' && String(level.classId) === String(klass?._id)) {
          canonicalLevelId = 'g02-l01'
        }
        unitNumber = level.unitNumber || level.number
        learningObjectives = level.learningObjectives || []
      }
    }

    if (activity) {
      activityTitle = activity.title
      sceneKey = typeof activity.metadata?.sceneKey === 'string' ? activity.metadata.sceneKey : undefined
      const conversationTypes = new Set([
        'CONVERSATION',
        'OPEN_CONVERSATION',
        'FOLLOW_UP_CONVERSATION',
        'FINAL_CONVERSATION',
      ])
      const isOpenConversation =
        activity.metadata?.conversationMode === 'OPEN' ||
        conversationTypes.has(String(activity.type || ''))
      const fixedTtsText =
        typeof activity.metadata?.ttsText === 'string'
          ? activity.metadata.ttsText.trim()
          : ''

      // For a live conversation, the question visible to the learner is the
      // source of truth for Qwen too. Never let a stale pronunciation target
      // or a pre-generated TTS line silently change what Miss Julie teaches.
      activityTarget = isOpenConversation
        ? activity.teacherPrompt?.trim() || activity.prompt?.trim() || activity.target?.trim()
        : fixedTtsText || activity.teacherPrompt?.trim() || activity.target?.trim() || activity.prompt?.trim()
      stage = activity.stage
      allowedVocabulary = Array.isArray(activity.metadata?.allowedVocabulary)
        ? (activity.metadata.allowedVocabulary as string[])
        : []
      requiredConcepts = activity.conversationGoal?.requiredConcepts || []
      digitalType =
        typeof activity.metadata?.digitalType === 'string'
          ? activity.metadata.digitalType
          : undefined
      const profile = activity.metadata?.julieProfile
      if (profile && typeof profile === 'object' && !Array.isArray(profile)) {
        julieProfile = Object.fromEntries(
          Object.entries(profile as Record<string, unknown>)
            .filter(([, value]) => typeof value === 'string')
            .map(([key, value]) => [key, String(value)]),
        )
      }
    }

    const scopedTeaching = canonicalLevelId === 'g01-l01' &&
      /^class1-l01-v[34]-/.test(activity?.activityKey || '')

    // An OPEN poem scene has a full teacher prompt, not a one-word pronunciation
    // target. The old voice-session target (e.g. 'grin') must never replace
    // the actual two-line poem question when building the Python AI context.
    if (options.currentTarget?.trim() && !sceneKey?.startsWith('poem-') && !scopedTeaching) {
      activityTarget = options.currentTarget.trim()
    }

    // Active unresolved mistakes
    // Parallelize independent reads to reduce conversation turnaround.
    const [recentMistakes, personalMemories, learningMemories, recentAttempts, learningRecall] = await Promise.all([
      MistakeRecord.find({ studentId, resolved: false }).sort('-lastOccurredAt').limit(5).lean(),
      MemoryService.relevantPersonalFacts(studentId, requiredConcepts.length ? requiredConcepts : ['favourite_sport', 'favourite_food', 'favourite_subject']),
      MemoryService.relevantLearningEvidence(studentId, requiredConcepts),
      ActivityAttempt.find({ studentId, ...(scopedTeaching ? { activityId: activity!._id } : {}) })
        .sort('-createdAt').limit(8).select('score correct hintsUsed').lean(),
      process.env.TALKORA_SCOPED_LEARNING_MEMORY_ENABLED === 'true' && access && lesson && level &&
        !access.isClass2DraftAcceptance && lesson.status === 'active' && level.status === 'active'
        ? MemoryService.scopedLearningRecall({ studentId, classId: String(level.classId),
            levelId: String(level._id), lessonId: String(lesson._id),
            ...(activity ? { activityId: String(activity._id) } : {}) }).catch(() => undefined)
        : Promise.resolve(undefined),
    ])
    // This coaching band is invisible to the child and never changes their grade.
    const average = recentAttempts.length
      ? recentAttempts.reduce((total, attempt) => total + attempt.score, 0) / recentAttempts.length
      : null
    const coaching = average === null || average < 65
      ? 'STARTER: give one short question; accept a word or tiny sentence; provide a model and brief Hindi help if needed.'
      : average < 85
        ? 'DEVELOPING: expect a short full sentence; one hint or correction; ask one syllabus-linked follow-up.'
        : 'EXTENDING: accept clear full sentences and encourage one reason or follow-up, while staying on the same syllabus topic.'

    // Fallback: if no concept-filtered memories found, grab top 6 general memories for personalization
    let generalMemories: Array<{ fact: string; key?: string; value?: string }> = []
    if (personalMemories.length === 0 && learningMemories.length === 0) {
      generalMemories = await StudentMemory.find({ studentId, confidence: { $gte: 0.6 } })
        .sort('-lastReinforcedAt')
        .limit(6)
        .lean()
    }

    const memoryFacts: string[] = [
      ...personalMemories.map((m) => (m.key && m.value ? `${m.key}: ${m.value}` : m.fact)),
      ...generalMemories.map((m) => (m.key && m.value ? `${m.key}: ${m.value}` : m.fact)),
    ].slice(0, 8)

    // Recent conversation and session continuity
    const conversation = options.activityId
      ? await Conversation.findOne({ studentId, activityId: options.activityId, status: 'ACTIVE' }).lean()
      : options.lessonId
        ? await Conversation.findOne({ studentId, lessonId: options.lessonId, status: 'ACTIVE' })
            .sort('-updatedAt')
            .lean()
        : await Conversation.findOne({ studentId, status: 'ACTIVE' })
            .sort('-updatedAt')
            .lean()

    // Find the latest completed conversation for previous session summary
    const pastCompletedConversation = await Conversation.findOne({
      studentId,
      status: 'COMPLETED',
      summary: { $exists: true, $ne: '' },
    })
      .sort('-completedAt')
      .lean()

    const lastSessionSummary = pastCompletedConversation?.summary || undefined
    const totalConversationsCount = await Conversation.countDocuments({ studentId })
    const isFirstSession = totalConversationsCount === 0

    const recentMessages = (conversation?.messages || []).slice(-8)
    const achievedConcepts = conversation?.goalState || []
    const teachingContext = buildLessonTeachingContext({
      grade: student.grade, lessonKey: canonicalLevelId, activity,
      settings: lesson?.settings,
      support: selectLessonSupport({ attempts: recentAttempts, retry: conversation?.retryState }),
    })

    const recentJulieOpeners = (conversation?.messages || [])
      .filter((msg) => msg.role === 'missJulie')
      .slice(-4)
      .map((msg) => msg.content.split(/[.!?]/, 1)[0]?.trim() || '')

    // Student Progress metrics
    let studentXp = 0
    let studentStreak = 0
    let completedLessonsCount = 0

    if (klass) {
      const progress = await Progress.findOne({ studentId, classId: klass._id }).lean()
      if (progress) {
        studentXp = progress.xp || 0
        studentStreak = progress.streak || 0
        completedLessonsCount = progress.levels.reduce(
          (acc, lvl) => acc + lvl.lessons.filter((l) => l.completed).length,
          0,
        )
      }
    }

    const projectedSharedContext = process.env.TALKORA_SHARED_BRAIN_ENABLED === 'true' && access && lesson && level && activity &&
      !access.isKGPilot && !access.isClass1Demo && !access.isClass2DraftAcceptance
      ? projectSharedGroundedContext({ grade: student.grade, levelNumber: level.number,
          classMatches: String(level.classId) === String(klass?._id),
          levelStatus: level.status, availability: level.availability, lessonStatus: lesson.status,
          activityStatus: activity.status, activityKey: activity.activityKey, revision: activity.curriculumVersion,
          aiEnabled: activity.aiEnabled, activityType: activity.type, stage: activity.stage,
          conversationMode: activity.metadata?.conversationMode,
          teacherQuestion: activity.teacherPrompt || activity.prompt,
          metadata: activity.metadata?.sharedTeachingContext, learningRecall })
      : undefined
    const sharedContext = projectedSharedContext &&
      (process.env.TALKORA_SHARED_BRAIN_LEVELS || '').split(',').map(id => id.trim()).includes(projectedSharedContext.lessonKey)
      ? projectedSharedContext : undefined

    return {
      studentName: student.fullName.split(' ')[0],
      grade: student.grade,
      levelId: canonicalLevelId,
      avatarType: student.avatarType || 'BOY',
      levelTitle,
      lessonTitle,
      activityTitle,
      sceneKey,
      activityTarget,
      teachingContext,
      ...(sharedContext ? { sharedContext } : {}),
      recentMistakes: recentMistakes.map(
        (m) => `${m.skill}: expected "${m.expected}", said "${m.actual}"`,
      ),
      memoryFacts,
      ...(learningRecall ? { learningRecall } : {}),
      learningEvidence: [
        ...(learningRecall && learningRecall.advice !== 'NO_HISTORY' ? [learningRecallGuidance(learningRecall)] : []),
        ...[
          `Invisible teaching guidance: ${coaching}`,
          ...learningMemories.map((item) => item.fact),
          ...(conversation?.skillEvidence || [])
            .slice(-8)
            .map((item) => `${item.skill}: ${item.support.toLowerCase()}`),
        ].slice(learningRecall && learningRecall.advice !== 'NO_HISTORY' ? -7 : -8),
      ],
      promptContext: options.promptContext || 'conversation',
      preferredExplanationLanguage: options.preferredExplanationLanguage,
      studentMessage: options.message || '',
      unitNumber,
      stage,
      allowedVocabulary,
      learningObjectives,
      requiredConcepts,
      achievedConcepts,
      remainingConcepts: requiredConcepts.filter(
        (concept) => !achievedConcepts.includes(concept),
      ),
      conversationHistory: recentMessages.map(
        (msg) => `${msg.role}: ${msg.content.slice(0, 420)}`,
      ),
      hintLevel: conversation?.retryState?.hintLevel || 0,
      waitingForRetry: Boolean(conversation?.retryState?.waiting),
      retryTargetSkill: conversation?.retryState?.targetSkill || '',
      recentJulieOpeners,
      digitalType,
      julieProfile,
      classId: klass?._id?.toString(),
      isFirstSession,
      lastSessionSummary,
      studentXp,
      studentStreak,
      completedLessonsCount,
    }
  },
}
