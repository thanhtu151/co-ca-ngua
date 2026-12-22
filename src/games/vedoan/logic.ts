// Luật game "Vẽ Vời Đoán Ý": mỗi lượt một người vẽ, những người còn lại gõ đáp án.
// Trạng thái là JSON thuần; thời gian luôn do người gọi truyền vào qua `now` (ms) trong hành động.
// Nét vẽ KHÔNG nằm trong trạng thái (xem strokes.ts).
import type { GameDef } from '../types'
import { DOODLE_WORDS } from './doodleWords'
import { ALL_WORDS, WORDS, levelOf } from './words'

export const MAX_SEATS = 8
export const CHOOSE_MS = 12_000
export const REVEAL_MS = 5_000
export const ROUND_CHOICES = [1, 2, 3] as const
export const DRAW_CHOICES = [60, 80, 100] as const
export const MAX_GUESS_LEN = 60
/** Mọi người thật đã đoán đúng: máy còn chừng này để chốt nốt */
export const BOT_WRAP_MS = 3_500
export const FEED_MAX = 40
export const LOG_MAX = 30
/** Điểm người vẽ nhận cho mỗi người đoán đúng */
export const DRAWER_PTS = 20
/** Thưởng thêm cho người đoán đúng thứ 1, 2, 3 */
export const ORDER_BONUS = [10, 6, 3]

export type Phase = 'choose' | 'draw' | 'reveal' | 'over'

/** Một dòng trong khung chat đoán:
 * - {seat, text}: đoán sai (công khai)
 * - {seat, ok:true}: đoán đúng (không lộ chữ)
 * - {seat, near:true}: gần đúng (chỉ người đó thấy "Gần đúng rồi!", người khác thấy "đang rất gần")
 * - {seat, sys:'turn'}: seat bắt đầu vẽ; {seat:-1, sys:'reveal', text}: đáp án cuối lượt
 */
export interface FeedItem {
  seat: number
  text?: string
  ok?: boolean
  near?: boolean
  sys?: 'turn' | 'reveal' | 'skip'
}

export interface VDState {
  v: 1
  players: number[] // các ghế chơi, theo thứ tự vẽ
  bots: number[] // các ghế do máy chơi
  host: number // ghế được quyền bỏ qua lượt
  rounds: number
  drawSec: number
  round: number // 1-based
  idx: number // vị trí người vẽ trong players
  phase: Phase
  drawer: number // -1 khi hết ván
  options: string[] // 3 từ để chọn (chỉ giao diện người vẽ hiện ra)
  word: string // '' khi đang chọn
  hintIdx: number[] // vị trí ký tự sẽ được mở dần (theo thứ tự)
  hints: number // số gợi ý đã mở
  t0: number // thời điểm bắt đầu pha (ms); 0 = chưa bắt đầu đồng hồ
  dur: number // độ dài pha (ms)
  guessedBy: number[] // [8] điểm người đoán đúng nhận ở lượt này; 0 = chưa đoán đúng
  gotOrder: number[] // thứ tự ghế đoán đúng lượt này
  gained: number[] // [8] điểm mỗi ghế nhận ở lượt này (gồm người vẽ)
  scores: number[] // [8]
  feed: FeedItem[]
  log: string[]
  used: string[] // từ đã xuất hiện (tránh lặp)
  seq: number
}

export type VDAction =
  | { t: 'tick'; now: number }
  | { t: 'choose'; i: number; now: number }
  | { t: 'guess'; text: string; now: number }
  | { t: 'skip'; now: number }

// ---------------------------------------------------------------- so khớp chữ

/** Chuẩn hoá để so khớp: chữ thường, bỏ dấu tiếng Việt, bỏ ký tự lạ, gộp khoảng trắng */
export function normText(s: string): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const CLASSIFIERS = new Set(['con', 'cai', 'chiec', 'qua', 'trai'])

/** Khoá so khớp: bỏ loại từ đứng đầu ("con mèo" ~ "mèo") và bỏ khoảng trắng ("ca phe" ~ "caphe") */
export function matchKey(s: string): string {
  const parts = normText(s).split(' ').filter(Boolean)
  if (parts.length > 1 && CLASSIFIERS.has(parts[0])) parts.shift()
  return parts.join('')
}

export function isCorrect(guess: string, word: string): boolean {
  const g = matchKey(guess)
  return g.length > 0 && g === matchKey(word)
}

export function editDistance(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[b.length]
}

