import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Sheet, SheetActions, cn } from '@/ui'
import { MicIcon, StopIcon } from '@/ui/icons'
import { formatSize } from './model'
import { canRecordVoice, formatDuration, MAX_VOICE_SECONDS, micProblem, pickVoiceType, VOICE_BITS_PER_SECOND, voiceNoteName } from './voice'

type Phase = 'idle' | 'asking' | 'recording' | 'review'

/**
 * Records a voice note and hands it back as a File, so it is saved, queued and synced like any other file.
 * Nothing is kept until the person taps Save. The microphone is released the moment recording stops.
 */
export function VoiceRecorder({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (file: File) => Promise<void> | void }) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [take, setTake] = useState<{ blob: Blob; url: string; type: string; at: Date } | null>(null)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [saving, setSaving] = useState(false)
  const recorder = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const chunks = useRef<Blob[]>([])
  const timer = useRef<number | null>(null)
  const started = useRef(0)
  const cancelled = useRef(false)
  const meter = useRef<HTMLDivElement>(null)
  const audio = useRef<{ ctx: AudioContext; raf: number } | null>(null)
  const [heard, setHeard] = useState(false)
  const [quiet, setQuiet] = useState(false)

  const release = useCallback(() => {
    if (audio.current) {
      cancelAnimationFrame(audio.current.raf)
      void audio.current.ctx.close().catch(() => undefined)
      audio.current = null
    }
    if (timer.current) window.clearInterval(timer.current)
    timer.current = null
    stream.current?.getTracks().forEach((t) => t.stop())
    stream.current = null
  }, [])

  const forget = useCallback(() => setTake(null), [])

  // Leaving the page or closing the sheet never leaves the microphone on.
  useEffect(
    () => () => {
      cancelled.current = true
      if (recorder.current?.state === 'recording') recorder.current.stop()
      release()
    },
    [release],
  )
  useEffect(() => {
    if (!take) return
    const url = take.url
    return () => URL.revokeObjectURL(url)
  }, [take])

  /** Draws what the microphone is hearing, so a person can see at once that it works. */
  const listen = (media: MediaStream) => {
    const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Context) return
    try {
      const ctx = new Context()
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 512
      ctx.createMediaStreamSource(media).connect(analyser)
      const data = new Uint8Array(analyser.fftSize)
      const state = { ctx, raf: 0 }
      let loud = false
      const tick = () => {
        analyser.getByteTimeDomainData(data)
        let sum = 0
        for (const v of data) sum += ((v - 128) / 128) ** 2
        const level = Math.min(1, Math.sqrt(sum / data.length) * 4)
        if (meter.current) meter.current.style.transform = `scaleX(${Math.max(0.03, level)})`
        if (!loud && level > 0.06) {
          loud = true
          setHeard(true)
        }
        state.raf = requestAnimationFrame(tick)
      }
      audio.current = state
      tick()
    } catch {
      // The meter is a nicety. Recording works without it.
    }
  }

  const start = async () => {
    setError(null)
    setHeard(false)
    setQuiet(false)
    forget()
    setConfirmDiscard(false)
    setPhase('asking')
    cancelled.current = false
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      stream.current = media
      listen(media)
      const type = pickVoiceType((t) => MediaRecorder.isTypeSupported(t))
      const rec = new MediaRecorder(media, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: VOICE_BITS_PER_SECOND })
      chunks.current = []
      rec.ondataavailable = (e) => e.data.size > 0 && chunks.current.push(e.data)
      rec.onerror = () => {
        release()
        setError('The recording was interrupted. Please try again.')
        setPhase('idle')
      }
      rec.onstop = () => {
        release()
        if (cancelled.current) return
        const finalType = rec.mimeType || type || 'audio/webm'
        const blob = new Blob(chunks.current, { type: finalType })
        if (blob.size === 0) {
          setError('Nothing was recorded. Please try again.')
          setPhase('idle')
          return
        }
        setTake({ blob, url: URL.createObjectURL(blob), type: finalType, at: new Date() })
        setPhase('review')
      }
      recorder.current = rec
      rec.start(1000)
      started.current = Date.now()
      setSeconds(0)
      setPhase('recording')
      timer.current = window.setInterval(() => {
        const s = Math.floor((Date.now() - started.current) / 1000)
        setSeconds(s)
        if (s >= 3) setQuiet(true)
        if (s >= MAX_VOICE_SECONDS && rec.state === 'recording') rec.stop()
      }, 250)
    } catch (e) {
      release()
      setError(micProblem(e))
      setPhase('idle')
    }
  }

  const stop = () => {
    if (recorder.current?.state === 'recording') recorder.current.stop()
  }

  const save = async () => {
    if (!take || saving) return
    setSaving(true)
    try {
      await onSave(new File([take.blob], voiceNoteName(take.at, take.type), { type: take.type }))
      forget()
      setPhase('idle')
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const discard = () => {
    forget()
    setConfirmDiscard(false)
    setPhase('idle')
    onClose()
  }

  // Closing mid-recording stops it and keeps what was said. Closing a finished take asks first, so a slip never loses it.
  const requestClose = () => {
    if (phase === 'recording') return stop()
    if (phase === 'review') return setConfirmDiscard(true)
    onClose()
  }

  return (
    <Sheet open={open} onClose={requestClose} title="Voice note">
      <div className="flex flex-col gap-4">
        {!canRecordVoice() ? (
          <p role="alert" className="text-[0.9rem] text-ink-2">This browser cannot record audio. You can still add a recording as a file from your Library.</p>
        ) : (
          <>
            {(phase === 'idle' || phase === 'asking') && (
              <>
                <p className="text-[0.9rem] text-ink-2">Say what is on your mind. It is saved on this device first, then uploaded to your account.</p>
                <div>
                  <Button icon={<MicIcon size={18} />} loading={phase === 'asking'} onClick={() => void start()}>
                    {error ? 'Try again' : 'Start recording'}
                  </Button>
                </div>
              </>
            )}
            {phase === 'recording' && (
              <div className="flex flex-col items-center gap-3 py-2">
                <p className="flex items-center gap-2 text-[0.88rem] text-ink-2">
                  <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-danger" />
                  Recording
                </p>
                <p className="text-4xl font-semibold tabular-nums" aria-label={`${formatDuration(seconds)} recorded`}>{formatDuration(seconds)}</p>
                <div className="w-full max-w-xs" aria-hidden>
                  <div className="h-2 overflow-hidden rounded-full bg-[var(--line)]">
                    <div ref={meter} className="h-full origin-left rounded-full bg-accent transition-transform duration-75" style={{ transform: 'scaleX(0.03)' }} />
                  </div>
                </div>
                <p className={cn('text-[0.84rem]', heard ? 'text-ink-2' : quiet ? 'text-warn' : 'text-ink-3')} role="status" aria-live="polite">
                  {heard ? 'Your microphone is working. It can hear you.' : quiet ? 'Nothing heard yet. Check that your microphone is not muted, then speak.' : 'Listening…'}
                </p>
                <Button icon={<StopIcon size={18} />} onClick={stop}>
                  Stop
                </Button>
              </div>
            )}
            {phase === 'review' && take && (
              <>
                <p className="text-[0.9rem] text-ink-2">
                  {formatDuration(seconds)} recorded, {formatSize(take.blob.size)}. Press play to hear it back, then save it.
                </p>
                <audio controls src={take.url} className="w-full" />
                {confirmDiscard && (
                  <p role="alert" className="glass rounded-2xl p-3 text-[0.88rem] text-ink-2">
                    Discard this recording? It has not been saved yet.
                    <span className="mt-2 flex gap-2">
                      <Button size="sm" variant="glass" onClick={() => setConfirmDiscard(false)}>Keep it</Button>
                      <Button size="sm" variant="ghost" onClick={discard}>Discard</Button>
                    </span>
                  </p>
                )}
              </>
            )}
          </>
        )}
        {error && <p role="alert" className="text-[0.88rem] text-danger">{error}</p>}
        {phase === 'review' && (
          <SheetActions className="justify-between">
            <Button variant="ghost" onClick={() => void start()}>Record again</Button>
            <Button loading={saving} onClick={() => void save()}>Save voice note</Button>
          </SheetActions>
        )}
      </div>
    </Sheet>
  )
}
