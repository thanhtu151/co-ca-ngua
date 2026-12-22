// Xì Dách kiểu Việt Nam: có nhà cái, xì bàng, xì dách, ngũ linh, đủ tuổi, xét bài. Chỉ chơi bằng xu ảo.
//
// Trạng thái chung (rooms/g) KHÔNG chứa lá bài úp: chỉ có số lá mỗi người đang cầm. Lá bài nằm ở kho kín của
// máy chủ (gsec, xem vault.ts), ai chỉ đọc được bài của người đó. Khi lật bài thì chủ bài gửi hành động `show`.
import type { GameDef } from '../types'

export const SEATS = 8
export const MAX_CARDS = 5
export const START = 1000
export const BETS = [20, 50, 100, 200] as const
export const MIN_BET = BETS[0]
/** Cháy túi thì được vay cho đủ chừng này, trừ lại lúc xếp hạng */
export const LOAN_TO = 300
/** Đoán đúng nhà cái quắc hay không */
export const GUESS_PRIZE = 20
export const AGE = 16
export const AGE_CAI = 15
export const ROUND_CHOICES = [4, 6, 10] as const
export const DEFAULT_ROUNDS = 6

export const BET_MS = 12_000
export const PLAY_MS = 45_000
export const BANK_MS = 45_000
/** Rút thêm thì có ít nhất chừng này để nặn, nhưng cả pha không quá CAP_MS */
export const DRAW_MS = 15_000
export const CAP_MS = 100_000
export const OPEN_MS = 9_000
export const SETTLE_MS = 14_000
/** Hết giờ thì máy của người chơi tự đi thay; quá thêm chừng này mà chưa xong thì máy điều khiển chốt luôn */
export const GRACE_MS = 5_000

// ---------- lá bài: 0..51, số = c % 13 (0 = Át), chất = c / 13 (0 bích, 1 chuồn, 2 rô, 3 cơ) ----------
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const
export const SUITS = ['♠', '♣', '♦', '♥'] as const
export const SUIT_NAMES = ['bích', 'chuồn', 'rô', 'cơ'] as const
export const rankOf = (c: number) => c % 13
export const suitOf = (c: number) => Math.floor(c / 13)
export const isRed = (c: number) => suitOf(c) >= 2
const RANK_NAMES: Record<string, string> = { A: 'Át', J: 'Bồi', Q: 'Đầm', K: 'Già' }
export const cardName = (c: number) => `${RANK_NAMES[RANKS[rankOf(c)]] || RANKS[rankOf(c)]} ${SUIT_NAMES[suitOf(c)]}`

export type Kind = 'bang' | 'dach' | 'linh' | 'diem' | 'quac' | 'non'
export interface Value {
  kind: Kind
  pts: number
}

/** Tổng điểm cao nhất không quá 21. Át: tới 3 lá tính 1, 10 hoặc 11; từ 4 lá tính 1. */
export function points(cards: number[]): number {
  let base = 0
  let aces = 0
  for (const c of cards) {
    const r = rankOf(c)
    if (r === 0) aces++
    else base += Math.min(r + 1, 10)
  }
  const worth = cards.length <= 3 ? [1, 10, 11] : [1]
  let sums = new Set([base])
  for (let i = 0; i < aces; i++) sums = new Set([...sums].flatMap((s) => worth.map((w) => s + w)))
  const all = [...sums]
  const good = all.filter((s) => s <= 21)
  return good.length ? Math.max(...good) : Math.min(...all)
}

export function evaluate(cards: number[], age = AGE): Value {
  const pts = points(cards)
  if (cards.length === 2) {
    const aces = cards.filter((c) => rankOf(c) === 0).length
    if (aces === 2) return { kind: 'bang', pts: 21 }
    if (aces === 1 && cards.some((c) => rankOf(c) >= 9)) return { kind: 'dach', pts: 21 }
  }
  if (pts > 21) return { kind: 'quac', pts }
  if (cards.length >= MAX_CARDS) return { kind: 'linh', pts }
  return { kind: pts < age ? 'non' : 'diem', pts }
}
export const isNatural = (cards: number[]) => cards.length === 2 && ['bang', 'dach'].includes(evaluate(cards).kind)

