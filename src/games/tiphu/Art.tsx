// Tranh vẽ riêng của "Tỉ Phú Xuyên Việt": địa danh, nhà cửa, quân cờ. Gốc toạ độ là chân vật, y âm là lên cao.
import { HeadArt } from '../../look/Head'
import { lookOf } from '../../look/look'
import { memo, type ReactNode } from 'react'
import type { Pt } from './geo'
import { worldOf } from './map'

/** Độ chéo khi vẽ nhà */
const CX = 50
const CY = 30
const pts = (list: Pt[]) => list.map((p) => p.map((v) => Math.round(v * 10) / 10).join(',')).join(' ')

const INK = '#3a2a14'
export const SEAT_COLORS = ['#F59E2B', '#E2483D', '#2FA05A', '#8A5CD1', '#2D9CDB', '#E86FB0']
export const SEAT_DARK = ['#B56A0C', '#A32A21', '#1C6E3B', '#5C35A0', '#1A6A9C', '#AE3D7D']

/** Khối hộp nhìn chéo, chân ở (0,0), bề ngang w tính theo ô bàn */
function Box({ w, h, left, right, top, y = 0 }: { w: number; h: number; left: string; right: string; top: string; y?: number }) {
  const a = (w / 2) * CX * 2
  const b = (w / 2) * CY * 2
  const L: Pt = [-a, y], R: Pt = [a, y], F: Pt = [0, y + b], K: Pt = [0, y - b]
  const up = (p: Pt): Pt => [p[0], p[1] - h]
  return (
    <>
      <polygon points={pts([L, F, up(F), up(L)])} fill={left} />
      <polygon points={pts([F, R, up(R), up(F)])} fill={right} />
      <polygon points={pts([up(L), up(F), up(R), up(K)])} fill={top} />
    </>
  )
}
/** Mái chóp bốn mặt */
function Roof({ w, h, y, light, dark }: { w: number; h: number; y: number; light: string; dark: string }) {
  const a = w * CX
  const b = w * CY
  return (
    <>
      <polygon points={pts([[-a, y], [0, y + b], [0, y - h]])} fill={light} />
      <polygon points={pts([[0, y + b], [a, y], [0, y - h]])} fill={dark} />
    </>
  )
}

