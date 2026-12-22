// Luật trận "Bom Dưa Hấu": nhiều hiệp, người cuối cùng còn trên sân thắng hiệp.
// Trạng thái chung trong phòng chỉ đổi khi bắt đầu và kết thúc hiệp; diễn biến trong hiệp nằm ở nhật ký (world.ts).
import type { GameDef } from '../types'
import { CLOSE_END, SEATS, SPAWNS, type World } from './world'

export const READY_MS = 4_000
export const RESULT_MS = 5_000
/** Chờ tin của máy khác trước khi chốt hiệp (biết đâu người còn lại cũng vừa trúng) */
export const GRACE_MS = 900
/** Hai người trúng cách nhau ít hơn chừng này thì tính là hoà */
export const TIE_MS = 150
export const DEFAULT_NEED = 2

export interface DBState {
  v: 1
  players: number[]
  bots: number[]
  need: number
  round: number
  phase: 'play' | 'result' | 'over'
  t0: number // lúc hiệp bắt đầu (đếm ngược khi now < t0), giữ nguyên tới hiệp sau
  doneAt: number // lúc chốt hiệp, 0 khi đang chơi
  rid: string // tên hiệp, dùng làm khoá của nhật ký
  seed: number
  wins: number[] // [4]
  kills: number[] // [4] tổng số người đã cho ăn dưa
  winner: number // người thắng hiệp vừa rồi, -1 = hoà
  seq: number
}

export type DBAction = { t: 'tick'; now: number } | { t: 'end'; rid: string; now: number; winner: number; kills: number[] }

const zeros = () => Array(SEATS).fill(0) as number[]
const newSeed = (rnd: () => number) => 1 + Math.floor(rnd() * 1e9)
const newRid = (rnd: () => number) => 'r' + Math.floor(rnd() * 36 ** 8).toString(36)

export function newState(seats: number[], rnd: () => number, options?: Record<string, unknown>): DBState {
  const players = [...new Set(seats.filter((x) => Number.isInteger(x) && x >= 0 && x < SEATS))]
  const need = Number(options?.need)
  const bots = Array.isArray(options?.bots) ? (options.bots as unknown[]).map(Number) : []
  return {
    v: 1,
    players,
    bots: bots.filter((b) => players.includes(b)),
    need: [1, 2, 3].includes(need) ? need : DEFAULT_NEED,
    round: 1,
    phase: 'play',
    t0: (Number(options?.now) || Date.now()) + READY_MS,
    doneAt: 0,
    rid: newRid(rnd),
    seed: newSeed(rnd),
    wins: zeros(),
    kills: zeros(),
    winner: -1,
    seq: 0,
  }
}

const num = (x: unknown, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d)
function dense(x: unknown): number[] {
  const out = zeros()
  if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (/^\d$/.test(k) && +k < SEATS) out[+k] = num(v)
  return out
}
function seatList(x: unknown): number[] {
  if (!x || typeof x !== 'object') return []
  return [...new Set(Object.values(x).filter((v): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < SEATS))]
}

export function normalize(raw: unknown): DBState {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const players = seatList(o.players)
  return {
    v: 1,
    players,
    bots: seatList(o.bots).filter((b) => players.includes(b)),
    need: Math.max(1, num(o.need, DEFAULT_NEED)),
    round: Math.max(1, num(o.round, 1)),
    phase: o.phase === 'result' || o.phase === 'over' ? o.phase : 'play',
    t0: num(o.t0),
    doneAt: num(o.doneAt),
    rid: String(o.rid || 'r0'),
    seed: num(o.seed, 1),
    wins: dense(o.wins),
    kills: dense(o.kills),
    winner: num(o.winner, -1),
    seq: num(o.seq),
  }
}

/** Số hiệp tối đa, để các hiệp hoà không kéo dài mãi */
export const maxRounds = (s: DBState) => s.players.length * (s.need - 1) + 3

/** Ô xuất phát của một ghế: hai người đầu đứng chéo góc nhau */
export const spawnOf = (s: DBState, seat: number) => SPAWNS[Math.max(0, s.players.indexOf(seat))]

/** Hạn chót của màn nghỉ giữa hiệp; 0 khi đang chơi */
export const deadline = (s: DBState) => (s.phase === 'result' ? s.doneAt + RESULT_MS : 0)

export const turn = (s: DBState) => (s.phase === 'over' || !s.players.length ? -1 : Math.min(...s.players))

/** Kết quả hiệp tại lúc t (ms từ đầu hiệp), null nếu chưa ngã ngũ */
export function verdict(s: DBState, w: World, t: number): { winner: number; kills: number[] } | null {
  const dead = s.players.filter((p) => w.stats[p].dead <= t).sort((a, b) => w.stats[b].dead - w.stats[a].dead)
  const alive = s.players.filter((p) => !dead.includes(p))
  const kills = zeros()
  for (const p of dead) if (w.stats[p].by >= 0 && w.stats[p].by !== p) kills[w.stats[p].by]++
  if (alive.length > 1) return t > CLOSE_END + 3_000 ? { winner: -1, kills } : null
  if (!dead.length || t < w.stats[dead[0]].dead + GRACE_MS) return null
  if (alive.length) return { winner: alive[0], kills }
  const tie = dead.length > 1 && w.stats[dead[0]].dead - w.stats[dead[1]].dead < TIE_MS
  return { winner: tie ? -1 : dead[0], kills }
}

export function apply(s: DBState, seat: number, a: DBAction, rnd: () => number): DBState | null {
  if (!a || !Number.isFinite(a.now) || !s.players.includes(seat)) return null
  if (a.t === 'tick') {
    if (s.phase !== 'result' || a.now < s.doneAt + RESULT_MS) return null
    return { ...s, phase: 'play', round: s.round + 1, t0: a.now + READY_MS, doneAt: 0, rid: newRid(rnd), seed: newSeed(rnd), seq: s.seq + 1 }
  }
  if (a.t !== 'end' || s.phase !== 'play' || a.rid !== s.rid || a.now < s.t0) return null
  const winner = s.players.includes(a.winner) ? a.winner : -1
  const wins = s.wins.slice()
  if (winner >= 0) wins[winner]++
  const got = dense(a.kills)
  const over = Math.max(...wins) >= s.need || s.round >= maxRounds(s)
  return { ...s, phase: over ? 'over' : 'result', doneAt: a.now, wins, kills: s.kills.map((k, i) => k + Math.min(SEATS - 1, Math.max(0, got[i]))), winner, seq: s.seq + 1 }
}

/** Máy chơi trong sim.ts; ở đây chỉ còn việc chuyển hiệp */
export function bot(s: DBState): DBAction {
  return { t: 'tick', now: s.doneAt + RESULT_MS }
}

export function result(s: DBState): number[] | null {
  if (s.phase !== 'over') return null
  return [...s.players].sort((a, b) => s.wins[b] - s.wins[a] || s.kills[b] - s.kills[a] || a - b)
}

/** Người thắng cả trận; -1 nếu hoà */
export function matchWinner(s: DBState): number {
  const top = Math.max(...s.wins)
  return s.wins.filter((x) => x === top).length === 1 ? s.wins.indexOf(top) : -1
}

export const DatBom: GameDef<DBState, DBAction> = {
  id: 'datbom', name: 'Bom Dưa Hấu', minPlayers: 2, maxPlayers: SEATS, newState, normalize, turn, apply, bot, result,
}
