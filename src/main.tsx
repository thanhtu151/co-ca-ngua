import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { gameByPath } from './hub/games'

// Mỗi game một đường dẫn riêng; '/' vẫn là cờ cá ngựa (giữ link cũ)
const GameApp = lazy(() => import('./hub/GameApp').then((m) => ({ default: m.GameApp })))
const info = gameByPath(location.pathname)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {info && info.kind !== 'cangua' ? (
      <Suspense fallback={<div className="loading">Đang tải…</div>}>
        <GameApp info={info as typeof info & { kind: Exclude<typeof info.kind, 'cangua'> }} />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
)
