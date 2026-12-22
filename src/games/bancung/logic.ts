// Luật "Bắn Cung": mỗi vòng cả phòng cùng bắn vào một tấm bia, mỗi người 3 mũi tên, không ai phải chờ lượt.
//
// Đồng bộ: mỗi phát bắn là một hành động lên trạng thái phòng (điểm ngắm, lực kéo, thời điểm buông dây).
// Điểm rơi được tính trong apply() từ gió, lực và vị trí bia nên mọi máy ra cùng một kết quả.
// Toạ độ: 1 đơn vị trên mặt phẳng tấm bia, gốc ở chỗ bia đứng yên, y dương là xuống dưới.
import type { GameDef } from '../types'
import { FLY_MS, aimAt, balloonsAt, battlePoints, canStep, crownOf, foeOf, replay, type Step } from './battle'

export const MAX_SEATS = 8
export const ARROWS = 3
/** Đếm ngược và giới thiệu vòng */
export const READY_MS = 4_000
export const SHOOT_MS = 24_000
/** Chờ các mũi tên buông sát giờ tới nơi */
export const GRACE_MS = 1_500
/** Bảng điểm giữa hai vòng: đủ lâu để thách đấu và trêu nhau */
export const SHOW_MS = 8_000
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
/** Người thua kèo tay đôi mất chừng này điểm cho người thắng */
export const DUEL_STAKE = 5
/** Đồ ném trêu nhau, chỉ để vui, không ảnh hưởng điểm */
export const TOYS = ['🍅', '🌸', '👏', '😂']
export const TOY_MS = 700
const FX_KEEP = 10
/** Từ vòng điểm này trở lên thì được một con gà */
export const HEN_FROM = 9
export const DEFAULT_ROUNDS = 5
export const ROUND_CHOICES = [3, 5, 7]

export type StageId = 'calm' | 'wind' | 'slide' | 'balloon' | 'far' | 'night' | 'lantern' | 'battle'
export interface Stage {
  id: StageId
  name: string
  tip: string
  r: number // bán kính bia
  wind: [number, number] // sức gió nhỏ nhất, lớn nhất
  drift: number // mỗi cấp gió đẩy tên lệch bao xa
  flight: number // ms bay tới bia
  mult: number
  // các mục dưới chỉ có ở luật mới (BNState.x)
  hard?: boolean // tay rung nhiều, vững ngắn
  gust?: number // gió giật mạnh cỡ nào
  battle?: boolean // vòng đấu bóng bay
  ms?: number // thời gian bắn
  arrows?: number
}
export const shootMs = (st: Stage) => st.ms ?? SHOOT_MS
export const arrowsOf = (st: Stage) => st.arrows ?? ARROWS
export const STAGES: Record<Exclude<StageId, 'battle'>, Stage> = {
  calm: { id: 'calm', name: 'Khởi động', tip: 'Bia gần, trời lặng gió', r: 1.15, wind: [0, 0], drift: 0, flight: 380, mult: 1 },
  wind: { id: 'wind', name: 'Gió nổi', tip: 'Ngắm lệch về phía ngược gió', r: 1, wind: [2, 4], drift: 0.13, flight: 450, mult: 1 },
  slide: { id: 'slide', name: 'Bia chạy', tip: 'Ngắm đón đầu tấm bia', r: 0.95, wind: [0, 1], drift: 0.12, flight: 420, mult: 1 },
  balloon: { id: 'balloon', name: 'Bia bay', tip: 'Bia treo khinh khí cầu, trồi lên hụp xuống', r: 0.85, wind: [1, 3], drift: 0.1, flight: 450, mult: 1 },
  far: { id: 'far', name: 'Bia xa', tip: 'Bia nhỏ và gió lớn', r: 0.68, wind: [3, 6], drift: 0.15, flight: 650, mult: 1 },
  night: { id: 'night', name: 'Trời tối', tip: 'Chỉ thấy bia khi kéo cung soi tới', r: 0.95, wind: [1, 3], drift: 0.12, flight: 450, mult: 1 },
  lantern: { id: 'lantern', name: 'Bia đu đưa', tip: 'Vòng cuối, điểm nhân đôi', r: 0.8, wind: [1, 3], drift: 0.12, flight: 480, mult: 2 },
}
const PLANS: Record<number, Exclude<StageId, 'battle'>[]> = {
  3: ['wind', 'slide', 'lantern'],
  5: ['calm', 'wind', 'slide', 'far', 'lantern'],
  7: ['calm', 'wind', 'slide', 'balloon', 'far', 'night', 'lantern'],
}

