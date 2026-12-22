// Kho bài hát cho "Đoán Bài Hát".
// - TUNES: bài dân ca / cổ điển đã hết bản quyền, có sẵn giai điệu để đàn trong trình duyệt (không dùng file nhạc).
// - EMOJIS: bài nhạc Việt quen thuộc, chỉ dùng TÊN bài, không kèm giai điệu hay lời (còn bản quyền).
//   Tiếng nhạc do nhạc công tự bấm trên đàn tự do hoặc trống.
import { normText } from '../vedoan/logic'

export interface Note {
  m: number // số MIDI
  d: number // độ dài (phách)
}

export interface Song {
  id: string
  kind: 'tune' | 'emoji' | 'live' // live: quản trò tự nhập tên và mở nhạc ngoài
  title: string
  alias: string[]
  cat: string
  bpm: number // chỉ dùng cho tune
  notes: Note[] // rỗng nếu là emoji
  emoji: string[] // gợi ý sẵn; rỗng nếu là tune
}

const STEP: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }

/** "g4:.5 a4 c5:1": tên nốt + quãng tám, ":độ dài" giữ nguyên cho các nốt sau */
export function parseTune(src: string): Note[] {
  let d = 1
  return src
    .trim()
    .split(/\s+/)
    .map((tok) => {
      const x = /^([a-g])([#b]?)(\d)(?::(\d*\.?\d+))?$/.exec(tok)
      if (!x) throw new Error('Nốt sai: ' + tok)
      if (x[4]) d = Number(x[4])
      return { m: 12 * (Number(x[3]) + 1) + STEP[x[1]] + (x[2] === '#' ? 1 : x[2] === 'b' ? -1 : 0), d }
    })
}

const FOLK = 'Dân ca Việt Nam'
const KIDS = 'Thiếu nhi'
const XMAS = 'Giáng sinh'
const CLASSIC = 'Cổ điển'
const WORLD = 'Quốc tế'

// [tên, tên gọi khác (cách nhau bằng |), chủ đề, nhịp, giai điệu]
// Cao độ các bài dân ca Việt đối chiếu từ cảm âm sáo trúc; trường độ ghi giản lược.
const TUNE_SRC: [string, string, string, number, string][] = [
  ['Bắc kim thang', '', FOLK, 120,
    'e5:.5 d5 c5:1 g4:.5 c5 d5 a4:1 a4:.5 c5 g4:1 g4:.5 a4 c5 g4:1 e5:.5 e5 g5:1 a5:.5 g5 g5 e5:1 e5:.5 e5 e5:1 a4:.5 a4 a4:.25 c5 d5:1 d5:.5 d5 d5:1 e5:.5 e5 a4:.25 c5 g4:1 c5:.5 g4 a4 c5 g4 e5 c5 g4 c5:1.5'],
  ['Trống cơm', '', FOLK, 126,
    'g4:.5 g4 c5 c5 d5 c5 g4:1 g4:.5 f4 g4 c5 g4 c5 c5 c5 g4:1 g4:.5 f4 g4:1 c5:.5 c5 g4:1 g4:.5 f4 g4:1.5 c5:.5 c5 d5 c5 d5 e5:1 c5:.5 c5 d5 c5 d5 e5:1 e5:.5 e5 g4:1 a4:.5 g4:1 a4:.5 g4 a4 g4 a4 c5:1 c5:.5 c5 a4 g4 a4 c5 g4:1.5'],
  ['Lý cây bông', 'ly cay bong|bông xanh bông trắng', FOLK, 112,
    'd5:.5 c5 d5 d5:.25 c5 d5:.5 f5 a4 a4:.25 c5 a4:.5 c5:1 d5:.25 c5 a4 c5 d5:1 d5:.5 d5 c5 f4 c5 a4:.25 c5 d5 c5 a4 c5 d5:1 g4:.5 a4:.25 c5 a4:.5 g4:.25 f4 d4:1 f4:.5 c4 d4:.25 f4 g4 a4 g4:1 g4:.5 a4:.25 c5 a4:.5 g4:.25 f4 d4:1 f4:.5 c4 d4:.25 f4 g4 a4 g4:1.5'],
  ['Inh lả ơi', '', FOLK, 108,
    'a4:1 e4:.5 g4 a4:1.5 g4:.5 g4 e4 d4:1.5 a4:.5 e4 d4 e4 a4:1 a4:.5 g4 e4 g4:1.5 d4:.5 e4 a4 e4 g4:1 g4:.5 e4 d4:1.5 a4:1 e4:.5 g4 a4:1.5 g4:.5 g4 e4 g4:2'],
  ['Bèo dạt mây trôi', '', FOLK, 92,
    'c4:.5 c4 g4:.25 f4 e4 f4 g4:1 a4:.5 g4 g4:1 e4:.5 e4 e4 g4 c4:1 c4:.5 e4 d4 c4 g3:1.5 c4:.5 c4 e4 e4:1 d4:.5 e4 c4:1 d4:.5 e4:.25 g4 c4:.5 g3:1 c4:.5 g3 c4:.25 e4 d4:.5 c4:2'],
  ['Lý cây đa', 'trèo lên quán dốc', FOLK, 112,
    'c5:.5 d5 d5 c5:.25 d5 e5:1 d5:.5 c5:.25 d5 e5:.5 e5:.25 d5 c5:.5 d5 c5 c5:1 d5:.5 c5:.25 d5 e5:.5 e5:.25 d5 c5:.5 d5 c5 c5:1 d5:.5 c5:.25 d5 e5 g5 e5 d5 c5 d5 c5:1 c5:.5 e5 d5 c5 e5:.25 d5 c5:.5 g4 g4:1 c5:.5 c5 g4 g4:1 c5:.5 g4 c5 a4:.25 g4 f4:1.5'],
  ['Qua cầu gió bay', 'yêu nhau cởi áo cho nhau', FOLK, 88,
    'g4:.5 g4:1 f4:.25 g4 a4:.5 g4 f4:.25 g4 a4:.5 g4:1 f4:.5 d4 c4 d4:1.5 d4:.5 c4:1 d4:.5 f4 g4 f4 d4 d4:1 g4:.25 f4 g4:.5 a4 g4:1 c4:.5 d4 f4 d4 c4 d4 f4 g3:1.5'],
  ['Cò lả', 'con cò bay lả bay la', FOLK, 88,
    'c5:.5 g4 g4 c5 g4 c5:.25 d5 c5:1 g4:.25 c5 c5:.5 a4:.25 g4 a4:1 a4:.25 g4 f4:.5 f4 c4 c4 g4:.25 c5:.75 a4:.5 a4:.25 g4 a4 g4 a4 c5 f4:1 f4:.5 g4:.25 c5 a4 g4 a4:.5 g4:.25 c5 f4:1.5'],
  ['Xòe hoa', 'xoè hoa|múa xòe|bùng boong bính boong', FOLK, 120,
    'c4:.5 f4 a4 g4:1.5 g4:.5 g4 a4 d4 f4 f4:1.5 g4:.5 a4 g4 f4 d4 c4 c4:1 g4:.5 a4 d4 f4 g4 f4 d4:1 g4:.5 a4 g4 f4 d4 c4 f4:1.5'],
  ['Đi cấy', 'lên chùa bẻ một cành sen|đi cấy thanh hóa', FOLK, 108,
    'g4:.5 d4 d4:.25 e4 d4:.5 d4 g4:1 g4:.5 d4 d4:.25 e4 d4:.5 d4 g4:1 g4:.5 g4 d4 d4 g4:.25 a4 b4:.5 b4:.25 a4 g4:1 g4:.5 a4 g4 a4 f4 f4 g4 a4 f4:.25 g4 f4:.5 g4:1.5'],
  ['Cây trúc xinh', 'trúc xinh', FOLK, 84,
    'd5:.5 f5:.25 d5 d5:.5 d5:.25 c5 a4:1 a4:.25 c5 d5:.5 d5:.25 c5 a4:1 d5:.25 f5 f5 d5 a4 f5 d5:.5 c5 d5:1.5 a4:.5 d5 d5 d5:.25 c5 a4:.5 a4 a4 a4:.25 b4 a4:.5 d5:1.5'],

  ['Kìa con bướm vàng', 'frère jacques|frere jacques|con bướm vàng|are you sleeping', KIDS, 132,
    'c4:1 d4 e4 c4 c4 d4 e4 c4 e4 f4 g4:2 e4:1 f4 g4:2 g4:.5 a4 g4 f4 e4:1 c4 g4:.5 a4 g4 f4 e4:1 c4 c4 g3 c4:2 c4:1 g3 c4:2'],
  ['Twinkle Twinkle Little Star', 'ngôi sao lấp lánh|ngôi sao nhỏ|twinkle twinkle|abc song|bảng chữ cái|abc', KIDS, 120,
    'c4:1 c4 g4 g4 a4 a4 g4:2 f4:1 f4 e4 e4 d4 d4 c4:2 g4:1 g4 f4 f4 e4 e4 d4:2 g4:1 g4 f4 f4 e4 e4 d4:2'],
  ['Chúc mừng sinh nhật', 'happy birthday|happy birthday to you|mừng sinh nhật|sinh nhật|mừng ngày sinh nhật', KIDS, 112,
    'g4:.75 g4:.25 a4:1 g4 c5 b4:2 g4:.75 g4:.25 a4:1 g4 d5 c5:2 g4:.75 g4:.25 g5:1 e5 c5 b4 a4:1.5 f5:.75 f5:.25 e5:1 c5 d5 c5:2'],
  ['Mary Had a Little Lamb', 'mary có con cừu nhỏ|mary có chú cừu nhỏ|cừu con của mary', KIDS, 132,
    'e4:1 d4 c4 d4 e4 e4 e4:2 d4:1 d4 d4:2 e4:1 g4 g4:2 e4:1 d4 c4 d4 e4 e4 e4 e4 d4 d4 e4 d4 c4:3'],
  ['Cầu London', 'london bridge|london bridge is falling down|cầu luân đôn|cây cầu london', KIDS, 132,
    'g4:1.5 a4:.5 g4:1 f4 e4 f4 g4:2 d4:1 e4 f4:2 e4:1 f4 g4:2 g4:1.5 a4:.5 g4:1 f4 e4 f4 g4:2 d4 g4 e4:1 c4:3'],
  ['Old MacDonald Had a Farm', 'old macdonald|old mcdonald|ông macdonald|nông trại của ông macdonald', KIDS, 144,
    'c5:1 c5 c5 g4 a4 a4 g4:2 e5:1 e5 d5 d5 c5:3 g4:1 c5 c5 c5 g4 a4 a4 g4:2 e5:1 e5 d5 d5 c5:3'],
  ['Row Row Row Your Boat', 'row your boat|row row row|chèo thuyền', KIDS, 160,
    'c4:1.5 c4 c4:1 d4:.5 e4:1.5 e4:1 d4:.5 e4:1 f4:.5 g4:3 c5:.5 c5 c5 g4 g4 g4 e4 e4 e4 c4 c4 c4 g4:1 f4:.5 e4:1 d4:.5 c4:2.5'],

  ['Jingle Bells', 'chuông ngân|tiếng chuông ngân|jingle bell', XMAS, 168,
    'e4:1 e4 e4:2 e4:1 e4 e4:2 e4:1 g4 c4:1.5 d4:.5 e4:4 f4:1 f4 f4:1.5 f4:.5 f4:1 e4 e4 e4:.5 e4 e4:1 d4 d4 e4 d4:2 g4'],
  ['We Wish You a Merry Christmas', 'merry christmas|we wish you|chúc mừng giáng sinh', XMAS, 160,
    'c4:1 f4 f4:.5 g4 f4 e4 d4:1 d4 d4 g4 g4:.5 a4 g4 f4 e4:1 c4 c4 a4 a4:.5 bb4 a4 g4 f4:1 d4 c4:.5 c4 d4:1 g4 e4 f4:2'],
  ['Đêm thánh vô cùng', 'silent night|đêm thánh', XMAS, 100,
    'g4:1.5 a4:.5 g4:1 e4:3 g4:1.5 a4:.5 g4:1 e4:3 d5:2 d5:1 b4:3 c5:2 c5:1 g4:3 a4:2 a4:1 c5:1.5 b4:.5 a4:1 g4:1.5 a4:.5 g4:1 e4:3'],
  ['Joy to the World', 'phúc cho nhân loại|niềm vui đến thế gian', XMAS, 116,
    'c5:1 b4:.75 a4:.25 g4:1.5 f4:.5 e4:1 d4 c4:1.5 g4:.5 a4:1.5 a4:.5 b4:1.5 b4:.5 c5:3'],
  ['Deck the Halls', 'fa la la la la', XMAS, 160,
    'g4:1.5 f4:.5 e4:1 d4 c4 d4 e4 c4 d4:.5 e4 f4 d4 e4:1.5 d4:.5 c4:1 b3 c4:2'],
  ['O Christmas Tree', 'oh christmas tree|cây thông noel|o tannenbaum|cây thông giáng sinh', XMAS, 108,
    'c4:1 f4:.75 f4:.25 f4:1.5 g4:.5 a4:.75 a4:.25 a4:1.5 a4:.5 g4 a4 bb4:1 e4 g4 f4:2'],

  ['Thư gửi Elise', 'fur elise|für elise|for elise|gửi elise', CLASSIC, 132,
    'e5:.5 d#5 e5 d#5 e5 b4 d5 c5 a4:1.5 c4:.5 e4 a4 b4:1.5 e4:.5 g#4 b4 c5:1.5 e4:.5 e5 d#5 e5 d#5 e5 b4 d5 c5 a4:1.5 c4:.5 e4 a4 b4:1.5 e4:.5 c5 b4 a4:2'],
  ['Khúc hoan ca', 'ode to joy|bài ca niềm vui|niềm vui|giao hưởng số 9', CLASSIC, 132,
    'e4:1 e4 f4 g4 g4 f4 e4 d4 c4 c4 d4 e4 e4:1.5 d4:.5 d4:2 e4:1 e4 f4 g4 g4 f4 e4 d4 c4 c4 d4 e4 d4:1.5 c4:.5 c4:2'],
  ['Giao hưởng định mệnh', 'định mệnh|giao hưởng số 5|symphony no 5|beethoven số 5', CLASSIC, 132,
    'g4:.5 g4 g4 eb4:3 f4:.5 f4 f4 d4:3 g4:.5 g4 g4 eb4 ab4 ab4 ab4 g4 eb5 eb5 eb5 c5:2'],
  ['Hành khúc đám cưới', 'nhạc đám cưới|đám cưới|here comes the bride|wedding march|bridal chorus', CLASSIC, 92,
    'c4:1 f4:.75 f4:.25 f4:2 c4:1 g4:.75 e4:.25 f4:2 c4:1 f4:.75 bb4:.25 bb4:1 a4:.75 g4:.25 f4:1 e4:.75 f4:.25 g4:2'],
  ['Hồ thiên nga', 'swan lake', CLASSIC, 100,
    'e5:2 a4:.5 b4 c5 d5 e5:1.5 c5:.5 e5:1.5 c5:.5 e5:1.5 a4:.5 c5 a4 f4 c5 a4:2'],
  ['Hành khúc Thổ Nhĩ Kỳ', 'turkish march|rondo alla turca|thổ nhĩ kỳ', CLASSIC, 100,
    'b4:.25 a4 g#4 a4 c5:1 d5:.25 c5 b4 c5 e5:1 f5:.25 e5 d#5 e5 b5 a5 g#5 a5 b5 a5 g#5 a5 c6:1'],
  ['Canon in D', 'canon|pachelbel canon|canon cung rê', CLASSIC, 120,
    'f#5:2 e5 d5 c#5 b4 a4 b4 c#5 d5:1 f#5 a5 g5 f#5 d5 f#5 e5 d5 b4 d5 a5 g5 b5 a5 g5'],
  ['Dòng Danube xanh', 'sông danube xanh|the blue danube|blue danube|danube', CLASSIC, 160,
    'c4:1 c4 e4 g4 g4:2 g5:1 g5:2 e5:1 e5:2 c4:1 c4 e4 g4 g4:2 g5:1 g5:2 f5:1 f5:2'],
  ['Mùa xuân (Vivaldi)', 'mùa xuân|bốn mùa|four seasons|spring|vivaldi', CLASSIC, 108,
    'c5:.5 e5 e5 e5 d5:.25 c5 g5:1.5 g5:.25 f5 e5:.5 e5 e5 d5:.25 c5 g5:1.5'],
  ['Khúc hát ru Brahms', 'hát ru|brahms lullaby|lullaby|bài hát ru', CLASSIC, 84,
    'e4:.5 e4 g4:2 e4:.5 e4 g4:2 e4:.5 g4 c5:1 b4:1.5 a4:.5 a4:1 g4 d4:.5 e4 f4:1 d4 d4:.5 e4 f4:2 d4:.5 f4 b4 a4 g4:1 b4 c5:2'],

  ['Bella Ciao', 'bela ciao|bella chao', WORLD, 132,
    'e4:.5 a4 b4 c5 a4:2 e4:.5 a4 b4 c5 a4:2 e4:.5 a4 b4 c5:1 b4:.5 a4 c5:1 b4:.5 a4 e5:1 e5 e5:1.5'],
  ['Nhạc xếp hình Tetris', 'tetris|nhạc tetris|korobeiniki|xếp hình|nhạc xếp hình', WORLD, 144,
    'e5:1 b4:.5 c5 d5:1 c5:.5 b4 a4:1 a4:.5 c5 e5:1 d5:.5 c5 b4:1.5 c5:.5 d5:1 e5 c5 a4 a4:2'],
  ['Auld Lang Syne', 'bài ca tạm biệt|tạm biệt năm cũ|auld lang', WORLD, 104,
    'c4:1 f4:1.5 f4:.5 f4:1 a4 g4:1.5 f4:.5 g4:1 a4 f4:1.5 f4:.5 a4:1 c5 d5:3 d5:1 c5:1.5 a4:.5 a4:1 f4 g4:1.5 f4:.5 g4:1 a4 f4:1.5 d4:.5 d4:1 c4 f4:2'],
  ['Oh Susanna', 'susanna|oh! susanna', WORLD, 104,
    'c4:.25 d4 e4:.5 g4 g4:.75 a4:.25 g4:.5 e4 c4:.75 d4:.25 e4:.5 e4 d4 c4 d4:1.5 c4:.25 d4 e4:.5 g4 g4:.75 a4:.25 g4:.5 e4 c4:.75 d4:.25 e4:.5 e4 d4 d4 c4:1.5'],
  ['Yankee Doodle', 'yankee', WORLD, 176,
    'c5:1 c5 d5 e5 c5 e5 d5 g4 c5 c5 d5 e5 c5:2 b4:1 g4 c5 c5 d5 e5 f5 e5 d5 c5 b4 g4 a4 b4 c5:2 c5'],
  ['La Cucaracha', 'cucaracha|con gián', WORLD, 132,
    'c4:.5 c4 c4 f4:1.5 a4:1 c4:.5 c4 c4 f4:1.5 a4:1.5 f4:1 f4:.5 e4 e4 d4 d4 c4:2'],
  ['Quốc ca Pháp', 'la marseillaise|marseillaise', WORLD, 108,
    'd4:.25 d4:.5 d4:.25 g4:1 g4 a4 a4 d5:1.5 b4:.5 g4:.75 g4:.25 b4:.75 g4:.25 e4:1 c5:2 a4:.75 f#4:.25 g4:2'],
  ['Điệu Can Can', 'can can|cancan', WORLD, 152,
    'c4:2 d4:.5 f4 e4 d4 g4:1 g4 g4:.5 a4 e4 f4 d4:1 d4 d4:.5 f4 e4 d4 c4 c5 b4 a4 g4 f4 e4 d4 c4:1.5'],
  ['Amazing Grace', '', WORLD, 92,
    'd4:1 g4:2 b4:.5 g4 b4:2 a4:1 g4:2 e4:1 d4:2 d4:1 g4:2 b4:.5 g4 b4:2 a4:1 d5:3'],
]

const VPOP = 'Nhạc trẻ'
const TET = 'Nhạc Tết'
const HOME = 'Gia đình, thiếu nhi'

const EMOJI_SRC: [string, string, string, string][] = [
  ['Em của ngày hôm qua', '', VPOP, '👧 📅 ⬅️'],
  ['Lạc trôi', '', VPOP, '🧭 ❓ 🛶 🌊'],
  ['Nơi này có anh', '', VPOP, '📍 👦'],
  ['Chạy ngay đi', '', VPOP, '🏃 💨 ⚠️'],
  ['Hãy trao cho anh', '', VPOP, '🎁 👉 👦'],
  ['Muộn rồi mà sao còn', '', VPOP, '⏰ 🌙 ❓'],
  ['Cơn mưa ngang qua', '', VPOP, '🌧️ ➡️'],
  ['Nắng ấm xa dần', '', VPOP, '☀️ 🔥 👋'],
  ['Có chắc yêu là đây', '', VPOP, '❓ ❤️ 📍'],
  ['Đừng làm trái tim anh đau', '', VPOP, '🚫 👦 💔'],
  ['See tình', '', VPOP, '👀 ❤️'],
  ['Để Mị nói cho mà nghe', '', VPOP, '👧 🗣️ 👂'],
  ['Bống bống bang bang', '', VPOP, '🐟 🐟 💥 💥'],
  ['Bài này chill phết', '', VPOP, '🎵 😎 ❄️'],
  ['Hai triệu năm', '2 triệu năm', VPOP, '2️⃣ 💰 📅'],
  ['Trốn tìm', '', VPOP, '🙈 🔍'],
  ['Lớn rồi còn khóc nhè', '', VPOP, '👨 😭 👶'],
  ['Chiếc khăn gió ấm', '', VPOP, '🧣 💨 🔥'],
  ['Cơn mưa tình yêu', '', VPOP, '🌧️ ❤️'],
  ['Sóng gió', '', VPOP, '🌊 💨'],
  ['Hoa hải đường', '', VPOP, '🌺 🌊 🛣️'],
  ['Nàng thơ', '', VPOP, '👩 📜'],
  ['Ánh nắng của anh', '', VPOP, '☀️ 👦'],
  ['Phía sau một cô gái', '', VPOP, '👤 1️⃣ 👧'],
  ['Có em chờ', '', VPOP, '👧 ⏳'],
  ['Anh nhà ở đâu thế', '', VPOP, '👦 🏠 ❓'],
  ['Duyên âm', '', VPOP, '👻 ❤️'],
  ['Đưa nhau đi trốn', '', VPOP, '👫 🏃 🙈'],
  ['Mình cưới nhau đi', '', VPOP, '👫 💍'],
  ['Cưới thôi', '', VPOP, '💒 👍'],
  ['Ngày mai em đi', '', VPOP, '📅 ➡️ 👧 ✈️'],
  ['Tháng tư là lời nói dối của em', '', VPOP, '4️⃣ 📅 🤥 👧'],
  ['Bông hoa đẹp nhất', '', VPOP, '🌹 🥇'],
  ['Đếm ngày xa em', '', VPOP, '🔢 📅 👋 👧'],
  ['Hơn cả yêu', '', VPOP, '➕ ❤️'],
  ['Buồn của anh', '', VPOP, '😢 👦'],
  ['Đom đóm', '', VPOP, '🌙 ✨ 🐛'],
  ['Thủy triều', 'thuỷ triều', VPOP, '🌊 🌕 ⬆️'],
  ['Vợ người ta', '', VPOP, '👰 👨 😢'],
  ['Em gái mưa', '', VPOP, '👧 🌧️'],
  ['Người lạ ơi', '', VPOP, '👤 ❓ 👋'],
  ['Hoa nở không màu', '', VPOP, '🌸 🚫 🎨'],
  ['Gieo quẻ', '', VPOP, '🎲 🔮'],
  ['Bật tình yêu lên', '', VPOP, '💡 ❤️ ⬆️'],
  ['Ngôi nhà hoa hồng', '', VPOP, '🏠 🌹'],
  ['Cắt đôi nỗi sầu', '', VPOP, '✂️ 2️⃣ 😢'],
  ['Ngủ một mình', '', VPOP, '😴 1️⃣ 👤'],
  ['Mặt trời của em', '', VPOP, '☀️ 👧'],
  ['Mang tiền về cho mẹ', '', HOME, '💰 🏠 👩'],
  ['Đi về nhà', '', HOME, '🚶 🏠'],
  ['Gánh mẹ', '', HOME, '💪 👩'],
  ['Nhật ký của mẹ', '', HOME, '📔 👩'],
  ['Ba kể con nghe', '', HOME, '👨 🗣️ 👶 👂'],
  ['Cả nhà thương nhau', 'ba thương con', HOME, '🏠 👨 👩 👶 ❤️'],
  ['Một con vịt', '', HOME, '1️⃣ 🦆'],
  ['Cháu lên ba', '', HOME, '👶 ⬆️ 3️⃣'],
  ['Con cò bé bé', '', HOME, '🕊️ 👶'],
  ['Bụi phấn', '', HOME, '👨‍🏫 ✏️ 💨'],
  ['Nối vòng tay lớn', '', HOME, '🤝 ⭕ 🌏'],
  ['Ngày Tết quê em', '', TET, '📅 🧧 🏡 👧'],
  ['Tết đong đầy', '', TET, '🧧 💯'],
  ['Long phụng sum vầy', '', TET, '🐉 🦚 👫'],
  ['Happy New Year', 'happy new year abba', TET, '😀 🆕 📅 🎉'],
  ['Last Christmas', '', XMAS, '⬅️ 🎄 💔'],
]

const idOf = (title: string) => normText(title).replace(/ /g, '-')
const split = (s: string) => s.split('|').filter(Boolean)

export const TUNES: readonly Song[] = TUNE_SRC.map(([title, alias, cat, bpm, src]) => ({
  id: idOf(title), kind: 'tune', title, alias: split(alias), cat, bpm, notes: parseTune(src), emoji: [],
}))
export const EMOJIS: readonly Song[] = EMOJI_SRC.map(([title, alias, cat, e]) => ({
  id: idOf(title), kind: 'emoji', title, alias: split(alias), cat, bpm: 0, notes: [], emoji: e.split(' '),
}))
export const SONGS: readonly Song[] = [...TUNES, ...EMOJIS]

const BY_ID = new Map(SONGS.map((s) => [s.id, s]))
export function songById(id: string): Song | null {
  return BY_ID.get(id) ?? null
}

/** Bàn phím emoji của người diễn: chỉ các hình này được gửi, nên không gõ chữ để lộ đáp án được */
export const EMOJI_KEYS: readonly string[] = [
  ...new Set([
    ...'👧 👦 👩 👨 👶 👫 👤 👰 👻 👨‍🏫 ❤️ 💔 💍 💒 😀 😎 😢 😭 😴 🤥 😡 🤪 👀 👂 🗣️ 👋 👉 👍 💪 🤝'.split(' '),
    ...'🏃 🚶 💃 🙈 🔍 ❓ 🚫 ⚠️ ⬅️ ➡️ ⬆️ ⬇️ ➕ 📍 🧭 0️⃣ 1️⃣ 2️⃣ 3️⃣ 4️⃣ 5️⃣ 🔢 💯 🆕 🥇 📅 ⏰ ⏳'.split(' '),
    ...'☀️ 🌙 🌕 ⭐ ✨ 🌧️ ❄️ 🌈 💨 🔥 🌊 🌏 🌹 🌸 🌺 🍀 🌳 🎄 🏠 🏡 🏙️ 🛣️ 🛶 ✈️ 🚗'.split(' '),
    ...'🐟 🦆 🕊️ 🐱 🐶 🐴 🐛 🦋 🐉 🦚 🎵 🎤 🎸 🥁 🎁 🎉 🧧 💰 📜 📔 ✏️ 📱 💡 ✂️ 🎨 🎲 🔮 🧣 👗 🍚 ☕ 🍷 💥 ⭕'.split(' '),
    ...EMOJIS.flatMap((s) => s.emoji),
  ]),
]