/** Nhà theo cấp; mái luôn mang màu chủ đất */
export const House = memo(function House({ lvl, seat }: { lvl: number; seat: number }) {
  const c = SEAT_COLORS[seat]
  const d = SEAT_DARK[seat]
  if (lvl <= 0)
    return (
      <g>
        <ellipse cx={0} cy={0} rx={7} ry={4} fill="rgba(40,25,5,.25)" />
        <path d="M0 0V-30" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
        <path d="M0 -30Q8 -34 17 -28Q12 -24 16 -18Q8 -22 0 -17Z" fill={c} stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
      </g>
    )
  if (lvl === 1)
    return (
      <g>
        <ellipse cx={4} cy={4} rx={24} ry={13} fill="rgba(40,25,5,.22)" />
        <Box w={0.32} h={12} left="#F4DFB0" right="#DDBE83" top="#fff" />
        <path d="M5 6.6V-3L10 -6V3.6Z" fill="#7A5430" />
        <Roof w={0.44} h={17} y={-10} light="#E3B557" dark="#BE8C35" />
        <path d="M-15 -15L0 -27M-8 -9L0 -27M8 -9L0 -27M15 -15L0 -27" stroke="#8F6620" strokeWidth={1} opacity={0.55} />
        <path d="M0 -27V-37" stroke={INK} strokeWidth={1.6} />
        <path d="M0 -37L11 -33.5L0 -30Z" fill={c} stroke={INK} strokeWidth={1} />
      </g>
    )
  if (lvl === 2)
    return (
      <g>
        <ellipse cx={5} cy={5} rx={27} ry={15} fill="rgba(40,25,5,.24)" />
        <Box w={0.38} h={20} left="#FFF6DF" right="#EBD6A8" top="#fff" />
        <path d="M6 7.8V-5L12 -8.6V4.2Z" fill="#7A5430" />
        <path d="M-13 -1V-10L-6 -6V3Z" fill="#7CC7E8" stroke="#fff" strokeWidth={1} />
        <Roof w={0.5} h={19} y={-18} light={c} dark={d} />
        <path d="M-17 -23.5L0 -13.5L17 -23.5" fill="none" stroke="#fff" strokeWidth={1.3} opacity={0.5} />
        <circle cx={0} cy={-38} r={2.6} fill="#FFD54A" stroke={INK} strokeWidth={0.8} />
      </g>
    )
  const win = (k: number) => (
    <g key={k}>
      <path d={`M-15 ${-5 - k * 13}v-7l5 3v7zM-7.5 ${-0.6 - k * 13}v-7l5 3v7z`} fill={k === 1 ? '#FFE58A' : '#7CC7E8'} />
      <path d={`M15 ${-5 - k * 13}v-7l-5 3v7zM7.5 ${-0.6 - k * 13}v-7l-5 3v7z`} fill={k === 0 ? '#FFE58A' : '#5BA9CC'} />
    </g>
  )
  return (
    <g>
      <ellipse cx={6} cy={6} rx={29} ry={16} fill="rgba(40,25,5,.26)" />
      <Box w={0.42} h={46} left="#FFFDF4" right="#E4D3AE" top="#fff" />
      {[0, 1, 2].map(win)}
      <Box w={0.46} h={5} y={-44} left={c} right={d} top={c} />
      <Box w={0.24} h={9} y={-49} left={c} right={d} top="#FFE58A" />
      <path d="M0 -58V-72" stroke={INK} strokeWidth={1.6} />
      <path d="M0 -72L12 -68L0 -64Z" fill="#FFD54A" stroke={INK} strokeWidth={1} />
    </g>
  )
})

const S = { stroke: INK, strokeWidth: 1.2, strokeLinejoin: 'round', strokeLinecap: 'round' } as const
const pine = (x: number, y: number, k: number) => (
  <g key={x} transform={`translate(${x} ${y}) scale(${k})`}>
    <path d="M-1.5 0h3v-5h-3z" fill="#8A5A2B" />
    <path d="M0 -26L-7 -14H-4L-10 -4H10L4 -14H7Z" fill="#2E8B57" {...S} />
  </g>
)
const palm = (x: number, k = 1) => (
  <g key={x} transform={`translate(${x} 0) scale(${k})`}>
    <path d="M-1 0Q2 -12 -1 -22" fill="none" stroke="#A8743A" strokeWidth={3} />
    <path d="M-1 -22Q-10 -27 -14 -18Q-7 -21 -1 -22Q-6 -31 -12 -29Q-4 -31 -1 -22Q4 -32 11 -28Q4 -27 -1 -22Q8 -25 12 -16Q6 -21 -1 -22" fill="#3FAE5A" stroke={INK} strokeWidth={0.9} />
  </g>
)
const waves = <path d="M-20 -1q5 -5 10 0t10 0t10 0t10 0v4h-40z" fill="#58C4E6" stroke="#2787AE" strokeWidth={1} />
const hill = (x: number, w: number, h: number, c: string) => <path key={x} d={`M${x - w} 0Q${x - w * 0.6} ${-h} ${x} ${-h}Q${x + w * 0.7} ${-h} ${x + w} 0Z`} fill={c} {...S} />
const lantern = (x: number, y: number, c: string) => (
  <g key={x} transform={`translate(${x} ${y})`}>
    <path d="M0 -10V-6" stroke={INK} strokeWidth={1} />
    <ellipse cx={0} cy={0} rx={6.5} ry={6} fill={c} {...S} />
    <path d="M-2.5 -5.6V5.6M2.5 -5.6V5.6" stroke="rgba(0,0,0,.25)" strokeWidth={0.8} />
    <path d="M0 6V11" stroke="#E2483D" strokeWidth={1.6} />
  </g>
)

