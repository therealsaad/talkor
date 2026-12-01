'use client'

import { FormEvent, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { schoolService } from '@/services/school-service'

export default function TeacherActivationPage() {
  const router = useRouter()
  const [token, setToken] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const invitationToken = window.location.hash.slice(1)
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
    if (/^[a-f0-9]{64}$/i.test(invitationToken)) setToken(invitationToken)
    else setError('This setup link is missing or invalid. Ask your school administrator to send a new invitation.')
  }, [])

  async function activate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (password.length < 12 || password.length > 128) {
      setError('Choose a password between 12 and 128 characters.')
      return
    }
    if (password !== confirmPassword) {
      setError('The passwords do not match.')
      return
    }
    setBusy(true)
    try {
      await schoolService.activateKGTeacher(token, password)
      setPassword('')
      setConfirmPassword('')
      router.replace('/login/teacher?activated=1')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Account setup failed. The link may have expired or already been used.')
    } finally {
      setBusy(false)
    }
  }

  return <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20, background: '#f1f5f9' }}>
    <section style={{ width: 'min(100%, 480px)', background: '#fff', borderRadius: 20, padding: 28, boxShadow: '0 12px 40px rgba(15,23,42,.1)' }}>
      <h1>Set up your Talkora teacher account</h1>
      <p>Choose your own password. This invitation link can only be used once and expires after 24 hours.</p>
      {error && <p role="alert" style={{ color: '#b91c1c' }}>{error}</p>}
      <form onSubmit={activate} style={{ display: 'grid', gap: 14 }}>
        <label>Password<input type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        <label>Confirm password<input type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label>
        <button type="submit" disabled={!token || busy}>{busy ? 'Activating…' : 'Activate account'}</button>
      </form>
    </section>
  </main>
}