export function valueText(v: Value): string {
  switch (v.kind) {
    case 'bang': return 'Xì bàng'
    case 'dach': return 'Xì dách'
    case 'linh': return 'Ngũ linh'
    case 'quac': return `Quắc ${v.pts}`
    case 'non': return `${v.pts} điểm, chưa đủ tuổi`
    default: return `${v.pts} điểm`
  }
}

const POWER: Record<Kind, number> = { bang: 4, dach: 3, linh: 2, diem: 1, quac: 0, non: 0 }
const MULT: Record<Kind, number> = { bang: 3, dach: 2, linh: 2, diem: 1, quac: 1, non: 1 }

/** Tay con ăn (+) hay thua (−) mấy lần tiền cược. null = không lật bài, tính như chưa đủ tuổi */
export function judge(con: number[] | null, cai: number[] | null): number {
  const a: Value = con ? evaluate(con, AGE) : { kind: 'non', pts: 0 }
  const b: Value = cai ? evaluate(cai, AGE_CAI) : { kind: 'non', pts: 0 }
  const pa = POWER[a.kind]
  const pb = POWER[b.kind]
  if (!pa && !pb) return 0
  if (pa !== pb) return pa > pb ? MULT[a.kind] : -MULT[b.kind]
  if (a.kind !== 'diem' || a.pts === b.pts) return 0
  return a.pts > b.pts ? 1 : -1
}

// ---------- trạng thái ----------
export type Phase = 'bet' | 'play' | 'bank' | 'open' | 'settle' | 'over'
/** rotate: xoay vòng; steal: ai được xì dách, xì bàng mà ăn cái thì giành cái */
export type CaiMode = 'rotate' | 'steal'

export interface XDState {
  v: 1
  seats: number[]
  bots: number[]
  rounds: number
  round: number // từ 1
  mode: CaiMode
  phase: Phase
  t0: number
  until: number
  rid: string // khoá kho kín của ván này
  cai: number
  cut: number // chỗ kinh bài 1..51, 0 = chưa kinh (chỉ để nhìn)
  chips: number[]
  loan: number[]
  bet: number[]
  cnt: number[] // số lá đang cầm
  done: number[] // 1 = đã dằn
  seen: number[] // nhà cái xét lúc đang cầm mấy lá, 0 = chưa xét
  shown: number[][] // bài đã lật, [] = chưa
  guess: number[] // 0 chưa đoán, 1 cái quắc, 2 cái không quắc
  ready: number[]
  delta: number[]
  bonus: number[]
  wins: number[]
  busts: number[]
  specials: number[]
  seq: number
}

export type XDAction =
  | { t: 'bet'; n: number }
  | { t: 'cut'; at: number }
  | { t: 'deal'; now: number }
  | { t: 'draw'; now: number }
  | { t: 'stand'; now: number }
  | { t: 'check'; to: number; now: number }
  | { t: 'show'; cards: number[]; now: number }
  | { t: 'guess'; g: 1 | 2 }
  | { t: 'ready'; now: number }
  | { t: 'tick'; now: number }

const zeros = () => Array<number>(SEATS).fill(0)
export const cons = (s: XDState) => s.seats.filter((p) => p !== s.cai)
export const netOf = (s: XDState, p: number) => s.chips[p] - s.loan[p]
export const maxBet = (s: XDState, p: number) => Math.max(MIN_BET, Math.min(BETS[BETS.length - 1], s.chips[p]))
export const allBet = (s: XDState) => cons(s).every((p) => s.bet[p] > 0)

function clone(s: XDState): XDState {
  const c = { ...s }
  for (const k of Object.keys(c) as (keyof XDState)[]) if (Array.isArray(c[k])) (c as Record<string, unknown>)[k] = (c[k] as unknown[]).slice()
  return c
}

