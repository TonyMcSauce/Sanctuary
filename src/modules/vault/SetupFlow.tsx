import { useState } from 'react'
import { Button, Field, HiddenUsername } from '@/ui'
import { MIN_PASSPHRASE_LENGTH, type VaultSetup } from './store'
import { RecoveryKeyPanel } from './RecoveryKeyPanel'

/** Choose a passphrase, see the recovery key once, confirm it, then (and only then) create the vault. */
export function SetupFlow({ begin, intro, doneLabel }: { begin: (passphrase: string) => Promise<VaultSetup>; intro: string; doneLabel: string }) {
  const [pass, setPass] = useState('')
  const [again, setAgain] = useState('')
  const [setup, setSetup] = useState<VaultSetup | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const tooShort = pass.length > 0 && pass.length < MIN_PASSPHRASE_LENGTH
  const mismatch = again.length > 0 && again !== pass
  const ready = pass.length >= MIN_PASSPHRASE_LENGTH && pass === again

  const next = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ready) return
    setBusy(true)
    setError('')
    try {
      setSetup(await begin(pass))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not prepare your vault. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const finish = async () => {
    if (!setup) return
    setBusy(true)
    setError('')
    try {
      await setup.commit()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not reach your account. Check your connection and try again.')
      setBusy(false)
    }
  }

  if (setup)
    return (
      <div>
        <h2 className="display text-[1.5rem]">Save your recovery key</h2>
        <div className="mt-4">
          <RecoveryKeyPanel recoveryKey={setup.recoveryKey} onConfirmed={finish} busy={busy} confirmLabel={doneLabel} />
        </div>
        {error && <p role="alert" className="mt-4 text-[0.9rem] text-danger">{error}</p>}
      </div>
    )

  return (
    <form onSubmit={next}>
      <HiddenUsername value="Sanctuary vault" />
      <h2 className="display text-[1.5rem]">Choose a vault passphrase</h2>
      <p className="mt-2 max-w-[52ch] text-[0.95rem] text-ink-2">{intro}</p>
      <div className="mt-5 flex max-w-md flex-col gap-4">
        <Field label="Passphrase" type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" hint={`At least ${MIN_PASSPHRASE_LENGTH} characters. A sentence or a few unrelated words works well.`} error={tooShort ? `Please use at least ${MIN_PASSPHRASE_LENGTH} characters.` : undefined} />
        <Field label="Type it again" type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" error={mismatch ? 'These do not match yet.' : undefined} />
      </div>
      <div className="mt-5 rounded-xl border border-[var(--line-strong)] p-4 text-[0.88rem] text-ink-2">
        <p className="font-semibold text-ink">Please remember</p>
        <p className="mt-1">If you lose both this passphrase and your recovery key, nobody can open your vault, including us. That is what keeps it private.</p>
      </div>
      {error && <p role="alert" className="mt-4 text-[0.9rem] text-danger">{error}</p>}
      <Button className="mt-5" type="submit" loading={busy} disabled={!ready}>Continue</Button>
    </form>
  )
}
