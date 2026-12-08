'use client'
import type { FormEvent, ReactNode } from 'react'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Activity, BarChart3, Bell, BookOpen, Bot, BrainCircuit, CalendarCheck, CalendarDays, ChevronDown, ChevronLeft, ClipboardList, FileText, GraduationCap, LayoutDashboard, Library, LogOut, Menu, MonitorPlay, Search, Settings, Sparkles, Target, Users, X, Layers3, ShieldCheck, UserCheck } from 'lucide-react'
import { useAuth } from '@/components/auth/auth-provider'
import { TalkoraLogo } from '@/components/brand/talkora-logo'
import { educatorAIService, type EducatorAIResponse } from '@/services/educator-ai-service'

interface NavItem {
  href: string
  label: string
  teacherLabel?: string
  icon: typeof LayoutDashboard
  adminOnly?: boolean
}

const navItems: NavItem[] = [
  { href: '/school/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/school/students', label: 'Students', icon: Users },
  { href: '/school/classes', label: 'Classes', teacherLabel: 'My Classes', icon: GraduationCap },
  { href: '/school/curriculum', label: 'Curriculum Explorer', icon: Layers3 },
  { href: '/school/teachers', label: 'Teachers', icon: BookOpen, adminOnly: true },
  { href: '/school/reports', label: 'Learning Progress', teacherLabel: 'Learning Progress', icon: BarChart3 },
  { href: '/school/calendar', label: 'Academic Calendar', icon: CalendarDays, adminOnly: true },
  { href: '/school/settings', label: 'Settings', teacherLabel: 'My Account', icon: Settings },
]