/** Gần đúng: lệch 1 ký tự, hoặc giống ≥ 70% (khi đáp án đủ dài) */
export function isNear(guess: string, word: string): boolean {
  const g = matchKey(guess)
  const w = matchKey(word)
  if (!g || g === w) return false
  const d = editDistance(g, w)
  if (d <= 1) return true
  const L = Math.max(g.length, w.length)
  return w.length >= 5 && 1 - d / L >= 0.7
}

// ---------------------------------------------------------------- gợi ý

export function isLetter(ch: string): boolean {
  return /[\p{L}\p{N}]/u.test(ch)
}

/** Các ô gợi ý theo từng từ: ký tự đã mở hoặc null (gạch dưới). Ký tự không phải chữ luôn hiện. */
export function hintSlots(word: string, revealed: number[]): (string | null)[][] {
  const chars = [...word]
  const open = new Set(revealed)
  const out: (string | null)[][] = [[]]
  chars.forEach((ch, i) => {
    if (ch === ' ') {
      if (out[out.length - 1].length) out.push([])
      return
    }
    out[out.length - 1].push(!isLetter(ch) || open.has(i) ? ch : null)
  })
  return out.filter((w) => w.length)
}

/** Số gợi ý nên mở tại thời điểm now (≥50% → 1, ≥75% → 2) */
export function hintsDue(s: VDState, now: number): number {
  if (s.phase !== 'draw' || !s.t0 || !s.dur) return s.hints
  const f = (now - s.t0) / s.dur
  const due = f >= 0.75 ? 2 : f >= 0.5 ? 1 : 0
  return Math.max(s.hints, Math.min(due, s.hintIdx.length))
}

/** Vị trí ký tự đang mở (dùng cho giao diện; có thể mở trước khi tick tới nhờ now) */
export function revealedAt(s: VDState, now: number): number[] {
  return s.hintIdx.slice(0, hintsDue(s, now))
}

// ---------------------------------------------------------------- tiện ích

export function deadline(s: VDState): number {
  return s.t0 ? s.t0 + s.dur : 0
}

export function remainingMs(s: VDState, now: number): number {
  if (s.phase === 'over') return 0
  if (!s.t0) return s.dur
  return Math.max(0, s.t0 + s.dur - now)
}

/** Khoá danh sách nét vẽ của lượt hiện tại: nên lưu nét ở strokes/$strokeKey để mỗi lượt có bảng sạch */
export function strokeKey(s: VDState): string {
  return `r${s.round}d${s.idx}`
}

function pickInt(rnd: () => number, n: number): number {
  return Math.min(n - 1, Math.max(0, Math.floor(rnd() * n)))
}

/** 3 từ: cố gắng mỗi mức độ một từ, tránh từ đã dùng */
/** Nhớ đủ cả kho từ (để không lặp tới khi hết kho), kể cả qua các ván sau của cùng phòng */
export const USED_MAX = ALL_WORDS.length

/** Từ đã ra ở các ván trước (truyền qua newState: options.used) */
export function usedFrom(x: unknown): string[] {
  if (!Array.isArray(x)) return []
  const known = new Set(ALL_WORDS)
  return x.filter((w): w is string => typeof w === 'string' && known.has(w)).slice(-USED_MAX)
}

export function pickOptions(used: string[], rnd: () => number): string[] {
  const usedSet = new Set(used)
  const out: string[] = []
  for (let lv = 0; lv < 3; lv++) {
    let pool = WORDS[lv].filter((w) => !usedSet.has(w) && !out.includes(w))
    if (!pool.length) {
      // hết từ mới ở mức này: lấy những từ đã lâu chưa ra (nửa cũ nhất)
      const last = new Map(used.map((w, i) => [w, i]))
      const old = WORDS[lv].filter((w) => !out.includes(w)).sort((a, b) => (last.get(a) ?? -1) - (last.get(b) ?? -1))
      pool = old.slice(0, Math.max(1, Math.ceil(old.length / 2)))
    }
    out.push(pool[pickInt(rnd, pool.length)])
  }
  return out
}

/** Từ cho máy vẽ: chỉ lấy từ có tranh, ưu tiên từ chưa ra; hết thì lấy trong nửa đã lâu chưa ra */
export function pickBotWord(used: string[], rnd: () => number): string {
  const last = new Map(used.map((w, i) => [w, i]))
  let pool = DOODLE_WORDS.filter((w) => !last.has(w))
  if (!pool.length) pool = [...DOODLE_WORDS].sort((a, b) => last.get(a)! - last.get(b)!).slice(0, Math.ceil(DOODLE_WORDS.length / 2))
  return pool[pickInt(rnd, pool.length)]
}

