'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { useAuth } from '@/components/auth/auth-provider'
import { schoolService, type StudentPinRecoveryQueue } from '@/services/school-service'
import { gradeLabel } from '@/lib/grade-label'
import { pinHealthLabel } from '../pin-health'

export default function PinRecoveryPage() {
  const { role, isLoading } = useAuth()
  return (
    <SchoolShell title="PIN recovery queue" subtitle="Active student accounts with missing or malformed PIN lookups.">
      {isLoading ? <p role="status">Checking access…</p> : role !== 'SCHOOL_ADMIN' ? (
        <p role="alert">Only school administrators can view credential recovery.</p>
      ) : <RecoveryQueue />}
    </SchoolShell>
  )
}

function RecoveryQueue() {
  const [page, setPage] = useState(1)
  const [refresh, setRefresh] = useState(0)
  const [queue, setQueue] = useState<StudentPinRecoveryQueue | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let active = true
    setQueue(null)
    setError(false)
    schoolService.getPinRecoveryQueue(page)
      .then(data => {
        if (!active) return
        if (page > 1 && (page - 1) * data.limit >= data.total) {
          setPage(Math.max(1, Math.ceil(data.total / data.limit)))
        } else setQueue(data)
      })
      .catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [page, refresh])

  return (
    <main style={{ display: 'grid', gap: 18, maxWidth: 920 }}>
      <Link href="/school/students" style={{ display: 'inline-flex', gap: 6, alignItems: 'center', color: '#4338ca', fontWeight: 700 }}>
        <ArrowLeft size={16} /> Student directory
      </Link>
      <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 22, display: 'grid', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
          <h2 style={{ fontSize: 21, fontWeight: 800, color: '#0f172a' }}>{queue ? queue.total + ' accounts require recovery' : 'Accounts requiring recovery'}</h2>
          <button type="button" onClick={() => setRefresh(value => value + 1)} style={{ color: '#4338ca', fontWeight: 700 }}>Refresh</button>
        </div>
        <p style={{ color: '#475569' }}>Open each account’s settings and verify its existing PIN. This queue never shows PINs or changes credentials automatically. Valid legacy lookups are upgraded when students sign in.</p>
        {error ? <p role="alert">The recovery queue is unavailable. Refresh to retry.</p> : !queue ? <p role="status">Loading recovery queue…</p> :
          queue.total === 0 ? <p role="status" style={{ color: '#166534' }}>No active accounts have missing or malformed lookups.</p> :
          <ul style={{ display: 'grid', gap: 8 }}>
            {queue.students.map(student => (
              <li key={student.id} style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 14, display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <div>
                  <strong>{student.fullName}</strong>
                  <p style={{ color: '#64748b', fontSize: 13 }}>{gradeLabel(student.grade)} · Roll No. {student.rollNumber}</p>
                  <p style={{ color: '#9a3412', fontSize: 13 }}>{pinHealthLabel(student.status)}</p>
                </div>
                <Link href={`/school/students/${encodeURIComponent(student.id)}/account`} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', color: '#4338ca', fontWeight: 700 }}>
                  Account settings <ArrowRight size={16} />
                </Link>
              </li>
            ))}
          </ul>}
        {queue && queue.total > queue.limit && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <button type="button" onClick={() => setPage(value => value - 1)} disabled={page <= 1}>Previous</button>
          <span>Page {page} of {Math.ceil(queue.total / queue.limit)}</span>
          <button type="button" onClick={() => setPage(value => value + 1)} disabled={page * queue.limit >= queue.total}>Next</button>
        </div>}
      </section>
    </main>
  )
}
