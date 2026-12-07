import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { LogoMark } from '@/ui'
import { useAuth } from './AuthProvider'

export function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center">
      <div className="breathe">
        <LogoMark size={64} />
      </div>
    </div>
  )
}

/** Everything inside requires a signed in account. */
export function RequireAuth() {
  const { status } = useAuth()
  const location = useLocation()
  if (status === 'loading') return <Splash />
  if (status === 'signedOut') return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return <Outlet />
}

/** Login, sign up and reset are only for signed out visitors. */
export function PublicOnly() {
  const { status } = useAuth()
  if (status === 'loading') return <Splash />
  if (status === 'signedIn') return <Navigate to="/" replace />
  return <Outlet />
}