/** Hình địa danh của từng ô, rộng chừng 40, cao chừng 36 */
/** Ô đặc biệt ở bản đồ nào cũng dùng chung tranh */
const SPOT_ART: Record<string, number> = { start: 0, jam: 7, pot: 14, bus: 21, tax: 25, card: -1 }
const LANDMARKS: Record<number, ReactNode> = {
  0: (<><path d="M-16 0V-30M16 0V-30" stroke="#8A5A2B" strokeWidth={4} /><path d="M-22 -26H22L18 -40H-18Z" fill="#E2483D" {...S} /><path d="M-24 -26Q0 -20 24 -26L20 -31Q0 -26 -20 -31Z" fill="#FFD54A" {...S} /><circle cy={-34} r={4} fill="#FFD54A" /></>),
  // Cà Mau: ngọn hải đăng rừng đước
  1: (<>{waves}<path d="M-14 0Q-12 -10 -8 -14M-4 0Q-6 -10 -8 -14M-9 0V-14" stroke="#8A5A2B" strokeWidth={1.8} fill="none" /><ellipse cx={-8} cy={-19} rx={10} ry={8} fill="#3FAE5A" {...S} /><path d="M6 0L8 -26H15L17 0Z" fill="#fff" {...S} /><path d="M7 -9H16.3L15.8 -16H7.5Z" fill="#E2483D" /><path d="M7 -26L11.5 -33L16 -26Z" fill="#E2483D" {...S} /></>),
  // Cần Thơ: ghe chợ nổi
  3: (<>{waves}<path d="M-19 -8H19Q16 1 10 1H-11Q-17 1 -19 -8Z" fill="#8A5A2B" {...S} /><path d="M-8 -8V-17Q0 -23 8 -17V-8Z" fill="#E3B557" {...S} /><circle cx={-13} cy={-10} r={3} fill="#F59E2B" /><circle cx={13} cy={-10} r={3} fill="#3FAE5A" /><circle cx={-10} cy={-13} r={3} fill="#E2483D" /><path d="M11 -9V-32" stroke={INK} strokeWidth={1.4} /><circle cx={11} cy={-31} r={3} fill="#F2C230" {...S} /></>),
  4: (<><ellipse cx={0} cy={-1} rx={15} ry={5} fill="#C98B4A" {...S} /><path d="M-9 -4L-7 -20H7L9 -4Z" fill="#fff" opacity={0.95} {...S} /><path d="M-8.4 -8H8.4L7.6 -14H-7.6Z" fill="#9C4A5B" /><path d="M-7.6 -14H7.6L7 -20H-7Z" fill="#8BC34A" /><circle cx={-3} cy={-21} r={3.5} fill="#fff" {...S} /><circle cx={4} cy={-22} r={3} fill="#FFE58A" {...S} /><path d="M6 -20L13 -34" stroke="#E2483D" strokeWidth={2} /></>),
  5: (<>{waves}<path d="M-17 -2Q-8 -13 2 -2Z" fill="#E9CE8F" {...S} />{palm(-6)}<path d="M4 -3L16 -3" stroke="#8A5A2B" strokeWidth={2.4} /><path d="M10 -3V-22" stroke={INK} strokeWidth={1.4} /><path d="M0 -17Q10 -31 20 -17Z" fill="#E2483D" {...S} /><path d="M6.5 -17Q10 -28 13.5 -17Z" fill="#fff" /></>),
  // Phan Thiết: đồi cát và thuyền thúng
  6: (<>{hill(-5, 15, 17, '#F0B75C')}<path d="M-5 -17Q3 -11 10 0H-1Q1 -9 -5 -17Z" fill="#D8923A" /><circle cx={12} cy={-27} r={5} fill="#FFD54A" {...S} /><ellipse cx={12} cy={-2} rx={8} ry={4.5} fill="#A8743A" {...S} /><ellipse cx={12} cy={-4} rx={7} ry={3} fill="#6E4522" /></>),
  // Kẹt xe: đèn giao thông và xe máy
  7: (<><path d="M-14 0V-20" stroke={INK} strokeWidth={3} /><rect x={-20} y={-44} width={12} height={27} rx={4} fill="#444" {...S} /><circle cx={-14} cy={-38} r={3.4} fill="#FF5A4E" /><circle cx={-14} cy={-30.5} r={3.4} fill="#7a6a2a" /><circle cx={-14} cy={-23} r={3.4} fill="#2f5a38" /><circle cx={0} cy={-4} r={5} fill="#333" /><circle cx={19} cy={-4} r={5} fill="#333" /><path d="M-2 -8H12L17 -17H21L20 -7L14 -4H3Z" fill="#2D9CDB" {...S} /><circle cx={6} cy={-23} r={5} fill="#F2A81D" {...S} /><path d="M2 -9L4 -18H9L16 -15" stroke="#E2483D" strokeWidth={4} fill="none" strokeLinecap="round" /></>),
  // Pleiku: nhà rông, cà phê
  8: (<><path d="M-9 0V-9M9 0V-9" stroke="#8A5A2B" strokeWidth={2.4} /><rect x={-12} y={-13} width={24} height={6} fill="#C98B4A" {...S} /><path d="M-14 -13Q-6 -22 -5 -36H5Q6 -22 14 -13Z" fill="#B9762F" {...S} /><path d="M-8 -20H8M-6 -27H6" stroke="#E2483D" strokeWidth={1.8} /><circle cx={17} cy={-3} r={3} fill="#7A3B2E" /><circle cx={-17} cy={-3} r={3} fill="#C0392B" /></>),
  // Đà Lạt: thông và hoa
  10: (<>{pine(-9, 0, 1)}{pine(8, 1, 1.25)}<circle cx={-1} cy={-3} r={3.2} fill="#EC6FA8" {...S} /><circle cx={-1} cy={-3} r={1.1} fill="#FFD54A" /></>),
  11: (<><path d="M-17 -5Q-19 -17 -7 -18H9Q19 -17 17 -5Q15 1 0 1T-17 -5Z" fill="#E7A349" {...S} /><path d="M-14 -11Q0 -5 14 -11L12 -15Q0 -11 -12 -15Z" fill="#5DB85B" /><path d="M-9 -12L-3 -16M1 -10L7 -15" stroke="#E2483D" strokeWidth={2.6} strokeLinecap="round" /><path d="M-10 -18Q0 -23 10 -18Q0 -14 -10 -18Z" fill="#F3BE70" {...S} /></>),
  // Quy Nhơn: tháp Chăm
  12: (<><path d="M-9 0V-19H9V0Z" fill="#C9673A" {...S} /><path d="M-7 -19V-27H7V-19Z" fill="#B65A30" {...S} /><path d="M-5 -27L0 -37L5 -27Z" fill="#A54E28" {...S} /><path d="M-3.5 0V-9Q0 -14 3.5 -9V0Z" fill="#5E2A15" /><path d="M-9 -13H9M-9 -5H-4M4 -5H9" stroke="#8E431F" strokeWidth={1} /></>),
  // Nha Trang: cá và san hô
  13: (<>{waves}<path d="M-12 -14Q0 -27 11 -14Q0 -2 -12 -14Z" fill="#F59E2B" {...S} /><path d="M10 -14L19 -21V-7Z" fill="#F59E2B" {...S} /><path d="M-3 -20.5Q0 -14 -3 -7.6M4 -19Q6 -14 4 -9" stroke="#fff" strokeWidth={2.4} fill="none" /><circle cx={-7} cy={-15} r={1.6} fill={INK} /><circle cx={-16} cy={-23} r={2} fill="#CDEFFC" /><circle cx={-13} cy={-29} r={1.4} fill="#CDEFFC" /></>),
  // Hũ lì xì
  14: (<><path d="M-17 -12Q-19 -32 -8 -35H8Q19 -32 17 -12Q14 0 0 0T-17 -12Z" fill="#E2483D" {...S} /><ellipse cy={-35} rx={10} ry={4} fill="#8E211A" {...S} /><circle cx={-4} cy={-38} r={4.5} fill="#FFD54A" {...S} /><circle cx={4} cy={-39} r={4.5} fill="#F2B81D" {...S} /><circle cy={-17} r={8} fill="#FFD54A" {...S} /><path d="M0 -21.5L4 -17L0 -12.5L-4 -17Z" fill="#E2483D" /></>),
  // Đà Nẵng: cầu Rồng
  15: (<>{waves}<path d="M-20 -7H20" stroke="#8D99A6" strokeWidth={3.4} /><path d="M-19 -9Q-13 -25 -6 -10Q0 -29 7 -10Q11 -22 15 -22" fill="none" stroke="#F2B81D" strokeWidth={4} strokeLinecap="round" /><path d="M12 -26L21 -23L13 -18Z" fill="#F2B81D" {...S} /><circle cx={14.5} cy={-22.5} r={1} fill={INK} /></>),
  // Hội An: đèn lồng
  17: (<><path d="M-16 0V-29H16V0" fill="none" stroke="#8A5A2B" strokeWidth={2.6} />{lantern(-8, -17, '#E2483D')}{lantern(8, -17, '#F2B81D')}{lantern(0, -10, '#8A5CD1')}<path d="M-20 -28Q0 -35 20 -28L15 -34H-15Z" fill="#7A4A24" {...S} /></>),
  18: (<><path d="M-17 -14Q-15 1 0 1T17 -14Z" fill="#fff" {...S} /><path d="M-15.5 -8Q0 -3 15.5 -8" stroke="#2D9CDB" strokeWidth={2} fill="none" /><ellipse cy={-14} rx={17} ry={5} fill="#F1D9A0" {...S} /><path d="M-10 -14q4 -3 8 0t8 0" stroke="#fff" strokeWidth={2} fill="none" /><circle cx={5} cy={-15} r={2.6} fill="#C0563F" /><circle cx={-6} cy={-13} r={1.6} fill="#3FAE5A" /><path d="M-5 -21q-3 -4 0 -7M3 -21q-3 -4 0 -7" stroke="#b9ab90" strokeWidth={1.6} fill="none" /></>),
  // Phong Nha: hang động
  19: (<>{hill(0, 19, 30, '#7FA05A')}<path d="M-10 0Q-10 -17 0 -17T10 0Z" fill="#3B2F4A" {...S} /><path d="M-6 -14L-4.500 -7L-3 -16M2 -17L3.500 -9L5.500 -15" fill="#8D99A6" /><path d="M-9 0Q0 -5 9 0Z" fill="#58C4E6" /></>),
  // Huế: cổng thành
  20: (<><path d="M-18 0V-13H18V0Z" fill="#C9673A" {...S} /><path d="M-4 0V-6Q0 -11 4 -6V0ZM-13 0V-5Q-10.500 -8 -8 -5V0ZM8 0V-5Q10.500 -8 13 -5V0Z" fill="#5E2A15" /><path d="M-11 -13V-20H11V-13" fill="#F1D9A0" {...S} /><path d="M-18 -19Q-12 -21 -9 -26H9Q12 -21 18 -19Z" fill="#F2B81D" {...S} /><path d="M-10 -26Q-6 -28 -4 -32H4Q6 -28 10 -26Z" fill="#E08A1D" {...S} /></>),
  // Bến xe
  21: (<><rect x={-22} y={-29} width={42} height={25} rx={6} fill="#2FA05A" {...S} /><path d="M-18 -24H-6V-15H-18ZM-3 -24H7V-15H-3ZM10 -24H18V-13H10Z" fill="#CDEFFC" /><path d="M-22 -11H20" stroke="#FFD54A" strokeWidth={2.6} /><circle cx={-11} cy={-3} r={5} fill="#333" /><circle cx={10} cy={-3} r={5} fill="#333" /><circle cx={-11} cy={-3} r={2} fill="#bbb" /><circle cx={10} cy={-3} r={2} fill="#bbb" /><rect x={-12} y={-35} width={20} height={6} rx={2} fill="#C98B4A" {...S} /></>),
  // Ninh Bình: núi đá và thuyền nan
  22: (<>{hill(-9, 9, 29, '#6FA36B')}{hill(8, 11, 22, '#8BBE7C')}<path d="M-20 0q5 -4 10 0t10 0t10 0t10 0v3h-40z" fill="#8FD0A8" /><path d="M-9 -3H9Q6 2 0 2T-9 -3Z" fill="#8A5A2B" {...S} /><path d="M-5 -8L0 -13L5 -8Z" fill="#F1D9A0" {...S} /></>),
  // Hạ Long: thuyền buồm
  23: (<>{hill(-13, 7, 21, '#6F9D8C')}{waves}<path d="M-7 -5H17Q14 2 5 2T-7 -5Z" fill="#7A4A24" {...S} /><path d="M3 -6V-35Q-10 -23 -8 -8Z" fill="#E0803A" {...S} /><path d="M5 -6V-30Q17 -20 16 -8Z" fill="#C96A28" {...S} /><path d="M3 -15H-7M3 -23H-4M5 -14H15M5 -21H12" stroke="#8E431F" strokeWidth={0.9} /></>),
  25: (<><rect x={-13} y={-31} width={24} height={31} rx={2} fill="#fff" {...S} /><path d="M-9 -25H7M-9 -20H7M-9 -15H1" stroke="#b9ab90" strokeWidth={1.8} /><circle cx={7} cy={-7} r={8} fill="#E2483D" {...S} /><path d="M3.500 -3.500L10.500 -10.500" stroke="#fff" strokeWidth={2} /><circle cx={4} cy={-10} r={1.700} fill="#fff" /><circle cx={10} cy={-4} r={1.700} fill="#fff" /></>),
  // Sa Pa: ruộng bậc thang
  26: (<>{hill(3, 17, 32, '#8D99A6')}<path d="M-3 -29Q3 -36 9 -28L6 -25L3 -28L0 -25Z" fill="#fff" /><path d="M-19 0Q-15 -15 1 -15T19 0Z" fill="#7DBB42" {...S} /><path d="M-16 -4Q0 -10 16 -4M-12 -9Q0 -14 12 -9" stroke="#E9D35A" strokeWidth={2} fill="none" /></>),
  // Hà Nội: Khuê Văn Các
  27: (<><path d="M-11 0V-13M11 0V-13M-4 0V-13M4 0V-13" stroke="#C9673A" strokeWidth={3.400} /><rect x={-14} y={-16} width={28} height={4} fill="#F1D9A0" {...S} /><rect x={-10} y={-27} width={20} height={11} fill="#C0392B" {...S} /><circle cy={-21.500} r={4.400} fill="#FFD54A" {...S} /><path d="M-17 -26Q-10 -28 -7 -34H7Q10 -28 17 -26Z" fill="#B65A30" {...S} /><path d="M-3 -34L0 -38L3 -34Z" fill="#FFD54A" /></>),
}
const CARD_ART = (
  <>
    <rect x={-15} y={-30} width={19} height={27} rx={3} fill="#E2483D" transform="rotate(-12 -5 -16)" {...S} />
    <rect x={-4} y={-31} width={19} height={27} rx={3} fill="#FFF3C4" transform="rotate(9 5 -17)" {...S} />
    <text x={6} y={-11} fontSize={17} fontWeight={900} fill="#E2483D" textAnchor="middle" transform="rotate(9 5 -17)">?</text>
  </>
)

