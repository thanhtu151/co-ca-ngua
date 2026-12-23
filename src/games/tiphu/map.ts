// Các bản đồ của "Tỉ Phú Xuyên Việt": bản nào cũng 28 ô, 8 vùng mỗi vùng 2 ô, 3 hàng rong, cùng bậc giá; khác nhau ở địa danh và chỗ đặt ô đặc biệt

export type TileKind = 'start' | 'land' | 'stall' | 'card' | 'tax' | 'jam' | 'pot' | 'bus'
export interface Tile {
  k: TileKind
  name: string
  price: number // 0 nếu không mua được
  g: number // vùng đất, -1 nếu không có
  icon?: string // hình trên ô; bản đồ Xuyên Việt có tranh vẽ riêng nên không cần
}

export interface Zone {
  name: string
  icon: string
}
export interface World {
  name: string
  desc: string
  zones: Zone[]
  stall: Zone
  tiles: Tile[]
}

const PRICES = [100, 120, 140, 160, 180, 200, 220, 240, 260, 280, 300, 320, 340, 360, 400, 450]
const SPOTS: Partial<Record<string, [TileKind, string]>> = {
  S: ['start', 'Xuất Phát'], C: ['card', 'Lật Thẻ'], J: ['jam', 'Kẹt Xe'], P: ['pot', 'Hũ Lì Xì'], B: ['bus', 'Bến Xe'], T: ['tax', 'Đóng Thuế'],
}
/** Xếp ô theo sơ đồ: L đất, H hàng rong, còn lại là ô đặc biệt. Đất cứ 2 ô liền nhau là một vùng, giá tăng dần */
function lay(plan: string, lands: string[], stalls: string[]): Tile[] {
  let l = 0
  let h = 0
  return [...plan].map((c) => {
    const [name, icon] = (c === 'L' ? lands[l] : c === 'H' ? stalls[h++] : '').split('|')
    if (c === 'L') return { k: 'land', name, icon, price: PRICES[l], g: Math.floor(l++ / 2) }
    if (c === 'H') return { k: 'stall', name, icon, price: 150, g: -1 }
    const [k, spot] = SPOTS[c]!
    return { k, name: spot, price: 0, g: -1 }
  })
}
const zones = (...list: string[]): Zone[] =>
  list.map((x) => {
    const [name, icon] = x.split('|')
    return { name, icon }
  })

export const WORLDS: World[] = [
  {
    name: 'Xuyên Việt',
    desc: 'Từ Cà Mau ra Hà Nội',
    zones: zones('Miền Tây|🌾', 'Biển Nam|🐚', 'Cao Nguyên|🌲', 'Biển Trung|🐟', 'Phố Hội|🏮', 'Cố Đô|👑', 'Non Nước|⛵', 'Miền Bắc|🌸'),
    stall: { name: 'Hàng rong', icon: '🧺' },
    tiles: lay(
      'SLCLHLLJLCLHLLPLCLHLLBLLCTLL',
      ['Cà Mau', 'Cần Thơ', 'Vũng Tàu', 'Phan Thiết', 'Pleiku', 'Đà Lạt', 'Quy Nhơn', 'Nha Trang', 'Đà Nẵng', 'Hội An', 'Phong Nha', 'Huế', 'Ninh Bình', 'Hạ Long', 'Sa Pa', 'Hà Nội'],
      ['Gánh Chè', 'Bánh Mì', 'Gánh Phở'],
    ),
  },
  {
    name: 'Sài Gòn',
    desc: 'Dạo phố, chợ và bờ sông',
    zones: zones('Chợ Lớn|🏮', 'Ven Kênh|🛶', 'Phố Đêm|🌃', 'Vui Chơi|🎡', 'Phố Sách|📚', 'Trung Tâm|🏙️', 'Bờ Sông|🌉', 'Phố Mới|🌆'),
    stall: { name: 'Hàng rong', icon: '🧺' },
    tiles: lay(
      'SLLCLHLPLLCLHLBLLCLLHJLCLLTL',
      ['Bình Tây|🏬', 'Chùa Bà|⛩️', 'Thị Nghè|🛶', 'Bình Quới|🌴', 'Bùi Viện|🎸', 'Hồ Con Rùa|🐢', 'Sở Thú|🐘', 'Đầm Sen|🎢', 'Đường Sách|📖', 'Bưu Điện|📮', 'Bến Thành|🕰️', 'Nhà Hát|🎭', 'Bạch Đằng|🚤', 'Cầu Ba Son|🌉', 'Thủ Thiêm|🌇', 'Nam Sài Gòn|🏢'],
      ['Cơm Tấm|🍚', 'Hủ Tiếu|🍜', 'Cà Phê|☕'],
    ),
  },
  {
    name: 'Vũ Trụ',
    desc: 'Mua sao, xây nhà trên Mặt Trăng',
    zones: zones('Nóng Bỏng|☀️', 'Gần Nhà|🏠', 'Hành Tinh Đỏ|🔴', 'Khổng Lồ|🪐', 'Băng Giá|❄️', 'Rìa Xa|🔭', 'Chòm Sao|✨', 'Thiên Hà|🌌'),
    stall: { name: 'Trạm nghỉ', icon: '🛰️' },
    tiles: lay(
      'SLHLCLLBLCLLLHJLCLLTLPLLHCLL',
      ['Sao Thủy|🌑', 'Sao Kim|🌕', 'Mặt Trăng|🌙', 'Trái Đất|🌏', 'Sao Hỏa|🔴', 'Đồi Cát|🏜️', 'Sao Mộc|🟠', 'Sao Thổ|🪐', 'Thiên Vương|🧊', 'Hải Vương|🔵', 'Diêm Vương|🥶', 'Sao Chổi|☄️', 'Bắc Đẩu|⭐', 'Thần Nông|🦂', 'Ngân Hà|🌌', 'Lỗ Đen|🌀'],
      ['Trạm Xăng|⛽', 'Trạm Trà|🧋', 'Trạm Mì|🍜'],
    ),
  },
]
export const N = 28
export const START = 0
export const worldOf = (map: number) => WORLDS[map] ?? WORLDS[0]
/** Vùng ghi trên ô, không có nếu là ô đặc biệt */
export function zoneOf(map: number, i: number): Zone | undefined {
  const w = worldOf(map)
  return w.tiles[i].k === 'stall' ? w.stall : w.zones[w.tiles[i].g]
}
const find = (map: number, ok: (t: Tile) => boolean) => worldOf(map).tiles.flatMap((t, i) => (ok(t) ? [i] : []))
export const groupTiles = (map: number, g: number) => find(map, (t) => g >= 0 && t.g === g)
export const stallTiles = (map: number) => find(map, (t) => t.k === 'stall')
export const jamTile = (map: number) => find(map, (t) => t.k === 'jam')[0]

export const LEVEL_NAMES = ['Đất trống', 'Nhà lá', 'Nhà ngói', 'Nhà lầu']
export const MAX_LEVEL = 3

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
