// Bàn cờ SVG: lưới, sông, quân, nước đi gợi ý, kéo thả
import { memo, useMemo, useRef, useState, type PointerEvent } from 'react'
import { GLYPHS } from './glyphs'
import { Piece, type Look } from './Piece'
import { START, checkers, colOf, kingAt, legalMoves, parseBoard, pseudo, rowOf, sideOf, type Board, type Move, type Side } from './rules'

const U = 60
const M = 44
const W = U * 8 + M * 2, HH = U * 9 + M * 2

interface Unit { id: number; p: number; at: number; dead: boolean }

/** Theo dấu từng quân qua các nước đi, để quân trượt trên bàn thay vì nhảy */
export function unitsOf(moves: Move[]): Unit[] {
  const b = parseBoard(START)
  const units: Unit[] = []
  const on: (Unit | undefined)[] = []
  b.forEach((p, i) => {
    if (!p) return
    const u = { id: i, p, at: i, dead: false }
    units.push(u)
    on[i] = u
  })
  for (const m of moves) {
    const u = on[m.from]
    if (!u) continue
    const v = on[m.to]
    if (v) v.dead = true
    u.at = m.to
    on[m.to] = u
    on[m.from] = undefined
  }
  return units
}

const LINES = (() => {
  let d = ''
  for (let r = 0; r < 10; r++) d += `M0 ${r * U}H${8 * U}`
  for (let c = 0; c < 9; c++) d += c === 0 || c === 8 ? `M${c * U} 0V${9 * U}` : `M${c * U} 0V${4 * U}M${c * U} ${5 * U}V${9 * U}`
  for (const r of [0, 7]) d += `M${3 * U} ${r * U}l${2 * U} ${2 * U}M${5 * U} ${r * U}l${-2 * U} ${2 * U}`
  return d
})()
/** Dấu góc ở chỗ đặt pháo và tốt */
const MARKS = (() => {
  let d = ''
  const pts = [[2, 1], [2, 7], [7, 1], [7, 7], ...[3, 6].flatMap((r) => [0, 2, 4, 6, 8].map((c) => [r, c]))]
  for (const [r, c] of pts)
    for (const sx of [-1, 1]) {
      if ((c === 0 && sx < 0) || (c === 8 && sx > 0)) continue
      for (const sy of [-1, 1]) d += `M${c * U + sx * 5} ${r * U + sy * 14}v${-sy * 9}h${sx * 9}`
    }
  return d
})()

export interface FieldProps {
  board: Board
  moves: Move[]
  /** phe ngồi phía dưới */
  view: Side
  /** phe được cầm quân lúc này, -1 là chỉ xem */
  hand: Side | -1
  look: Look
  fallen: Side | -1
  /** đang đoán nước cho người khác, không phải đi thật */
  guess: boolean
  arrows: { move: Move; text: string; mine: boolean }[]
  onMove(m: Move): void
  onHint(text: string): void
}

