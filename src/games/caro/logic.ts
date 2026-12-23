// Cờ Ca Rô cho 2–8 người: phe X đấu phe O, người cùng phe thay nhau đánh. Trạng thái là JSON thuần.
// Ai chưa tới lượt vẫn có việc: cùng phe thì chỉ chỗ, khác phe thì đoán ô sắp đánh. Đoán trúng đủ lần thì phe được cục tẩy.
import { pace } from '../pace'
import type { GameDef } from '../types'
import { think, type Level } from './ai'
import { CELLS, EMPTY, put, winLine, winSpots } from './rules'

export const SEATS = 8
export const SIDE_NAMES = ['Phe X', 'Phe O']
export const SIDE_COLORS = ['#D2382C', '#2467B8']
export const NEEDS = [1, 2, 3]
export const SECONDS = [15, 30, 60]
export const BLOCKS: [string, string][] = [['yes', 'Không tính thắng'], ['no', 'Vẫn thắng']]
export const RUBS: [string, string][] = [['yes', 'Có'], ['no', 'Không, chơi cổ điển']]
export const LEVELS: [Level, string][] = [['easy', 'Dễ'], ['normal', 'Vừa'], ['hard', 'Khó']]
export const DEFAULTS = { need: 2, seconds: 30, block: 'yes', rub: 'yes', level: 'normal' }
/** Phe đoán trúng chừng này lần thì được một cục tẩy */
export const RUB_HITS = 3
/** Cần mấy quân thẳng hàng */
export const ROW = 5
const INTRO = 2500
export const END_MS = 7000
/** Người để hết giờ thì các lượt sau chỉ đợi chừng này, tới khi họ chạm lại */
const AWAY_MS = 5000
const REACT_GAP = 900

/** Món thả: hình hoặc câu nói */
export const REACTS = ['👏', '😂', '😱', '🔥', '🍅', '🩴', '🌹', 'Cao tay!', 'Nhanh nào!', 'Chặn đi kìa!']

export type CRAction =
  | { t: 'mv'; c: number; now: number }
  | { t: 'rub'; c: number; now: number }
  | { t: 'mark'; c: number }
  | { t: 'react'; k: number; to: number; now: number }
  | { t: 'next'; now: number }
  | { t: 'tick'; now: number }

export interface CRState {
  v: 1
  block: boolean
  rub: boolean // có chơi cục tẩy
  need: number
  limit: number
  level: Level
  teams: number[][] // ghế của phe X và phe O, theo thứ tự thay nhau đánh
  turnOf: number[] // mỗi phe: số lượt đã đánh, để biết tới ai
  bots: number[]
  cells: string
  cur: number // phe đang đánh
  first: number // phe đánh trước ván này
  /** việc vừa xảy ra trên bàn; auto: hết giờ nên máy đánh giùm */
  last: { c: number; seat: number; k: 'mv' | 'rub'; auto: boolean } | null
  marks: { seat: number; c: number }[] // chỉ chỗ và đoán, cho lượt đang diễn ra
  hit: number[] // ghế vừa đoán trúng
  eyes: number[] // theo ghế: số lần đoán trúng cả trận
  luck: number[] // theo phe: đã trúng mấy lần, đủ RUB_HITS thì đổi lấy cục tẩy
  rubs: number[] // theo phe: 0 hoặc 1 cục tẩy
  away: number[] // ghế để hết giờ ở lượt trước
  react: { seat: number; to: number; k: number; at: number }[]
  wins: number[]
  round: number
  end: '' | 'win' | 'full'
  win: number // phe thắng ván này
  line: number[]
  over: boolean
  t0: number
  seq: number
}

export const sideOf = (s: CRState, seat: number) => s.teams.findIndex((t) => t.includes(seat))
export const mover = (s: CRState) => s.teams[s.cur][s.turnOf[s.cur] % s.teams[s.cur].length]
export const turn = (s: CRState) => (s.over ? -1 : mover(s))
export const deadline = (s: CRState) =>
  s.over ? 0 : s.t0 + (s.end ? END_MS : s.away.includes(mover(s)) ? AWAY_MS : s.limit)
const ruleOf = (s: CRState) => ({ need: ROW, block: s.block })

/** Ghế chẵn phe X, ghế lẻ phe O, rồi san cho hai phe chênh nhau nhiều nhất một người */
export function split(seats: number[]): number[][] {
  const teams = [seats.filter((x) => x % 2 === 0), seats.filter((x) => x % 2)]
  for (;;) {
    const [a, b] = teams[0].length > teams[1].length ? teams : [teams[1], teams[0]]
    if (a.length - b.length < 2) return teams
    b.push(a.pop()!)
  }
}

const num = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) ? x : d)
const vals = (x: unknown): unknown[] => (Array.isArray(x) ? x : x && typeof x === 'object' ? Object.values(x) : [])
const nums = (x: unknown) => vals(x).filter((v): v is number => typeof v === 'number')
const table = (x: unknown, n: number) => Array.from({ length: n }, (_, i) => num(((x || {}) as Record<number, unknown>)[i], 0))
const level = (x: unknown): Level => (LEVELS.some(([l]) => l === x) ? (x as Level) : 'normal')

