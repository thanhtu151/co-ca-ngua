// Bàn cờ "Tỉ Phú Xuyên Việt": 28 ô, đi từ mũi Cà Mau ra Hà Nội rồi vòng lại

export type TileKind = 'start' | 'land' | 'stall' | 'card' | 'tax' | 'jam' | 'pot' | 'bus'
export interface Tile {
  k: TileKind
  name: string
  price: number // 0 nếu không mua được
  g: number // vùng đất, -1 nếu không có
}

export const GROUPS = [
  { name: 'Miền Tây', icon: '🌾' },
  { name: 'Biển Nam', icon: '🐚' },
  { name: 'Cao Nguyên', icon: '🌲' },
  { name: 'Biển Trung', icon: '🐟' },
  { name: 'Phố Hội', icon: '🏮' },
  { name: 'Cố Đô', icon: '👑' },
  { name: 'Non Nước', icon: '⛵' },
  { name: 'Miền Bắc', icon: '🌸' },
] as const

const land = (name: string, price: number, g: number): Tile => ({ k: 'land', name, price, g })
const stall = (name: string): Tile => ({ k: 'stall', name, price: 150, g: -1 })
const spot = (k: TileKind, name: string): Tile => ({ k, name, price: 0, g: -1 })

export const TILES: Tile[] = [
  spot('start', 'Xuất Phát'),
  land('Cà Mau', 100, 0),
  spot('card', 'Lật Thẻ'),
  land('Cần Thơ', 120, 0),
  stall('Gánh Chè'),
  land('Vũng Tàu', 140, 1),
  land('Phan Thiết', 160, 1),
  spot('jam', 'Kẹt Xe'),
  land('Pleiku', 180, 2),
  spot('card', 'Lật Thẻ'),
  land('Đà Lạt', 200, 2),
  stall('Bánh Mì'),
  land('Quy Nhơn', 220, 3),
  land('Nha Trang', 240, 3),
  spot('pot', 'Hũ Lì Xì'),
  land('Đà Nẵng', 260, 4),
  spot('card', 'Lật Thẻ'),
  land('Hội An', 280, 4),
  stall('Gánh Phở'),
  land('Phong Nha', 300, 5),
  land('Huế', 320, 5),
  spot('bus', 'Bến Xe'),
  land('Ninh Bình', 340, 6),
  land('Hạ Long', 360, 6),
  spot('card', 'Lật Thẻ'),
  spot('tax', 'Đóng Thuế'),
  land('Sa Pa', 400, 7),
  land('Hà Nội', 450, 7),
]
/** Biểu tượng và tên vùng ghi trên ô */
export const zoneOf = (i: number) => (TILES[i].k === 'stall' ? { name: 'Hàng rong', icon: '🧺' } : GROUPS[TILES[i].g])
export const N = TILES.length
export const START = 0
export const JAM = 7
export const POT = 14
export const BUS = 21

export const LEVEL_NAMES = ['Đất trống', 'Nhà lá', 'Nhà ngói', 'Nhà lầu']
export const MAX_LEVEL = 3
export const groupTiles = (g: number) => TILES.flatMap((t, i) => (g >= 0 && t.g === g ? [i] : []))
export const STALLS = TILES.flatMap((t, i) => (t.k === 'stall' ? [i] : []))

export interface CardInfo {
  name: string
  text: string
  icon: string
  good: boolean
}
export const CARDS: CardInfo[] = [
  { name: 'Trúng vé số', text: 'Nhận 200 xu.', icon: '🎟️', good: true },
  { name: 'Mừng tuổi', text: 'Mỗi người chơi khác tặng bạn 40 xu.', icon: '🧧', good: true },
  { name: 'Thủng lốp', text: 'Vá xe hết 80 xu, bỏ vào Hũ Lì Xì.', icon: '🛞', good: false },
  { name: 'Đãi trà sữa', text: 'Mời mỗi người chơi khác 30 xu.', icon: '🧋', good: false },
  { name: 'Xuôi gió', text: 'Tiến thêm 3 ô.', icon: '⛵', good: true },
  { name: 'Quên đồ', text: 'Quay lại 2 ô.', icon: '🎒', good: false },
  { name: 'Về nhà ăn cơm', text: 'Về Xuất Phát và nhận lương.', icon: '🍚', good: true },
  { name: 'Giờ tan tầm', text: 'Vào thẳng ô Kẹt Xe.', icon: '🚦', good: false },
  { name: 'Người quen', text: 'Lần tới vào đất người khác được miễn tiền thuê.', icon: '🤝', good: true },
  { name: 'Mưa bão', text: 'Người giàu nhất trong các đối thủ bị tốc mái, mất 1 cấp nhà.', icon: '🌪️', good: true },
  { name: 'Thợ khéo tay', text: 'Một ô đất của bạn được xây miễn phí 1 cấp.', icon: '🔨', good: true },
  { name: 'Vé máy bay', text: 'Bay thẳng miễn phí tới ô bạn chọn, không qua Xuất Phát.', icon: '✈️', good: true },
]