function openRound(s: XDState, now: number, rnd: () => number) {
  s.phase = 'bet'
  s.t0 = now
  s.until = now + BET_MS
  s.rid = `r${s.round}x${Math.floor(rnd() * 36 ** 6).toString(36)}`
  s.cut = 0
  for (const k of ['bet', 'cnt', 'done', 'seen', 'guess', 'ready', 'delta', 'bonus'] as const) s[k] = zeros()
  s.shown = Array.from({ length: SEATS }, () => [])
  for (const p of s.seats)
    if (s.chips[p] < MIN_BET) {
      s.loan[p] += LOAN_TO - s.chips[p]
      s.chips[p] = LOAN_TO
    }
}

export function newState(seats: number[], rnd: () => number, o: Record<string, unknown> = {}): XDState {
  const order = [...new Set(seats)].filter((x) => x >= 0 && x < SEATS).sort((a, b) => a - b)
  const host = Number(o.host ?? -1)
  const rounds = Number(o.rounds)
  const s: XDState = {
    v: 1,
    seats: order,
    bots: (Array.isArray(o.bots) ? (o.bots as number[]) : []).filter((x) => order.includes(x)),
    rounds: (ROUND_CHOICES as readonly number[]).includes(rounds) ? rounds : DEFAULT_ROUNDS,
    round: 1,
    mode: o.banker === 'steal' ? 'steal' : 'rotate',
    phase: 'bet', t0: 0, until: 0, rid: '',
    cai: order.includes(host) ? host : order[0],
    cut: 0,
    chips: zeros().map((_, i) => (order.includes(i) ? START : 0)),
    loan: zeros(), bet: zeros(), cnt: zeros(), done: zeros(), seen: zeros(), shown: [], guess: zeros(), ready: zeros(),
    delta: zeros(), bonus: zeros(), wins: zeros(), busts: zeros(), specials: zeros(), seq: 0,
  }
  openRound(s, Number(o.now) || 0, rnd)
  return s
}

const toOpen = (s: XDState, now: number) => {
  for (const p of s.seats) s.done[p] = 1
  s.phase = 'open'
  s.t0 = now
  s.until = now + OPEN_MS
  if (s.seats.every((p) => s.shown[p].length)) settle(s, now)
}
const toBank = (s: XDState, now: number) => {
  for (const p of cons(s)) s.done[p] = 1
  s.phase = 'bank'
  s.t0 = now
  s.until = now + BANK_MS
}
const checkBank = (s: XDState, now: number) => {
  if (s.phase === 'play' && cons(s).every((p) => s.done[p])) toBank(s, now)
}
const extend = (s: XDState, now: number) => {
  s.until = Math.max(s.until, Math.min(now + DRAW_MS, s.t0 + CAP_MS))
}

function settle(s: XDState, now: number) {
  const cai = s.shown[s.cai].length ? s.shown[s.cai] : null
  for (const p of cons(s)) {
    const mine = s.shown[p].length ? s.shown[p] : null
    // bị xét sớm thì so với bài nhà cái lúc đó
    const d = judge(mine, cai && s.seen[p] ? cai.slice(0, s.seen[p]) : cai) * s.bet[p]
    s.delta[p] = d
    s.delta[s.cai] -= d
    if (d > 0) s.wins[p]++
    else if (d < 0) s.wins[s.cai]++
  }
  const caiBust = !!cai && evaluate(cai).kind === 'quac'
  for (const p of s.seats) {
    if (cai && s.guess[p]) s.bonus[p] = (s.guess[p] === 1) === caiBust ? GUESS_PRIZE : 0
    s.chips[p] += s.delta[p] + s.bonus[p]
    const k = s.shown[p].length ? evaluate(s.shown[p]).kind : 'non'
    if (k === 'quac') s.busts[p]++
    if (POWER[k] > 1) s.specials[p]++
  }
  s.phase = 'settle'
  s.t0 = now
  s.until = now + SETTLE_MS
}

