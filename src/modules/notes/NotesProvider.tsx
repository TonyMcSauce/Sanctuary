import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { requestPersistentStorage } from '@/services/local'
import { NotesStore, type NotesSnapshot } from './store'

const StoreContext = createContext<NotesStore | null>(null)

/** One store per signed in account. Mounted by the app shell, keyed by uid. */
export function NotesProvider({ uid, children }: { uid: string; children: ReactNode }) {
  const store = useMemo(() => new NotesStore(uid), [uid])
  useEffect(() => {
    void store.init()
    void requestPersistentStorage()
    return () => store.dispose()
  }, [store])
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>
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
