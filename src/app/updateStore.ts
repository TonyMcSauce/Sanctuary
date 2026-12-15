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

/**
 * Switches to the waiting version and reloads. The reload does not depend on one library event, which can be missed
 * and leave the button spinning: it follows the worker taking over, and a short timer covers anything else.
 */
export async function applyUpdateNow() {
  let reloaded = false
  const reload = () => {
    if (reloaded) return
    reloaded = true
    window.location.reload()
  }
  try {
    const sw = navigator.serviceWorker
    if (!sw) return reload()
    sw.addEventListener('controllerchange', reload)
    let reg = await sw.getRegistration()
    if (reg && !reg.waiting) {
      await reg.update().catch(() => undefined)
      reg = (await sw.getRegistration()) ?? reg
    }
    if (reg?.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' })
    else void apply?.(false)
  } catch {
    /* the timer below still reloads */
  }
  window.setTimeout(reload, 2500)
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
