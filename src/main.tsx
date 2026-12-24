import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { routeFor } from './hub/games'
import { initMusic } from './music'
import { HubHome } from './hub/HubHome'

// Mỗi game một đường dẫn riêng. '/' là cờ cá ngựa trên tên miền cũ, là sảnh trên tên miền sảnh.
const GameApp = lazy(() => import('./hub/GameApp').then((m) => ({ default: m.GameApp })))
const AdminPage = lazy(() => import('./admin/AdminPage').then((m) => ({ default: m.AdminPage })))
const BanhMi = lazy(() => import('./games/banhmi/BanhMi').then((m) => ({ default: m.BanhMi })))
initMusic()
const route = routeFor(location.pathname, location.search)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {route.page === 'hub' ? (
      <HubHome />
    ) : route.page === 'admin' ? (
      <Suspense fallback={<div className="loading">Đang tải…</div>}>
        <AdminPage />
      </Suspense>
    ) : route.page === 'solo' ? (
      <Suspense fallback={<div className="loading">Đang tải…</div>}>
        <BanhMi />
      </Suspense>
    ) : route.info.kind !== 'cangua' ? (
      <Suspense fallback={<div className="loading">Đang tải…</div>}>
        <GameApp info={route.info as typeof route.info & { kind: Exclude<typeof route.info.kind, 'cangua'> }} />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
)
