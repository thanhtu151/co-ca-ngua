// Hình vẽ SVG tự vẽ cho "Ma Sói Công Sở": mặt nhân viên, biểu tượng vai, ma nhỏ, trăng sao
import { HeadArt } from '../../look/Head'
import { lookOf } from '../../look/look'
import type { Role } from './logic'
import { HAIRS, INK, SEAT_TINTS, SKINS } from './look'

const SW = 3.2

function Hair({ k, c }: { k: number; c: string }) {
  const st = { fill: c, stroke: INK, strokeWidth: SW, strokeLinejoin: 'round' as const }
  switch (k) {
    case 0: // tóc ngắn dựng
      return <path {...st} d="M-29 -6 C-32 -30 -14 -40 0 -38 C14 -40 32 -30 29 -6 L24 -16 L18 -10 L12 -20 L4 -12 L-4 -21 L-12 -12 L-18 -20 L-23 -11 Z" />
    case 1: // tóc dài mái bằng
      return (
        <g>
          <path {...st} d="M-31 -8 C-34 -34 -14 -40 0 -40 C14 -40 34 -34 31 -8 L33 26 L22 26 L24 -12 L-24 -12 L-22 26 L-33 26 Z" />
        </g>
      )
    case 2: // mũ lưỡi trai
      return (
        <g>
          <path {...st} d="M-29 -10 C-28 -34 28 -34 29 -10 Z" fill="#5b8ed6" />
          <path {...st} d="M-6 -12 C10 -16 30 -14 40 -8 L28 -6 Z" fill="#5b8ed6" />
          <circle cx={0} cy={-31} r={3.5} fill={INK} />
        </g>
      )
    case 3: // búi tóc
      return (
        <g>
          <circle {...st} cx={0} cy={-38} r={11} />
          <path {...st} d="M-29 -4 C-32 -30 -12 -36 0 -36 C12 -36 32 -30 29 -4 C22 -16 10 -22 0 -18 C-10 -22 -22 -16 -29 -4 Z" />
        </g>
      )
    case 4: // tóc xoăn
      return (
        <path {...st} d="M-30 -2 C-40 -8 -36 -22 -28 -24 C-30 -36 -16 -42 -8 -36 C-4 -44 10 -44 12 -36 C22 -42 34 -32 28 -24 C38 -20 38 -6 30 -2 C26 -14 14 -20 0 -18 C-14 -20 -26 -14 -30 -2 Z" />
      )
    case 5: // rẽ ngôi lệch
      return <path {...st} d="M-29 -4 C-32 -32 -10 -38 4 -38 C22 -38 32 -26 29 -4 C24 -14 16 -22 -2 -22 C-12 -18 -22 -14 -29 -4 Z" />
    case 6: // đuôi ngựa
      return (
        <g>
          <path {...st} d="M24 -24 C42 -24 46 0 36 16 C34 4 30 -6 22 -10 Z" />
          <path {...st} d="M-29 -4 C-32 -32 -12 -38 0 -38 C14 -38 32 -30 29 -4 C20 -18 6 -24 -6 -20 C-16 -18 -24 -12 -29 -4 Z" />
          <circle cx={26} cy={-20} r={3.6} fill="#ff7aa2" stroke={INK} strokeWidth={2} />
        </g>
      )
    case 7: // mũ len
      return (
        <g>
          <path {...st} d="M-30 -8 C-30 -40 30 -40 30 -8 Z" fill="#e2577a" />
          <rect {...st} x={-32} y={-14} width={64} height={10} rx={5} fill="#ffd0dc" />
          <circle {...st} cx={0} cy={-40} r={6} fill="#ffd0dc" />
        </g>
      )
    case 8: // tóc bob
      return <path {...st} d="M-32 14 C-38 -20 -22 -40 0 -40 C22 -40 38 -20 32 14 L24 14 C26 0 24 -12 16 -18 C6 -12 -10 -12 -20 -18 C-26 -10 -26 0 -24 14 Z" />
    default: // tóc vuốt
      return <path {...st} d="M-28 -6 C-30 -22 -22 -30 -12 -32 L-6 -46 L2 -34 L10 -46 L14 -32 C26 -30 32 -20 28 -6 C20 -18 10 -22 0 -22 C-10 -22 -20 -18 -28 -6 Z" />
  }
}