export function newState(seats: number[], rnd: () => number, o: Record<string, unknown> = {}): CRState {
  const teams = split(seats)
  const first = rnd() < 0.5 ? 0 : 1
  return {
    v: 1, block: o.block !== 'no', rub: o.rub !== 'no',
    need: NEEDS.includes(num(o.need, 0)) ? num(o.need, 0) : DEFAULTS.need,
    limit: (SECONDS.includes(num(o.seconds, 0)) ? num(o.seconds, 0) : DEFAULTS.seconds) * 1000,
    level: level(o.level),
    teams, turnOf: [0, 0], bots: nums(o.bots),
    cells: EMPTY, cur: first, first, last: null, marks: [], hit: [], eyes: Array(SEATS).fill(0),
    luck: [0, 0], rubs: [0, 0], away: [], react: [],
    wins: [0, 0], round: 1, end: '', win: -1, line: [], over: false,
    t0: num(o.now, Date.now()) + INTRO, seq: 0,
  }
}

function nextRound(s: CRState, now: number): CRState {
  const first = 1 - s.first
  return {
    ...s, cells: EMPTY, cur: first, first, last: null, marks: [], hit: [],
    luck: [0, 0], rubs: [0, 0],
    round: s.round + 1, end: '', win: -1, line: [], t0: now + INTRO,
  }
}

/** Nước ép: có phe sắp thắng ngay nên ai cũng biết phải đánh đâu, đoán trúng không tính */
export const obvious = (s: CRState) => s.teams.some((_, i) => winSpots(s.cells, i, ROW, s.block).length > 0)

function place(s: CRState, c: number, now: number, auto: boolean): CRState {
  const seat = mover(s)
  const cells = put(s.cells, c, String(s.cur))
  const eyes = [...s.eyes], luck = [...s.luck], rubs = [...s.rubs]
  let hit: number[] = []
  if (!auto && s.last && !obvious(s)) {
    hit = s.marks.filter((m) => m.c === c && sideOf(s, m.seat) !== s.cur).map((m) => m.seat)
    for (const x of hit) eyes[x]++
    const foe = 1 - s.cur
    // đang giữ cục tẩy thì dùng đi đã
    if (s.rub && hit.length && !rubs[foe] && ++luck[foe] >= RUB_HITS) {
      luck[foe] = 0
      rubs[foe] = 1
    }
  }
  const n: CRState = {
    ...s, cells, eyes, luck, rubs, hit, marks: [], last: { c, seat, k: 'mv', auto },
    turnOf: s.turnOf.map((x, i) => (i === s.cur ? x + 1 : x)), t0: Math.max(now, s.t0),
  }
  const line = winLine(cells, c, ROW, s.block)
  if (line) {
    const wins = s.wins.map((x, i) => (i === s.cur ? x + 1 : x))
    return { ...n, end: 'win', win: s.cur, line, wins, over: wins[s.cur] >= s.need }
  }
  if (!cells.includes('.')) return { ...n, end: 'full' }
  return { ...n, cur: 1 - s.cur }
}

const okCell = (c: unknown): c is number => Number.isInteger(c) && (c as number) >= 0 && (c as number) < CELLS
/** Tẩy được quân của phe khác, trừ quân vừa đánh */
export const canRub = (s: CRState, c: number) => s.cells[c] !== '.' && s.cells[c] !== String(s.cur) && !(s.last?.k === 'mv' && s.last.c === c)

export function apply(s0: CRState, seat: number, a: CRAction, rnd: () => number): CRState | null {
  if (!a || typeof a !== 'object') return null
  const s: CRState = { ...s0, seq: s0.seq + 1 }
  if (a.t === 'react') {
    if (sideOf(s, seat) < 0 || !REACTS[a.k] || typeof a.now !== 'number') return null
    if (a.to !== -1 && (sideOf(s, a.to) < 0 || a.to === seat)) return null
    if (s.react.some((x) => x.seat === seat && a.now - x.at < REACT_GAP)) return null
    return { ...s, react: [...s.react.filter((x) => x.seat !== seat), { seat, to: a.to, k: a.k, at: a.now }] }
  }
  if (s.over) return null
  if (a.t === 'tick') {
    if (typeof a.now !== 'number' || a.now < deadline(s)) return null
    if (s.end) return nextRound(s, a.now)
    const who = mover(s)
    const c = think(s.cells, s.cur, ruleOf(s), 'normal', rnd)
    return c < 0 ? null : place({ ...s, away: [...s.away.filter((x) => x !== who), who] }, c, a.now, true)
  }
  const side = sideOf(s, seat)
  if (side < 0) return null
  if (a.t === 'next') return s.end && typeof a.now === 'number' && a.now > s.t0 + 1500 ? nextRound(s, a.now) : null
  if (s.end) return null
  s.away = s.away.filter((x) => x !== seat)
  if (a.t === 'mark') {
    if (!okCell(a.c) || s.cells[a.c] !== '.' || seat === mover(s)) return null
    if (s.marks.some((m) => m.seat === seat && m.c === a.c)) return null
    return { ...s, marks: [...s.marks.filter((m) => m.seat !== seat), { seat, c: a.c }] }
  }
  if (seat !== mover(s) || !okCell(a.c) || typeof a.now !== 'number') return null
  if (a.t === 'mv') return s.cells[a.c] === '.' ? place(s, a.c, a.now, false) : null
  if (a.t === 'rub') {
    if (!s.rubs[side] || !canRub(s, a.c)) return null
    return {
      ...s, cells: put(s.cells, a.c, '.'), rubs: s.rubs.map((x, i) => (i === side ? 0 : x)), marks: [], hit: [],
      last: { c: a.c, seat, k: 'rub', auto: false }, turnOf: s.turnOf.map((x, i) => (i === side ? x + 1 : x)),
      cur: 1 - s.cur, t0: Math.max(a.now, s.t0),
    }
  }
  return null
}

