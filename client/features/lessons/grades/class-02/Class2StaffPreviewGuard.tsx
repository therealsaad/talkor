'use client'

import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useAuth } from '@/components/auth/auth-provider'
import { teacherPortalService } from '@/services/teacher-portal-service'

export function Class2StaffPreviewGuard({ children }: { children: ReactNode }) {
  const { status, role } = useAuth()
  const [allowed, setAllowed] = useState<boolean | null>(null)

  useEffect(() => {
    let active = true
    if (status !== 'authenticated') return () => { active = false }
    if (role === 'SCHOOL_ADMIN') {
      void Promise.resolve().then(() => { if (active) setAllowed(true) })
      return () => { active = false }
    }
    if (role !== 'TEACHER') {
      void Promise.resolve().then(() => { if (active) setAllowed(false) })
      return () => { active = false }
    }
    void teacherPortalService.getClassrooms()
      .then((classrooms) => {
        if (active) setAllowed(classrooms.some((classroom) => classroom.grade === 2))
      })
      .catch(() => {
        if (active) setAllowed(false)
      })
    return () => { active = false }
  }, [role, status])

  if (status === 'loading' || allowed === null) {
    return <main role="status" style={{ minHeight: '70vh', display: 'grid', placeItems: 'center' }}>Opening Class 2 staff preview…</main>
  }
  if (!allowed) {
    return <main role="alert" style={{ minHeight: '70vh', display: 'grid', placeItems: 'center', textAlign: 'center', padding: 32 }}>
      <div>
        <h1>Class 2 preview is not assigned to this account</h1>
        <p>Ask your school administrator to assign your teacher account to Class 2.</p>
        <Link href="/school/teacher-dashboard">Back to my workspace</Link>
      </div>
    </main>
  }
  return children
}