/** Mặt nhân viên văn phòng (ghế 0..9) */
export function Face({ seat, size = 56, dead, wolfy }: { seat: number; size?: number; dead?: boolean; wolfy?: boolean }) {
  const k = ((seat % 10) + 10) % 10
  const look = lookOf(seat)
  const skin = SKINS[k]
  const hair = HAIRS[k]
  const shirt = SEAT_TINTS[k]
  const glasses = k === 0 || k === 8 || k === 5
  return (
    <svg className="ms-face" viewBox="-50 -52 100 104" width={size} height={size} aria-hidden>
      {/* áo + cà vạt / cổ áo */}
      <path d="M-34 52 C-34 30 -20 22 0 22 C20 22 34 30 34 52 Z" fill={shirt} stroke={INK} strokeWidth={SW} />
      <path d="M-10 23 L0 34 L10 23" fill="#fff" stroke={INK} strokeWidth={2.4} strokeLinejoin="round" />
      {k % 2 === 0
        ? <path d="M0 33 L-4 40 L0 52 L4 40 Z" fill={wolfy ? '#d64f5c' : '#3b4a8a'} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        : <circle cx={0} cy={40} r={2.6} fill={INK} />}
      {k === 6 && <path d="M-22 24 C-26 34 -24 44 -18 52" fill="none" stroke="#6b4b2a" strokeWidth={2.4} />}
      {/* tai sói nhỏ (chỉ đồng bọn mới thấy) */}
      {wolfy && (
        <g fill="#9aa0b4" stroke={INK} strokeWidth={SW} strokeLinejoin="round">
          <path d="M-26 -18 L-34 -48 L-10 -32 Z" />
          <path d="M26 -18 L34 -48 L10 -32 Z" />
        </g>
      )}
      {look ? (
        <>
          <HeadArt look={look} accent={shirt} mood={dead ? 'dizzy' : 'ok'} />
          {wolfy && <path d="M-7 14 l3 8 l3 -8 M1 14 l3 8 l3 -8" fill="#fff" stroke={INK} strokeWidth={2} strokeLinejoin="round" />}
        </>
      ) : (
        <>
          {/* tai + đầu */}
          <circle cx={-29} cy={0} r={6} fill={skin} stroke={INK} strokeWidth={SW} />
          <circle cx={29} cy={0} r={6} fill={skin} stroke={INK} strokeWidth={SW} />
          <ellipse cx={0} cy={-2} rx={29} ry={28} fill={skin} stroke={INK} strokeWidth={SW} />
          <Hair k={k} c={hair} />
          {/* mắt */}
          {dead ? (
            <g stroke={INK} strokeWidth={2.8} strokeLinecap="round">
              <path d="M-15 -2 l7 7 M-8 -2 l-7 7 M8 -2 l7 7 M15 -2 l-7 7" />
            </g>
          ) : (
            <g className="ms-eyes">
              <circle cx={-11} cy={2} r={3.8} fill={INK} />
              <circle cx={11} cy={2} r={3.8} fill={INK} />
              <circle cx={-9.8} cy={0.6} r={1.2} fill="#fff" />
              <circle cx={12.2} cy={0.6} r={1.2} fill="#fff" />
            </g>
          )}
          {glasses && (
            <g fill="none" stroke={INK} strokeWidth={2.2}>
              <circle cx={-11} cy={2} r={8} />
              <circle cx={11} cy={2} r={8} />
              <path d="M-3 2 h6" />
            </g>
          )}
          <g fill="#ff8fa3" opacity={0.55}>
            <ellipse cx={-19} cy={12} rx={5} ry={3} />
            <ellipse cx={19} cy={12} rx={5} ry={3} />
          </g>
          {dead
            ? <path d="M-6 16 q6 -4 12 0" fill="none" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
            : wolfy
              ? <path d="M-8 13 q4 5 8 0 q4 5 8 0 M-5 14 l1.5 4 l1.5 -3 M3 14 l1.5 4 l1.5 -3" fill="#fff" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
              : <path d="M-6 13 q6 6 12 0" fill="none" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />}
        </>
      )}
    </svg>
  )
}

