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
  { id: 'lamp', name: 'Lamp', light: '#8a5200', lightFg: '#ffffff', dark: '#f2b24d', darkFg: '#1b1304' },
  { id: 'harbour', name: 'Harbour', light: '#2f55b8', lightFg: '#ffffff', dark: '#8fb0ff', darkFg: '#0b1226' },
  { id: 'moss', name: 'Moss', light: '#2f6b4d', lightFg: '#ffffff', dark: '#7fd0a0', darkFg: '#08140e' },
  { id: 'rose', name: 'Rose', light: '#a63a5b', lightFg: '#ffffff', dark: '#f28faa', darkFg: '#1a0a10' },
  { id: 'tide', name: 'Tide', light: '#0f6670', lightFg: '#ffffff', dark: '#6fd0d8', darkFg: '#061416' },
  { id: 'graphite', name: 'Graphite', light: '#2b3140', lightFg: '#ffffff', dark: '#dde1ea', darkFg: '#0f121a' },
]

const MODE_KEY = 'sanctuary:theme'
const ACCENT_KEY = 'sanctuary:accent'
const THEME_COLOR = { light: '#e5eaf2', dark: '#080c16' } as const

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
    readStored(ACCENT_KEY, ACCENTS.map((a) => a.id), 'lamp'),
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
