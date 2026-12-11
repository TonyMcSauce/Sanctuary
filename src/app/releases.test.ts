import { describe, expect, it } from 'vitest'
import { compareVersions, releasesToShow, type Release } from './releases'

const R = (v: string, n = 2): Release => ({ v, items: Array.from({ length: n }, (_, i) => `${v} item ${i + 1}`) })
const list = [R('0.10.0'), R('0.9.0'), R('0.8.0'), R('0.7.0')]

describe('compareVersions', () => {
  it('compares numerically, not as text', () => {
    expect(compareVersions('0.10.0', '0.9.0')).toBe(1)
    expect(compareVersions('0.9.0', '0.10.0')).toBe(-1)
    expect(compareVersions('1.0', '1.0.0')).toBe(0)
    expect(compareVersions('nonsense', '1.0.0')).toBeNull()
  })
})

describe('releasesToShow', () => {
  it('shows nothing when the person already has this version', () => {
    expect(releasesToShow('0.10.0', '0.10.0', list)).toEqual([])
  })
  it('shows only the release after the one they last saw', () => {
    expect(releasesToShow('0.9.0', '0.10.0', list).map((r) => r.v)).toEqual(['0.10.0'])
  })
  it('stays short when someone is a long way behind', () => {
    const out = releasesToShow('0.1.0', '0.10.0', list)
    expect(out.map((r) => r.v)).toEqual(['0.10.0', '0.9.0'])
    expect(out.flatMap((r) => r.items)).toHaveLength(4)
  })
  it('shows just the latest release when the stored version is missing or unreadable', () => {
    expect(releasesToShow(null, '0.10.0', list).map((r) => r.v)).toEqual(['0.10.0'])
    expect(releasesToShow('banana', '0.10.0', list).map((r) => r.v)).toEqual(['0.10.0'])
  })
  it('shows just the latest release when the stored version is from the future', () => {
    expect(releasesToShow('9.9.9', '0.10.0', list).map((r) => r.v)).toEqual(['0.10.0'])
  })
  it('never shows releases newer than the running app', () => {
    expect(releasesToShow('0.7.0', '0.9.0', list).map((r) => r.v)).toEqual(['0.9.0', '0.8.0'])
  })
})
