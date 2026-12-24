// Hình vẽ "Nối Từ": đầu sâu của từng người chơi và vết cà chua
import { HeadArt } from '../../look/Head'
import { lookOf } from '../../look/look'
import { SEAT_COLORS } from '../baucua/look'

export type Mood = 'calm' | 'think' | 'panic' | 'ghost' | 'win'

export function SeatFace({ seat, mood }: { seat: number; mood: Mood }) {
  const c = SEAT_COLORS[seat % SEAT_COLORS.length]
  const ink = '#3a2412'
  if (mood === 'ghost')
    return (
      <svg viewBox="0 0 60 60" className="nt-face nt-floaty" aria-hidden>
        <path d="M10 54V30a20 20 0 0 1 40 0v24l-7-5-6 5-7-5-7 5-6-5z" fill="#fff" stroke={c} strokeWidth={3} strokeLinejoin="round" />
        <circle cx={23} cy={30} r={3.4} fill={ink} />
        <circle cx={37} cy={30} r={3.4} fill={ink} />
        <ellipse cx={30} cy={39} rx={3.5} ry={4.5} fill={ink} />
      </svg>
    )
  const look = lookOf(seat)
  if (look)
    return (
      <svg viewBox="0 0 60 60" className={`nt-face nt-${mood}`} overflow="visible" aria-hidden>
        <g transform="translate(30 36) scale(.72)">
          <HeadArt look={look} accent={c} mood={mood === 'win' ? 'happy' : mood === 'panic' ? 'open' : 'ok'} />
        </g>
        {mood === 'panic' && <path d="M54 20q5 7 0 9-5-2 0-9" fill="#7ecbf2" stroke={ink} strokeWidth={1.5} />}
      </svg>
    )
  return (
    <svg viewBox="0 0 60 60" className={`nt-face nt-${mood}`} aria-hidden>
      <path d="M21 14Q17 5 11 6M39 14q4-9 10-8" fill="none" stroke={ink} strokeWidth={3} strokeLinecap="round" />
      <circle cx={11} cy={6} r={3.6} fill={c} stroke={ink} strokeWidth={2} />
      <circle cx={49} cy={6} r={3.6} fill={c} stroke={ink} strokeWidth={2} />
      <circle cx={30} cy={34} r={22} fill={c} stroke={ink} strokeWidth={3} />
      <ellipse cx={23} cy={22} rx={8} ry={4} fill="#fff" opacity={0.35} transform="rotate(-24 23 22)" />
      <circle cx={15.5} cy={40} r={4} fill="#ff8f8f" opacity={0.7} />
      <circle cx={44.5} cy={40} r={4} fill="#ff8f8f" opacity={0.7} />
      {mood === 'win' ? (
        <path d="M17 33q5-7 10 0M33 33q5-7 10 0" fill="none" stroke={ink} strokeWidth={3} strokeLinecap="round" />
      ) : (
        <g className="nt-eyes">
          <circle cx={22} cy={32} r={6.5} fill="#fff" stroke={ink} strokeWidth={2} />
          <circle cx={38} cy={32} r={6.5} fill="#fff" stroke={ink} strokeWidth={2} />
          <circle cx={mood === 'think' ? 24 : 23} cy={mood === 'think' ? 29.5 : 32} r={3} fill={ink} />
          <circle cx={mood === 'think' ? 40 : 39} cy={mood === 'think' ? 29.5 : 32} r={3} fill={ink} />
        </g>
      )}
      {mood === 'panic' ? (
        <ellipse cx={30} cy={46} rx={5} ry={4.5} fill={ink} />
      ) : mood === 'think' ? (
        <path d="M26 46h8" stroke={ink} strokeWidth={3} strokeLinecap="round" />
      ) : (
        <path d="M23 43q7 7 14 0" fill="none" stroke={ink} strokeWidth={3} strokeLinecap="round" />
      )}
      {mood === 'panic' && <path d="M52 20q5 7 0 9-5-2 0-9" fill="#7ecbf2" stroke={ink} strokeWidth={1.5} />}
    </svg>
  )
}

export function Splat() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden>
      <path
        d="M50 12c8 0 9 12 17 13s15-8 20-2-5 13-3 21 13 9 11 17-14 4-19 10 1 17-7 20-11-9-19-9-13 11-20 7 1-14-4-20S10 63 9 55s12-8 14-15-9-15-3-21 13 4 19 1 3-8 11-8z"
        fill="#e2483d"
        stroke="#a92c23"
        strokeWidth={3}
      />
      <path d="M34 34q8-9 17-6" fill="none" stroke="#fff" strokeWidth={5} strokeLinecap="round" opacity={0.6} />
      {[[42, 52], [58, 46], [54, 64], [38, 66], [68, 60]].map(([x, y]) => (
        <ellipse key={x} cx={x} cy={y} rx={2.5} ry={4} fill="#ffe07a" />
      ))}
    </svg>
  )
}
