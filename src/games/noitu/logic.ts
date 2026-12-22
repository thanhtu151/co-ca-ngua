// Luật game "Nối Từ": nối tiếng cuối của từ trước thành từ hai tiếng mới, chậm là mất tim, hết tim là bị loại.
//
// Không ai ngồi chờ: người chưa tới lượt (và người đã bị loại) có "dây phụ" riêng để nối liên tục,
// cứ đủ năng lượng là được vật phẩm để cứu mình hoặc phá người đang tới lượt. Hồn ma nối đủ số từ thì hồi sinh một lần.
//
// Các từ đã dùng ghi bằng số thứ tự trong từ điển (3 ký tự) để trạng thái phòng luôn nhỏ.
import type { GameDef } from '../types'
import { DICT_VERSION, bare, getDict, sylKey, type Dict } from './dict'

export const MAX_SEATS = 8
export const READY_MS = 4_000
/** Nghỉ sau khi có người mất tim, để cả bàn kịp xem */
export const PAUSE_MS = 3_000
export const MIN_LIMIT = 5_000
/** Bù độ trễ mạng: từ gửi sát giờ vẫn tính */
export const GRACE_MS = 700
export const VOTE_MS = 8_000
export const ENERGY_MAX = 3
export const ITEMS_MAX = 2
export const REVIVE_WORDS = 8
/** Trả lời nhanh hơn mức này thì được thêm một năng lượng */
export const FAST_MS = 3_000
/** Đầu mỗi chuỗi chưa được nối vào chữ bí */
export const LOCK_FROM = 4
export const MAX_TURNS = 150
const SIDE_KEEP = 80
const TRAIL = 9

/** t: thêm giờ, s: khiên, d: đổi chữ, g: gợi ý, r: hối thúc, c: cà chua */
export type Item = 't' | 's' | 'd' | 'g' | 'r' | 'c'
const ITEMS: Item[] = ['t', 's', 'd', 'g', 'r', 'c']
const GHOST_ITEMS: Item[] = ['r', 'c']

export type EvType = 'word' | 'fast' | 'miss' | 'lock' | 'out' | 'block' | 'revive' | 'yes' | 'no' | 'item'
export interface Ev {
  id: number
  t: EvType
  by: number // người chịu tác động chính
  to: number // người liên quan (-1 nếu không có)
  x: string // từ, hoặc mã vật phẩm
}

export interface NTState {
  v: 1
  dv: number // đợt từ điển của ván (0: danh sách gốc, cũng là ván có người mở trang cũ)
  players: number[]
  bots: number[]
  phase: 'play' | 'vote' | 'over'
  turn: number
  k: number // số thứ tự lượt
  t0: number // lúc bắt đầu tính giờ của lượt (hoặc của cuộc duyệt từ)
  limit: number
  base: number // số giây mỗi lượt do chủ phòng chọn (ms)
  need: string // tiếng phải nối
  trail: string // các tiếng của chuỗi hiện tại, cách nhau bằng dấu cách
  tint: string // ghế đã nối từng tiếng trong trail ('-' là từ mở đầu)
  chain: number // số từ đã nối trong chuỗi
  best: number // chuỗi dài nhất
  used: string
  ask: string // từ đang xin duyệt
  asked: number // lượt đã xin duyệt (mỗi lượt một lần)
  left: number // thời gian còn lại của lượt khi tạm dừng để duyệt
  votes: number[] // [8] 0 chưa bỏ, 1 duyệt, 2 không
  hint: number // số thứ tự từ gợi ý của lượt, -1 nếu chưa có
  hearts: number[]
  shield: number[]
  energy: number[]
  items: string[]
  side: string[] // [8] tiếng cần nối của dây phụ
  sideUsed: string[]
  sideN: number[] // số từ nối được ở dây phụ
  words: number[] // số từ nối được ở lượt chính
  ghost: number[] // số từ đã nối từ lúc bị loại
  revived: number[]
  out: number[] // thứ tự bị loại
  ev: Ev[] // vài sự kiện gần nhất
  seq: number
}

