import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/app/AuthProvider'
import { authService, toAuthError } from '@/services/auth'
import { Button, Field, HiddenUsername, Spinner } from '@/ui'
import { AlertIcon, CheckIcon } from '@/ui/icons'
import { AuthLayout } from './AuthLayout'

type Phase = 'working' | 'ready' | 'done' | 'error'

function Status({ tone, title, body, action }: { tone: 'ok' | 'error'; title: string; body: string; action?: ReactNode }) {
  const ok = tone === 'ok'
  return (
    <div className="flex flex-col items-center gap-3 py-2 text-center">
      <span className={`grid size-14 place-items-center rounded-full ${ok ? 'bg-[color-mix(in_oklab,var(--ok)_16%,transparent)] text-ok' : 'bg-[color-mix(in_oklab,var(--danger)_14%,transparent)] text-danger'}`}>
        {ok ? <CheckIcon size={26} /> : <AlertIcon size={26} />}
      </span>
      <p className="font-medium">{title}</p>
      <p className="text-[0.92rem] text-ink-2">{body}</p>
      {action && <div className="mt-2 w-full">{action}</div>}
    </div>
  )
}

/**
 * Landing page for the links in Sanctuary's emails (password reset and email
 * verification), so people never see a generic Firebase screen.
 */
export function ActionPage() {
  const [params] = useSearchParams()
  const mode = params.get('mode')
  const code = params.get('oobCode') ?? ''
  const navigate = useNavigate()
  const { status, setUser } = useAuth()
  const [phase, setPhase] = useState<Phase>('working')
  const [error, setError] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  // One time codes can only be used once, and StrictMode runs effects twice in development.
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    if (!code || (mode !== 'resetPassword' && mode !== 'verifyEmail')) {
      setPhase('error')
      setError('This link is not one we recognise. Please use the link from your most recent email.')
      return
    }
    ;(async () => {
      try {
        if (mode === 'resetPassword') {
          setEmail(await authService.verifyPasswordResetCode(code))
          setPhase('ready')
        } else {
          await authService.applyActionCode(code)
          if (authService.getCurrentUser()) setUser(await authService.reloadUser())
          setPhase('done')
        }
      } catch (e) {
        setError(toAuthError(e).message)
        setPhase('error')
      }
    })()
  }, [code, mode, setUser])

  const submitReset = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (password.length < 8) return setError('Please choose a stronger password with at least 8 characters.')
    if (password !== confirm) return setError('The two passwords do not match yet.')
    setBusy(true)
    try {
      await authService.confirmPasswordReset(code, password)
      setPhase('done')
    } catch (err) {
      setError(toAuthError(err).message)
      setPhase('error')
    } finally {
      setBusy(false)
    }
  }

  const signedIn = status === 'signedIn'
  const isReset = mode === 'resetPassword'
  let body: ReactNode

  if (phase === 'working') {
    body = (
      <div className="flex flex-col items-center gap-3 py-6 text-ink-2">
        <Spinner size={28} />
        <p className="text-[0.92rem]">One moment while we check your link.</p>
      </div>
    )
  } else if (phase === 'error') {
    body = (
      <Status
        tone="error"
        title="We could not complete that"
        body={error}
        action={
          <Link to={isReset ? '/reset' : signedIn ? '/' : '/login'}>
            <Button variant="glass" block>{isReset ? 'Request a new link' : signedIn ? 'Go to Sanctuary' : 'Back to sign in'}</Button>
          </Link>
        }
      />
    )
  } else if (phase === 'done') {
    body = isReset ? (
      <Status
        tone="ok"
        title="Your password has been updated"
        body="You can now sign in with your new password."
        action={<Button block onClick={() => navigate('/login', { replace: true })}>Continue to sign in</Button>}
      />
    ) : (
      <Status
        tone="ok"
        title="Your email is verified"
        body="Thank you. Your account is now confirmed and easier to recover."
        action={<Button block onClick={() => navigate(signedIn ? '/' : '/login', { replace: true })}>{signedIn ? 'Open Sanctuary' : 'Continue to sign in'}</Button>}
      />
    )
  } else {
    body = (
      <form onSubmit={submitReset} className="flex flex-col gap-4" noValidate>
        {email && <HiddenUsername value={email} />}
        {error && (
          <div role="alert" className="rounded-2xl bg-[color-mix(in_oklab,var(--danger)_12%,transparent)] p-3.5 text-[0.88rem] text-danger">
            {error}
          </div>
        )}
        <Field label="New password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" required />
        <Field label="Confirm new password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        <Button type="submit" size="lg" block loading={busy}>Save new password</Button>
      </form>
    )
  }

  return (
    <AuthLayout
      title={isReset ? 'Choose a new password' : 'Verifying your email'}
      subtitle={isReset ? (email ? `For ${email}` : 'Pick something you will remember.') : 'Just a moment.'}
    >
      {body}
    </AuthLayout>
  )
}