function pickHints(word: string, rnd: () => number): number[] {
  const pos = [...word].map((ch, i) => (isLetter(ch) ? i : -1)).filter((i) => i >= 0)
  const want = pos.length <= 2 ? 0 : pos.length <= 4 ? 1 : 2
  const out: number[] = []
  while (out.length < want && pos.length) out.push(pos.splice(pickInt(rnd, pos.length), 1)[0])
  return out
}

/** Điểm người đoán: 40 → 100 theo thời gian còn lại, cộng thưởng thứ tự */
export function guessPoints(remaining: number, dur: number, order: number): number {
  const f = dur > 0 ? Math.min(1, Math.max(0, remaining / dur)) : 0
  return Math.round(40 + 60 * f) + (ORDER_BONUS[order] ?? 0)
}

function zeros(): number[] {
  return Array(MAX_SEATS).fill(0)
}

function clone(s: VDState): VDState {
  return {
    ...s,
    players: s.players.slice(),
    bots: s.bots.slice(),
    options: s.options.slice(),
    hintIdx: s.hintIdx.slice(),
    guessedBy: s.guessedBy.slice(),
    gotOrder: s.gotOrder.slice(),
    gained: s.gained.slice(),
    scores: s.scores.slice(),
    feed: s.feed.slice(),
    log: s.log.slice(),
    used: s.used.slice(),
  }
}

function pushFeed(s: VDState, f: FeedItem) {
  s.feed.push(f)
  if (s.feed.length > FEED_MAX) s.feed = s.feed.slice(-FEED_MAX)
}
function pushLog(s: VDState, l: string) {
  s.log.push(l)
  if (s.log.length > LOG_MAX) s.log = s.log.slice(-LOG_MAX)
}

function startChoose(s: VDState, now: number, rnd: () => number) {
  s.phase = 'choose'
  s.drawer = s.players[s.idx]
  s.options = s.bots.includes(s.drawer) ? [pickBotWord(s.used, rnd)] : pickOptions(s.used, rnd)
  s.used = [...s.used.filter((w) => !s.options.includes(w)), ...s.options].slice(-USED_MAX)
  s.word = ''
  s.hintIdx = []
  s.hints = 0
  s.t0 = now
  s.dur = CHOOSE_MS
  s.guessedBy = zeros()
  s.gotOrder = []
  s.gained = zeros()
  pushFeed(s, { seat: s.drawer, sys: 'turn' })
}

function startDraw(s: VDState, i: number, now: number, rnd: () => number) {
  s.word = s.options[i]
  s.hintIdx = pickHints(s.word, rnd)
  s.hints = 0
  s.phase = 'draw'
  s.t0 = now
  s.dur = s.drawSec * 1000
  pushLog(s, `choose:${s.drawer}:${levelOf(s.word)}`)
}

function startReveal(s: VDState, now: number, skipped = false) {
  s.phase = 'reveal'
  s.t0 = now
  s.dur = REVEAL_MS
  s.hints = s.hintIdx.length
  if (s.word) pushFeed(s, { seat: -1, sys: 'reveal', text: s.word })
  else if (skipped) pushFeed(s, { seat: s.drawer, sys: 'skip' })
  pushLog(s, `reveal:${s.drawer}:${s.gotOrder.length}`)
}

function nextTurn(s: VDState, now: number, rnd: () => number) {
  s.idx++
  if (s.idx >= s.players.length) {
    s.idx = 0
    s.round++
  }
  if (s.round > s.rounds) {
    s.phase = 'over'
    s.drawer = -1
    s.idx = 0
    s.round = s.rounds
    s.options = []
    s.t0 = now
    s.dur = 0
    pushLog(s, 'over')
    return
  }
  startChoose(s, now, rnd)
}

/** Ghế này đã nói câu đó (hoặc đã một lần gần đúng) trong lượt này chưa */
function saidThisTurn(s: VDState, seat: number, text: string): boolean {
  const near = isNear(text, s.word)
  for (let i = s.feed.length - 1; i >= 0; i--) {
    const f = s.feed[i]
    if (f.sys === 'turn') return false
    if (f.seat === seat && (near ? f.near : f.text === text)) return true
  }
  return false
}

/** Lần đầu có hành động mang thời gian mà đồng hồ chưa chạy → bắt đầu đồng hồ tại now */
function ensureClock(s: VDState, now: number): boolean {
  if (s.t0 || s.phase === 'over') return false
  s.t0 = now
  return true
}

function validNow(now: unknown): now is number {
  return typeof now === 'number' && Number.isFinite(now) && now > 0
}

