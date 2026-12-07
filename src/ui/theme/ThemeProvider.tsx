import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

export type ThemeMode = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

export interface AccentOption {
  id: string
  name: string
  light: string
  lightFg: string
  dark: string
  darkFg: string
}

export const ACCENTS: AccentOption[] = [
  { id: 'dusk', name: 'Dusk', light: '#6b59e8', lightFg: '#ffffff', dark: '#9a8cff', darkFg: '#0b0c10' },
  { id: 'ember', name: 'Ember', light: '#c9561f', lightFg: '#ffffff', dark: '#ff9a62', darkFg: '#0b0c10' },
  { id: 'sage', name: 'Sage', light: '#2f7d5c', lightFg: '#ffffff', dark: '#6fcf9f', darkFg: '#0b0c10' },
  { id: 'rose', name: 'Rose', light: '#c23b65', lightFg: '#ffffff', dark: '#ff86a5', darkFg: '#0b0c10' },
  { id: 'ocean', name: 'Ocean', light: '#1f6fbd', lightFg: '#ffffff', dark: '#5cb0ff', darkFg: '#0b0c10' },
  { id: 'gold', name: 'Gold', light: '#946a10', lightFg: '#ffffff', dark: '#e8bb55', darkFg: '#0b0c10' },
]

const MODE_KEY = 'sanctuary:theme'
const ACCENT_KEY = 'sanctuary:accent'
const THEME_COLOR = { light: '#f5f3ef', dark: '#0b0c10' } as const

interface ThemeContextValue {
  mode: ThemeMode
  resolved: ResolvedTheme
  accentId: string
  setMode: (mode: ThemeMode) => void
  setAccent: (id: string) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

// Theme and accent are harmless display preferences, so plain localStorage is appropriate.
function readStored<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const value = localStorage.getItem(key)
    return allowed.includes(value as T) ? (value as T) : fallback
  } catch {
    return fallback
  }
}

function systemPrefersDark(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(() => readStored(MODE_KEY, ['system', 'light', 'dark'], 'system'))
  const [accentId, setAccentState] = useState<string>(() =>
    readStored(ACCENT_KEY, ACCENTS.map((a) => a.id), 'dusk'),
  )
  const [systemDark, setSystemDark] = useState(systemPrefersDark)

  useEffect(() => {
    const query = matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  const resolved: ResolvedTheme = mode === 'system' ? (systemDark ? 'dark' : 'light') : mode

  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = resolved
    const accent = ACCENTS.find((a) => a.id === accentId) ?? ACCENTS[0]!
    root.style.setProperty('--accent', resolved === 'dark' ? accent.dark : accent.light)
    root.style.setProperty('--accent-fg', resolved === 'dark' ? accent.darkFg : accent.lightFg)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[resolved])
  }, [resolved, accentId])

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next)
    try {
      localStorage.setItem(MODE_KEY, next)
    } catch {
      /* private browsing: the preference simply will not persist */
    }
  }, [])

  const setAccent = useCallback((id: string) => {
    setAccentState(id)
    try {
      localStorage.setItem(ACCENT_KEY, id)
    } catch {
      /* see above */
    }
  }, [])

  const value = useMemo(
    () => ({ mode, resolved, accentId, setMode, setAccent }),
    [mode, resolved, accentId, setMode, setAccent],
  )
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider')
  return ctx
}
