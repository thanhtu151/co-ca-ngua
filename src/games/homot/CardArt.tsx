// Hình vẽ lá của game bài đổi hệ bằng SVG thuần (không ảnh, không font ngoài).
import { memo } from 'react'
import { parseCard, SUIT_INFO, type Suit } from './logic'

const INK = '#3a2a14'
const CREAM = '#FFF8E6'
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"

/** Biểu tượng hệ, vẽ trong hộp 40x40 tâm (0,0) */
export function SuitIcon({ suit, size = 40, x = 0, y = 0 }: { suit: Suit; size?: number; x?: number; y?: number }) {
  const k = size / 40
  const c = SUIT_INFO[suit]
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`} stroke={INK} strokeWidth={1.6} strokeLinejoin="round">
      {suit === 'mai' && (
        <>
          {[0, 72, 144, 216, 288].map((a) => (
            <circle key={a} cx={0} cy={-10} r={8.5} fill={c.color} transform={`rotate(${a})`} />
          ))}
          <circle r={6} fill="#F07F1A" />
          {[0, 60, 120, 180, 240, 300].map((a) => (
            <circle key={a} cx={0} cy={-3.2} r={1.1} fill={INK} stroke="none" transform={`rotate(${a})`} />
          ))}
        </>
      )}
      {suit === 'dao' && (
        <>
          {[0, 72, 144, 216, 288].map((a) => (
            <path key={a} transform={`rotate(${a})`} fill={c.color}
              d="M0 -2 C -9 -6 -10 -15 -5 -18 L 0 -15 L 5 -18 C 10 -15 9 -6 0 -2 Z" />
          ))}
          <circle r={4.5} fill="#FFD3E1" />
          <circle r={1.8} fill="#9E2754" stroke="none" />
        </>
      )}
      {suit === 'truc' && (
        <>
          <rect x={-5} y={-18} width={10} height={36} rx={4} fill={c.color} />
          <path d="M-5 -6 H5 M-5 6 H5" fill="none" />
          <path d="M5 -6 C 12 -12 17 -12 19 -15 C 15 -6 10 -5 5 -6 Z" fill="#6ACB9B" />
          <path d="M-5 6 C -12 0 -16 1 -19 -2 C -15 7 -10 8 -5 6 Z" fill="#6ACB9B" />
        </>
      )}
      {suit === 'sen' && (
        <>
          <path d="M0 14 C -14 12 -19 2 -18 -6 C -10 -4 -5 4 0 14 Z" fill="#9C8FEA" />
          <path d="M0 14 C 14 12 19 2 18 -6 C 10 -4 5 4 0 14 Z" fill="#9C8FEA" />
          <path d="M0 14 C -10 6 -10 -6 -6 -14 C -1 -8 2 2 0 14 Z" fill={c.color} />
          <path d="M0 14 C 10 6 10 -6 6 -14 C 1 -8 -2 2 0 14 Z" fill={c.color} />
          <path d="M0 14 C -4 4 -4 -8 0 -18 C 4 -8 4 4 0 14 Z" fill="#B7ADF5" />
        </>
      )}
    </g>
  )
}

/** Ký hiệu cho lá hành động, hộp ~40x40 tâm (0,0) */
function ActionGlyph({ rank, color, size = 40 }: { rank: string; color: string; size?: number }) {
  const k = size / 40
  return (
    <g transform={`scale(${k})`} stroke={INK} strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round">
      {rank === 'skip' && (
        <>
          <circle r={14} fill="#fff" stroke={INK} strokeWidth={7.5} />
          <circle r={14} fill="none" stroke={color} strokeWidth={4} />
          <path d="M-9.5 9.5 L9.5 -9.5" stroke={INK} strokeWidth={7.5} />
          <path d="M-9.5 9.5 L9.5 -9.5" stroke={color} strokeWidth={4} />
        </>
      )}
      {rank === 'rev' && (
        <>
          <path d="M-14 -2 A 12 12 0 0 1 8 -11 L 8 -16 L 16 -7 L 6 -3 L 7 -7 A 8 8 0 0 0 -8 -2 Z" fill={color} />
          <path d="M14 2 A 12 12 0 0 1 -8 11 L -8 16 L -16 7 L -6 3 L -7 7 A 8 8 0 0 0 8 2 Z" fill={color} />
        </>
      )}
      {rank === 'd2' && (
        <text y={11} textAnchor="middle" fontFamily={FONT} fontWeight={900} fontSize={30} fill={color} stroke={INK}
          strokeWidth={2.2} paintOrder="stroke">+2</text>
      )}
    </g>
  )
}

const label = (rank: string) => (rank === 'skip' ? '⊘' : rank === 'rev' ? '⇄' : rank === 'd2' ? '+2' : rank)

function WildArt({ rank, uid }: { rank: string; uid: string }) {
  return (
    <g>
      {/* Dải 4 màu Tết */}
      <defs>
        <radialGradient id={`gl${uid}`} cx="50%" cy="45%" r="60%">
          <stop offset="0%" stopColor="#FFF3C9" />
          <stop offset="100%" stopColor="#FFD98A" />
        </radialGradient>
      </defs>
      <rect x={5} y={5} width={50} height={80} rx={6} fill={`url(#gl${uid})`} />
      {(['mai', 'dao', 'truc', 'sen'] as Suit[]).map((s, i) => (
        <rect key={s} x={5 + i * 12.5} y={5} width={12.5} height={9} fill={SUIT_INFO[s].color} />
      ))}
      {(['sen', 'truc', 'dao', 'mai'] as Suit[]).map((s, i) => (
        <rect key={s} x={5 + i * 12.5} y={76} width={12.5} height={9} fill={SUIT_INFO[s].color} />
      ))}
      <rect x={5} y={5} width={50} height={80} rx={6} fill="none" stroke={INK} strokeWidth={1.4} />
      {rank === 'lixi' ? (
        <g transform="translate(30 45)" stroke={INK} strokeWidth={1.6} strokeLinejoin="round">
          {/* Bao lì xì */}
          <rect x={-13} y={-18} width={26} height={34} rx={3} fill="#D7322A" />
          <path d="M-13 -15 L0 -4 L13 -15" fill="#B4241D" />
          <circle cy={2} r={7} fill="#F6C23E" />
          <text y={5.5} textAnchor="middle" fontFamily={FONT} fontWeight={900} fontSize={9} fill="#B4241D" stroke="none">$</text>
          <path d="M-9 11 H9" stroke="#F6C23E" strokeWidth={1.4} />
        </g>
      ) : (
        <g transform="translate(30 42)" stroke={INK} strokeWidth={1.4} strokeLinejoin="round">
          {/* Dây pháo */}
          <path d="M0 -20 C 4 -15 -4 -10 0 -5 C 4 0 -4 5 0 8" fill="none" />
          {[-16, -8, 0].map((y, i) => (
            <g key={y}>
              <rect x={i % 2 ? 1 : -13} y={y} width={12} height={5.5} rx={2} fill="#E0362C" transform={`rotate(${i % 2 ? 12 : -12} 0 ${y})`} />
            </g>
          ))}
          <path d="M-2 -22 l2 -5 l2 5 l5 -2 l-3 5 l4 3 h-6 z" fill="#FFC531" />
          <text y={22} textAnchor="middle" fontFamily={FONT} fontWeight={900} fontSize={13} fill="#fff" stroke={INK}
            strokeWidth={2.4} paintOrder="stroke">+4</text>
        </g>
      )}
      <text x={30} y={73} textAnchor="middle" fontFamily={FONT} fontWeight={900} fontSize={7.5} fill={INK}>
        {rank === 'lixi' ? 'LÌ XÌ' : 'PHÁO'}
      </text>
    </g>
  )
}

