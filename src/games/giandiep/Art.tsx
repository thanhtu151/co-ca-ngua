// Hình SVG cho "Ai Là Gián Điệp": linh vật mượn từ Vẽ Vời Đoán Ý, đội thêm mũ thám tử hoặc đồ nghề gián điệp
import { FROG, lookOf } from '../../look/look'
import { Critter } from '../vedoan/Critter'

const INK = '#33261d'

export function Suspect({ seat, size, look }: { seat: number; size: number; look?: 'spy' | 'town' }) {
  const chosen = lookOf(seat)
  const frog = chosen ? chosen.char === FROG : seat === 2
  return (
    <span className="gd-suspect" style={{ width: size, height: size }}>
      <Critter seat={seat} size={size} bare={!!look} />
      {look && (
        <svg viewBox="-52 -62 104 106" width={size} height={size} aria-hidden>
          {look === 'spy' ? (
            <g stroke={INK} strokeWidth={3} strokeLinejoin="round">
              <path d="M-26 -26 C-24 -58 -8 -54 0 -50 C8 -54 24 -58 26 -26 Z" fill="#4a4e69" />
              <path d="M-27 -34 H27 V-26 H-27 Z" fill="#d8323c" />
              <path d="M-46 -24 C-30 -34 30 -34 46 -24 C30 -16 -30 -16 -46 -24 Z" fill="#4a4e69" />
              <path d="M-26 -5 H-3 V3 C-3 12 -24 12 -26 3 Z M26 -5 H3 V3 C3 12 24 12 26 3 Z M-3 -2 H3" fill="#22223b" />
              <path d="M-20 0 l6 -3 M9 0 l6 -3" stroke="#fff" strokeWidth={2} strokeLinecap="round" />
            </g>
          ) : (
            <g stroke={INK} strokeWidth={3} strokeLinejoin="round" transform={frog ? 'translate(0 -30)' : undefined /* mắt ếch ở trên đỉnh đầu */}>
              <path d="M-27 -24 C-26 -56 26 -56 27 -24 Z" fill="#c98b4a" />
              <path d="M0 -48 V-24 M-14 -45 C-18 -38 -18 -30 -17 -24 M14 -45 C18 -38 18 -30 17 -24" fill="none" stroke="#8a5a2b" strokeWidth={2} />
              <path d="M-27 -24 C-44 -22 -46 -14 -42 -12 C-32 -20 32 -20 42 -12 C46 -14 44 -22 27 -24 Z" fill="#e0a865" />
              <circle cx={0} cy={-50} r={4} fill="#d8323c" />
            </g>
          )}
        </svg>
      )}
    </span>
  )
}

export function Lens({ size = 40 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden className="gd-lens">
      <path d="M29 29 L43 43" stroke={INK} strokeWidth={9} strokeLinecap="round" />
      <path d="M31 31 L42 42" stroke="#c98b4a" strokeWidth={4} strokeLinecap="round" />
      <circle cx={19} cy={19} r={14} fill="#d9f1f7" stroke={INK} strokeWidth={4} />
      <path d="M11 17 q2 -7 9 -8" fill="none" stroke="#fff" strokeWidth={3.5} strokeLinecap="round" />
    </svg>
  )
}
