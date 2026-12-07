import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { authService, type SanctuaryUser } from '@/services/auth'

type Status = 'loading' | 'signedIn' | 'signedOut'

interface AuthContextValue {
  status: Status
  user: SanctuaryUser | null
  /** Replace the cached user, for example after reloading the account. */
  setUser: (user: SanctuaryUser | null) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ status: Status; user: SanctuaryUser | null }>({ status: 'loading', user: null })

  useEffect(
    () =>
      authService.onAuthStateChanged((user) => {
        setState({ status: user ? 'signedIn' : 'signedOut', user })
      }),
    [],
  )

  const value = useMemo<AuthContextValue>(
    () => ({
      ...state,
      setUser: (user) => setState({ status: user ? 'signedIn' : 'signedOut', user }),
    }),
    [state],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}

/** For screens that only render when signed in. */
export function useUser(): SanctuaryUser {
  const { user } = useAuth()
  if (!user) throw new Error('useUser used without a signed in user')
  return user
}
