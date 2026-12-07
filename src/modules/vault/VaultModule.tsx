import { Button } from '@/ui'
import { VaultIcon } from '@/ui/icons'
import { useVault } from '@/modules/notes/NotesProvider'
import { SetupFlow } from './SetupFlow'
import { UnlockForm } from './UnlockForm'
import { VaultNotes } from './VaultNotes'

export default function VaultModule() {
  const { status, store, message } = useVault()
  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Private</p>
          <h1 className="display mt-1 text-[2.2rem] md:text-[2.8rem]">Vault</h1>
        </div>
        {status === 'unlocked' && <Button variant="glass" icon={<VaultIcon size={18} />} onClick={() => void store.lock()}>Lock now</Button>}
      </header>

      {status === 'loading' && <div className="skeleton h-48 rounded-2xl" />}

      {status === 'needs-connection' && (
        <div className="max-w-md">
          <span className="grid size-12 place-items-center rounded-xl bg-accent-soft text-accent"><VaultIcon size={24} /></span>
          <h2 className="display mt-4 text-[1.6rem]">Connect to set up your vault</h2>
          <p className="mt-2 text-[0.95rem] text-ink-2">Sanctuary needs to check your account once, so it never creates a second vault by mistake. After that, you can open your vault offline.</p>
          <Button className="mt-5" variant="glass" onClick={() => void store.resolve()}>Try again</Button>
        </div>
      )}

      {status === 'no-vault' && (
        <div className="max-w-xl">
          {message && <p role="status" className="mb-4 text-[0.9rem] text-ink-2">{message}</p>}
          <SetupFlow
            begin={(p) => store.prepareSetup(p)}
            doneLabel="Create my vault"
            intro="Your vault holds private notes that are encrypted on this device before they are saved or synced. Your passphrase never leaves this device, and we never see what is inside."
          />
        </div>
      )}

      {status === 'locked' && <UnlockForm />}
      {status === 'unlocked' && <VaultNotes />}
    </div>
  )
}
