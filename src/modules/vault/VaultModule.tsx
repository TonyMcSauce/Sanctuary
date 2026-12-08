import { motion } from 'framer-motion'
import { Button } from '@/ui'
import { VaultIcon } from '@/ui/icons'
import { useSync, useVault } from '@/modules/notes/NotesProvider'
import { syncLabel } from '@/services/sync/label'
import { SetupFlow } from './SetupFlow'
import { UnlockForm } from './UnlockForm'
import { VaultNotes } from './VaultNotes'

export default function VaultModule() {
  const { status, store, message } = useVault()
  const sync = syncLabel(useSync())
  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-[2.4rem] md:text-[3.2rem]">Vault</h1>
        </div>
        {status === 'unlocked' && <Button variant="glass" icon={<VaultIcon size={18} />} onClick={() => void store.lock()}>Lock now</Button>}
      </header>

      {status === 'loading' && <div className="skeleton h-48 rounded-3xl" />}

      {status === 'needs-connection' && (
        <div className="glass-strong max-w-md rounded-[2rem] p-7">
          <span className="lg grid size-14 place-items-center rounded-2xl text-accent"><VaultIcon size={26} /></span>
          <h2 className="display mt-5 text-[1.6rem]">Waiting for sync</h2>
          <p className="mt-2 text-[0.95rem] text-ink-2">Sanctuary needs to check your account once, so it never creates a second vault by mistake. After that, you can open your vault offline.</p>
          <p role="status" className="mt-3 rounded-2xl bg-accent-soft px-4 py-3 text-[0.9rem] text-ink-2">
            <span className="font-medium text-ink">{sync.label}.</span> {sync.detail} Your vault and notes are safe, and nothing has been lost.
          </p>
          <Button className="mt-5" variant="glass" onClick={() => void store.resolve()}>Try again</Button>
        </div>
      )}

      {status === 'no-vault' && (
        <div className="glass-strong max-w-xl rounded-[2rem] p-6 md:p-8">
          {message && <p role="status" className="mb-4 text-[0.9rem] text-ink-2">{message}</p>}
          <SetupFlow
            begin={(p) => store.prepareSetup(p)}
            doneLabel="Create my vault"
            intro="Your vault holds private notes that are encrypted on this device before they are saved or synced. Your passphrase never leaves this device, and we never see what is inside."
          />
        </div>
      )}

      {status === 'locked' && <UnlockForm />}
      {status === 'unlocked' && (
        <motion.div initial={{ opacity: 0, y: 12, scale: 0.99 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 28 }}>
          <VaultNotes />
        </motion.div>
      )}
    </div>
  )
}