/** Biểu tượng vai */
export function RoleIcon({ role, size = 48 }: { role: Role; size?: number }) {
  let body
  switch (role) {
    case 'wolf':
      body = (
        <g stroke={INK} strokeWidth={SW} strokeLinejoin="round">
          <path d="M-30 -10 L-34 -42 L-10 -26 Z M30 -10 L34 -42 L10 -26 Z" fill="#8d93aa" />
          <path d="M-26 -18 L-29 -34 L-15 -24 Z M26 -18 L29 -34 L15 -24 Z" fill="#ffb3c1" stroke="none" />
          <path d="M-32 4 C-34 -26 34 -26 32 4 C30 24 14 34 0 34 C-14 34 -30 24 -32 4 Z" fill="#a6abbf" />
          <path d="M-14 12 C-14 0 14 0 14 12 C14 24 -14 24 -14 12 Z" fill="#eef0f6" />
          <ellipse cx={0} cy={6} rx={5} ry={3.6} fill={INK} />
          <circle cx={-12} cy={-6} r={3.6} fill={INK} stroke="none" />
          <circle cx={12} cy={-6} r={3.6} fill={INK} stroke="none" />
          <path d="M-6 16 q6 5 12 0" fill="none" strokeWidth={2.4} />
          <path d="M0 34 L-6 44 L0 50 L6 44 Z" fill="#d64f5c" strokeWidth={2.4} />
        </g>
      )
      break
    case 'seer':
      body = (
        <g stroke={INK} strokeWidth={SW} strokeLinejoin="round">
          <rect x={-30} y={-28} width={44} height={56} rx={6} fill="#fffaf0" transform="rotate(-8)" />
          <path d="M-22 -12 h26 M-22 -2 h22 M-22 8 h16" stroke="#b9a9d8" strokeWidth={3} strokeLinecap="round" transform="rotate(-8)" />
          <circle cx={10} cy={4} r={18} fill="#e6dcfa" fillOpacity={0.85} />
          <path d="M23 17 L38 34" strokeWidth={7} strokeLinecap="round" />
          <path d="M3 -4 q4 -6 10 -4" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" />
          <path d="M28 -30 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3 Z" fill="#ffd34d" strokeWidth={2} />
        </g>
      )
      break
    case 'guard':
      body = (
        <g stroke={INK} strokeWidth={SW} strokeLinejoin="round">
          <path d="M0 -40 L32 -28 C32 6 20 28 0 40 C-20 28 -32 6 -32 -28 Z" fill="#7fb2e8" />
          <path d="M0 -30 L23 -21 C23 2 14 20 0 30 Z" fill="#a9d4ff" stroke="none" />
          <path d="M0 -14 l5 10 l11 1 l-8 7 l3 11 l-11 -6 l-11 6 l3 -11 l-8 -7 l11 -1 Z" fill="#ffd34d" strokeWidth={2.4} />
        </g>
      )
      break
    case 'witch':
      body = (
        <g stroke={INK} strokeWidth={SW} strokeLinejoin="round">
          <rect x={-8} y={-42} width={16} height={8} rx={3} fill="#b07a4a" />
          <path d="M-7 -34 L-7 -18 C-26 -10 -30 8 -26 20 C-22 34 22 34 26 20 C30 8 26 -10 7 -18 L7 -34 Z" fill="#fffaf0" />
          <path d="M-27 8 C-14 2 -4 14 8 8 C16 4 22 6 27 8 C28 18 24 30 0 31 C-24 30 -28 18 -27 8 Z" fill="#6fd08c" />
          <circle cx={-8} cy={16} r={3.4} fill="#c8f5d4" strokeWidth={2} />
          <circle cx={6} cy={22} r={2.4} fill="#c8f5d4" strokeWidth={2} />
          <circle cx={14} cy={-30} r={4} fill="#c8f5d4" strokeWidth={2} />
          <circle cx={22} cy={-42} r={3} fill="#c8f5d4" strokeWidth={2} />
        </g>
      )
      break
    default:
      body = (
        <g stroke={INK} strokeWidth={SW} strokeLinejoin="round">
          <path d="M-12 -40 c-6 8 6 10 0 18 M2 -42 c-6 8 6 10 0 18" fill="none" stroke="#c9b79a" strokeWidth={3} strokeLinecap="round" />
          <path d="M-28 -16 L24 -16 L20 30 C20 36 -24 36 -24 30 Z" fill="#ffcf8a" />
          <path d="M24 -6 C40 -6 40 18 22 18" fill="none" strokeWidth={5} />
          <path d="M24 -6 C40 -6 40 18 22 18" fill="none" stroke="#ffcf8a" strokeWidth={1.5} />
          <ellipse cx={-2} cy={-16} rx={26} ry={5} fill="#7a4a2a" />
          <path d="M-12 8 q3 -3 6 0 M4 8 q3 -3 6 0" fill="none" strokeWidth={2.4} strokeLinecap="round" />
          <path d="M-6 16 q4 4 8 0" fill="none" strokeWidth={2.4} strokeLinecap="round" />
        </g>
      )
  }
  return (
    <svg className="ms-ricon" viewBox="-50 -50 100 100" width={size} height={size} aria-hidden>
      {body}
    </svg>
  )
}

