import { describe, expect, it } from 'vitest'
import { formatDuration, micProblem, pickVoiceType, voiceExtension, voiceNoteName } from './voice'

describe('voice helpers', () => {
  it('picks the first supported type, or lets the browser choose', () => {
    expect(pickVoiceType(() => true)).toBe('audio/webm;codecs=opus')
    expect(pickVoiceType((t) => t === 'audio/mp4')).toBe('audio/mp4')
    expect(pickVoiceType(() => false)).toBe('')
  })
  it('formats time as m:ss', () => {
    expect(formatDuration(0)).toBe('0:00')
    expect(formatDuration(7.9)).toBe('0:07')
    expect(formatDuration(750)).toBe('12:30')
    expect(formatDuration(-3)).toBe('0:00')
  })
  it('names the file after the moment, with the right ending', () => {
    expect(voiceNoteName(new Date(2026, 11, 5, 9, 4), 'audio/webm;codecs=opus')).toBe('Voice note 2026-12-05 09.04.webm')
    expect(voiceExtension('audio/mp4')).toBe('m4a')
    expect(voiceExtension('audio/ogg;codecs=opus')).toBe('ogg')
    expect(voiceExtension('')).toBe('webm')
  })
  it('explains a blocked microphone kindly', () => {
    expect(micProblem(new DOMException('x', 'NotAllowedError'))).toMatch(/permission/)
    expect(micProblem(new DOMException('x', 'NotFoundError'))).toMatch(/No microphone/)
    expect(micProblem(new Error('?'))).toMatch(/could not be started/)
  })
})