export function bot(s: CRState, seat: number, rnd: () => number, now: number = Date.now()): CRAction {
  const idle: CRAction = { t: 'tick', now }
  const side = sideOf(s, seat)
  if (s.over || side < 0) return idle
  // bị ném gì thì thỉnh thoảng ném lại
  const got = s.react.find((x) => x.to === seat && now - x.at > 1200 && now - x.at < 3000)
  if (got && got.at % 2 === 0 && !s.react.some((x) => x.seat === seat && x.at > got.at)) return { t: 'react', k: got.k === 6 ? 6 : Math.floor(rnd() * 6), to: got.seat, now }
  if (s.end) return idle
  if (mover(s) === seat) {
    if (now < s.t0 + pace(1600, 4600, s.t0, seat)) return idle
    const c = think(s.cells, s.cur, ruleOf(s), s.level, rnd)
    return c < 0 ? idle : { t: 'mv', c, now }
  }
  // đồng đội là người đang nghĩ lâu thì chỉ giùm một chỗ
  if (side === s.cur && !s.bots.includes(mover(s)) && now > s.t0 + 7000 && !s.marks.some((m) => m.seat === seat)) {
    const c = think(s.cells, s.cur, ruleOf(s), s.level, rnd)
    if (c >= 0) return { t: 'mark', c }
  }
  return idle
}

/** Phe thắng xếp trước */
export const result = (s: CRState): number[] | null => (s.over ? [...s.teams[s.win], ...s.teams[1 - s.win]] : null)

export function normalize(raw: unknown): CRState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const got = vals(r.teams).map(nums)
  const teams = got.length === 2 && got.every((t) => t.length) ? got : [[0], [1]]
  const cell = (x: unknown) => (typeof x === 'string' && x.length === CELLS ? x : EMPTY)
  const last = r.last as CRState['last'] | undefined
  const side = (x: unknown, d: number) => (x === 0 || x === 1 ? x : d)
  return {
    v: 1, block: r.block !== false, rub: r.rub !== false,
    need: num(r.need, DEFAULTS.need), limit: num(r.limit, 30_000), level: level(r.level),
    teams, turnOf: table(r.turnOf, 2), bots: nums(r.bots),
    cells: cell(r.cells), cur: side(r.cur, 0), first: side(r.first, 0),
    last: last && okCell(last.c) ? { c: last.c, seat: num(last.seat, -1), k: last.k === 'rub' ? 'rub' : 'mv', auto: last.auto === true } : null,
    marks: vals(r.marks).flatMap((x) => {
      const m = x as { seat?: unknown; c?: unknown } | null
      return m && typeof m.seat === 'number' && okCell(m.c) ? [{ seat: m.seat, c: m.c }] : []
    }),
    hit: nums(r.hit), eyes: table(r.eyes, SEATS), luck: table(r.luck, 2), rubs: table(r.rubs, 2), away: nums(r.away),
    react: vals(r.react).flatMap((x) => {
      const m = x as Record<string, unknown> | null
      return m && typeof m.seat === 'number' ? [{ seat: m.seat, to: num(m.to, -1), k: num(m.k, 0), at: num(m.at, 0) }] : []
    }),
    wins: table(r.wins, 2), round: num(r.round, 1),
    end: r.end === 'win' || r.end === 'full' ? r.end : '', win: side(r.win, -1), line: nums(r.line), over: r.over === true,
    t0: num(r.t0, 0), seq: num(r.seq, 0),
  }
}

export const CaRo: GameDef<CRState, CRAction> = {
  id: 'caro', name: 'Cờ Ca Rô', minPlayers: 2, maxPlayers: SEATS,
  newState, normalize, turn, apply, bot, result,
}
