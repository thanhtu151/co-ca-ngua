import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { LegalMove, Room } from './game/engine'
import { BoardScene, PRESETS } from './board3d/scene'
import { webglAvailable } from './board3d/webgl'

export { webglAvailable }

interface Props {
  room: Room
  movable: LegalMove[]
  onPick?: (horse: number) => void
  onKick?: () => void
  shields?: boolean[]
  gifts?: boolean
  /** Ghế của người xem: chuồng của ghế này nằm gần góc dưới-trái (mặc định 0) */
  viewSeat?: number
}

const btnStyle: CSSProperties = {
  position: 'absolute',
  top: 10,
  right: 10,
  zIndex: 2,
  padding: '6px 12px',
  borderRadius: 999,
  border: '1px solid rgba(58,42,20,.25)',
  background: 'rgba(255,250,238,.88)',
  color: '#3a2a14',
  font: '700 13px/1.2 inherit',
  fontFamily: 'inherit',
  cursor: 'pointer',
  boxShadow: '0 2px 8px rgba(60,30,0,.18)',
  backdropFilter: 'blur(4px)',
}

export function Board3D({ room, movable, onPick, onKick, shields, gifts, viewSeat = 0 }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<BoardScene | null>(null)
  const [preset, setPreset] = useState(0)
  const [failed, setFailed] = useState(false)
  const big = !!room.settings.big
  const ok = webglAvailable() && !failed

  useEffect(() => {
    if (!ok || !wrapRef.current) return
    let s: BoardScene
    try {
      s = new BoardScene(wrapRef.current, big)
    } catch {
      setFailed(true)
      return
    }
    sceneRef.current = s
    return () => {
      sceneRef.current = null
      s.dispose()
    }
  }, [ok, big])

  useEffect(() => {
    const s = sceneRef.current
    if (!s) return
    s.setCallbacks({ onPick, onKick })
    s.update({ room, movable, shields, gifts, viewSeat })
  })

  if (!ok) return null

  const next = (preset + 1) % PRESETS.length
  return (
    <div ref={wrapRef} style={{ position: 'relative', width: '100%', height: '100%', userSelect: 'none' }}>
      <button
        type="button"
        style={btnStyle}
        title={`Chuyển sang: ${PRESETS[next].name}`}
        onClick={() => {
          setPreset(next)
          sceneRef.current?.setPreset(next)
        }}
      >
        Góc nhìn: {PRESETS[preset].name}
      </button>
    </div>
  )
}
