
import Link from 'next/link'
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  BookOpenCheck,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  GraduationCap,
  Layers3,
  Map,
  PlayCircle,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  WandSparkles,
} from 'lucide-react'

import { SchoolShell } from '@/components/school/school-shell'
import styles from './curriculum.module.css'

const modules = [
  {
    title: 'Learning Journey Map',
    description:
      'Explore all levels, chapters and the learning path from KG to Class 10.',
    label: 'EXPLORE LEVELS',
    href: '/school/curriculum-map?grade=1&level=1&view=map',
    icon: Map,
    tone: 'blue',
    number: '01',
  },
  {
    title: 'Curriculum Publication',
    description:
      'Review published levels, upcoming content and lessons that need attention.',
    label: 'REVIEW CURRICULUM',
    href: '/school/curriculum-publication',
    icon: ShieldCheck,
    tone: 'purple',
    number: '02',
  },
  {
    title: 'Lesson Coverage',
    description:
      'See how lessons, chapters and activities are organized in the syllabus.',
    label: 'EXPLORE LESSONS',
    href: '/school/curriculum-map?grade=1&view=coverage',
    icon: BookOpen,
    tone: 'green',
    number: '03',
  },
  {
    title: 'Student Progress',
    description:
      'Track recorded attempts, actual lesson activity and verified completions.',
    label: 'TRACK STUDENTS',
    href: '/school/curriculum-map?grade=1&level=1&view=progress',
    icon: Users,
    tone: 'orange',
    number: '04',
  },
  {
    title: 'Teaching Preview',
    description:
      'Preview curriculum content and prepare for classroom teaching.',
    label: 'PREVIEW LESSONS',
    href: '/school/curriculum-map?grade=1&view=teaching',
    icon: PlayCircle,
    tone: 'pink',
    number: '05',
  },
  {
    title: 'Learning Analytics',
    description:
      'Explore school and student learning reports based on recorded progress.',
    label: 'OPEN ANALYTICS',
    href: '/school/reports',
    icon: BarChart3,
    tone: 'cyan',
    number: '06',
  },
] as const

// Add links only after the individual feature pages
// are implemented and tested.
const upcoming = [
  {
    title: 'Lesson Completion Tracker',
    description: 'Dedicated lesson completion and attempt dashboard.',
    icon: BookOpenCheck,
  },
  {
    title: 'Class-wise Curriculum Assignment',
    description: 'Assign the right curriculum to classes.',
    icon: GraduationCap,
  },
  {
    title: 'Weekly Teaching Planner',
    description: 'Plan lessons and classroom activities.',
    icon: CalendarDays,
  },
  {
    title: 'Homework & Assignments',
    description: 'Manage homework and track submissions.',
    icon: ClipboardList,
  },
  {
    title: 'AI Learning Recommendations',
    description: 'Use actual learning records for helpful suggestions.',
    icon: WandSparkles,
  },
  {
    title: 'Achievements & Certificates',
    description: 'Celebrate verified student milestones.',
    icon: Trophy,
  },
] as const

export default function CurriculumHubPage() {
  return (
    <SchoolShell
      title="Curriculum Management"
      subtitle="One beautiful workspace for teaching, planning and student learning."
    >
      <div className={styles.page}>
        <section className={styles.hero}>
          <div className={styles.heroContent}>
            <span className={styles.eyebrow}>
              <Sparkles size={16} />
              TALKORA LEARNING UNIVERSE
            </span>

            <h2>
              Every great journey
              <br />
              starts with a
              <span> little learning.</span>
            </h2>

            <p>
              Discover, manage and track your entire
              curriculum in one connected learning workspace.
            </p>

            <div className={styles.heroActions}>
              <Link
                href="/school/curriculum-map"
                className={styles.primaryAction}
              >
                <Layers3 size={18} />
                Explore Curriculum
                <ArrowRight size={18} />
              </Link>

              <Link
                href="/school/curriculum-publication"
                className={styles.secondaryAction}
              >
                <ShieldCheck size={17} />
                Publication Review
              </Link>
            </div>
          </div>

          <div className={styles.heroArt} aria-hidden="true">
            <span className={styles.orbOne} />
            <span className={styles.orbTwo} />
            <div className={styles.bookCircle}>
              <BookOpen size={92} strokeWidth={1.5} />
              <span className={styles.sparkleOne}>
                <Sparkles size={26} />
              </span>
              <span className={styles.sparkleTwo}>
                <CheckCircle2 size={29} />
              </span>
            </div>
          </div>
        </section>

        <section className={styles.intro}>
          <div>
            <span className={styles.sectionEyebrow}>
              <span className={styles.dot} />
              YOUR CURRICULUM WORKSPACE
            </span>
            <h2>What would you like to explore?</h2>
            <p>
              Select a module to open its dedicated workspace.
            </p>
          </div>

          <span className={styles.moduleCount}>
            {modules.length} modules
          </span>
        </section>

        <div className={styles.moduleGrid}>
          {modules.map((module, index) => {
            const Icon = module.icon

            return (
              <Link
                key={module.title}
                href={module.href}
                className={`${styles.moduleCard} ${styles[module.tone]}`}
                style={{
                  animationDelay: `${index * 65}ms`,
                }}
              >
                <div className={styles.cardTop}>
                  <span className={styles.moduleIcon}>
                    <Icon size={27} strokeWidth={1.8} />
                  </span>
                  <span className={styles.moduleNumber}>
                    {module.number}
                  </span>
                </div>

                <h3>{module.title}</h3>
                <p>{module.description}</p>

                <div className={styles.cardBottom}>
                  <span>{module.label}</span>
                  <span className={styles.arrow}>
                    <ArrowRight size={19} />
                  </span>
                </div>
              </Link>
            )
          })}
        </div>

        <section className={styles.futureSection}>
          <div className={styles.futureHeading}>
            <div>
              <span className={styles.sectionEyebrow}>
                <Sparkles size={14} />
                WHAT'S NEXT
              </span>
              <h2>More learning tools are coming</h2>
              <p>
                These modules will become available after
                their individual features are implemented.
              </p>
            </div>
          </div>

          <div className={styles.futureGrid}>
            {upcoming.map(feature => {
              const Icon = feature.icon

              return (
                <div
                  key={feature.title}
                  className={styles.futureCard}
                >
                  <div className={styles.futureIcon}>
                    <Icon size={21} />
                  </div>

                  <div>
                    <h3>{feature.title}</h3>
                    <p>{feature.description}</p>
                  </div>

                  <span className={styles.soon}>
                    Coming Soon
                  </span>
                </div>
              )
            })}
          </div>
        </section>

        <footer className={styles.footer}>
          <div>
            <ShieldCheck size={18} />
            <span>
              Real progress, secure school access and
              curriculum records remain protected.
            </span>
          </div>
        </footer>
      </div>
    </SchoolShell>
  )
}