function nextRound(s: XDState, now: number, rnd: () => number) {
  if (s.round >= s.rounds) {
    s.phase = 'over'
    s.until = 0
    return
  }
  const i = s.seats.indexOf(s.cai)
  const after = s.seats.map((_, k) => s.seats[(i + 1 + k) % s.seats.length])
  if (s.mode === 'rotate') s.cai = after[0]
  else s.cai = after.find((p) => p !== s.cai && s.delta[p] > 0 && isNatural(s.shown[p])) ?? s.cai
  s.round++
  openRound(s, now, rnd)
}

export function apply(s0: XDState, seat: number, a: XDAction, rnd: () => number): XDState | null {
  if (!a || typeof a !== 'object' || s0.phase === 'over' || !s0.seats.includes(seat)) return null
  const s = clone(s0)
  s.seq++
  const isCai = seat === s.cai
  const now = 'now' in a ? Number(a.now) || 0 : 0
  switch (a.t) {
    case 'bet':
      if (s.phase !== 'bet' || isCai || !(BETS as readonly number[]).includes(a.n) || a.n > maxBet(s, seat) || s.bet[seat] === a.n) return null
      s.bet[seat] = a.n
      return s
    case 'cut':
      if (s.phase !== 'bet' || s.cut || !(a.at >= 1 && a.at <= 51)) return null
      s.cut = Math.round(a.at)
      return s
    case 'deal':
      if (s.phase !== 'bet' || (!allBet(s) && now < s.until)) return null
      for (const p of s.seats) {
        s.cnt[p] = 2
        if (p !== s.cai && !s.bet[p]) s.bet[p] = MIN_BET
      }
      s.phase = 'play'
      s.t0 = now
      s.until = now + PLAY_MS
      return s
    case 'draw':
      if (s.phase !== (isCai ? 'bank' : 'play') || s.done[seat] || s.shown[seat].length || s.cnt[seat] >= MAX_CARDS) return null
      s.cnt[seat]++
      extend(s, now)
      return s
    case 'stand':
      if (s.phase !== (isCai ? 'bank' : 'play') || s.done[seat]) return null
      s.done[seat] = 1
      if (isCai) toOpen(s, now)
      else checkBank(s, now)
      return s
    case 'check':
      if (s.phase !== 'bank' || !isCai || a.to === seat || !s.seats.includes(a.to) || s.seen[a.to] || s.shown[a.to].length) return null
      s.seen[a.to] = s.cnt[seat]
      if (cons(s).every((p) => s.seen[p] || s.shown[p].length)) toOpen(s, now)
      return s
    case 'show': {
      const c = a.cards
      if (!Array.isArray(c) || !c.length || c.length !== s.cnt[seat] || s.shown[seat].length) return null
      if (!c.every((x) => Number.isInteger(x) && x >= 0 && x < 52)) return null
      const out = new Set(s.shown.flat())
      if (new Set(c).size !== c.length || c.some((x) => out.has(x))) return null
      const nat = isNatural(c) && (s.phase === 'play' || s.phase === 'bank')
      if (!(s.phase === 'open' || nat || (s.phase === 'bank' && s.seen[seat]))) return null
      s.shown[seat] = c.slice()
      s.done[seat] = 1
      if (s.phase === 'open') {
        if (s.seats.every((p) => s.shown[p].length)) settle(s, now)
      } else if (isCai) toOpen(s, now)
      else if (s.phase === 'play') checkBank(s, now)
      return s
    }
    case 'guess':
      // chỉ đoán được khi mình đã dằn và nhà cái chưa rút lá nào
      if (isCai || !s.done[seat] || s.guess[seat] || s.cnt[s.cai] !== 2 || (s.phase !== 'play' && s.phase !== 'bank') || (a.g !== 1 && a.g !== 2)) return null
      s.guess[seat] = a.g
      return s
    case 'ready':
      if (s.phase !== 'settle' || s.ready[seat]) return null
      s.ready[seat] = 1
      if (s.seats.every((p) => s.ready[p] || s.bots.includes(p))) nextRound(s, now, rnd)
      return s
    case 'tick':
      if (s.phase === 'play' && now >= s.until + GRACE_MS) toBank(s, now)
      else if (s.phase === 'bank' && now >= s.until + GRACE_MS) toOpen(s, now)
      else if (s.phase === 'open' && now >= s.until) settle(s, now)
      else if (s.phase === 'settle' && now >= s.until) nextRound(s, now, rnd)
      else return null
      return s
  }
  return null
}