export function SchoolShell({
  children,
  title,
  subtitle,
  workspaceClassName,
}: {
  children: ReactNode
  title: string
  subtitle?: string
  workspaceClassName?: string
}) {
  const path = usePathname()
  const searchParams = useSearchParams()
  const studentGradeParam = searchParams.get('grade')
  const selectedRosterGrade = studentGradeParam !== null && /^\d+$/.test(studentGradeParam)
    ? Number(studentGradeParam)
    : undefined
  const classRosterRoute = path === '/school/students' && selectedRosterGrade !== undefined && selectedRosterGrade <= 10
  const router = useRouter()
  const { session, logout } = useAuth()
  const [menu, setMenu] = useState(false)
  const [classesOpen, setClassesOpen] = useState(
    path.startsWith('/school/classes') ||
    path.startsWith('/school/class-2-dashboard') ||
    path.startsWith('/school/kg-management') ||
    path === '/school/students' ||
    classRosterRoute,
  )
  const [ai, setAi] = useState(false)
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState<EducatorAIResponse | null>(null)
  const [assistantError, setAssistantError] = useState('')
  const [assistantBusy, setAssistantBusy] = useState(false)

  const isTeacher = session?.role === 'TEACHER'
  const name = session?.user?.name || (isTeacher ? 'Teacher' : 'School Administrator')
  const school = session?.school?.name || 'Talkora School'
  const roleLabel = isTeacher ? 'Teacher' : 'School Admin'
  const kgActive = path.startsWith('/school/kg-management')
  const classesActive =
    path.startsWith('/school/classes') ||
    path.startsWith('/school/class-2-dashboard') ||
    kgActive ||
    classRosterRoute

  useEffect(() => {
    if (classesActive) setClassesOpen(true)
  }, [path, classesActive])

  async function askAssistant(message: string) {
    if (!message.trim() || assistantBusy) return
    setQuestion(message)
    setAnswer(null)
    setAssistantError('')
    setAssistantBusy(true)
    try {
      setAnswer(await educatorAIService.ask(message))
    } catch (error) {
      setAssistantError(error instanceof Error ? error.message : 'Talkora AI could not answer. Try again.')
    } finally {
      setAssistantBusy(false)
    }
  }

  function submitAssistant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void askAssistant(question)
  }

  const visibleNav = isTeacher
    ? [
        { href: '/school/teacher-dashboard', label: 'Overview', icon: LayoutDashboard },
        { href: '/school/students', label: 'My Students', icon: Users },
        { href: '/school/teacher-dashboard#classes', label: 'My Classes', icon: GraduationCap },
        { href: '/school/teaching-planner', label: 'Teaching Planner', icon: CalendarDays },
        { href: '/school/classroom-studio', label: 'Teaching Studio', icon: MonitorPlay },
        { href: '/school/resource-library', label: 'Resource Library', icon: Library },
        { href: '/school/classroom-attendance', label: 'Classroom Attendance', icon: CalendarCheck },
        { href: '/school/reports', label: 'Learning Progress', icon: BarChart3 },
        { href: '/school/assignments', label: 'Assignments & Homework', icon: FileText },
        { href: '/school/assessments', label: 'Assessments & Tests', icon: ClipboardList },
        { href: '/school/student-learning-insights', label: 'Student Learning Insights', icon: BrainCircuit },
        { href: '/school/personalized-learning-plans', label: 'Personalized Learning Plans', icon: Target },
        { href: '/school/teacher-dashboard#activities', label: 'Activities', icon: Activity },
        { href: '/school/teacher-dashboard#notifications', label: 'Notifications', icon: Bell },
        { href: '/school/settings', label: 'Profile', icon: Settings },
      ]
    : navItems

  return (
    <div className={`educator-shell ${isTeacher ? 'educator-shell--teacher' : 'educator-shell--school'} ${menu ? 'menu-open' : ''}`}>
      <aside className="educator-sidebar">
        <div className="educator-logo">
          <TalkoraLogo className="talkora-logo--educator" priority />
          <button onClick={() => setMenu(false)} aria-label="Close navigation">
            <ChevronLeft />
          </button>
        </div>

        <div style={{ padding: '0 8px 14px', borderBottom: '1px solid rgba(255,255,255,0.08)', marginBottom: 12 }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 10,
              fontWeight: 800,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: isTeacher ? '#7dd3fc' : '#ffd83d',
              background: 'rgba(255,255,255,0.06)',
              padding: '3px 8px',
              borderRadius: 6,
            }}
          >
            {isTeacher ? <UserCheck size={11} /> : <ShieldCheck size={11} />}
            {roleLabel} Portal
          </span>
        </div>

        <nav>
          {visibleNav.map((item) => {
            const Icon = item.icon
            const label = isTeacher && 'teacherLabel' in item && item.teacherLabel ? item.teacherLabel : item.label

            if (!isTeacher && item.href === '/school/classes') {
              return (
                <div className={`educator-nav-group${classesActive ? ' active' : ''}`} key={item.href}>
                  <button
                    className={`educator-nav-group__toggle${classesActive ? ' active' : ''}`}
                    type="button"
                    aria-expanded={classesOpen}
                    aria-controls="educator-class-links"
                    onClick={() => setClassesOpen((open) => !open)}
                  >
                    <Icon />
                    <span>{label}</span>
                    <ChevronDown className={classesOpen ? 'is-open' : ''} />
                  </button>
                  {classesOpen ? (
                    <div className="educator-nav-group__links" id="educator-class-links">
                      <Link href="/school/classes" className={path.startsWith('/school/classes') ? 'active' : ''} onClick={() => setMenu(false)}>
                        All classes
                      </Link>
                      <Link href="/school/kg-management" className={kgActive ? 'active' : ''} onClick={() => setMenu(false)}>
                        KG
                      </Link>
                      <Link href="/school/students?grade=1" className={classRosterRoute && selectedRosterGrade === 1 ? 'active' : ''} onClick={() => setMenu(false)}>
                        Class 1
                      </Link>
                      <Link href="/school/class-2-dashboard" className={path.startsWith('/school/class-2-dashboard') || (classRosterRoute && selectedRosterGrade === 2) ? 'active' : ''} onClick={() => setMenu(false)}>
                        Class 2
                      </Link>
                      {Array.from({ length: 8 }, (_, index) => index + 3).map((grade) => (
                        <Link
                          href={`/school/students?grade=${grade}`}
                          className={classRosterRoute && selectedRosterGrade === grade ? 'active' : ''}
                          onClick={() => setMenu(false)}
                          key={grade}
                        >
                          Class {grade}
                        </Link>
                      ))}
                    </div>
                  ) : null}
                </div>
              )
            }

            const active =
              path.startsWith(item.href) ||
              (
                item.href === '/school/curriculum' &&
                (
                  path.startsWith('/school/lesson-tracker') ||
                  path.startsWith('/school/kg-preview')
                )
              )

            return (
              <Link
                className={active ? 'active' : ''}
                href={item.href}
                key={item.href}
                onClick={() => setMenu(false)}
              >
                <Icon />
                <span>{label}</span>
              </Link>
            )
          })}
        </nav>

        <button className="educator-ai-launch" onClick={() => setAi(true)}>
          <Sparkles />
          <span>
            <b>Talkora AI</b>
            <small>Educator assistant</small>
          </span>
        </button>

        <div className="educator-account">
          <span>{name.slice(0, 2).toUpperCase()}</span>
          <div>
            <b>{name}</b>
            <small>{school}</small>
          </div>
          <button
            aria-label="Log out"
            title="Log out of Talkora"
            onClick={async () => {
              await logout()
              router.replace(isTeacher ? '/login/teacher' : '/login/school')
            }}
          >
            <LogOut />
          </button>
        </div>
      </aside>

      {menu && <button className="educator-scrim" aria-label="Close navigation" onClick={() => setMenu(false)} />}

      <div className="educator-main">
        <header className="educator-topbar">
          <button className="educator-menu" onClick={() => setMenu(true)} aria-label="Open navigation">
            <Menu />
          </button>
          <div className="educator-page-context" aria-label="Current page">
            <strong>{title}</strong>
            <span>{school}</span>
          </div>
          <Link className="educator-search" href="/school/students">
            <Search />
            <span>Search enrolled students…</span>
          </Link>
          <button className="educator-ai-mobile" onClick={() => setAi(true)}>
            <Sparkles /> Ask Talkora AI
          </button>
          <div className="educator-user" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ cursor: 'default' }}>{name.slice(0, 2).toUpperCase()}</span>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }} className="educator-user-details">
              <strong style={{ fontSize: 13, color: '#0f172a', lineHeight: 1.2 }}>{name}</strong>
              <small style={{ fontSize: 11, color: '#64748b' }}>{school} · {roleLabel}</small>
            </div>
          </div>
        </header>

        <main className={`educator-workspace${workspaceClassName ? ` ${workspaceClassName}` : ''}`}>
          <div className="educator-page-head">
            <div>
              <small>{isTeacher ? `Teacher Workspace · ${name}` : `${school} · School Management`}</small>
              <h1>{title}</h1>
              {subtitle && <p>{subtitle}</p>}
            </div>
          </div>
          {children}
        </main>
      </div>

      <aside className={`educator-ai-panel ${ai ? 'open' : ''}`} aria-hidden={!ai}>
        <header>
          <div>
            <Sparkles />
            <span>
              <b>Talkora AI</b>
              <small>Educator Assistant</small>
            </span>
          </div>
          <button onClick={() => setAi(false)} aria-label="Close assistant">
            <X />
          </button>
        </header>
        <div className="educator-ai-body" style={{ overflowY: 'auto', flex: 1 }}>
          <div className="ai-orb">
            <Bot />
          </div>
          <h2>How can I help?</h2>
          <p>Ask about Talkora curriculum, teaching strategies, or student progress insights.</p>
          <div className="ai-chips">
            {['Summarize class progress', 'Which students need attention?', 'What skill gaps are recorded?'].map((item) => (
              <button type="button" key={item} disabled={assistantBusy} onClick={() => void askAssistant(item)}>
                {item}
              </button>
            ))}
          </div>
          {assistantBusy ? <p role="status">Reviewing your question…</p> : null}
          {assistantError ? (
            <p role="alert" style={{ color: '#a43b35' }}>
              {assistantError}
            </p>
          ) : null}
          {answer ? (
            <div aria-live="polite" style={{ marginTop: 22, display: 'grid', gap: 14 }}>
              <section>
                <h3 style={{ fontSize: 14, margin: '0 0 6px' }}>Answer</h3>
                <p style={{ color: '#334155', fontSize: 13, lineHeight: 1.5, margin: 0 }}>{answer.summary}</p>
              </section>
              {answer.insights.map((item, index) => (
                <section key={`${item.title}-${index}`} style={{ background: '#f5f7fb', borderRadius: 10, padding: 12 }}>
                  <b style={{ fontSize: 12 }}>{item.title}</b>
                  <p style={{ color: '#475569', fontSize: 12, lineHeight: 1.5, margin: '5px 0 0' }}>{item.detail}</p>
                </section>
              ))}
              {answer.actions.length ? (
                <section>
                  <h3 style={{ fontSize: 14 }}>Suggested actions</h3>
                  {answer.actions.map((item, index) => (
                    <p key={`${item.label}-${index}`} style={{ color: '#475569', fontSize: 12 }}>
                      <b>{item.label}</b> — {item.reason}
                    </p>
                  ))}
                </section>
              ) : null}
              {answer.followUpSuggestions.length ? (
                <div className="ai-chips">
                  {answer.followUpSuggestions.map((item) => (
                    <button type="button" key={item} disabled={assistantBusy} onClick={() => void askAssistant(item)}>
                      {item}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
        <form className="educator-ai-input" onSubmit={submitAssistant}>
          <input
            aria-label="Ask Talkora AI"
            placeholder="Ask anything about Talkora or teaching…"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            disabled={assistantBusy}
          />
          <button aria-label="Send" disabled={assistantBusy || !question.trim()}>
            <Sparkles />
          </button>
        </form>
      </aside>
    </div>
  )
}
