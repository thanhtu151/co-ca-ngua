// Luật game "Kéo Co": luân phiên hai phím trái, phải thì khoẻ, nhấn giữ thì mỏi dần.
// Đấu đội: hai đội (2–8 người). Đấu đơn: 2–4 người, mỗi người một phe, 3–4 người thì dây chụm ở giữa.
//
// Đồng bộ tiết kiệm: mỗi máy tự tính CÔNG KÉO tích luỹ w (lực × giây) của mình rồi thỉnh thoảng gửi lên,
// không gửi từng lần nhấn. Vị trí dây chỉ phụ thuộc tổng công của các phe nên gói tin tới trễ hay sai thứ tự
// thì mọi máy vẫn ra cùng một kết quả. Máy (bot) là hàm của thời gian nên không cần gửi gì.
import type { GameDef } from '../types'

export const MAX_SEATS = 8
/** Đếm ngược trước mỗi hiệp */
export const READY_MS = 4_000
export const PULL_MS = 30_000
export const RESULT_MS = 5_000
/** Chờ gói tin cuối của các máy khác trước khi chốt lúc hết giờ */
export const GRACE_MS = 700
/** Chênh lệch công kéo trung bình (lực × giây) để kéo hẳn đối thủ qua vạch */
export const WIN_DIFF = 3.5
/** Lực nhân lên trong nhịp "Dô ta!" */
export const SURGE_MULT = 1.5
export const SURGE_MS = 2_000
export const DEFAULT_NEED = 2

export const SOLO_MAX = 4
export type Mode = 'team' | 'solo'
export const TEAM_NAMES = ['Đội Đỏ', 'Đội Xanh'] as const

export interface KCState {
  v: 1
  players: number[]
  bots: number[]
  mode: Mode
  side: number[] // [8] phe của từng ghế (đội: 0 | 1; đơn: 0..3), -1 nếu không chơi
  out: number[] // ghế mất kết nối từ trước hiệp này: không tính vào trung bình đội
  need: number // số hiệp cần thắng
  round: number
  phase: 'pull' | 'result' | 'over'
  t0: number // pull: lúc bắt đầu kéo (đếm ngược khi now < t0); result: lúc chốt hiệp
  seed: number
  wins: number[] // [4] số hiệp thắng của từng phe
  sum: number[] // [8] tổng công kéo cả trận
  last: { winner: number; lead: number; w: number[] } // hiệp vừa xong; winner = phe thắng, -1 = hoà
  seq: number
}

export type KCAction =
  | { t: 'tick'; now: number }
  | { t: 'end'; k: number; now: number; w: number[]; out: number[] }

const zeros = (n: number): number[] => Array(n).fill(0)
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))

// ---------------------------------------------------------------- lực của một người

const TAP_TAU = 0.6 // giây để lực của một lần nhấn tắt bớt
const TAP_KICK = 0.1 / TAP_TAU
const HOLD_MAX = 0.5
const HOLD_MIN = 0.06
const GRIP_DRAIN = 1.3 // giữ phím: sức bám cạn dần
const GRIP_REST = 2.2 // thả phím: sức bám hồi lại
/** Số lần nhấn tối đa được tính mỗi giây: nhanh hơn không khoẻ thêm, để khỏi đập hỏng phím */
export const MAX_RATE = 8
const BURST = 2 // cho phép vài nhịp nhấn không đều

export type Hand = 'L' | 'R'

export interface Puller {
  tap: number // dư lực từ các lần nhấn gần đây
  grip: number // 0..1 sức bám khi nhấn giữ
  held: boolean
  hand: Hand | null // tay vừa kéo; lần sau phải đổi tay mới được tính
  quota: number // số lần nhấn còn được tính
  quotaAt: number
  w: number // công kéo tích luỹ trong hiệp
}

export function newPuller(): Puller {
  return { tap: 0, grip: 1, held: false, hand: null, quota: BURST, quotaAt: 0, w: 0 }
}

