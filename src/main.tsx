import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { forceAppUpdate } from '@/utils'

declare const __APP_VERSION__: string

async function recoverFromStaleBuild(targetVersion?: string): Promise<void> {
  const key = `app-reload-${targetVersion ?? 'preload'}`
  if (sessionStorage.getItem(key)) return
  sessionStorage.setItem(key, '1')
  await forceAppUpdate(targetVersion ?? __APP_VERSION__)
}

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault()
  void recoverFromStaleBuild()
})

async function ensureLatestBuild(): Promise<void> {
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!res.ok) return
    const data = (await res.json()) as { version?: string }
    if (!data.version || data.version === __APP_VERSION__) return
    await recoverFromStaleBuild(data.version)
  } catch {
    // Sin red: sigue el ciclo normal.
  }
}

if (import.meta.env.DEV && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then((regs) => {
    regs.forEach((r) => void r.unregister())
  })
} else if (import.meta.env.PROD) {
  if (new URLSearchParams(window.location.search).has('v')) {
    window.history.replaceState(null, '', window.location.pathname + window.location.hash)
  }
  void ensureLatestBuild()
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)