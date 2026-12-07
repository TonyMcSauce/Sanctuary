import { useEffect, useState } from 'react'
import { exportBackup } from '@/modules/notes/backup'
import { useNotes } from '@/modules/notes/NotesProvider'
import { requestPersistentStorage, storageStatus, type StorageStatus } from '@/services/local'
import { Button, Card, CardHeader, Pill } from '@/ui'
import { CloudIcon } from '@/ui/icons'

const mb = (n: number | null) => (n === null ? 'unknown' : n < 1024 * 1024 ? 'under 1 MB' : `${(n / 1024 / 1024).toFixed(1)} MB`)

export function DataCard() {
  const { store, notes } = useNotes()
  const [status, setStatus] = useState<StorageStatus | null>(null)
  const [message, setMessage] = useState('')

  useEffect(() => {
    void storageStatus().then(setStatus)
  }, [])

  const protect = async () => {
    await requestPersistentStorage()
    setStatus(await storageStatus())
  }
  const backup = async () => {
    const outcome = await exportBackup(store)
    setMessage(outcome === 'cancelled' ? '' : outcome === 'shared' ? 'Backup shared.' : 'Backup downloaded to this device.')
  }

  return (
    <Card>
      <CardHeader icon={<CloudIcon size={18} />} title="Your data" />
      <p className="text-[0.92rem] text-ink-2">
        Your notes are stored on this device, so they open instantly and work offline. Cloud sync arrives in Milestone 3. Until then, this device holds the only copy, so a backup is a good habit.
      </p>
      <dl className="mt-4 divide-y divide-line text-[0.9rem]">
        <div className="flex items-center justify-between py-3"><dt className="text-ink-2">Notes on this device</dt><dd className="font-medium">{notes.filter((n) => !n.deleted_at).length}</dd></div>
        <div className="flex items-center justify-between py-3"><dt className="text-ink-2">Space used</dt><dd className="font-medium">{mb(status?.usedBytes ?? null)}</dd></div>
        <div className="flex items-center justify-between py-3">
          <dt className="text-ink-2">Protected from clean up</dt>
          <dd>{status === null ? '' : !status.supported ? <Pill>Not supported here</Pill> : status.persisted ? <Pill tone="ok">Protected</Pill> : <Pill tone="warn">Not yet</Pill>}</dd>
        </div>
      </dl>
      {status?.supported && !status.persisted && (
        <p className="mt-3 text-[0.84rem] text-ink-2">
          Your browser may clear stored data if the device runs low on space. Installing Sanctuary to your home screen and using Protect on this device makes that much less likely.
        </p>
      )}
      <div className="mt-5 flex flex-wrap gap-3">
        <Button onClick={backup}>Export a backup</Button>
        {status?.supported && !status.persisted && <Button variant="glass" onClick={protect}>Protect on this device</Button>}
      </div>
      {message && <p role="status" className="mt-3 text-[0.88rem] text-ok">{message}</p>}
    </Card>
  )
}