export const Landmark = memo(function Landmark({ map, tile }: { map: number; tile: number }) {
  const t = worldOf(map).tiles[tile]
  return (
    <g>
      <ellipse cx={2} cy={1} rx={19} ry={6} fill="rgba(40,25,5,.16)" />
      {t.icon ? (
        <text y={-3} fontSize={33} textAnchor="middle">
          {t.icon}
        </text>
      ) : (
        LANDMARKS[map ? SPOT_ART[t.k] : tile] ?? CARD_ART
      )}
    </g>
  )
})

const FACES: { ears: ReactNode; extra?: ReactNode; name: string }[] = [
  { name: 'Trâu', ears: <path d="M-9 -34Q-20 -36 -18 -47Q-12 -42 -5 -40M9 -34Q20 -36 18 -47Q12 -42 5 -40" fill="#6b5233" {...S} />, extra: <ellipse cy={-24} rx={6} ry={3.600} fill="#FFD9C0" {...S} /> },
  { name: 'Gà', ears: <path d="M-5 -40Q-8 -48 -3 -46Q-1 -52 2 -46Q7 -49 5 -40Z" fill="#fff" {...S} />, extra: <path d="M-4 -27L0 -22L4 -27Z" fill="#FFD54A" {...S} /> },
  { name: 'Thỏ', ears: <path d="M-7 -38Q-12 -55 -5 -55Q-1 -52 -2 -40M7 -38Q12 -55 5 -55Q1 -52 2 -40" fill="#fff" {...S} />, extra: <ellipse cy={-26} rx={2} ry={1.500} fill="#EC6FA8" /> },
  { name: 'Mèo', ears: <path d="M-12 -35L-12 -47L-3 -40ZM12 -35L12 -47L3 -40Z" fill="#fff" {...S} />, extra: <path d="M-2 -26H2L0 -24ZM-14 -26L-7 -25M14 -26L7 -25" stroke={INK} strokeWidth={1.200} fill="#EC6FA8" /> },
  { name: 'Vịt', ears: <path d="M-3 -40Q-4 -49 3 -48Q-1 -45 4 -40Z" fill="#FFD54A" {...S} />, extra: <path d="M-7 -26Q0 -30 7 -26Q0 -20 -7 -26Z" fill="#FFA23A" {...S} /> },
  { name: 'Heo', ears: <path d="M-12 -34L-14 -44L-4 -40ZM12 -34L14 -44L4 -40Z" fill="#FFC4DA" {...S} />, extra: <g><ellipse cy={-25} rx={5} ry={3.600} fill="#FFC4DA" {...S} /><circle cx={-1.800} cy={-25} r={0.900} fill={INK} /><circle cx={1.800} cy={-25} r={0.900} fill={INK} /></g> },
]