/** Mặt lá bài, viewBox 60x90 */
export const CardFace = memo(function CardFace({ id, chosen }: { id: string; chosen?: Suit | '' }) {
  const c = parseCard(id)
  const uid = id.replace(/[^a-z0-9]/gi, '')
  if (!c.suit) {
    return (
      <svg viewBox="0 0 60 90" className="hm-svg" role="img" aria-label={id}>
        <rect x={1.5} y={1.5} width={57} height={87} rx={8} fill={CREAM} stroke={INK} strokeWidth={3} />
        <WildArt rank={c.rank} uid={uid} />
        {chosen && <circle cx={50} cy={20} r={6} fill={SUIT_INFO[chosen].color} stroke={INK} strokeWidth={1.6} />}
      </svg>
    )
  }
  const info = SUIT_INFO[c.suit]
  const isNum = /^\d$/.test(c.rank)
  const corner = label(c.rank)
  return (
    <svg viewBox="0 0 60 90" className="hm-svg" role="img" aria-label={id}>
      <rect x={1.5} y={1.5} width={57} height={87} rx={8} fill={CREAM} stroke={INK} strokeWidth={3} />
      <rect x={5} y={5} width={50} height={80} rx={6} fill={info.soft} stroke={info.color} strokeWidth={3} />
      <rect x={5} y={5} width={50} height={13} rx={6} fill={info.color} />
      <rect x={5} y={72} width={50} height={13} rx={6} fill={info.color} />
      <text x={10} y={15.5} fontFamily={FONT} fontWeight={900} fontSize={10} fill="#fff" stroke={INK} strokeWidth={1.8} paintOrder="stroke">{corner}</text>
      <text x={50} y={82.5} textAnchor="end" fontFamily={FONT} fontWeight={900} fontSize={10} fill="#fff" stroke={INK} strokeWidth={1.8} paintOrder="stroke">{corner}</text>
      <SuitIcon suit={c.suit} size={11} x={47} y={11.5} />
      <SuitIcon suit={c.suit} size={11} x={13} y={78.5} />
      {isNum ? (
        <>
          <g opacity={0.3}><SuitIcon suit={c.suit} size={46} x={30} y={45} /></g>
          <text x={30} y={57} textAnchor="middle" fontFamily={FONT} fontWeight={900} fontSize={34} fill={info.color}
            stroke={INK} strokeWidth={3} paintOrder="stroke">{c.rank}</text>
          {(c.rank === '6' || c.rank === '9') && <rect x={22} y={61} width={16} height={2.4} rx={1} fill={INK} />}
        </>
      ) : (
        <>
          <g opacity={0.22}><SuitIcon suit={c.suit} size={44} x={30} y={45} /></g>
          <g transform="translate(30 45)"><ActionGlyph rank={c.rank} color={info.color} size={36} /></g>
        </>
      )}
    </svg>
  )
})

