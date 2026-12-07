import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { authService } from '@/services/auth'
import { requestPersistentStorage } from '@/services/local'
import { SyncEngine } from '@/services/sync/engine'
import { NotesStore, type NotesSnapshot } from './store'

const StoreContext = createContext<NotesStore | null>(null)
const SyncContext = createContext<SyncEngine | null>(null)

/** One store and one sync engine per signed in account. Mounted by the app shell, keyed by uid. */
export function NotesProvider({ uid, children }: { uid: string; children: ReactNode }) {
  const store = useMemo(() => new NotesStore(uid), [uid])
  const engine = useMemo(
    () => new SyncEngine({ uid, getDb: () => store.database, getToken: (force) => authService.getIdToken(force), onChanged: store.refresh }),
    [uid, store],
  )
  useEffect(() => {
    store.onLocalWrite = () => engine.schedule()
    let cancelled = false
    void store.init().then(() => {
      if (!cancelled) engine.start()
    })
    void requestPersistentStorage()
    return () => {
      cancelled = true
      store.onLocalWrite = null
      engine.stop()
      store.dispose()
    }
  }, [store, engine])
  return (
    <StoreContext.Provider value={store}>
      <SyncContext.Provider value={engine}>{children}</SyncContext.Provider>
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
