// Hình học bàn cờ nhìn chéo: toạ độ ô vuông (x, y) → điểm trên màn hình
import { N } from './map'

export const CX = 50
export const CY = 30
/** Cạnh bàn: 2 góc rộng 1,5 và 6 ô rộng 1 */
export const SIDE = 9
export const DEEP = 1.5
export const VIEW = { x: -475, y: -58, w: 950, h: 652 }

export type Pt = [number, number]
export const iso = (x: number, y: number, z = 0): Pt => [(x - y) * CX, (x + y) * CY - z]
export const pts = (list: Pt[]) => list.map((p) => p.map((v) => Math.round(v * 10) / 10).join(',')).join(' ')

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}
export const sideOf = (i: number) => Math.floor(i / 7)
export const isCorner = (i: number) => i % 7 === 0

export function tileRect(i: number): Rect {
  const side = sideOf(i)
  const j = i % 7
  const a = j === 0 ? 0 : DEEP + j - 1
  const len = j === 0 ? DEEP : 1
  if (side === 0) return { x: SIDE - a - len, y: SIDE - DEEP, w: len, h: DEEP }
  if (side === 1) return { x: 0, y: SIDE - a - len, w: DEEP, h: len }
  if (side === 2) return { x: a, y: 0, w: len, h: DEEP }
  return { x: SIDE - DEEP, y: a, w: DEEP, h: len }
}

/** Điểm trong ô: along 0..1 dọc cạnh, depth 0 (sát giữa bàn) .. 1 (sát mép ngoài) */
export function inTile(i: number, along: number, depth: number): Pt {
  const r = tileRect(i)
  const side = sideOf(i)
  if (side === 0) return [r.x + r.w * along, r.y + r.h * depth]
  if (side === 1) return [r.x + r.w * (1 - depth), r.y + r.h * along]
  if (side === 2) return [r.x + r.w * along, r.y + r.h * (1 - depth)]
  return [r.x + r.w * depth, r.y + r.h * along]
}
/** Phần của ô từ độ sâu d0 tới d1, tính theo toạ độ bàn */
export function strip(i: number, d0: number, d1: number, pad = 0.03): Pt[] {
  return [inTile(i, pad, d0), inTile(i, 1 - pad, d0), inTile(i, 1 - pad, d1), inTile(i, pad, d1)]
}
export const quad = (list: Pt[], z = 0) => pts(list.map(([x, y]) => iso(x, y, z)))

/** Ma trận để viết chữ nằm trên mặt bàn, đọc xuôi từ trái sang */
export function textMatrix(i: number, along: number, depth: number, z = 0): string {
  const [x, y] = inTile(i, along, depth)
  const [sx, sy] = iso(x, y, z)
  const flip = sideOf(i) % 2 === 1
  const k = 0.02
  const m = flip ? [CX, -CY, CX, CY] : [CX, CY, -CX, CY]
  return `matrix(${m.map((v) => (v * k).toFixed(3)).join(' ')} ${sx.toFixed(1)} ${sy.toFixed(1)})`
}

/** Chỗ đứng của quân trên ô, k trong n quân cùng ô */
export function standAt(i: number, k = 0, n = 1): Pt {
  if (n < 2) return isCorner(i) ? inTile(i, 0.5, 0.62) : inTile(i, 0.5, 0.66)
  const cols = isCorner(i) ? 3 : 2
  const rows = Math.ceil(n / cols)
  const c = k % cols
  const r = Math.floor(k / cols)
  return inTile(i, (c + 0.5) / cols * 0.84 + 0.08, 0.42 + ((r + 0.5) / rows) * 0.5)
}

export const tileCenter = (i: number): Pt => inTile(i, 0.5, 0.5)
export const stepTile = (from: number, dir: number, k: number) => (((from + dir * k) % N) + N) % N