// ---- luật mới (BNState.x = 1): bia khó hơn, xen các vòng đấu bóng bay.
// Bảng STAGES, PLANS ở trên là luật cũ, dùng khi trong phòng còn người mở trang bản cũ: đừng sửa số.
const hard = { hard: true, ms: 20_000 }
const fight: Stage = {
  id: 'battle', name: 'Đấu bóng bay', tip: 'Bắn nổ bóng của người khác, thấy tên bay tới thì né!', r: 1, wind: [0.5, 2], gust: 0.8, drift: 0.12, flight: FLY_MS, mult: 1,
  hard: true, battle: true, ms: 40_000, arrows: 12,
}
const HARD: Record<string, Stage> = {
  wind: { ...STAGES.wind, ...hard, name: 'Gió giật', tip: 'Gió đổi liên tục, nhìn cờ rồi hãy thả', r: 0.8, wind: [2, 4], gust: 1.7, drift: 0.17 },
  slide: { ...STAGES.slide, ...hard, r: 0.72, wind: [0.5, 2], gust: 0.8 },
  balloon: { ...STAGES.balloon, ...hard, r: 0.7, gust: 1 },
  far: { ...STAGES.far, ...hard, r: 0.56, gust: 1.8 },
  night: { ...STAGES.night, ...hard, r: 0.76, gust: 1 },
  battle: fight,
  final: { ...fight, name: 'Trận cuối', tip: 'Đấu bóng bay, mọi điểm nhân đôi!', mult: 2 },
}
const HARD_PLANS: Record<number, string[]> = {
  3: ['slide', 'battle', 'final'],
  5: ['wind', 'battle', 'slide', 'night', 'final'],
  7: ['wind', 'battle', 'slide', 'battle', 'far', 'night', 'final'],
}

/** Dấu "trang này biết luật mới" mà mỗi người ghi vào tuỳ chọn phòng lúc ngồi vào ghế. Trang bản cũ không ghi */
export const knowsKey = (uid: string) => 'bn2_' + uid.slice(0, 16)
/** Mọi người trong ván đều mở bản mới thì mới chơi luật mới; ghế máy thì không cần */
export const allKnow = (seats: ({ id: string; bot?: boolean } | null)[], opts: Record<string, unknown>) =>
  seats.every((q) => !q || (q.bot && q.id.startsWith('bot')) || opts[knowsKey(q.id)] === true)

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
  off: number // bị đuổi lúc nào, 0 = chưa
  n: number // đã bị ném qua ném lại mấy lần
}
/** Kèo tay đôi: ai nhiều điểm hơn trong vòng thì lấy điểm của người kia */
export interface Duel {
  a: number // người thách
  b: number
  ok: number // 1 = đã nhận kèo
  w: number // ghế thắng; -1 = chưa xong, -2 = hoà
  d: number // số điểm đã chuyển
}
export interface Fx {
  by: number
  to: number
  i: number // món trong TOYS
  at: number // giờ phòng
}

