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

export const MODES = ['double', 'single'] as const
/** Có người chờ sân thì thắng đủ chừng này trận là Vua sân, hết buổi */
export const KING = 3
export const REST_MS = 9_000

export interface CLState {
  v: 1
  players: number[] // đang trên sân
  queue: number[] // đang chờ sân, theo thứ tự vào
  bots: number[]
  team: number[] // [8], 0 trái, 1 phải
  phase: 'play' | 'rest' | 'over' // rest: xong một trận, sắp đổi người
  until: number // hết giờ nghỉ
  crown: number[] // [8] số trận đã thắng trong buổi
  round: number
  target: number
  level: number // sức máy 0..2
  first: number
  t0: number // lúc trận bắt đầu (đếm ngược khi now < t0)
  rid: string
  score: number[] // [2], chỉ có khi hết trận
  wins: number[] // [8] điểm mỗi người tự ghi
  longest: number
  /** 1 = luật sân thật (chạy bốn hướng, giao chéo ô, biên dọc). Chỉ bật khi cả phòng mở bản mới, xem allKnow. */
  real?: 1
  /** 1 = chủ phòng không cho dùng tự chạy đón cầu */
  hand?: 1
  seq: number
}
/** Dấu "trang này biết luật sân thật" mà mỗi người ghi vào tuỳ chọn phòng lúc ngồi vào ghế. Trang bản cũ không ghi. */
export const knowsKey = (uid: string) => 'cl2_' + uid.slice(0, 16)
export const allKnow = (seats: ({ id: string; bot?: boolean } | null)[], opts: Record<string, unknown>) =>
  seats.every((q) => !q || (q.bot && q.id.startsWith('bot')) || opts[knowsKey(q.id)] === true)

export type CLAction = { t: 'tick'; now?: number } | { t: 'end'; rid: string; now: number; score: number[]; wins: number[]; longest: number }

const zeros = () => Array(SEATS).fill(0) as number[]
const num = (x: unknown, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d)
function dense(x: unknown, n: number): number[] {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
  return Array.from({ length: n }, (_, i) => Math.min(999, Math.max(0, Math.round(num(o[i])))))
}
function seatList(x: unknown): number[] {
  if (!x || typeof x !== 'object') return []
  return [...new Set(Object.values(x).filter((v): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < SEATS))]
}

const newRid = (rnd: () => number) => 'r' + Math.floor(rnd() * 36 ** 8).toString(36)
/** Số người trên sân cùng lúc */
export const courtSize = (mode: unknown) => (mode === 'single' ? 2 : 4)

export function newState(seats: number[], rnd: () => number, options?: Record<string, unknown>): CLState {
  const all = seatList(seats)
  const players = all.slice(0, courtSize(options?.mode))
  const target = Number(options?.target)
  const level = Number(options?.level ?? DEFAULT_LEVEL)
  const team = Array.from({ length: SEATS }, (_, i) => i % 2)
  // chia theo ghế mà lệch quá một người thì chia lại xen kẽ
  const right = players.filter((p) => team[p]).length
  if (Math.abs(players.length - right * 2) > 1) players.forEach((p, i) => (team[p] = i % 2))
  return {
    v: 1,
    players,
    queue: all.slice(players.length),
    bots: seatList(options?.bots).filter((b) => all.includes(b)),
    team,
    phase: 'play',
    until: 0,
    crown: zeros(),
    round: 1,
    target: TARGETS.includes(target) ? target : DEFAULT_TARGET,
    level: LEVELS[level] ? level : DEFAULT_LEVEL,
    first: players[Math.floor(rnd() * players.length)] ?? 0,
    t0: (Number(options?.now) || Date.now()) + READY_MS,
    rid: newRid(rnd),
    score: [0, 0],
    wins: zeros(),
    longest: 0,
    ...(options?.real ? { real: 1 as const } : {}),
    ...(options?.auto === 0 ? { hand: 1 as const } : {}),
    seq: 0,
  }
}