// ---------- normalize ----------
function arr(x: unknown): unknown[] {
  if (Array.isArray(x)) return x
  if (!x || typeof x !== 'object') return []
  const out: unknown[] = []
  for (const [k, v] of Object.entries(x)) if (/^\d+$/.test(k)) out[Number(k)] = v
  return out
}
const num = (x: unknown, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d)
const nums = (x: unknown) => arr(x).filter((v): v is number => typeof v === 'number')
const eight = (x: unknown) => {
  const a = arr(x)
  return zeros().map((_, i) => num(a[i]))
}

export function normalize(raw: unknown): XDState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const seats = nums(r.seats)
  const shown = arr(r.shown)
  const phase = String(r.phase) as Phase
  return {
    v: 1,
    seats,
    bots: nums(r.bots),
    rounds: num(r.rounds, DEFAULT_ROUNDS),
    round: num(r.round, 1),
    mode: r.mode === 'steal' ? 'steal' : 'rotate',
    phase: ['bet', 'play', 'bank', 'open', 'settle', 'over'].includes(phase) ? phase : 'bet',
    t0: num(r.t0),
    until: num(r.until),
    rid: String(r.rid || ''),
    cai: num(r.cai, seats[0] ?? 0),
    cut: num(r.cut),
    chips: eight(r.chips), loan: eight(r.loan), bet: eight(r.bet), cnt: eight(r.cnt), done: eight(r.done), seen: eight(r.seen),
    shown: zeros().map((_, i) => nums(shown[i])),
    guess: eight(r.guess), ready: eight(r.ready), delta: eight(r.delta), bonus: eight(r.bonus),
    wins: eight(r.wins), busts: eight(r.busts), specials: eight(r.specials),
    seq: num(r.seq),
  }
}

export function result(s: XDState): number[] | null {
  if (s.phase !== 'over') return null
  return s.seats.slice().sort((a, b) => netOf(s, b) - netOf(s, a) || s.wins[b] - s.wins[a] || a - b)
}

// ---------- máy chơi ----------
/** Máy cầm `cards` thì có rút thêm không. Nhà cái máy dừng ở 17, tay con máy hơi liều tuỳ lúc. */
export function botDraws(s: XDState, seat: number, cards: number[], rnd: () => number): boolean {
  const v = evaluate(cards, seat === s.cai ? AGE_CAI : AGE)
  if (cards.length >= MAX_CARDS || v.kind === 'quac' || v.kind === 'bang' || v.kind === 'dach') return false
  if (v.kind === 'non') return true
  // 4 lá mà còn nhẹ thì săn ngũ linh
  if (cards.length === 4 && v.pts <= 17) return true
  if (seat === s.cai) return v.pts < 16 || (v.pts === 16 && rnd() < 0.5)
  return v.pts === 16 && rnd() < 0.3
}
export function botBet(s: XDState, seat: number, rnd: () => number): number {
  const ok = BETS.filter((n) => n <= maxBet(s, seat))
  return ok[Math.min(ok.length - 1, Math.floor(rnd() ** 1.4 * ok.length))]
}

export const XiDach: GameDef<XDState, XDAction> = {
  id: 'xidach',
  name: 'Xì Dách',
  minPlayers: 2,
  maxPlayers: SEATS,
  newState,
  normalize,
  turn: (s) => (s.phase === 'over' ? -1 : s.cai),
  apply,
  // máy thật nằm ở useTable.ts vì phải xem bài trong kho kín; ở đây chỉ là nước đi an toàn
  bot: (s, seat, rnd) =>
    s.phase === 'bet' ? { t: 'bet', n: botBet(s, seat, rnd) } : s.phase === 'settle' ? { t: 'ready', now: s.until } : { t: 'tick', now: 0 },
  result,
}