/** Nhấn một phím. 'same' = quên đổi tay, 'fast' = quá mức tính; cả hai đều không thêm lực. */
export function press(p: Puller, ms: number, hand: Hand): 'ok' | 'same' | 'fast' {
  p.held = true
  if (p.hand === hand) return 'same'
  p.hand = hand
  p.quota = Math.min(BURST, p.quota + (Math.max(0, ms - p.quotaAt) / 1000) * MAX_RATE)
  p.quotaAt = ms
  if (p.quota < 1) return 'fast'
  p.quota -= 1
  p.tap += TAP_KICK
  return 'ok'
}

export function release(p: Puller) {
  p.held = false
}

/** Lực hiện tại 0..1 (chưa nhân "Dô ta!") */
export function power(p: Puller): number {
  const tap = 1 - Math.exp(-1.2 * p.tap)
  const hold = p.held ? HOLD_MIN + (HOLD_MAX - HOLD_MIN) * p.grip : 0
  return Math.max(tap, hold)
}

/** Tiến dt giây; mult là hệ số lúc này (0 = ngoài giờ kéo, chỉ hồi/tắt lực) */
export function advance(p: Puller, dt: number, mult: number) {
  p.w += power(p) * mult * dt
  p.tap *= Math.exp(-dt / TAP_TAU)
  if (p.held) p.grip *= Math.exp(-dt / GRIP_DRAIN)
  else p.grip = 1 - (1 - p.grip) * Math.exp(-dt / GRIP_REST)
}

// ---------------------------------------------------------------- nhịp "Dô ta!" và máy

/** Số giả ngẫu nhiên [0,1) cố định theo seed, giống nhau trên mọi máy */
function hash(seed: number, i: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b)) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}

/** Thời điểm bắt đầu các nhịp "Dô ta!" (ms tính từ lúc kéo) */
export function surges(seed: number): number[] {
  return [0, 1, 2].map((i) => Math.round(5_000 + i * 8_000 + hash(seed, 100 + i) * 3_000))
}

export function surgeAt(seed: number, el: number): boolean {
  return surges(seed).some((s) => el >= s && el < s + SURGE_MS)
}

function botCurve(seed: number, seat: number) {
  return { b: 0.33 + hash(seed, seat) * 0.15, a: 0.1, om: 0.8 + hash(seed, seat + 20), ph: hash(seed, seat + 40) * 6.28 }
}

export function botPower(seed: number, seat: number, el: number): number {
  if (el < 0 || el >= PULL_MS) return 0
  const c = botCurve(seed, seat)
  return (c.b + c.a * Math.sin((c.om * el) / 1000 + c.ph)) * (surgeAt(seed, el) ? SURGE_MULT : 1)
}

/** Công kéo tích luỹ của máy sau el ms (tích phân của botPower) */
export function botWork(seed: number, seat: number, el: number): number {
  const c = botCurve(seed, seat)
  const F = (ms: number) => (c.b * ms) / 1000 + (c.a / c.om) * (Math.cos(c.ph) - Math.cos((c.om * ms) / 1000 + c.ph))
  const t = clamp(el, 0, PULL_MS)
  let w = F(t)
  for (const s of surges(seed)) if (t > s) w += (SURGE_MULT - 1) * (F(Math.min(t, s + SURGE_MS)) - F(s))
  return w
}

// ---------------------------------------------------------------- vị trí dây

/** Số phe trong trận */
export function sideCount(s: KCState): number {
  return s.mode === 'solo' ? s.players.length : 2
}

export function members(s: KCState, side: number): number[] {
  return s.players.filter((p) => s.side[p] === side)
}

/** Người đang thật sự kéo của một phe (cả phe vắng thì vẫn tính đủ để không chia cho 0) */
function pullers(s: KCState, side: number): number[] {
  const all = members(s, side)
  const here = all.filter((p) => !s.out.includes(p))
  return here.length ? here : all
}

