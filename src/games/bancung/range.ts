// Sân bắn: các loại vòng, gió, vị trí bia, và trạng thái phòng mà luật (logic.ts) lẫn vòng đấu bóng bay (battle.ts) cùng dùng.
export const ARROWS = 3
export const SHOOT_MS = 24_000
/** Kéo non tay thì tên rơi thấp hơn điểm ngắm, tối đa chừng này */
const DROP = 2.4
/** Tên bay tới người kia mất chừng này: đủ để thấy mà né */
export const FLY_MS = 950
export const DEFAULT_ROUNDS = 5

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

export interface Step {
  e: number
  d: number // -1 trái, 1 phải (theo mắt người xem ở phía đối diện thì vẫn là trái, phải màn hình)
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

export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
export const round3 = (x: number) => Math.round(x * 1000) / 1000

/** Số giả ngẫu nhiên [0,1) cố định theo seed, giống nhau trên mọi máy */
export function hash(seed: number, i: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b)) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}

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

/** Gió đẩy và lực kéo non đưa mũi tên tới đâu trên mặt phẳng trước mắt khi ngắm (x, y) với lực p lúc e */
export function landing(st: Stage, seed: number, e: number, x: number, y: number, p: number): { x: number; y: number } {
  return { x: x + windAt(st, seed, e) * st.drift, y: y + (1 - clamp(p, 0, 1)) * DROP }
}

/** Tên rơi vào đâu trên mặt bia (theo bán kính bia) */
export function impact(st: Stage, seed: number, e: number, x: number, y: number, p: number): { x: number; y: number } {
  const c = targetAt(st, seed, e + st.flight)
  const to = landing(st, seed, e, x, y, p)
  return { x: round3((to.x - c.x) / st.r), y: round3((to.y - c.y) / st.r) }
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
