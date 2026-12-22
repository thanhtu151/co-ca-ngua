// Luật trận "Cướp Cờ". Trạng thái chung trong phòng chỉ đổi khi bắt đầu và kết thúc trận;
// diễn biến trong trận nằm ở nhật ký sự kiện (world.ts).
import type { GameDef } from '../types'
import { TEAM_NAMES, splitTeams } from '../keoco/logic'
import { SEATS, maxRounds, type Match } from './world'

export { TEAM_NAMES }
export const READY_MS = 4_500
/** Chờ tin của máy khác rồi mới chốt điểm */
export const SETTLE_MS = 1_200
export const NEEDS = [5, 7, 10]
export const DEFAULT_NEED = 7

export interface CCState {
  v: 1
  players: number[]
  bots: number[]
  team: number[] // [8], -1 = ghế trống
  phase: 'play' | 'over'
  need: number // đội nào được chừng này điểm trước thì thắng
  seed: number
  t0: number // lúc trận bắt đầu (đếm ngược khi now < t0)
  rid: string // tên trận, dùng làm khoá của nhật ký
  score: number[] // [2], chỉ có khi hết trận
  flags: number[] // [8] số lần đem cờ về
  tags: number[] // [8] số lần chạm được người cầm cờ
  seq: number
}
export type CCAction = { t: 'tick' } | { t: 'end'; rid: string; rounds: number; score: number[]; flags: number[]; tags: number[] }

const num = (x: unknown, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d)
function dense(x: unknown, n: number, d = 0): number[] {
  const out = Array(n).fill(d) as number[]
  if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (/^\d$/.test(k) && +k < n) out[+k] = Math.min(99, Math.max(d, Math.round(num(v, d))))
  return out
}
function seatList(x: unknown): number[] {
  if (!x || typeof x !== 'object') return []
  return [...new Set(Object.values(x).filter((v): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < SEATS))]
}

export function newState(seats: number[], rnd: () => number, options?: Record<string, unknown>): CCState {
  const players = seatList(seats)
  const need = Number(options?.need)
  return {
    v: 1,
    players,
    bots: seatList(options?.bots).filter((b) => players.includes(b)),
    team: splitTeams(players),
    phase: 'play',
    need: NEEDS.includes(need) ? need : DEFAULT_NEED,
    seed: Math.floor(rnd() * 2 ** 31),
    t0: (Number(options?.now) || Date.now()) + READY_MS,
    rid: 'r' + Math.floor(rnd() * 36 ** 8).toString(36),
    score: [0, 0],
    flags: dense(null, SEATS),
    tags: dense(null, SEATS),
    seq: 0,
  }
}

export function normalize(raw: unknown): CCState {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const players = seatList(o.players)
  return {
    v: 1,
    players,
    bots: seatList(o.bots).filter((b) => players.includes(b)),
    team: dense(o.team, SEATS, -1),
    phase: o.phase === 'over' ? 'over' : 'play',
    need: num(o.need, DEFAULT_NEED),
    seed: num(o.seed),
    t0: num(o.t0),
    rid: String(o.rid || 'r0'),
    score: dense(o.score, 2),
    flags: dense(o.flags, SEATS),
    tags: dense(o.tags, SEATS),
    seq: num(o.seq),
  }
}

export const matchOf = (s: CCState): Match => ({ players: s.players, team: s.team, need: s.need, seed: s.seed })
export const turn = (s: CCState) => (s.phase === 'over' || !s.players.length ? -1 : Math.min(...s.players))

export function apply(s: CCState, seat: number, a: CCAction): CCState | null {
  if (a?.t !== 'end' || !s.players.includes(seat) || s.phase !== 'play' || a.rid !== s.rid) return null
  const score = dense(a.score, 2)
  if (Math.max(...score) < s.need && !(a.rounds >= maxRounds(s.need))) return null
  return { ...s, phase: 'over', score, flags: dense(a.flags, SEATS), tags: dense(a.tags, SEATS), seq: s.seq + 1 }
}

/** Máy chơi nằm trong sim.ts; ở đây không có việc gì theo lượt */
export const bot = (): CCAction => ({ t: 'tick' })

/** Đội thắng; -1 nếu hoà */
export const winnerOf = (s: Pick<CCState, 'score'>) => (s.score[0] === s.score[1] ? -1 : s.score[0] > s.score[1] ? 0 : 1)
/** Đội thắng đứng trước, trong đội thì ai góp nhiều điểm hơn đứng trước */
export const ranking = (s: Pick<CCState, 'players' | 'team' | 'score' | 'flags' | 'tags'>) => {
  const own = (p: number) => s.flags[p] + s.tags[p]
  return [...s.players].sort((a, b) => s.score[s.team[b]] - s.score[s.team[a]] || own(b) - own(a) || a - b)
}
export const result = (s: CCState): number[] | null => (s.phase === 'over' ? ranking(s) : null)

export const CuopCo: GameDef<CCState, CCAction> = {
  id: 'cuopco', name: 'Cướp Cờ', minPlayers: 2, maxPlayers: SEATS, newState, normalize, turn, apply, bot, result,
}
