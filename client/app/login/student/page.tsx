
'use client'

import { useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, BookOpenCheck, Delete, GraduationCap, LockKeyhole, School, Sparkles } from 'lucide-react'
import { useAuth } from '@/components/auth/auth-provider'
import { TalkoraLogo } from '@/components/brand/talkora-logo'
import { LanguageSelector, useLanguage } from '@/components/i18n/language-provider'
import './student-login.css'

export default function StudentLoginPage() {
  const { t } = useLanguage()
  const { loginStudentByPin } = useAuth()
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const complete = /^\d{5}$/.test(pin)

  function addNumber(value: string) {
    if (busy) return
    setError('')
    setPin(current => (current + value).slice(0, 5))
    inputRef.current?.focus()
  }

  function removeNumber() {
    if (busy) return
    setError('')
    setPin(current => current.slice(0, -1))
    inputRef.current?.focus()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !complete) return
    setBusy(true)
    setError('')
    try {
      await loginStudentByPin(pin)
      setPin('')
      // AuthProvider updates the session; LoginLayout resolves KG progress
      // from the backend and opens the next authorized level directly.
    } catch {
      setError(t("That PIN did not work. Please ask your teacher for help."))
      setPin('')
      inputRef.current?.focus()
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="lab-login">
      <header className="lab-login__header">
        <Link href="/" aria-label={t("Talkora home")} className="lab-login__brand"><TalkoraLogo priority /></Link>
        <nav className="lab-login__staff" aria-label={t("Staff sign-in")}>
          <LanguageSelector />
          <Link href="/login/teacher"><GraduationCap size={17} /> {t("Teacher Login")}</Link>
          <Link href="/login/school"><School size={17} /> {t("School Login")}</Link>
        </nav>
      </header>

      <div className="lab-login__main">
        <section className="lab-login__story" aria-label={t("Welcome to Talkora")}>
          <div className="lab-login__picture" role="img" aria-label={t("Miss Julie teaching English to happy students in a colorful classroom")} />
          <div className="lab-login__story-footer">
            <div className="lab-login__story-label"><Sparkles size={16} /> {t("YOUR ENGLISH ADVENTURE")}</div>
            <h1>{t("Big dreams start")}<br /><span>{t("with little words.")}</span></h1>
            <p>{t("Learn, speak, and shine with Miss Julie!")}</p>
          </div>
        </section>

        <section className="lab-login__panel" aria-labelledby="student-login-heading">
          <div className="lab-login__student-badge"><BookOpenCheck size={21} /> {t("STUDENT LOGIN")}</div>
          <h2 id="student-login-heading">{t("Hello, Superstar!")} <span aria-hidden="true">🌟</span></h2>
          <p className="lab-login__intro">{t("Enter your 5-digit PIN to meet Miss Julie.")}</p>

          <form onSubmit={submit} className="lab-login__form">
            <label className="lab-login__pin-label" htmlFor="lab-student-pin">{t("Your secret PIN")}</label>
            <div className="lab-login__pin-digits" aria-hidden="true">
              {Array.from({ length: 5 }, (_, i) => <div key={i} className={`lab-login__digit ${pin.length > i ? 'lab-login__digit--filled' : ''}`}>{pin.length > i ? '●' : '·'}</div>)}
            </div>
            <input
              id="lab-student-pin"
              ref={inputRef}
              className="lab-login__real-input"
              autoFocus
              type="password"
              autoComplete="off"
              inputMode="numeric"
              maxLength={5}
              pattern="[0-9]{5}"
              aria-label={t("Enter your five digit student PIN")}
              aria-describedby={error ? 'lab-pin-error' : 'lab-pin-help'}
              value={pin}
              onChange={event => { setPin(event.target.value.replace(/\D/g, '').slice(0, 5)); setError('') }}
              disabled={busy}
            />
            <p id="lab-pin-help" className="lab-login__hint">{t("Type your PIN or tap the numbers")}</p>
            <div className="lab-login__keypad" aria-label={t("PIN number keypad")}>
              {['1','2','3','4','5','6','7','8','9','clear','0','delete'].map(value => (
                <button
                  type="button" key={value} disabled={busy}
                  className={`lab-login__key ${value === 'clear' || value === 'delete' ? 'lab-login__key--subtle' : ''}`}
                  aria-label={value === 'delete' ? t("Delete last digit") : value === 'clear' ? t("Clear PIN") : `${t('Digit')} ${value}`}
                  onClick={() => value === 'delete' ? removeNumber() : value === 'clear' ? setPin('') : addNumber(value)}
                >
                  {value === 'delete' ? <Delete size={23}/> : value === 'clear' ? t("Clear") : value}
                </button>
              ))}
            </div>
            {error && <p id="lab-pin-error" role="alert" className="lab-login__error">{error}</p>}
            <button className="lab-login__start" type="submit" disabled={busy || !complete}>
              {busy ? t("Opening your classroom…") : t("Start Learning")} <ArrowRight size={22}/>
            </button>
          </form>
          <p className="lab-login__privacy"><LockKeyhole size={16}/> {t("Shared school computer? Your student login ends when you finish or the session expires.")}</p>
          <Link href="/" className="lab-login__back"><ArrowLeft size={15}/> {t("Back to homepage")}</Link>
        </section>
      </div>
    </main>
  )
}
