// Luật trận "Cầu Lông". Trạng thái chung trong phòng chỉ đổi khi bắt đầu và kết thúc trận;
// diễn biến trong trận nằm ở nhật ký cú đánh (world.ts).
import type { GameDef } from '../types'
import { SEATS, finished, type Match } from './world'

export const READY_MS = 4_000
/** Chờ tin của máy khác rồi mới chốt trận */
export const SETTLE_MS = 1_500
export const TARGETS = [5, 11, 21]
export const DEFAULT_TARGET = 11
export const LEVELS = ['Dễ', 'Vừa', 'Khó']
export const DEFAULT_LEVEL = 1

export interface CLState {
  v: 1
  players: number[]
  bots: number[]
  team: number[] // [4], 0 trái, 1 phải
  phase: 'play' | 'over'
  target: number
  level: number // sức máy 0..2
  first: number
  t0: number // lúc trận bắt đầu (đếm ngược khi now < t0)
  rid: string
  score: number[] // [2], chỉ có khi hết trận
  wins: number[] // [4] điểm mỗi người tự ghi
  longest: number
  seq: number
}
export type CLAction = { t: 'tick' } | { t: 'end'; rid: string; now: number; score: number[]; wins: number[]; longest: number }

const num = (x: unknown, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d)
function dense(x: unknown, n: number): number[] {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
  return Array.from({ length: n }, (_, i) => Math.min(999, Math.max(0, Math.round(num(o[i])))))
}
function seatList(x: unknown): number[] {
  if (!x || typeof x !== 'object') return []
  return [...new Set(Object.values(x).filter((v): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < SEATS))]
}

export function newState(seats: number[], rnd: () => number, options?: Record<string, unknown>): CLState {
  const players = seatList(seats)
  const target = Number(options?.target)
  const level = Number(options?.level ?? DEFAULT_LEVEL)
  const team = [0, 1, 0, 1]
  // hai người ngồi cùng một bên thì người sau sang sân bên kia
  if (players.length > 1 && players.every((p) => team[p] === team[players[0]])) team[players[1]] = 1 - team[players[0]]
  return {
    v: 1,
    players,
    bots: seatList(options?.bots).filter((b) => players.includes(b)),
    team,
    phase: 'play',
    target: TARGETS.includes(target) ? target : DEFAULT_TARGET,
    level: LEVELS[level] ? level : DEFAULT_LEVEL,
    first: players[Math.floor(rnd() * players.length)] ?? 0,
    t0: (Number(options?.now) || Date.now()) + READY_MS,
    rid: 'r' + Math.floor(rnd() * 36 ** 8).toString(36),
    score: [0, 0],
    wins: [0, 0, 0, 0],
    longest: 0,
    seq: 0,
  }
}

export function normalize(raw: unknown): CLState {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const players = seatList(o.players)
  const level = num(o.level, DEFAULT_LEVEL)
  return {
    v: 1,
    players,
    bots: seatList(o.bots).filter((b) => players.includes(b)),
    team: o.team ? dense(o.team, SEATS).map((t) => (t ? 1 : 0)) : [0, 1, 0, 1],
    phase: o.phase === 'over' ? 'over' : 'play',
    target: num(o.target, DEFAULT_TARGET),
    level: LEVELS[level] ? level : DEFAULT_LEVEL,
    first: num(o.first, players[0] ?? 0),
    t0: num(o.t0),
    rid: String(o.rid || 'r0'),
    score: dense(o.score, 2),
    wins: dense(o.wins, SEATS),
    longest: num(o.longest),
    seq: num(o.seq),
  }
}

export const matchOf = (s: CLState): Match => ({ players: s.players, team: s.team, target: s.target, first: s.first, level: s.level })
export const turn = (s: CLState) => (s.phase === 'over' || !s.players.length ? -1 : Math.min(...s.players))

export function apply(s: CLState, seat: number, a: CLAction): CLState | null {
  if (a?.t !== 'end' || !s.players.includes(seat) || s.phase !== 'play' || a.rid !== s.rid || !(a.now >= s.t0)) return null
  const score = dense(a.score, 2)
  if (!finished(score, s.target)) return null
  return { ...s, phase: 'over', score, wins: dense(a.wins, SEATS), longest: Math.max(0, Math.round(num(a.longest))), seq: s.seq + 1 }
}

/** Máy chơi nằm trong sim.ts; ở đây không có việc gì theo lượt */
export const bot = (): CLAction => ({ t: 'tick' })

export const winnerOf = (s: Pick<CLState, 'score'>) => (s.score[1] > s.score[0] ? 1 : 0)
export function result(s: CLState): number[] | null {
  if (s.phase !== 'over') return null
  const w = winnerOf(s)
  return [...s.players].sort((a, b) => Number(s.team[b] === w) - Number(s.team[a] === w) || s.wins[b] - s.wins[a] || a - b)
}

export const CauLong: GameDef<CLState, CLAction> = {
  id: 'caulong', name: 'Cầu Lông', minPlayers: 2, maxPlayers: SEATS, newState, normalize, turn, apply, bot, result,
}
