// Lô Tô cho 2–8 người: chọn tờ, nghe kêu số, tự dò, kín một hàng ngang thì hô Kinh ăn cả hũ. Xu ảo.
// Trạng thái là JSON thuần. Dấu trên tờ của ai nằm ở máy người đó, phòng chỉ cần các số đã kêu để xét Kinh.
import { pace } from '../pace'
import type { GameDef } from '../types'
import { N, TOP, rowNums, sheet } from './sheet'

export const SEATS = 8
export const TABLE = 20 // số tờ bày trên chiếu
export const PRICE = 10
export const FINE = 5
export const START_BAL = 300
export const AMMO = 3 // cà chua mỗi ván
export const PICK_MS = 25_000
/** Có người hô Kinh thì đợi chừng này xem ai Kinh trùng */
export const CHECK_MS = 6_000
export const SHOW_MS = 11_000
const LAST_CALL_MS = 15_000 // kêu hết 90 số mà chưa ai hô
const REACT_GAP = 900
const FOUL_GAP = 3000

export const ROUNDS = [1, 3, 5, 8]
export const MAXES: [number, string][] = [[1, '1 tờ'], [2, 'tối đa 2 tờ']]
/** gap: bao lâu kêu một số; reveal: đọc câu vần xong mới hiện số */
export const PACES = {
  slow: { gap: 10_000, reveal: 4_400 },
  normal: { gap: 6_000, reveal: 2_400 },
  fast: { gap: 4_800, reveal: 1_600 },
}
export type Pace = keyof typeof PACES
export const PACE_NAMES: [Pace, string][] = [['slow', 'Thong thả'], ['normal', 'Vừa'], ['fast', 'Nhanh']]
export const CALLERS: [string, string][] = [['turn', 'Người vừa Kinh'], ['auto', 'Máy kêu']]
export const HANDS: [string, string][] = [['hand', 'Tự dò, sót ráng chịu'], ['auto', 'Máy dò giùm']]
export const DEFAULTS = { rounds: 3, sheets: 2, pace: 'normal', caller: 'turn', hand: 'hand' }

/** Món thả: hình hoặc câu nói. Cà chua ném trúng ai thì che tờ của người đó một lúc */
export const REACTS = ['🍅', '👏', '😂', '😱', '🙏', '🧧', 'Từ từ thôi!', 'Lẹ lên!', 'Đợi hoài!']
export const TOMATO = 0
export const SPLAT_MS = 6000

export type Phase = 'pick' | 'play' | 'check' | 'show' | 'over'
const PHASES: Phase[] = ['pick', 'play', 'check', 'show', 'over']

export type LTAction =
  | { t: 'take'; i: number; now: number }
  | { t: 'ready'; now: number }
  | { t: 'draw'; now: number }
  | { t: 'kinh'; i: number; row: number; now: number }
  | { t: 'react'; k: number; to: number; now: number }
  | { t: 'next'; now: number }
  | { t: 'tick'; now: number }

export interface LTState {
  v: 1
  id: number // phân biệt các trận, để máy nhớ đúng dấu đã đánh
  players: number[]
  bots: number[]
  rounds: number
  max: number
  pace: Pace
  human: boolean // người kêu số thay vì máy
  hand: boolean // tự dò
  round: number
  phase: Phase
  t0: number // lúc vào pha; pha play là lúc kêu số gần nhất
  deck: number // seed của các tờ ván này
  own: number[] // [TABLE] ghế giữ tờ, -1 là còn trên chiếu
  ready: number[] // [8]
  bal: number[] // [8]
  wins: number[] // [8]
  pot: number
  called: number[]
  caller: number // -1: máy kêu
  kinh: { seat: number; i: number; row: number }[]
  gain: number // mỗi người Kinh được chừng này
  foul: { seat: number; i: number; row: number; at: number }[]
  ammo: number[] // [8]
  react: { seat: number; to: number; k: number; at: number }[]
  seq: number
}

const num = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) ? x : d)
const vals = (x: unknown): unknown[] => (Array.isArray(x) ? x : x && typeof x === 'object' ? Object.values(x) : [])
const nums = (x: unknown) => vals(x).filter((v): v is number => typeof v === 'number')
const table = (x: unknown, n: number, d = 0) => Array.from({ length: n }, (_, i) => num(((x || {}) as Record<number, unknown>)[i], d))
const paceOf = (x: unknown): Pace => (typeof x === 'string' && Object.hasOwn(PACES, x) ? (x as Pace) : 'normal')

