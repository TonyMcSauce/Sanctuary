import { motion } from 'framer-motion'
import { useState } from 'react'
import { useAuth } from '@/app/AuthProvider'
import { DataCard } from './DataCard'
import { RemindersCard } from './RemindersCard'
import { VaultCard } from './VaultCard'
import { authService, toAuthError } from '@/services/auth'
import { ACCENTS, Button, Card, CardHeader, Field, Pill, Segmented, cn, springLens, useTheme, type ThemeMode } from '@/ui'
import { CheckIcon, LogOutIcon, MonitorIcon, MoonIcon, SparkIcon, SunIcon } from '@/ui/icons'

/** Firebase provider id: an exact match on a list entry, not a URL check. */
const GOOGLE_PROVIDER_ID = 'google.com'

const MODES: { id: ThemeMode; label: string; icon: React.ReactNode }[] = [
  { id: 'system', label: 'System', icon: <MonitorIcon size={18} /> },
  { id: 'light', label: 'Light', icon: <SunIcon size={18} /> },
  { id: 'dark', label: 'Dark', icon: <MoonIcon size={18} /> },
]

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-[var(--line)] py-3.5 first:border-t-0 first:pt-0 last:pb-0">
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

  const accent = ACCENTS.find((a) => a.id === accentId) ?? ACCENTS[0]!
  const initial = (user?.displayName ?? user?.email ?? '?').charAt(0).toUpperCase()

  return (
    <div>
      <header className="mb-8 md:mb-10">
        <p className="eyebrow">Sanctuary</p>
        <h1 className="display mt-2 text-[2.4rem] leading-tight md:text-[3.2rem]">Settings</h1>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <div className="mb-5 flex items-center gap-4">
              <span className="btn-accent grid size-16 shrink-0 place-items-center rounded-full text-[1.5rem] font-semibold text-accent-fg">{initial}</span>
              <div className="min-w-0">
                <p className="display truncate text-[1.4rem]">{user?.displayName || 'Your account'}</p>
                <p className="truncate text-[0.9rem] text-ink-3">{user?.email}</p>
              </div>
            </div>
            <div className="flex items-end gap-3 pb-4">
              <Field className="min-w-0 flex-1" label="Display name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="What should we call you?" />
              <Button className="shrink-0" variant="glass" loading={accountBusy === 'name'} disabled={name.trim() === (user?.displayName ?? '')} onClick={saveName}>
                Save
              </Button>
            </div>
            <Row label="Email status">{user?.emailVerified ? <Pill tone="ok">Verified</Pill> : <Pill tone="warn">Not verified</Pill>}</Row>
            <Row label="Sign in method">{user?.providerIds.some((id) => id === GOOGLE_PROVIDER_ID) ? 'Google' : 'Email and password'}</Row>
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

          <Card>
            <CardHeader icon={<SparkIcon size={18} />} title="Appearance" />
            <p className="eyebrow mb-2">Theme</p>
            <Segmented
              kind="radio"
              label="Theme"
              value={mode}
              onChange={setMode}
              className="w-full [&>button]:flex-1 [&>button]:justify-center"
              items={MODES.map((m) => ({ id: m.id, label: <span className="flex items-center gap-2">{m.icon}{m.label}</span> }))}
            />

            <p className="eyebrow mb-3 mt-6">Accent colour <span className="ml-1 font-medium text-ink-2">{accent.name}</span></p>
            <div role="radiogroup" aria-label="Accent colour" className="flex flex-wrap gap-3.5">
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
                    className="relative grid size-11 place-items-center rounded-full shadow-[inset_0_1px_0_rgb(255_255_255/0.4),0_6px_14px_-6px_rgb(0_0_0/0.5)] transition-transform hover:scale-105 active:scale-95"
                    style={{ background: resolved === 'dark' ? a.dark : a.light }}
                  >
                    {selected && <motion.span layoutId="accent-ring" aria-hidden className="absolute -inset-1.5 rounded-full ring-2 ring-ink" transition={springLens} />}
                    {selected && (
                      <motion.span initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="relative text-white drop-shadow">
                        <CheckIcon size={18} />
                      </motion.span>
                    )}
                  </button>
                )
              })}
            </div>
          </Card>

          <RemindersCard />
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <VaultCard />
          <DataCard />
        </div>
      </div>
    </div>
  )
}