/** Quân cờ: nhân vật nhỏ mặc áo màu ghế */
export const Token = memo(function Token({ seat }: { seat: number }) {
  const f = FACES[seat] ?? FACES[0]
  const look = lookOf(seat)
  const c = SEAT_COLORS[seat] ?? '#999'
  return (
    <g>
      <path d="M-10 -1Q-13 -20 0 -20T10 -1Q0 4 -10 -1Z" fill={c} {...S} strokeWidth={1.800} />
      <path d="M-5 -1Q-6 -14 0 -15T5 -1Q0 1 -5 -1Z" fill="#fff" opacity={0.600} />
      {look ? (
        <g transform="translate(0 -30) scale(.47)">
          <HeadArt look={look} accent={c} />
        </g>
      ) : (
        <>
          {f.ears}
          <ellipse cy={-30} rx={13} ry={11.500} fill={c} {...S} strokeWidth={1.800} />
          <ellipse cy={-28} rx={10} ry={8.500} fill="#FFF6E2" />
          <circle cx={-4.500} cy={-31} r={1.900} fill={INK} />
          <circle cx={4.500} cy={-31} r={1.900} fill={INK} />
          <circle cx={-8} cy={-27} r={1.800} fill="#FF9D8A" opacity={0.700} />
          <circle cx={8} cy={-27} r={1.800} fill="#FF9D8A" opacity={0.700} />
          {f.extra}
        </>
      )}
    </g>
  )
})

