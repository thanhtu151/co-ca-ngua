// Phần tĩnh của bàn lục giác 6 người (khung gỗ, chuồng, đường đi)
import { SPEC6, STABLE, type Room } from './game/engine'
import { APOTHEM, armAngle, gateOwner6, hexPoints, loopPoint, ownerOfLoop6, pitCenter, pointOf6, roundPoly, stablePoly, stairPoint, startOwner6 } from './game/board6'
import { COLORS } from './theme'
import { PonyFace } from './Pony'
import { Star } from './Board'

function Tile({ x, y, seat, turn, children }: { x: number; y: number; seat: number; turn: number; children?: React.ReactNode }) {
  const c = COLORS[seat]
  return (
    <g>
      <rect x={-0.43} y={-0.43} width={0.86} height={0.86} rx={0.16} fill={c.dark} opacity={0.6} transform={`translate(${x} ${y + 0.08}) rotate(${turn})`} />
      <rect x={-0.43} y={-0.43} width={0.86} height={0.86} rx={0.16} fill={c.soft} stroke={c.main} strokeWidth={0.06} transform={`translate(${x} ${y}) rotate(${turn})`} />
      {children}
    </g>
  )
}

export const HexStatic = ({ room, turn, gifts, rot }: { room: Room; turn: number; gifts?: boolean; rot: number }) => {
  const els: React.ReactNode[] = []
  const hex = (a: number, r: number) => roundPoly(hexPoints(a, rot), r)
  // khung gỗ có thành dày + mặt bàn
  els.push(
    <g key="frame">
      <path d={hex(APOTHEM + 0.72, 1.9)} fill="#4A2A12" transform="translate(0,0.55)" />
      <path d={hex(APOTHEM + 0.72, 1.9)} fill="#6B3F1D" transform="translate(0,0.3)" />
      <path d={hex(APOTHEM + 0.72, 1.9)} fill="url(#wood)" />
      <path d={hex(APOTHEM + 0.72, 1.9)} fill="url(#woodGrain)" />
      <path d={hex(APOTHEM + 0.6, 1.8)} fill="none" stroke="rgba(255,230,190,.45)" strokeWidth={0.06} />
      <path d={hex(APOTHEM + 0.16, 1.4)} fill="#5E3818" />
      <path d={hex(APOTHEM + 0.06, 1.35)} fill="url(#felt)" transform="translate(0,0.05)" />
      <path d={hex(APOTHEM + 0.06, 1.35)} fill="url(#dots)" transform="translate(0,0.05)" />
    </g>,
  )
  // chuồng
  for (let s = 0; s < SPEC6.seats; s++) {
    const col = COLORS[s]
    const seat = room.seats[s]
    const shape = roundPoly(stablePoly(s, rot, 0.2), [0.7, 0.6, 1.1, 0.6])
    const stitch = roundPoly(stablePoly(s, rot, 0.42), [0.6, 0.45, 0.95, 0.45])
    const p = pitCenter(s, rot)
    const a = ((armAngle(s, rot) + 30) * Math.PI) / 180
    els.push(
      <g key={'st' + s}>
        <path d={shape} fill={col.dark} transform="translate(0,0.1)" />
        <path d={shape} fill={`url(#stable${s})`} />
        <path d={shape} fill="url(#stripes)" />
        {turn === s && <path className="turn-glow" d={shape} fill="none" stroke="#FFD54A" strokeWidth={0.2} />}
        <path d={stitch} fill="none" stroke="rgba(255,255,255,.55)" strokeWidth={0.05} strokeDasharray="0.25 0.12" />
        <g transform={`translate(${Math.cos(a) * 4.95},${Math.sin(a) * 4.95}) rotate(${armAngle(s, rot) + 120}) scale(0.8)`}>
          <path d="M-0.34,0.34 Q-0.62,-0.5 0,-0.52 Q0.62,-0.5 0.34,0.34" fill="none" stroke="#fff" strokeOpacity={0.5} strokeWidth={0.2} strokeLinecap="round" />
        </g>
        <circle cx={p.x} cy={p.y + 0.1} r={2.04} fill={col.dark} opacity={0.5} />
        <circle cx={p.x} cy={p.y} r={2} fill={`url(#pit${s})`} stroke="#fff" strokeWidth={0.09} />
        <g transform={`translate(${p.x},${p.y}) scale(3.3)`} opacity={0.1}>
          <PonyFace seat={s} />
        </g>
        {Array.from({ length: SPEC6.horses }, (_, h) => {
          const c = pointOf6(s, h, STABLE, rot)
          return <circle key={h} cx={c.x} cy={c.y} r={0.66} fill={`url(#hole${s})`} stroke={col.light} strokeWidth={0.07} />
        })}
        <rect x={p.x - 1.7} y={p.y + 1.02} width={3.4} height={0.72} rx={0.36} fill={col.dark} />
        <text x={p.x} y={p.y + 1.535} textAnchor="middle" className="stable-name hex" fill="#fff">
          {seat ? (seat.bot ? '🤖 ' : '') + (seat.name.length > 12 ? seat.name.slice(0, 11) + '…' : seat.name) : col.name}
        </text>
      </g>,
    )
  }
  // vòng ngoài
  for (let g = 0; g < SPEC6.loop; g++) {
    const { x: cx, y: cy } = loopPoint(g, rot)
    const go = gateOwner6(g)
    const so = startOwner6(g)
    if (go >= 0) {
      els.push(
        <Tile key={'l' + g} x={cx} y={cy} seat={go} turn={armAngle(go, rot)}>
          <Star x={cx} y={cy + 0.02} r={0.33} fill={COLORS[go].main} />
        </Tile>,
      )
    } else if (so >= 0) {
      els.push(
        <g key={'l' + g}>
          <ellipse cx={cx} cy={cy + 0.07} rx={0.44} ry={0.42} fill={COLORS[so].dark} />
          <circle cx={cx} cy={cy} r={0.44} fill={`url(#domeFull${so})`} />
          <path d={`M${cx - 0.14},${cy - 0.12} L${cx + 0.16},${cy} L${cx - 0.14},${cy + 0.12} Z`} fill="#fff" opacity={0.9} transform={`rotate(${armAngle(so, rot) + 180} ${cx} ${cy})`} />
        </g>,
      )
    } else if (gifts && SPEC6.gifts.includes(g)) {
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
      const o = ownerOfLoop6(g)
      els.push(
        <g key={'l' + g}>
          <ellipse cx={cx} cy={cy + 0.07} rx={0.38} ry={0.36} fill={COLORS[o].main} opacity={0.45} />
          <circle cx={cx} cy={cy} r={0.38} fill={`url(#dome${o})`} stroke="rgba(255,255,255,.8)" strokeWidth={0.03} />
        </g>,
      )
    }
  }
  // bậc chuồng
  for (let s = 0; s < SPEC6.seats; s++) {
    for (let k = 1; k <= 6; k++) {
      const c = stairPoint(s, k, rot)
      els.push(
        <Tile key={`sr${s}${k}`} x={c.x} y={c.y} seat={s} turn={armAngle(s, rot)}>
          <text x={c.x} y={c.y + 0.19} textAnchor="middle" className="stair-num" fill={COLORS[s].dark}>
            {k}
          </text>
        </Tile>,
      )
    }
  }
  // tâm bàn
  const rays: React.ReactNode[] = []
  for (let i = 0; i < 12; i++) rays.push(<path key={i} d="M0,0 L-0.24,-2.35 L0.24,-2.35 Z" fill="url(#rays)" transform={`rotate(${i * 30})`} />)
  els.push(
    <g key="center">
      <g className="rays">{rays}</g>
      <path d={hex(2.0, 0.35)} fill="#7A1C15" transform="translate(0,0.14)" />
      <path d={hex(2.0, 0.35)} fill="url(#centerGrad)" stroke="url(#gold)" strokeWidth={0.14} />
      <ellipse cx={-0.3} cy={-1.1} rx={1.15} ry={0.4} fill="#fff" opacity={0.16} />
      <text x={0} y={-0.1} textAnchor="middle" className="center-title hex">
        CÁ
      </text>
      <text x={0} y={0.86} textAnchor="middle" className="center-title hex">
        NGỰA
      </text>
    </g>,
  )
  return <>{els}</>
}
