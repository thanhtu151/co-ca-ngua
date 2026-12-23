import { useEffect, useMemo, useRef, useState } from 'react'
import { SeatHead } from '../../look/Head'
import type { BoardProps } from '../types'
import {
  CAPTURE_SLOW, QUAN_VALUE, SEAT_NAMES, cellCount, isQuanCell, mySide, ownerOf, rank, stepMs, traceMove,
  type Dir, type OQAction, type OQFrame, type OQState,
} from './engine'
import { HOUSES, SHARE, compareMatch, houseCount, isBroke, sellable, soldBy } from './houses'
import './oanquan.css'

const OQ_SEAT_COLORS = ['#F59E2B', '#E2483D', '#2FA05A', '#8A5CD1']
const INK = '#3a2a14'
const U = 64 // một ô (đơn vị SVG)
const PEBBLES = ['#f0a43a', '#e2574c', '#57b26f', '#4f8fd8', '#a57ad8', '#f2cf5b', '#ee8db0', '#5fc3c0']
const MAX_DRAW = 14

interface CellGeo { x: number; y: number; quan: boolean; rel: number; path?: string }

/** Tọa độ tâm từng ô theo góc nhìn (cạnh viewSide ở dưới) */
function layout(s: OQState, viewSide: number): { cells: CellGeo[]; w: number; h: number } {
  const K = s.sides.length
  const n = cellCount(s)
  const cells: CellGeo[] = []
  if (K === 2) {
    const w = 7 * U, h = 2 * U
    for (let i = 0; i < n; i++) {
      const k = Math.floor(i / 6)
      const rel = (k - viewSide + 2) % 2
      if (isQuanCell(i)) {
        // ô quan: nửa hình tròn ở hai đầu bàn
        const left = rel === 0
        const path = left
          ? `M ${U} 4 A ${U - 4} ${U - 4} 0 0 0 ${U} ${2 * U - 4} Z`
          : `M ${6 * U} 4 A ${U - 4} ${U - 4} 0 0 1 ${6 * U} ${2 * U - 4} Z`
        cells.push({ x: left ? U * 0.58 : U * 6.42, y: U, quan: true, rel, path })
      } else {
        const j = (i % 6) - 1
        cells.push(rel === 0
          ? { x: (1.5 + j) * U, y: 1.5 * U, quan: false, rel }
          : { x: (5.5 - j) * U, y: 0.5 * U, quan: false, rel })
      }
    }
    return { cells, w, h }
  }
  const c = 3.5 * U
  for (let i = 0; i < n; i++) {
    const k = Math.floor(i / 6)
    const rel = (k - viewSide + 4) % 4
    let dx: number, dy: number
    if (isQuanCell(i)) { dx = -3 * U; dy = 3 * U } else { dx = (-3 + (i % 6)) * U; dy = 3 * U }
    for (let r = 0; r < rel; r++) { const t = dx; dx = dy; dy = -t }
    cells.push({ x: c + dx, y: c + dy, quan: isQuanCell(i), rel })
  }
  return { cells, w: 7 * U, h: 7 * U }
}