export const cellsOf = (s: LTState, i: number) => sheet(s.deck + i)
export const sheetsOf = (s: LTState, seat: number) => s.own.flatMap((o, i) => (o === seat ? [i] : []))
export const revealMs = (s: LTState) => PACES[s.pace].reveal
/** Người kêu được bốc số kế sau chừng này */
export const minGap = (s: LTState) => PACES[s.pace].reveal + 1500
export const shown = (s: LTState, now: number) => s.phase !== 'play' || now >= s.t0 + revealMs(s)
/** Các số cả phòng đã thấy (số vừa bốc phải đọc xong câu vần mới tính) */
export const heard = (s: LTState, now: number) => (shown(s, now) ? s.called : s.called.slice(0, -1))

export const turn = (s: LTState) => (s.phase === 'over' || !s.players.length ? -1 : Math.min(...s.players))
export const phaseMs = (s: LTState) =>
  ({ pick: PICK_MS, play: s.called.length >= TOP ? LAST_CALL_MS : PACES[s.pace].gap, check: CHECK_MS, show: SHOW_MS, over: 0 })[s.phase]
export const deadline = (s: LTState) => (s.phase === 'over' ? 0 : s.t0 + phaseMs(s))

/** Từng hàng của các tờ ghế này giữ, kèm các số còn thiếu */
export function rowsOf(s: LTState, seat: number, called: number[]) {
  const done = new Set(called)
  return sheetsOf(s, seat).flatMap((i) =>
    Array.from({ length: N }, (_, row) => ({ i, row, miss: rowNums(cellsOf(s, i), row).filter((n) => !done.has(n)) })),
  )
}
/** Các số ghế này đang chờ (hàng chỉ thiếu một số) */
export const waits = (s: LTState, seat: number, called: number[]) =>
  [...new Set(rowsOf(s, seat, called).flatMap((r) => (r.miss.length === 1 ? r.miss : [])))].sort((a, b) => a - b)
export const fullRow = (s: LTState, seat: number, called: number[]) => rowsOf(s, seat, called).find((r) => !r.miss.length)

export function newState(seats: number[], rnd: () => number, o: Record<string, unknown> = {}): LTState {
  const bots = nums(o.bots)
  const people = seats.filter((x) => !bots.includes(x))
  const line = people.length ? people : seats
  const human = o.caller !== 'auto'
  return {
    v: 1, id: Math.floor(rnd() * 1e9), players: [...seats], bots,
    rounds: ROUNDS.includes(num(o.rounds, 0)) ? num(o.rounds, 0) : DEFAULTS.rounds,
    max: num(o.sheets, DEFAULTS.sheets) === 1 ? 1 : 2,
    pace: paceOf(o.pace), human, hand: o.hand !== 'auto',
    round: 1, phase: 'pick', t0: num(o.now, Date.now()), deck: Math.floor(rnd() * 2e9),
    own: Array(TABLE).fill(-1), ready: Array(SEATS).fill(0),
    bal: Array.from({ length: SEATS }, (_, i) => (seats.includes(i) ? START_BAL : 0)), wins: Array(SEATS).fill(0),
    pot: 0, called: [], caller: human ? line[Math.floor(rnd() * line.length) % line.length] : -1,
    kinh: [], gain: 0, foul: [], ammo: Array(SEATS).fill(AMMO), react: [], seq: 0,
  }
}

function begin(s: LTState, now: number, rnd: () => number): LTState {
  const own = [...s.own], bal = [...s.bal]
  let pot = s.pot
  // ai chưa kịp chọn thì được phát một tờ
  for (const p of s.players)
    if (!own.includes(p)) {
      const free = own.flatMap((o, i) => (o < 0 ? [i] : []))
      own[free[Math.floor(rnd() * free.length) % free.length]] = p
    }
  for (const p of own)
    if (p >= 0) {
      const pay = Math.min(PRICE, bal[p])
      bal[p] -= pay
      pot += pay
    }
  return { ...s, own, bal, pot, phase: 'play', t0: now, called: [] }
}

function draw(s: LTState, now: number, rnd: () => number): LTState {
  const left = Array.from({ length: TOP }, (_, i) => i + 1).filter((n) => !s.called.includes(n))
  return { ...s, called: [...s.called, left[Math.floor(rnd() * left.length) % left.length]], t0: now }
}

function settle(s: LTState, now: number): LTState {
  const bal = [...s.bal], wins = [...s.wins]
  const gain = s.kinh.length ? Math.floor(s.pot / s.kinh.length) : 0
  for (const k of s.kinh) {
    bal[k.seat] += gain
    wins[k.seat]++
  }
  return { ...s, bal, wins, gain, pot: s.pot - gain * s.kinh.length, phase: 'show', t0: now }
}

