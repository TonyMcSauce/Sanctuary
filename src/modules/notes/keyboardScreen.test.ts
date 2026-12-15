import { describe, expect, it } from 'vitest'
import { screenBox } from './keyboardScreen'

describe('screenBox', () => {
  it('uses the whole window when there is no visual viewport', () => {
    expect(screenBox(null, 800)).toEqual({ top: 0, height: 800, keyboardOpen: false })
  })
  it('treats a small difference as browser chrome, not a keyboard', () => {
    expect(screenBox({ height: 760, offsetTop: 0 }, 800).keyboardOpen).toBe(false)
  })
  it('sees the keyboard when a large part of the screen is gone, and follows where the visible area starts', () => {
    expect(screenBox({ height: 480.4, offsetTop: 36.6 }, 844)).toEqual({ top: 37, height: 480, keyboardOpen: true })
  })
})