function hash(a: number, b: number) {
  let h = (a * 374761393 + b * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Vị trí sỏi cố định theo số lượng (xoắn ốc hoa hướng dương, có rung nhẹ) */
function pebbleSpots(cell: number, count: number, quan: boolean, maxR: number) {
  const out: { x: number; y: number; r: number; color: string }[] = []
  const shown = Math.min(count, MAX_DRAW)
  const start = quan ? 4 : 0
  for (let i = 0; i < shown; i++) {
    const k = i + start
    const rr = Math.min(maxR, 6.2 * Math.sqrt(k + 0.6))
    const a = k * 2.39996 + hash(cell, 7) * 6.28
    out.push({
      x: Math.cos(a) * rr + (hash(cell, i) - 0.5) * 2.5,
      y: Math.sin(a) * rr + (hash(i, cell) - 0.5) * 2.5,
      r: 5.2 + hash(cell * 31, i) * 1.4,
      color: PEBBLES[Math.floor(hash(cell + 11, i * 3) * PEBBLES.length)],
    })
  }
  return out
}

interface Anim { seq: number; frames: OQFrame[]; i: number; caps: number[]; prev: OQState }

export function OanQuanBoard({ state, seats, mySeat, onAction }: BoardProps<OQState, OQAction>) {
  const s = state
  const meSide = mySeat >= 0 ? mySide(s, mySeat) : -1
  const viewSide = meSide >= 0 ? meSide : Math.max(0, s.sides.findIndex((x) => x >= 0))
  const geo = useMemo(() => layout(s, viewSide), [s, viewSide])
  const [sel, setSel] = useState<number | null>(null)
  const [anim, setAnim] = useState<Anim | null>(null)
  const prevRef = useRef<OQState | null>(null)

  // Bắt đầu diễn hoạt khi có nước đi mới nối tiếp trạng thái trước
  useEffect(() => {
    const prev = prevRef.current
    prevRef.current = s
    const l = s.last
    if (!prev || !l || l.seq !== s.seq || prev.seq !== s.seq - 1 || prev.mode !== s.mode) { setAnim(null); return }
    const frames = traceMove(prev, { cell: l.from, dir: l.dir })
    setAnim(frames.length ? { seq: s.seq, frames, i: 0, caps: [], prev } : null)
    setSel(null)
  }, [s])

  useEffect(() => {
    if (!anim) return
    const f = anim.frames[anim.i]
    const ms = stepMs(anim.frames.length) * (f.cap >= 0 ? CAPTURE_SLOW : 1)
    const t = window.setTimeout(() => {
      setAnim((a) => {
        if (!a || a.seq !== anim.seq) return a
        if (a.i + 1 >= a.frames.length) return null
        const nf = a.frames[a.i + 1]
        return { ...a, i: a.i + 1, caps: nf.cap >= 0 ? [...a.caps, nf.cap] : a.caps }
      })
    }, ms)
    return () => window.clearTimeout(t)
  }, [anim])

  const frame = anim ? anim.frames[anim.i] : null
  const stones = frame ? frame.stones : s.stones
  const quan = frame ? frame.quan : s.quan
  const flashing = new Set(anim ? anim.caps : (s.last?.seq === s.seq ? s.last.captures : []))
  const myTurn = !s.over && mySeat >= 0 && s.turn === mySeat && !anim
  const m = s.match
  const phase = m?.phase ?? 'play'
  const sale = m && phase === 'sell' ? m.sales[0] : null
  const canSell = (i: number) => myTurn && !!m && !!sale && sellable(m, s.sides, mySeat).includes(i)
  const canPick = (i: number) => myTurn && phase === 'play' && !isQuanCell(i) && ownerOf(s, i) === mySeat && s.stones[i] > 0
  const selCell = sel !== null && canPick(sel) ? sel : null

  const go = (dir: Dir) => {
    if (selCell === null) return
    setSel(null)
    onAction({ cell: selCell, dir })
  }

  // Trong lúc diễn hoạt, điểm và nhật ký vẫn hiện như trước nước đi để không lộ kết quả
  const shown = anim ? anim.prev : s
  const nameOf = (seat: number) => seats[seat]?.name || `Ghế ${seat + 1}`
  const ranking = s.over ? rank(s) : null
  // Nhật ký của engine dùng tên màu ghế; thay bằng tên người chơi khi hiển thị
  const prettyLog = (line: string) => line.replace(new RegExp(`(^|[\\s(,])(${SEAT_NAMES.join('|')})(?=[\\s.,:)]|$)`, 'gu'),
    (_m, pre: string, nm: string) => { const i = SEAT_NAMES.indexOf(nm); return pre + (s.players.includes(i) ? nameOf(i) : nm) })

  let status: string
  if (s.over && ranking && m) {
    const top = ranking.filter((x) => compareMatch(s, x, ranking[0]) === 0)
    const broke = ranking.filter((x) => isBroke(s, x))
    status = top.length > 1 ? `Hòa! ${top.map(nameOf).join(', ')} ngang nhau.`
      : `${nameOf(ranking[0])} thắng cả trận!${broke.length ? ` ${broke.map(nameOf).join(', ')} bán 3 nhà, thua hẳn.` : ''}`
  } else if (s.over && ranking) {
    const best = s.scores[ranking[0]]
    const top = ranking.filter((x) => s.scores[x] === best)
    status = top.length > 1 ? `Hòa! ${top.map(nameOf).join(', ')} cùng ${best} điểm.` : `${nameOf(ranking[0])} thắng với ${best} điểm!`
  } else if (anim) status = `${nameOf(s.last?.seat ?? 0)} đang rải quân…`
  else if (sale) {
    const what = sale.pawn ? 'cầm tạm 1 nhà' : `bán ${sale.n} nhà`
    status = myTurn ? `Bạn thiếu quân: chạm vào nhà muốn ${sale.pawn ? 'cầm tạm' : 'bán'} cho ${nameOf(sale.to)}${sale.n > 1 ? ` (còn ${sale.n})` : ''}.` : `${nameOf(sale.seat)} thiếu quân, đang chọn để ${what} cho ${nameOf(sale.to)}.`
  } else if (phase === 'ready') status = `Hết ván ${m!.round}. Chờ vào ván ${m!.round + 1}.`
  else if (myTurn) status = selCell === null ? 'Đến lượt bạn: chọn một ô dân có quân.' : 'Chọn hướng rải: trái hoặc phải.'
  else status = `Đến lượt ${nameOf(s.turn)}.`

  const K = s.sides.length
  const pad = 10
  const vb = `${-pad} ${-pad} ${geo.w + pad * 2} ${geo.h + pad * 2}`
  const half = U / 2 - 4

  const homes = (p: number) => (shown.match ? houseCount(s.sides, shown.match.keep, p) : HOUSES)
  const deedText = (d: NonNullable<typeof m>['deeds'][number]) =>
    d.kind === 'back' ? `${nameOf(d.seat)} chuộc lại 1 nhà từ ${nameOf(d.to)}`
      : d.kind === 'pawn' ? `${nameOf(d.seat)} cầm 1 nhà cho ${nameOf(d.to)} trong ván sau`
        : `${nameOf(d.seat)} bán 1 nhà cho ${nameOf(d.to)}`

  return (
    <div className={`oq-wrap oq-${s.mode}`}>
      <div className="oq-scores">
        {s.players.map((p) => (
          <div key={p} className={`oq-chip${!shown.over && shown.turn === p ? ' oq-active' : ''}${p === mySeat ? ' oq-me' : ''}`}
            style={{ ['--c' as string]: OQ_SEAT_COLORS[p] }}>
            <SeatHead seat={p} accent={OQ_SEAT_COLORS[p]} size={26} none={<span className="oq-dot" />} />
            <span className="oq-name">{nameOf(p)}{seats[p]?.bot ? ' 🤖' : ''}</span>
            <b className="oq-pts">{shown.scores[p]}</b>
            {m && <span className="oq-homes" title="Số nhà đang có">🏠 {homes(p)}</span>}
            {shown.capQuan[p] > 0 && <span className="oq-q" title="Số quan đã ăn">{shown.capQuan[p]} quan</span>}
          </div>
        ))}
      </div>

      {m && <div className="oq-round">Ván {m.round}/{m.max}</div>}
      <div className={`oq-status${myTurn ? ' oq-mine' : ''}${s.over ? ' oq-over' : ''}`} role="status">{status}</div>

      <div className="oq-board-box">
        <svg className="oq-svg" viewBox={vb} role="img" aria-label="Bàn ô ăn quan">
          <defs>
            <linearGradient id="oq-wood" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#e2ac6c" />
              <stop offset="0.5" stopColor="#d0904f" />
              <stop offset="1" stopColor="#b9773a" />
            </linearGradient>
            <radialGradient id="oq-hole" cx="0.5" cy="0.42" r="0.65">
              <stop offset="0" stopColor="#fff3d9" />
              <stop offset="1" stopColor="#f0cf98" />
            </radialGradient>
            <radialGradient id="oq-shine" cx="0.35" cy="0.3" r="0.7">
              <stop offset="0" stopColor="#fff" stopOpacity="0.85" />
              <stop offset="0.35" stopColor="#fff" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="oq-quan" cx="0.38" cy="0.32" r="0.75">
              <stop offset="0" stopColor="#8fd0b5" />
              <stop offset="0.6" stopColor="#3f8a6e" />
              <stop offset="1" stopColor="#23584a" />
            </radialGradient>
          </defs>

          {/* nền gỗ */}
          {K === 2 ? (
            <path className="oq-wood" d={`M ${U} -6 H ${6 * U} A ${U + 6} ${U + 6} 0 0 1 ${6 * U} ${2 * U + 6} H ${U} A ${U + 6} ${U + 6} 0 0 1 ${U} -6 Z`} />
          ) : (
            <rect className="oq-wood" x={-6} y={-6} width={geo.w + 12} height={geo.h + 12} rx={U * 0.6} />
          )}
          {K === 4 && (
            <g className="oq-center">
              <rect x={U * 1.12} y={U * 1.12} width={U * 4.76} height={U * 4.76} rx={18} />
              <text x={U * 3.5} y={U * 3.35} className="oq-title">Ô ĂN QUAN</text>
              <text x={U * 3.5} y={U * 3.85} className="oq-sub">
                {s.over && !anim ? 'Ván đã kết thúc' : `Lượt: ${nameOf(shown.turn)}`}
              </text>
              {s.sides.map((owner, k) => {
                if (owner < 0) return null
                const rel = (k - viewSide + 4) % 4
                const d = U * 2.05
                const [x, y, rot] = rel === 0 ? [U * 3.5, U * 3.5 + d, 0] : rel === 1 ? [U * 3.5 + d, U * 3.5, -90] : rel === 2 ? [U * 3.5, U * 3.5 - d, 0] : [U * 3.5 - d, U * 3.5, 90]
                return (
                  <text key={k} x={x} y={y} className="oq-side-label" fill={OQ_SEAT_COLORS[owner]}
                    transform={rot ? `rotate(${rot} ${x} ${y})` : undefined} dominantBaseline="middle">
                    {nameOf(owner)} · {shown.scores[owner]}
                  </text>
                )
              })}
            </g>
          )}

          {/* các ô */}
          {geo.cells.map((g, i) => {
            const owner = ownerOf(s, i)
            const tint = owner >= 0 ? OQ_SEAT_COLORS[owner] : null
            const sell = canSell(i)
            const pick = canPick(i) || sell
            const buyer = shown.match && shown.match.keep[i] >= 0 ? shown.match.keep[i] : -1
            const lender = shown.match && shown.match.pawn[i] >= 0 ? shown.match.pawn[i] : -1
            const isSel = selCell === i
            const isHand = frame?.hand === i
            const cls = ['oq-cell', g.quan ? 'oq-cell-quan' : '', pick ? 'oq-pickable' : '', isSel ? 'oq-sel' : '',
              flashing.has(i) ? 'oq-cap' : '', isHand ? 'oq-handcell' : '', owner < 0 && !g.quan ? 'oq-unowned' : ''].join(' ')
            const cnt = stones[i]
            const hasQuan = quan[i] > 0
            const maxR = g.quan ? U * 0.36 : half - 7
            const pebbles = pebbleSpots(i, cnt, hasQuan, maxR)
            const onClick = sell ? () => onAction({ sell: i }) : pick ? () => setSel(isSel ? null : i) : undefined
            return (
              <g key={i} className={cls} onClick={onClick}
                role={pick ? 'button' : undefined} aria-label={sell ? `${sale?.pawn ? 'Cầm' : 'Bán'} nhà ${i % 6}` : pick ? `Ô ${(i % 6)} có ${cnt} quân` : undefined}>
                {g.path ? (
                  <path d={g.path} className="oq-hole" />
                ) : g.quan ? (
                  <circle cx={g.x} cy={g.y} r={half + 2} className="oq-hole" />
                ) : (
                  <rect x={g.x - half} y={g.y - half} width={half * 2} height={half * 2} rx={14} className="oq-hole" />
                )}
                {tint && !g.quan && (
                  <rect x={g.x - half} y={g.y - half} width={half * 2} height={half * 2} rx={14} fill={tint} className="oq-tint" />
                )}
                {(buyer >= 0 || lender >= 0) && (
                  <g className="oq-home" transform={`translate(${g.x - half + 12} ${g.y - half + 11})`}>
                    <title>{buyer >= 0 ? `Nhà đã bán cho ${nameOf(buyer)}` : `Nhà đang cầm cho ${nameOf(lender)}`}</title>
                    <path d="M -10 0 L 0 -10 L 10 0 H 7 V 9 H -7 V 0 Z" fill={buyer >= 0 ? OQ_SEAT_COLORS[buyer] : '#fff7e6'} />
                    {buyer < 0 && <path d="M 0 -10 L 10 0 H 7 V 9 H 0 Z" fill={OQ_SEAT_COLORS[lender]} />}
                  </g>
                )}
                {sell && <text x={g.x} y={g.y + 4} dominantBaseline="central" className="oq-sellmark">{sale?.pawn ? 'Cầm' : 'Bán'}</text>}
                {hasQuan && (
                  <g className="oq-quan">
                    <ellipse cx={g.x} cy={g.y + 3} rx={15} ry={13} fill="rgba(0,0,0,.18)" />
                    <ellipse cx={g.x} cy={g.y} rx={15} ry={13} fill="url(#oq-quan)" stroke={INK} strokeWidth={2.2} />
                    <ellipse cx={g.x} cy={g.y} rx={15} ry={13} fill="url(#oq-shine)" />
                  </g>
                )}
                {pebbles.map((p, k) => (
                  <g key={k}>
                    <circle cx={g.x + p.x} cy={g.y + p.y} r={p.r} fill={p.color} stroke={INK} strokeWidth={1.3} />
                    <circle cx={g.x + p.x - p.r * 0.3} cy={g.y + p.y - p.r * 0.35} r={p.r * 0.35} fill="#fff" opacity={0.55} />
                  </g>
                ))}
                {cnt > 0 && (
                  <g className="oq-badge">
                    <circle cx={g.x + (g.quan ? 0 : half - 7)} cy={g.y + (g.quan ? half - 2 : -half + 7)} r={10} />
                    <text x={g.x + (g.quan ? 0 : half - 7)} y={g.y + (g.quan ? half - 2 : -half + 7)} dominantBaseline="central">
                      {cnt}
                    </text>
                  </g>
                )}
                {isSel && (
                  <g className="oq-dirs">
                    <rect x={g.x - half} y={g.y - half} width={half} height={half * 2} rx={12} className="oq-half"
                      onClick={(e) => { e.stopPropagation(); go(-1) }} />
                    <rect x={g.x} y={g.y - half} width={half} height={half * 2} rx={12} className="oq-half"
                      onClick={(e) => { e.stopPropagation(); go(1) }} />
                    <text x={g.x - half / 2} y={g.y} dominantBaseline="central" className="oq-arrow">◀</text>
                    <text x={g.x + half / 2} y={g.y} dominantBaseline="central" className="oq-arrow">▶</text>
                  </g>
                )}
              </g>
            )
          })}

          {/* bàn tay rải quân */}
          {frame && (
            <g className="oq-hand" style={{ transform: `translate(${geo.cells[frame.hand].x}px, ${geo.cells[frame.hand].y}px)`, transitionDuration: `${Math.min(160, stepMs(anim!.frames.length))}ms` }}>
              <circle r={half + 3} className="oq-hand-ring" />
              {frame.inHand > 0 && (
                <g transform={`translate(0 ${-half - 6})`}>
                  <rect x={-17} y={-12} width={34} height={22} rx={11} className="oq-hand-bub" />
                  <text dominantBaseline="central" y={-1} className="oq-hand-txt">✋{frame.inHand}</text>
                </g>
              )}
            </g>
          )}
        </svg>
      </div>

      {m && !anim && (phase !== 'play' || s.over) && (
        <div className="oq-settle">
          <b>Kết quả ván {m.round}</b>
          <ul>
            {[...s.players].sort((a, b) => s.scores[b] - s.scores[a]).map((p) => (
              <li key={p}>
                <span className="oq-dot" style={{ background: OQ_SEAT_COLORS[p] }} />
                <span className="oq-name">{nameOf(p)}</span>
                <b>{s.scores[p]} điểm</b>
                <small>{s.scores[p] < SHARE ? `thiếu ${SHARE - s.scores[p]}` : `đủ ${SHARE}`} · đã bán {soldBy(s.sides, m.keep, p)} nhà</small>
              </li>
            ))}
          </ul>
          {m.deeds.map((d, i) => <p key={i}>{deedText(d)}</p>)}
          {phase === 'ready' && !s.over && mySeat >= 0 && s.players.includes(mySeat) && (
            <button className="btn primary" onClick={() => onAction({ next: true })}>Vào ván {m.round + 1}</button>
          )}
        </div>
      )}

      {myTurn && phase === 'play' && (
        <div className="oq-controls">
          <button className="btn oq-dirbtn" disabled={selCell === null} onClick={() => go(-1)}>◀ Rải sang trái</button>
          <button className="btn oq-dirbtn" disabled={selCell === null} onClick={() => go(1)}>Rải sang phải ▶</button>
        </div>
      )}

      {shown.log.length > 0 && (
        <ul className="oq-log" aria-live="polite">
          {shown.log.slice(-3).map((l, i) => <li key={shown.seq + ':' + i}>{prettyLog(l)}</li>)}
        </ul>
      )}
      <p className="oq-help">Mỗi quân 1 điểm, mỗi quan {QUAN_VALUE} điểm. Ván kết thúc khi mọi ô quan đều trống.{m && ' Bán 3 nhà là thua hẳn.'}</p>
    </div>
  )
}

export default OanQuanBoard
