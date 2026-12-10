'use client'

import { useEffect, type ReactNode } from 'react'
import { useLanguage } from '@/components/i18n/language-provider'
import { useRouter } from 'next/navigation'
import { usePathname } from 'next/navigation'

import { homeForRole, useAuth } from '@/components/auth/auth-provider'

export default function SchoolLayout({ children }: { children: ReactNode }) {
  const { t } = useLanguage()
  const router = useRouter()
  const pathname = usePathname()
  const { status, role } = useAuth()
  const isEducator = role === 'SCHOOL_ADMIN' || role === 'TEACHER'
  const gradeDashboardRoute = /^\/school\/classes\/grade\/\d+$/.test(pathname)
  const teacherOnAdminOnlyRoute = role === 'TEACHER' && (
    pathname === '/school/classes' ||
    gradeDashboardRoute ||
    pathname.startsWith('/school/calendar') ||
    pathname.startsWith('/school/teachers') ||
    pathname.startsWith('/school/kg-management') ||
    pathname.startsWith('/school/class-2-dashboard') ||
    pathname.startsWith('/school/students/new') ||
    pathname.endsWith('/edit')
  )
  const adminOnTeacherOnlyRoute = role === 'SCHOOL_ADMIN' && (
    pathname.startsWith('/school/teaching-planner') ||
    pathname.startsWith('/school/classroom-studio') ||
    pathname.startsWith('/school/resource-library') ||
    pathname.startsWith('/school/classroom-attendance') ||
    pathname.startsWith('/school/assignments') ||
    pathname.startsWith('/school/assessments') ||
    pathname.startsWith('/school/student-learning-insights') ||
    pathname.startsWith('/school/personalized-learning-plans')
  )
  const roleDashboardMismatch = status === 'authenticated' && (
    (role === 'TEACHER' && pathname === '/school/dashboard') ||
    (role === 'SCHOOL_ADMIN' && pathname === '/school/teacher-dashboard')
  )

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/login/school')
    if (status === 'authenticated' && role === 'STUDENT') router.replace('/student/home')
    if (roleDashboardMismatch && role) router.replace(homeForRole(role))
    if (status === 'authenticated' && teacherOnAdminOnlyRoute && role) router.replace(homeForRole(role))
    if (status === 'authenticated' && adminOnTeacherOnlyRoute && role) router.replace(homeForRole(role))
    if (status === 'authenticated' && (teacherOnAdminOnlyRoute || adminOnTeacherOnlyRoute) && role) router.replace(homeForRole(role))
  }, [adminOnTeacherOnlyRoute, role, roleDashboardMismatch, router, status, teacherOnAdminOnlyRoute])

  if (status !== 'authenticated' || !isEducator || teacherOnAdminOnlyRoute || adminOnTeacherOnlyRoute || roleDashboardMismatch) {
    return <div className="educator-loading"><i /><span>{t("Opening Educator OS...")}</span></div>
  }

  return children
}
