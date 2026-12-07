import { describe, expect, it } from 'vitest'
import { firstNameFor, greetingFor } from './greeting'

describe('greetingFor', () => {
  it('changes through the day', () => {
    expect(greetingFor(new Date(2026, 0, 1, 3))).toBe('Still up')
    expect(greetingFor(new Date(2026, 0, 1, 9))).toBe('Good morning')
    expect(greetingFor(new Date(2026, 0, 1, 14))).toBe('Good afternoon')
    expect(greetingFor(new Date(2026, 0, 1, 21))).toBe('Good evening')
  })
})

describe('firstNameFor', () => {
  it('prefers the display name', () => {
    expect(firstNameFor({ displayName: 'Ada Lovelace', email: 'x@y.com' })).toBe('Ada')
  })
  it('falls back to a tidy email prefix', () => {
    expect(firstNameFor({ displayName: null, email: 'grace.hopper@navy.mil' })).toBe('Grace')
  })
  it('returns empty when nothing is known', () => {
    expect(firstNameFor({ displayName: null, email: null })).toBe('')
  })
})
