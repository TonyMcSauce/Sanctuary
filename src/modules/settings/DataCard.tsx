import { useEffect, useState } from 'react'
import { exportBackup } from '@/modules/notes/backup'
import { useAuth } from '@/app/AuthProvider'
import { useBookmarks, useFiles, useNotes, useSync, useTasks, useVault } from '@/modules/notes/NotesProvider'
import { syncLabel } from '@/services/sync/label'
import { closeAllDatabases, databaseName, deleteDatabase, requestPersistentStorage, storageStatus, type StorageStatus } from '@/services/local'
import { Button, Card, CardHeader, Pill } from '@/ui'
import { CloudIcon } from '@/ui/icons'

const mb = (n: number | null) => (n === null ? 'unknown' : n < 1024 * 1024 ? 'under 1 MB' : `${(n / 1024 / 1024).toFixed(1)} MB`)

export function DataCard() {
  const { store, notes, journal } = useNotes()
  const { store: tasksStore, tasks } = useTasks()
  const { store: bookmarksStore, bookmarks } = useBookmarks()
  const { store: filesStore, files, waiting } = useFiles()
  const { store: vaultStore, parked } = useVault()
  const sync = useSync()
  const { user } = useAuth()
  const info = syncLabel(sync)
  const [removing, setRemoving] = useState(false)
  const safeToRemove = sync.pending === 0 && parked === 0 && !!sync.lastSyncAt && sync.status === 'idle'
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
    const outcome = await exportBackup(store, tasksStore, vaultStore, bookmarksStore, filesStore)
    setMessage(outcome === 'cancelled' ? '' : outcome === 'shared' ? 'Backup shared.' : 'Backup downloaded to this device.')
  }

  const removeLocal = async () => {
    if (!user || !safeToRemove) return
    // Look again right now rather than trusting what was on screen.
    if ((await sync.engine.pendingCount()) > 0 || parked > 0) {
      setMessage('New changes are still waiting to upload. Please wait for sync to finish.')
      return
    }
    if (!window.confirm('Remove all notes, tasks and journal entries from this device? They stay safe in your account and will download again when you sign in. This cannot be undone on this device.')) return
    setRemoving(true)
    try {
      sync.engine.stop()
      store.dispose()
      await closeAllDatabases()
      await deleteDatabase(databaseName(user.uid))
      window.location.assign('/')
    } catch (e) {
      setRemoving(false)
      setMessage(e instanceof Error ? e.message : 'We could not remove the data. Please try again.')
    }
  }

  return (
    <Card>
      <CardHeader icon={<CloudIcon size={18} />} title="Your data" />
      <p className="text-[0.92rem] text-ink-2">
        Your notes, tasks and journal are stored on this device first, so they open instantly and work offline, then sync to your account so your other devices stay up to date. Everything is encrypted in transit and at rest in the cloud. End to end encryption arrives with the private Vault.
      </p>
      <dl className="mt-4 divide-y divide-[var(--line)] text-[0.9rem]">
        <div className="flex items-center justify-between py-3"><dt className="text-ink-2">Sync</dt><dd><Pill tone={info.tone}>{info.label}</Pill></dd></div>
        <div className="flex items-center justify-between py-3"><dt className="text-ink-2">Last synced</dt><dd className="font-medium">{sync.lastSyncAt ? new Date(sync.lastSyncAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Not yet'}</dd></div>
        <div className="flex items-center justify-between py-3"><dt className="text-ink-2">Notes on this device</dt><dd className="font-medium">{notes.filter((n) => !n.deleted_at).length}</dd></div>
        <div className="flex items-center justify-between py-3"><dt className="text-ink-2">Journal entries</dt><dd className="font-medium">{journal.filter((n) => !n.deleted_at).length}</dd></div>
        <div className="flex items-center justify-between py-3"><dt className="text-ink-2">Tasks</dt><dd className="font-medium">{tasks.filter((t) => !t.deleted_at).length}</dd></div>
        <div className="flex items-center justify-between py-3"><dt className="text-ink-2">Bookmarks</dt><dd className="font-medium">{bookmarks.filter((b) => !b.deleted_at).length}</dd></div>
        <div className="flex items-center justify-between py-3"><dt className="text-ink-2">Files</dt><dd className="font-medium">{files.filter((f) => !f.deleted_at).length}{waiting.length > 0 ? `, ${waiting.length} waiting to upload` : ''}</dd></div>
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
        <Button variant="glass" loading={sync.status === 'syncing'} onClick={() => void sync.engine.syncNow()}>Sync now</Button>
        <Button onClick={backup}>Export a backup</Button>
        {status?.supported && !status.persisted && <Button variant="glass" onClick={protect}>Protect on this device</Button>}
      </div>
      <p className="mt-2 text-[0.82rem] text-ink-3">A backup lists your files by name. The files themselves stay safe in your account.</p>
      <div className="mt-6 border-t border-[var(--line)] pt-5">
        <p className="text-[0.88rem] font-medium">Remove data from this device</p>
        <p className="mt-1 text-[0.84rem] text-ink-2">
          {safeToRemove ? 'Everything here is safely in your account. You can clear this device, for example before handing it on.' : parked > 0 ? 'Not available yet: some vault text from a sync conflict is still waiting for you. Unlock your vault once so it is saved properly, then try again.' : sync.pending > 0 ? `Not available yet: ${sync.pending} ${sync.pending === 1 ? 'change has' : 'changes have'} not reached your account. Connect and sync first so nothing is lost.` : 'Available once this device has synced with your account.'}
        </p>
        <Button className="mt-3" variant="danger" disabled={!safeToRemove} loading={removing} onClick={removeLocal}>Remove data from this device</Button>
      </div>
      {message && <p role="status" className="mt-3 text-[0.88rem] text-ok">{message}</p>}
    </Card>
  )
}
