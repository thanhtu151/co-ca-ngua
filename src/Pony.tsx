import { HeadArt } from './look/Head'
import { lookOf } from './look/look'
import { COLORS } from './theme'

/** Mặt ngựa con dễ thương, vẽ quanh gốc toạ độ, cao ~0.8 đơn vị */
export function PonyFace({ seat, dizzy = false, blinkDelay = 0 }: { seat: number; dizzy?: boolean; blinkDelay?: number }) {
  const c = COLORS[seat]
  return (
    <g className="pony">
      {/* tai */}
      <path d="M-0.19,-0.17 L-0.27,-0.42 L-0.05,-0.27 Z" fill="#fff" stroke={c.dark} strokeWidth={0.025} strokeLinejoin="round" />
      <path d="M0.19,-0.17 L0.27,-0.42 L0.05,-0.27 Z" fill="#fff" stroke={c.dark} strokeWidth={0.025} strokeLinejoin="round" />
      <path d="M-0.18,-0.22 L-0.23,-0.36 L-0.1,-0.27 Z" fill="#FFC2CC" />
      <path d="M0.18,-0.22 L0.23,-0.36 L0.1,-0.27 Z" fill="#FFC2CC" />
      {/* đầu */}
      <ellipse cx={0} cy={-0.02} rx={0.23} ry={0.25} fill="#fff" stroke={c.dark} strokeWidth={0.025} />
      {/* bờm */}
      <path d="M-0.12,-0.24 Q-0.06,-0.4 0.02,-0.3 Q0.08,-0.42 0.13,-0.24 Q0.03,-0.17 -0.12,-0.24 Z" fill={c.main} stroke={c.dark} strokeWidth={0.02} />
      {/* mõm */}
      <ellipse cx={0} cy={0.13} rx={0.17} ry={0.11} fill={c.soft} stroke={c.dark} strokeWidth={0.02} />
      <ellipse cx={-0.055} cy={0.12} rx={0.02} ry={0.026} fill={c.dark} />
      <ellipse cx={0.055} cy={0.12} rx={0.02} ry={0.026} fill={c.dark} />
      <path d="M-0.05,0.19 Q0,0.22 0.05,0.19" fill="none" stroke={c.dark} strokeWidth={0.02} strokeLinecap="round" />
      {/* má hồng */}
      <circle cx={-0.15} cy={0.04} r={0.035} fill="#FF8FA3" opacity={0.55} />
      <circle cx={0.15} cy={0.04} r={0.035} fill="#FF8FA3" opacity={0.55} />
      {/* mắt */}
      {dizzy ? (
        <g stroke="#2b1d0e" strokeWidth={0.025} strokeLinecap="round">
          <path d="M-0.13,-0.08 l0.06,0.06 M-0.07,-0.08 l-0.06,0.06" />
          <path d="M0.07,-0.08 l0.06,0.06 M0.13,-0.08 l-0.06,0.06" />
        </g>
      ) : (
        <g className="eyes" style={{ animationDelay: `${blinkDelay}s` }}>
          <circle cx={-0.095} cy={-0.05} r={0.042} fill="#2b1d0e" />
          <circle cx={0.095} cy={-0.05} r={0.042} fill="#2b1d0e" />
          <circle cx={-0.08} cy={-0.065} r={0.014} fill="#fff" />
          <circle cx={0.11} cy={-0.065} r={0.014} fill="#fff" />
        </g>
      )}
    </g>
  )
}

/** Quân cờ: đế tròn màu + mặt ngựa */
export function Token({ seat, size = 1, dizzy, blinkDelay }: { seat: number; size?: number; dizzy?: boolean; blinkDelay?: number }) {
  const c = COLORS[seat]
  const look = lookOf(seat)
  return (
    <g transform={`scale(${size})`}>
      <ellipse cx={0.04} cy={0.42} rx={0.4} ry={0.13} fill="rgba(0,0,0,.28)" />
      <path d="M-0.43,0 L-0.43,0.12 A0.43,0.43 0 0 0 0.43,0.12 L0.43,0 Z" fill={c.dark} />
      <circle r={0.43} fill={c.main} stroke={c.dark} strokeWidth={0.05} />
      <ellipse cx={-0.12} cy={-0.2} rx={0.18} ry={0.09} fill="#fff" opacity={0.35} transform="rotate(-30 -0.12 -0.2)" />
      <g transform="translate(0,0.05) scale(0.92)">
        {look ? (
          <g className="pony" transform="scale(.0125)">
            <HeadArt look={look} accent={c.main} mood={dizzy ? 'dizzy' : 'ok'} />
          </g>
        ) : (
          <PonyFace seat={seat} dizzy={dizzy} blinkDelay={blinkDelay} />
        )}
      </g>
    </g>
  )
}

export function PonyBadge({ seat, size = 64 }: { seat: number; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-0.5 -0.5 1 1" aria-hidden>
      <Token seat={seat} />
    </svg>
  )
}