function nextRound(s: LTState, now: number, rnd: () => number): LTState {
  if (s.round >= s.rounds) return { ...s, phase: 'over', t0: now }
  const from = s.players.indexOf(s.caller)
  return {
    ...s, round: s.round + 1, phase: 'pick', t0: now, deck: Math.floor(rnd() * 2e9),
    own: Array(TABLE).fill(-1), ready: Array(SEATS).fill(0), called: [], kinh: [], gain: 0, foul: [], ammo: Array(SEATS).fill(AMMO),
    caller: !s.human ? -1 : s.kinh.length ? s.kinh[0].seat : s.players[(from + 1) % s.players.length],
  }
}

const int = (x: unknown, n: number): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) < n

export function apply(s0: LTState, seat: number, a: LTAction, rnd: () => number): LTState | null {
  if (!a || typeof a !== 'object' || typeof a.now !== 'number' || !Number.isFinite(a.now)) return null
  const now = a.now
  const s: LTState = { ...s0, seq: s0.seq + 1 }
  if (a.t === 'tick') {
    if (s.phase === 'over' || now < deadline(s)) return null
    if (s.phase === 'pick') return begin(s, now, rnd)
    if (s.phase === 'play') return s.called.length >= TOP ? settle(s, now) : draw(s, now, rnd)
    if (s.phase === 'check') return settle(s, now)
    return nextRound(s, now, rnd)
  }
  if (!s.players.includes(seat)) return null
  switch (a.t) {
    case 'react': {
      if (!int(a.k, REACTS.length) || (a.to !== -1 && (!s.players.includes(a.to) || a.to === seat))) return null
      if (s.react.some((x) => x.seat === seat && now - x.at < REACT_GAP)) return null
      const n = { ...s, react: [...s.react.filter((x) => x.seat !== seat), { seat, to: a.to, k: a.k, at: now }] }
      if (a.k !== TOMATO) return n
      if (a.to < 0 || !s.ammo[seat]) return null
      return { ...n, ammo: s.ammo.map((x, i) => (i === seat ? x - 1 : x)) }
    }
    case 'take': {
      if (s.phase !== 'pick' || !int(a.i, TABLE) || s.ready[seat]) return null
      if (s.own[a.i] !== seat && (s.own[a.i] >= 0 || sheetsOf(s, seat).length >= s.max)) return null
      return { ...s, own: s.own.map((o, i) => (i === a.i ? (o === seat ? -1 : seat) : o)) }
    }
    case 'ready': {
      if (s.phase !== 'pick' || s.ready[seat] || !s.own.includes(seat)) return null
      const n = { ...s, ready: s.ready.map((x, i) => (i === seat ? 1 : x)) }
      return n.players.every((p) => n.ready[p]) ? begin(n, now, rnd) : n
    }
    case 'draw':
      return s.phase === 'play' && seat === s.caller && s.called.length < TOP && now >= s.t0 + (s.called.length ? minGap(s) : 1500) ? draw(s, now, rnd) : null
    case 'kinh': {
      if ((s.phase !== 'play' && s.phase !== 'check') || !int(a.i, TABLE) || !int(a.row, N) || s.own[a.i] !== seat) return null
      if (s.kinh.some((k) => k.seat === seat) || s.foul.some((f) => f.seat === seat && now - f.at < FOUL_GAP)) return null
      const said = heard(s, now)
      const claim = { seat, i: a.i, row: a.row }
      if (rowNums(cellsOf(s, a.i), a.row).every((n) => said.includes(n)))
        return { ...s, called: said, kinh: [...s.kinh, claim], ...(s.phase === 'play' ? { phase: 'check', t0: now } : {}) }
      const pay = Math.min(FINE, s.bal[seat])
      return { ...s, bal: s.bal.map((b, i) => (i === seat ? b - pay : b)), pot: s.pot + pay, foul: [...s.foul.filter((f) => f.seat !== seat), { ...claim, at: now }] }
    }
    case 'next':
      return s.phase === 'show' && now > s.t0 + 3000 ? nextRound(s, now, rnd) : null
  }
  return null
}

