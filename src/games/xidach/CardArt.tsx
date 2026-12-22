// Vẽ lá bài tây: nút (pip) theo đúng cách xếp thật để nặn từ cạnh còn đoán được, bài tây J Q K có khung viền
import type { ReactNode } from 'react'
import { RANKS, isRed, rankOf, suitOf } from './logic'
import { CH, CW, PIPS, isFace } from './pips'

const SUIT_PATH = [
  // bích, chuồn, rô, cơ: vẽ quanh gốc 0,0, cao chừng 20
  'M0 -10 C3 -5 10 -1 9 4 C8 8 3 8 1.2 5 C1.4 7 2.4 9 4 10 L-4 10 C-2.4 9 -1.4 7 -1.2 5 C-3 8 -8 8 -9 4 C-10 -1 -3 -5 0 -10Z',
  'M0 -10 A4.6 4.6 0 0 1 4 -3 A4.7 4.7 0 1 1 1.4 4.4 C1.6 7 2.6 9 4.2 10 L-4.2 10 C-2.6 9 -1.6 7 -1.4 4.4 A4.7 4.7 0 1 1 -4 -3 A4.6 4.6 0 0 1 0 -10Z',
  'M0 -10.5 L7.4 0 L0 10.5 L-7.4 0Z',
  'M0 9.5 C-4 4 -10 1 -9.4 -4 C-8.6 -9.4 -2 -9.4 0 -4.4 C2 -9.4 8.6 -9.4 9.4 -4 C10 1 4 4 0 9.5Z',
]
const INK = '#26201a'
const RED = '#cf2f26'

function Pip({ suit, x, y, k = 1, flip }: { suit: number; x: number; y: number; k?: number; flip?: boolean }) {
  return <path d={SUIT_PATH[suit]} transform={`translate(${x} ${y}) scale(${flip ? -k : k})`} fill={suit >= 2 ? RED : INK} />
}

/** Nửa trên của bài tây: J là lính nón dấu, Q là hoàng hậu khăn vấn, K là vua có râu */
function Court({ rank, suit }: { rank: number; suit: number }) {
  const main = suit >= 2 ? '#d8433a' : '#2c4a7c'
  const soft = suit >= 2 ? '#ffd9a8' : '#cfe0f5'
  const gold = '#f2b632'
  return (
    <g stroke={INK} strokeWidth={1.3} strokeLinejoin="round">
      <path d="M24 71 C26 54 38 50 50 50 C62 50 74 54 76 71Z" fill={main} />
      <path d="M43 50 L50 62 L57 50Z" fill={soft} />
      <path d="M50 62 V71" />
      <circle cx={34} cy={63} r={3} fill={gold} />
      <circle cx={66} cy={63} r={3} fill={gold} />
      <ellipse cx={50} cy={40} rx={11} ry={12} fill="#ffe3c4" />
      {rank === 10 && (
        <>
          <path d="M32 35 L50 19 L68 35 C58 39 42 39 32 35Z" fill={gold} />
          <path d="M50 19 C47 15 53 13 50 9" fill="none" stroke={main} strokeWidth={3} />
          <path d="M70 30 V71" stroke={INK} strokeWidth={2.4} />
          <path d="M70 21 L74 31 L66 31Z" fill="#e8e8ea" />
        </>
      )}
      {rank === 11 && (
        <>
          <path d="M36 42 C30 24 40 20 50 20 C60 20 70 24 64 42 C64 34 58 31 50 31 C42 31 36 34 36 42Z" fill={INK} />
          <path d="M34 30 C36 18 64 18 66 30 C60 25 40 25 34 30Z" fill={main} />
          <circle cx={50} cy={22} r={2.6} fill={gold} />
          <circle cx={39} cy={45} r={1.7} fill={gold} />
          <circle cx={61} cy={45} r={1.7} fill={gold} />
        </>
      )}
      {rank === 12 && (
        <>
          <path d="M37 32 L35 18 L43 25 L50 14 L57 25 L65 18 L63 32Z" fill={gold} />
          <circle cx={50} cy={25} r={2.4} fill={main} />
          <path d="M40 45 C42 60 58 60 60 45 C56 48 44 48 40 45Z" fill="#6b5846" />
        </>
      )}
      <circle cx={46} cy={39} r={1.3} fill={INK} stroke="none" />
      <circle cx={54} cy={39} r={1.3} fill={INK} stroke="none" />
      <path d={rank === 12 ? 'M47.5 47 H52.5' : 'M46.5 45 Q50 48 53.5 45'} fill="none" strokeWidth={1.4} />
      {rank === 11 && <path d="M42.5 42.5 h.1 M57.4 42.5 h.1" stroke="#f29a8c" strokeWidth={4} strokeLinecap="round" />}
    </g>
  )
}

