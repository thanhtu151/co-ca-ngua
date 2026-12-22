// Luật "Bắn Cung": mỗi vòng cả phòng cùng bắn vào một tấm bia, mỗi người 3 mũi tên, không ai phải chờ lượt.
//
// Đồng bộ: mỗi phát bắn là một hành động lên trạng thái phòng (điểm ngắm, lực kéo, thời điểm buông dây).
// Điểm rơi được tính trong apply() từ gió, lực và vị trí bia nên mọi máy ra cùng một kết quả.
// Toạ độ: 1 đơn vị trên mặt phẳng tấm bia, gốc ở chỗ bia đứng yên, y dương là xuống dưới.
import type { GameDef } from '../types'

export const MAX_SEATS = 8
export const ARROWS = 3
/** Đếm ngược và giới thiệu vòng */
export const READY_MS = 4_000
export const SHOOT_MS = 24_000
/** Chờ các mũi tên buông sát giờ tới nơi */
export const GRACE_MS = 1_500
export const SHOW_MS = 5_500
/** Kéo đủ chừng này thì tên bay hết lực */
export const DRAW_MS = 800
/** Hai phát liền nhau phải cách ít nhất chừng này */
export const RELOAD_MS = 500
/** Kéo non tay thì tên rơi thấp hơn điểm ngắm, tối đa chừng này */
const DROP = 2.4
/** Mũi tên của người khác ở gần hơn chừng này (đơn vị mặt bia) thì bị chẻ đôi */
const SPLIT = 0.07
export const SPLIT_BONUS = 3
export const HEN_MS = 4_500
export const HEN_MAX = 2
/** Từ vòng điểm này trở lên thì được một con gà */
export const HEN_FROM = 9
export const DEFAULT_ROUNDS = 5
export const ROUND_CHOICES = [3, 5, 7]

export type StageId = 'calm' | 'wind' | 'slide' | 'balloon' | 'far' | 'night' | 'lantern'
export interface Stage {
  id: StageId
  name: string
  tip: string
  r: number // bán kính bia
  wind: [number, number] // sức gió nhỏ nhất, lớn nhất
  drift: number // mỗi cấp gió đẩy tên lệch bao xa
  flight: number // ms bay tới bia
  mult: number
}
export const STAGES: Record<StageId, Stage> = {
  calm: { id: 'calm', name: 'Khởi động', tip: 'Bia gần, trời lặng gió', r: 1.15, wind: [0, 0], drift: 0, flight: 380, mult: 1 },
  wind: { id: 'wind', name: 'Gió nổi', tip: 'Ngắm lệch về phía ngược gió', r: 1, wind: [2, 4], drift: 0.13, flight: 450, mult: 1 },
  slide: { id: 'slide', name: 'Bia chạy', tip: 'Ngắm đón đầu tấm bia', r: 0.95, wind: [0, 1], drift: 0.12, flight: 420, mult: 1 },
  balloon: { id: 'balloon', name: 'Bia bay', tip: 'Bia treo khinh khí cầu, trồi lên hụp xuống', r: 0.85, wind: [1, 3], drift: 0.1, flight: 450, mult: 1 },
  far: { id: 'far', name: 'Bia xa', tip: 'Bia nhỏ và gió lớn', r: 0.68, wind: [3, 6], drift: 0.15, flight: 650, mult: 1 },
  night: { id: 'night', name: 'Trời tối', tip: 'Chỉ thấy bia khi kéo cung soi tới', r: 0.95, wind: [1, 3], drift: 0.12, flight: 450, mult: 1 },
  lantern: { id: 'lantern', name: 'Bia đu đưa', tip: 'Vòng cuối, điểm nhân đôi', r: 0.8, wind: [1, 3], drift: 0.12, flight: 480, mult: 2 },
}
const PLANS: Record<number, StageId[]> = {
  3: ['wind', 'slide', 'lantern'],
  5: ['calm', 'wind', 'slide', 'far', 'lantern'],
  7: ['calm', 'wind', 'slide', 'balloon', 'far', 'night', 'lantern'],
}

export interface Shot {
  x: number // điểm trúng so với tâm bia, tính theo bán kính bia (1 = mép bia)
  y: number
  s: number // vòng điểm 0..10
  e: number // buông dây lúc nào trong vòng (ms)
  c: number // 1 = chẻ đôi tên người khác
}
export interface Hen {
  by: number
  to: number
  e: number
}

