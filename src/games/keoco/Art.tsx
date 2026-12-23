// Hình vẽ cho Kéo Co: tám con thú kéo dây và khung cảnh sân làng
import { HeadArt } from '../../look/Head'
import { lookOf } from '../../look/look'
import { paintOf, skinOf } from '../../look/shapes'
import { SIDE_COLORS, SIDE_DEEP } from './look'

const INK = '#3a2412'
interface Look {
  body: string
  belly: string
  ears: 'cat' | 'rabbit' | 'round' | 'frog' | 'dog' | 'pig' | 'duck'
  earIn: string
}
const LOOKS: Look[] = [
  { body: '#f7b25c', belly: '#fff0d9', ears: 'cat', earIn: '#ffd9c9' },
  { body: '#fdf6ee', belly: '#ffffff', ears: 'rabbit', earIn: '#ffc2cf' },
  { body: '#b97a4a', belly: '#f0d4b4', ears: 'round', earIn: '#e7b98f' },
  { body: '#8fce6a', belly: '#e9f8d6', ears: 'frog', earIn: '#fff' },
  { body: '#e6c79c', belly: '#fff6e6', ears: 'dog', earIn: '#a9713f' },
  { body: '#f9b4c0', belly: '#ffe3e8', ears: 'pig', earIn: '#f08ba0' },
  { body: '#ffe07a', belly: '#fff7d1', ears: 'duck', earIn: '#f39a2b' },
  { body: '#ffffff', belly: '#ffffff', ears: 'round', earIn: '#3b3533' },
]

function Ears({ l }: { l: Look }) {
  const st = { stroke: INK, strokeWidth: 3, strokeLinejoin: 'round' as const }
  switch (l.ears) {
    case 'cat':
      return (
        <g {...st} fill={l.body}>
          <path d="M-26 -66 L-24 -92 L-6 -78 Z" />
          <path d="M26 -66 L24 -92 L6 -78 Z" />
        </g>
      )
    case 'rabbit':
      return (
        <g {...st} fill={l.body}>
          <ellipse cx={-11} cy={-94} rx={7.5} ry={21} transform="rotate(-10 -11 -94)" />
          <ellipse cx={11} cy={-94} rx={7.5} ry={21} transform="rotate(8 11 -94)" />
          <ellipse cx={-11} cy={-92} rx={3} ry={13} fill={l.earIn} stroke="none" transform="rotate(-10 -11 -92)" />
          <ellipse cx={11} cy={-92} rx={3} ry={13} fill={l.earIn} stroke="none" transform="rotate(8 11 -92)" />
        </g>
      )
    case 'round':
      return (
        <g {...st} fill={l.earIn}>
          <circle cx={-21} cy={-76} r={10} />
          <circle cx={21} cy={-76} r={10} />
        </g>
      )
    case 'frog':
      return (
        <g {...st} fill={l.body}>
          <circle cx={-14} cy={-79} r={11} />
          <circle cx={14} cy={-79} r={11} />
        </g>
      )
    case 'dog':
      return (
        <g {...st} fill={l.earIn}>
          <path d="M-20 -76 Q-42 -74 -36 -46 Q-26 -46 -24 -62 Z" />
          <path d="M20 -76 Q42 -74 36 -46 Q26 -46 24 -62 Z" />
        </g>
      )
    case 'pig':
      return (
        <g {...st} fill={l.earIn}>
          <path d="M-26 -68 L-28 -86 L-8 -78 Z" />
          <path d="M26 -68 L28 -86 L8 -78 Z" />
        </g>
      )
    case 'duck':
      return <path {...st} fill={l.body} d="M-4 -78 Q-10 -94 2 -92 Q0 -86 8 -88 Q8 -80 4 -78 Z" />
  }
}

const Sweat = () => (
  <g className="kc-sweat" fill="#8fd3f5" stroke="#3f8fbb" strokeWidth={1.5}>
    <path d="M-34 -78 q-5 8 0 10 q5 -2 0 -10" />
    <path d="M-44 -62 q-4 7 0 9 q4 -2 0 -9" />
  </g>
)

