'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { ArrowLeft, KeyRound } from 'lucide-react'
import { SchoolShell } from '@/components/school/school-shell'
import { useAuth } from '@/components/auth/auth-provider'
import { schoolService, type StudentPinHealthDetail } from '@/services/school-service'
import { ApiError } from '@/lib/api-client'
import { gradeLabel } from '@/lib/grade-label'
import { pinHealthLabel, pinHealthColor } from '../../pin-health'

type AccountDetail = Omit<StudentPinHealthDetail, 'status'> & { status: StudentPinHealthDetail['status'] | 'unavailable' }

const explanations = {
  unavailable: 'Credential health is temporarily unavailable. You can still verify the existing PIN to restore sign-in; recovery remains school-admin-only.',
  inactive: 'This account is inactive. Restore account access before attempting PIN recovery.',
  missing_lookup: 'The account has no PIN lookup. Verify the existing PIN to restore sign-in without changing the credential.',
  invalid_lookup: 'The stored lookup is malformed. Verify the existing PIN to restore sign-in without changing the credential.',
  legacy_unverified: 'A successful PIN sign-in upgrades the legacy lookup automatically. If sign-in fails, verify the existing PIN here.',
  current_lookup: 'A current-format PIN lookup is present. Only use recovery if the student cannot sign in; this status does not verify the actual PIN.',
}

export default function StudentAccountPage() {
  const { id } = useParams<{ id: string }>()
  const { role, isLoading } = useAuth()
  return (
    <SchoolShell title="Account settings" subtitle="Manage student sign-in and credential health.">
      {isLoading ? <p role="status">Checking access…</p> : role !== 'SCHOOL_ADMIN' ? (
        <p role="alert">Only school administrators can manage student credentials.</p>
      ) : <StudentAccount key={id} id={id} />}
    </SchoolShell>
  )
}

function StudentAccount({ id }: { id: string }) {
  const [detail, setDetail] = useState<AccountDetail | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [open, setOpen] = useState(false)
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [failed, setFailed] = useState(false)
  const inFlight = useRef(false)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  useEffect(() => {
    let active = true
    setDetail(null)
    setLoadError(false)
    async function loadAccount(): Promise<AccountDetail> {
      try {
        return await schoolService.getPinHealth(id)
      } catch (error) {
        // The previous backend has the same protected repair endpoint but not
        // the health endpoint. Preserve recovery during a rolling deployment.
        // Never bypass authentication, authorization, or rate-limit failures.
        if (!(error instanceof ApiError) || error.status !== 404) throw error
        const student = await schoolService.getStudent(id)
        return {
          status: student.status === 'active' ? 'unavailable' : 'inactive',
          student: { id, fullName: student.fullName, rollNumber: student.rollNumber, grade: student.grade },
        }
      }
    }
    loadAccount()
      .then(data => { if (active) setDetail(data) })
      .catch(() => { if (active) setLoadError(true) })
    return () => { active = false }
  }, [id, refresh])

  async function recover() {
    if (inFlight.current || !detail || detail.status === 'inactive' || !/^\d{5}$/.test(pin)) return
    inFlight.current = true
    setBusy(true)
    setMessage('')
    setFailed(false)
    const existingPin = pin
    setPin('')
    try {
      const result = await schoolService.repairPin(id, existingPin)
      if (!alive.current) return
      setOpen(false)
      setMessage(result.repaired
        ? 'Existing PIN lookup restored. The PIN and learning progress are unchanged.'
        : 'Existing PIN verified. Its lookup was already correct.')
      setRefresh(value => value + 1)
    } catch (error) {
      if (!alive.current) return
      setFailed(true)
      setMessage(error instanceof ApiError && error.status === 429
        ? 'Too many attempts. Please wait before trying again.'
        : error instanceof ApiError && error.status === 409
          ? 'The credential could not be updated safely. Contact support; no reset was performed.'
          : error instanceof ApiError && error.status === 400
            ? 'The existing PIN could not be verified. No reset was performed.'
            : 'Unable to verify recovery. Refresh the account status before retrying.')
    } finally {
      inFlight.current = false
      if (alive.current) setBusy(false)
    }
  }

  return (
    <div style={{ maxWidth: 720, display: 'grid', gap: 20 }}>
      <nav style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
        <Link href={`/school/students/${encodeURIComponent(id)}`} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', color: '#4338ca', fontWeight: 700 }}>
          <ArrowLeft size={16} /> Student profile
        </Link>
        <Link href="/school/students/pin-recovery" style={{ color: '#4338ca', fontWeight: 700 }}>PIN recovery queue</Link>
      </nav>
      <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 24, display: 'grid', gap: 14 }}>
        <h2 style={{ fontSize: 21, fontWeight: 800, color: '#0f172a' }}>Sign-in credentials</h2>
        {message && <p role={failed ? 'alert' : 'status'} style={{ color: failed ? '#9a3412' : '#166534' }}>{message}</p>}
        {loadError ? <div role="alert">Credential status is unavailable. <button type="button" onClick={() => setRefresh(value => value + 1)} style={{ color: '#4338ca', fontWeight: 700 }}>Retry</button></div> :
          !detail ? <p role="status">Checking credential health…</p> : <>
            <div>
              <strong>{detail.student.fullName}</strong>
              <p style={{ color: '#64748b' }}>{gradeLabel(detail.student.grade)} · Roll No. {detail.student.rollNumber}</p>
            </div>
            <div>
              <strong style={{ color: pinHealthColor(detail.status) }}>{pinHealthLabel(detail.status)}</strong>
              <p style={{ color: '#475569', marginTop: 6 }}>{explanations[detail.status]}</p>
            </div>
            {detail.status !== 'inactive' && <>
              <button type="button" disabled={busy} aria-expanded={open} aria-controls="existing-pin-recovery"
                onClick={() => { setOpen(value => !value); setPin(''); setMessage(''); setFailed(false) }}
                style={{ width: 'fit-content', display: 'inline-flex', gap: 8, alignItems: 'center', color: '#4338ca', fontWeight: 700, border: '1px solid #c7d2fe', borderRadius: 8, padding: '9px 12px' }}>
                <KeyRound size={16} /> {open ? 'Cancel recovery' : 'Recover existing PIN'}
              </button>
              {open && <form id="existing-pin-recovery" onSubmit={event => { event.preventDefault(); void recover() }} style={{ maxWidth: 360, display: 'grid', gap: 12 }}>
                <p style={{ color: '#475569' }}>Use only the verified PIN already assigned to this student. Recovery does not generate a new PIN.</p>
                <label htmlFor="existing-student-pin" style={{ fontWeight: 600 }}>Existing five-digit PIN</label>
                <input id="existing-student-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={5} pattern="[0-9]{5}" required
                  value={pin} disabled={busy} onChange={event => setPin(event.target.value.replace(/\D/g, '').slice(0, 5))}
                  style={{ padding: 12, border: '1px solid #cbd5e1', borderRadius: 8, width: '100%' }} />
                <button type="submit" disabled={busy || pin.length !== 5} style={{ padding: 12, background: '#4f46e5', color: '#fff', borderRadius: 8, opacity: busy || pin.length !== 5 ? 0.55 : 1 }}>
                  {busy ? 'Verifying…' : 'Verify and restore sign-in'}
                </button>
                <p style={{ fontSize: 13, color: '#64748b' }}>If the original PIN is unknown, follow your school’s authorized reset process. Never guess or share PINs in chat.</p>
              </form>}
            </>}
          </>}
      </section>
    </div>
  )
}
