// Luật game "Bầu Cua Tết": mọi người đặt xu ảo lên 6 linh vật, nhà cái lắc 3 hột.
// Chỉ là điểm ảo để chơi vui, không có tiền thật.
// Trạng thái là JSON thuần; thời gian luôn do người gọi truyền vào qua `now` (ms) trong hành động.
import type { GameDef } from '../types'

export const MAX_SEATS = 8
export const SYMBOLS = 6
export const SYM_NAMES = ['Bầu', 'Cua', 'Tôm', 'Cá', 'Gà', 'Nai'] as const
export const CHIPS = [10, 50, 100, 200] as const
export const START_BAL = 1000
export const BET_MS = 20_000
export const ROLL_MS = 3_500
export const RESULT_MS = 5_000
export const ROUND_CHOICES = [5, 10, 15] as const
export const DEFAULT_ROUNDS = 10
/** Mừng tuổi khi cháy túi (mỗi người một lần) */
export const RESCUE = 200
/** Thưởng chuỗi thắng */
export const STREAK_N = 3
export const STREAK_BONUS = 50
/** Hệ số của linh vật lì xì */
export const LUCKY_MULT = 2
export const LOG_MAX = 30
export const HIST_MAX = 12

export type Phase = 'bet' | 'roll' | 'result' | 'over'

/** Kết quả ván gần nhất (giữ lại cho hiệu ứng) */
export interface BCLast {
  round: number // 0 = chưa có ván nào
  dice: number[] // [3] chỉ số linh vật
  lucky: number
  banker: number // -1 nếu không có nhà cái
  delta: number[] // [8] tổng thay đổi xu của ván (gồm thưởng)
  bonus: number[] // [8] thưởng chuỗi thắng nhận ở ván này
  staked: number[] // [8] tổng xu đã đặt ở ván này
}

export interface BCState {
  v: 1
  players: number[] // ghế chơi, theo thứ tự ngồi
  bots: number[] // ghế máy (bot() chỉ tự đặt cược cho các ghế này)
  bankerMode: boolean
  rounds: number
  round: number // 1-based
  phase: Phase
  t0: number // bắt đầu pha (ms); 0 = đồng hồ chưa chạy
  dur: number
  banker: number // ghế nhà cái ván này, -1 nếu không có
  lucky: number // linh vật lì xì x2 ván này
  bal: number[] // [8]
  bets: number[] // [8*6] bets[seat*6+sym]
  ready: number[] // [8] 1 = đã chốt
  streak: number[] // [8] số ván thắng liên tiếp hiện tại
  rescued: number[] // [8] 1 = đã nhận mừng tuổi
  gift: number[] // [8] mừng tuổi vừa nhận ở đầu ván này
  last: BCLast
  hist: string[] // kết quả các ván trước, mỗi phần tử 3 chữ số, vd "033"
  log: string[]
  seq: number
}

export type BCAction =
  | { t: 'tick'; now: number }
  | { t: 'bet'; sym: number; amt: number; now: number }
  | { t: 'unbet'; sym: number; now: number }
  | { t: 'clear'; now: number }
  | { t: 'ready'; now: number }

// ---------------------------------------------------------------- tiện ích

function zeros(n = MAX_SEATS): number[] {
  return Array(n).fill(0)
}
function pickInt(rnd: () => number, n: number): number {
  return Math.min(n - 1, Math.max(0, Math.floor(rnd() * n)))
}
function validNow(now: unknown): now is number {
  return typeof now === 'number' && Number.isFinite(now) && now > 0
}

export function deadline(s: BCState): number {
  if (s.phase === 'over') return 0
  return s.t0 ? s.t0 + s.dur : 0
}

export function remainingMs(s: BCState, now: number): number {
  if (s.phase === 'over') return 0
  if (!s.t0) return s.dur
  return Math.max(0, s.t0 + s.dur - now)
}

/** Người đặt cược ván này (mọi người chơi trừ nhà cái) */
export function bettors(s: BCState): number[] {
  return s.players.filter((p) => p !== s.banker)
}

export function betOf(s: BCState, seat: number, sym: number): number {
  return s.bets[seat * SYMBOLS + sym] ?? 0
}

export function stakedOf(s: BCState, seat: number): number {
  let t = 0
  for (let k = 0; k < SYMBOLS; k++) t += betOf(s, seat, k)
  return t
}

/** Xu còn có thể đặt */
export function available(s: BCState, seat: number): number {
  return Math.max(0, s.bal[seat] - stakedOf(s, seat))
}

export function countHits(dice: number[], sym: number): number {
  return dice.filter((d) => d === sym).length
}

