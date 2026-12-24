// Thứ mà sân phẳng (flat.ts) và sân 3D (scene3d.ts) cùng nhận để vẽ. Toạ độ là đơn vị sân, xem sim.ts.
import type { Ball, Path } from './sim'

export interface Guide {
  a: number
  pow: number
  path: Path | null // null: bị thổi bụi, chỉ còn dây thun
  color: string
}
export interface Frame {
  t: number
  dt: number
  mode: number
  balls: Ball[]
  kinds: number[] // [x, y, loại, ...] của các viên trong vòng, theo id
  size(b: Ball): number // 1 là to thật, viên vừa lấy được thì nhỏ dần
  boss: Ball | null // bi của người đang tới lượt
  guide: Guide | null
  dust: boolean
  pad: number // px CSS chừa ở đáy cho hàng nút khi nhìn từ trên
  /** aim: đứng sau bi nhìn theo hướng a; roll: chạy theo bi vừa bắn; top: nhìn từ trên */
  cam: { kind: 'aim' | 'roll' | 'top'; x: number; y: number; a: number }
}
export interface View {
  flat: boolean
  draw(f: Frame): void
  /** Chỗ trên màn hình (px CSS) của một điểm, và 1 đơn vị sân dài bao nhiêu px ở đó */
  at(x: number, y: number, z: number): { x: number; y: number; k: number } | null
  /** Điểm trên mặt đất dưới con trỏ */
  ground(px: number, py: number): { x: number; y: number } | null
  /** Bi rơi xuống đất: tung bụi */
  puff(x: number, y: number, v: number): void
  dispose(): void
}
