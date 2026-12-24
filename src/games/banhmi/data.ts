// Số liệu và lời thoại của Bánh Mì Đầu Hẻm. Tiền tính bằng nghìn đồng.
import type { Look } from '../../look/look'

export type Top = 'pate' | 'cha' | 'trung' | 'xiu' | 'chua' | 'ot'
export type Good = 'banh' | 'cha' | 'trung' | 'xiu' | 'cafe'
export type Main = 'cha' | 'trung' | 'xiu'
export type UpId = 'lo' | 'chao' | 'quat' | 'khay' | 'bat' | 'ghe' | 'loa' | 'bien'
export type Weather = 'nang' | 'mua' | 'lanh'

export const TOPS: Top[] = ['pate', 'cha', 'trung', 'xiu', 'chua', 'ot']
export const TOP_NAME: Record<Top, string> = { pate: 'pate', cha: 'chả lụa', trung: 'trứng ốp la', xiu: 'xíu mại', chua: 'đồ chua', ot: 'ớt' }

export const GOODS: Record<Good, { name: string; unit: string; cost: number; from: number; keep: boolean }> = {
  banh: { name: 'Bánh mì', unit: 'ổ', cost: 3, from: 1, keep: false },
  cha: { name: 'Chả lụa', unit: 'phần', cost: 4, from: 1, keep: true },
  trung: { name: 'Trứng gà', unit: 'quả', cost: 3, from: 2, keep: true },
  xiu: { name: 'Xíu mại', unit: 'viên', cost: 5, from: 4, keep: true },
  cafe: { name: 'Cà phê sữa', unit: 'ly', cost: 6, from: 3, keep: true },
}
export const GOOD_LIST = Object.keys(GOODS) as Good[]

/** Than, pate, đồ chua, ớt: trả gọn mỗi sáng, dùng thoải mái cả ngày */
export const DAILY = 12
export const BASE_PRICE = 12
export const MAIN_PRICE: Record<Main, number> = { cha: 8, trung: 7, xiu: 11 }
export const CAFE_PRICE = 15
/** Hết hàng giữa buổi thì chạy qua mua lại của cô hàng xóm, giá gấp đôi */
export const RESCUE = 2
/** Vốn tối thiểu lúc mở mắt dậy, thiếu thì má bù cho */
export const FLOOR = 120

export const UPS: Record<UpId, { name: string; icon: string; text: string; cost: number; from: number }> = {
  lo: { name: 'Bếp than rộng', icon: '🔥', text: 'Nướng ba ổ một lúc', cost: 180, from: 1 },
  khay: { name: 'Khay giữ nóng', icon: '🧺', text: 'Để dành hai ổ giòn, không lo cháy', cost: 260, from: 2 },
  chao: { name: 'Chảo lớn', icon: '🍳', text: 'Chiên hai trứng một lúc', cost: 200, from: 2 },
  ghe: { name: 'Ghế nhựa', icon: '🪑', text: 'Khách ngồi chờ lâu hơn', cost: 320, from: 2 },
  bat: { name: 'Mái bạt', icon: '⛱️', text: 'Mưa không còn làm khách ướt', cost: 220, from: 2 },
  loa: { name: 'Loa báo tiền', icon: '🔔', text: 'Tự đọc số tiền khách chuyển khoản', cost: 200, from: 3 },
  quat: { name: 'Quạt than', icon: '🪭', text: 'Bánh và trứng chín nhanh hơn', cost: 420, from: 3 },
  bien: { name: 'Biển đèn', icon: '💡', text: 'Đông khách hơn', cost: 650, from: 4 },
}
export const UP_LIST = Object.keys(UPS) as UpId[]