// ---------------------------------------------------------------- GameDef

export function newState(seats: number[], rnd: () => number, options?: Record<string, unknown>): VDState {
  const players = [...new Set(seats.filter((x) => Number.isInteger(x) && x >= 0 && x < MAX_SEATS))]
  const r = Number(options?.rounds)
  const d = Number(options?.drawSeconds)
  const h = Number(options?.host)
  const now = Number(options?.now)
  const s: VDState = {
    v: 1,
    players,
    bots: arr(options?.bots).map((x) => num(x, -1)).filter((x) => players.includes(x)),
    host: players.includes(h) ? h : (players[0] ?? 0),
    rounds: (ROUND_CHOICES as readonly number[]).includes(r) ? r : 2,
    drawSec: (DRAW_CHOICES as readonly number[]).includes(d) ? d : 80,
    round: 1,
    idx: 0,
    phase: 'choose',
    drawer: players[0] ?? -1,
    options: [],
    word: '',
    hintIdx: [],
    hints: 0,
    t0: 0,
    dur: CHOOSE_MS,
    guessedBy: zeros(),
    gotOrder: [],
    gained: zeros(),
    scores: zeros(),
    feed: [],
    log: [],
    used: usedFrom(options?.used),
    seq: 0,
  }
  startChoose(s, Number.isFinite(now) && now > 0 ? now : 0, rnd)
  return s
}

function arr(x: unknown): unknown[] {
  if (Array.isArray(x)) return x
  if (x && typeof x === 'object') {
    const o = x as Record<string, unknown>
    const keys = Object.keys(o).filter((k) => /^\d+$/.test(k)).map(Number).sort((a, b) => a - b)
    return keys.map((k) => o[String(k)])
  }
  return []
}
/** Mảng dày cố định độ dài (Firebase có thể bỏ phần tử / biến thành object có lỗ) */
function dense(x: unknown, n: number): number[] {
  const out = zeros().slice(0, n)
  if (Array.isArray(x)) x.forEach((v, i) => i < n && (out[i] = num(v)))
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (/^\d+$/.test(k) && +k < n) out[+k] = num(v)
  return out
}
function num(x: unknown, d = 0): number {
  const n = Number(x)
  return Number.isFinite(n) ? n : d
}
function str(x: unknown): string {
  return typeof x === 'string' ? x : ''
}

export function normalize(raw: unknown): VDState {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const players = arr(o.players).map((x) => num(x, -1)).filter((x) => x >= 0 && x < MAX_SEATS)
  const phases: Phase[] = ['choose', 'draw', 'reveal', 'over']
  const phase = phases.includes(o.phase as Phase) ? (o.phase as Phase) : 'choose'
  const feed: FeedItem[] = arr(o.feed).map((f) => {
    const r = (f && typeof f === 'object' ? f : {}) as Record<string, unknown>
    const it: FeedItem = { seat: num(r.seat, -1) }
    if (typeof r.text === 'string') it.text = r.text
    if (r.ok === true) it.ok = true
    if (r.near === true) it.near = true
    if (r.sys === 'turn' || r.sys === 'reveal' || r.sys === 'skip') it.sys = r.sys
    return it
  })
  return {
    v: 1,
    players,
    bots: arr(o.bots).map((x) => num(x, -1)).filter((x) => players.includes(x)),
    host: num(o.host, players[0] ?? 0),
    rounds: num(o.rounds, 2),
    drawSec: num(o.drawSec, 80),
    round: num(o.round, 1),
    idx: num(o.idx),
    phase,
    drawer: num(o.drawer, -1),
    options: arr(o.options).map(str),
    word: str(o.word),
    hintIdx: arr(o.hintIdx).map((x) => num(x)),
    hints: num(o.hints),
    t0: num(o.t0),
    dur: num(o.dur),
    guessedBy: dense(o.guessedBy, MAX_SEATS),
    gotOrder: arr(o.gotOrder).map((x) => num(x, -1)).filter((x) => x >= 0),
    gained: dense(o.gained, MAX_SEATS),
    scores: dense(o.scores, MAX_SEATS),
    feed,
    log: arr(o.log).map(str),
    used: arr(o.used).map(str),
    seq: num(o.seq),
  }
}

export function turn(s: VDState): number {
  return s.phase === 'over' ? -1 : s.drawer
}

