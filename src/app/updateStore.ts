import { useSyncExternalStore } from 'react'

/** Whether a newer version has been downloaded and is waiting for the person to switch to it. */
let waiting = false
let apply: ((reload?: boolean) => Promise<void>) | null = null
const listeners = new Set<() => void>()

export function markUpdateWaiting(applyUpdate: (reload?: boolean) => Promise<void>) {
  waiting = true
  apply = applyUpdate
  listeners.forEach((l) => l())
}

export function dismissUpdate() {
  waiting = false
  listeners.forEach((l) => l())
}

export async function applyUpdateNow() {
  await apply?.(true)
}

export function useUpdateWaiting(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => waiting,
    () => false,
  )
}
