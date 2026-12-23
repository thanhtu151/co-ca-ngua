// Cảnh động quanh và giữa bàn cờ: biển, thuyền, cá heo, khinh khí cầu, xe chạy, chim bay. Chuyển động nằm ở life.css.
import { memo, type ReactNode } from 'react'

const INK = '#3a2a14'
const S = { stroke: INK, strokeWidth: 1.4, strokeLinejoin: 'round', strokeLinecap: 'round' } as const

const cloud = (x: number, y: number, k: number, d: number) => (
  <g key={x} transform={`translate(${x} ${y}) scale(${k})`}>
    <path className="tl-cloud" style={{ animationDelay: `${d}s` }} d="M-34 8Q-46 6 -42 -5Q-38 -14 -26 -11Q-22 -25 -6 -23Q6 -29 16 -16Q32 -19 36 -5Q44 6 31 8Z" fill="#fff" opacity={0.9} />
  </g>
)
const ripple = (x: number, y: number, d: number) => (
  <path key={x + ',' + y} className="tl-ripple" style={{ animationDelay: `${d}s` }} transform={`translate(${x} ${y})`} d="M-18 0q6 -6 12 0t12 0t12 0" fill="none" stroke="#fff" strokeWidth={2.4} strokeLinecap="round" />
)

/** Bốn góc trống quanh bàn cờ */
export const Sea = memo(function Sea() {
  return (
    <g pointerEvents="none">
      <g className="tl-sun">
        <circle cx={392} cy={22} r={40} fill="#FFE58A" opacity={0.45} />
        <circle cx={392} cy={22} r={27} fill="#FFD54A" />
      </g>
      <g className="tl-moon">
        <path d="M398 -4A26 26 0 1 1 368 34A23 23 0 0 0 398 -4Z" fill="#FFF3C4" />
        {[[-440, -30], [-300, -36], [-210, 18], [-420, 118], [210, -30], [300, 62], [445, 110], [250, 14], [-140, -30], [340, 140]].map(([x, y], i) => (
          <path key={i} className="tl-star" style={{ animationDelay: `${(i * 0.37) % 2}s` }} transform={`translate(${x} ${y})`} d="M0 -5L1.4 -1.4L5 0L1.4 1.4L0 5L-1.4 1.4L-5 0L-1.4 -1.4Z" fill="#FFF3C4" />
        ))}
      </g>
      {cloud(-215, 20, 0.95, 0)}
      {cloud(262, 60, 0.75, -9)}
      {cloud(-430, 160, 0.6, -5)}
      {[[-410, 400, 0], [-300, 470, 1.1], [-200, 545, 0.5], [-440, 520, 1.9], [420, 400, 0.7], [320, 455, 1.6], [220, 560, 0.2], [440, 545, 2.2], [350, 200, 1.3]].map(([x, y, d]) => ripple(x, y, d))}
      {/* khinh khí cầu */}
      <g transform="translate(-352 62)">
        <g className="tl-balloon">
          <path d="M-8 34L-5 45M8 34L5 45" stroke={INK} strokeWidth={1.4} />
          <path d="M0 -36C30 -36 34 0 8 34H-8C-34 0 -30 -36 0 -36Z" fill="#E2483D" {...S} />
          <path d="M0 -36C12 -36 14 4 4 34H-4C-14 4 -12 -36 0 -36Z" fill="#FFD54A" />
          <path d="M-7 45H7L5 55H-5Z" fill="#A8743A" {...S} />
        </g>
      </g>
      {/* thuyền buồm */}
      <g transform="translate(-345 520)">
        <g className="tl-sail">
          <g className="tl-rock">
            <path d="M-30 0H34Q28 18 12 18H-12Q-26 18 -30 0Z" fill="#8A4B22" {...S} />
            <path d="M0 -2V-62Q-30 -40 -26 -6Z" fill="#F59E2B" {...S} />
            <path d="M5 -2V-52Q28 -32 27 -6Z" fill="#E2483D" {...S} />
            <path d="M0 -62L13 -58L0 -53" fill="#FFD54A" {...S} />
          </g>
          <path d="M-42 18q8 -7 16 0t16 0t16 0t16 0t16 0" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" />
        </g>
      </g>
      {/* cá heo nhảy */}
      <g transform="translate(330 520)">
        <g className="tl-dolphin">
          <path d="M-30 6Q-18 -20 10 -15Q22 -14 32 -4Q22 -3 17 1Q2 -3 -14 8L-20 20L-25 10L-38 11Z" fill="#4F9BD9" {...S} />
          <path d="M17 0Q4 -3 -12 7Q4 5 17 0Z" fill="#DDF1FC" />
          <path d="M-1 -15L-4 -26L9 -15Z" fill="#4F9BD9" {...S} />
          <circle cx={19} cy={-7} r={1.8} fill={INK} />
        </g>
        <ellipse className="tl-splash" cx={-46} cy={26} rx={20} ry={6} fill="none" stroke="#fff" strokeWidth={3} />
        <ellipse className="tl-splash late" cx={56} cy={26} rx={20} ry={6} fill="none" stroke="#fff" strokeWidth={3} />
      </g>
      {/* pháo hoa đêm cao điểm */}
      <g className="tl-fires">
        {[[-250, 70, '#FFD54A', 0], [-420, 60, '#FF8A7A', 1.3], [250, 70, '#8FE3FF', 0.7], [330, 130, '#FFA6D8', 2]].map(([x, y, c, d]) => (
          <g key={x} transform={`translate(${x} ${y})`}>
            <g className="tl-fire" style={{ animationDelay: `${d}s` }}>
              {Array.from({ length: 12 }, (_, i) => (
                <path key={i} d="M0 -14V-34" transform={`rotate(${i * 30})`} stroke={String(c)} strokeWidth={4} strokeLinecap="round" />
              ))}
            </g>
          </g>
        ))}
      </g>
    </g>
  )
})

