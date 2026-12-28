'use client'

import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { ActivityEngine } from '@/components/lessons/activity-engine'
import { TalkoraLoader } from '@/components/student/talkora-loader'
import { useAuth } from '@/components/auth/auth-provider'
import { curriculumService, type FastLessonPackage } from '@/services/curriculum-service'
import { ApiError } from '@/lib/api-client'
import { StudentColours } from '@/features/lessons/grades/class-01/level-02/StudentColours'
import { StoryPlayer } from '@/features/lessons/grades/class-01/level-01/HelloAndMePreview'
import type { HelloPractice } from '@/features/lessons/use-story-voice'
import { Class1Immersion } from '@/features/lessons/grades/class-01/level-01/Class1Immersion'
import { resolveStudentLessonRuntime } from '@/services/classroom-runtime'

/** A single grade-authoritative request replaces the old five-request waterfall.
 * The server checks student grade and unit unlock status; URL parameters never
 * select the student's class or reveal hidden activity answers.
 */
export default function StudentLessonPage() {
  const params = useParams()
  const router = useRouter()
  const { session, student, status, token } = useAuth()
  const lessonId = useMemo(() => {
    const id = params?.id
    return typeof id === 'string' ? id : Array.isArray(id) ? (id[0] || '') : ''
  }, [params])
  const [lesson, setLesson] = useState<FastLessonPackage | null>(null)
  const [error, setError] = useState('')
  const [errorReturnPath, setErrorReturnPath] = useState('/student/continue')
  const [hello,setHello]=useState<{token:string;practice:HelloPractice}|null>(null)

  useEffect(() => {
    let live = true
    if(status!=='authenticated'||!student||!token)return
    if (!lessonId) { setError('This lesson link is missing.'); return }
    setLesson(null)
    setHello(null)
    setError('')
    setErrorReturnPath('/student/continue')
    const load=async()=>{
      const data=await curriculumService.getLessonPackage(lessonId)
      if(!live)return
      const runtime=resolveStudentLessonRuntime(data)
      if(runtime.kind==='redirect'){
        if(data.grade!==student.grade)throw Error('The lesson belongs to a different class')
        router.replace(runtime.path)
        return
      }
      if(runtime.kind==='spoken-story'){
        if(data.grade!==student.grade)throw Error('The speaking classroom belongs to a different class')
        const practice=data.spokenV2Practice
        if(!practice||practice.experienceId!==runtime.experienceId||practice.lessonId!==data.lesson.id)throw Error('The speaking classroom is not ready')
        if(practice.lessonId!==lessonId){router.replace('/student/lesson/'+encodeURIComponent(practice.lessonId));return}
        setHello({token,practice});return
      }
      if(live)setLesson({...data,runtime})
    }
    void load()
      .catch(err => {
        if (live) {
          if (student.grade===4&&err instanceof ApiError&&err.code==='ACTIVITY_NOT_AVAILABLE') {
            setErrorReturnPath('/student/home')
          }
          setError(err instanceof Error ? err.message : 'Unable to load your lesson. Please ask your teacher for help.')
        }
      })
    return () => { live = false }
  }, [lessonId,status,student?.id,student?.grade,token,router])

  if (error) {
    return <main className="talkora-error" style={{ textAlign: 'center', padding: 32 }}>
      <h1>Miss Julie could not open the lesson</h1>
      <p>{error}</p>
      <button type="button" onClick={() => router.replace(errorReturnPath)}>
        {errorReturnPath==='/student/home'?'Back to my classroom':'Try my next lesson'}
      </button>
    </main>
  }
  if(hello&&hello.token===token&&student?.grade===1&&hello.practice.lessonId===lessonId)return <StoryPlayer key={lessonId} audience="student" initialPractice={hello.practice}/>
  if (!lesson || !session?.student) return <TalkoraLoader message="Miss Julie is getting your lesson ready..." />
  const runtime=resolveStudentLessonRuntime(lesson)
  if(runtime.kind==='dedicated-page'&&runtime.page==='class1-colours'){
    if(lesson.grade!==student?.grade||lesson.lesson.id!==lessonId)return <main className="talkora-error">This classroom does not match your current lesson.</main>
    return <StudentColours key={lessonId}/>
  }
  if(runtime.kind!=='activity-engine'){
    return <main className="talkora-error"><h1>Miss Julie could not open this classroom.</h1>
      <button type="button" onClick={() => router.replace('/student/continue')}>Back to my lessons</button>
    </main>
  }
  const experienceId=runtime.experienceId
  if (!lesson.activities.length) {
    return <main className="talkora-error"><h1>This lesson has no activities yet.</h1>
      <button type="button" onClick={() => router.replace('/student/home')}>Back to classroom</button>
    </main>
  }
  const firstDayV3 = runtime.presentation === 'class1-first-day' &&
    lesson.activities.length === 10 &&
    lesson.activities.every(activity => activity.activityKey?.startsWith('class1-l01-v3-'))
  const firstDayPoem = runtime.presentation === 'class1-first-day' &&
    lesson.activities.length === 6 &&
    lesson.activities.every(activity => activity.activityKey?.startsWith('class1-l01-v4-poem-'))
  const firstDayReady = firstDayV3 || firstDayPoem
  // The old two-letter-word draft is NOT Balbharati 1.1. Do not put a child
  // through the outdated intro or award credit for the wrong chapter.
  if (runtime.presentation === 'class1-first-day' && !firstDayReady) {
    return <main className="talkora-error" role="alert" style={{ minHeight: '75vh', display: 'grid', placeContent: 'center', gap: 18, textAlign: 'center', padding: 32 }}>
      <h1>Miss Julie is preparing your First Day adventure</h1>
      <p>This lesson is not installed on Talkora yet. Your earlier learning and progress are safely preserved.</p>
      <button type="button" onClick={() => router.replace('/student/continue')}>Back to my lessons</button>
    </main>
  }
  const experience = <ActivityEngine
    key={`${lesson.level.id}:${lesson.lesson.id}`}
    activities={lesson.activities}
    levelTitle={lesson.level.place || lesson.level.title}
    syllabusName={lesson.level.title}
    levelNumber={lesson.level.unitNumber ?? lesson.level.number}
    chapterIntroduction={experienceId === 'g02-l01' ? lesson.class2ChapterIntroduction : undefined}
    localDraftAcceptance={lesson.localDraftAcceptance === true}
    class2Homework={experienceId === 'g02-l01' ? lesson.class2Homework : undefined}
    avatarType={session.student.avatarType}
    studentName={student?.fullName?.trim() || 'Explorer'}
    completedActivityIds={lesson.completedActivityIds}
    experienceId={experienceId}
    backgroundSrc={runtime.presentation === 'class1-first-day' && !firstDayReady
      ? '/lessons/class-01/level-01/two-letter-word-meadow.webp'
      : undefined}
    completionMessage={runtime.presentation === 'class1-first-day'
      ? firstDayPoem
        ? 'Hurray! You listened to, practised and recited My First Day, the Grade One poem.'
        : firstDayV3
        ? 'Wonderful! You learnt about skipping, running, walking, smiling, the school bell, jumping and playing on your first day at school.'
        : `You did it, ${student?.fullName?.trim() || 'Explorer'}! You practised am, an, at, in, is, it, on, and up, then began learning about your first day at school. Your progress is saved.`
      : experienceId === 'g02-l01' && lesson.localDraftAcceptance
      ? 'You explored Holidays Are Over with Miss Julie. Your practice is saved. Let us share these words at home!'
      : undefined}
    homeworkMessage={experienceId === 'g02-l01'
      ? lesson.class2Homework?.length
        ? `Homework: ${lesson.class2Homework.join(' ')}`
        : undefined
      : runtime.presentation === 'class1-first-day'
      ? firstDayPoem
        ? 'Homework: recite the My First Day poem with actions for someone at home.'
        : firstDayV3
        ? 'Homework: tell someone at home: I can walk, I can play, and I am in Grade One.'
        : 'Homework: say “It is up” and “I walk to school” with someone at home.'
      : undefined}
    class1IntroVideoUrl={firstDayReady && typeof lesson.lesson.settings?.introVideoUrl === 'string'
      ? lesson.lesson.settings.introVideoUrl
      : undefined}
    introVideoKey={runtime.presentation === 'class1-first-day' && (firstDayReady || lesson.completedActivityIds.length === 0)
      ? 'class1-g01-l01'
      : lesson.grade === 0 && typeof lesson.lesson.settings?.lessonKey === 'string'
        ? lesson.lesson.settings.lessonKey
        : undefined}
  />
  if(student?.grade===4 && lesson.grade===4 && lesson.level.number>1 && lesson.previousLessonId){
    return <>
      <Link href={'/student/lesson/'+encodeURIComponent(lesson.previousLessonId)}
        className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 font-semibold text-indigo-900 shadow-sm">
        <ArrowLeft size={18} aria-hidden="true"/>Previous Level
      </Link>
      {experience}
    </>
  }
  return runtime.presentation === 'class1-first-day'
    ? <Class1Immersion voiceOnly={firstDayReady}>{experience}</Class1Immersion>
    : experience
}
