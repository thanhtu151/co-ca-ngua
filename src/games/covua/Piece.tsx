import { memo } from 'react'

const INK = '#2f1d10'
const BODY = 'M36 79 C41 68 43 60 42 50 H58 C57 60 59 68 64 79 Z'

function Eyes({ x = 50, y, gap = 8.5, r = 4.6, lx, ly, wide }: { x?: number; y: number; gap?: number; r?: number; lx: number; ly: number; wide?: boolean }) {
  const R = wide ? r * 1.35 : r
  return (
    <>
      {(gap ? [-gap, gap] : [0]).map((d) => (
        <g key={d}>
          <circle cx={x + d} cy={y} r={R} fill="#fff" stroke={INK} strokeWidth={1.8} />
          <circle cx={x + d + lx * R * 0.42} cy={y + ly * R * 0.42} r={R * (wide ? 0.4 : 0.56)} fill={INK} />
        </g>
      ))}
    </>
  )
}

/** Hình một quân cờ trong khung 100×100. kind 1..6 = Tốt, Mã, Tượng, Xe, Hậu, Vua; (lx, ly) là hướng mắt nhìn, -1..1 */
export const PieceArt = memo(function PieceArt({ kind, white, lx = 0, ly = 0, scared }: { kind: number; white: boolean; lx?: number; ly?: number; scared?: boolean }) {
  const fill = white ? '#FFF4DC' : '#5B5478'
  const shade = white ? '#EBCF9C' : '#403A58'
  const trim = white ? '#E9A23B' : '#E86F6A'
  const eye = { lx, ly, wide: scared }
  return (
    <svg viewBox="0 0 100 100" className="cv-art" aria-hidden>
      <g fill={fill} stroke={INK} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round">
        {kind === 1 && (
          <>
            <path d={BODY} />
            <circle cx={50} cy={36} r={17} />
            <rect x={35} y={51} width={30} height={7} rx={3.5} fill={trim} strokeWidth={3} />
            <Eyes y={36} gap={7} r={4.3} {...eye} />
          </>
        )}
        {kind === 2 && (
          <>
            <path d="M33 79 C32 64 47 60 47 49 C41 52 36 57 28 56 C20 55 17 47 22 41 L35 24 L36 11 L48 19 C68 21 78 44 69 79 Z" />
            <path d="M52 21 C63 28 68 44 63 62" fill="none" stroke={trim} strokeWidth={6} />
            <path d="M26 47 h.1" strokeWidth={4.5} />
            <Eyes x={42} y={32} gap={0} r={5} {...eye} />
          </>
        )}
        {kind === 3 && (
          <>
            <path d={BODY} />
            <path d="M50 16 C66 27 71 41 63 53 H37 C29 41 34 27 50 16 Z" />
            <circle cx={50} cy={14} r={5} fill={trim} strokeWidth={3} />
            <path d="M54 27 L62 35" stroke={INK} strokeWidth={3.5} fill="none" />
            <rect x={34} y={51} width={32} height={7} rx={3.5} fill={trim} strokeWidth={3} />
            <Eyes y={42} gap={7} r={4.3} {...eye} />
          </>
        )}
        {kind === 4 && (
          <>
            <path d="M33 79 L36 42 H64 L67 79 Z" />
            <path d="M27 42 V18 H38 V27 H45 V18 H55 V27 H62 V18 H73 V42 Z" />
            <path d="M31 37 H69" stroke={trim} strokeWidth={4} fill="none" />
            <Eyes y={56} gap={7.5} r={4.6} {...eye} />
          </>
        )}
        {kind === 5 && (
          <>
            <path d="M33 79 C39 70 38 64 36 56 H64 C62 64 61 70 67 79 Z" />
            <path d="M21 27 L32 57 H68 L79 27 L63 40 L50 18 L37 40 Z" />
            {[[21, 25], [50, 15], [79, 25]].map(([x, y]) => <circle key={x} cx={x} cy={y} r={5} fill={trim} strokeWidth={3} />)}
            <Eyes y={48} gap={8} r={4.8} {...eye} />
            <path d="M34 62 H66" stroke={trim} strokeWidth={4.5} fill="none" />
          </>
        )}
        {kind === 6 && (
          <>
            <path d="M33 79 C39 70 38 64 36 58 H64 C62 64 61 70 67 79 Z" />
            <path d="M50 6 V24 M42 13 H58" stroke={INK} strokeWidth={9} fill="none" />
            <path d="M50 6 V24 M42 13 H58" stroke={trim} strokeWidth={4} fill="none" />
            <path d="M50 30 C44 19 25 21 25 36 C25 46 33 50 35 58 H65 C67 50 75 46 75 36 C75 21 56 19 50 30 Z" />
            <Eyes y={43} gap={8.5} r={5} {...eye} />
            <path d="M34 62 H66" stroke={trim} strokeWidth={4.5} fill="none" />
          </>
        )}
        <rect x={22} y={77} width={56} height={14} rx={7} />
        <path d="M31 86 H69" stroke={shade} strokeWidth={4} fill="none" />
      </g>
    </svg>
  )
})