const rider = (
  <g>
    <circle cx={-8} cy={-3.5} r={4.5} fill="#333" />
    <circle cx={9} cy={-3.5} r={4.5} fill="#333" />
    <path d="M-11 -7H3L8 -15H11L10 -6L5 -4H-6Z" fill="#E2483D" {...S} />
    <path d="M-3 -8Q-4 -18 1 -19L8 -14" fill="none" stroke="#2D9CDB" strokeWidth={5} strokeLinecap="round" />
    <circle cx={1} cy={-23} r={4} fill="#FFD9B0" />
    <path d="M-7 -24L1 -31L9 -24Z" fill="#F1D9A0" {...S} />
    <rect x={-14} y={-15} width={8} height={8} rx={1} fill="#C98B4A" {...S} />
  </g>
)
const coach = (
  <g>
    <rect x={-18} y={-21} width={36} height={17} rx={5} fill="#FFFAF0" {...S} />
    <path d="M-18 -10H18V-7Q18 -4 14 -4H-14Q-18 -4 -18 -7Z" fill="#2FA05A" />
    <path d="M-14 -18H-6V-12H-14ZM-4 -18H4V-12H-4ZM7 -18H14L15 -12H7Z" fill="#7CC7E8" />
    <circle cx={-9} cy={-3.5} r={4} fill="#333" />
    <circle cx={10} cy={-3.5} r={4} fill="#333" />
  </g>
)
/** Xe chạy vòng quanh con đường trong bàn; quay mặt theo hướng đi */
const car = (body: ReactNode, secs: number, delay: number) => (
  <g className="tl-drive" style={{ animationDuration: `${secs}s`, animationDelay: `${delay}s` }}>
    <g className="tl-turn" style={{ animationDuration: `${secs}s`, animationDelay: `${delay}s` }}>
      <ellipse rx={15} ry={4} fill="rgba(40,30,5,.2)" />
      <g className="tl-buzz">{body}</g>
    </g>
  </g>
)

/** Người, vật và xe cộ đi lại giữa bàn cờ */
export const Life = memo(function Life({ calm }: { calm: boolean }) {
  return (
    <g pointerEvents="none">
      {/* ghe trên sông */}
      <g transform={calm ? 'translate(-60 322)' : undefined}>
        {!calm && <animateMotion dur="34s" repeatCount="indefinite" path="M-205 286Q-160 274 -118 298T10 342T62 366" keyPoints="0;1;0" keyTimes="0;0.5;1" calcMode="linear" />}
        <g className="tl-rock">
          <path d="M-20 -3Q0 5 20 -3Q15 7 0 7T-20 -3Z" fill="#8A5A2B" {...S} />
          <path d="M-7 -1Q-8 -10 -2 -11Q4 -10 3 0Z" fill="#8A5CD1" {...S} />
          <circle cx={-2} cy={-14} r={3.6} fill="#FFD9B0" />
          <path d="M-9 -15L-2 -21L5 -15Z" fill="#F1D9A0" {...S} />
          <path className="tl-oar" d="M3 -8L15 9" stroke="#C98B4A" strokeWidth={2.4} strokeLinecap="round" />
        </g>
      </g>
      {/* trâu gặm cỏ */}
      <g transform="translate(-64 252)">
        <ellipse cx={0} cy={1} rx={20} ry={5} fill="rgba(30,40,5,.2)" />
        <path className="tl-tail" d="M-17 -15Q-24 -10 -22 -2" fill="none" stroke="#5B5560" strokeWidth={2.4} strokeLinecap="round" />
        <path d="M-17 -8Q-17 -20 -4 -20Q12 -20 13 -9L11 0H7L6 -6H-9L-10 0H-14Z" fill="#77707E" {...S} />
        <g className="tl-graze">
          <path d="M9 -17Q20 -22 23 -12L19 -4Q12 -3 9 -10Z" fill="#77707E" {...S} />
          <path d="M12 -18Q10 -27 17 -27M18 -18Q24 -24 28 -20" fill="none" stroke="#F1E4C4" strokeWidth={2.6} strokeLinecap="round" />
          <circle cx={17} cy={-13} r={1.3} fill={INK} />
        </g>
      </g>
      {/* nông dân cấy lúa */}
      {[[134, 262, 0], [168, 246, 0.8]].map(([x, y, d]) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <g className="tl-farm" style={{ animationDelay: `${d}s` }}>
            <path d="M-5 0Q-6 -13 0 -14T5 0Z" fill="#B5643C" {...S} />
            <circle cy={-17} r={3.6} fill="#FFD9B0" />
            <path d="M-8 -18L0 -25L8 -18Z" fill="#F1D9A0" {...S} />
          </g>
        </g>
      ))}
      {car(rider, 30, 0)}
      {car(coach, 44, -19)}
      {car(<g transform="scale(.95)">{rider}</g>, 26, -12)}
      {/* đàn cò */}
      <g className="tl-birds">
        {[[0, 0], [-26, 13], [-30, -12], [-54, 24]].map(([x, y], i) => (
          <g key={i} transform={`translate(${x} ${y})`}>
            <path className="tl-wing" style={{ animationDelay: `${-i * 0.13}s` }} d="M-13 -5Q-6 -9 0 0Q6 -9 13 -5Q6 -4 0 3Q-6 -4 -13 -5Z" fill="#fff" stroke="#6B7F8C" strokeWidth={1} />
          </g>
        ))}
      </g>
    </g>
  )
})
