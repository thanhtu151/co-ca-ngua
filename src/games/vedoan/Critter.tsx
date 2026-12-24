// Mặt thú cưng SVG cho 8 ghế (không dùng ảnh/emoji ngoài để hiển thị đồng nhất mọi máy)
import { HeadArt } from '../../look/Head'
import { lookOf } from '../../look/look'
import { SEAT_DEEP, SEAT_TINTS } from './look'

const INK = '#3a2a14'


function Eyes({ y = 2, dx = 13, r = 4.2 }: { y?: number; dx?: number; r?: number }) {
  return (
    <g className="vd-eyes">
      <circle cx={-dx} cy={y} r={r} fill={INK} />
      <circle cx={dx} cy={y} r={r} fill={INK} />
      <circle cx={-dx + 1.4} cy={y - 1.5} r={1.3} fill="#fff" />
      <circle cx={dx + 1.4} cy={y - 1.5} r={1.3} fill="#fff" />
    </g>
  )
}
function Blush({ y = 12, dx = 22 }: { y?: number; dx?: number }) {
  return (
    <g fill="#ff8fa3" opacity={0.55}>
      <ellipse cx={-dx} cy={y} rx={6} ry={3.6} />
      <ellipse cx={dx} cy={y} rx={6} ry={3.6} />
    </g>
  )
}
const Mouth = ({ y = 13 }: { y?: number }) => (
  <path d={`M-6 ${y} q3 4 6 0 q3 4 6 0`} fill="none" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
)

/** Nhân vật của ghế này. `bare`: không vẽ mũ, vì game sắp đội đồ khác lên */
export function Critter({ seat, size = 40, mood, bare }: { seat: number; size?: number; mood?: 'happy'; bare?: boolean }) {
  const k = ((seat % 8) + 8) % 8
  const look = lookOf(seat)
  if (look)
    return (
      <svg className="vd-critter" viewBox="-52 -62 104 106" width={size} height={size} overflow="visible" aria-hidden>
        <g transform="translate(0 2) scale(1.12)">
          <HeadArt look={look} accent={SEAT_DEEP[k]} mood={mood} bare={bare} />
        </g>
      </svg>
    )
  const c = SEAT_TINTS[k]
  const sw = 3.2
  const head = <circle r={34} fill={c} stroke={INK} strokeWidth={sw} />
  let ears = null
  let extra = null
  let eyes = <Eyes />
  switch (k) {
    case 0: // mèo
      ears = (
        <g fill={c} stroke={INK} strokeWidth={sw} strokeLinejoin="round">
          <path d="M-30 -12 L-26 -44 L-6 -30 Z" />
          <path d="M30 -12 L26 -44 L6 -30 Z" />
          <path d="M-24 -20 L-23 -35 L-13 -28 Z" fill="#ff9fb2" stroke="none" />
          <path d="M24 -20 L23 -35 L13 -28 Z" fill="#ff9fb2" stroke="none" />
        </g>
      )
      extra = <g stroke={INK} strokeWidth={1.8} strokeLinecap="round"><path d="M-36 6 h-10 M-36 12 l-9 3 M36 6 h10 M36 12 l9 3" /></g>
      break
    case 1: // thỏ
      ears = (
        <g fill={c} stroke={INK} strokeWidth={sw}>
          <ellipse cx={-13} cy={-40} rx={8} ry={20} transform="rotate(-10 -13 -40)" />
          <ellipse cx={13} cy={-40} rx={8} ry={20} transform="rotate(10 13 -40)" />
          <ellipse cx={-13} cy={-40} rx={3.5} ry={13} fill="#ff9fb2" stroke="none" transform="rotate(-10 -13 -40)" />
          <ellipse cx={13} cy={-40} rx={3.5} ry={13} fill="#ff9fb2" stroke="none" transform="rotate(10 13 -40)" />
        </g>
      )
      break
    case 2: // ếch
      ears = (
        <g fill={c} stroke={INK} strokeWidth={sw}>
          <circle cx={-17} cy={-26} r={13} />
          <circle cx={17} cy={-26} r={13} />
        </g>
      )
      eyes = <Eyes y={-26} dx={17} r={5} />
      break
    case 3: // gấu
    case 7: // gấu trúc
      ears = (
        <g fill={k === 7 ? INK : c} stroke={INK} strokeWidth={sw}>
          <circle cx={-25} cy={-25} r={11} />
          <circle cx={25} cy={-25} r={11} />
          {k === 3 && <circle cx={-25} cy={-25} r={5} fill="#e8a77a" stroke="none" />}
          {k === 3 && <circle cx={25} cy={-25} r={5} fill="#e8a77a" stroke="none" />}
        </g>
      )
      if (k === 7) extra = <g fill={INK}><ellipse cx={-13} cy={2} rx={8} ry={10} transform="rotate(25 -13 2)" /><ellipse cx={13} cy={2} rx={8} ry={10} transform="rotate(-25 13 2)" /></g>
      if (k === 7) eyes = <g fill="#fff"><circle cx={-12} cy={1} r={3} /><circle cx={12} cy={1} r={3} /></g>
      break
    case 4: // gà con
      ears = <path d="M-6 -32 q-2 -12 6 -10 q2 -10 8 -2 q8 -2 2 8" fill="#ff9a3d" stroke={INK} strokeWidth={2.6} strokeLinejoin="round" />
      extra = <path d="M-6 8 L0 16 L6 8 Z" fill="#ff9a3d" stroke={INK} strokeWidth={2.4} strokeLinejoin="round" />
      break
    case 5: // heo
      ears = (
        <g fill={c} stroke={INK} strokeWidth={sw} strokeLinejoin="round">
          <path d="M-30 -14 L-30 -40 L-10 -30 Z" />
          <path d="M30 -14 L30 -40 L10 -30 Z" />
        </g>
      )
      extra = (
        <g>
          <ellipse cy={12} rx={11} ry={8} fill="#ff9fb2" stroke={INK} strokeWidth={2.4} />
          <circle cx={-4} cy={12} r={2} fill={INK} />
          <circle cx={4} cy={12} r={2} fill={INK} />
        </g>
      )
      break
    case 6: // cún
      ears = (
        <g fill="#c98b52" stroke={INK} strokeWidth={sw} strokeLinejoin="round">
          <path d="M-28 -24 q-16 4 -12 30 q10 -4 16 -16 Z" />
          <path d="M28 -24 q16 4 12 30 q-10 -4 -16 -16 Z" />
        </g>
      )
      extra = <ellipse cy={9} rx={5} ry={3.6} fill={INK} />
      break
  }
  return (
    <svg className="vd-critter" viewBox="-52 -62 104 106" width={size} height={size} aria-hidden>
      {ears}
      {head}
      {extra && k === 7 ? extra : null}
      {eyes}
      {k !== 7 && extra}
      <Blush />
      {k !== 4 && k !== 5 && <Mouth y={k === 6 ? 15 : 14} />}
      {mood === 'happy' && <path d="M-10 18 q10 10 20 0" fill="#e2483d" stroke={INK} strokeWidth={2} />}
    </svg>
  )
}