export type NTAction =
  | { t: 'tick'; k: number; now: number }
  | { t: 'word'; k: number; now: number; text: string }
  | { t: 'side'; now: number; text: string }
  | { t: 'skip'; now: number }
  | { t: 'item'; i: Item; k: number; now: number }
  | { t: 'ask'; k: number; now: number; text: string }
  | { t: 'vote'; k: number; now: number; yes: boolean }

/** Từ mở đầu quen thuộc, tiếng sau có nhiều cách nối */
export const SEEDS = (
  'con người,bạn học,gia đình,công nhân,mùa hoa,bữa ăn,cái nhà,trường học,buổi sáng,ngôi sao,bông hoa,dòng nước,' +
  'quả cầu,tình cảm,câu nói,đồ chơi,cửa hàng,quê hương,hạnh phúc,mặt đất,thời gian,tương lai,giấc ngủ,món ăn,' +
  'lời nói,bàn tay,đôi chân,khu nhà,đường đi,tiếng nói,trò chơi,cánh đồng,con đường,cơn mưa,nhà cao,việc làm,' +
  'sân bóng,học sinh,văn hoá,chủ nhân,tâm lí,bài học,cây cầu,phong cảnh,vườn hoa,ánh sáng,mâm cơm,thức ăn,' +
  'ngày sinh,văn phòng,đồng ruộng,hoa quả,quán ăn,mái nhà,lớp học,cô giáo,trà đá,cây cao,núi cao,trang phục,' +
  'ngày công,đoàn quân,tay không,tin báo,hộp bánh,ly nước'
).split(',')

const zeros = () => Array<number>(MAX_SEATS).fill(0)
const blanks = () => Array<string>(MAX_SEATS).fill('')
/** Trang cũ chỉ đọc được 3 ký tự cơ số 36; từ vượt mức đó có ký tự đầu nằm ngoài bảng này nên trang cũ bỏ qua */
const BASE36 = 36 ** 3
const WIDE = 0x100
export const code = (i: number) =>
  i < BASE36
    ? i.toString(36).padStart(3, '0')
    : String.fromCharCode(WIDE + Math.floor((i - BASE36) / 1296)) + ((i - BASE36) % 1296).toString(36).padStart(2, '0')
const pick = <T,>(a: T[], rnd: () => number): T => a[Math.min(a.length - 1, Math.floor(rnd() * a.length))]
const tail = (w: string) => w.slice(w.lastIndexOf(' ') + 1)

export function usedSet(s: string): Set<number> {
  const out = new Set<number>()
  for (let i = 0; i + 3 <= s.length; i += 3) {
    const c = s.charCodeAt(i)
    out.add(c < WIDE ? parseInt(s.slice(i, i + 3), 36) : BASE36 + (c - WIDE) * 1296 + parseInt(s.slice(i + 1, i + 3), 36))
  }
  return out
}

export function alive(s: NTState): number[] {
  return s.players.filter((p) => s.hearts[p] > 0)
}

/** Các từ bắt đầu bằng một tiếng, trong danh sách của đợt dv */
function starts(d: Dict, syl: string, dv: number): number[] {
  const end = d.ends[Math.min(dv, d.ends.length - 1)]
  return (d.first.get(sylKey(syl)) || []).filter((i) => i < end)
}
/** Như trên, nhưng phòng vừa về danh sách gốc ngay lúc phải nối một tiếng chỉ có ở đợt sau thì vẫn cho nối */
function heads(d: Dict, syl: string, dv: number): number[] {
  const l = starts(d, syl, dv)
  return l.length ? l : starts(d, syl, DICT_VERSION)
}

/** Các từ còn nối được từ một tiếng */
export function options(d: Dict, syl: string, used: Set<number>, dv = DICT_VERSION): number[] {
  return starts(d, syl, dv).filter((i) => !used.has(i))
}

/** Nối vào từ này thì người sau hết đường */
function locks(d: Dict, i: number, used: Set<number>, dv: number): boolean {
  return !options(d, tail(d.words[i]), used, dv).some((j) => j !== i)
}