/** Người chơi, chân ở gốc toạ độ, quay mặt sang phải (bên phải thì lật lại) */
export function Critter({ seat, color, tired }: { seat: number; color: number; tired: boolean }) {
  const look = lookOf(seat)
  if (!look) return <Animal seat={seat} color={color} tired={tired} />
  const { body } = paintOf(look)
  return (
    <g stroke={INK} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
      <ellipse cx={-12} cy={-3} rx={12} ry={7} fill={skinOf(look)} />
      <ellipse cx={14} cy={-3} rx={12} ry={7} fill={skinOf(look)} />
      <ellipse cx={0} cy={-26} rx={25} ry={24} fill={body} />
      {/* áo màu phe */}
      <path d="M-24.5 -30 Q0 -20 24.5 -30 Q24 -10 14 -5 Q0 1 -14 -5 Q-24 -10 -24.5 -30 Z" fill={SIDE_COLORS[color]} />
      <g transform="translate(2 -58)">
        <HeadArt look={look} accent={SIDE_COLORS[color]} mood={tired ? 'open' : 'ok'} turn={0.2} strain />
      </g>
      <Sweat />
    </g>
  )
}

function Animal({ seat, color, tired }: { seat: number; color: number; tired: boolean }) {
  const l = LOOKS[seat % LOOKS.length]
  const panda = seat % LOOKS.length === 7
  return (
    <g stroke={INK} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
      <ellipse cx={-12} cy={-3} rx={12} ry={7} fill={panda ? l.earIn : l.body} />
      <ellipse cx={14} cy={-3} rx={12} ry={7} fill={panda ? l.earIn : l.body} />
      <Ears l={l} />
      <ellipse cx={0} cy={-44} rx={31} ry={39} fill={l.body} />
      <ellipse cx={5} cy={-26} rx={18} ry={17} fill={l.belly} stroke="none" />
      {/* băng đô màu phe */}
      <path d="M-28.5 -60 Q2 -70 28.5 -60 L26 -70 Q2 -80 -26 -70 Z" fill={SIDE_COLORS[color]} />
      <path d="M-28 -65 l-15 -7 l3 10 l-6 7 z" fill={SIDE_DEEP[color]} />
      {panda && <path d="M0 -51 a7 8 0 1 0 .1 0 M21 -51 a7 8 0 1 0 .1 0" fill={l.earIn} stroke="none" />}
      {/* mặt: mắt mở khi nhẹ, nhắm nghiền khi gồng */}
      <g className="kc-eyes-open" fill={panda ? '#fff' : INK} stroke="none">
        <circle cx={0} cy={-44} r={3.6} />
        <circle cx={21} cy={-44} r={3.6} />
      </g>
      <g className="kc-eyes-shut" fill="none" stroke={panda ? '#fff' : INK}>
        <path d="M-5 -49 L3 -44 L-5 -40" />
        <path d="M26 -49 L18 -44 L26 -40" />
      </g>
      {l.ears === 'duck' ? (
        <path d="M6 -38 Q22 -42 30 -35 Q20 -28 6 -32 Z" fill={l.earIn} />
      ) : l.ears === 'pig' ? (
        <g>
          <ellipse cx={11} cy={-35} rx={8} ry={6} fill={l.earIn} />
          <path d="M8.5 -35 v.1 M13.5 -35 v.1" />
        </g>
      ) : tired ? (
        <ellipse cx={11} cy={-32} rx={4} ry={5} fill="#8a3b2c" />
      ) : (
        <path d="M6 -34 Q11 -29 16 -34" fill="none" />
      )}
      <g fill="#ff9d8a" opacity={0.6} stroke="none">
        <circle cx={-7} cy={-36} r={4} />
        <circle cx={27} cy={-36} r={3.4} />
      </g>
      {/* mồ hôi */}
      <Sweat />
    </g>
  )
}