export interface BNState {
  v: 1
  x?: 1 // luật mới: bia khó và các vòng đấu bóng bay
  players: number[]
  bots: number[]
  rounds: number
  round: number // từ 1
  phase: 'shoot' | 'show' | 'over'
  t0: number // lúc bắt đầu được bắn (đếm ngược khi now < t0), cũng là mã của vòng
  end: number // show, over: lúc mũi tên cuối cùng tới nơi
  seed: number
  shots: Shot[][] // [8] các phát của vòng này; vòng đấu bóng thì x, y là điểm rơi trước mắt người bắn
  steps: Step[][] // [8] các lần né (chỉ vòng đấu bóng)
  total: number[] // [8] điểm cả trận
  tens: number[] // [8] số lần trúng hồng tâm
  stock: number[] // [8] số gà đang có
  hens: Hen[] // gà đã thả trong vòng này
  duels: Duel[] // kèo của vòng này
  next: Duel[] // kèo hẹn cho vòng sau, đặt lúc xem bảng điểm
  fx: Fx[] // vài món vừa ném gần đây
  seq: number
}

export type BNAction =
  | { t: 'tick'; now: number }
  | { t: 'shoot'; k: number; n: number; e: number; x: number; y: number; p: number }
  | { t: 'step'; k: number; d: number; e: number }
  | { t: 'hen'; k: number; to: number; e: number }
  | { t: 'shoo'; k: number; e: number }
  | { t: 'dare'; to: number }
  | { t: 'reply'; a: number; ok: boolean; now: number }
  | { t: 'toy'; to: number; i: number; now: number }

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

export function stageOf(s: Pick<BNState, 'rounds' | 'round' | 'x'>): Stage {
  if (s.x) {
    const names = HARD_PLANS[s.rounds] || HARD_PLANS[DEFAULT_ROUNDS]
    return HARD[names[clamp(s.round, 1, names.length) - 1]]
  }
  const plan = PLANS[s.rounds] || PLANS[DEFAULT_ROUNDS]
  return STAGES[plan[clamp(s.round, 1, plan.length) - 1]]
}