/** Tiền thắng/thua của một cửa: trúng k hột → +bet×k (×2 nếu là linh vật lì xì), trượt → −bet */
export function payout(bet: number, hits: number, lucky: boolean): number {
  if (bet <= 0) return 0
  if (hits <= 0) return -bet
  return bet * hits * (lucky ? LUCKY_MULT : 1)
}

/** Tổng thay đổi của một ghế với 3 hột (chưa gồm thưởng) */
export function settleSeat(bets: number[], dice: number[], lucky: number): number {
  let d = 0
  for (let k = 0; k < SYMBOLS; k++) d += payout(bets[k] ?? 0, countHits(dice, k), k === lucky)
  return d
}

function clone(s: BCState): BCState {
  return {
    ...s,
    players: s.players.slice(),
    bots: s.bots.slice(),
    bal: s.bal.slice(),
    bets: s.bets.slice(),
    ready: s.ready.slice(),
    streak: s.streak.slice(),
    rescued: s.rescued.slice(),
    gift: s.gift.slice(),
    last: { ...s.last, dice: s.last.dice.slice(), delta: s.last.delta.slice(), bonus: s.last.bonus.slice(), staked: s.last.staked.slice() },
    hist: s.hist.slice(),
    log: s.log.slice(),
  }
}

function pushLog(s: BCState, l: string) {
  s.log.push(l)
  if (s.log.length > LOG_MAX) s.log = s.log.slice(-LOG_MAX)
}

function emptyLast(): BCLast {
  return { round: 0, dice: [], lucky: 0, banker: -1, delta: zeros(), bonus: zeros(), staked: zeros() }
}

// ---------------------------------------------------------------- các pha

function startBet(s: BCState, now: number, rnd: () => number) {
  s.phase = 'bet'
  s.t0 = now
  s.dur = BET_MS
  s.bets = zeros(MAX_SEATS * SYMBOLS)
  s.ready = zeros()
  s.gift = zeros()
  s.banker = s.bankerMode && s.players.length ? s.players[(s.round - 1) % s.players.length] : -1
  s.lucky = pickInt(rnd, SYMBOLS)
  // Cháy túi: không đủ một chip nhỏ nhất → được mừng tuổi một lần.
  // Có nhà cái thì nhà cái lì xì (tổng xu bảo toàn); không thì "nhà" tặng.
  for (const p of bettors(s)) {
    if (s.bal[p] < CHIPS[0] && !s.rescued[p]) {
      s.rescued[p] = 1
      s.gift[p] = RESCUE
      s.bal[p] += RESCUE
      if (s.banker >= 0) s.bal[s.banker] -= RESCUE
      pushLog(s, `rescue:${p}`)
    }
  }
  pushLog(s, `bet:${s.round}:${s.lucky}:${s.banker}`)
}

function startRoll(s: BCState, now: number, rnd: () => number) {
  const dice = [pickInt(rnd, SYMBOLS), pickInt(rnd, SYMBOLS), pickInt(rnd, SYMBOLS)]
  const delta = zeros()
  const bonus = zeros()
  const staked = zeros()
  for (const p of bettors(s)) {
    const mine = s.bets.slice(p * SYMBOLS, p * SYMBOLS + SYMBOLS)
    staked[p] = mine.reduce((a, b) => a + b, 0)
    if (!staked[p]) {
      s.streak[p] = 0
      continue
    }
    const d = settleSeat(mine, dice, s.lucky)
    delta[p] += d
    if (s.banker >= 0) delta[s.banker] -= d
    if (d > 0) {
      s.streak[p]++
      if (s.streak[p] >= STREAK_N) {
        s.streak[p] = 0
        bonus[p] = STREAK_BONUS
        delta[p] += STREAK_BONUS
        if (s.banker >= 0) delta[s.banker] -= STREAK_BONUS
        pushLog(s, `streak:${p}`)
      }
    } else s.streak[p] = 0
  }
  for (const p of s.players) s.bal[p] += delta[p]
  s.phase = 'roll'
  s.t0 = now
  s.dur = ROLL_MS
  s.last = { round: s.round, dice, lucky: s.lucky, banker: s.banker, delta, bonus, staked }
  s.hist = [...s.hist, dice.join('')].slice(-HIST_MAX)
  pushLog(s, `roll:${s.round}:${dice.join('')}`)
}

function startResult(s: BCState, now: number) {
  s.phase = 'result'
  s.t0 = now
  s.dur = RESULT_MS
}