export function Arms({ seat }: { seat: number }) {
  const l = LOOKS[seat % LOOKS.length]
  const look = lookOf(seat)
  const c = look ? skinOf(look) : seat % LOOKS.length === 7 ? l.earIn : l.body
  return (
    <g fill={c} stroke={INK} strokeWidth={3}>
      <ellipse cx={24} cy={-22} rx={11} ry={7} transform="rotate(8 24 -22)" />
      <ellipse cx={6} cy={-19} rx={11} ry={7} transform="rotate(14 6 -19)" />
    </g>
  )
}

export function Scenery({ half, cross }: { half: number; cross: boolean }) {
  const flags = Math.ceil(half / 34)
  return (
    <g>
      <g transform={cross ? 'translate(0 -25)' : undefined}>
      <rect x={-half} y={-300} width={half * 2} height={230} fill="#bfe8f7" />
      <circle cx={half - 80} cy={-240} r={30} fill="#ffe28a" />
      <g fill="#fff" opacity={0.9}>
        <path d={`M${-half + 60} -215 q12 -26 36 -14 q22 -20 38 6 q20 2 14 16 h-90 q-10 -2 2 -8z`} />
        <path d={`M${half * 0.25} -190 q10 -20 30 -12 q18 -16 32 6 q16 2 12 14 h-76 q-8 -2 2 -8z`} />
      </g>
      {/* luỹ tre và đồi xa */}
      <path d={`M${-half} -110 Q${-half * 0.5} -170 0 -118 T${half} -120 V0 H${-half} Z`} fill="#a9d98a" />
      <path d={`M${-half} -84 Q${-half * 0.4} -118 ${half * 0.2} -86 T${half} -92 V0 H${-half} Z`} fill="#8cc86c" />
      {/* cờ đuôi nheo */}
      <path d={`M${-half} -282 Q0 -236 ${half} -282`} fill="none" stroke={INK} strokeWidth={2} />
      {Array.from({ length: flags * 2 - 1 }, (_, i) => {
        const x = -half + (i + 1) * (half / flags)
        const y = -259 - 23 * ((x / half) ** 2 * 2 - 1)
        return <path key={i} d={`M${x - 10} ${y} h20 l-10 20 z`} fill={['#e2483d', '#f6c23e', '#2d8fd5', '#fff'][i % 4]} stroke={INK} strokeWidth={1.5} />
      })}
      </g>
      {cross ? (
        <g>
          <rect x={-half} y={-122} width={half * 2} height={300} fill="#e9c48b" />
          <path d={`M${-half} -122 H${half}`} stroke="#6da850" strokeWidth={8} strokeDasharray="6 5" />
          <ellipse cx={0} cy={14} rx={250} ry={112} fill="#f3d7a6" stroke="#fff" strokeWidth={5} strokeDasharray="14 10" />
          <ellipse cx={0} cy={18} rx={66} ry={28} fill="#8a5a34" stroke="#6b4322" strokeWidth={3} />
          <ellipse cx={-14} cy={10} rx={24} ry={7} fill="#a8734a" />
        </g>
      ) : (
        <g>
      <rect x={-half} y={-72} width={half * 2} height={152} fill="#e9c48b" />
      <path d={`M${-half} -72 H${half}`} stroke="#6da850" strokeWidth={8} strokeDasharray="6 5" />
      <rect x={-half} y={-72} width={half} height={152} fill={SIDE_COLORS[0]} opacity={0.1} />
      <rect x={0} y={-72} width={half} height={152} fill={SIDE_COLORS[1]} opacity={0.12} />
      {/* vũng bùn giữa sân */}
      <ellipse cx={0} cy={8} rx={58} ry={18} fill="#8a5a34" stroke="#6b4322" strokeWidth={3} />
      <ellipse cx={-12} cy={3} rx={22} ry={5} fill="#a8734a" />
      <path d="M0 -72 V80" stroke="#fff" strokeWidth={5} strokeDasharray="12 9" />
        </g>
      )}
    </g>
  )
}
