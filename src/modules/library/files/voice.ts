/** Pure helpers for voice notes, kept apart from the recorder so they are easy to test. */

/** Best first. Chrome and Firefox record webm or ogg, Safari records mp4. All of them play back in the browsers we support. */
export const VOICE_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'] as const

/** The first type this browser can record, or '' to let the browser choose. */
export function pickVoiceType(canRecord: (type: string) => boolean): string {
  return VOICE_TYPES.find((t) => canRecord(t)) ?? ''
}

/** A modest bitrate: speech stays clear, and a recording of half an hour is still only a few megabytes. */
export const VOICE_BITS_PER_SECOND = 32_000

/** A recording stops by itself here, so a forgotten one cannot run on forever. */
export const MAX_VOICE_SECONDS = 30 * 60

/** "0:07", "12:30". */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function voiceExtension(type: string): string {
  const base = type.split(';')[0].trim().toLowerCase()
  if (base === 'audio/mp4' || base === 'audio/x-m4a') return 'm4a'
  if (base === 'audio/ogg') return 'ogg'
  return 'webm'
}

/** "Voice note 2026-12-11 14.32.webm". No colons, which some systems refuse in file names. */
export function voiceNoteName(at: Date, type: string): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `Voice note ${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())} ${p(at.getHours())}.${p(at.getMinutes())}.${voiceExtension(type)}`
}

/** The words for a microphone that could not be used, by the reason the browser gave. */
export function micProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Sanctuary does not have permission to use the microphone. You can allow it in your browser or phone settings, then try again.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone was found on this device.'
  if (name === 'NotReadableError' || name === 'AbortError') return 'The microphone is being used by another app. Close it and try again.'
  return 'The microphone could not be started. Please try again.'
}

export function canRecordVoice(): boolean {
  return typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
}
