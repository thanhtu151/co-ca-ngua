// Luật trận "Bắn Súng Nước". Trạng thái chung trong phòng chỉ đổi khi bắt đầu và kết thúc trận;
// diễn biến trong trận nằm ở nhật ký sự kiện (world.ts).
import type { GameDef } from '../types'
import { MAPS } from './map'
import { SEATS, type Match } from './world'

export const READY_MS = 4_000
/** Chờ tin của máy khác rồi mới chốt điểm */
export const SETTLE_MS = 1_200
export const MINUTES = [2, 3, 5]
export const DEFAULT_MINUTES = 3

export interface SNState {
  v: 1
  map: number // số thứ tự trong MAPS
  players: number[]
  bots: number[]
  /** Đội của từng ghế (0 hoặc 1), -1 khi mạnh ai nấy bắn */
  team: number[]
  phase: 'play' | 'over'
  dur: number // ms
  t0: number // lúc trận bắt đầu (đếm ngược khi now < t0)
  rid: string // tên trận, dùng làm khoá của nhật ký
  score: number[] // [8], chỉ có khi hết trận
  downs: number[] // số lần ướt sũng
  seq: number
}
export type SNAction = { t: 'tick' } | { t: 'end'; rid: string; now: number; score: number[]; downs: number[] }

const num = (x: unknown, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d)
function dense(x: unknown, lo = 0, hi = 9999): number[] {
  const out = Array(SEATS).fill(lo) as number[]
  if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (/^\d$/.test(k) && +k < SEATS) out[+k] = Math.min(hi, Math.max(lo, Math.round(num(v, lo))))
  return out
}
function seatList(x: unknown): number[] {
  if (!x || typeof x !== 'object') return []
  return [...new Set(Object.values(x).filter((v): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < SEATS))]
}

/** Ghế chẵn đội Đỏ, ghế lẻ đội Xanh; lệch quá một người thì chuyển bớt người ngồi sau */
export function splitTeams(players: number[]): number[] {
  const team = Array(SEATS).fill(-1) as number[]
  for (const p of players) team[p] = p % 2
  for (;;) {
    const a = players.filter((p) => team[p] === 0)
    const b = players.filter((p) => team[p] === 1)
    if (Math.abs(a.length - b.length) < 2) return team
    const big = a.length > b.length ? a : b
    team[Math.max(...big)] = big === a ? 1 : 0
  }
}

/** Dấu "trang này có bản đồ mới" mà mỗi người ghi vào tuỳ chọn phòng lúc ngồi vào ghế; trang bản cũ không ghi */
export const knowsKey = (uid: string) => 'sn2_' + uid.slice(0, 16)
/** Còn ai chưa tải lại trang thì cả phòng chơi ở Xóm Nhỏ, vì trang cũ chỉ biết bản đồ đó */
export const allKnow = (seats: ({ id: string; bot?: boolean } | null)[], opts: Record<string, unknown>) => seats.every((q) => !q || q.bot || opts[knowsKey(q.id)] === true)

/** Chủ phòng chọn bản đồ nào thì chơi bản đồ đó, không chọn thì mỗi trận đổi sang nơi khác */
function pickMap(rnd: () => number, o?: Record<string, unknown>): number {
  if (o?.maps !== true) return 0
  if (typeof o.map === 'number' && MAPS[o.map]) return o.map
  const rest = MAPS.map((m) => m.id).filter((i) => i !== o.last)
  return rest[Math.floor(rnd() * rest.length)]
}

export function newState(seats: number[], rnd: () => number, options?: Record<string, unknown>): SNState {
  const players = seatList(seats)
  const min = Number(options?.minutes)
  return {
    v: 1,
    map: pickMap(rnd, options),
    players,
    bots: seatList(options?.bots).filter((b) => players.includes(b)),
    team: options?.mode === 'team' ? splitTeams(players) : Array(SEATS).fill(-1),
    phase: 'play',
    dur: (MINUTES.includes(min) ? min : DEFAULT_MINUTES) * 60_000,
    t0: (Number(options?.now) || Date.now()) + READY_MS,
    rid: 'r' + Math.floor(rnd() * 36 ** 8).toString(36),
    score: Array(SEATS).fill(0),
    downs: Array(SEATS).fill(0),
    seq: 0,
  }
}

export function normalize(raw: unknown): SNState {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const players = seatList(o.players)
  return {
    v: 1,
    map: MAPS[num(o.map)] ? num(o.map) : 0, // trận mở từ bản cũ không ghi bản đồ, đó là Xóm Nhỏ
    players,
    bots: seatList(o.bots).filter((b) => players.includes(b)),
    team: dense(o.team, -1, 1),
    phase: o.phase === 'over' ? 'over' : 'play',
    dur: num(o.dur, DEFAULT_MINUTES * 60_000),
    t0: num(o.t0),
    rid: String(o.rid || 'r0'),
    score: dense(o.score),
    downs: dense(o.downs),
    seq: num(o.seq),
  }
}

export const matchOf = (s: SNState): Match => ({ players: s.players, team: s.team, dur: s.dur, rid: s.rid, map: MAPS[s.map] })
export const teamGame = (s: Pick<SNState, 'players' | 'team'>) => s.players.some((p) => s.team[p] >= 0)
export const turn = (s: SNState) => (s.phase === 'over' || !s.players.length ? -1 : Math.min(...s.players))

export function apply(s: SNState, seat: number, a: SNAction): SNState | null {
  if (a?.t !== 'end' || !s.players.includes(seat) || s.phase !== 'play' || a.rid !== s.rid || !(a.now >= s.t0 + s.dur)) return null
  return { ...s, phase: 'over', score: dense(a.score), downs: dense(a.downs), seq: s.seq + 1 }
}

/** Máy chơi nằm trong brain.ts; ở đây không có việc gì theo lượt */
export const bot = (): SNAction => ({ t: 'tick' })

export const teamScore = (s: Pick<SNState, 'players' | 'team' | 'score'>, t: number) => s.players.reduce((n, p) => n + (s.team[p] === t ? s.score[p] : 0), 0)
/** Đội thắng, -1 nếu bằng điểm */
export function winTeam(s: SNState): number {
  const d = teamScore(s, 0) - teamScore(s, 1)
  return d > 0 ? 0 : d < 0 ? 1 : -1
}
export function ranking(s: Pick<SNState, 'players' | 'team' | 'score' | 'downs'>): number[] {
  const side = teamGame(s) ? [teamScore(s, 0), teamScore(s, 1)] : null
  return [...s.players].sort((a, b) => (side ? side[s.team[b]] - side[s.team[a]] || s.team[a] - s.team[b] : 0) || s.score[b] - s.score[a] || s.downs[a] - s.downs[b] || a - b)
}
export const result = (s: SNState): number[] | null => (s.phase === 'over' ? ranking(s) : null)
/** Những ghế thắng trận; rỗng nếu hoà */
export function winners(s: SNState): number[] {
  if (teamGame(s)) return s.players.filter((p) => s.team[p] === winTeam(s))
  const [a, b] = ranking(s)
  if (a === undefined || (b !== undefined && s.score[a] === s.score[b] && s.downs[a] === s.downs[b])) return []
  return [a]
}

export const SungNuoc: GameDef<SNState, SNAction> = {
  id: 'sungnuoc', name: 'Bắn Súng Nước', minPlayers: 2, maxPlayers: SEATS, newState, normalize, turn, apply, bot, result,
}
