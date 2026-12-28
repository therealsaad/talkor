'use client'

import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useAuth } from '@/components/auth/auth-provider'
import { teacherPortalService } from '@/services/teacher-portal-service'

type Division = 'A' | 'B' | 'C' | 'D'
type AccessState = 'checking' | 'allowed' | 'denied' | 'error'

export function StaffCurriculumPreviewGuard({
  grade,
  division,
  children,
}: {
  grade: number
  division?: Division
  children: ReactNode
}) {
  const { status, role, session } = useAuth()
  const [resolved, setResolved] = useState<{ key: string; access: AccessState } | null>(null)
  const [retry, setRetry] = useState(0)
  const accessKey = JSON.stringify([grade, division, role, status, session?.school?.id, session?.user?.id, retry])
  const access: AccessState = status === 'loading'
    ? 'checking'
    : status !== 'authenticated'
      ? 'denied'
      : role === 'SCHOOL_ADMIN'
        ? 'allowed'
        : role !== 'TEACHER'
          ? 'denied'
          : resolved?.key === accessKey
            ? resolved.access
            : 'checking'

  useEffect(() => {
    let active = true
    if (status !== 'authenticated' || role !== 'TEACHER') return () => { active = false }

    void teacherPortalService.getClassrooms()
      .then((classrooms) => {
        if (active) {
          setResolved({ key: accessKey, access: classrooms.some((classroom) =>
            classroom.grade === grade &&
            (!division || !classroom.division || classroom.division === division),
          ) ? 'allowed' : 'denied' })
        }
      })
      .catch(() => {
        if (active) setResolved({ key: accessKey, access: 'error' })
      })

    return () => { active = false }
  }, [accessKey, division, grade, role, session?.school?.id, session?.user?.id, status])

  if (status === 'loading' || access === 'checking') {
    return <section role="status" style={{ minHeight: '28vh', display: 'grid', placeItems: 'center' }}>Checking your classroom assignment…</section>
  }
  if (access === 'error') {
    return <section role="alert" style={{ minHeight: '28vh', display: 'grid', placeItems: 'center', textAlign: 'center', padding: 24 }}>
      <div>
        <p>Your classroom assignment could not be verified. Preview access remains closed.</p>
        <button type="button" onClick={() => setRetry((value) => value + 1)}>Retry</button>
      </div>
    </section>
  }
  if (access !== 'allowed') {
    return <section role="alert" style={{ minHeight: '28vh', display: 'grid', placeItems: 'center', textAlign: 'center', padding: 24 }}>
      <div>
        <h1>This class preview is not assigned to your account</h1>
        <p>Ask your school administrator to confirm your classroom assignment.</p>
        <Link href="/school/teacher-dashboard">Back to my workspace</Link>
      </div>
    </section>
  }

  return children
}
