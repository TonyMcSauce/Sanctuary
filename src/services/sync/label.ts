import type { SyncSnapshot } from './engine'

export type Tone = 'neutral' | 'accent' | 'ok' | 'warn'

export function syncLabel(s: SyncSnapshot): { label: string; tone: Tone; detail: string } {
  const waiting = s.pending > 0 ? ` ${s.pending} ${s.pending === 1 ? 'change is' : 'changes are'} waiting to upload.` : ''
  switch (s.status) {
    case 'syncing':
      return { label: 'Syncing', tone: 'accent', detail: 'Your notes are syncing now.' }
    case 'offline':
      return { label: 'Offline', tone: 'warn', detail: `You are offline. Everything you write is saved on this device and will sync when you are back online.${waiting}` }
    case 'unavailable':
      return { label: 'Sync unavailable', tone: 'warn', detail: `Cloud sync is not reachable right now. Your notes are safe on this device.${waiting}` }
    case 'error':
      return { label: 'Sync paused', tone: 'warn', detail: `${s.message ?? 'Sync hit a problem.'}${waiting}` }
    default:
      return s.pending > 0
        ? { label: 'Waiting to sync', tone: 'neutral', detail: `${waiting.trim()} They will upload shortly.` }
        : s.lastSyncAt
          ? { label: 'Synced', tone: 'ok', detail: 'Everything is up to date across your devices.' }
          : { label: 'Ready', tone: 'neutral', detail: 'Sync will begin in a moment.' }
  }
}