function tick(s0: VDState, now: number, rnd: () => number): VDState {
  const s = clone(s0)
  let changed = ensureClock(s, now)
  if (s.phase === 'over') return s0
  if (s.phase === 'draw') {
    const h = hintsDue(s, now)
    if (h !== s.hints) {
      s.hints = h
      changed = true
    }
  }
  if (now >= s.t0 + s.dur) {
    changed = true
    if (s.phase === 'choose') startDraw(s, pickInt(rnd, s.options.length || 1), now, rnd)
    else if (s.phase === 'draw') startReveal(s, now)
    else nextTurn(s, now, rnd)
  }
  if (!changed) return s0 // không có gì thay đổi: trả lại đúng object cũ (người gọi có thể bỏ qua ghi)
  s.seq++
  return s
}

export function apply(s0: VDState, seat: number, a: VDAction, rnd: () => number): VDState | null {
  if (!a || typeof a !== 'object' || !validNow((a as { now?: unknown }).now)) return null
  const now = a.now
  if (a.t === 'tick') return tick(s0, now, rnd)
  if (s0.phase === 'over') return null
  const s = clone(s0)
  ensureClock(s, now)

  if (a.t === 'choose') {
    if (s.phase !== 'choose' || seat !== s.drawer) return null
    const i = a.i
    if (!Number.isInteger(i) || i < 0 || i >= s.options.length) return null
    startDraw(s, i, now, rnd)
  } else if (a.t === 'guess') {
    if (s.phase !== 'draw' || seat === s.drawer || !s.players.includes(seat)) return null
    if (s.guessedBy[seat] > 0) return null
    const byBot = s.bots.includes(seat)
    if (now >= s.t0 + s.dur) return null // hết giờ: chờ tick
    if (typeof a.text !== 'string') return null
    const text = a.text.replace(/\s+/g, ' ').trim().slice(0, MAX_GUESS_LEN)
    if (!normText(text)) return null
    if (isCorrect(text, s.word)) {
      const pts = guessPoints(s.t0 + s.dur - now, s.dur, s.gotOrder.length)
      s.guessedBy[seat] = pts
      s.gotOrder.push(seat)
      s.gained[seat] += pts
      s.scores[seat] += pts
      s.gained[s.drawer] += DRAWER_PTS
      s.scores[s.drawer] += DRAWER_PTS
      pushFeed(s, { seat, ok: true })
      pushLog(s, `ok:${seat}:${pts}`)
      const need = s.players.filter((p) => p !== s.drawer)
      const people = need.filter((p) => !s.bots.includes(p))
      if (need.every((p) => s.guessedBy[p] > 0)) startReveal(s, now)
      // người thật đoán xong cả rồi thì không bắt mọi người ngồi chờ máy
      else if (!byBot && people.every((p) => s.guessedBy[p] > 0)) s.dur = Math.min(s.dur, now - s.t0 + BOT_WRAP_MS)
    } else if (byBot && saidThisTurn(s, seat, text)) {
      return null // lệnh của máy gửi trùng
    } else if (isNear(text, s.word)) {
      pushFeed(s, { seat, near: true })
    } else {
      pushFeed(s, { seat, text })
    }
  } else if (a.t === 'skip') {
    const isHost = seat === s.host
    if (s.phase === 'reveal') {
      if (!isHost) return null
      nextTurn(s, now, rnd)
    } else {
      if (!isHost && seat !== s.drawer) return null
      startReveal(s, now, true)
    }
  } else return null
  s.seq++
  return s
}

/** Hành động hết giờ. Dùng thời điểm hết hạn của pha làm `now` để mọi máy ra cùng kết quả.
 * Chỉ nên gọi khi đã quá deadline(s); gọi sớm thì đó là tick không làm gì (vẫn hợp lệ). */
export function bot(s: VDState, seat: number, rnd: () => number): VDAction {
  const now = s.t0 ? s.t0 + s.dur : Date.now()
  if (s.phase === 'choose' && seat === s.drawer && s.options.length && s.t0) {
    return { t: 'choose', i: pickInt(rnd, s.options.length), now }
  }
  return { t: 'tick', now }
}

export function result(s: VDState): number[] | null {
  if (s.phase !== 'over') return null
  return s.players
    .map((p, i) => ({ p, i }))
    .sort((a, b) => s.scores[b.p] - s.scores[a.p] || a.i - b.i)
    .map((x) => x.p)
}

export const VeDoan: GameDef<VDState, VDAction> = {
  id: 'vedoan',
  name: 'Vẽ Vời Đoán Ý',
  minPlayers: 2,
  maxPlayers: 8,
  newState,
  normalize,
  turn,
  apply,
  bot,
  result,
}

export { ALL_WORDS }
