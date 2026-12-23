// Hình học bàn cờ: 28 ô bằng nhau xếp quanh khung 10 × 6 ô, nhìn từ trên xuống, vật trên bàn đứng thẳng
import { N } from './map'

export const COLS = 10
export const ROWS = 6
/** Cỡ một ô trên bản vẽ */
export const CW = 94
export const CH = 100
export const VIEW = { x: -487, y: -22, w: 974, h: 667 }
/** Khoảng cảnh vật ở giữa bàn */
export const MID = { x: (1 - COLS / 2) * CW, y: CH, w: (COLS - 2) * CW, h: (ROWS - 2) * CH }

export type Pt = [number, number]
/** Toạ độ bàn (đơn vị là ô) → điểm trên bản vẽ, z là độ cao */
export const flat = (x: number, y: number, z = 0): Pt => [(x - COLS / 2) * CW, y * CH - z]

/** Góc trái trên của ô: đi từ góc phải dưới sang trái, lên, sang phải rồi xuống */
export function cell(i: number): Pt {
  if (i < COLS) return [COLS - 1 - i, ROWS - 1]
  if (i < 14) return [0, 14 - i]
  if (i < 14 + COLS) return [i - 14, 0]
  return [COLS - 1, i - 23]
}
export function inTile(i: number, a: number, d: number): Pt {
  const [x, y] = cell(i)
  return [x + a, y + d]
}
/** Chỗ đứng của quân trên ô, k trong n quân cùng ô */
export function standAt(i: number, k = 0, n = 1): Pt {
  if (n < 2) return inTile(i, 0.5, 0.57)
  const cols = n > 4 ? 3 : 2
  const rows = Math.ceil(n / cols)
  return inTile(i, ((k % cols) + 0.5) / cols, rows < 2 ? 0.57 : 0.48 + (Math.floor(k / cols) / (rows - 1)) * 0.24)
}
export const stepTile = (from: number, dir: number, k: number) => (((from + dir * k) % N) + N) % N
