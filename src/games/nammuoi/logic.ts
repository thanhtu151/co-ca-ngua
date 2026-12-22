// Luật trận "Năm Mười". Trạng thái chung trong phòng chỉ đổi khi bắt đầu và kết thúc trận;
// diễn biến trong trận nằm ở nhật ký sự kiện (world.ts).
import type { GameDef } from '../types'
import { NEW_MAPS } from './map'
import { COUNT_MS, SEATS, type Match } from './world'

export const READY_MS = 4_000
/** Chờ tin của máy khác rồi mới chốt điểm */
export const SETTLE_MS = 1_200
export const ROUNDS = [2, 3, 5, 8]
export const DEFAULT_ROUNDS = 3

export interface NMState {
  v: 1
  players: number[]
  bots: number[]
  phase: 'play' | 'over'
  rounds: number
  first: number // người tìm đầu tiên
  t0: number // lúc trận bắt đầu (chuẩn bị khi now < t0)
  rid: string // tên trận, dùng làm khoá của nhật ký và để sinh xóm
  score: number[] // [8], chỉ có khi hết trận
  homes: number[]
  catches: number[]
  seq: number
}
export type NMAction = { t: 'tick' } | { t: 'end'; rid: string; now: number; score: number[]; homes: number[]; catches: number[] }

const zeros = () => Array(SEATS).fill(0) as number[]
const num = (x: unknown, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d)
function dense(x: unknown): number[] {
  const out = zeros()
  if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (/^\d$/.test(k) && +k < SEATS) out[+k] = Math.min(999, Math.max(0, Math.round(num(v))))
  return out
}
function seatList(x: unknown): number[] {
  if (!x || typeof x !== 'object') return []
  return [...new Set(Object.values(x).filter((v): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < SEATS))]
}
const roundsOf = (x: unknown) => (ROUNDS.includes(Number(x)) ? Number(x) : DEFAULT_ROUNDS)

export function newState(seats: number[], rnd: () => number, options?: Record<string, unknown>): NMState {
  const players = seatList(seats)
  return {
    v: 1,
    players,
    bots: seatList(options?.bots).filter((b) => players.includes(b)),
    phase: 'play',
    rounds: roundsOf(options?.rounds),
    first: players[Math.floor(rnd() * players.length)] ?? 0,
    t0: (Number(options?.now) || Date.now()) + READY_MS,
    rid: (options?.newMaps === true ? NEW_MAPS : 'r') + Math.floor(rnd() * 36 ** 8).toString(36),
    score: zeros(),
    homes: zeros(),
    catches: zeros(),
    seq: 0,
  }
}

export function normalize(raw: unknown): NMState {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const players = seatList(o.players)
  return {
    v: 1,
    players,
    bots: seatList(o.bots).filter((b) => players.includes(b)),
    phase: o.phase === 'over' ? 'over' : 'play',
    rounds: roundsOf(o.rounds),
    first: num(o.first, players[0] ?? 0),
    t0: num(o.t0),
    rid: String(o.rid || 'r0'),
    score: dense(o.score),
    homes: dense(o.homes),
    catches: dense(o.catches),
    seq: num(o.seq),
  }
}

/** Trang này vẽ được bản đồ mới: mỗi người trong phòng ghi dấu vào phần cài đặt của phòng */
export const mapMark = (id: string) => 'map' + id.slice(0, 20)

/** Người chỉ ngồi xem không ghi dấu được (luật database), nên tới 6 giờ sáng 26/12 giờ VN cứ coi họ là trang cũ.
 *  Sau đó không tính họ nữa, để phòng có người xem vẫn được chơi bản đồ mới. */
export const VIEWERS_UNTIL = 1798239600000

/** Chơi bản đồ mới khi mọi người (ghế người, chủ phòng, người đang xem) đều có dấu; còn trang cũ thì cả phòng dùng bản đồ cũ */
export const allNewMaps = (r: { hostId: string; seats: ({ id: string; bot?: boolean } | null)[]; opts: Record<string, unknown> }, present: Iterable<string>, now: number) =>
  [r.hostId, ...r.seats.flatMap((s) => (s && !s.bot ? [s.id] : [])), ...(now < VIEWERS_UNTIL ? present : [])].every((id) => r.opts[mapMark(id)] === true)

/** Ghi dấu của mình, bỏ dấu của người đã rời ghế. null khi không có gì đổi */
export function markMaps(r: { hostId: string; seats: ({ id: string } | null)[]; opts: Record<string, number | boolean | string> }, me: string) {
  if (r.opts[mapMark(me)] === true) return null
  const keep = new Set([r.hostId, ...r.seats.flatMap((s) => (s ? [s.id] : []))].map(mapMark))
  return { ...Object.fromEntries(Object.entries(r.opts).filter(([k]) => !/^map.{20}$/.test(k) || keep.has(k))), [mapMark(me)]: true }
}

export const matchOf = (s: NMState): Match => ({ players: s.players, first: s.first, rounds: s.rounds, seed: s.rid })
export const turn = (s: NMState) => (s.phase === 'over' || !s.players.length ? -1 : Math.min(...s.players))

export function apply(s: NMState, seat: number, a: NMAction): NMState | null {
  // không trận nào xong trước khi đếm hết từng ấy lượt
  if (a?.t !== 'end' || !s.players.includes(seat) || s.phase !== 'play' || a.rid !== s.rid || !(a.now >= s.t0 + s.rounds * COUNT_MS)) return null
  return { ...s, phase: 'over', score: dense(a.score), homes: dense(a.homes), catches: dense(a.catches), seq: s.seq + 1 }
}

/** Máy chơi nằm trong sim.ts; ở đây không có việc gì theo lượt */
export const bot = (): NMAction => ({ t: 'tick' })

export const ranking = (s: Pick<NMState, 'players' | 'score' | 'homes' | 'catches'>) =>
  [...s.players].sort((a, b) => s.score[b] - s.score[a] || s.homes[b] - s.homes[a] || s.catches[b] - s.catches[a] || a - b)
export const result = (s: NMState): number[] | null => (s.phase === 'over' ? ranking(s) : null)
/** Người thắng; -1 nếu bằng điểm */
export function winnerOf(s: NMState): number {
  const [a, b] = ranking(s)
  return b !== undefined && s.score[a] === s.score[b] ? -1 : (a ?? -1)
}

export const NamMuoi: GameDef<NMState, NMAction> = {
  id: 'nammuoi', name: 'Năm Mười', minPlayers: 2, maxPlayers: SEATS, newState, normalize, turn, apply, bot, result,
}
