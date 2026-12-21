'use client'

import { useEffect, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'

import { homeForRole, useAuth } from '@/components/auth/auth-provider'
import { apiClient } from '@/lib/api-client'
import { nextKGStudentRoute } from '@/services/kg-resume-service'

export default function LoginLayout({ children }: { children: ReactNode }) {
  const router = useRouter()
  const { status, role, student } = useAuth()

  useEffect(() => {
    if (status !== 'authenticated' || !role) return
    if (role === 'STUDENT' && student?.grade === 2) {
      const controller = new AbortController()
      const fallback = student.greetingsReview ? '/student/greetings' : homeForRole(role)
      void apiClient<{eligible:boolean; complete?:boolean}>('/spoken-v2-student/home',{signal:controller.signal})
        .then(result=>{if(!controller.signal.aborted)router.replace(result.eligible && !result.complete ? '/student/my-home' : fallback)})
        .catch(()=>{if(!controller.signal.aborted)router.replace(fallback)})
      return ()=>controller.abort()
    }
    if (role === 'STUDENT' && student?.grade === 0) {
      let active = true
      nextKGStudentRoute()
        .then((destination) => { if (active) router.replace(destination) })
        .catch(() => { if (active) router.replace('/student/continue') })
      return () => { active = false }
    }
    router.replace(homeForRole(role))
  }, [role, router, status, student?.grade, student?.greetingsReview, student?.id])

  return children
}
