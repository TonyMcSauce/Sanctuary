import { motion } from 'framer-motion'
import { useState } from 'react'
import { VaultCryptoError } from '@/services/crypto/vault'
import { Button, Field, HiddenUsername } from '@/ui'
import { VaultIcon } from '@/ui/icons'
import { useVault } from '@/modules/notes/NotesProvider'
import { SetupFlow } from './SetupFlow'

export function UnlockForm() {
  const { store, message, deviceUnlock } = useVault()
  const [useRecovery, setUseRecovery] = useState(false)
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [lost, setLost] = useState<'closed' | 'warning' | 'new'>('closed')
  const [typed, setTyped] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!secret) return
    setBusy(true)
    setError('')
    try {
      await store.unlock(useRecovery ? { recoveryKey: secret } : { passphrase: secret })
    } catch (err) {
      if (err instanceof VaultCryptoError && err.reason === 'wrong-secret') setError(useRecovery ? 'That recovery key did not open the vault. Please check it and try again.' : 'That passphrase did not open the vault. Please check it and try again.')
      else setError(err instanceof Error ? err.message : 'We could not unlock the vault. Please try again.')
      setBusy(false)
    }
  }

  if (lost === 'new')
    return (
      <SetupFlow
        begin={(p) => store.reset(p)}
        doneLabel="Create a new empty vault"
        intro="This replaces your old vault with a new, empty one. Everything that was in the old vault is gone for good."
      />
    )

  return (
    <motion.div
      className="glass-strong mx-auto max-w-md rounded-[2rem] p-7 md:p-8"
      initial={{ opacity: 0, y: 18, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 240, damping: 26 }}
    >
      <span className="lg grid size-14 place-items-center rounded-2xl text-accent"><VaultIcon size={26} /></span>
      <h2 className="display mt-5 text-[1.8rem]">Your vault is locked</h2>
      {message && <p role="status" className="mt-2 text-[0.9rem] text-ink-2">{message}</p>}
      <form onSubmit={submit} className="mt-5">
        {!useRecovery && <HiddenUsername value="Sanctuary vault" />}
        <Field
          key={useRecovery ? 'recovery' : 'pass'}
          label={useRecovery ? 'Recovery key' : 'Vault passphrase'}
          type={useRecovery ? 'text' : 'password'}
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          autoCapitalize={useRecovery ? 'characters' : 'none'}
          error={error || undefined}
        />
        <Button className="mt-4" type="submit" loading={busy} disabled={!secret}>Unlock</Button>
      </form>
      {deviceUnlock === 'on' && (
        <Button className="mt-3" variant="glass" disabled={busy} onClick={async () => {
          setBusy(true)
          setError('')
          try {
            await store.unlockWithDevice()
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Device unlock did not work. Please use your passphrase.')
            setBusy(false)
          }
        }}>Unlock with this device</Button>
      )}
      <button className="mt-4 block text-[0.9rem] font-medium text-accent" onClick={() => { setUseRecovery(!useRecovery); setSecret(''); setError('') }}>
        {useRecovery ? 'Use my passphrase instead' : 'Use my recovery key instead'}
      </button>

      <div className="mt-10 border-t border-[var(--line-strong)] pt-5">
        {lost === 'closed' ? (
          <button className="text-[0.88rem] text-ink-3 underline-offset-4 hover:underline" onClick={() => setLost('warning')}>I have lost both my passphrase and my recovery key</button>
        ) : (
          <div>
            <p className="font-semibold">Start again with an empty vault</p>
            <p className="mt-1 text-[0.9rem] text-ink-2">Without either one, your existing vault cannot be opened by anyone. You can replace it with a new, empty vault. Everything in the old one will be deleted from this device and from your account.</p>
            <Field className="mt-4" label='Type "delete my vault" to continue' value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
            <div className="mt-4 flex gap-2">
              <Button variant="danger" disabled={typed.trim().toLowerCase() !== 'delete my vault'} onClick={() => setLost('new')}>Delete and start again</Button>
              <Button variant="ghost" onClick={() => { setLost('closed'); setTyped('') }}>Cancel</Button>
            </div>
          </div>
        )}
      </div>
    </motion.div>
  )
}
