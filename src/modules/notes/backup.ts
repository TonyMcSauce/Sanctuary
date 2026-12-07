import type { TasksStore } from '@/modules/tasks/store'
import type { NotesStore } from './store'

export type BackupOutcome = 'shared' | 'downloaded' | 'cancelled'

/** Share the backup file where the device supports it (phones), otherwise download it. */
export async function exportBackup(store: NotesStore, tasks?: TasksStore): Promise<BackupOutcome> {
  const data = JSON.stringify({ ...store.exportData(), tasks: tasks?.exportData() ?? [] }, null, 2)
  const name = `sanctuary-backup-${new Date().toISOString().slice(0, 10)}.json`
  const file = new File([data], name, { type: 'application/json' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Sanctuary backup' })
      return 'shared'
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
      // Fall through to a normal download.
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return 'downloaded'
}
