// Hình vẽ 6 linh vật Bầu Cua (SVG tự vẽ, không dùng ảnh ngoài)
import type { ReactNode } from 'react'

const INK = '#3a2a14'

function Face({ x, y, s = 1, blush = '#ff8f8f' }: { x: number; y: number; s?: number; blush?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <circle cx={-8} cy={0} r={3.4} fill={INK} />
      <circle cx={8} cy={0} r={3.4} fill={INK} />
      <circle cx={-7} cy={-1.2} r={1.1} fill="#fff" />
      <circle cx={9} cy={-1.2} r={1.1} fill="#fff" />
      <path d="M-4 5 Q0 9 4 5" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
      <ellipse cx={-14} cy={5} rx={4} ry={2.6} fill={blush} opacity={0.7} />
      <ellipse cx={14} cy={5} rx={4} ry={2.6} fill={blush} opacity={0.7} />
    </g>
  )
}

const ART: ReactNode[] = [
  // 0 Bầu
  <g key="bau">
    <path d="M50 18 C50 12 53 8 58 6" fill="none" stroke={INK} strokeWidth={5} strokeLinecap="round" />
    <path d="M53 14 C62 4 76 8 78 14 C70 20 60 19 53 14 Z" fill="#7cc35a" stroke={INK} strokeWidth={3.5} strokeLinejoin="round" />
    <g stroke={INK} strokeWidth={8}>
      <circle cx={50} cy={34} r={15} />
      <circle cx={50} cy={66} r={27} />
    </g>
    <g fill="#a6d96a">
      <circle cx={50} cy={34} r={15} />
      <circle cx={50} cy={66} r={27} />
    </g>
    <path d="M38 52 Q34 62 38 74" fill="none" stroke="#d7f2a8" strokeWidth={5} strokeLinecap="round" />
    <circle cx={44} cy={28} r={3.5} fill="#d7f2a8" />
    <Face x={52} y={66} />
  </g>,
  // 1 Cua
  <g key="cua">
    <g stroke={INK} strokeWidth={4} strokeLinecap="round" fill="none">
      <path d="M24 64 L10 70 M24 72 L12 82 M76 64 L90 70 M76 72 L88 82" />
      <path d="M30 52 Q20 46 20 38 M70 52 Q80 46 80 38" />
      <path d="M43 44 L41 30 M57 44 L59 30" />
    </g>
    <g fill="#f26b4f" stroke={INK} strokeWidth={4} strokeLinejoin="round">
      <path d="M8 34 C6 22 16 16 24 20 L18 30 L28 28 C30 38 20 44 12 42 C10 40 8 37 8 34 Z" />
      <path d="M92 34 C94 22 84 16 76 20 L82 30 L72 28 C70 38 80 44 88 42 C90 40 92 37 92 34 Z" />
      <ellipse cx={50} cy={62} rx={30} ry={21} />
    </g>
    <g fill="#fff" stroke={INK} strokeWidth={3.5}>
      <circle cx={41} cy={28} r={7} />
      <circle cx={59} cy={28} r={7} />
    </g>
    <circle cx={42} cy={29} r={3.2} fill={INK} />
    <circle cx={60} cy={29} r={3.2} fill={INK} />
    <path d="M42 66 Q50 72 58 66" fill="none" stroke={INK} strokeWidth={3} strokeLinecap="round" />
    <ellipse cx={33} cy={64} rx={5} ry={3} fill="#ffb3a3" />
    <ellipse cx={67} cy={64} rx={5} ry={3} fill="#ffb3a3" />
    <path d="M34 52 Q50 46 66 52" fill="none" stroke="#ffb09d" strokeWidth={3.5} strokeLinecap="round" />
  </g>,
  // 2 Tôm
  <g key="tom">
    <path d="M26 30 C10 18 12 8 22 6 M30 26 C24 10 36 4 44 8" fill="none" stroke={INK} strokeWidth={3} strokeLinecap="round" />
    <path d="M44 80 L28 92 L24 78 Z" fill="#ffb27a" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
    <path d="M44 80 L36 96 L48 92 Z" fill="#ffb27a" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
    <path d="M34 34 C74 20 92 64 46 80" fill="none" stroke={INK} strokeWidth={30} strokeLinecap="round" />
    <path d="M34 34 C74 20 92 64 46 80" fill="none" stroke="#ff9a5a" strokeWidth={22} strokeLinecap="round" />
    <g stroke={INK} strokeWidth={3} strokeLinecap="round" fill="none">
      <path d="M56 32 L52 46 M66 40 L58 50 M71 52 L60 56 M68 64 L58 62 M60 73 L54 66" />
    </g>
    <path d="M44 44 L36 54 M50 50 L44 60 M54 58 L50 66" stroke={INK} strokeWidth={3} strokeLinecap="round" />
    <circle cx={32} cy={33} r={15} fill="#ff9a5a" stroke={INK} strokeWidth={4} />
    <circle cx={29} cy={30} r={3.4} fill={INK} />
    <circle cx={30} cy={28.8} r={1.1} fill="#fff" />
    <path d="M24 38 Q28 41 32 38" fill="none" stroke={INK} strokeWidth={2.5} strokeLinecap="round" />
    <ellipse cx={38} cy={38} rx={4} ry={2.5} fill="#ff6f6f" opacity={0.6} />
  </g>,
  // 3 Cá
  <g key="ca">
    <path d="M72 52 L94 34 L90 52 L94 70 Z" fill="#8fd0f5" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
    <path d="M36 34 Q48 14 64 32 Z" fill="#8fd0f5" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
    <ellipse cx={46} cy={54} rx={32} ry={23} fill="#5bb8e8" stroke={INK} strokeWidth={4} />
    <g fill="none" stroke="#bfe6fb" strokeWidth={3} strokeLinecap="round">
      <path d="M52 44 q5 5 0 10 M62 46 q5 5 0 10 M57 56 q5 5 0 10" />
    </g>
    <circle cx={30} cy={48} r={8} fill="#fff" stroke={INK} strokeWidth={3} />
    <circle cx={29} cy={48} r={4} fill={INK} />
    <circle cx={30.5} cy={46.5} r={1.3} fill="#fff" />
    <path d="M18 60 Q24 65 30 60" fill="none" stroke={INK} strokeWidth={2.8} strokeLinecap="round" />
    <ellipse cx={38} cy={61} rx={4.5} ry={2.6} fill="#ff8f8f" opacity={0.6} />
    <circle cx={12} cy={30} r={4} fill="#e8f6ff" stroke={INK} strokeWidth={2.5} />
    <circle cx={18} cy={20} r={2.6} fill="#e8f6ff" stroke={INK} strokeWidth={2} />
  </g>,
  // 4 Gà
  <g key="ga">
    <g stroke={INK} strokeWidth={4} strokeLinecap="round">
      <path d="M46 84 L44 94 M58 84 L60 94" />
    </g>
    <path d="M74 58 C88 46 92 30 84 22 C84 36 78 44 72 48 Z" fill="#3fa36b" stroke={INK} strokeWidth={3.5} strokeLinejoin="round" />
    <path d="M76 62 C94 58 98 42 94 36 C90 48 82 52 74 54 Z" fill="#e2483d" stroke={INK} strokeWidth={3.5} strokeLinejoin="round" />
    <path d="M38 24 C36 14 44 12 46 18 C48 10 56 10 56 18 C60 12 68 16 62 26 Z" fill="#e2483d" stroke={INK} strokeWidth={3.5} strokeLinejoin="round" />
    <circle cx={52} cy={58} r={27} fill="#fff4cf" stroke={INK} strokeWidth={4} />
    <path d="M28 44 L16 50 L29 54 Z" fill="#f5a524" stroke={INK} strokeWidth={3.5} strokeLinejoin="round" />
    <path d="M30 56 C28 64 34 66 36 60" fill="#e2483d" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
    <path d="M52 66 C60 74 72 70 72 60" fill="#ffe08a" stroke={INK} strokeWidth={3.5} strokeLinecap="round" />
    <circle cx={42} cy={44} r={3.4} fill={INK} />
    <circle cx={43} cy={42.8} r={1.1} fill="#fff" />
    <ellipse cx={46} cy={53} rx={4.5} ry={2.6} fill="#ff8f8f" opacity={0.7} />
  </g>,
  // 5 Nai
  <g key="nai">
    <g fill="none" stroke="#7a4a22" strokeWidth={5} strokeLinecap="round">
      <path d="M38 30 L28 10 M32 18 L20 16 M30 14 L34 4" />
      <path d="M62 30 L72 10 M68 18 L80 16 M70 14 L66 4" />
    </g>
    <g fill="#c98a4b" stroke={INK} strokeWidth={3.5} strokeLinejoin="round">
      <path d="M30 44 C16 42 10 32 14 28 C22 28 30 34 34 40 Z" />
      <path d="M70 44 C84 42 90 32 86 28 C78 28 70 34 66 40 Z" />
    </g>
    <path d="M18 31 C24 32 28 36 30 39 M82 31 C76 32 72 36 70 39" fill="none" stroke="#f4c9a0" strokeWidth={3} strokeLinecap="round" />
    <path d="M50 28 C70 28 76 46 72 62 C68 80 58 90 50 90 C42 90 32 80 28 62 C24 46 30 28 50 28 Z" fill="#c98a4b" stroke={INK} strokeWidth={4} />
    <ellipse cx={50} cy={76} rx={14} ry={11} fill="#f4dcc0" stroke={INK} strokeWidth={3} />
    <ellipse cx={50} cy={71} rx={5} ry={3.6} fill={INK} />
    <path d="M46 80 Q50 83 54 80" fill="none" stroke={INK} strokeWidth={2.5} strokeLinecap="round" />
    <circle cx={41} cy={52} r={3.6} fill={INK} />
    <circle cx={59} cy={52} r={3.6} fill={INK} />
    <circle cx={42} cy={50.8} r={1.2} fill="#fff" />
    <circle cx={60} cy={50.8} r={1.2} fill="#fff" />
    <ellipse cx={34} cy={62} rx={4.5} ry={2.8} fill="#ff8f8f" opacity={0.7} />
    <ellipse cx={66} cy={62} rx={4.5} ry={2.8} fill="#ff8f8f" opacity={0.7} />
    <circle cx={50} cy={38} r={2.5} fill="#f4dcc0" />
    <circle cx={44} cy={34} r={1.8} fill="#f4dcc0" />
    <circle cx={56} cy={34} r={1.8} fill="#f4dcc0" />
  </g>,
]

export function SymArt({ k, size = 64, className }: { k: number; size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={`bc-art ${className ?? ''}`} aria-hidden>
      {ART[k] ?? null}
    </svg>
  )
}