export function Ghost({ size = 28 }: { size?: number }) {
  return (
    <svg className="ms-ghost" viewBox="-20 -24 40 48" width={size} height={size} aria-hidden>
      <path d="M-15 20 L-15 -6 C-15 -26 15 -26 15 -6 L15 20 L10 15 L5 20 L0 15 L-5 20 L-10 15 Z" fill="#fff" stroke={INK} strokeWidth={2.6} strokeLinejoin="round" />
      <circle cx={-5} cy={-6} r={2.4} fill={INK} />
      <circle cx={5} cy={-6} r={2.4} fill={INK} />
      <ellipse cx={0} cy={3} rx={3} ry={3.6} fill={INK} />
    </svg>
  )
}

/** Thẻ mini cho ô người chơi (khi đặt phiếu) */
export function MiniFace({ seat, size = 20 }: { seat: number; size?: number }) {
  return (
    <span className="ms-mini" style={{ background: SEAT_TINTS[seat % 10] }}>
      <Face seat={seat} size={size} />
    </span>
  )
}

/** Cảnh nền: trăng sao (đêm) hoặc mặt trời mây (ngày) + toà nhà văn phòng */
export function Scene({ dark }: { dark: boolean }) {
  const stars = [[8, 12], [18, 30], [30, 8], [44, 22], [58, 10], [70, 28], [84, 14], [92, 34], [12, 48], [64, 44], [38, 40], [78, 52]]
  return (
    <svg className="ms-scene" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      {dark && stars.map(([x, y], i) => (
        <circle key={i} className="ms-twinkle" cx={x} cy={y} r={i % 3 === 0 ? 0.55 : 0.35} fill="#fff6d0" style={{ animationDelay: `${(i % 5) * 0.6}s` }} />
      ))}
    </svg>
  )
}