/** bare: giấu số ở góc (ngón tay che lúc đang nặn) */
export function CardFace({ card, bare }: { card: number; bare?: boolean }) {
  const rank = rankOf(card)
  const suit = suitOf(card)
  const color = isRed(card) ? RED : INK
  const corner = (
    <g>
      <text x={10.5} y={18} textAnchor="middle" fontSize={rank === 9 ? 15 : 17} fontWeight={800} letterSpacing={rank === 9 ? -1.5 : 0} fill={color} fontFamily="'Be Vietnam Pro', system-ui, sans-serif">{RANKS[rank]}</text>
      <Pip suit={suit} x={10.5} y={27} k={0.58} />
    </g>
  )
  let body: ReactNode
  if (isFace(rank)) {
    const half = (
      <g>
        <Court rank={rank} suit={suit} />
        <Pip suit={suit} x={28} y={29} k={0.78} />
      </g>
    )
    body = (
      <g>
        <rect x={19} y={16} width={62} height={108} rx={3} fill="#fffaf0" stroke={isRed(card) ? RED : '#2c4a7c'} strokeWidth={1.8} />
        {half}
        <g transform="rotate(180 50 70)">{half}</g>
        <path d="M19 70 H81" stroke={INK} strokeWidth={1} />
      </g>
    )
  } else body = PIPS[rank].map(([x, y], i) => <Pip key={i} suit={suit} x={x * CW} y={y * CH} k={rank === 0 ? 2.5 : 0.98} flip={y > 0.5} />)
  return (
    <svg className="xd-svg" viewBox={`0 0 ${CW} ${CH}`} aria-hidden>
      <rect x={0.8} y={0.8} width={98.4} height={138.4} rx={8} fill="#fffef9" stroke="#3a2a14" strokeWidth={1.6} />
      {body}
      {!bare && corner}
      {!bare && <g transform="rotate(180 50 70)">{corner}</g>}
    </svg>
  )
}

export function CardBack({ blank }: { blank?: boolean }) {
  return (
    <svg className="xd-svg" viewBox={`0 0 ${CW} ${CH}`} aria-hidden>
      <rect x={0.8} y={0.8} width={98.4} height={138.4} rx={8} fill="#fffef9" stroke="#3a2a14" strokeWidth={1.6} />
      {blank ? null : (
        <>
          <rect x={7} y={7} width={86} height={126} rx={5} fill="#c8322b" />
          <rect x={11} y={11} width={78} height={118} rx={3} fill="none" stroke="#ffd76a" strokeWidth={1.4} />
          {Array.from({ length: 24 }, (_, i) => {
            const x = 22 + (i % 4) * 18.7
            const y = 24 + Math.floor(i / 4) * 18.4
            return <path key={i} d={`M${x} ${y - 6.5} L${x + 6.5} ${y} L${x} ${y + 6.5} L${x - 6.5} ${y}Z`} fill={(i + Math.floor(i / 4)) % 2 ? '#a92620' : '#de574c'} />
          })}
          <circle cx={50} cy={70} r={17} fill="#ffd76a" stroke="#3a2a14" strokeWidth={1.6} />
          <path d="M50 58 C53 63 60 64 60 70 C60 76 53 77 50 82 C47 77 40 76 40 70 C40 64 47 63 50 58Z" fill="#c8322b" />
          <circle cx={50} cy={70} r={3.4} fill="#ffd76a" />
        </>
      )}
    </svg>
  )
}