export type RegId = 'sau' | 'na' | 'diem' | 'khoa' | 'tam' | 'bong'
export interface Regular {
  id: RegId
  name: string
  look: Look
  shirt: string
  from: number
  who: string
  /** Món quen, lâu dần chỉ nói "như mọi bữa" */
  usual: { tops: Top[]; cafe?: boolean }
  ask: string
  hi: string
  pay?: 'qr' | 'so'
  /** Ba đoạn chuyện, mở khi phục vụ vừa ý 1, 3, 6 lần */
  story: [string, string, string]
  gift: { text: string; money: number }
}
export const STORY_AT = [1, 3, 6]
/** Vừa ý chừng này lần thì khách bắt đầu gọi "như mọi bữa" */
export const USUAL_AT = 2

export const REGULARS: Regular[] = [
  {
    id: 'sau', name: 'Chú Sáu', look: { char: 9, hat: 2, face: 0 }, shirt: '#4f7fb0', from: 1, who: 'thợ hồ, làm nhà cuối hẻm',
    usual: { tops: ['pate', 'cha', 'chua', 'ot'] }, ask: 'Ổ chả đủ món, nhiều ớt cho tỉnh!', hi: 'Trưa nay đổ mái, ăn cho chắc bụng.',
    story: [
      'Chú Sáu xây nhà cho thiên hạ hai mươi năm rồi. Căn cuối hẻm là căn đầu tiên chú xây cho nhà mình.',
      'Chú khoe cái bản vẽ gấp tư trong túi áo. Phòng nhỏ nhất có cửa sổ to nhất, chú để dành cho con gái học bài.',
      'Nhà xong rồi. Chú mang qua mấy viên gạch bông còn dư, lót cho chân xe bánh mì khỏi cập kênh.',
    ],
    gift: { text: 'Chú Sáu lót lại nền, gửi mừng quán', money: 60 },
  },
  {
    id: 'na', name: 'Bé Na', look: { char: 1, hat: 4, face: 0 }, shirt: '#f4f4f0', from: 1, who: 'học lớp ba trường đầu đường',
    usual: { tops: ['pate', 'cha'] }, ask: 'Ổ chả, con hổng ăn đồ chua, hổng ớt!', hi: 'Con sắp trễ học rồi!',
    story: [
      'Bé Na ngày nào cũng đếm tiền hai lần rồi mới đưa. Tiền thối bé bỏ riêng vào túi có khoá kéo.',
      'Bé đang để dành mua xe đạp. Mẹ hứa góp một nửa, nên bé phải lo nửa còn lại, mà phải là màu vàng.',
      'Sáng nay có tiếng chuông leng keng đầu hẻm. Xe vàng. Bé Na chở theo bó hoa giấy tặng quán.',
    ],
    gift: { text: 'Cả lớp Bé Na đặt bánh liên hoan', money: 70 },
  },
  {
    id: 'diem', name: 'Cô Diễm', look: { char: 0, hat: 0, face: 1 }, shirt: '#b56a9c', from: 2, who: 'dạy văn, chấm bài cả lúc chờ',
    usual: { tops: ['pate', 'trung', 'chua'] }, ask: 'Ổ trứng đồ chua, đừng bỏ ớt nha.', hi: 'Còn ba bài nữa là chấm xong.',
    story: [
      'Cô Diễm chấm bài ngay trên yên xe. Có bài văn tả ổ bánh mì hay quá, cô đọc cho cả hàng cùng nghe.',
      'Hoá ra cô từng viết truyện, gửi báo mười hai lần đều bị trả lại. Cô vẫn giữ đủ mười hai lá thư.',
      'Lá thứ mười ba không phải thư từ chối. Truyện của cô được in, tên là "Đầu hẻm có mùi bánh nướng".',
    ],
    gift: { text: 'Cô Diễm mang cả hội bạn văn tới ăn mừng', money: 70 },
  },
  {
    id: 'khoa', name: 'Anh Khoa', look: { char: 11, hat: 9, face: 0 }, shirt: '#3f4a5a', from: 3, who: 'dân văn phòng, luôn luôn trễ',
    usual: { tops: ['pate', 'cha', 'trung', 'chua'], cafe: true }, ask: 'Chả trứng, cà phê sữa. Em họp tới nơi rồi!', hi: 'Sếp vừa nhắn "em tới đâu rồi".', pay: 'qr',
    story: [
      'Anh Khoa nhắn sếp "em đang tới" trong lúc vẫn đứng chờ trứng chín. Trứng thì không biết nói dối giùm.',
      'Anh kể tối nào cũng làm nhạc tới hai giờ sáng nên mới dậy trễ. Anh cho nghe thử, có đoạn thu tiếng xèo xèo của chảo.',
      'Bài hát ra rồi. Mở đầu là tiếng nướng bánh và giọng ai đó gọi "một ổ như mọi bữa". Quán được ghi tên phần cảm ơn.',
    ],
    gift: { text: 'Người nghe nhạc anh Khoa tìm tới quán', money: 90 },
  },
  {
    id: 'tam', name: 'Ông Tám', look: { char: 2, hat: 1, face: 3 }, shirt: '#8a7a55', from: 4, who: 'hưu trí, có con gà hay đi lạc',
    usual: { tops: ['pate', 'xiu', 'ot'] }, ask: 'Ổ xíu mại, thêm miếng ớt, khỏi đồ chua.', hi: 'Con gà của ông có phá gì con không?', pay: 'so',
    story: [
      'Ông Tám bẻ ổ bánh, ghé tai nghe rồi gật gù. "Kêu vậy là được lửa rồi đó con."',
      'Hồi trẻ ông đứng lò bánh mì ba mươi năm. Cái lò đóng cửa ngày ông về hưu, ông vẫn thức dậy lúc ba giờ sáng.',
      'Ông đưa cho cuốn sổ ố vàng ghi cách ủ bột. "Ông giữ hoài cũng không ai nướng. Con giữ thì có."',
    ],
    gift: { text: 'Ông Tám trả đứt sổ nợ cũ, còn cho thêm', money: 90 },
  },
  {
    id: 'bong', name: 'Chị Bống', look: { char: 5, hat: 3, face: 0 }, shirt: '#d9654f', from: 5, who: 'bán xôi đầu kia hẻm, đối thủ',
    usual: { tops: ['trung', 'xiu', 'chua', 'ot'] }, ask: 'Trứng xíu mại, khỏi pate. Mua coi ngon cỡ nào!', hi: 'Chị ăn thử thôi, đừng có mừng.',
    story: [
      'Chị Bống bán xôi đầu kia hẻm, qua mua bánh mà cứ nhìn trước ngó sau. "Đừng kể ai nha."',
      'Bữa mưa lớn, chị chạy qua che giùm cái bạt, miệng vẫn càu nhàu bánh gì mà thơm quá, khách xôi của chị đi hết.',
      'Chị rủ hai quán treo chung một tấm biển: sáng xôi, trưa bánh mì. Từ nay hết là đối thủ.',
    ],
    gift: { text: 'Treo biển chung với chị Bống', money: 100 },
  },
]

