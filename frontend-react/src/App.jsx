import { useEffect, useState } from 'react'
import './App.css'

const texts = {
  uz: {
    description: 'Google hisobingiz orqali xavfsiz kiring.',
    login: 'Google orqali kirish',
    ready: 'Google hisobingiz orqali xavfsiz kiring.',
    unavailable: 'Google orqali kirish hali sozlanmagan. Sayt administratori Google OAuth sozlamalarini kiritishi kerak.',
    failed: "Google akkauntini tasdiqlab bo'lmadi. Qayta urinib ko'ring.",
    cancelled: 'Google orqali kirish bekor qilindi.',
    server: 'Kirish xizmatiga ulanib bo‘lmadi. Keyinroq qayta urinib ko‘ring.',
  },
  ru: {
    description: 'Безопасный вход через аккаунт Google.',
    login: 'Войти через Google',
    ready: 'Безопасный вход через аккаунт Google.',
    unavailable: 'Вход через Google ещё не настроен. Администратору сайта нужно настроить Google OAuth.',
    failed: 'Не удалось подтвердить аккаунт Google. Попробуйте ещё раз.',
    cancelled: 'Вход через Google отменён.',
    server: 'Не удалось подключиться к сервису входа. Попробуйте позже.',
  },
  en: {
    description: 'Sign in securely with your Google account.',
    login: 'Continue with Google',
    ready: 'Sign in securely with your Google account.',
    unavailable: 'Google sign-in is not configured yet. The site administrator must configure Google OAuth.',
    failed: 'Could not verify the Google account. Please try again.',
    cancelled: 'Google sign-in was cancelled.',
    server: 'Could not reach the sign-in service. Please try again later.',
  },
}

function GoogleIcon() {
  return (
    <svg className="google-icon" aria-hidden="true" viewBox="0 0 48 48" focusable="false">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.14-3.08-.4-4.55H24v9.02h12.87c-.56 2.96-2.24 5.48-4.76 7.18l7.73 6C44.36 37.97 46.98 31.84 46.98 24.55Z" />
      <path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a23.95 23.95 0 0 0 0 21.56l7.98-6.19Z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.8l-7.73-6c-2.15 1.45-4.9 2.3-8.17 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" />
    </svg>
  )
}

function App() {
  const lang = document.documentElement.lang || 'uz'
  const text = texts[lang] || texts.uz
  const authError = new URLSearchParams(window.location.search).get('auth')
  const [enabled, setEnabled] = useState(true)
  const [message, setMessage] = useState(
    authError === 'failed' ? text.failed
      : authError === 'cancelled' ? text.cancelled
        : authError === 'unavailable' ? text.unavailable
          : text.ready,
  )

  useEffect(() => {
    const controller = new AbortController()

    fetch('/api/auth/config', { credentials: 'same-origin', signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`Auth configuration request failed (${response.status})`)
        return response.json()
      })
      .then((config) => {
        if (config.googleEnabled) {
          setEnabled(true)
          if (!authError) setMessage(text.ready)
          return
        }
        setEnabled(false)
        setMessage(text.unavailable)
      })
      .catch((error) => {
        if (error.name === 'AbortError') return
        console.error('Kirish sozlamasini tekshirishda xato:', error)
        setEnabled(false)
        setMessage(text.server)
      })

    return () => controller.abort()
  }, [authError, text.ready, text.server, text.unavailable])

  return (
    <main className="gate-screen">
      <div className="bg" />
      <section className="gate-card" aria-labelledby="gate-title">
        <img src="/img/logo.png" alt="Kamyob Tabiat logotipi" />
        <h1 id="gate-title">Kamyob Tabiat</h1>
        <p className="sub">{text.description}</p>

        {enabled ? (
          <a href="/auth/google" id="googleLogin" className="btn-gold google-login">
            <GoogleIcon />
            <span>{text.login}</span>
          </a>
        ) : (
          <button type="button" id="googleLogin" className="btn-gold google-login disabled" aria-disabled="true" disabled>
            <GoogleIcon />
            <span>{text.login}</span>
          </button>
        )}

        <p
          className={`gate-message ${enabled ? '' : 'setup-notice error'}`}
          id="gateMessage"
          role="status"
          aria-live="polite"
        >
          {message}
        </p>
      </section>
    </main>
  )
}

export default App