/**
 * Dây đang nghiêng về phe nào và bao xa (0..1, 1 = kéo hẳn qua vạch).
 * Khoảng cách = công của phe dẫn đầu trừ phe thứ nhì, nên người kéo khoẻ nhất luôn là người được dây,
 * không phụ thuộc may rủi ngồi đối diện ai. Đội tính trung bình để lệch quân số vẫn công bằng.
 */
export function ropeLead(s: KCState, w: number[]): { side: number; lead: number } {
  const avg = Array.from({ length: sideCount(s) }, (_, side) => {
    const m = pullers(s, side)
    return { side, v: m.length ? m.reduce((a, p) => a + (w[p] || 0), 0) / m.length : 0 }
  }).sort((a, b) => b.v - a.v)
  if (avg.length < 2 || avg[0].v <= avg[1].v) return { side: -1, lead: 0 }
  return { side: avg[0].side, lead: clamp((avg[0].v - avg[1].v) / WIN_DIFF, 0, 1) }
}

// ---------------------------------------------------------------- GameDef

/** Chia đội theo ghế xen kẽ (đỏ, xanh, đỏ…), rồi san bớt nếu lệch quá một người */
export function splitTeams(players: number[]): number[] {
  const team = Array(MAX_SEATS).fill(-1)
  for (const p of players) team[p] = p % 2
  for (;;) {
    const a = players.filter((p) => team[p] === 0)
    const b = players.filter((p) => team[p] === 1)
    if (Math.abs(a.length - b.length) <= 1) return team
    const big = a.length > b.length ? a : b
    team[big[big.length - 1]] ^= 1
  }
}

const newSeed = (rnd: () => number) => 1 + Math.floor(rnd() * 1e9)

export function newState(seats: number[], rnd: () => number, options?: Record<string, unknown>): KCState {
  const players = [...new Set(seats.filter((x) => Number.isInteger(x) && x >= 0 && x < MAX_SEATS))]
  const need = Number(options?.need)
  const mode: Mode = options?.mode === 'solo' && players.length <= SOLO_MAX ? 'solo' : 'team'
  const solo = Array(MAX_SEATS).fill(-1)
  players.forEach((p, i) => (solo[p] = i))
  const bots = Array.isArray(options?.bots) ? (options.bots as unknown[]).map(Number) : []
  return {
    v: 1,
    players,
    bots: bots.filter((b) => players.includes(b)),
    mode,
    side: mode === 'solo' ? solo : splitTeams(players),
    out: [],
    need: [1, 2, 3].includes(need) ? need : DEFAULT_NEED,
    round: 1,
    phase: 'pull',
    t0: (Number(options?.now) || Date.now()) + READY_MS,
    seed: newSeed(rnd),
    wins: zeros(SOLO_MAX),
    sum: zeros(MAX_SEATS),
    last: { winner: -1, lead: 0, w: zeros(MAX_SEATS) },
    seq: 0,
  }
}

function num(x: unknown, d = 0): number {
  return typeof x === 'number' && Number.isFinite(x) ? x : d
}
/** Mảng độ dài cố định từ dữ liệu Firebase (có thể thành object có lỗ) */
function dense(x: unknown, n: number, d = 0): number[] {
  const out = Array(n).fill(d)
  if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (/^\d+$/.test(k) && +k < n) out[+k] = num(v, d)
  return out
}
function seatList(x: unknown): number[] {
  if (!x || typeof x !== 'object') return []
  return [...new Set(Object.values(x).filter((v): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < MAX_SEATS))]
}

