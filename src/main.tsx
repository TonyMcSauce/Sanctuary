import { MotionConfig } from 'framer-motion'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { registerSW } from 'virtual:pwa-register'
import { App } from '@/app/App'
import { AuthProvider } from '@/app/AuthProvider'
import { markUpdateWaiting } from '@/app/updateStore'
import { UpdateHost } from '@/app/UpdateHost'
import { ThemeProvider } from '@/ui'
import '@/styles/index.css'

// Keeps the app shell cached for offline use. This never touches user data.
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh: () => markUpdateWaiting(updateSW),
  // Look for a new version now and then, so a phone that stays open for days still hears about updates.
  onRegisteredSW: (_url, registration) => {
    if (registration) window.setInterval(() => void registration.update().catch(() => undefined), 60 * 60 * 1000)
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <AuthProvider>
            <App />
            <UpdateHost />
          </AuthProvider>
        </BrowserRouter>
      </MotionConfig>
    </ThemeProvider>
  </StrictMode>,
)