export interface BNState {
  v: 1
  players: number[]
  bots: number[]
  rounds: number
  round: number // từ 1
  phase: 'shoot' | 'show' | 'over'
  t0: number // lúc bắt đầu được bắn (đếm ngược khi now < t0), cũng là mã của vòng
  end: number // show, over: lúc mũi tên cuối cùng tới nơi
  seed: number
  shots: Shot[][] // [8] các phát của vòng này
  total: number[] // [8] điểm cả trận
  tens: number[] // [8] số lần trúng hồng tâm
  stock: number[] // [8] số gà đang có
  hens: Hen[] // gà đã thả trong vòng này
  seq: number
}

export type BNAction =
  | { t: 'tick'; now: number }
  | { t: 'shoot'; k: number; n: number; e: number; x: number; y: number; p: number }
  | { t: 'hen'; k: number; to: number; e: number }

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
const round3 = (x: number) => Math.round(x * 1000) / 1000

/** Số giả ngẫu nhiên [0,1) cố định theo seed, giống nhau trên mọi máy */
export function hash(seed: number, i: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b)) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}

// ---------------------------------------------------------------- sân bắn

export function stageOf(s: Pick<BNState, 'rounds' | 'round'>): Stage {
  const plan = PLANS[s.rounds] || PLANS[DEFAULT_ROUNDS]
  return STAGES[plan[clamp(s.round, 1, plan.length) - 1]]
}

/** Gió lúc e ms: dương là thổi sang phải. Mạnh nhẹ thất thường nhưng không đổi chiều. */
export function windAt(st: Stage, seed: number, e: number): number {
  const [lo, hi] = st.wind
  if (!hi) return 0
  const dir = hash(seed, 1) < 0.5 ? -1 : 1
  const base = lo + (hi - lo) * hash(seed, 2)
  const gust = Math.sin(e / 2300 + hash(seed, 3) * 6.28) * 0.5
  return dir * Math.max(0, base + gust)
}

/** Tâm bia lúc e ms */
export function targetAt(st: Stage, seed: number, e: number): { x: number; y: number } {
  const ph = hash(seed, 4) * 6.28
  const w = (sec: number) => (e / 1000) * (6.28 / sec) + ph
  switch (st.id) {
    case 'slide':
      return { x: 1.7 * Math.sin(w(5.5)), y: 0 }
    case 'balloon':
      return { x: 0.7 * Math.sin(w(9)), y: 0.95 * Math.sin(w(4.6)) - 0.2 }
    case 'lantern': {
      const a = 0.42 * Math.sin(w(4))
      return { x: 3.4 * Math.sin(a), y: 3.4 * (Math.cos(a) - 1) + 0.15 }
    }
    default:
      return { x: 0, y: 0 }
  }
}

/** Tên rơi vào đâu trên mặt bia (theo bán kính bia) khi ngắm (x, y) với lực p lúc e */
export function impact(st: Stage, seed: number, e: number, x: number, y: number, p: number): { x: number; y: number } {
  const c = targetAt(st, seed, e + st.flight)
  return {
    x: round3((x + windAt(st, seed, e) * st.drift - c.x) / st.r),
    y: round3((y + (1 - clamp(p, 0, 1)) * DROP - c.y) / st.r),
  }
}

/** Phải ngắm vào đâu để trúng tâm khi kéo hết lực */
export function perfectAim(st: Stage, seed: number, e: number): { x: number; y: number } {
  const c = targetAt(st, seed, e + st.flight)
  return { x: c.x - windAt(st, seed, e) * st.drift, y: c.y }
}

export function ringOf(x: number, y: number): number {
  const d = Math.hypot(x, y)
  return d >= 1 ? 0 : 10 - Math.floor(d * 10)
}

/** Tay rung khi đã kéo được held ms: run lúc mới kéo, vững một lúc rồi mỏi dần */
export function sway(held: number, ph: number, shaken: boolean): { x: number; y: number } {
  const t = held / 1000
  let a = t < 0.8 ? 0.26 - 0.24 * t : t < 2.8 ? 0.068 : 0.068 + (t - 2.8) * 0.09
  if (shaken) a += 0.22
  return {
    x: a * (0.75 * Math.sin(t * 2.3 + ph) + 0.35 * Math.sin(t * 5.1 + ph * 2)),
    y: a * (0.75 * Math.sin(t * 2.9 + ph * 1.7) + 0.35 * Math.sin(t * 4.3 + ph * 3)),
  }
}