export interface News {
  id: string
  head: string
  tip: string
  weather: Weather
  crowd: number
  /** Nhân tỉ lệ được gọi */
  want?: Partial<Record<Main | 'cafe', number>>
  /** Có thêm khách mua hai ổ */
  pairs?: number
  from: number
}
export const NEWS: News[] = [
  { id: 'dau', head: 'Trời đẹp, ngày đầu mở quán', tip: 'Hẻm mình ai cũng ghé coi thử.', weather: 'nang', crowd: 1, from: 1 },
  { id: 'nang', head: 'Nắng chang chang từ sáng', tip: 'Cà phê sẽ chạy hơn mọi ngày.', weather: 'nang', crowd: 1, want: { cafe: 2.2 }, from: 3 },
  { id: 'mua', head: 'Đài báo có mưa rào', tip: 'Khách ít hơn một chút, nhớ canh kéo bạt.', weather: 'mua', crowd: 0.88, from: 2 },
  { id: 'thi', head: 'Trường đầu đường thi học kỳ', tip: 'Phụ huynh mua trứng cho con lấy hên.', weather: 'nang', crowd: 1.1, want: { trung: 2.4 }, from: 2 },
  { id: 'tho', head: 'Công trình cuối hẻm lãnh lương', tip: 'Thợ mua chả, hay mua hai ổ một lượt.', weather: 'nang', crowd: 1, want: { cha: 2.2 }, pairs: 0.3, from: 2 },
  { id: 'lanh', head: 'Trời trở lạnh, hẻm có sương', tip: 'Ai cũng thèm xíu mại nóng.', weather: 'lanh', crowd: 1, want: { xiu: 2.4 }, from: 4 },
  { id: 'chay', head: 'Chung cư bên cạnh cúp nước', tip: 'Không ai nấu ăn được, khách đổ ra hẻm.', weather: 'nang', crowd: 1.25, from: 4 },
  { id: 'thuong', head: 'Một ngày bình thường', tip: 'Mua đều mỗi thứ là vừa.', weather: 'nang', crowd: 1, from: 3 },
]