export function normalize(raw: unknown): KCState {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const l = (o.last && typeof o.last === 'object' ? o.last : {}) as Record<string, unknown>
  const players = seatList(o.players)
  return {
    v: 1,
    players,
    bots: seatList(o.bots).filter((b) => players.includes(b)),
    mode: o.mode === 'solo' ? 'solo' : 'team',
    side: dense(o.side, MAX_SEATS, -1),
    out: seatList(o.out),
    need: Math.max(1, num(o.need, DEFAULT_NEED)),
    round: Math.max(1, num(o.round, 1)),
    phase: o.phase === 'result' || o.phase === 'over' ? o.phase : 'pull',
    t0: num(o.t0),
    seed: num(o.seed, 1),
    wins: dense(o.wins, SOLO_MAX),
    sum: dense(o.sum, MAX_SEATS),
    last: { winner: num(l.winner, -1), lead: num(l.lead), w: dense(l.w, MAX_SEATS) },
    seq: num(o.seq),
  }
}

/** Số hiệp tối đa, để các hiệp hoà không kéo dài mãi */
export function maxRounds(s: KCState): number {
  return sideCount(s) * (s.need - 1) + 3
}

/** Hạn chót của màn nghỉ giữa hiệp; 0 khi đang kéo (hiệp được chốt bằng hành động 'end') */
export function deadline(s: KCState): number {
  return s.phase === 'result' ? s.t0 + RESULT_MS : 0
}

export function turn(s: KCState): number {
  return s.phase === 'over' || !s.players.length ? -1 : Math.min(...s.players)
}

export function apply(s: KCState, seat: number, a: KCAction, rnd: () => number): KCState | null {
  if (!a || !Number.isFinite(a.now) || !s.players.includes(seat)) return null
  if (a.t === 'tick') {
    if (s.phase !== 'result' || a.now < s.t0 + RESULT_MS) return null
    return { ...s, phase: 'pull', round: s.round + 1, t0: a.now + READY_MS, seed: newSeed(rnd), seq: s.seq + 1 }
  }
  if (a.t !== 'end' || s.phase !== 'pull' || a.k !== s.t0 || a.now < s.t0) return null
  const el = a.now - s.t0
  const cap = Math.min(el, PULL_MS) / 1000 * SURGE_MULT + 1
  const w = zeros(MAX_SEATS)
  for (const p of s.players) w[p] = Math.round((s.bots.includes(p) ? botWork(s.seed, p, el) : clamp(num(a.w?.[p]), 0, cap)) * 1000) / 1000
  const { side: winner, lead } = ropeLead(s, w)
  if (lead < 1 && el < PULL_MS) return null
  const wins = s.wins.slice()
  if (winner >= 0) wins[winner]++
  const over = Math.max(...wins) >= s.need || s.round >= maxRounds(s)
  return {
    ...s,
    phase: over ? 'over' : 'result',
    t0: a.now,
    out: s.players.filter((p) => !s.bots.includes(p) && a.out.includes(p)),
    wins,
    sum: s.sum.map((x, i) => Math.round((x + w[i]) * 1000) / 1000),
    last: { winner, lead, w },
    seq: s.seq + 1,
  }
}

/** Máy kéo theo botWork nên không cần nước đi; chỉ còn việc chuyển hiệp */
export function bot(s: KCState): KCAction {
  return { t: 'tick', now: s.t0 + RESULT_MS }
}

/** Phe thắng cả trận; -1 nếu hoà */
export function matchWinner(s: KCState): number {
  const top = Math.max(...s.wins)
  return s.wins.filter((x) => x === top).length === 1 ? s.wins.indexOf(top) : -1
}

export function result(s: KCState): number[] | null {
  if (s.phase !== 'over') return null
  return [...s.players].sort((a, b) => s.wins[s.side[b]] - s.wins[s.side[a]] || s.sum[b] - s.sum[a] || a - b)
}

export const KeoCo: GameDef<KCState, KCAction> = {
  id: 'keoco',
  name: 'Kéo Co',
  minPlayers: 2,
  maxPlayers: MAX_SEATS,
  newState,
  normalize,
  turn,
  apply,
  bot,
  result,
}
