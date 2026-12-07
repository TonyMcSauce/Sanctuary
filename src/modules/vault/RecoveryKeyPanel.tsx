import { useState } from 'react'
import { Button, Field } from '@/ui'

const clean = (text: string) => text.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1')

/**
 * Shows a recovery key once and will not continue until the person proves they have it,
 * by typing the last characters back. A key nobody saved is worse than no key.
 */
export function RecoveryKeyPanel({ recoveryKey, onConfirmed, busy, confirmLabel = 'Continue' }: { recoveryKey: string; onConfirmed: () => void; busy?: boolean; confirmLabel?: string }) {
  const [typed, setTyped] = useState('')
  const [copied, setCopied] = useState(false)
  const tail = clean(recoveryKey).slice(-8)
  const matches = clean(typed) === tail

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(recoveryKey)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      /* The key is on screen, so nothing is lost if the clipboard is unavailable. */
    }
  }
  const download = () => {
    const file = new Blob([`Sanctuary vault recovery key\n\n${recoveryKey}\n\nKeep this somewhere safe, away from the device you use Sanctuary on.\nIt can open your vault if you forget your passphrase. Nobody else, including us, can recover it for you.\n`], { type: 'text/plain' })
    const url = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = url
    a.download = 'sanctuary-recovery-key.txt'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  return (
    <div>
      <p className="text-[0.95rem] text-ink-2">
        This is your recovery key. If you forget your passphrase, it is the only other way into your vault. We cannot show it again and we cannot recover it for you.
      </p>
      <p aria-label="Your recovery key" className="mt-5 select-all rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-4 py-4 text-center text-[1.25rem] font-semibold leading-relaxed tracking-[0.04em] tabular-nums md:text-[1.4rem]">
        {[recoveryKey.split('-').slice(0, 4).join('-'), recoveryKey.split('-').slice(4).join('-')].map((row) => (
          <span key={row} className="block">{row}</span>
        ))}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="glass" onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
        <Button size="sm" variant="glass" onClick={download}>Download as a file</Button>
      </div>
      <p className="mt-4 text-[0.86rem] text-ink-3">Keep it in a password manager, or print it and put it somewhere safe. Keep it away from this device.</p>
      <Field className="mt-5" label="Type the last 8 characters to confirm you have saved it" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
      <Button className="mt-4" loading={busy} disabled={!matches} onClick={onConfirmed}>{confirmLabel}</Button>
    </div>
  )
}
