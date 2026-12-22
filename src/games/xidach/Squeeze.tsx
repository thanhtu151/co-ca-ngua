// Nặn bài: kéo mép lá bài úp, phần giấy gấp lại để lộ dần các nút bài
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { CardBack, CardFace } from './CardArt'
import { CH, CW } from './pips'
import { foldAt, foldFrom, nearestEdge, readPeel, type Edge, type Fold, type Pt } from './fold'

const poly = (p: Pt[]) => `polygon(${p.map(([x, y]) => `${x.toFixed(2)}% ${((y / CH) * 100).toFixed(2)}%`).join(', ')})`
/** Lộ chừng này thì buông tay là lật luôn */
const LET_GO = 0.55

function Paper({ fold, card, windy }: { fold: Fold | null; card: number | null; windy?: number }) {
  const m = fold?.matrix
  return (
    <div className={'xd-paper' + (windy ? ' xd-windy' : '')} key={windy || 0}>
      <div className="xd-side" style={fold ? { clipPath: fold.rest.length > 2 ? poly(fold.rest) : 'polygon(0 0)' } : undefined}>
        <CardBack />
      </div>
      {fold && m && (
        <div className="xd-lift">
          <div
            className="xd-side"
            style={{
              // ma trận tính trên khổ 100×140, phần dời chỗ quy về khổ thật của lá bài
              transform: `translate(${m[4]}%, ${(m[5] / CH) * 100}%) matrix(${m.slice(0, 4).map((v) => v.toFixed(5)).join(',')},0,0)`,
              clipPath: poly(fold.flap.map(([x, y]) => [CW - x, y])),
            } as CSSProperties}
          >
            {card === null ? <CardBack blank /> : <CardFace card={card} bare />}
            <span className="xd-curl" />
          </div>
        </div>
      )}
    </div>
  )
}

export function Squeeze({ card, windy, onPeel, onOpen }: {
  card: number | null
  windy: number
  onPeel(open: number, edge: Edge): void
  onOpen(): void
}) {
  const box = useRef<HTMLDivElement>(null)
  const grab = useRef<{ from: Pt; edge: Edge; at: Pt } | null>(null)
  const [fold, setFold] = useState<Fold | null>(null)
  const [edge, setEdge] = useState<Edge>(2)
  const keys = useRef(0)
  const back = useRef(0)
  const done = useRef(false)
  const tell = useRef({ onPeel, onOpen })
  useEffect(() => {
    tell.current = { onPeel, onOpen }
  })
  useEffect(() => () => cancelAnimationFrame(back.current), [])

  const put = (f: Fold | null, e: Edge) => {
    setFold(f)
    setEdge(e)
    tell.current.onPeel(f?.open ?? 0, e)
  }
  const finish = () => {
    if (done.current || card === null) return
    done.current = true
    tell.current.onPeel(0, edge)
    tell.current.onOpen()
  }
  const at = (e: PointerEvent): Pt => {
    const r = box.current!.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * CW, ((e.clientY - r.top) / r.height) * CH]
  }
  const down = (e: PointerEvent) => {
    if (card === null || e.button > 0) return
    cancelAnimationFrame(back.current)
    const p = at(e)
    grab.current = { ...nearestEdge(p), at: p }
    box.current!.setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent) => {
    const g = grab.current
    if (!g) return
    const p = at(e)
    // kéo ra phía ngoài lá bài thì không gấp được
    let dx = p[0] - g.at[0]
    let dy = p[1] - g.at[1]
    if (g.edge === 0) dx = Math.max(0, dx)
    if (g.edge === 1) dx = Math.min(0, dx)
    if (g.edge === 2) dy = Math.min(0, dy)
    if (g.edge === 3) dy = Math.max(0, dy)
    // nghiêng vừa phải, không xé lá bài
    if (g.edge < 2) dy = Math.max(-Math.abs(dx) * 0.6, Math.min(Math.abs(dx) * 0.6, dy))
    else dx = Math.max(-Math.abs(dy) * 0.6, Math.min(Math.abs(dy) * 0.6, dx))
    put(foldAt(g.from, [g.from[0] + dx * 1.25, g.from[1] + dy * 1.25]), g.edge)
  }
  const up = () => {
    if (!grab.current) return
    const e = grab.current.edge
    grab.current = null
    const from = fold?.open ?? 0
    if (from >= LET_GO) return finish()
    // buông tay sớm: lá bài úp lại
    const t0 = performance.now()
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 220)
      if (k >= 1) return put(null, e)
      setFold(foldFrom(e, from * (1 - k) ** 2))
      back.current = requestAnimationFrame(step)
    }
    back.current = requestAnimationFrame(step)
  }
  const key = (e: KeyboardEvent) => {
    if (card === null) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      return finish()
    }
    const go: Record<string, Edge> = { ArrowUp: 2, ArrowRight: 0, ArrowLeft: 1, ArrowDown: 3 }
    if (!(e.key in go)) return
    e.preventDefault()
    const ed = go[e.key]
    keys.current = ed === edge && fold ? keys.current + 0.03 : 0.05
    if (keys.current >= LET_GO) return finish()
    put(foldFrom(ed, keys.current), ed)
  }
  const hint = fold && card !== null ? readPeel(fold, edge, card) : ''
  return (
    <div className="xd-squeeze">
      <div ref={box} className={'xd-big' + (card === null ? ' xd-wait' : '') + (fold ? ' xd-held' : '')} tabIndex={0} role="button"
        aria-label="Lá bài úp. Kéo mép để nặn, phím mũi tên để hé dần, Enter để lật"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}>
        <Paper fold={fold} card={card} windy={windy} />
        {!fold && card !== null && <span className="xd-finger" aria-hidden>👆</span>}
      </div>
      <p className={'xd-read' + (hint ? ' on' : '')} aria-live="polite">{hint || (fold ? 'Từ từ thôi…' : ' ')}</p>
    </div>
  )
}

/** Xem người khác nặn: thấy lá bài hé tới đâu, không thấy mặt bài */
export function PeelView({ open, edge, windy }: { open: number; edge: Edge; windy: number }) {
  const [v, setV] = useState(0)
  const goal = useRef(open)
  useEffect(() => {
    goal.current = open
  }, [open])
  useEffect(() => {
    let id = 0
    let cur = 0
    const step = () => {
      id = requestAnimationFrame(step)
      const d = goal.current - cur
      if (Math.abs(d) < 0.002) return
      cur += d * 0.12
      setV(cur)
    }
    step()
    return () => cancelAnimationFrame(id)
  }, [])
  return (
    <div className="xd-big xd-view">
      <Paper fold={v > 0.01 ? foldFrom(edge, Math.min(0.9, v)) : null} card={null} windy={windy} />
    </div>
  )
}
