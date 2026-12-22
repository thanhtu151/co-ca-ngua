import { useEffect, useMemo, useRef, useState } from 'react'
import { GIFTS, HORSES, SEATS, STABLE, inStairs, specOf, type LegalMove, type Room } from './game/engine'
import { LOOP_CELLS, cellOf, gateOwner, ownerOfLoop, stableBox, stairCell, startOwner, stepsBetween } from './game/board'
import { pointOf6, type Pt } from './game/board6'
import { HexStatic } from './HexBoard'
import { COLORS } from './theme'
import { PonyFace, Token } from './Pony'
import { sfx } from './sound'

export function Star({ x, y, r, fill }: { x: number; y: number; r: number; fill: string }) {
  const pts: string[] = []
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const rr = i % 2 ? r * 0.45 : r
    pts.push(`${x + rr * Math.cos(a)},${y + rr * Math.sin(a)}`)
  }
  return <polygon points={pts.join(' ')} fill={fill} />
}

function Defs() {
  return (
    <defs>
      <linearGradient id="wood" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#C98A4B" />
        <stop offset="45%" stopColor="#A86A33" />
        <stop offset="100%" stopColor="#7A4A22" />
      </linearGradient>
      <pattern id="woodGrain" width="3" height="0.5" patternUnits="userSpaceOnUse" patternTransform="rotate(8)">
        <path d="M0 0.25 Q0.75 0.1 1.5 0.25 T3 0.25" fill="none" stroke="rgba(60,30,10,.18)" strokeWidth="0.04" />
      </pattern>
      <radialGradient id="felt" cx="50%" cy="45%" r="70%">
        <stop offset="0%" stopColor="#FFFBF1" />
        <stop offset="100%" stopColor="#F6E9CC" />
      </radialGradient>
      <pattern id="dots" width="0.5" height="0.5" patternUnits="userSpaceOnUse">
        <circle cx="0.25" cy="0.25" r="0.03" fill="rgba(160,120,60,.12)" />
      </pattern>
      <pattern id="stripes" width="0.6" height="0.6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="0.3" height="0.6" fill="rgba(255,255,255,.09)" />
      </pattern>
      <radialGradient id="centerGrad" cx="45%" cy="35%" r="70%">
        <stop offset="0%" stopColor="#FF7A6B" />
        <stop offset="60%" stopColor="#E2483D" />
        <stop offset="100%" stopColor="#A9271E" />
      </radialGradient>
      <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#FFE38A" />
        <stop offset="100%" stopColor="#D49A1E" />
      </linearGradient>
      <radialGradient id="rays" cx="50%" cy="50%" r="50%">
        <stop offset="30%" stopColor="#FFD54A" stopOpacity="0.55" />
        <stop offset="100%" stopColor="#FFD54A" stopOpacity="0" />
      </radialGradient>
      <filter id="boardShadow" x="-10%" y="-10%" width="120%" height="120%">
        <feDropShadow dx="0" dy="0.25" stdDeviation="0.25" floodOpacity="0.35" />
      </filter>
      <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="0.06" stdDeviation="0.05" floodOpacity="0.28" />
      </filter>
      {COLORS.map((c, i) => (
        <g key={i}>
          <radialGradient id={`dome${i}`} cx="35%" cy="30%" r="75%">
            <stop offset="0%" stopColor="#fff" />
            <stop offset="35%" stopColor={c.light} />
            <stop offset="100%" stopColor={c.main} stopOpacity="0.75" />
          </radialGradient>
          <radialGradient id={`domeFull${i}`} cx="35%" cy="30%" r="75%">
            <stop offset="0%" stopColor="#fff" stopOpacity="0.9" />
            <stop offset="30%" stopColor={c.main} />
            <stop offset="100%" stopColor={c.dark} />
          </radialGradient>
          <linearGradient id={`stable${i}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={c.main} />
            <stop offset="100%" stopColor={c.dark} />
          </linearGradient>
          <radialGradient id={`pit${i}`} cx="50%" cy="42%" r="60%">
            <stop offset="75%" stopColor={c.soft} />
            <stop offset="100%" stopColor={c.light} />
          </radialGradient>
          <radialGradient id={`hole${i}`} cx="50%" cy="40%" r="60%">
            <stop offset="0%" stopColor="#fff" />
            <stop offset="70%" stopColor={c.soft} />
            <stop offset="100%" stopColor={c.light} />
          </radialGradient>
          <linearGradient id={`tile${i}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff" />
            <stop offset="100%" stopColor={c.soft} />
          </linearGradient>
        </g>
      ))}
    </defs>
  )
}

function Tile({ x, y, seat, children }: { x: number; y: number; seat: number; children?: React.ReactNode }) {
  const c = COLORS[seat]
  return (
    <g>
      <rect x={x + 0.07} y={y + 0.13} width={0.86} height={0.84} rx={0.16} fill={c.dark} opacity={0.55} />
      <rect x={x + 0.07} y={y + 0.07} width={0.86} height={0.84} rx={0.16} fill={`url(#tile${seat})`} stroke={c.main} strokeWidth={0.06} />
      {children}
    </g>
  )
}

const BoardStatic = ({ room, turn, gifts }: { room: Room; turn: number; gifts?: boolean }) => {
  const els: React.ReactNode[] = []
  // khung gỗ + mặt bàn
  els.push(
    <g key="frame">
      <rect x={-0.55} y={-0.55} width={18.1} height={18.1} rx={1.0} fill="url(#wood)" />
      <rect x={-0.55} y={-0.55} width={18.1} height={18.1} rx={1.0} fill="url(#woodGrain)" />
      <rect x={-0.42} y={-0.42} width={17.84} height={17.84} rx={0.9} fill="none" stroke="rgba(255,230,190,.35)" strokeWidth={0.05} />
      <rect x={-0.12} y={-0.12} width={17.24} height={17.24} rx={0.6} fill="#5E3818" />
      <rect x={-0.08} y={-0.06} width={17.16} height={17.16} rx={0.56} fill="url(#felt)" />
      <rect x={-0.08} y={-0.06} width={17.16} height={17.16} rx={0.56} fill="url(#dots)" />
    </g>,
  )
  // chuồng
  for (let s = 0; s < SEATS; s++) {
    const b = stableBox(s)
    const col = COLORS[s]
    const seat = room.seats[s]
    els.push(
      <g key={'st' + s}>
        {turn === s && <rect className="turn-glow" x={b.c + 0.08} y={b.r + 0.08} width={6.84} height={6.84} rx={0.75} fill="none" stroke="#FFD54A" strokeWidth={0.2} />}
        <rect x={b.c + 0.25} y={b.r + 0.33} width={6.5} height={6.5} rx={0.6} fill={col.dark} />
        <rect x={b.c + 0.25} y={b.r + 0.25} width={6.5} height={6.5} rx={0.6} fill={`url(#stable${s})`} />
        <rect x={b.c + 0.25} y={b.r + 0.25} width={6.5} height={6.5} rx={0.6} fill="url(#stripes)" />
        <rect x={b.c + 0.5} y={b.r + 0.5} width={6} height={6} rx={0.45} fill="none" stroke="rgba(255,255,255,.55)" strokeWidth={0.05} strokeDasharray="0.25 0.12" />
        <circle cx={b.c + 3.5} cy={b.r + 3.55} r={2.6} fill={col.dark} opacity={0.5} />
        <circle cx={b.c + 3.5} cy={b.r + 3.45} r={2.55} fill={`url(#pit${s})`} stroke="#fff" strokeWidth={0.09} />
        <g transform={`translate(${b.c + 3.5},${b.r + 3.5}) scale(4.2)`} opacity={0.12}>
          <PonyFace seat={s} />
        </g>
        <rect x={b.c + 1.35} y={b.r + 5.98} width={4.3} height={0.62} rx={0.31} fill="rgba(0,0,0,.22)" />
        <text x={b.c + 3.5} y={b.r + 6.43} textAnchor="middle" className="stable-name" fill="#fff">
          {seat ? (seat.bot ? '🤖 ' : '') + (seat.name.length > 16 ? seat.name.slice(0, 15) + '…' : seat.name) : col.name}
        </text>
      </g>,
    )
    for (let h = 0; h < HORSES; h++) {
      const c = cellOf(s, h, STABLE)
      els.push(<circle key={`sl${s}${h}`} cx={c.c + 0.5} cy={c.r + 0.5} r={0.45} fill={`url(#hole${s})`} stroke={col.light} strokeWidth={0.06} />)
    }
  }
  // vòng ngoài
  LOOP_CELLS.forEach((c, g) => {
    const go = gateOwner(g)
    const so = startOwner(g)
    const cx = c.c + 0.5
    const cy = c.r + 0.5
    if (go >= 0) {
      els.push(
        <Tile key={'l' + g} x={c.c} y={c.r} seat={go}>
          <Star x={cx} y={cy - 0.01} r={0.33} fill={COLORS[go].main} />
        </Tile>,
      )
    } else if (so >= 0) {
      els.push(
        <g key={'l' + g}>
          <ellipse cx={cx} cy={cy + 0.07} rx={0.42} ry={0.4} fill={COLORS[so].dark} />
          <circle cx={cx} cy={cy} r={0.42} fill={`url(#domeFull${so})`} />
          <path d={`M${cx - 0.14},${cy - 0.12} L${cx + 0.16},${cy} L${cx - 0.14},${cy + 0.12} Z`} fill="#fff" opacity={0.9} transform={`rotate(${[0, 90, 180, 270][so]} ${cx} ${cy})`} />
        </g>,
      )
    } else if (gifts && GIFTS.includes(g)) {
      els.push(
        <g key={'l' + g} className="gift">
          <ellipse cx={cx} cy={cy + 0.07} rx={0.4} ry={0.38} fill="#B8860B" />
          <circle cx={cx} cy={cy} r={0.4} fill="url(#gold)" stroke="#fff" strokeWidth={0.04} />
          <rect x={cx - 0.17} y={cy - 0.06} width={0.34} height={0.24} rx={0.03} fill="#E2483D" />
          <rect x={cx - 0.2} y={cy - 0.14} width={0.4} height={0.1} rx={0.03} fill="#F2665A" />
          <rect x={cx - 0.035} y={cy - 0.14} width={0.07} height={0.32} fill="#FFE38A" />
          <path d={`M${cx},${cy - 0.14} q-0.14,-0.14 -0.16,-0.02 M${cx},${cy - 0.14} q0.14,-0.14 0.16,-0.02`} fill="none" stroke="#FFE38A" strokeWidth={0.05} strokeLinecap="round" />
        </g>,
      )
    } else {
      const o = ownerOfLoop(g)
      els.push(
        <g key={'l' + g}>
          <ellipse cx={cx} cy={cy + 0.07} rx={0.38} ry={0.36} fill={COLORS[o].main} opacity={0.35} />
          <circle cx={cx} cy={cy} r={0.38} fill={`url(#dome${o})`} stroke="rgba(255,255,255,.8)" strokeWidth={0.03} />
        </g>,
      )
    }
  })
  // bậc chuồng
  for (let s = 0; s < SEATS; s++) {
    for (let k = 1; k <= 6; k++) {
      const c = stairCell(s, k)
      els.push(
        <Tile key={`sr${s}${k}`} x={c.c} y={c.r} seat={s}>
          <text x={c.c + 0.5} y={c.r + 0.68} textAnchor="middle" className="stair-num" fill={COLORS[s].dark}>
            {k}
          </text>
        </Tile>,
      )
    }
  }
  // tâm bàn: tia sáng xoay + bát giác
  const oct: string[] = []
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 8 + (i * Math.PI) / 4
    oct.push(`${(1.6 * Math.cos(a)).toFixed(3)},${(1.6 * Math.sin(a)).toFixed(3)}`)
  }
  const rays: React.ReactNode[] = []
  for (let i = 0; i < 12; i++) rays.push(<path key={i} d="M0,0 L-0.18,-1.75 L0.18,-1.75 Z" fill="url(#rays)" transform={`rotate(${i * 30})`} />)
  els.push(
    <g key="center" transform="translate(8.5,8.5)">
      <g className="rays">{rays}</g>
      <polygon points={oct.join(' ')} fill="#7A1C15" transform="translate(0,0.1)" />
      <polygon points={oct.join(' ')} fill="url(#centerGrad)" stroke="url(#gold)" strokeWidth={0.12} />
      <ellipse cx={-0.25} cy={-0.75} rx={0.9} ry={0.35} fill="#fff" opacity={0.18} />
      <text x={0} y={-0.12} textAnchor="middle" className="center-title">
        CÁ
      </text>
      <text x={0} y={0.62} textAnchor="middle" className="center-title">
        NGỰA
      </text>
    </g>,
  )
  return <>{els}</>
}