/** Mặt sau lá bài */
export const CardBack = memo(function CardBack() {
  return (
    <svg viewBox="0 0 60 90" className="hm-svg" aria-hidden>
      <rect x={1.5} y={1.5} width={57} height={87} rx={8} fill="#A8281F" stroke={INK} strokeWidth={3} />
      <rect x={6} y={6} width={48} height={78} rx={5} fill="none" stroke="#F6C23E" strokeWidth={1.4} strokeDasharray="3 2.5" />
      {[0, 1, 2, 3].map((i) => (
        <circle key={i} cx={i % 2 ? 48 : 12} cy={i < 2 ? 12 : 78} r={2.6} fill="#F6C23E" />
      ))}
      <g transform="translate(30 39)" stroke={INK} strokeWidth={1.4}>
        <circle r={17} fill="#F6C23E" />
        <circle r={13} fill="#C8352B" />
        {[0, 72, 144, 216, 288].map((a) => (
          <circle key={a} cx={0} cy={-6} r={4.4} fill="#FFD95A" transform={`rotate(${a})`} />
        ))}
        <circle r={3} fill="#F07F1A" />
      </g>
      <text textAnchor="middle" fontFamily={FONT} fontWeight={900} fontSize={6} fill="#FFE3A0">
        <tspan x={30} y={66}>CHIẾC LÁ</tspan>
        <tspan x={30} y={74}>CUỐI CÙNG</tspan>
      </text>
    </svg>
  )
})
