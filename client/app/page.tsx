
'use client'

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react'

import Link from 'next/link'
import { useRouter } from 'next/navigation'

import {
  GraduationCap,
  LockKeyhole,
  Eye,
  EyeOff,
  LogIn,
  School,
  Sparkles,
} from 'lucide-react'

import { useAuth } from '@/components/auth/auth-provider'
import { LanguageSelector, useLanguage } from '@/components/i18n/language-provider'
import './home-login.css'

export default function HomePage() {
  const { t } = useLanguage()
  const router = useRouter()
  const { loginStudentByPin } = useAuth()

  // PIN State
  const [pin, setPin] = useState('')

  // Show / Hide PIN
  const [showPin, setShowPin] = useState(false)

  // Login Loading
  const [loading, setLoading] = useState(false)

  // Error Message
  const [error, setError] = useState('')

  // PIN Input Reference
  const pinInputRef = useRef<HTMLInputElement>(null)

  // Automatically focus PIN on page load / reload
  useEffect(() => {
    pinInputRef.current?.focus()
  }, [])

  // Handle Login
  async function handleLogin(
    e: FormEvent<HTMLFormElement>
  ) {
    e.preventDefault()

    if (!/^\d{5}$/.test(pin) || loading) {
      return
    }

    setLoading(true)
    setError('')

    try {
      await loginStudentByPin(pin)

      // Clear PIN after successful login
      setPin('')

      // Resolve the next lesson from authenticated server progress for every
      // student, including KG Levels 1–5. Never send a KG learner back to the
      // map between PIN login and the lesson they are authorized to resume.
      router.replace('/student/continue')
    } catch {
      setError(
        t("Invalid PIN. Please ask your teacher for help.")
      )

      setPin('')

      // Focus PIN input again after failed login
      pinInputRef.current?.focus()
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="talkora-home">

      <div className="talkora-home__layout">

        {/* LOGIN CARD */}
        <section
          className="talkora-home__card"
          aria-labelledby="talkora-login-title"
        >

          <LanguageSelector />
          {/* GRADUATION CAP */}
          <div className="talkora-home__cap">
            <GraduationCap
              size={43}
              strokeWidth={2.1}
            />
          </div>

          {/* HEADING */}
          <div className="talkora-home__heading">
            <h1 id="talkora-login-title">
              {t("Welcome to")} <span>Talkora</span>
            </h1>

            <p>{t("Student Login")}</p>
          </div>

          {/* LOGIN FORM */}
          <form
            className="talkora-home__form"
            onSubmit={handleLogin}
          >

            <label
              className="talkora-home__label"
              htmlFor="talkora-pin"
            >
              {t("Enter your 5-digit student PIN")}
            </label>

            {/* PIN INPUT */}
            <div className="talkora-home__input-wrap">

              <LockKeyhole
                className="talkora-home__input-icon"
                size={23}
              />

              <input
                ref={pinInputRef}
                autoFocus
                id="talkora-pin"
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete="off"
                maxLength={5}
                placeholder={t("Student PIN")}
                value={pin}
                disabled={loading}
                required
                pattern="[0-9]{5}"
                aria-describedby={
                  error ? 'talkora-login-error' : undefined
                }
                onChange={(e) => {
                  setPin(
                    e.target.value
                      .replace(/\D/g, '')
                      .slice(0, 5)
                  )

                  setError('')
                }}
              />

              {/* SHOW / HIDE PIN */}
              <button
                type="button"
                className="talkora-home__eye"
                onClick={() => {
                  setShowPin(!showPin)
                  pinInputRef.current?.focus()
                }}
                aria-label={
                  showPin ? t("Hide PIN") : t("Show PIN")
                }
                aria-pressed={showPin}
              >
                {showPin ? (
                  <EyeOff size={22} />
                ) : (
                  <Eye size={22} />
                )}
              </button>

            </div>

            {/* HELP TEXT */}
            <p className="talkora-home__help">
              <Sparkles size={16} />
              {t("Your teacher will provide your PIN")}
            </p>

            {/* ERROR MESSAGE */}
            {error && (
              <p
                id="talkora-login-error"
                className="talkora-home__error"
                role="alert"
              >
                {error}
              </p>
            )}

            {/* LOGIN BUTTON */}
            <button
              className="talkora-home__submit"
              type="submit"
              disabled={loading || pin.length !== 5}
            >
              <LogIn size={27} />

              {loading ? t("Logging in...") : t("Login")}
            </button>

          </form>

          {/* TEACHER & SCHOOL LINKS */}
          <div className="talkora-home__links">

            <Link href="/login/teacher">
              <GraduationCap size={18} />
              {t("Teacher Login")}
            </Link>

            <Link href="/login/school">
              <School size={18} />
              {t("School Login")}
            </Link>

          </div>

          {/* DECORATIVE STARS */}
          <div
            className="talkora-home__decor"
            aria-hidden="true"
          >
            <span>✦</span>
            <span>✦</span>
            <span>✦</span>
          </div>

          {/* BOOKS & GLOBE */}
          <div
            className="talkora-home__books"
            aria-hidden="true"
          >
            <span>📚</span>
            <span>🌎</span>
          </div>

        </section>

      </div>

    </main>
  )
}