export const Field = memo(function Field({ board, moves, view, hand, look, fallen, guess, arrows, onMove, onHint }: FieldProps) {
  const svg = useRef<SVGSVGElement>(null)
  const [picked, setPicked] = useState<{ at: number; ply: number } | null>(null)
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null)
  const press = useRef<{ x: number; y: number; fresh: boolean; id: number } | null>(null)

  const units = useMemo(() => unitsOf(moves), [moves])
  const legal = useMemo(() => (hand < 0 ? [] : legalMoves(board, hand as Side)), [board, hand])
  const sel = picked && picked.ply === moves.length && hand >= 0 && board[picked.at] ? picked.at : -1
  const targets = sel < 0 ? [] : legal.filter((m) => m.from === sel).map((m) => m.to)
  const last = moves[moves.length - 1]
  const cur = (moves.length % 2) as Side
  const threats = useMemo(() => checkers(board, cur), [board, cur])
  const king = kingAt(board, cur)

  const spot = (i: number) => {
    const j = view ? 89 - i : i
    return { x: colOf(j) * U, y: rowOf(j) * U }
  }
  const pointer = (e: PointerEvent) => {
    const m = svg.current?.getScreenCTM()
    if (!m) return { x: 0, y: 0 }
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    return { x: q.x, y: q.y }
  }
  const cellAt = (q: { x: number; y: number }) => {
    const c = Math.round(q.x / U), r = Math.round(q.y / U)
    if (c < 0 || c > 8 || r < 0 || r > 9) return -1
    const j = r * 9 + c
    return view ? 89 - j : j
  }
  const mine = (i: number) => hand >= 0 && i >= 0 && board[i] !== 0 && sideOf(board[i]) === hand
  const pick = (at: number) => setPicked(at < 0 ? null : { at, ply: moves.length })

  const tryMove = (from: number, to: number) => {
    if (legal.some((m) => m.from === from && m.to === to)) {
      pick(-1)
      onMove({ from, to })
      return
    }
    if (guess) return onHint('Nước này không đi được.')
    const buf: number[] = []
    const n = pseudo(board, hand as Side, false, buf)
    if (buf.slice(0, n).includes(from * 90 + to)) onHint(threats.length ? 'Tướng đang bị chiếu, phải cứu tướng trước.' : 'Đi vậy thì tướng của bạn bị ăn.')
    else onHint('Quân này không đi tới đó được.')
  }

  const down = (e: PointerEvent<SVGSVGElement>) => {
    if (hand < 0 || (e.pointerType === 'mouse' && e.button !== 0)) return
    const q = pointer(e)
    const i = cellAt(q)
    if (mine(i)) {
      press.current = { ...q, fresh: i !== sel, id: e.pointerId }
      e.currentTarget.setPointerCapture(e.pointerId)
      pick(i)
      if (!legal.some((m) => m.from === i)) onHint(guess ? 'Quân này chưa có nước đi.' : threats.length ? 'Quân này không cứu được tướng.' : 'Quân này chưa có nước đi.')
    } else if (sel >= 0) {
      if (i < 0) pick(-1)
      else tryMove(sel, i)
    }
  }
  const move = (e: PointerEvent) => {
    const p = press.current
    if (!p || p.id !== e.pointerId || sel < 0) return
    const q = pointer(e)
    if (drag || Math.hypot(q.x - p.x, q.y - p.y) > 12) setDrag(q)
  }
  const up = (e: PointerEvent) => {
    const p = press.current
    if (!p || p.id !== e.pointerId) return
    press.current = null
    if (drag) {
      setDrag(null)
      const i = cellAt(pointer(e))
      if (i >= 0 && i !== sel && sel >= 0) tryMove(sel, i)
    } else if (!p.fresh) pick(-1)
  }
  const cancel = () => {
    press.current = null
    setDrag(null)
  }

  const hover = drag ? cellAt(drag) : -1
  // quân đang cầm nằm trên cùng
  const shown = drag ? [...units.filter((u) => u.dead || u.at !== sel), ...units.filter((u) => !u.dead && u.at === sel)] : units
  const nums = Array.from({ length: 9 }, (_, c) => c)
  return (
    <svg
      ref={svg}
      className={'ct-svg' + (hand >= 0 ? ' ct-live' : '') + (guess ? ' ct-guess' : '')}
      viewBox={`${-M} ${-M} ${W} ${HH}`}
      role="img"
      aria-label="Bàn cờ tướng"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={cancel}
    >
      <defs>
        <linearGradient id="ct-wood" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f3d39a" /><stop offset=".5" stopColor="#e8bd78" /><stop offset="1" stopColor="#dba75d" />
        </linearGradient>
        <linearGradient id="ct-frame" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a8642f" /><stop offset="1" stopColor="#7d4319" />
        </linearGradient>
        <radialGradient id="ct-face" cx=".38" cy=".3" r=".85">
          <stop offset="0" stopColor="#fffaeb" /><stop offset=".6" stopColor="#fbe6bd" /><stop offset="1" stopColor="#e9c388" />
        </radialGradient>
        <linearGradient id="ct-water" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#8fc7cf" stopOpacity=".55" /><stop offset=".5" stopColor="#b9dfe0" stopOpacity=".5" /><stop offset="1" stopColor="#8fc7cf" stopOpacity=".55" />
        </linearGradient>
      </defs>
      <rect x={-M + 2} y={-M + 2} width={W - 4} height={HH - 4} rx="22" fill="url(#ct-frame)" stroke="#3a2412" strokeWidth="4" />
      <rect x={-M + 13} y={-M + 13} width={W - 26} height={HH - 26} rx="13" fill="url(#ct-wood)" stroke="#5f3413" strokeWidth="2" />
      <g className="ct-grain">
        {[-18, 62, 131, 205, 330, 402, 471, 548].map((y, i) => <path key={y} d={`M${-M + 16} ${y}q130 ${i % 2 ? 12 : -10} 262 0t262 ${i % 2 ? -6 : 7}`} />)}
      </g>
      <rect x="0" y={4 * U} width={8 * U} height={U} fill="url(#ct-water)" />
      <g className="ct-waves">
        <path d={`M8 ${4 * U + 12}q15 -8 30 0t30 0t30 0t30 0M${8 * U - 128} ${5 * U - 11}q15 -8 30 0t30 0t30 0t30 0M190 ${4 * U + 31}q12.5 -7 25 0t25 0t25 0t25 0`} />
      </g>
      <g className="ct-river" transform={`translate(0 ${4.5 * U})`}>
        <path d={GLYPHS['楚']} transform="translate(100 0) scale(.3)" /><path d={GLYPHS['河']} transform="translate(148 0) scale(.3)" />
        <path d={GLYPHS['漢']} transform="translate(332 0) scale(.3)" /><path d={GLYPHS['界']} transform="translate(380 0) scale(.3)" />
      </g>
      <path className="ct-lines" d={LINES} />
      <rect className="ct-border" x="-5" y="-5" width={8 * U + 10} height={9 * U + 10} />
      <path className="ct-marks" d={MARKS} />
      {nums.map((c) => (
        <g key={c} className="ct-nums">
          <text x={c * U} y={-M + 10.5}>{c + 1}</text>
          <text x={c * U} y={9 * U + M - 3.5}>{9 - c}</text>
        </g>
      ))}

      {last && [last.from, last.to].map((i, n) => {
        const { x, y } = spot(i)
        return n ? <circle key="to" className="ct-last" cx={x} cy={y} r="31" /> : <circle key="from" className="ct-from" cx={x} cy={y} r="10" />
      })}
      {threats.map((i) => {
        const a = spot(i), b = spot(king)
        return <path key={i} className="ct-threat" d={`M${a.x} ${a.y}L${b.x} ${b.y}`} />
      })}
      {threats.length > 0 && <circle className="ct-danger" cx={spot(king).x} cy={spot(king).y} r="33" />}

      {shown.map((u) => {
        const held = drag && !u.dead && u.at === sel
        const q = held ? drag : spot(u.at)
        const down = !u.dead && fallen >= 0 && u.at === kingAt(board, fallen as Side)
        return (
          <g
            key={u.id}
            className={'ct-unit' + (u.dead ? ' ct-dead' : '') + (held ? ' ct-held' : '') + (u.at === sel && !u.dead ? ' ct-sel' : '') + (last?.to === u.at && !u.dead ? ' ct-top' : '') + (mine(u.at) && !u.dead ? ' ct-mine' : '')}
            style={{ transform: `translate(${q.x}px, ${q.y}px)` }}
          >
            <g className={'ct-body' + (down ? ' ct-fallen' : '')}>
              <Piece p={u.p} look={look} />
            </g>
          </g>
        )
      })}
      {targets.map((i) => {
        const { x, y } = spot(i)
        return board[i]
          ? <circle key={i} className={'ct-take' + (i === hover ? ' on' : '')} cx={x} cy={y} r="30" />
          : <circle key={i} className={'ct-dot' + (i === hover ? ' on' : '')} cx={x} cy={y} r="9" />
      })}
      {arrows.map(({ move: m, text, mine: own }) => {
        const a = spot(m.from), b = spot(m.to)
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
        const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len
        const tip = { x: b.x - ux * 12, y: b.y - uy * 12 }, neck = { x: tip.x - ux * 20, y: tip.y - uy * 20 }
        const mid = { x: (a.x + neck.x) / 2, y: (a.y + neck.y) / 2 }
        return (
          <g key={`${m.from}-${m.to}-${own}`} className={'ct-arrow' + (own ? ' own' : '')}>
            <path className="shaft" d={`M${a.x + ux * 16} ${a.y + uy * 16}L${neck.x} ${neck.y}`} />
            <path className="head" d={`M${tip.x} ${tip.y}L${neck.x - uy * 14} ${neck.y + ux * 14}L${neck.x + uy * 14} ${neck.y - ux * 14}Z`} />
            {text && (
              <g transform={`translate(${mid.x} ${mid.y - 25})`}>
                <rect x={-text.length * 4 - 8} y="-11" width={text.length * 8 + 16} height="22" rx="11" />
                <text y="4.5">{text}</text>
              </g>
            )}
          </g>
        )
      })}
    </svg>
  )
})
