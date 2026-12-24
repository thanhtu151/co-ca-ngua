// Nhân vật người chơi tự chọn: con vật (hoặc bé trai, bé gái), đồ đội đầu, đồ đeo mặt.
// Gói gọn thành một số từ 1 tới 560 (0 = không chọn, giữ hình có sẵn theo ghế) và để trong phần cài đặt của phòng,
// mỗi người một khoá lk_<mã người chơi>, vì luật máy chủ không cho thêm gì vào ghế và cờ cá ngựa chỉ nhận số tới 600.
import { getItem, setItem } from '../storage'

export const CHARS = ['Mèo', 'Thỏ', 'Gấu', 'Ếch', 'Cún', 'Heo', 'Gà con', 'Gấu trúc', 'Hổ', 'Trâu', 'Khỉ', 'Cáo', 'Bé trai', 'Bé gái']
export const HATS = ['Không đội', 'Nón lá', 'Mũ lưỡi trai', 'Vương miện', 'Nơ', 'Mũ len', 'Mũ sinh nhật', 'Hoa mai', 'Mũ Noel', 'Tai nghe']
export const FACES = ['Không đeo', 'Kính tròn', 'Kính râm', 'Ria mép']
export const FROG = 3

export interface Look {
  char: number
  hat: number
  face: number
}

const MAX = CHARS.length * HATS.length * FACES.length

export const encode = (l: Look) => 1 + l.char + CHARS.length * (l.hat + HATS.length * l.face)

/** Số lạ hoặc 0 → null (giữ hình theo ghế) */
export function decode(code: unknown): Look | null {
  if (typeof code !== 'number' || !Number.isInteger(code) || code < 1 || code > MAX) return null
  const n = code - 1
  return { char: n % CHARS.length, hat: Math.floor(n / CHARS.length) % HATS.length, face: Math.floor(n / (CHARS.length * HATS.length)) }
}

export function lookName(l: Look | null) {
  if (!l) return 'Theo màu ghế'
  return [CHARS[l.char], ...(l.hat ? [HATS[l.hat].toLowerCase()] : []), ...(l.face ? [FACES[l.face].toLowerCase()] : [])].join(', ')
}

export const randomLook = (rnd: () => number = Math.random): Look => ({
  char: Math.floor(rnd() * CHARS.length),
  hat: Math.floor(rnd() * HATS.length),
  face: rnd() < 0.5 ? 0 : 1 + Math.floor(rnd() * (FACES.length - 1)),
})

// ---------------------------------------------------------------- nhớ trên máy, dùng chung cho mọi game

const STORE = 'ccn_look'
export function loadLook(): number {
  const n = Number(getItem(STORE))
  return decode(n) ? n : 0
}
export const saveLook = (code: number) => setItem(STORE, String(code))

// ---------------------------------------------------------------- trong phòng

const PREFIX = 'lk_'
/** Khoá trong phần cài đặt của phòng, tối đa 24 ký tự theo luật máy chủ */
export const lookKey = (uid: string) => PREFIX + uid.slice(0, 16)

type Seats = ({ id: string } | null)[]
type Opts = Record<string, unknown>

/** Nhân vật của từng ghế; máy và người chưa chọn là 0. Ghế người chơi đang nhờ máy đánh hộ vẫn giữ nhân vật. */
export const looksOf = (seats: Seats, opts: Opts): number[] =>
  seats.map((s) => {
    const code = s ? opts[lookKey(s.id)] : 0
    return decode(code) ? (code as number) : 0
  })

/** Phần cài đặt sau khi `uid` chọn `code`, bỏ luôn nhân vật của người không còn ngồi. null = không có gì đổi */
export function withLook<T extends object>(seats: Seats, opts: T, uid: string, code: number): T | null {
  if (!seats.some((s) => s?.id === uid)) return null
  const mine = lookKey(uid)
  if (((opts as Opts)[mine] ?? 0) === code) return null
  const keep = new Set(seats.flatMap((s) => (s ? [lookKey(s.id)] : [])))
  const out: Opts = Object.fromEntries(Object.entries(opts).filter(([k]) => !k.startsWith(PREFIX) || (keep.has(k) && k !== mine)))
  if (code) out[mine] = code
  return out as T
}

// Phòng đang mở ghi vào đây, các bàn chơi đọc theo số ghế lúc vẽ. Mỗi trang chỉ có một phòng.
let current: number[] = []
export const setLooks = (codes: number[]) => void (current = codes)
/** Nhân vật người ở ghế này đã chọn, null = vẽ hình có sẵn theo ghế */
export const lookOf = (seat: number): Look | null => decode(current[seat])
