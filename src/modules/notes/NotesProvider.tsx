import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { authService } from '@/services/auth'
import { requestPersistentStorage } from '@/services/local'
import { SyncEngine } from '@/services/sync/engine'
import { BookmarksStore, type BookmarksSnapshot } from '@/modules/library/bookmarks/store'
import { FilesStore, type FilesSnapshot } from '@/modules/library/files/store'
import { TasksStore, type TasksSnapshot } from '@/modules/tasks/store'
import { VaultStore, type VaultSnapshot } from '@/modules/vault/store'
import { NotesStore, type NotesSnapshot } from './store'

const StoreContext = createContext<NotesStore | null>(null)
const TasksContext = createContext<TasksStore | null>(null)
const BookmarksContext = createContext<BookmarksStore | null>(null)
const FilesContext = createContext<FilesStore | null>(null)
const SyncContext = createContext<SyncEngine | null>(null)
const VaultContext = createContext<VaultStore | null>(null)

/** One store and one sync engine per signed in account. Mounted by the app shell, keyed by uid. */
export function NotesProvider({ uid, children }: { uid: string; children: ReactNode }) {
  const store = useMemo(() => new NotesStore(uid), [uid])
  const tasks = useMemo(() => new TasksStore(uid), [uid])
  const bookmarks = useMemo(() => new BookmarksStore(uid), [uid])
  const files = useMemo(() => new FilesStore(uid), [uid])
  // The vault needs the engine (to reach the cloud) and the engine needs the vault (to refresh it), so they are made together.
  const { engine, vault } = useMemo(() => {
    const holder: { vault: VaultStore | null } = { vault: null }
    const engine = new SyncEngine({
      uid,
      getDb: () => store.database,
      getToken: (force) => authService.getIdToken(force),
      onChanged: async () => {
        await store.refresh()
        await tasks.refresh()
        await bookmarks.refresh()
        await files.refresh()
        await holder.vault?.refresh()
      },
    })
    holder.vault = new VaultStore(uid, engine)
    return { engine, vault: holder.vault }
  }, [uid, store, tasks, bookmarks, files])
  useEffect(() => {
    store.onLocalWrite = () => engine.schedule()
    tasks.onLocalWrite = () => engine.schedule()
    bookmarks.onLocalWrite = () => engine.schedule()
    files.onLocalWrite = () => engine.schedule()
    files.download = (id) => engine.downloadFile(id)
    vault.onLocalWrite = () => engine.schedule()
    let cancelled = false
    void Promise.all([store.init(), tasks.init(), bookmarks.init(), files.init()]).then(() => {
      if (cancelled) return
      engine.start()
      void vault.init()
    })
    void requestPersistentStorage()
    return () => {
      cancelled = true
      store.onLocalWrite = null
      tasks.onLocalWrite = null
      bookmarks.onLocalWrite = null
      files.onLocalWrite = null
      files.download = null
      vault.onLocalWrite = null
      engine.stop()
      store.dispose()
      tasks.dispose()
      bookmarks.dispose()
      files.dispose()
      vault.dispose()
    }
  }, [store, tasks, bookmarks, files, engine, vault])
  return (
    <StoreContext.Provider value={store}>
      <TasksContext.Provider value={tasks}>
        <BookmarksContext.Provider value={bookmarks}>
          <FilesContext.Provider value={files}>
            <SyncContext.Provider value={engine}>
              <VaultContext.Provider value={vault}>{children}</VaultContext.Provider>
            </SyncContext.Provider>
          </FilesContext.Provider>
        </BookmarksContext.Provider>
      </TasksContext.Provider>
    </StoreContext.Provider>
  )
}

export function useNotesStore(): NotesStore {
  const store = useContext(StoreContext)
  if (!store) throw new Error('useNotesStore must be used inside NotesProvider')
  return store
}

export function useNotes(): NotesSnapshot & { store: NotesStore } {
  const store = useNotesStore()
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  return { ...snapshot, store }
}

export function useSync() {
  const engine = useContext(SyncContext)
  if (!engine) throw new Error('useSync must be used inside NotesProvider')
  const snapshot = useSyncExternalStore(engine.subscribe, engine.getSnapshot)
  return { ...snapshot, engine }
}

export function useTasksStore(): TasksStore {
  const store = useContext(TasksContext)
  if (!store) throw new Error('useTasksStore must be used inside NotesProvider')
  return store
}

export function useTasks(): TasksSnapshot & { store: TasksStore } {
  const store = useTasksStore()
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  return { ...snapshot, store }
}

export function useBookmarksStore(): BookmarksStore {
  const store = useContext(BookmarksContext)
  if (!store) throw new Error('useBookmarksStore must be used inside NotesProvider')
  return store
}

export function useBookmarks(): BookmarksSnapshot & { store: BookmarksStore } {
  const store = useBookmarksStore()
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  return { ...snapshot, store }
}

export function useFilesStore(): FilesStore {
  const store = useContext(FilesContext)
  if (!store) throw new Error('useFilesStore must be used inside NotesProvider')
  return store
}

export function useFiles(): FilesSnapshot & { store: FilesStore } {
  const store = useFilesStore()
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  return { ...snapshot, store }
}

export function useVaultStore(): VaultStore {
  const store = useContext(VaultContext)
  if (!store) throw new Error('useVaultStore must be used inside NotesProvider')
  return store
}

export function useVault(): VaultSnapshot & { store: VaultStore } {
  const store = useVaultStore()
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  return { ...snapshot, store }
}