/** Gió lúc e ms: dương là thổi sang phải. Mạnh nhẹ thất thường nhưng không đổi chiều. */
export function windAt(st: Stage, seed: number, e: number): number {
  const [lo, hi] = st.wind
  if (!hi) return 0
  const dir = hash(seed, 1) < 0.5 ? -1 : 1
  const base = lo + (hi - lo) * hash(seed, 2)
  if (st.gust) {
    // gió giật: hai nhịp chồng nhau, không đoán trước bằng một lần nhìn được
    const g = Math.sin(e / 900 + hash(seed, 3) * 6.28) * 0.6 + Math.sin(e / 1370 + hash(seed, 7) * 6.28) * 0.4
    return dir * Math.max(0, base + g * st.gust)
  }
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

/** Luật mới: tay chỉ vững tới lúc này */
export const STEADY_END = 1_700
/** Tay rung khi đã kéo được held ms: run lúc mới kéo, vững một lúc rồi mỏi dần */
export function sway(held: number, ph: number, shaken: boolean, tough = false): { x: number; y: number } {
  const t = held / 1000
  if (tough) {
    // vững nhất quanh lúc vừa kéo đủ, rồi mỏi nhanh; vẫn rung đủ để phải canh nhịp
    const w = (t < 0.8 ? 0.34 - 0.27 * t : t < STEADY_END / 1000 ? 0.124 : 0.124 + (t - STEADY_END / 1000) * 0.16) + (shaken ? 0.22 : 0)
    return {
      x: w * (0.8 * Math.sin(t * 3.7 + ph) + 0.4 * Math.sin(t * 7.3 + ph * 2)),
      y: w * (0.8 * Math.sin(t * 4.4 + ph * 1.7) + 0.4 * Math.sin(t * 6.1 + ph * 3)),
    }
  }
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
  return s.hens.find((h) => h.to === seat && e >= h.e && e < h.e + HEN_MS && !h.off) || null
}

/** Đuổi gà trong khoảng này thì gà bay ngược về người thả; càng ném qua lại càng phải nhanh */
export function returnMs(h: Hen): number {
  return Math.max(900, 1_900 - 300 * h.n)
}

/** Kèo đã nhận của ghế seat trong danh sách */
export function duelOf(list: Duel[], seat: number): Duel | null {
  return list.find((d) => d.ok && (d.a === seat || d.b === seat)) || null
}

/** Danh sách kèo còn đặt hoặc nhận được lúc này */
export function openDuels(s: BNState): 'next' | 'duels' {
  return s.phase === 'show' ? 'next' : 'duels'
}

export function roundPoints(s: BNState, seat: number): number {
  const st = stageOf(s)
  if (st.battle) return battlePoints(replay(s), seat) * st.mult
  return s.shots[seat].reduce((a, q) => a + pointsOf(st, q), 0)
}

/** Chốt vòng: tính các kèo tay đôi */
function settle(s: BNState, end: number): BNState {
  const total = s.total.slice()
  // vòng bia cộng điểm ngay từng mũi, vòng đấu bóng cộng một lần lúc chốt
  if (stageOf(s).battle) {
    const evs = replay(s)
    for (const p of s.players) total[p] += battlePoints(evs, p) * stageOf(s).mult
  }
  const duels = s.duels
    .filter((d) => d.ok)
    .map((d) => {
      const diff = roundPoints(s, d.a) - roundPoints(s, d.b)
      if (!diff) return { ...d, w: -2 }
      const [w, l] = diff > 0 ? [d.a, d.b] : [d.b, d.a]
      const pay = Math.min(DUEL_STAKE, total[l])
      total[w] += pay
      total[l] -= pay
      return { ...d, w, d: pay }
    })
  return { ...s, phase: 'show', end, total, duels }
}

// ---------------------------------------------------------------- GameDef

const zeros = () => Array<number>(MAX_SEATS).fill(0)
const noSteps = (): Step[][] => Array.from({ length: MAX_SEATS }, () => [])
const noShots = (): Shot[][] => Array.from({ length: MAX_SEATS }, () => [])
const newSeed = (rnd: () => number) => 1 + Math.floor(rnd() * 1e9)

export function newState(seats: number[], rnd: () => number, options?: Record<string, unknown>): BNState {
  const players = [...new Set(seats.filter((x) => Number.isInteger(x) && x >= 0 && x < MAX_SEATS))]
  const bots = Array.isArray(options?.bots) ? (options.bots as unknown[]).map(Number) : []
  const rounds = Number(options?.rounds)
  return {
    v: 1,
    ...(options?.x === true ? { x: 1 as const } : {}),
    players,
    bots: bots.filter((b) => players.includes(b)),
    rounds: ROUND_CHOICES.includes(rounds) ? rounds : DEFAULT_ROUNDS,
    round: 1,
    phase: 'shoot',
    t0: (Number(options?.now) || Date.now()) + READY_MS,
    end: 0,
    seed: newSeed(rnd),
    shots: noShots(),
    steps: noSteps(),
    total: zeros(),
    tens: zeros(),
    stock: zeros(),
    hens: [],
    duels: [],
    next: [],
    fx: [],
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

function duelList(x: unknown): Duel[] {
  return list(x).map((q) => {
    const h = rec(q)
    return { a: num(h.a), b: num(h.b), ok: num(h.ok), w: num(h.w, -1), d: num(h.d) }
  })
}

export function normalize(raw: unknown): BNState {
  const o = rec(raw)
  const players = seatList(o.players)
  const shots = rec(o.shots)
  const steps = rec(o.steps)
  const rounds = num(o.rounds)
  return {
    v: 1,
    ...(o.x === 1 ? { x: 1 as const } : {}),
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
        .slice(0, o.x === 1 ? 12 : ARROWS)
        .map((q) => {
          const h = rec(q)
          return { x: num(h.x), y: num(h.y), s: num(h.s), e: num(h.e), c: num(h.c) }
        }),
    ),
    steps: noSteps().map((_, i) =>
      list(steps[i]).map((q) => {
        const h = rec(q)
        return { e: num(h.e), d: num(h.d) < 0 ? -1 : 1 }
      }),
    ),
    total: dense(o.total),
    tens: dense(o.tens),
    stock: dense(o.stock),
    hens: list(o.hens).map((q) => {
      const h = rec(q)
      return { by: num(h.by), to: num(h.to), e: num(h.e), off: num(h.off), n: num(h.n) }
    }),
    duels: duelList(o.duels),
    next: duelList(o.next),
    fx: list(o.fx).map((q) => {
      const h = rec(q)
      return { by: num(h.by), to: num(h.to), i: num(h.i), at: num(h.at) }
    }),
    seq: num(o.seq),
  }
}

export function deadline(s: BNState): number {
  if (s.phase === 'shoot') {
    const st = stageOf(s)
    // vòng đấu bóng: cả phòng hết tên thì chỉ còn chờ mũi cuối bay tới, người bị bắn vẫn kịp né
    const done = st.battle && s.players.every((p) => s.shots[p].length >= arrowsOf(st))
    const ms = done ? Math.max(...s.shots.flat().map((q) => q.e)) + FLY_MS : shootMs(st)
    return s.t0 + Math.min(ms, shootMs(st)) + GRACE_MS
  }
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
    if (s.phase === 'shoot') return { ...settle(s, a.now), seq: s.seq + 1 }
    if (s.round >= s.rounds) return { ...s, phase: 'over', seq: s.seq + 1 }
    return {
      ...s,
      phase: 'shoot',
      round: s.round + 1,
      t0: a.now + READY_MS,
      end: 0,
      seed: newSeed(rnd),
      shots: noShots(),
      steps: noSteps(),
      hens: [],
      duels: s.next,
      next: [],
      seq: s.seq + 1,
    }
  }
  if (a.t === 'toy') {
    if (s.phase === 'over' || a.to === seat || !s.players.includes(a.to) || !TOYS[a.i] || !Number.isFinite(a.now)) return null
    if (s.fx.some((f) => f.by === seat && a.now < f.at + TOY_MS)) return null
    return { ...s, fx: [...s.fx, { by: seat, to: a.to, i: a.i, at: a.now }].slice(-FX_KEEP), seq: s.seq + 1 }
  }
  if (a.t === 'dare') {
    if (s.phase !== 'show' || s.round >= s.rounds || a.to === seat || !s.players.includes(a.to)) return null
    if (duelOf(s.next, seat) || duelOf(s.next, a.to) || s.next.some((d) => d.a === seat || (d.a === a.to && d.b === seat))) return null
    return { ...s, next: [...s.next, { a: seat, b: a.to, ok: 0, w: -1, d: 0 }], seq: s.seq + 1 }
  }
  if (a.t === 'reply') {
    // nhận kèo được tới lúc bắt đầu bắn
    const where = openDuels(s)
    if (s.phase === 'over' || !Number.isFinite(a.now) || (s.phase === 'shoot' && a.now >= s.t0)) return null
    const d = s[where].find((q) => q.a === a.a && q.b === seat && !q.ok)
    if (!d) return null
    // đã nhận một kèo thì các lời thách khác dính tới hai người này đều bỏ
    const rest = s[where].filter((q) => q !== d && !(a.ok && [q.a, q.b].some((p) => p === seat || p === a.a)))
    return { ...s, [where]: a.ok ? [...rest, { ...d, ok: 1 }] : rest, seq: s.seq + 1 }
  }
  if (s.phase !== 'shoot' || a.k !== s.t0 || !Number.isFinite(a.e) || a.e < 0 || a.e > shootMs(stageOf(s))) return null
  const e = Math.round(a.e)
  if (stageOf(s).battle) return battleMove(s, seat, a, e)
  if (a.t === 'hen') {
    if (a.to === seat || !s.players.includes(a.to) || s.stock[seat] < 1) return null
    if (s.shots[a.to].length >= ARROWS || henOn(s, a.to, e)) return null
    return { ...s, stock: at(s.stock, seat, -1), hens: [...s.hens, { by: seat, to: a.to, e, off: 0, n: 0 }], seq: s.seq + 1 }
  }
  if (a.t === 'shoo') {
    const h = henOn(s, seat, e)
    if (!h) return null
    const hens = s.hens.map((q) => (q === h ? { ...q, off: Math.max(1, e) } : q))
    // đuổi nhanh thì gà bay ngược về người thả, nếu người đó còn đang bắn
    if (e - h.e <= returnMs(h) && s.shots[h.by].length < ARROWS && !henOn(s, h.by, e)) hens.push({ by: seat, to: h.by, e, off: 0, n: h.n + 1 })
    return { ...s, hens, seq: s.seq + 1 }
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
  // bắn được điểm cao, hoặc vừa bắn xong cả ba mũi, thì có thêm gà
  const n: BNState = {
    ...s,
    shots,
    total: at(s.total, seat, pointsOf(st, shot)),
    tens: at(s.tens, seat, ring === 10 ? 1 : 0),
    stock: s.stock.map((x, i) => (i === seat ? Math.min(HEN_MAX, x + (ring >= (s.x ? 8 : HEN_FROM) ? 1 : 0) + (mine.length + 1 === ARROWS ? 1 : 0)) : x)),
    seq: s.seq + 1,
  }
  return done ? settle(n, s.t0 + last + st.flight) : n
}

/** Vòng đấu bóng: chỉ ghi nhật ký, ai trúng ai thì replay() tính */
function battleMove(s: BNState, seat: number, a: BNAction, e: number): BNState | null {
  const st = stageOf(s)
  if (a.t === 'step') {
    if (Math.abs(a.d) !== 1 || !canStep(s, seat, a.d, e)) return null
    return { ...s, steps: s.steps.map((q, i) => (i === seat ? [...q, { e, d: a.d }] : q)), seq: s.seq + 1 }
  }
  if (a.t !== 'shoot') return null
  const mine = s.shots[seat]
  if (![a.x, a.y, a.p].every(Number.isFinite) || a.n !== mine.length || mine.length >= arrowsOf(st)) return null
  if (mine.length && e < mine[mine.length - 1].e + RELOAD_MS) return null
  const x = round3(clamp(a.x, -6, 6) + windAt(st, s.seed, e) * st.drift)
  const y = round3(clamp(a.y, -6, 6) + (1 - clamp(a.p, 0, 1)) * DROP)
  const shots = s.shots.map((q, i) => (i === seat ? [...q, { x, y, s: 0, e, c: 0 }] : q))
  return { ...s, shots, seq: s.seq + 1 }
}

/** Lúc máy định buông mũi tên thứ n */
export function botTime(seed: number, seat: number, n: number): number {
  return 4_000 + n * 6_000 + hash(seed, 50 + seat * 7 + n) * 4_200
}

export function bot(s: BNState, seat: number, rnd: () => number, now = 0): BNAction {
  const wait: BNAction = { t: 'tick', now }
  const e = now - s.t0
  // bị ném thì ném trả
  const hit = s.phase === 'over' ? undefined : s.fx.find((f) => f.to === seat && now > f.at + 1_100 && now < f.at + 5_000 && !s.fx.some((g) => g.by === seat && g.at > f.at))
  if (hit && rnd() < 0.5) return { t: 'toy', to: hit.by, i: hit.i === 0 ? 0 : Math.floor(rnd() * TOYS.length), now }
  if (s.phase === 'show' || e < 0) {
    const dare = s[openDuels(s)].find((d) => d.b === seat && !d.ok)
    if (dare && now > s.end + 1_500) return { t: 'reply', a: dare.a, ok: true, now }
  }
  if (s.phase === 'show' && now > s.end + 2_500 && s.round < s.rounds && rnd() < 0.05) {
    // thách người ngay trên mình
    const order = standings(s)
    const to = order[order.indexOf(seat) - 1] ?? order[1]
    if (to !== undefined && !s.next.some((d) => d.a === seat || d.b === seat || d.a === to || d.b === to)) return { t: 'dare', to }
  }
  const stage = stageOf(s)
  if (s.phase !== 'shoot' || e < 0 || e > shootMs(stage)) return wait
  const g3 = () => (rnd() + rnd() + rnd() - 1.5) * 2 // gần như phân phối chuẩn, độ lệch 1
  if (stage.battle) return battleBot(s, seat, rnd, e, g3) ?? wait
  const n = s.shots[seat].length
  if (s.x && n < ARROWS && e >= 3_500 + n * 4_800 + hash(s.seed, 50 + seat * 7 + n) * 3_600) {
    const aim = perfectAim(stage, s.seed, e)
    const err = (0.2 + 0.1 * hash(seat, 9) - 0.02 * n) * (henOn(s, seat, e) ? 1.9 : 1)
    return { t: 'shoot', k: s.t0, n, e, x: aim.x + g3() * err, y: aim.y + g3() * err, p: 1 }
  }
  if (!s.x && n < ARROWS && e >= botTime(s.seed, seat, n)) {
    const st = stageOf(s)
    const aim = perfectAim(st, s.seed, e)
    // tay nghề mỗi máy một khác; mũi sau chỉnh khéo hơn mũi trước
    const err = (0.34 + 0.22 * hash(seat, 9) - 0.05 * n) * (henOn(s, seat, e) ? 1.9 : 1) * (st.id === 'calm' ? 0.8 : 1)
    const g = () => (rnd() + rnd() + rnd() - 1.5) * 1.35
    return { t: 'shoot', k: s.t0, n, e, x: aim.x + g() * err, y: aim.y + g() * err, p: 1 }
  }
  const pest = henOn(s, seat, e)
  if (pest && e > pest.e + 700 && rnd() < 0.4) return { t: 'shoo', k: s.t0, e }
  if (s.stock[seat] > 0 && e > 2_000 && rnd() < 0.12) {
    // chọc người đang dẫn đầu mà còn tên
    const to = s.players.filter((p) => p !== seat && s.shots[p].length < ARROWS && !henOn(s, p, e)).sort((a, b) => s.total[b] - s.total[a])[0]
    if (to !== undefined) return { t: 'hen', k: s.t0, to, e }
  }
  return wait
}

function battleBot(s: BNState, seat: number, rnd: () => number, e: number, g3: () => number): BNAction | null {
  const evs = replay(s)
  // có mũi tên sắp trúng mình: né, không phải lúc nào cũng kịp
  if (evs.some((q) => q.kind === 'pop' && q.to === seat && q.at > e + 120 && q.e < e - 250) && rnd() < 0.45) {
    const ways = [-1, 1].filter((d) => canStep(s, seat, d, e))
    if (ways.length) return { t: 'step', k: s.t0, d: ways[Math.floor(rnd() * ways.length)], e }
  }
  const mine = s.shots[seat]
  const n = mine.length
  const wait = 2_300 + hash(s.seed, 90 + seat * 11 + n) * 2_600
  if (n >= arrowsOf(stageOf(s)) || e < (n ? mine[n - 1].e : 0) + wait) return null
  const open = s.players.filter((p) => p !== seat && balloonsAt(evs, p, e + FLY_MS).up.some(Boolean))
  if (!open.length) return null
  const foe = foeOf(evs, seat, e)
  const top = crownOf(s)
  const r = rnd()
  // máy hay nhắm người thật hơn, để người chơi luôn có tên mà né
  const people = open.filter((p) => !s.bots.includes(p))
  const pool = people.length && rnd() < 0.4 ? people : open
  const to = r < 0.4 && open.includes(foe) ? foe : r < 0.55 && open.includes(top) ? top : pool[Math.floor(rnd() * pool.length)]
  const aim = aimAt(s, evs, seat, to, e)
  if (!aim) return null
  const err = 0.15 + 0.1 * hash(seat, 9)
  return { t: 'shoot', k: s.t0, n, e, x: aim.x + g3() * err, y: aim.y + g3() * err, p: 1 }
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