function burst(R: number, r: number, n: number) {
  const pts: string[] = []
  for (let i = 0; i < n * 2; i++) {
    const a = (i * Math.PI) / n
    const rr = i % 2 ? r : R
    pts.push(`${(rr * Math.cos(a)).toFixed(3)},${(rr * Math.sin(a)).toFixed(3)}`)
  }
  return pts.join(' ')
}

interface Props {
  room: Room
  movable: LegalMove[]
  onPick?: (horse: number) => void
  onKick?: () => void
  shields?: boolean[]
  gifts?: boolean
  /** Bàn 6 người: ghế nằm phía dưới màn hình, và bàn đứng hay nằm ngang */
  viewSeat?: number
  tall?: boolean
}

function animEqual(a: number[][], b: number[][]) {
  return a.length === b.length && a.every((row, s) => row.every((v, h) => v === b[s][h]))
}

export function Board({ room, movable, onPick, onKick, shields, gifts, viewSeat = 0, tall }: Props) {
  const game = room.game
  const big = !!room.settings.big
  const spec = specOf(room.settings)
  const rot = (tall ? 60 : 90) - 60 * viewSeat
  const at = (seat: number, horse: number, pos: number): Pt => {
    if (big) return pointOf6(seat, horse, pos, rot)
    const c = cellOf(seat, horse, pos)
    return { x: c.c + 0.5, y: c.r + 0.5 }
  }
  const [disp, setDisp] = useState<number[][]>(() => game?.horses.map((r) => [...r]) || [])
  const [moving, setMoving] = useState<string | null>(null)
  const animSeq = useRef(game?.lastMove?.seq || 0)
  const timers = useRef<number[]>([])
  const [hover, setHover] = useState<number | null>(null)
  const [boom, setBoom] = useState<{ cell: Pt; key: number } | null>(null)
  const [dizzy, setDizzy] = useState<string | null>(null)
  const [landing, setLanding] = useState<{ cell: Pt; key: number; seat: number } | null>(null)

  useEffect(() => {
    if (!game) return
    const mv = game.lastMove
    if (mv && mv.seq > animSeq.current) {
      animSeq.current = mv.seq
      timers.current.forEach(clearTimeout)
      timers.current = []
      const steps = stepsBetween(mv.from, mv.to, spec.gate)
      const base = disp.length ? disp.map((r) => [...r]) : game.horses.map((r) => [...r])
      base[mv.seat][mv.horse] = mv.from
      if (mv.kicked) base[mv.kicked.seat][mv.kicked.horse] = mv.kicked.from
      setDisp(base.map((r) => [...r]))
      setMoving(`${mv.seat}-${mv.horse}`)
      const STEP = 150
      steps.forEach((p, i) => {
        timers.current.push(
          window.setTimeout(() => {
            setDisp((d) => {
              const n = d.map((r) => [...r])
              n[mv.seat][mv.horse] = p
              return n
            })
            sfx.step()
          }, STEP * (i + 1)),
        )
      })
      const endT = STEP * (steps.length + 1)
      timers.current.push(
        window.setTimeout(() => {
          const landCell = at(mv.seat, mv.horse, mv.to)
          if (mv.kicked) {
            sfx.kick()
            setBoom({ cell: landCell, key: mv.seq })
            const dk = `${mv.kicked.seat}-${mv.kicked.horse}`
            setDizzy(dk)
            timers.current.push(window.setTimeout(() => setDizzy((d) => (d === dk ? null : d)), 2200))
            onKick?.()
          } else if (inStairs(mv.to)) sfx.home()
          setLanding({ cell: landCell, key: mv.seq, seat: mv.seat })
          setDisp(game.horses.map((r) => [...r]))
          setMoving(null)
        }, endT),
      )
    } else if (!moving && (!disp.length || !animEqual(disp, game.horses))) {
      setDisp(game.horses.map((r) => [...r]))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.seq])

  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  const movableSet = useMemo(() => new Map(movable.map((m) => [m.horse, m])), [movable])
  const turn = game?.turn ?? -1
  const hoverMove = hover !== null ? movableSet.get(hover) : undefined
  const target = hoverMove ? at(turn, hoverMove.horse, hoverMove.to) : null
  const last = game?.lastMove

  const pieces: { key: string; seat: number; horse: number; cell: Pt; pos: number }[] = []
  if (game && disp.length) {
    for (let s = 0; s < spec.seats; s++) {
      if (!room.seats[s]) continue
      for (let h = 0; h < spec.horses; h++) pieces.push({ key: `${s}-${h}`, seat: s, horse: h, pos: disp[s][h], cell: at(s, h, disp[s][h]) })
    }
  } else {
    for (let s = 0; s < spec.seats; s++) {
      if (!room.seats[s]) continue
      for (let h = 0; h < spec.horses; h++) pieces.push({ key: `${s}-${h}`, seat: s, horse: h, pos: STABLE, cell: at(s, h, STABLE) })
    }
  }
  // vẽ quân đang di chuyển sau cùng để nằm trên
  pieces.sort((a, b) => (a.key === moving ? 1 : 0) - (b.key === moving ? 1 : 0))

  return (
    <svg className="board" viewBox={!big ? '-0.7 -0.7 18.4 18.6' : tall ? '-10.35 -11.9 20.7 24.2' : '-11.9 -10.35 23.8 21.2'} role="img" aria-label="Bàn cờ cá ngựa">
      <Defs />
      {big ? (
        <HexStatic room={room} turn={game && game.phase !== 'over' ? game.turn : -1} gifts={gifts} rot={rot} />
      ) : (
        <BoardStatic room={room} turn={game && game.phase !== 'over' ? game.turn : -1} gifts={gifts} />
      )}

      {last && game && last.to !== STABLE && (
        <g className="trail">
          {(() => {
            const c = at(last.seat, last.horse, last.to)
            return <circle cx={c.x} cy={c.y} r={0.47} fill="none" stroke={COLORS[last.seat].dark} strokeWidth={0.05} strokeDasharray="0.1 0.08" />
          })()}
        </g>
      )}

      {target && (
        <g className="target">
          <circle cx={target.x} cy={target.y} r={0.42} fill={COLORS[turn].main} opacity={0.35} />
          <circle cx={target.x} cy={target.y} r={0.42} fill="none" stroke={COLORS[turn].dark} strokeWidth={0.06} strokeDasharray="0.12 0.08" />
        </g>
      )}

      {pieces.map((p) => {
        const can = movableSet.has(p.horse) && p.seat === turn && !moving
        return (
          <g
            key={p.key}
            className={'piece' + (can ? ' can' : '') + (p.key === moving ? ' moving' : '')}
            style={{ transform: `translate(${p.cell.x}px, ${p.cell.y}px)` }}
            onClick={can ? () => onPick?.(p.horse) : undefined}
            onMouseEnter={can ? () => setHover(p.horse) : undefined}
            onMouseLeave={can ? () => setHover(null) : undefined}
          >
            {can && big && <circle r={0.85} fill="transparent" />}
            {can && <circle className="halo" r={0.5} fill="none" stroke={COLORS[p.seat].main} strokeWidth={0.09} />}
            {shields?.[p.seat] && p.pos !== STABLE && <circle className="shield-ring" r={0.52} fill="rgba(90,170,255,.18)" stroke="#4AA3FF" strokeWidth={0.06} />}
            <g className="hop">
              <Token
                seat={p.seat}
                dizzy={dizzy === p.key}
                blinkDelay={(p.seat * 4 + p.horse) * 0.37}
                size={p.pos === STABLE ? (big ? 1.42 : 0.95) : inStairs(p.pos) || p.pos === spec.gate ? 0.9 : 1}
              />
              {dizzy === p.key && (
                <text className="stars" y={-0.45} textAnchor="middle" fontSize={0.4}>
                  💫
                </text>
              )}
            </g>
          </g>
        )
      })}

      {landing && (
        <g key={'ld' + landing.key} className="dust" style={{ transform: `translate(${landing.cell.x}px, ${landing.cell.y}px)` }} onAnimationEnd={() => setLanding(null)}>
          {[0, 1, 2, 3, 4, 5].map((k) => (
            <circle key={k} className="puff" r={0.09} fill={COLORS[landing.seat].light} style={{ ['--a' as string]: `${k * 60}deg` }} />
          ))}
        </g>
      )}
      {boom && (
        <g key={boom.key} className="boom" style={{ transform: `translate(${boom.cell.x}px, ${boom.cell.y}px)` }} onAnimationEnd={() => setBoom(null)}>
          <g className="boom-inner">
            <polygon points={burst(0.95, 0.55, 12)} fill="#FFD54A" stroke="#3a2a14" strokeWidth={0.06} />
            <text textAnchor="middle" y={0.14} className="boom-text">
              ĐÁ!
            </text>
          </g>
        </g>
      )}
    </svg>
  )
}