function nextRound(s: BCState, now: number, rnd: () => number) {
  if (s.round >= s.rounds) {
    s.phase = 'over'
    s.t0 = now
    s.dur = 0
    s.bets = zeros(MAX_SEATS * SYMBOLS)
    s.ready = zeros()
    pushLog(s, 'over')
    return
  }
  s.round++
  startBet(s, now, rnd)
}

function ensureClock(s: BCState, now: number): boolean {
  if (s.t0 || s.phase === 'over') return false
  s.t0 = now
  return true
}

// ---------------------------------------------------------------- GameDef

export function newState(seats: number[], rnd: () => number, options?: Record<string, unknown>): BCState {
  const players = [...new Set(seats.filter((x) => Number.isInteger(x) && x >= 0 && x < MAX_SEATS))]
  const r = Number(options?.rounds)
  const now = Number(options?.now)
  const botsRaw = Array.isArray(options?.bots) ? (options!.bots as unknown[]) : []
  const s: BCState = {
    v: 1,
    players,
    bots: botsRaw.map(Number).filter((b) => players.includes(b)),
    bankerMode: options?.banker === true && players.length >= 2,
    rounds: (ROUND_CHOICES as readonly number[]).includes(r) ? r : DEFAULT_ROUNDS,
    round: 1,
    phase: 'bet',
    t0: 0,
    dur: BET_MS,
    banker: -1,
    lucky: 0,
    bal: zeros().map((_, i) => (players.includes(i) ? START_BAL : 0)),
    bets: zeros(MAX_SEATS * SYMBOLS),
    ready: zeros(),
    streak: zeros(),
    rescued: zeros(),
    gift: zeros(),
    last: emptyLast(),
    hist: [],
    log: [],
    seq: 0,
  }
  startBet(s, Number.isFinite(now) && now > 0 ? now : 0, rnd)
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
function num(x: unknown, d = 0): number {
  const n = Number(x)
  return x !== null && x !== undefined && x !== '' && Number.isFinite(n) ? n : d
}
/** Mảng dày cố định độ dài (Firebase có thể bỏ phần tử / biến mảng thành object có lỗ) */
function dense(x: unknown, n: number): number[] {
  const out = zeros(n)
  if (Array.isArray(x)) x.forEach((v, i) => i < n && (out[i] = num(v)))
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (/^\d+$/.test(k) && +k < n) out[+k] = num(v)
  return out
}
function str(x: unknown): string {
  return typeof x === 'string' ? x : typeof x === 'number' ? String(x) : ''
}
function symIdx(x: unknown, d = 0): number {
  const n = num(x, d)
  return Number.isInteger(n) && n >= 0 && n < SYMBOLS ? n : d
}

export function normalize(raw: unknown): BCState {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const players = [...new Set(arr(o.players).map((x) => num(x, -1)).filter((x) => Number.isInteger(x) && x >= 0 && x < MAX_SEATS))]
  const phases: Phase[] = ['bet', 'roll', 'result', 'over']
  const phase = phases.includes(o.phase as Phase) ? (o.phase as Phase) : 'bet'
  const l = (o.last && typeof o.last === 'object' ? o.last : {}) as Record<string, unknown>
  const rounds = num(o.rounds, DEFAULT_ROUNDS)
  return {
    v: 1,
    players,
    bots: arr(o.bots).map((x) => num(x, -1)).filter((x) => players.includes(x)),
    bankerMode: o.bankerMode === true,
    rounds: rounds > 0 ? rounds : DEFAULT_ROUNDS,
    round: Math.max(1, num(o.round, 1)),
    phase,
    t0: num(o.t0),
    dur: num(o.dur, phase === 'bet' ? BET_MS : 0),
    banker: num(o.banker, -1),
    lucky: symIdx(o.lucky),
    bal: dense(o.bal, MAX_SEATS),
    bets: dense(o.bets, MAX_SEATS * SYMBOLS),
    ready: dense(o.ready, MAX_SEATS),
    streak: dense(o.streak, MAX_SEATS),
    rescued: dense(o.rescued, MAX_SEATS),
    gift: dense(o.gift, MAX_SEATS),
    last: {
      round: num(l.round),
      dice: arr(l.dice).map((d) => symIdx(d)).slice(0, 3),
      lucky: symIdx(l.lucky),
      banker: num(l.banker, -1),
      delta: dense(l.delta, MAX_SEATS),
      bonus: dense(l.bonus, MAX_SEATS),
      staked: dense(l.staked, MAX_SEATS),
    },
    hist: arr(o.hist).map((h) => str(h).padStart(3, '0')).filter((h) => /^[0-5]{3}$/.test(h)),
    log: arr(o.log).map(str),
    seq: num(o.seq),
  }
}

/** Không có lượt thật: trả về ghế nhỏ nhất làm "người giữ đồng hồ"; -1 khi hết ván */
export function turn(s: BCState): number {
  if (s.phase === 'over' || !s.players.length) return -1
  return Math.min(...s.players)
}

function tick(s0: BCState, now: number, rnd: () => number): BCState {
  if (s0.phase === 'over') return s0
  const s = clone(s0)
  let changed = ensureClock(s, now)
  if (now >= s.t0 + s.dur) {
    changed = true
    if (s.phase === 'bet') startRoll(s, now, rnd)
    else if (s.phase === 'roll') startResult(s, now)
    else nextRound(s, now, rnd)
  }
  if (!changed) return s0
  s.seq++
  return s
}

export function apply(s0: BCState, seat: number, a: BCAction, rnd: () => number): BCState | null {
  if (!a || typeof a !== 'object' || !validNow((a as { now?: unknown }).now)) return null
  const now = a.now
  if (a.t === 'tick') return tick(s0, now, rnd)
  if (s0.phase !== 'bet') return null
  if (!s0.players.includes(seat) || seat === s0.banker) return null
  if (s0.ready[seat]) return null
  if (s0.t0 && now >= s0.t0 + s0.dur) return null // hết giờ: chờ tick chốt sổ
  const s = clone(s0)
  ensureClock(s, now)

  if (a.t === 'bet') {
    const sym = a.sym
    const amt = a.amt
    if (!Number.isInteger(sym) || sym < 0 || sym >= SYMBOLS) return null
    if (!(CHIPS as readonly number[]).includes(amt)) return null
    if (amt > available(s, seat)) return null
    s.bets[seat * SYMBOLS + sym] += amt
  } else if (a.t === 'unbet') {
    const sym = a.sym
    if (!Number.isInteger(sym) || sym < 0 || sym >= SYMBOLS) return null
    if (!betOf(s, seat, sym)) return null
    s.bets[seat * SYMBOLS + sym] = 0
  } else if (a.t === 'clear') {
    if (!stakedOf(s, seat)) return null
    for (let k = 0; k < SYMBOLS; k++) s.bets[seat * SYMBOLS + k] = 0
  } else if (a.t === 'ready') {
    s.ready[seat] = 1
    if (bettors(s).every((p) => s.ready[p])) startRoll(s, now, rnd) // ai cũng chốt → mở bát sớm
  } else return null
  s.seq++
  return s
}

/** Nước đi của máy trong pha đặt cược: đặt vài chip nhỏ rồi chốt.
 * `now` mặc định là đầu pha (luôn còn trong hạn đặt). */
export function botMove(s: BCState, seat: number, rnd: () => number, now?: number): BCAction {
  const at = now ?? (s.t0 ? s.t0 + 1 : Date.now())
  const placed = SYM_NAMES.filter((_, k) => betOf(s, seat, k) > 0).length
  const avail = available(s, seat)
  const chips = (CHIPS as readonly number[]).filter((c) => c <= Math.min(avail, 100))
  const wantMore = placed === 0 ? rnd() < 0.92 : placed < 3 && rnd() < 0.45
  if (chips.length && wantMore) {
    // máy hơi "mê tín": thích linh vật lì xì
    const sym = rnd() < 0.3 ? s.lucky : pickInt(rnd, SYMBOLS)
    return { t: 'bet', sym, amt: chips[pickInt(rnd, chips.length)], now: at }
  }
  return { t: 'ready', now: at }
}

/** Hành động thay/hết giờ cho ghế seat.
 * - Ghế máy (s.bots) chưa chốt trong pha đặt cược: đặt chip / chốt (botMove).
 * - Còn lại: tick tại hạn chót của pha để mọi máy ra cùng kết quả. */
export function bot(s: BCState, seat: number, rnd: () => number): BCAction {
  if (s.phase === 'bet' && s.bots.includes(seat) && seat !== s.banker && s.players.includes(seat) && !s.ready[seat]) {
    return botMove(s, seat, rnd)
  }
  return { t: 'tick', now: s.t0 ? s.t0 + s.dur : Date.now() }
}

export function result(s: BCState): number[] | null {
  if (s.phase !== 'over') return null
  return s.players
    .map((p, i) => ({ p, i }))
    .sort((a, b) => s.bal[b.p] - s.bal[a.p] || a.i - b.i)
    .map((x) => x.p)
}

export const BauCua: GameDef<BCState, BCAction> = {
  id: 'baucua',
  name: 'Bầu Cua Tết',
  minPlayers: 2,
  maxPlayers: 8,
  newState,
  normalize,
  turn,
  apply,
  bot,
  result,
}
