// Cảnh động ở giữa bàn cờ: ghe, trâu, nông dân, xe chạy, chim bay, mây, khinh khí cầu. Chuyển động nằm ở life.css.
import { memo, type ReactNode } from 'react'

const INK = '#3a2a14'
const S = { stroke: INK, strokeWidth: 1.4, strokeLinejoin: 'round', strokeLinecap: 'round' } as const

const cloud = (x: number, y: number, k: number, d: number) => (
  <g key={x} transform={`translate(${x} ${y}) scale(${k})`}>
    <path className="tl-cloud" style={{ animationDelay: `${d}s` }} d="M-34 8Q-46 6 -42 -5Q-38 -14 -26 -11Q-22 -25 -6 -23Q6 -29 16 -16Q32 -19 36 -5Q44 6 31 8Z" fill="#fff" opacity={0.9} />
  </g>
)
/** Trên trời: mây, khinh khí cầu, pháo hoa ở các vòng cao điểm */
export const Sky = memo(function Sky() {
  return (
    <g>
      {cloud(-120, 180, 0.8, 0)}
      {cloud(110, 165, 0.65, -9)}
      {/* khinh khí cầu */}
      <g transform="translate(262 200)">
        <g className="tl-balloon">
          <path d="M-8 34L-5 45M8 34L5 45" stroke={INK} strokeWidth={1.4} />
          <path d="M0 -36C30 -36 34 0 8 34H-8C-34 0 -30 -36 0 -36Z" fill="#E2483D" {...S} />
          <path d="M0 -36C12 -36 14 4 4 34H-4C-14 4 -12 -36 0 -36Z" fill="#FFD54A" />
          <path d="M-7 45H7L5 55H-5Z" fill="#A8743A" {...S} />
        </g>
      </g>
      <g className="tl-fires">
        {[[-260, 200, '#FFD54A', 0], [-60, 180, '#FF8A7A', 1.3], [150, 210, '#8FE3FF', 0.7], [300, 330, '#FFA6D8', 2]].map(([x, y, c, d]) => (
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
export const Life = memo(function Life({ calm, rural }: { calm: boolean; rural: boolean }) {
  return (
    <g>
      {/* ghe trên sông */}
      <g transform={calm ? 'translate(-120 385)' : undefined}>
        {!calm && <animateMotion dur="34s" repeatCount="indefinite" path="M-300 312Q-225 318 -170 356T-20 392T60 450" keyPoints="0;1;0" keyTimes="0;0.5;1" calcMode="linear" />}
        <g className="tl-rock">
          <path d="M-20 -3Q0 5 20 -3Q15 7 0 7T-20 -3Z" fill="#8A5A2B" {...S} />
          <path d="M-7 -1Q-8 -10 -2 -11Q4 -10 3 0Z" fill="#8A5CD1" {...S} />
          <circle cx={-2} cy={-14} r={3.6} fill="#FFD9B0" />
          <path d="M-9 -15L-2 -21L5 -15Z" fill="#F1D9A0" {...S} />
          <path className="tl-oar" d="M3 -8L15 9" stroke="#C98B4A" strokeWidth={2.4} strokeLinecap="round" />
        </g>
      </g>
      {rural && (
        <>
      {/* trâu gặm cỏ */}
      <g transform="translate(60 215)">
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
      {[[204, 302, 0], [238, 286, 0.8]].map(([x, y, d]) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <g className="tl-farm" style={{ animationDelay: `${d}s` }}>
            <path d="M-5 0Q-6 -13 0 -14T5 0Z" fill="#B5643C" {...S} />
            <circle cy={-17} r={3.6} fill="#FFD9B0" />
            <path d="M-8 -18L0 -25L8 -18Z" fill="#F1D9A0" {...S} />
          </g>
        </g>
      ))}
        </>
      )}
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

const ROAD = 'M-295 150H295Q325 150 325 180V420Q325 450 295 450H-295Q-325 450 -325 420V180Q-325 150 -295 150Z'
/** Giữa bản đồ Sài Gòn: sông, cao ốc sáng đèn, công viên */
export const City = memo(function City() {
  const tower = (x: number, y: number, w: number, h: number, c: string, cap?: ReactNode) => (
    <g key={x} transform={`translate(${x} ${y})`}>
      <ellipse cx={w / 2 + 5} cy={1} rx={w / 2 + 7} ry={5} fill="rgba(30,40,5,.2)" />
      <rect y={-h} width={w} height={h} rx={2} fill={c} {...S} />
      <rect x={w * 0.66} y={-h + 1} width={w * 0.34 - 1} height={h - 2} fill="rgba(30,30,60,.16)" />
      {cap && <g transform={`translate(${w / 2} ${-h})`}>{cap}</g>}
      {Array.from({ length: Math.floor((h - 8) / 12) }, (_, r) =>
        [0.16, 0.42, 0.7].map((k, j) => (
          <rect key={r + '-' + j} className={(r * 3 + j + x) % 4 === 0 ? 'tl-lamp' : undefined} style={{ animationDelay: `${-((r * 5 + j * 3) % 7)}s` }} x={w * k} y={-h + 7 + r * 12} width={w * 0.17} height={6} fill="#FFE9A0" />
        )),
      )}
    </g>
  )
  const bush = (x: number, y: number) => (
    <g key={x + ',' + y} transform={`translate(${x} ${y})`}>
      <path d="M-2 0V-10H2V0Z" fill="#8A5A2B" />
      <g className="tl-tree">
        <circle cy={-17} r={11} fill="#4FAE5B" />
      </g>
    </g>
  )
  return (
    <g>
      <path d="M-376 262Q-290 240 -215 300T-50 350T160 500H50Q10 425 -80 412T-260 368T-376 345Z" fill="#6CB8DA" stroke="#3E8FB2" strokeWidth={2} />
      <path d="M-350 300Q-270 292 -200 338M-120 368Q0 385 80 470" className="tl-river" stroke="#fff" strokeWidth={3} opacity={0.6} fill="none" strokeLinecap="round" />
      <path d={ROAD} fill="none" stroke="#7D838C" strokeWidth={24} />
      <path d={ROAD} fill="none" stroke="#9BA1AA" strokeWidth={19} />
      <path d={ROAD} fill="none" stroke="#fff" strokeWidth={2} strokeDasharray="9 11" />
      {tower(-270, 262, 30, 62, '#F2B37A')}
      {tower(-234, 268, 34, 82, '#8FB7D9')}
      {tower(-60, 272, 32, 60, '#F4D58D')}
      {tower(-22, 278, 36, 92, '#A9A5DB', <path d="M-10 0L0 -22L10 0Z" fill="#E2483D" {...S} />)}
      {tower(150, 262, 30, 70, '#E8A0A0')}
      {tower(186, 268, 38, 96, '#8FD0C4', <path d="M0 0V-24" stroke={INK} strokeWidth={2.4} />)}
      {tower(232, 272, 30, 58, '#F2B37A')}
      {tower(150, 420, 40, 44, '#F4D58D', <path d="M-24 0L0 -16L24 0Z" fill="#C9603F" {...S} />)}
      {tower(206, 424, 34, 66, '#8FB7D9')}
      {[[-190, 250], [-170, 262], [80, 270], [100, 262], [270, 416], [252, 426], [-290, 424], [-262, 430], [-150, 430], [352, 300], [-354, 200], [90, 330], [112, 340]].map(([x, y]) => bush(x, y))}
    </g>
  )
})

/** Giữa bản đồ Vũ Trụ: hành tinh, sao nhấp nháy, tên lửa và đĩa bay */
export const Space = memo(function Space() {
  return (
    <g>
      <rect x={-376} y={100} width={752} height={400} fill="#231C54" />
      <ellipse cx={-120} cy={230} rx={260} ry={90} fill="#5B3FA8" opacity={0.35} />
      <ellipse cx={170} cy={400} rx={250} ry={80} fill="#2F6FB5" opacity={0.28} />
      {Array.from({ length: 46 }, (_, i) => (
        <circle key={i} className="tl-star" style={{ animationDelay: `${-(i % 9) * 0.4}s` }} cx={((i * 157) % 730) - 365} cy={110 + ((i * 89) % 380)} r={1 + (i % 3) * 0.7} fill="#FFF3C4" />
      ))}
      <circle cx={0} cy={300} r={46} fill="#FFB52E" />
      <circle cx={0} cy={300} r={60} fill="#FFB52E" opacity={0.25} className="tl-lamp" />
      {[[110, 55, '#8C9BB0', 9, 16], [190, 95, '#4FA3E0', 14, 26], [275, 140, '#E2623D', 12, 40]].map(([rx, ry, c, r, secs]) => (
        <g key={rx}>
          <ellipse cx={0} cy={300} rx={Number(rx)} ry={Number(ry)} fill="none" stroke="#fff" strokeOpacity={0.22} strokeWidth={1.6} strokeDasharray="4 8" />
          <g transform={`translate(0 300) scale(1 ${Number(ry) / Number(rx)})`}>
            <g className="tl-orbit" style={{ animationDuration: secs + 's' }}>
              <g transform={`translate(${rx} 0)`}>
                <g className="tl-orbit back" style={{ animationDuration: secs + 's' }}>
                  <ellipse rx={Number(r)} ry={(Number(r) * Number(rx)) / Number(ry)} fill={String(c)} stroke={INK} strokeWidth={1.4} />
                </g>
              </g>
            </g>
          </g>
        </g>
      ))}
      <g transform="translate(-290 190)">
        <g className="tl-balloon">
          <circle r={30} fill="#E8B36B" {...S} />
          <path d="M-28 -8Q0 2 28 -8M-29 6Q0 16 29 6" stroke="#C98B4A" strokeWidth={5} fill="none" />
          <ellipse rx={50} ry={11} fill="none" stroke="#F4DDA8" strokeWidth={6} transform="rotate(-16)" />
          <path d="M-28 -10A30 30 0 0 1 28 -10Q0 4 -28 -10Z" fill="#E8B36B" />
        </g>
      </g>
      <g className="tl-birds">
        <g transform="rotate(68) scale(1.1)">
          <path className="tl-buzz" d="M-6 18Q0 44 6 18Z" fill="#FFB52E" />
          <path d="M-9 18Q-14 -12 0 -32Q14 -12 9 18Z" fill="#fff" {...S} />
          <path d="M-7 -14Q0 -36 7 -14Z" fill="#E2483D" />
          <path d="M-9 6L-19 22L-8 18M9 6L19 22L8 18" fill="#E2483D" {...S} />
          <circle cy={-4} r={4.5} fill="#7CC7E8" {...S} />
        </g>
      </g>
      <g transform="translate(290 420)">
        <g className="tl-balloon">
          <path d="M-14 -6Q0 -30 14 -6Z" fill="#9FE3F5" {...S} />
          <circle cy={-13} r={5} fill="#6CC56C" />
          <ellipse rx={34} ry={10} fill="#C9CFDA" {...S} />
          {[-18, 0, 18].map((x) => (
            <circle key={x} className="tl-lamp" cx={x} cy={2} r={3} fill="#FFD54A" />
          ))}
        </g>
      </g>
    </g>
  )
})
