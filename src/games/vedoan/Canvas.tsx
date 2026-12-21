// Khung vẽ: canvas chính (nét đã đồng bộ) + canvas phủ (nét đang vẽ/chờ xác nhận).
// Toạ độ chuẩn hoá 0..1000; vẽ đường cong bậc hai qua trung điểm cho nét mượt.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPE } from 'react'
import { drawStroke } from './render'
import { CANVAS_UNITS, PAPER, dropClose, newGroupId, quantize, simplify, type Stroke, type Tool } from './strokes'

/** Gửi mảnh nét khi đã có ≥ FLUSH_POINTS điểm mới hoặc sau FLUSH_MS */
const FLUSH_POINTS = 60
const FLUSH_MS = 90

interface Cur {
  group: string
  k: number
  pts: number[]
  sent: number // chỉ số điểm đã gửi tới (mảnh sau bắt đầu từ đây)
  at: number
}

export interface CanvasProps {
  strokes: Stroke[]
  canDraw: boolean
  seat: number
  tool: Tool
  color: string
  size: number
  onStroke(s: Stroke): void
  /** tăng số này để xoá các nét chờ xác nhận (khi bấm Xoá hết) */
  resetPending: number
  locked?: boolean
}

export function DrawCanvas({ strokes, canDraw, seat, tool, color, size, onStroke, resetPending, locked }: CanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLCanvasElement>(null)
  const overRef = useRef<HTMLCanvasElement>(null)
  const cursorRef = useRef<HTMLDivElement>(null)
  const [px, setPx] = useState(0) // kích thước backing (px thật)
  const [css, setCss] = useState(0)
  const drawn = useRef<string[]>([])
  const drawnPx = useRef(0)
  const pending = useRef<Stroke[]>([])
  const cur = useRef<Cur | null>(null)

  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const measure = () => {
      const w = el.clientWidth
      const dpr = Math.min(3, window.devicePixelRatio || 1)
      setCss(w)
      setPx(Math.max(300, Math.min(2048, Math.round(w * dpr))))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const scale = px / CANVAS_UNITS

  const redrawOverlay = useCallback(() => {
    const c = overRef.current
    if (!c || !px) return
    const ctx = c.getContext('2d')!
    ctx.clearRect(0, 0, c.width, c.height)
    for (const s of pending.current) if (s.tool !== 'fill') drawStroke(ctx, s, scale)
    const cu = cur.current
    if (cu) drawStroke(ctx, { id: '', seat, color, size, tool: tool === 'fill' ? 'pen' : tool, pts: cu.pts }, scale)
  }, [px, scale, seat, color, size, tool])

  // Vẽ nét đã đồng bộ: chỉ vẽ thêm nếu danh sách mới nối tiếp danh sách cũ, ngược lại vẽ lại hết
  useEffect(() => {
    const c = mainRef.current
    if (!c || !px) return
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    const old = drawn.current
    let incremental = drawnPx.current === px && old.length <= strokes.length
    if (incremental) for (let i = 0; i < old.length; i++) if (old[i] !== strokes[i].id) { incremental = false; break }
    let from = old.length
    if (!incremental) {
      ctx.fillStyle = PAPER
      ctx.fillRect(0, 0, c.width, c.height)
      from = 0
    }
    for (let i = from; i < strokes.length; i++) drawStroke(ctx, strokes[i], scale)
    drawn.current = strokes.map((s) => s.id)
    drawnPx.current = px
    const have = new Set(drawn.current)
    pending.current = pending.current.filter((s) => !have.has(s.id))
    redrawOverlay()
  }, [strokes, px, scale, redrawOverlay])

  useEffect(() => {
    pending.current = []
    redrawOverlay()
  }, [resetPending, redrawOverlay])

  const toUnits = (e: { clientX: number; clientY: number }) => {
    const r = overRef.current!.getBoundingClientRect()
    return [quantize(((e.clientX - r.left) / r.width) * CANVAS_UNITS), quantize(((e.clientY - r.top) / r.height) * CANVAS_UNITS)]
  }

  const emit = (s: Stroke) => {
    pending.current.push(s)
    onStroke(s)
  }

  const flush = (final: boolean) => {
    const cu = cur.current
    if (!cu) return
    const n = cu.pts.length >> 1
    const fresh = n - 1 - cu.sent
    if (!final && fresh < 1) return
    let seg: number[]
    if (n === 1) {
      if (!final) return
      seg = cu.pts.slice(0, 2)
    } else {
      if (fresh < 1 && cu.k > 0) return
      seg = simplify(dropClose(cu.pts.slice(cu.sent * 2)), 0.6)
    }
    const t: Tool = tool === 'eraser' ? 'eraser' : 'pen'
    emit({ id: `${cu.group}.${cu.k++}`, seat, color, size, tool: t, pts: seg })
    cu.sent = n - 1
    cu.at = performance.now()
  }

  const moveCursor = (e: RPE<HTMLCanvasElement>) => {
    const el = cursorRef.current
    if (!el || e.pointerType === 'touch') return
    const r = e.currentTarget.getBoundingClientRect()
    el.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top}px)`
    el.style.opacity = '1'
  }

  const onDown = (e: RPE<HTMLCanvasElement>) => {
    if (!canDraw || locked) return
    if (e.button !== undefined && e.button > 0) return
    e.preventDefault()
    const [x, y] = toUnits(e)
    if (tool === 'fill') {
      onStroke({ id: `${newGroupId(seat)}.0`, seat, color, size, tool: 'fill', pts: [x, y] })
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    cur.current = { group: newGroupId(seat), k: 0, pts: [x, y], sent: 0, at: performance.now() }
    redrawOverlay()
  }
  const onMove = (e: RPE<HTMLCanvasElement>) => {
    moveCursor(e)
    const cu = cur.current
    if (!cu) return
    const evs = typeof e.nativeEvent.getCoalescedEvents === 'function' ? e.nativeEvent.getCoalescedEvents() : []
    const list = evs.length ? evs : [e.nativeEvent]
    for (const ev of list) {
      const [x, y] = toUnits(ev)
      const lx = cu.pts[cu.pts.length - 2]
      const ly = cu.pts[cu.pts.length - 1]
      if ((x - lx) ** 2 + (y - ly) ** 2 >= 1) cu.pts.push(x, y)
    }
    const n = cu.pts.length >> 1
    if (n - 1 - cu.sent >= FLUSH_POINTS || (performance.now() - cu.at > FLUSH_MS && n - 1 - cu.sent >= 2)) flush(false)
    redrawOverlay()
  }
  const onUp = () => {
    if (!cur.current) return
    flush(true)
    cur.current = null
    redrawOverlay()
  }
  const onLeave = () => {
    if (cursorRef.current) cursorRef.current.style.opacity = '0'
  }

  const cursorPx = Math.max(6, (size * css) / CANVAS_UNITS)
  const showCursor = canDraw && !locked && tool !== 'fill'

  return (
    <div ref={wrapRef} className={`vd-canvas ${canDraw && !locked ? `vd-can vd-tool-${tool}` : ''}`}>
      <canvas ref={mainRef} width={px || 1} height={px || 1} className="vd-layer" aria-label="Bảng vẽ" />
      <canvas
        ref={overRef}
        width={px || 1}
        height={px || 1}
        className="vd-layer vd-over"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={onLeave}
        onLostPointerCapture={onUp}
      />
      {showCursor && (
        <div ref={cursorRef} className="vd-cursor" aria-hidden
          style={{ width: cursorPx, height: cursorPx, margin: `${-cursorPx / 2}px 0 0 ${-cursorPx / 2}px`, borderColor: tool === 'eraser' ? '#8a7355' : color }} />
      )}
    </div>
  )
}