export function pointsOf(st: Stage, shot: Shot): number {
  return shot.s * st.mult + (shot.c ? SPLIT_BONUS : 0)
}

/** Con gà đang quấy ghế seat lúc e */
export function henOn(s: BNState, seat: number, e: number): Hen | null {
  return s.hens.find((h) => h.to === seat && e >= h.e && e < h.e + HEN_MS) || null
}

// ---------------------------------------------------------------- GameDef

const zeros = () => Array<number>(MAX_SEATS).fill(0)
const noShots = (): Shot[][] => Array.from({ length: MAX_SEATS }, () => [])
const newSeed = (rnd: () => number) => 1 + Math.floor(rnd() * 1e9)

export function newState(seats: number[], rnd: () => number, options?: Record<string, unknown>): BNState {
  const players = [...new Set(seats.filter((x) => Number.isInteger(x) && x >= 0 && x < MAX_SEATS))]
  const bots = Array.isArray(options?.bots) ? (options.bots as unknown[]).map(Number) : []
  const rounds = Number(options?.rounds)
  return {
    v: 1,
    players,
    bots: bots.filter((b) => players.includes(b)),
    rounds: ROUND_CHOICES.includes(rounds) ? rounds : DEFAULT_ROUNDS,
    round: 1,
    phase: 'shoot',
    t0: (Number(options?.now) || Date.now()) + READY_MS,
    end: 0,
    seed: newSeed(rnd),
    shots: noShots(),
    total: zeros(),
    tens: zeros(),
    stock: zeros(),
    hens: [],
    seq: 0,
  }
}