export function normalize(raw: unknown): CLState {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const players = seatList(o.players)
  const queue = seatList(o.queue).filter((p) => !players.includes(p))
  const level = num(o.level, DEFAULT_LEVEL)
  return {
    v: 1,
    players,
    queue,
    bots: seatList(o.bots).filter((b) => players.includes(b) || queue.includes(b)),
    team: o.team ? dense(o.team, SEATS).map((t) => (t ? 1 : 0)) : Array.from({ length: SEATS }, (_, i) => i % 2),
    phase: o.phase === 'over' || o.phase === 'rest' ? o.phase : 'play',
    until: num(o.until),
    crown: dense(o.crown, SEATS),
    round: num(o.round, 1),
    target: num(o.target, DEFAULT_TARGET),
    level: LEVELS[level] ? level : DEFAULT_LEVEL,
    first: num(o.first, players[0] ?? 0),
    t0: num(o.t0),
    rid: String(o.rid || 'r0'),
    score: dense(o.score, 2),
    wins: dense(o.wins, SEATS),
    longest: num(o.longest),
    ...(o.real === 1 ? { real: 1 as const } : {}),
    ...(o.hand === 1 ? { hand: 1 as const } : {}),
    seq: num(o.seq),
  }
}

export const matchOf = (s: CLState): Match => ({ players: s.players, team: s.team, target: s.target, first: s.first, level: s.level, ...(s.real ? { real: true } : {}) })
export const turn = (s: CLState) => (s.phase === 'over' || !s.players.length ? -1 : Math.min(...s.players))

/** Trận kế tiếp: đội thắng ở lại, người chờ lâu nhất vào thay đội thua */
export function lineup(s: CLState): { players: number[]; queue: number[]; team: number[] } {
  const w = winnerOf(s)
  const stay = s.players.filter((p) => s.team[p] === w)
  const lost = s.players.filter((p) => s.team[p] !== w).sort((a, b) => s.wins[b] - s.wins[a] || a - b)
  const pool = [...s.queue, ...lost]
  const come = pool.slice(0, lost.length)
  const team = [...s.team]
  for (const p of come) team[p] = 1 - w
  return { players: [...stay, ...come].sort((a, b) => a - b), queue: pool.slice(lost.length), team }
}
/** Hết giờ nghỉ thì tự vào trận mới */
export const deadline = (s: CLState) => (s.phase === 'rest' ? s.until : 0)

export function apply(s: CLState, seat: number, a: CLAction, rnd: () => number = Math.random): CLState | null {
  if (a?.t === 'tick') {
    if (s.phase !== 'rest' || !(Number(a.now) >= s.until)) return null
    const next = lineup(s)
    const come = next.players.filter((p) => !s.players.includes(p))
    return { ...s, ...next, phase: 'play', until: 0, round: s.round + 1, first: come[0] ?? next.players[0], t0: Number(a.now) + READY_MS, rid: newRid(rnd), score: [0, 0], wins: zeros(), longest: 0, seq: s.seq + 1 }
  }
  if (a?.t !== 'end' || !s.players.includes(seat) || s.phase !== 'play' || a.rid !== s.rid || !(a.now >= s.t0)) return null
  const score = dense(a.score, 2)
  if (!finished(score, s.target)) return null
  const w = winnerOf({ score })
  const crown = s.crown.map((c, p) => (s.players.includes(p) && s.team[p] === w ? c + 1 : c))
  const more = s.queue.length > 0 && Math.max(...crown) < KING
  return { ...s, phase: more ? 'rest' : 'over', until: more ? a.now + REST_MS : 0, crown, score, wins: dense(a.wins, SEATS), longest: Math.max(0, Math.round(num(a.longest))), seq: s.seq + 1 }
}

/** Máy chơi nằm trong sim.ts; ở đây không có việc gì theo lượt */
export const bot = (): CLAction => ({ t: 'tick' })

export const winnerOf = (s: Pick<CLState, 'score'>) => (s.score[1] > s.score[0] ? 1 : 0)
export function result(s: CLState): number[] | null {
  if (s.phase !== 'over') return null
  const w = winnerOf(s)
  return [...s.players, ...s.queue].sort((a, b) => s.crown[b] - s.crown[a] || Number(s.team[b] === w) - Number(s.team[a] === w) || s.wins[b] - s.wins[a] || a - b)
}

export const CauLong: GameDef<CLState, CLAction> = {
  id: 'caulong', name: 'Cầu Lông', minPlayers: 2, maxPlayers: SEATS, newState, normalize, turn, apply, bot, result,
}
