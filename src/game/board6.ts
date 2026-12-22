// Hình học bàn lục giác 6 người. Gốc toạ độ ở tâm bàn, 1 đơn vị = 1 ô.
import { SEG, SPEC6, STABLE, STAIR, globalIndex, inStairs } from './engine'

const SEATS = SPEC6.seats
const LOOP = SPEC6.loop

export type Pt = { x: number; y: number }

/** Khoảng cách từ tâm tới hàng ô trong cùng: đúng chỗ này hai cánh kề nhau vẫn cách nhau 1 ô */
export const T0 = 1 + Math.sqrt(3)
/** Bán kính trong (tâm tới cạnh) của mặt bàn */
export const APOTHEM = T0 + 6 + 0.72
/** Tâm chuồng nằm trên đường phân giác giữa hai cánh */
export const PIT_D = 7.8

/** Góc của cánh dẫn vào chuồng mỗi ghế. rot = 90: bàn nằm ngang, rot = 60: bàn đứng (điện thoại) */
export const armAngle = (seat: number, rot: number) => rot + seat * 60

/** t: dọc theo cánh tính từ tâm, off: lệch ngang (+1 là bên phía chuồng của ghế) */
export function armPoint(seat: number, rot: number, t: number, off: number): Pt {
  const a = (armAngle(seat, rot) * Math.PI) / 180
  return { x: Math.cos(a) * t - Math.sin(a) * off, y: Math.sin(a) * t + Math.cos(a) * off }
}

/** Ô vòng ngoài: mỗi ghế 15 ô = 6 ô đi vào, 7 ô đi ra trên cánh kế, ô sao, ô góc */
export function loopPoint(g: number, rot: number): Pt {
  const s = Math.floor(g / SEG)
  const i = g % SEG
  const next = (s + 1) % SEATS
  if (i <= 5) return armPoint(s, rot, T0 + 5 - i, 1)
  if (i <= 12) return armPoint(next, rot, T0 + i - 6, -1)
  if (i === 13) return armPoint(next, rot, T0 + 6, 0)
  return armPoint(next, rot, T0 + 6, 1)
}

/** Bậc 1 ở ngoài, bậc 6 sát tâm */
export const stairPoint = (seat: number, step: number, rot: number) => armPoint(seat, rot, T0 + 6 - step, 0)

export function pitCenter(seat: number, rot: number): Pt {
  const a = ((armAngle(seat, rot) + 30) * Math.PI) / 180
  return { x: Math.cos(a) * PIT_D, y: Math.sin(a) * PIT_D }
}

/** upright: hai ngựa trong chuồng luôn nằm ngang màn hình (2D); tắt thì nằm ngang theo hướng chuồng (3D) */
export function pointOf6(seat: number, horse: number, pos: number, rot: number, upright = true): Pt {
  if (pos === STABLE) {
    const c = pitCenter(seat, rot)
    if (!upright) {
      const a = ((armAngle(seat, rot) + 30) * Math.PI) / 180
      const d = horse ? 0.84 : -0.84
      return { x: c.x - Math.sin(a) * d, y: c.y + Math.cos(a) * d }
    }
    return { x: c.x + (horse ? 0.84 : -0.84), y: c.y - 0.3 }
  }
  if (inStairs(pos)) return stairPoint(seat, pos - STAIR, rot)
  return loopPoint(globalIndex(seat, pos, LOOP), rot)
}

export const ownerOfLoop6 = (g: number) => Math.floor(((g % LOOP) + 1) / SEG) % SEATS
export const gateOwner6 = (g: number) => (g % SEG === SEG - 2 ? (Math.floor(g / SEG) + 1) % SEATS : -1)
export const startOwner6 = (g: number) => (g % SEG === 0 ? g / SEG : -1)

/** Đa giác bo góc */
export function roundPoly(pts: Pt[], r: number | number[]): string {
  const n = pts.length
  let d = ''
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n]
    const rr = Array.isArray(r) ? r[i] : r
    const la = Math.hypot(a.x - p.x, a.y - p.y), lb = Math.hypot(b.x - p.x, b.y - p.y)
    const f = (v: number) => v.toFixed(3)
    d += `${i ? 'L' : 'M'}${f(p.x + ((a.x - p.x) / la) * rr)},${f(p.y + ((a.y - p.y) / la) * rr)} Q${f(p.x)},${f(p.y)} ${f(p.x + ((b.x - p.x) / lb) * rr)},${f(p.y + ((b.y - p.y) / lb) * rr)} `
  }
  return d + 'Z'
}

/** Lục giác có cạnh vuông góc với các cánh */
export function hexPoints(apothem: number, rot: number): Pt[] {
  const R = apothem / Math.cos(Math.PI / 6)
  return Array.from({ length: 6 }, (_, i) => {
    const a = ((rot + 30 + i * 60) * Math.PI) / 180
    return { x: Math.cos(a) * R, y: Math.sin(a) * R }
  })
}

/** Khung chuồng hình cánh diều giữa hai cánh; gap: chừa mép */
export function stablePoly(seat: number, rot: number, gap: number): Pt[] {
  const a = ((armAngle(seat, rot) + 30) * Math.PI) / 180
  const w = 1.5 + gap
  const A = APOTHEM - gap - 0.05
  const at = (d: number): Pt => ({ x: Math.cos(a) * d, y: Math.sin(a) * d })
  return [at(w / Math.sin(Math.PI / 6)), armPoint(seat, rot, A, w), at(A / Math.cos(Math.PI / 6)), armPoint((seat + 1) % SEATS, rot, A, -w)]
}
