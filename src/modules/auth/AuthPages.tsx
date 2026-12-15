import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '@/app/AuthProvider'
import { Button, Field } from '@/ui'
import { AlertIcon, GoogleIcon, MailIcon } from '@/ui/icons'
import { authService, toAuthError } from '@/services/auth'
import { AuthLayout } from './AuthLayout'
import { StatusPanel } from './StatusPanel'

function FormError({ message }: { message: string }) {
  return (
    <AnimatePresence initial={false}>
      {message && (
        <motion.div
          key={message}
          role="alert"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="overflow-hidden"
        >
          <div className="flex items-start gap-2.5 rounded-2xl bg-[color-mix(in_oklab,var(--danger)_12%,transparent)] p-3.5 text-[0.88rem] text-danger">
            <AlertIcon size={18} className="mt-0.5 shrink-0" />
            <span>{message}</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** A plain length and variety check. It guides people; it does not promise safety. */
function strengthOf(pw: string): 0 | 1 | 2 | 3 {
  if (!pw) return 0
  if (pw.length < 8) return 1
  const varied = /[a-z]/i.test(pw) && /[^a-z]/i.test(pw)
  return pw.length >= 12 || (pw.length >= 10 && varied) ? 3 : 2
}

function StrengthMeter({ password }: { password: string }) {
  const level = strengthOf(password)
  if (level === 0) return null
  const label = ['', 'Keep going, 8 characters or more', 'Good, longer is stronger', 'Strong'][level]
  const color = level === 1 ? 'var(--warn)' : 'var(--ok)'
  return (
    <div className="-mt-1.5" aria-live="polite">
      <div className="flex gap-1.5" aria-hidden>
        {[1, 2, 3].map((i) => (
          <span key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-[var(--line)]">
            <motion.span
              className="block h-full rounded-full"
              style={{ background: color }}
              initial={false}
              animate={{ width: level >= i ? '100%' : '0%' }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            />
          </span>
        ))}
      </div>
      <p className="mt-1.5 text-[0.8rem] text-ink-3">{label}</p>
    </div>
  )
}

function Divider() {
  return (
    <div className="my-5 flex items-center gap-3 text-[0.78rem] uppercase tracking-widest text-ink-3">
      <span className="h-px flex-1 bg-[var(--line)]" />
      or
      <span className="h-px flex-1 bg-[var(--line)]" />
    </div>
  )
}

function GoogleButton({ onError }: { onError: (m: string) => void }) {
  const [busy, setBusy] = useState(false)
  // Coming back from Google by redirect: if sign in did not finish, say why instead of showing a silent login page.
  useEffect(() => {
    authService.finishRedirect().catch((e) => onError(toAuthError(e).message))
  }, [])
  return (
    <Button
      type="button"
      variant="glass"
      block
      size="lg"
      loading={busy}
      icon={<GoogleIcon />}
      onClick={async () => {
        setBusy(true)
        try {
          await authService.signInWithGoogle()
        } catch (e) {
          onError(toAuthError(e).message)
        } finally {
          setBusy(false)
        }
      }}
    >
      Continue with Google
    </Button>
  )
}

function useSubmit(run: () => Promise<void>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await run()
    } catch (err) {
      setError(toAuthError(err).message)
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, setError, submit }
}

export function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/'
  const { busy, error, setError, submit } = useSubmit(async () => {
    await authService.signIn(email, password)
    navigate(from, { replace: true })
  })

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to step back into your space."
      footer={
        <>
          New to Sanctuary?{' '}
          <Link to="/signup" className="font-medium text-accent hover:underline">
            Create your account
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <FormError message={error} />
        <Field label="Email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" leading={<MailIcon size={18} />} required />
        <div>
          <Field label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" required />
          <div className="mt-2 text-right">
            <Link to="/reset" className="text-[0.85rem] font-medium text-accent hover:underline">
              Forgot your password?
            </Link>
          </div>
        </div>
        <Button type="submit" size="lg" block loading={busy}>
          Sign in
        </Button>
      </form>
      <Divider />
      <GoogleButton onError={setError} />
    </AuthLayout>
  )
}

export function SignupPage() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [mismatch, setMismatch] = useState('')
  const navigate = useNavigate()
  const { setUser } = useAuth()
  const { busy, error, setError, submit } = useSubmit(async () => {
    if (password.length < 8) throw Object.assign(new Error(), { code: 'auth/weak-password' })
    if (password !== confirm) {
      setMismatch('The two passwords do not match yet.')
      return
    }
    setMismatch('')
    // Firebase notifies listeners before the display name is saved, so hand the
    // finished profile to the app directly or the new user would not see their name.
    setUser(await authService.signUp(email, password, name))
    navigate('/', { replace: true })
  })

  return (
    <AuthLayout
      title="Create your sanctuary"
      subtitle="A private place for everything that matters to you."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-accent hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <FormError message={error} />
        <Field label="Your name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="What should we call you?" />
        <Field label="Email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" leading={<MailIcon size={18} />} required />
        <Field label="Password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" required />
        <StrengthMeter password={password} />
        <Field label="Confirm password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={mismatch} required />
        <p className="text-center text-[0.8rem] leading-snug text-ink-3">Your notes are saved on this device first. Your vault is encrypted before it leaves it.</p>
        <Button type="submit" size="lg" block loading={busy}>
          Create account
        </Button>
      </form>
      <Divider />
      <GoogleButton onError={setError} />
    </AuthLayout>
  )
}

export function ResetPage() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const { busy, error, submit } = useSubmit(async () => {
    await authService.resetPassword(email)
    setSent(true)
  })

  let body: ReactNode
  if (sent) {
    body = (
      <StatusPanel
        tone="ok"
        title="Check your inbox"
        body={<>If an account exists for {email}, a reset link is on its way. It can take a minute to arrive.</>}
        action={
          <button type="button" onClick={() => setSent(false)} className="text-[0.88rem] font-medium text-accent hover:underline">
            Use a different email
          </button>
        }
      />
    )
  } else {
    body = (
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <FormError message={error} />
        <Field label="Email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" leading={<MailIcon size={18} />} required />
        <Button type="submit" size="lg" block loading={busy}>
          Send reset link
        </Button>
      </form>
    )
  }

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter your email and we will send you a link to choose a new one."
      footer={
        <Link to="/login" className="font-medium text-accent hover:underline">
          Back to sign in
        </Link>
      }
    >
      {body}
    </AuthLayout>
  )
}