export function bot(s: LTState, seat: number, rnd: () => number, now: number = Date.now()): LTAction {
  const idle: LTAction = { t: 'tick', now }
  if (s.phase === 'over' || !s.players.includes(seat)) return idle
  const el = now - s.t0
  // bị ném cà chua thì thỉnh thoảng ném lại; chỉ đáp cà chua, để các máy không trêu nhau mãi
  const got = s.react.find((x) => x.k === TOMATO && x.to === seat && now - x.at > 1200 && now - x.at < 3000)
  if (got && got.at % 2 === 0 && !s.react.some((x) => x.seat === seat && x.at > got.at))
    return { t: 'react', k: s.ammo[seat] && s.phase === 'play' ? TOMATO : 2, to: got.seat, now }
  if (s.phase === 'pick') {
    if (s.ready[seat]) return idle
    const mine = sheetsOf(s, seat).length
    const want = s.max === 1 || pace(0, 100, s.t0, seat, 1) > 45 ? 1 : 2
    if (el < pace(1500, 5000, s.t0, seat, mine) + mine * 2200) return idle
    if (mine >= want) return { t: 'ready', now }
    const free = s.own.flatMap((o, i) => (o < 0 ? [i] : []))
    return free.length ? { t: 'take', i: free[Math.floor(rnd() * free.length) % free.length], now } : idle
  }
  if (s.phase === 'play' || s.phase === 'check') {
    if (!s.kinh.some((k) => k.seat === seat) && shown(s, now)) {
      // dò bằng mắt cũng mất một lúc, nên người nhanh tay vẫn hô trước máy
      const seen = el - (s.phase === 'play' ? revealMs(s) : 0)
      const row = fullRow(s, seat, s.called)
      if (row && seen > pace(1800, 5200, s.called.length, s.deck, seat)) return { t: 'kinh', i: row.i, row: row.row, now }
    }
    if (s.phase === 'play' && seat === s.caller && s.called.length < TOP && el > Math.max(minGap(s), PACES[s.pace].gap * 0.75) + pace(0, 1500, s.t0, seat)) return { t: 'draw', now }
    // thấy ai sắp Kinh thì ném phá
    if (s.phase === 'play' && s.ammo[seat] && !s.react.some((x) => x.seat === seat && now - x.at < 4000) && el > 3200 && rnd() < 0.012) {
      const near = s.players.filter((p) => p !== seat && waits(s, p, s.called).length)
      if (near.length) return { t: 'react', k: TOMATO, to: near[Math.floor(rnd() * near.length) % near.length], now }
    }
  }
  if (s.phase === 'show' && el > 1500 && el < 4000 && rnd() < 0.05 && !s.react.some((x) => x.seat === seat && x.at > s.t0))
    return { t: 'react', k: s.kinh.some((k) => k.seat === seat) ? 5 : 1, to: -1, now }
  return idle
}

export const result = (s: LTState): number[] | null =>
  s.phase === 'over' ? [...s.players].sort((a, b) => s.bal[b] - s.bal[a] || s.wins[b] - s.wins[a] || a - b) : null

export function normalize(raw: unknown): LTState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const got = nums(r.players).filter((x) => int(x, SEATS))
  const claims = (x: unknown) =>
    vals(x).flatMap((y) => {
      const m = y as Record<string, unknown> | null
      return m && int(m.seat, SEATS) && int(m.i, TABLE) && int(m.row, N) ? [{ seat: m.seat, i: m.i, row: m.row, at: num(m.at, 0) }] : []
    })
  return {
    v: 1, id: num(r.id, 0), players: got.length ? got : [0], bots: nums(r.bots),
    rounds: num(r.rounds, DEFAULTS.rounds), max: num(r.max, 2), pace: paceOf(r.pace), human: r.human !== false, hand: r.hand !== false,
    round: num(r.round, 1), phase: PHASES.includes(r.phase as Phase) ? (r.phase as Phase) : 'pick', t0: num(r.t0, 0), deck: num(r.deck, 0),
    own: table(r.own, TABLE, -1), ready: table(r.ready, SEATS), bal: table(r.bal, SEATS), wins: table(r.wins, SEATS),
    pot: num(r.pot, 0), called: nums(r.called), caller: num(r.caller, -1),
    kinh: claims(r.kinh).map(({ seat, i, row }) => ({ seat, i, row })), gain: num(r.gain, 0), foul: claims(r.foul),
    ammo: table(r.ammo, SEATS),
    react: vals(r.react).flatMap((x) => {
      const m = x as Record<string, unknown> | null
      return m && typeof m.seat === 'number' ? [{ seat: m.seat, to: num(m.to, -1), k: num(m.k, 0), at: num(m.at, 0) }] : []
    }),
    seq: num(r.seq, 0),
  }
}

export const LoTo: GameDef<LTState, LTAction> = {
  id: 'loto', name: 'Lô Tô', minPlayers: 2, maxPlayers: SEATS,
  newState, normalize, turn, apply, bot, result,
}
