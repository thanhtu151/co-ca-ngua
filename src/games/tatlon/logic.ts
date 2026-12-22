// Luật trận "Tạt Lon". Trạng thái chung trong phòng chỉ đổi khi bắt đầu và kết thúc trận;
// diễn biến trong trận nằm ở nhật ký sự kiện (world.ts).
import type { GameDef } from '../types'
import { SEATS, type Match } from './world'

export const READY_MS = 4_000
/** Chờ tin của máy khác rồi mới chốt điểm */
export const SETTLE_MS = 1_200
export const MINUTES = [2, 3, 5]
export const DEFAULT_MINUTES = 3

export interface TLState {
  v: 1
  players: number[]
  bots: number[]
  phase: 'play' | 'over'
  dur: number // ms
  first: number // người canh lon đầu tiên
  t0: number // lúc trận bắt đầu (đếm ngược khi now < t0)
  rid: string // tên trận, dùng làm khoá của nhật ký
  score: number[] // [6], chỉ có khi hết trận
  hits: number[]
  tags: number[]
  seq: number
}
export type TLAction = { t: 'tick' } | { t: 'end'; rid: string; now: number; score: number[]; hits: number[]; tags: number[] }

const zeros = () => Array(SEATS).fill(0) as number[]
const num = (x: unknown, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d)
function dense(x: unknown): number[] {
  const out = zeros()
  if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (/^\d$/.test(k) && +k < SEATS) out[+k] = Math.min(9999, Math.max(0, Math.round(num(v))))
  return out
}
function seatList(x: unknown): number[] {
  if (!x || typeof x !== 'object') return []
  return [...new Set(Object.values(x).filter((v): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < SEATS))]
}

export function newState(seats: number[], rnd: () => number, options?: Record<string, unknown>): TLState {
  const players = seatList(seats)
  const min = Number(options?.minutes)
  return {
    v: 1,
    players,
    bots: seatList(options?.bots).filter((b) => players.includes(b)),
    phase: 'play',
    dur: (MINUTES.includes(min) ? min : DEFAULT_MINUTES) * 60_000,
    first: players[Math.floor(rnd() * players.length)] ?? 0,
    t0: (Number(options?.now) || Date.now()) + READY_MS,
    rid: 'r' + Math.floor(rnd() * 36 ** 8).toString(36),
    score: zeros(),
    hits: zeros(),
    tags: zeros(),
    seq: 0,
  }
}

export function normalize(raw: unknown): TLState {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const players = seatList(o.players)
  return {
    v: 1,
    players,
    bots: seatList(o.bots).filter((b) => players.includes(b)),
    phase: o.phase === 'over' ? 'over' : 'play',
    dur: num(o.dur, DEFAULT_MINUTES * 60_000),
    first: num(o.first, players[0] ?? 0),
    t0: num(o.t0),
    rid: String(o.rid || 'r0'),
    score: dense(o.score),
    hits: dense(o.hits),
    tags: dense(o.tags),
    seq: num(o.seq),
  }
}

export const matchOf = (s: TLState): Match => ({ players: s.players, first: s.first, dur: s.dur })
export const turn = (s: TLState) => (s.phase === 'over' || !s.players.length ? -1 : Math.min(...s.players))

export function apply(s: TLState, seat: number, a: TLAction): TLState | null {
  if (a?.t !== 'end' || !s.players.includes(seat) || s.phase !== 'play' || a.rid !== s.rid || !(a.now >= s.t0 + s.dur)) return null
  return { ...s, phase: 'over', score: dense(a.score), hits: dense(a.hits), tags: dense(a.tags), seq: s.seq + 1 }
}

/** Máy chơi nằm trong sim.ts; ở đây không có việc gì theo lượt */
export const bot = (): TLAction => ({ t: 'tick' })

export const ranking = (s: Pick<TLState, 'players' | 'score' | 'tags' | 'hits'>) =>
  [...s.players].sort((a, b) => s.score[b] - s.score[a] || s.tags[b] - s.tags[a] || s.hits[b] - s.hits[a] || a - b)
export const result = (s: TLState): number[] | null => (s.phase === 'over' ? ranking(s) : null)
/** Người thắng; -1 nếu bằng điểm */
export function winnerOf(s: TLState): number {
  const [a, b] = ranking(s)
  return b !== undefined && s.score[a] === s.score[b] ? -1 : (a ?? -1)
}

export const TatLon: GameDef<TLState, TLAction> = {
  id: 'tatlon', name: 'Tạt Lon', minPlayers: 2, maxPlayers: SEATS, newState, normalize, turn, apply, bot, result,
}
