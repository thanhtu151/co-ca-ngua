// Một khung hình "Cầu Lông": mọi thứ cần vẽ, tính một lần rồi đưa cho sân 3D hoặc sân vẽ phẳng.
export interface Actor {
  p: number
  team: number // 2 = người chờ sân chưa chọn đội
  x: number
  up: number // đang nhảy cao bao nhiêu
  lane: number // sân vẽ phẳng: đứng lệch trước, sau
  z: number // luật sân thật: chỗ đứng theo bề ngang
  face: number // 1 nhìn sang phải, -1 sang trái
  run: number // pha chân, 0 = đứng
  swing: number // vung vợt 0..1, -1 = không vung
  high: boolean // vung trên đầu hay hất từ dưới lên
  hold: boolean
  mood: 'play' | 'win' | 'sad'
  fire: boolean
  me: boolean
  label: string
  tint: string
  raise: boolean // đứng sát đồng đội thì tên treo cao hơn
  splat: number // cà chua dính: 0..1, -1 = không
}
export interface Ball {
  id: string
  by: number // ghế đánh
  x: number
  y: number
  z: number
  ang: number
  q: number // bay được mấy phần đường, 0..1
  moving: boolean
  hot: boolean
  smash: boolean
  x0: number // chỗ vợt chạm cầu
  y0: number
  z0: number
  age: number
  text: string
  land: number
  side: number // z chỗ rơi
}
export interface FunView {
  id: string
  kind: 'emote' | 'cheer' | 'throw' | 'thanks'
  from: number
  to: number
  text: string
  color: string
  flower: boolean
  p: number // 0..1
}
export interface Stage {
  pt: number // giờ của trình duyệt (ms)
  dt: number // giây
  small: boolean
  calm: boolean // người chơi xin giảm chuyển động
  shake: number // 0..1
  net: number // lưới rung vì cầu mắc
  mySide: number // -1 trái, 1 phải, 0 = đang xem
  actors: Actor[]
  fans: Actor[]
  ball: Ball | null
  trail: { x: number; y: number; z: number }[]
  mark: { x: number; z: number; color: string } | null
  real: boolean // luật sân thật: z trong khung hình là thật, không phải trang trí
  wide: number // biên dọc đang dùng
  box: { x: [number, number]; z: [number, number] } | null // ô phải giao cầu vào
  /** Chỉ đường cho người chơi: x sang phải, y lên trên theo màn hình; hit = cầu đã vào tầm vợt, ring = vòng canh nhịp khép từ 1 về 0 (-1 = chưa tới lúc), at = chỗ treo mũi tên */
  guide: { x: number; y: number; hit: boolean; at: number; ring: number } | null
  map: boolean // sơ đồ sân nhỏ, để thấy cầu rơi sau lưng
  funs: FunView[]
  joy: number // vừa ghi điểm: 1 giảm về 0
  winner: number // đội thắng trận, -1 = chưa xong
}

/** Chỗ của một ghế trên khung hình: x, y theo mét của khung vẽ, s = to nhỏ */
export interface Spot {
  x: number
  y: number
  s: number
}

/** Sân vẽ phẳng: bề ngang sân thật ép lại thành một dải mỏng */
export const flatLane = (z: number) => 0.06 + z * 0.165
