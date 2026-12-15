import { useState } from 'react'
import { Link } from 'react-router-dom'
import { VaultCryptoError } from '@/services/crypto/vault'
import { useVault } from '@/modules/notes/NotesProvider'
import { AUTO_LOCK_OPTIONS, MIN_PASSPHRASE_LENGTH } from '@/modules/vault/store'
import { RecoveryKeyPanel } from '@/modules/vault/RecoveryKeyPanel'
import { Button, Card, CardHeader, Field, HiddenUsername, Pill } from '@/ui'
import { VaultIcon } from '@/ui/icons'

type Panel = 'none' | 'passphrase' | 'recovery' | 'show-key' | 'device'

export function VaultCard() {
  const { store, status, autoLockMinutes, deviceUnlock } = useVault()
  const [panel, setPanel] = useState<Panel>('none')
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const hasVault = status === 'locked' || status === 'unlocked'
  const fail = (e: unknown) => setMessage({ ok: false, text: e instanceof VaultCryptoError && e.reason === 'wrong-secret' ? 'That passphrase did not open the vault.' : e instanceof Error ? e.message : 'The vault could not finish that. Please check your connection and try again.' })
  const close = () => { setPanel('none'); setCurrent(''); setNext('') }

  const changePassphrase = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      await store.changePassphrase({ passphrase: current }, next)
      close()
      setMessage({ ok: true, text: 'Your vault passphrase has been changed. Your other devices will use the new one.' })
    } catch (err) {
      fail(err)
    } finally {
      setBusy(false)
    }
  }
  const enableDevice = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      await store.enableDeviceUnlock({ passphrase: current })
      close()
      setMessage({ ok: true, text: 'This device can now open your vault with its own security. Your passphrase still works everywhere.' })
    } catch (err) {
      fail(err)
    } finally {
      setBusy(false)
    }
  }
  const newRecovery = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      setKey(await store.newRecoveryKey(current))
      setCurrent('')
      setPanel('show-key')
    } catch (err) {
      fail(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader icon={<VaultIcon size={18} />} title="Vault" action={hasVault ? <Pill tone={status === 'unlocked' ? 'ok' : 'neutral'}>{status === 'unlocked' ? 'Unlocked' : 'Locked'}</Pill> : undefined} />
      {!hasVault ? (
        <p className="text-[0.92rem] text-ink-2">You have not set up a vault yet. <Link to="/vault" className="font-medium text-accent">Set one up</Link> when you are ready.</p>
      ) : (
        <>
          <p className="text-[0.92rem] text-ink-2">Vault notes are encrypted on this device. Your passphrase and recovery key never leave it.</p>
          <dl className="mt-4 divide-y divide-[var(--line)] text-[0.9rem]">
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-ink-2"><label htmlFor="autolock">Lock automatically after</label></dt>
              <dd>
                <select id="autolock" value={autoLockMinutes} onChange={(e) => store.setAutoLock(Number(e.target.value))} className="field-input h-9 rounded-full px-3 font-medium">
                  {AUTO_LOCK_OPTIONS.map((m) => <option key={m} value={m}>{m} {m === 1 ? 'minute' : 'minutes'}</option>)}
                </select>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-ink-2">Unlock with this device</dt>
              <dd>
                {deviceUnlock === 'unsupported' ? <Pill>Not supported here</Pill>
                  : deviceUnlock === 'on' ? <Button size="sm" variant="glass" onClick={() => void store.disableDeviceUnlock()}>Turn off</Button>
                  : <Button size="sm" variant="glass" onClick={() => { setMessage(null); setPanel('device') }}>Turn on</Button>}
              </dd>
            </div>
          </dl>
          {panel === 'none' && (
            <div className="mt-4 flex flex-wrap gap-3">
              {status === 'unlocked' && <Button variant="glass" onClick={() => void store.lock()}>Lock now</Button>}
              <Button variant="glass" onClick={() => { setMessage(null); setPanel('passphrase') }}>Change passphrase</Button>
              <Button variant="glass" onClick={() => { setMessage(null); setPanel('recovery') }}>New recovery key</Button>
            </div>
          )}
          {panel === 'passphrase' && (
            <form onSubmit={changePassphrase} className="mt-4 flex max-w-md flex-col gap-4">
              <HiddenUsername value="Sanctuary vault" />
              <Field label="Current passphrase" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
              <Field label="New passphrase" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" hint={`At least ${MIN_PASSPHRASE_LENGTH} characters.`} />
              <div className="flex gap-2">
                <Button type="submit" loading={busy} disabled={!current || next.length < MIN_PASSPHRASE_LENGTH}>Change passphrase</Button>
                <Button type="button" variant="ghost" onClick={close}>Cancel</Button>
              </div>
            </form>
          )}
          {panel === 'device' && (
            <form onSubmit={enableDevice} className="mt-4 flex max-w-md flex-col gap-4">
              <HiddenUsername value="Sanctuary vault" />
              <p className="text-[0.88rem] text-ink-2">Your device will ask for your fingerprint, face or screen lock. The key that makes this work stays on this device and is never uploaded. Not every browser and device supports it.</p>
              <Field label="Vault passphrase" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
              <div className="flex gap-2">
                <Button type="submit" loading={busy} disabled={!current}>Turn on</Button>
                <Button type="button" variant="ghost" onClick={close}>Cancel</Button>
              </div>
            </form>
          )}
          {panel === 'recovery' && (
            <form onSubmit={newRecovery} className="mt-4 flex max-w-md flex-col gap-4">
              <HiddenUsername value="Sanctuary vault" />
              <p className="text-[0.88rem] text-ink-2">Your old recovery key will stop working as soon as you make a new one.</p>
              <Field label="Vault passphrase" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
              <div className="flex gap-2">
                <Button type="submit" loading={busy} disabled={!current}>Make a new recovery key</Button>
                <Button type="button" variant="ghost" onClick={close}>Cancel</Button>
              </div>
            </form>
          )}
          {panel === 'show-key' && (
            <div className="mt-4 max-w-md">
              <RecoveryKeyPanel recoveryKey={key} confirmLabel="I have saved it" onConfirmed={() => { setKey(''); close(); setMessage({ ok: true, text: 'Your new recovery key is active.' }) }} />
            </div>
          )}
        </>
      )}
      {message && <p role="status" className={`mt-3 text-[0.88rem] ${message.ok ? 'text-ok' : 'text-danger'}`}>{message.text}</p>}
    </Card>
  )
}