export type Try = { ok: true; i: number; w: string } | { ok: false; why: 'load' | 'empty' | 'head' | 'used' | 'early' | 'unknown'; w: string }

/**
 * Tìm từ người chơi muốn nói. Chỉ cần gõ tiếng sau; gõ cả từ cũng được; gõ không dấu thì tự chọn từ hợp lệ.
 * noLock: đang ở đầu chuỗi, chưa được nối vào chữ bí (trừ khi không còn cách nào khác).
 */
export function resolve(need: string, text: string, used: Set<number>, noLock = false, dv = DICT_VERSION): Try {
  const d = getDict()
  if (!d) return { ok: false, why: 'load', w: '' }
  const parts = text.normalize('NFC').toLowerCase().replace(/[.,!?;:"“”]/g, ' ').trim().split(/[\s-]+/).filter(Boolean)
  if (!parts.length) return { ok: false, why: 'empty', w: '' }
  const isHead = (x: string) => sylKey(x) === sylKey(need) || (x === bare(x) && x === bare(need))
  if (parts.length > 2 || (parts.length === 2 && !isHead(parts[0]))) return { ok: false, why: 'head', w: parts.join(' ').slice(0, 24) }
  const syl = parts[parts.length - 1]
  const all = heads(d, need, dv)
  const exact = all.filter((i) => sylKey(tail(d.words[i])) === sylKey(syl))
  const loose = syl === bare(syl) ? all.filter((i) => bare(tail(d.words[i])) === syl) : []
  const cand = [...new Set([...exact, ...loose])]
  const w = `${need} ${syl}`.slice(0, 24)
  if (!cand.length) return { ok: false, why: 'unknown', w }
  const free = cand.filter((i) => !used.has(i))
  if (!free.length) return { ok: false, why: 'used', w: d.words[cand[0]] }
  const open = free.filter((i) => !locks(d, i, used, dv))
  // gõ đúng một từ có thật thì ưu tiên từ đó, rồi mới tới các từ khớp khi bỏ dấu
  const best = exact.find((i) => free.includes(i)) ?? open[0] ?? free[0]
  if (noLock && locks(d, best, used, dv)) {
    if (open.length) return { ok: true, i: open[0], w: d.words[open[0]] }
    if (all.some((i) => !used.has(i) && !locks(d, i, used, dv))) return { ok: false, why: 'early', w: d.words[best] }
  }
  return { ok: true, i: best, w: d.words[best] }
}

export function tryMain(s: NTState, text: string): Try {
  return resolve(s.need, text, usedSet(s.used), s.chain < LOCK_FROM, s.dv)
}
export function trySide(s: NTState, seat: number, text: string): Try {
  return resolve(s.side[seat], text, usedSet(s.sideUsed[seat]), false, s.dv)
}

function seedWord(rnd: () => number, not: string): string {
  return pick(SEEDS.filter((w) => tail(w) !== not), rnd)
}

function limitFor(s: NTState): number {
  const n = Math.max(2, alive(s).length)
  const cut = Math.floor(s.chain / n) * 1000 + Math.floor(s.k / (s.players.length * 4)) * 1000
  return Math.max(MIN_LIMIT, s.base - cut)
}

function nextAlive(s: NTState, from: number): number {
  const i = s.players.indexOf(from)
  for (let n = 1; n <= s.players.length; n++) {
    const p = s.players[(i + n) % s.players.length]
    if (s.hearts[p] > 0) return p
  }
  return from
}

function say(s: NTState, t: EvType, by: number, to = -1, x = '') {
  s.ev = [...s.ev, { id: (s.ev[s.ev.length - 1]?.id ?? 0) + 1, t, by, to, x }].slice(-6)
}

function begin(s: NTState, seat: number, t0: number) {
  s.phase = 'play'
  s.turn = seat
  s.k++
  s.hint = -1
  s.ask = ''
  s.votes = zeros()
  s.t0 = t0
  s.limit = limitFor(s)
}

function newChain(s: NTState, rnd: () => number) {
  const w = seedWord(rnd, s.need)
  s.need = tail(w)
  s.trail = w
  s.tint = '--'
  s.chain = 0
}

/** Ghế p mất một tim (khiên đỡ thay). Trả true nếu hết ván. */
function hurt(s: NTState, p: number): boolean {
  if (s.shield[p]) {
    s.shield[p] = 0
    say(s, 'block', p)
  } else {
    s.hearts[p]--
    if (s.hearts[p] <= 0) {
      s.hearts[p] = 0
      s.out = [...s.out.filter((x) => x !== p), p]
      s.ghost[p] = 0
      s.items[p] = [...s.items[p]].filter((x) => GHOST_ITEMS.includes(x as Item)).join('')
      say(s, 'out', p)
    }
  }
  return alive(s).length <= 1
}

function gain(s: NTState, p: number, rnd: () => number) {
  s.energy[p] = Math.min(ENERGY_MAX, s.energy[p] + 1)
  refill(s, p, rnd)
}
/** Đủ năng lượng và còn chỗ thì đổi lấy một vật phẩm (khác món đang cầm) */
function refill(s: NTState, p: number, rnd: () => number) {
  if (s.energy[p] < ENERGY_MAX || s.items[p].length >= ITEMS_MAX) return
  const pool = (s.hearts[p] > 0 ? ITEMS : GHOST_ITEMS).filter((i) => !s.items[p].includes(i))
  if (!pool.length) return
  s.items[p] += pick(pool, rnd)
  s.energy[p] = 0
}

/** Ghi từ đã nối rồi chuyển lượt */
function advance(s: NTState, w: string, i: number, now: number, rnd: () => number) {
  const p = s.turn
  const fast = s.phase === 'play' && now - s.t0 < FAST_MS
  if (i >= 0) s.used += code(i)
  s.words[p]++
  s.chain++
  s.best = Math.max(s.best, s.chain)
  s.need = tail(w)
  s.trail = [...s.trail.split(' '), s.need].slice(-TRAIL).join(' ')
  s.tint = (s.tint + p).slice(-TRAIL)
  say(s, fast ? 'fast' : 'word', p, -1, w)
  if (fast) gain(s, p, rnd)
  const d = getDict()
  const next = nextAlive(s, p)
  if (d && !options(d, s.need, usedSet(s.used), s.dv).length) {
    if (i < 0) {
      // từ do cả bàn duyệt: không khoá ai, chỉ đổi chữ mới
      newChain(s, rnd)
      begin(s, next, now)
    } else {
      say(s, 'lock', next, p, w)
      if (hurt(s, next)) return finish(s)
      newChain(s, rnd)
      begin(s, nextAlive(s, next), now + PAUSE_MS)
    }
  } else begin(s, next, now)
  if (s.k > MAX_TURNS) finish(s)
}

function finish(s: NTState) {
  s.phase = 'over'
}

function copy(s: NTState): NTState {
  const c = { ...s } as unknown as Record<string, unknown>
  for (const [k, v] of Object.entries(c)) if (Array.isArray(v)) c[k] = v.slice()
  return c as unknown as NTState
}

/** Người thật khác người đang tới lượt thì được bỏ phiếu duyệt từ */
export function voters(s: NTState): number[] {
  return s.players.filter((p) => p !== s.turn && !s.bots.includes(p))
}

export function deadline(s: NTState): number {
  if (s.phase === 'over') return 0
  return s.phase === 'vote' ? s.t0 + VOTE_MS : s.t0 + s.limit + GRACE_MS
}

function closeVote(s: NTState, now: number, rnd: () => number) {
  const yes = s.votes.filter((v) => v === 1).length
  const no = s.votes.filter((v) => v === 2).length
  if (yes > no) {
    say(s, 'yes', s.turn, -1, s.ask)
    advance(s, s.ask, -1, now, rnd)
    return
  }
  say(s, 'no', s.turn, -1, s.ask)
  s.phase = 'play'
  s.ask = ''
  s.votes = zeros()
  // chạy tiếp phần giờ còn lại, ít nhất 4 giây để kịp nghĩ từ khác
  s.limit = Math.max(4_000, s.left)
  s.t0 = now
}

/** Vật phẩm dùng được ngay lúc này không */
export function canUse(s: NTState, seat: number, i: Item, now: number): boolean {
  if (s.phase === 'over' || !s.items[seat]?.includes(i)) return false
  const live = s.hearts[seat] > 0
  if (i === 's') return live && !s.shield[seat]
  if (s.phase !== 'play') return false
  if (i === 'r') return seat !== s.turn && now >= s.t0 && s.limit - (now - s.t0) > 4_000
  if (i === 'c') return seat !== s.turn
  return seat === s.turn && (i !== 'g' || s.hint < 0)
}

export function apply(s0: NTState, seat: number, a: NTAction, rnd: () => number): NTState | null {
  if (!a || !Number.isFinite(a.now) || s0.phase === 'over' || !s0.players.includes(seat)) return null
  const s = copy(s0)
  s.seq++
  const mine = seat === s.turn
  if ('k' in a && a.k !== s.k) return null
  switch (a.t) {
    case 'tick': {
      if (a.now < deadline(s)) return null
      if (s.phase === 'vote') {
        closeVote(s, a.now, rnd)
        return s
      }
      const p = s.turn
      const d = getDict()
      // cho cả bàn biết đã có thể nối gì
      const opts = d ? options(d, s.need, usedSet(s.used), s.dv).slice(0, 12).filter((i) => d.common[i]) : []
      say(s, 'miss', p, -1, d && opts.length ? d.words[pick(opts, rnd)] : '')
      if (hurt(s, p)) {
        finish(s)
        return s
      }
      newChain(s, rnd)
      begin(s, nextAlive(s, p), a.now + PAUSE_MS)
      if (s.k > MAX_TURNS) finish(s)
      return s
    }
    case 'word': {
      if (!mine || s.phase !== 'play' || a.now > deadline(s)) return null
      const r = tryMain(s, a.text)
      if (!r.ok) return null
      advance(s, r.w, r.i, a.now, rnd)
      return s
    }
    case 'side': {
      if (mine) return null
      const r = trySide(s, seat, a.text)
      if (!r.ok) return null
      s.sideUsed[seat] = (s.sideUsed[seat] + code(r.i)).slice(-3 * SIDE_KEEP)
      s.sideN[seat]++
      s.side[seat] = tail(r.w)
      const d = getDict()
      if (d && !options(d, s.side[seat], usedSet(s.sideUsed[seat]), s.dv).length) s.side[seat] = tail(seedWord(rnd, s.side[seat]))
      if (s.hearts[seat] <= 0 && !s.revived[seat] && ++s.ghost[seat] >= REVIVE_WORDS) {
        s.hearts[seat] = 1
        s.revived[seat] = 1
        s.out = s.out.filter((x) => x !== seat)
        say(s, 'revive', seat)
      }
      gain(s, seat, rnd)
      return s
    }
    case 'skip':
      if (mine) return null
      s.side[seat] = tail(seedWord(rnd, s.side[seat]))
      return s
    case 'item': {
      if (!canUse(s, seat, a.i, a.now)) return null
      s.items[seat] = s.items[seat].replace(a.i, '')
      if (a.i === 't') s.limit += 5_000
      else if (a.i === 's') s.shield[seat] = 1
      else if (a.i === 'd') {
        newChain(s, rnd)
        s.hint = -1
      }
      else if (a.i === 'r') s.limit = Math.max(a.now - s.t0 + 4_000, s.limit - 3_000)
      else if (a.i === 'g') {
        const d = getDict()
        if (!d) return null
        const used = usedSet(s.used)
        const opts = heads(d, s.need, s.dv).filter((i) => !used.has(i) && !locks(d, i, used, s.dv))
        const easy = opts.filter((i) => d.common[i])
        if (!opts.length) return null
        s.hint = pick(easy.length ? easy : opts, rnd)
      }
      say(s, 'item', seat, a.i === 'r' || a.i === 'c' ? s.turn : -1, a.i)
      refill(s, seat, rnd)
      return s
    }
    case 'ask': {
      if (!mine || s.phase !== 'play' || s.asked === s.k || a.now > deadline(s) || !voters(s).length) return null
      const r = tryMain(s, a.text)
      const syl = tail(r.w)
      if (r.ok || r.why !== 'unknown' || !/^\p{L}{1,7}$/u.test(syl)) return null
      s.asked = s.k
      s.left = s.limit - Math.max(0, a.now - s.t0)
      s.phase = 'vote'
      s.ask = r.w
      s.votes = zeros()
      s.t0 = a.now
      return s
    }
    case 'vote': {
      if (s.phase !== 'vote' || !voters(s).includes(seat)) return null
      s.votes[seat] = a.yes ? 1 : 2
      if (voters(s).every((p) => s.votes[p])) closeVote(s, a.now, rnd)
      return s
    }
    default:
      return null
  }
}

// ---------------------------------------------------------------- máy chơi

/** Số giả ngẫu nhiên cố định theo lượt và ghế, để máy không đổi ý mỗi lần được hỏi */
function hash(a: number, b: number): number {
  let h = (Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca6b)) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}

/** Được hỏi khoảng hai lần mỗi giây; không có now nghĩa là hết giờ. 'tick' trước hạn = chưa làm gì. */
export function bot(s: NTState, seat: number, rnd: () => number, now?: number): NTAction {
  const idle: NTAction = { t: 'tick', k: s.k, now: deadline(s) }
  const d = getDict()
  if (now === undefined || !d || s.phase === 'over') return idle
  const items = [...(s.items[seat] || '')] as Item[]
  if (seat === s.turn) {
    if (s.phase !== 'play') return idle
    const el = now - s.t0
    const tired = Math.min(0.4, 0.08 + 0.03 * Math.floor(s.k / s.players.length))
    const stuck = hash(s.k, seat) < tired
    if (stuck) {
      const save = items.find((i) => i === 'd' || i === 't')
      return save && el > s.limit * 0.6 && canUse(s, seat, save, now) ? { t: 'item', i: save, k: s.k, now } : idle
    }
    // nghĩ ra từ rồi còn phải gõ
    if (el < Math.min(2_400 + hash(s.k, seat + 50) * s.limit * 0.45, s.limit - 700)) return idle
    const used = usedSet(s.used)
    const opts = heads(d, s.need, s.dv).filter((i) => !used.has(i))
    const open = opts.filter((i) => !locks(d, i, used, s.dv))
    const easy = open.filter((i) => d.common[i])
    const pool = easy.length ? easy : open.length ? open : opts
    if (!pool.length) return idle
    const lockers = s.chain >= LOCK_FROM ? opts.filter((i) => d.common[i] && !open.includes(i)) : []
    return { t: 'word', k: s.k, now, text: d.words[pick(lockers.length && rnd() < 0.25 ? lockers : pool, rnd)] }
  }
  if (items.length && rnd() < 0.05) {
    const i = items.find((x) => canUse(s, seat, x, now))
    if (i) return { t: 'item', i, k: s.k, now }
  }
  if (rnd() < 0.05) {
    const mine = usedSet(s.sideUsed[seat])
    const opts = heads(d, s.side[seat], s.dv).filter((i) => !mine.has(i))
    if (opts.length) return { t: 'side', now, text: d.words[pick(opts.slice(0, 20), rnd)] }
  }
  return idle
}

// ---------------------------------------------------------------- GameDef

export function newState(seats: number[], rnd: () => number, options?: Record<string, unknown>): NTState {
  const players = [...new Set(seats.filter((x) => Number.isInteger(x) && x >= 0 && x < MAX_SEATS))]
  const secs = Number(options?.seconds)
  const hearts = Number(options?.hearts)
  const bots = Array.isArray(options?.bots) ? (options.bots as unknown[]).map(Number).filter((b) => players.includes(b)) : []
  const w = seedWord(rnd, '')
  const base = ([8, 12, 16].includes(secs) ? secs : 12) * 1000
  const lives = [1, 2, 3].includes(hearts) ? hearts : 2
  return {
    v: 1,
    dv: DICT_VERSION,
    players,
    bots,
    phase: 'play',
    turn: pick(players, rnd),
    k: 1,
    t0: (Number(options?.now) || Date.now()) + READY_MS,
    limit: base,
    base,
    need: tail(w),
    trail: w,
    tint: '--',
    chain: 0,
    best: 0,
    used: '',
    ask: '',
    asked: 0,
    left: 0,
    votes: zeros(),
    hint: -1,
    hearts: zeros().map((_, i) => (players.includes(i) ? lives : 0)),
    shield: zeros(),
    energy: zeros(),
    items: blanks(),
    side: blanks().map((_, i) => (players.includes(i) ? tail(seedWord(rnd, tail(w))) : '')),
    sideUsed: blanks(),
    sideN: zeros(),
    words: zeros(),
    ghost: zeros(),
    revived: zeros(),
    out: [],
    ev: [],
    seq: 0,
  }
}

const num = (x: unknown, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d)
const str = (x: unknown, d = '') => (typeof x === 'string' ? x : d)
/** Mảng 8 ô từ dữ liệu Firebase (có thể thành object có lỗ) */
function dense<T>(x: unknown, conv: (v: unknown) => T): T[] {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
  return Array.from({ length: MAX_SEATS }, (_, i) => conv(o[i]))
}
function seatList(x: unknown): number[] {
  if (!x || typeof x !== 'object') return []
  return [...new Set(Object.values(x).filter((v): v is number => Number.isInteger(v) && v >= 0 && v < MAX_SEATS))]
}

export function normalize(raw: unknown): NTState {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const players = seatList(o.players)
  const need = str(o.need, 'nhà')
  return {
    v: 1,
    dv: Math.max(0, Math.min(DICT_VERSION, num(o.dv))),
    players,
    bots: seatList(o.bots).filter((b) => players.includes(b)),
    phase: o.phase === 'vote' || o.phase === 'over' ? o.phase : 'play',
    turn: num(o.turn, players[0] ?? 0),
    k: num(o.k, 1),
    t0: num(o.t0),
    limit: num(o.limit, 12_000),
    base: num(o.base, 12_000),
    need,
    trail: str(o.trail, need),
    tint: str(o.tint),
    chain: num(o.chain),
    best: num(o.best),
    used: str(o.used),
    ask: str(o.ask),
    asked: num(o.asked),
    left: num(o.left),
    votes: dense(o.votes, (v) => num(v)),
    hint: num(o.hint, -1),
    hearts: dense(o.hearts, (v) => num(v)),
    shield: dense(o.shield, (v) => num(v)),
    energy: dense(o.energy, (v) => num(v)),
    items: dense(o.items, (v) => str(v)),
    side: dense(o.side, (v) => str(v)),
    sideUsed: dense(o.sideUsed, (v) => str(v)),
    sideN: dense(o.sideN, (v) => num(v)),
    words: dense(o.words, (v) => num(v)),
    ghost: dense(o.ghost, (v) => num(v)),
    revived: dense(o.revived, (v) => num(v)),
    out: seatList(o.out),
    ev: Object.values((o.ev && typeof o.ev === 'object' ? o.ev : {}) as Record<string, Partial<Ev>>)
      .filter((e) => e && typeof e === 'object')
      .map((e) => ({ id: num(e.id), t: str(e.t, 'word') as EvType, by: num(e.by), to: num(e.to, -1), x: str(e.x) })),
    seq: num(o.seq),
  }
}

export function result(s: NTState): number[] | null {
  if (s.phase !== 'over') return null
  const live = alive(s).sort((a, b) => s.hearts[b] - s.hearts[a] || s.words[b] + s.sideN[b] - s.words[a] - s.sideN[a] || a - b)
  return [...live, ...s.out.filter((p) => !live.includes(p)).reverse()]
}

export const NoiTu: GameDef<NTState, NTAction> = {
  id: 'noitu',
  name: 'Nối Từ',
  minPlayers: 2,
  maxPlayers: MAX_SEATS,
  newState,
  normalize,
  turn: (s) => (s.phase === 'over' || !s.players.length ? -1 : s.turn),
  apply,
  bot,
  result,
}
