import { motion } from 'framer-motion'
import { useState } from 'react'
import { useAuth } from '@/app/AuthProvider'
import { DataCard } from './DataCard'
import { RemindersCard } from './RemindersCard'
import { VaultCard } from './VaultCard'
import { authService, toAuthError } from '@/services/auth'
import { ACCENTS, Button, Card, CardHeader, Field, Pill, cn, useTheme, type ThemeMode } from '@/ui'
import { CheckIcon, LogOutIcon, MonitorIcon, MoonIcon, SettingsIcon, SparkIcon, SunIcon } from '@/ui/icons'

const MODES: { id: ThemeMode; label: string; icon: React.ReactNode }[] = [
  { id: 'system', label: 'System', icon: <MonitorIcon size={18} /> },
  { id: 'light', label: 'Light', icon: <SunIcon size={18} /> },
  { id: 'dark', label: 'Dark', icon: <MoonIcon size={18} /> },
]

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-line py-3.5 first:border-t-0 first:pt-0 last:pb-0">
      <span className="text-[0.92rem] text-ink-2">{label}</span>
      <span className="min-w-0 text-right text-[0.92rem] font-medium">{children}</span>
    </div>
  )
}

export function SettingsPage() {
  const { user, setUser } = useAuth()
  const { mode, setMode, accentId, setAccent, resolved } = useTheme()
  const [signingOut, setSigningOut] = useState(false)
  const [name, setName] = useState(user?.displayName ?? '')
  const [accountMsg, setAccountMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [accountBusy, setAccountBusy] = useState<'name' | 'password' | null>(null)
  const [signOutError, setSignOutError] = useState('')

  const saveName = async () => {
    setAccountBusy('name')
    setAccountMsg(null)
    try {
      setUser(await authService.updateDisplayName(name))
      setAccountMsg({ ok: true, text: 'Your name has been updated.' })
    } catch (e) {
      setAccountMsg({ ok: false, text: toAuthError(e).message })
    } finally {
      setAccountBusy(null)
    }
  }

  const changePassword = async () => {
    if (!user?.email) return
    setAccountBusy('password')
    setAccountMsg(null)
    try {
      await authService.resetPassword(user.email)
      setAccountMsg({ ok: true, text: `We have emailed a link to ${user.email} so you can choose a new password.` })
    } catch (e) {
      setAccountMsg({ ok: false, text: toAuthError(e).message })
    } finally {
      setAccountBusy(null)
    }
  }

  const signOut = async () => {
    setSigningOut(true)
    try {
      await authService.signOut()
    } catch (e) {
      setSigningOut(false)
      setSignOutError(toAuthError(e).message)
    }
  }

  return (
    <div>
      <header className="mb-8 md:mb-10">
        <p className="eyebrow">Sanctuary</p>
        <h1 className="display mt-2 text-[2.4rem] leading-tight md:text-[3rem]">Settings</h1>
      </header>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader icon={<SparkIcon size={18} />} title="Appearance" />
          <p className="eyebrow mb-2">Theme</p>
          <div role="radiogroup" aria-label="Theme" className="glass grid grid-cols-3 gap-1 rounded-xl p-1">
            {MODES.map((m) => (
              <button
                key={m.id}
                role="radio"
                aria-checked={mode === m.id}
                onClick={() => setMode(m.id)}
                className={cn('relative flex h-10 items-center justify-center gap-2 rounded-lg text-[0.9rem] font-medium transition-colors', mode === m.id ? 'text-accent-fg' : 'text-ink-2 hover:text-ink')}
              >
                {mode === m.id && <motion.span layoutId="theme-pill" className="absolute inset-0 rounded-lg bg-accent" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
                <span className="relative flex items-center gap-2">
                  {m.icon}
                  {m.label}
                </span>
              </button>
            ))}
          </div>

          <p className="eyebrow mb-3 mt-6">Accent colour</p>
          <div role="radiogroup" aria-label="Accent colour" className="flex flex-wrap gap-3">
            {ACCENTS.map((a) => {
              const selected = a.id === accentId
              return (
                <button
                  key={a.id}
                  role="radio"
                  aria-checked={selected}
                  aria-label={a.name}
                  title={a.name}
                  onClick={() => setAccent(a.id)}
                  className="relative grid size-11 place-items-center rounded-full transition-transform hover:scale-105"
                  style={{ background: resolved === 'dark' ? a.dark : a.light }}
                >
                  {selected && (
                    <motion.span initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="grid size-full place-items-center rounded-full ring-2 ring-ink ring-offset-2 ring-offset-bg text-white">
                      <CheckIcon size={18} />
                    </motion.span>
                  )}
                </button>
              )
            })}
          </div>
        </Card>

        <Card>
          <CardHeader icon={<SettingsIcon size={18} />} title="Account" />
          <div className="flex items-end gap-3 pb-4">
            <Field className="flex-1" label="Display name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="What should we call you?" />
            <Button variant="glass" className="mb-0" loading={accountBusy === 'name'} disabled={name.trim() === (user?.displayName ?? '')} onClick={saveName}>
              Save
            </Button>
          </div>
          <Row label="Email">{user?.email}</Row>
          <Row label="Email status">{user?.emailVerified ? <Pill tone="ok">Verified</Pill> : <Pill tone="warn">Not verified</Pill>}</Row>
          <Row label="Sign in method">{user?.providerIds.includes('google.com') ? 'Google' : 'Email and password'}</Row>
          {accountMsg && (
            <p role="status" className={cn('mt-4 text-[0.88rem]', accountMsg.ok ? 'text-ok' : 'text-danger')}>
              {accountMsg.text}
            </p>
          )}
          <div className="mt-5 flex flex-wrap gap-3">
            {user?.providerIds.includes('password') && (
              <Button variant="glass" loading={accountBusy === 'password'} onClick={changePassword}>
                Change password
              </Button>
            )}
            <Button variant="danger" icon={<LogOutIcon size={18} />} loading={signingOut} onClick={signOut}>
              Sign out
            </Button>
          </div>
          {signOutError && <p role="alert" className="mt-3 text-[0.88rem] text-danger">{signOutError}</p>}
        </Card>

        <RemindersCard />

        <VaultCard />

        <DataCard />
      </div>
    </div>
  )
}