export type MissionId = 'gion' | 'bove' | 'thoi' | 'thu' | 'tip' | 'chuoi' | 'chay'
export const MISSIONS: Record<MissionId, { text: (n: number) => string; goal: (day: number) => number; pay: number; from: number }> = {
  gion: { text: (n) => `Bán ${n} ổ nướng giòn`, goal: (d) => Math.min(5 + d, 14), pay: 20, from: 1 },
  bove: { text: () => 'Không để ai bỏ về', goal: () => 1, pay: 25, from: 1 },
  thoi: { text: (n) => `Thối tiền đúng ngay ${n} lần`, goal: (d) => Math.min(2 + Math.floor(d / 2), 7), pay: 20, from: 1 },
  thu: { text: (n) => `Thu được ${n}k`, goal: (d) => Math.min(120 + d * 25, 400), pay: 25, from: 2 },
  tip: { text: (n) => `Được bo ${n}k`, goal: (d) => Math.min(8 + d * 2, 30), pay: 20, from: 2 },
  chuoi: { text: (n) => `${n} khách vừa ý liên tiếp`, goal: (d) => Math.min(4 + Math.floor(d / 2), 9), pay: 25, from: 2 },
  chay: { text: () => 'Không làm cháy thứ gì', goal: () => 1, pay: 20, from: 1 },
}

export const NOTES = [1, 2, 5, 10, 20, 50, 100, 200]

export const ASKS: Record<Main, string[]> = {
  cha: ['Cho mình ổ chả nha', 'Một ổ chả, gói mang đi', 'Bánh mì chả nhé'],
  trung: ['Ổ trứng ốp la nha', 'Cho một ổ trứng', 'Bánh mì trứng nhé'],
  xiu: ['Ổ xíu mại nha', 'Cho một ổ xíu mại', 'Xíu mại nóng nhé'],
}
export const SAY = {
  greet: ['Chờ được, cứ từ từ!', 'Thơm quá trời!', 'Lẹ giùm mình chút nha.', 'Mới mở hả? Nhìn ngon đó!'],
  love: ['Giòn rụm!', 'Đúng ý luôn!', 'Mai ghé nữa!', 'Ngon xỉu!'],
  ok: ['Cũng được.', 'Cảm ơn nha.', 'Ăn tạm vậy.'],
  soft: ['Bánh hơi mềm ha.', 'Chưa giòn lắm.'],
  less: ['Thiếu mất rồi nè.', 'Ủa, thiếu món.'],
  extra: ['Mình đâu có kêu cái này.', 'Ủa, dư món rồi.'],
  short: ['Thối thiếu rồi bạn ơi!', 'Ủa, đếm lại giùm.'],
  honest: ['Dư tiền nè, trả bạn.'],
  left: ['Lâu quá, thôi mình đi.', 'Trễ giờ rồi!'],
}