export function Avatar({ seat, size = 34 }: { seat: number; size?: number }) {
  return (
    <svg className="tp-ava" viewBox="-20 -57 40 60" width={size * 0.7} height={size} aria-hidden>
      <Token seat={seat} />
    </svg>
  )
}

/** Cảnh đồng quê giữa bàn */
export const Countryside = memo(function Countryside() {
  const tree = (x: number, y: number, k: number, c = '#4FAE5B') => (
    <g key={x + ',' + y} transform={`translate(${x} ${y}) scale(${k})`}>
      <ellipse cx={3} cy={1} rx={13} ry={5} fill="rgba(30,40,5,.18)" />
      <path d="M-2 0V-12H2V0Z" fill="#8A5A2B" />
      <g className="tl-tree" style={{ animationDelay: `${(x % 7) / 2 - 4}s` }}>
        <circle cy={-20} r={12} fill={c} />
        <circle cx={-4} cy={-24} r={5} fill="#fff" opacity={0.220} />
      </g>
    </g>
  )
  const paddy = (x: number, y: number, c: string) => (
    <g key={x + ',' + y} transform={`translate(${x} ${y})`}>
      <path d="M0 -18L30 0L0 18L-30 0Z" fill={c} stroke="#6E9A32" strokeWidth={2} />
      <path d="M-20 0L0 12M-10 -6L10 6M0 -12L20 0" stroke="#fff" strokeWidth={1.600} opacity={0.450} />
    </g>
  )
  const road = 'M-295 150H295Q325 150 325 180V420Q325 450 295 450H-295Q-325 450 -325 420V180Q-325 150 -295 150Z'
  return (
    <g>
      <path d="M-376 262Q-290 240 -215 300T-50 350T160 500H50Q10 425 -80 412T-260 368T-376 345Z" fill="#6CCBE8" stroke="#3E9FC2" strokeWidth={2} />
      <path d="M-350 300Q-270 292 -200 338M-120 368Q0 385 80 470" className="tl-river" stroke="#fff" strokeWidth={3} opacity={0.6} fill="none" strokeLinecap="round" />
      {/* đường vòng quanh cho xe chạy, có cầu ở hai chỗ qua sông */}
      <path d={road} fill="none" stroke="#C9A25F" strokeWidth={24} />
      <path d={road} fill="none" stroke="#F0DCAB" strokeWidth={19} />
      <path d={road} fill="none" stroke="#fff" strokeWidth={2} strokeDasharray="9 11" />
      <g transform="translate(70 40)">
        {paddy(150, 236, '#B9DB5B')}
        {paddy(182, 256, '#A5CF4B')}
        {paddy(118, 256, '#CDE36C')}
        {paddy(150, 276, '#B9DB5B')}
      </g>
      <g transform="translate(-190 98)">
        <path d="M-62 158Q-40 112 -14 128Q6 88 36 126Q62 112 78 160Q8 182 -62 158Z" fill="#7DAF8A" />
        <path d="M-14 128Q-8 118 0 121L-4 134ZM22 112Q30 114 36 126L24 124Z" fill="#fff" opacity={0.700} />
      </g>
      {tree(-290, 222, 1)}
      {tree(-268, 236, 0.8, '#6DBB4F')}
      {tree(-92, 262, 0.75, '#6DBB4F')}
      {tree(-70, 250, 0.9)}
      {tree(160, 210, 0.9)}
      {tree(290, 230, 0.8)}
      {tree(296, 420, 1)}
      {tree(272, 428, 0.75, '#6DBB4F')}
      {tree(-290, 420, 1)}
      {tree(-262, 428, 0.8, '#6DBB4F')}
      {tree(-150, 428, 0.7)}
      {tree(352, 300, 0.8)}
      {tree(-354, 200, 0.8)}
      <g transform="translate(-250 342)">
        <path d="M-10 0Q0 -8 10 0Q0 6 -10 0Z" fill="#EC6FA8" stroke="#fff" />
        <circle cy={-1} r={2.500} fill="#FFD54A" />
      </g>
      <g transform="translate(-20 398)">
        <path d="M-8 0Q0 -7 8 0Q0 5 -8 0Z" fill="#EC6FA8" stroke="#fff" />
        <circle cy={-1} r={2} fill="#FFD54A" />
      </g>
    </g>
  )
})
