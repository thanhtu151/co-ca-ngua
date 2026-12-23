// Khung bàn cờ: chọn vẽ 3D hay phẳng, gắn máy quay và các nút phóng to thu nhỏ
import { useCallback, useEffect, useRef, useState } from 'react'
import { webglAvailable } from '../../board3d/webgl'
import { getItem, setItem } from '../../storage'
import { BoardMap } from './BoardMap'
import { BoardCam, MAX_ZOOM, type CamMode } from './camera'
import { useFx, type MapProps } from './motion'
import type { Board3D } from './scene3d'

const VIEW_KEY = 'tp_view'
/** Máy quá yếu thì tự về bàn phẳng, nhớ tới khi tải lại trang */
let tired = false
function start3d() {
  if (!webglAvailable()) return false
  const saved = getItem(VIEW_KEY)
  if (saved) return saved === '3d'
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }
  return !tired && (n.deviceMemory ?? 8) > 2 && !n.connection?.saveData
}

/** whole: đang phải chọn ô hoặc xem kết quả, nên cho thấy cả bàn thay vì bám theo quân */
export function BoardView({ whole, ...p }: MapProps & { whole: boolean }) {
  const [is3d, setIs3d] = useState(start3d)
  const [ready, setReady] = useState(false)
  const [cam] = useState(() => new BoardCam())
  const [mode, setMode] = useState<CamMode>('full')
  const [wish, setWish] = useState<'full' | 'follow'>(p.narrow ? 'follow' : 'full')
  const frame = useRef<HTMLDivElement>(null)

  useEffect(() => {
    cam.onMode = setMode
    return frame.current ? cam.attach(frame.current) : undefined
  }, [cam])
  useEffect(() => {
    if (cam.mode !== 'free') cam.set(whole ? 'full' : wish)
  }, [cam, whole, wish])

  const back = useCallback((slow: boolean) => {
    // người chơi đã tự chọn 3D thì máy chậm vẫn giữ, chỉ về phẳng khi 3D hỏng hẳn
    if (slow && getItem(VIEW_KEY) === '3d') return
    tired = true
    setIs3d(false)
    setReady(false)
  }, [])
  const look = (to: 'full' | 'follow') => {
    setWish(to)
    cam.set(to)
  }
  const swap = () => {
    setItem(VIEW_KEY, is3d ? '2d' : '3d')
    setIs3d(!is3d)
    setReady(false)
  }
  return (
    <>
      <div ref={frame} className="tp-view" data-cam={mode} data-dim={is3d && ready ? '3d' : '2d'}>
        {(!is3d || !ready) && <BoardMap {...p} cam={cam} />}
        {is3d && <Scene {...p} cam={cam} ready={ready} onReady={setReady} onBack={back} />}
      </div>
      <div className="tp-cam" role="group" aria-label="Góc nhìn">
        <button onClick={() => cam.zoom(1 / 1.45)} disabled={mode === 'full'} aria-label="Thu nhỏ bàn cờ">
          −
        </button>
        <button onClick={() => cam.k < MAX_ZOOM && cam.zoom(1.45)} aria-label="Phóng to bàn cờ">
          +
        </button>
        <button className="tp-zoom" onClick={() => look(mode === 'full' ? 'follow' : 'full')}>
          {mode === 'full' ? 'Bám theo quân' : 'Cả bàn'}
        </button>
        {webglAvailable() && (
          <button className="tp-dim" onClick={swap} aria-label={is3d ? 'Đổi sang bàn phẳng' : 'Đổi sang bàn 3D'}>
            {is3d ? '2D' : '3D'}
          </button>
        )}
      </div>
    </>
  )
}

function Scene({ cam, ready, onReady, onBack, ...p }: MapProps & { cam: BoardCam; ready: boolean; onReady: (on: boolean) => void; onBack: (slow: boolean) => void }) {
  const host = useRef<HTMLDivElement>(null)
  const scene = useRef<Board3D | null>(null)
  const last = useRef(p)
  useFx(p.s, p.mv, p.getNow, (list) => scene.current?.play(list), (m) => scene.current?.feel(m))
  useEffect(() => {
    last.current = p
    scene.current?.update(p)
  })
  useEffect(() => {
    let gone = false
    import('./scene3d')
      .then((m) => {
        if (gone || !host.current) return
        const phone = window.matchMedia('(pointer: coarse)').matches
        scene.current = new m.Board3D(host.current, cam, last.current, { phone, onSlow: () => onBack(true), onLost: () => onBack(false) })
        onReady(true)
      })
      .catch(() => !gone && onBack(false))
    return () => {
      gone = true
      scene.current?.dispose()
      scene.current = null
    }
  }, [cam, onReady, onBack])
  return <div ref={host} className={'tp-gl' + (ready ? '' : ' wait')} role="img" aria-label="Bàn cờ Tỉ Phú 3D" />
}