export function Sky({ dark }: { dark: boolean }) {
  return dark ? (
    <svg className="ms-orb" viewBox="-30 -30 60 60" width={64} height={64} aria-hidden>
      <circle r={22} fill="#fff4c2" stroke={INK} strokeWidth={2.6} />
      <circle cx={10} cy={-8} r={20} fill="#3a2f78" />
      <circle cx={-8} cy={6} r={3} fill="#f1e3a6" />
      <circle cx={-12} cy={-6} r={2} fill="#f1e3a6" />
    </svg>
  ) : (
    <svg className="ms-orb ms-sun" viewBox="-30 -30 60 60" width={64} height={64} aria-hidden>
      <g stroke={INK} strokeWidth={2.4} strokeLinecap="round">
        {Array.from({ length: 8 }, (_, i) => (
          <path key={i} d="M0 -27 V-21" transform={`rotate(${i * 45})`} stroke="#f39a2b" strokeWidth={3.4} />
        ))}
      </g>
      <circle r={17} fill="#ffd34d" stroke={INK} strokeWidth={2.6} />
      <circle cx={-6} cy={-2} r={2} fill={INK} />
      <circle cx={6} cy={-2} r={2} fill={INK} />
      <path d="M-5 5 q5 5 10 0" fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" />
    </svg>
  )
}

export function Skyline() {
  // các toà nhà văn phòng (cửa sổ sáng đèn ban đêm)
  const blds = [
    { x: 0, w: 14, h: 30 }, { x: 13, w: 10, h: 44 }, { x: 22, w: 16, h: 24 }, { x: 37, w: 12, h: 52 },
    { x: 48, w: 15, h: 34 }, { x: 62, w: 11, h: 46 }, { x: 72, w: 16, h: 28 }, { x: 87, w: 13, h: 40 },
  ]
  return (
    <svg className="ms-skyline" viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden>
      {blds.map((b, i) => (
        <g key={i}>
          <rect x={b.x} y={60 - b.h} width={b.w} height={b.h + 2} className="ms-bld" />
          {Array.from({ length: Math.floor((b.h - 6) / 7) }, (_, r) =>
            Array.from({ length: Math.floor((b.w - 3) / 4) }, (_, c) => (
              <rect key={`${r}-${c}`} x={b.x + 2 + c * 4} y={60 - b.h + 4 + r * 7} width={2} height={3}
                className={(r * 7 + c * 3 + i) % 4 === 0 ? 'ms-win ms-win-on' : 'ms-win'} />
            )),
          )}
        </g>
      ))}
    </svg>
  )
}

export function Ballot() {
  return (
    <svg className="ms-ballot" viewBox="-30 -30 60 60" width={60} height={60} aria-hidden>
      <g stroke={INK} strokeWidth={2.6} strokeLinejoin="round">
        <rect x={-10} y={-26} width={20} height={24} rx={2} fill="#fff" transform="rotate(8)" />
        <path d="M-5 -16 h10 M-5 -10 h7" stroke="#d64f5c" strokeWidth={2.4} strokeLinecap="round" transform="rotate(8)" />
        <rect x={-22} y={-6} width={44} height={30} rx={5} fill="#ffcf8a" />
        <rect x={-12} y={-8} width={24} height={5} rx={2} fill={INK} />
        <path d="M-8 10 q8 6 16 0" fill="none" strokeLinecap="round" />
      </g>
    </svg>
  )
}

export function Trophy() {
  return (
    <svg className="ms-trophy" viewBox="-30 -30 60 60" width={60} height={60} aria-hidden>
      <g stroke={INK} strokeWidth={2.6} strokeLinejoin="round">
        <path d="M-14 -22 C-26 -22 -26 -4 -10 -2 M14 -22 C26 -22 26 -4 10 -2" fill="none" />
        <path d="M-15 -24 H15 V-8 C15 4 -15 4 -15 -8 Z" fill="#ffd34d" />
        <rect x={-4} y={2} width={8} height={10} fill="#f6c23e" />
        <rect x={-13} y={12} width={26} height={8} rx={3} fill="#c98a1a" />
        <path d="M0 -18 l2.5 5 l5.5 .6 l-4 3.8 l1 5.4 l-5 -2.6 l-5 2.6 l1 -5.4 l-4 -3.8 l5.5 -.6 Z" fill="#fff" strokeWidth={1.6} />
      </g>
    </svg>
  )
}