function num(x: unknown, d = 0): number {
  return typeof x === 'number' && Number.isFinite(x) ? x : d
}
const rec = (x: unknown) => (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
const list = (x: unknown): unknown[] => Object.values(rec(x)).filter((v) => v !== null && v !== undefined)
function dense(x: unknown): number[] {
  const o = rec(x)
  return zeros().map((_, i) => num(o[i]))
}
function seatList(x: unknown): number[] {
  return [...new Set(list(x).filter((v): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < MAX_SEATS))]
}

export function normalize(raw: unknown): BNState {
  const o = rec(raw)
  const players = seatList(o.players)
  const shots = rec(o.shots)
  const rounds = num(o.rounds)
  return {
    v: 1,
    players,
    bots: seatList(o.bots).filter((b) => players.includes(b)),
    rounds: ROUND_CHOICES.includes(rounds) ? rounds : DEFAULT_ROUNDS,
    round: Math.max(1, num(o.round, 1)),
    phase: o.phase === 'show' || o.phase === 'over' ? o.phase : 'shoot',
    t0: num(o.t0),
    end: num(o.end),
    seed: num(o.seed, 1),
    shots: noShots().map((_, i) =>
      list(shots[i])
        .slice(0, ARROWS)
        .map((q) => {
          const h = rec(q)
          return { x: num(h.x), y: num(h.y), s: num(h.s), e: num(h.e), c: num(h.c) }
        }),
    ),
    total: dense(o.total),
    tens: dense(o.tens),
    stock: dense(o.stock),
    hens: list(o.hens).map((q) => {
      const h = rec(q)
      return { by: num(h.by), to: num(h.to), e: num(h.e) }
    }),
    seq: num(o.seq),
  }
}

export function deadline(s: BNState): number {
  if (s.phase === 'shoot') return s.t0 + SHOOT_MS + GRACE_MS
  return s.phase === 'show' ? s.end + SHOW_MS : 0
}

export function turn(s: BNState): number {
  return s.phase === 'over' || !s.players.length ? -1 : Math.min(...s.players)
}

const at = (xs: number[], i: number, d: number) => xs.map((x, j) => (j === i ? x + d : x))

export function apply(s: BNState, seat: number, a: BNAction, rnd: () => number): BNState | null {
  if (!a || !s.players.includes(seat)) return null
  if (a.t === 'tick') {
    if (s.phase === 'over' || !Number.isFinite(a.now) || a.now < deadline(s)) return null
    if (s.phase === 'shoot') return { ...s, phase: 'show', end: a.now, seq: s.seq + 1 }
    if (s.round >= s.rounds) return { ...s, phase: 'over', seq: s.seq + 1 }
    return {
      ...s,
      phase: 'shoot',
      round: s.round + 1,
      t0: a.now + READY_MS,
      end: 0,
      seed: newSeed(rnd),
      shots: noShots(),
      hens: [],
      seq: s.seq + 1,
    }
  }
  if (s.phase !== 'shoot' || a.k !== s.t0 || !Number.isFinite(a.e) || a.e < 0 || a.e > SHOOT_MS) return null
  const e = Math.round(a.e)
  if (a.t === 'hen') {
    if (a.to === seat || !s.players.includes(a.to) || s.stock[seat] < 1) return null
    if (s.shots[a.to].length >= ARROWS || henOn(s, a.to, e)) return null
    return { ...s, stock: at(s.stock, seat, -1), hens: [...s.hens, { by: seat, to: a.to, e }], seq: s.seq + 1 }
  }
  if (a.t !== 'shoot') return null
  const mine = s.shots[seat]
  if (![a.x, a.y, a.p].every(Number.isFinite) || a.n !== mine.length || mine.length >= ARROWS) return null
  if (mine.length && e < mine[mine.length - 1].e + RELOAD_MS) return null
  const st = stageOf(s)
  const hit = impact(st, s.seed, e, clamp(a.x, -6, 6), clamp(a.y, -6, 6), a.p)
  const ring = ringOf(hit.x, hit.y)
  const split = ring > 0 && s.players.some((p) => p !== seat && s.shots[p].some((q) => q.s > 0 && Math.hypot(q.x - hit.x, q.y - hit.y) < SPLIT))
  const shot: Shot = { ...hit, s: ring, e, c: split ? 1 : 0 }
  const shots = s.shots.map((q, i) => (i === seat ? [...q, shot] : q))
  const done = s.players.every((p) => shots[p].length >= ARROWS)
  // phát cuối cùng gửi lên chưa chắc là phát tới bia muộn nhất
  const last = Math.max(...shots.flat().map((q) => q.e))
  return {
    ...s,
    shots,
    phase: done ? 'show' : 'shoot',
    end: done ? s.t0 + last + st.flight : 0,
    total: at(s.total, seat, pointsOf(st, shot)),
    tens: at(s.tens, seat, ring === 10 ? 1 : 0),
    stock: ring >= HEN_FROM && s.stock[seat] < HEN_MAX ? at(s.stock, seat, 1) : s.stock,
    seq: s.seq + 1,
  }
}

/** Lúc máy định buông mũi tên thứ n */
export function botTime(seed: number, seat: number, n: number): number {
  return 3_200 + n * 5_800 + hash(seed, 50 + seat * 7 + n) * 3_600
}

export function bot(s: BNState, seat: number, rnd: () => number, now = 0): BNAction {
  const wait: BNAction = { t: 'tick', now }
  const e = now - s.t0
  if (s.phase !== 'shoot' || e < 0 || e > SHOOT_MS) return wait
  const n = s.shots[seat].length
  if (n < ARROWS && e >= botTime(s.seed, seat, n)) {
    const st = stageOf(s)
    const aim = perfectAim(st, s.seed, e)
    // tay nghề mỗi máy một khác; mũi sau chỉnh khéo hơn mũi trước
    const err = (0.34 + 0.22 * hash(seat, 9) - 0.05 * n) * (henOn(s, seat, e) ? 1.9 : 1) * (st.id === 'calm' ? 0.8 : 1)
    const g = () => (rnd() + rnd() + rnd() - 1.5) * 1.35
    return { t: 'shoot', k: s.t0, n, e, x: aim.x + g() * err, y: aim.y + g() * err, p: 1 }
  }
  if (s.stock[seat] > 0 && e > 2_000 && rnd() < 0.12) {
    // chọc người đang dẫn đầu mà còn tên
    const to = s.players.filter((p) => p !== seat && s.shots[p].length < ARROWS && !henOn(s, p, e)).sort((a, b) => s.total[b] - s.total[a])[0]
    if (to !== undefined) return { t: 'hen', k: s.t0, to, e }
  }
  return wait
}

export function standings(s: BNState): number[] {
  return [...s.players].sort((a, b) => s.total[b] - s.total[a] || s.tens[b] - s.tens[a] || a - b)
}

export function result(s: BNState): number[] | null {
  return s.phase === 'over' ? standings(s) : null
}

export const BanCung: GameDef<BNState, BNAction> = {
  id: 'bancung',
  name: 'Bắn Cung',
  minPlayers: 2,
  maxPlayers: MAX_SEATS,
  newState,
  normalize,
  turn,
  apply,
  bot,
  result,
}
