import type { Item } from './world'

/** Màu theo ghế, trùng màu ghế ở phòng chờ */
export const COLORS = ['#F59E2B', '#E2483D', '#2FA05A', '#8A5CD1']
export const DEEP = ['#b86a0c', '#a92c23', '#1d6e3c', '#5d3699']
export const CRITTERS = ['Mèo', 'Gà', 'Ếch', 'Thỏ']
export const ITEM_NAMES: Record<Item, string> = {
  b: 'Thêm bom',
  r: 'Bắn xa hơn',
  v: 'Dép chạy nhanh',
  s: 'Nón lá đỡ một lần',
  k: 'Đá được bom',
}
