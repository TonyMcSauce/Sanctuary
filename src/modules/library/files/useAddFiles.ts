import { useState } from 'react'
import type { FilesStore } from './store'

export type Notice = { ok: boolean; text: string; undoId?: string; undoLabel?: string; onUndo?: () => void }

/**
 * Adds files one by one and keeps the words people see while it happens: what is being saved, what was saved, and,
 * for each file that could not be, exactly why. One bad file never stops the others.
 * With a `noteId` the files are attached to that note as they are added.
 */
export function useAddFiles(store: FilesStore, online: boolean, noteId: string | null = null) {
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [problems, setProblems] = useState<string[]>([])

  /** Resolves with the ids that were saved. */
  const addMany = async (list: File[]): Promise<string[]> => {
    if (list.length === 0 || busy) return []
    setNotice(null)
    setProblems([])
    const added: { id: string; name: string }[] = []
    const failed: string[] = []
    for (const [i, file] of list.entries()) {
      setBusy(list.length === 1 ? `Saving ${file.name || 'your file'} on this device…` : `Saving file ${i + 1} of ${list.length} on this device…`)
      const res = await store.add(file, { note_id: noteId })
      if (res.status === 'added') added.push({ id: res.file.id, name: res.file.name })
      else failed.push(res.message)
    }
    setBusy(null)
    setProblems(failed)
    if (added.length > 0) {
      const plural = added.length > 1
      const what = plural ? `${added.length} files` : added[0].name
      const where = noteId ? ` and attached ${plural ? 'them' : 'it'} to this note` : ' on this device'
      const next = online ? `${plural ? 'They are' : 'It is'} uploading to your account in the background.` : `You are offline, so ${plural ? 'they' : 'it'} will upload when you are back online.`
      setNotice({ ok: true, text: `Saved ${what}${where}. ${next}` })
    }
    return added.map((a) => a.id)
  }

  return { busy, notice, setNotice, problems, addMany }
}
