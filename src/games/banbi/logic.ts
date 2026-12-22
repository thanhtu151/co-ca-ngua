// Luật "Bắn Bi": 2–6 người, bi cái mỗi người một viên, bắn văng bi khỏi vòng tròn để lấy.
import type { GameDef } from '../types'
import { CAT, HZ, LINE, LINE_MAX, LINE_MIN, RING, SHOOTER_R, STEEL, Sim, VALUE, VMAX, VMIN, inRing, makeBalls, radiusOf, shooterId } from './sim'

export const SEATS = 6
export const TURN_CHOICES = [4, 6, 8]
export const DEFAULT_TURNS = 6
/** Mỗi lượt bắn tối đa bao nhiêu cú liền */
export const MAX_CHAIN = 3
export const AIM_MS = 20_000
/** Người vắng mặt chỉ chờ chừng này */
export const AWAY_MS = 6_000
const INTRO_MS = 1_800
/** Nghỉ sau khi bi dừng để mọi người đọc kết quả */
export const REST_MS = 1_300
const BOT_MS = 1_100

export interface Shot {
  seat: number
  ring: number[] // sân ngay trước cú bắn, để máy nào cũng chiếu lại được
  sh: number[]
  pts: number[]
  vx: number
  vy: number
  at: number
  dur: number
  got: number[] // loại các viên văng khỏi vòng
  robbed: number[] // ghế bị chọi trúng và mất 1 điểm
  stuck: boolean // mắc lại trong vòng tay trắng
  paid: boolean // phải trả một viên vào vòng
  again: boolean
  fresh: boolean // hết bi trong vòng, vừa rải mẻ mới
}
export interface BBiState {
  seq: number
  phase: 'aim' | 'over'
  order: number[]
  bots: number[]
  cur: number
  chain: number // đã bắn mấy cú liền trong lượt này
  turns: number // số lượt mỗi người
  used: number[] // số lượt đã xong theo ghế
  ring: number[]
  sh: number[]
  pts: number[]
  t0: number // từ lúc này mới được bắn
  until: number
  last: Shot | null
}
export type BBiAction = { t: 'shoot'; vx: number; vy: number; x?: number; now: number } | { t: 'tick'; now: number; away?: boolean }

const r2 = (v: number) => Math.round(v * 100) / 100
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/** Số bi trong vòng theo số người */
export const ringSize = (n: number) => 7 + n * 3

/** Rải một mẻ bi mới, chừa chỗ bi cái đang nằm trong vòng */
function layout(n: number, rnd: () => number, sh: number[] = []): number[] {
  const out: number[] = [RING.x, RING.y, CAT]
  const turn = rnd() * Math.PI
  const inner = 6
  const outer = n - 1 - inner
  const steel = Math.floor(rnd() * inner)
  for (let i = 0; i < n - 1; i++) {
    const near = i < inner
    const a = near ? turn + (i / inner) * Math.PI * 2 : turn + 0.3 + ((i - inner) / outer) * Math.PI * 2
    const d = (near ? 8.5 : 17.5) + (rnd() - 0.5) * 1.6
    out.push(r2(RING.x + Math.cos(a) * d), r2(RING.y + Math.sin(a) * d), i === steel ? STEEL : i % 6)
  }
  const mine = makeBalls([], sh)
  const free: number[] = []
  for (let i = 0; i < out.length; i += 3)
    if (mine.every((b) => (b.x - out[i]) ** 2 + (b.y - out[i + 1]) ** 2 > (b.r + radiusOf(out[i + 2]) + 0.1) ** 2)) free.push(...out.slice(i, i + 3))
  return free
}

/** Chỗ đặt bi trên vạch gần x nhất mà không đè bi khác */
export function freeX(s: Pick<BBiState, 'ring' | 'sh'>, x: number): number {
  const others = makeBalls(s.ring, s.sh)
  const ok = (v: number) => v >= LINE_MIN && v <= LINE_MAX && others.every((b) => (b.x - v) ** 2 + (b.y - LINE) ** 2 > (b.r + SHOOTER_R + 0.05) ** 2)
  const x0 = r2(clamp(x, LINE_MIN, LINE_MAX))
  for (let d = 0; d <= LINE_MAX - LINE_MIN; d += 0.5) {
    if (ok(x0 + d)) return r2(x0 + d)
    if (ok(x0 - d)) return r2(x0 - d)
  }
  return x0
}
/** Bi cái của ghế p, đặt lên vạch nếu đang cầm trên tay */
export function placed(s: Pick<BBiState, 'ring' | 'sh'>, p: number, x = 50): number[] {
  if (s.sh[p * 2] >= 0) return s.sh
  const sh = [...s.sh]
  sh[p * 2] = freeX(s, x)
  sh[p * 2 + 1] = LINE
  return sh
}

/** Chỗ trống gần tâm vòng để thả lại một viên */
function freeSpot(ring: number[], sh: number[]): [number, number] {
  const balls = makeBalls(ring, sh)
  for (let d = 0; d < RING.r - 3; d += 2)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + d
      const x = r2(RING.x + Math.cos(a) * d)
      const y = r2(RING.y + Math.sin(a) * d)
      if (balls.every((b) => (b.x - x) ** 2 + (b.y - y) ** 2 > (b.r + radiusOf(0) + 0.1) ** 2)) return [x, y]
    }
  return [RING.x, RING.y]
}

export function ranking(s: Pick<BBiState, 'order' | 'pts'>): number[] {
  return [...s.order].sort((a, b) => s.pts[b] - s.pts[a])
}
export function winners(s: Pick<BBiState, 'order' | 'pts'>): number[] {
  const top = Math.max(...s.order.map((p) => s.pts[p]))
  return s.order.filter((p) => s.pts[p] === top)
}

function shoot(s: BBiState, vx: number, vy: number, x: number, now: number, rnd: () => number): BBiState {
  const p = s.cur
  const sh0 = placed(s, p, x)
  const sim = new Sim(makeBalls(s.ring, sh0), shooterId(p), vx, vy).run()
  const pts = [...s.pts]
  const got: number[] = []
  let ring: number[] = []
  const sh = [...sh0]
  for (const b of sim.balls) {
    const bx = r2(b.x)
    const by = r2(b.y)
    if (b.id >= 100) {
      const q = b.id - 100
      sh[q * 2] = bx
      sh[q * 2 + 1] = by
    } else {
      const k = s.ring[b.id * 3 + 2]
      if (inRing(bx, by)) ring.push(bx, by, k)
      else {
        got.push(k)
        pts[p] += VALUE[k]
      }
    }
  }
  // chọi thẳng bi cái mình vào bi cái người khác thì lấy 1 điểm
  const robbed: number[] = []
  for (const h of sim.hits) {
    const q = h.a === shooterId(p) ? h.b : h.b === shooterId(p) ? h.a : -1
    if (q < 100 || robbed.includes(q - 100) || pts[q - 100] < 1) continue
    robbed.push(q - 100)
    pts[q - 100]--
    pts[p]++
  }
  const again = got.length > 0 && s.chain + 1 < MAX_CHAIN
  const inside = inRing(sh[p * 2], sh[p * 2 + 1])
  const stuck = inside && !got.length
  const paid = stuck && pts[p] > 0
  if (!again && inside) sh[p * 2] = sh[p * 2 + 1] = -1
  if (paid) {
    pts[p]--
    const [fx, fy] = freeSpot(ring, sh)
    ring = [...ring, fx, fy, p % 6]
  }
  const fresh = !ring.length
  if (fresh) ring = layout(ringSize(s.order.length), rnd, sh)
  const used = [...s.used]
  let cur = p
  if (!again) {
    used[p]++
    cur = s.order[(s.order.indexOf(p) + 1) % s.order.length]
  }
  const over = used[cur] >= s.turns
  const dur = Math.ceil((sim.step / HZ) * 1000)
  const t0 = now + dur + REST_MS
  return {
    ...s, seq: s.seq + 1, phase: over ? 'over' : 'aim', cur, chain: again ? s.chain + 1 : 0, used, ring, sh, pts, t0, until: t0 + AIM_MS,
    last: { seat: p, ring: s.ring, sh: sh0, pts: s.pts, vx, vy, at: now, dur, got, robbed, stuck, paid, again, fresh },
  }
}

/** Máy bắn: thử nhiều hướng rồi chọn cú lời nhất, sau đó run tay một chút */
export function botShot(s: BBiState, rnd: () => number): { vx: number; vy: number; x: number } {
  const p = s.cur
  const inHand = s.sh[p * 2] < 0
  let best = { score: -Infinity, dx: 0, dy: -1, v: 90, x: 50 }
  for (let i = 0; i < 10; i++) {
    const x = inHand ? freeX(s, LINE_MIN + rnd() * (LINE_MAX - LINE_MIN)) : 0
    const sh = placed(s, p, x)
    const mx = sh[p * 2]
    const my = sh[p * 2 + 1]
    const foes = s.order.filter((q) => q !== p && s.sh[q * 2] >= 0 && s.pts[q] > 0)
    const foe = foes.length && rnd() < 0.2 ? foes[Math.floor(rnd() * foes.length)] : -1
    const j = Math.floor(rnd() * (s.ring.length / 3)) * 3
    const tx = (foe >= 0 ? s.sh[foe * 2] : s.ring[j]) + (rnd() - 0.5) * 4 - mx
    const ty = (foe >= 0 ? s.sh[foe * 2 + 1] : s.ring[j + 1]) + (rnd() - 0.5) * 4 - my
    const d = Math.sqrt(tx * tx + ty * ty) || 1
    const v = VMAX * (0.55 + rnd() * 0.45)
    const n = shoot(s, (tx / d) * v, (ty / d) * v, x, 0, rnd)
    const score = n.pts[p] - s.pts[p] + (n.last!.again ? 0.4 : 0)
    if (score > best.score) best = { score, dx: tx / d, dy: ty / d, v, x }
  }
  const a = (rnd() + rnd() - 1) * 0.18
  const v = clamp(best.v * (1 + (rnd() - 0.5) * 0.12), VMIN, VMAX - 0.1)
  const c = Math.cos(a)
  const q = Math.sin(a)
  return { vx: r2((best.dx * c - best.dy * q) * v), vy: r2((best.dx * q + best.dy * c) * v), x: best.x }
}

export const deadline = (s: BBiState) => (s.phase === 'over' ? 0 : s.until)

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.entries(v).reduce<unknown[]>((a, [k, x]) => ((a[Number(k)] = x), a), []) : [])
const nums = (v: unknown, n?: number, d = 0): number[] => Array.from({ length: n ?? list(v).length }, (_, i) => Number(list(v)[i] ?? d))

export const BanBi: GameDef<BBiState, BBiAction> = {
  id: 'banbi',
  name: 'Bắn Bi',
  minPlayers: 2,
  maxPlayers: SEATS,
  newState(seats, rnd, o = {}) {
    const now = Number(o.now ?? Date.now())
    const first = Math.floor(rnd() * seats.length)
    const order = [...seats.slice(first), ...seats.slice(0, first)]
    const t0 = now + INTRO_MS
    const zero = () => Array(SEATS).fill(0) as number[]
    return {
      seq: 1, phase: 'aim', order, bots: nums(o.bots), cur: order[0], chain: 0,
      turns: TURN_CHOICES.includes(Number(o.turns)) ? Number(o.turns) : DEFAULT_TURNS,
      used: zero(), ring: layout(ringSize(seats.length), rnd), sh: Array(SEATS * 2).fill(-1), pts: zero(), t0, until: t0 + AIM_MS, last: null,
    }
  },
  normalize(raw) {
    const s = (raw || {}) as Partial<BBiState>
    const l = s.last as Partial<Shot> | null | undefined
    return {
      seq: Number(s.seq || 0), phase: s.phase === 'over' ? 'over' : 'aim', order: nums(s.order), bots: nums(s.bots), cur: Number(s.cur || 0), chain: Number(s.chain || 0),
      turns: Number(s.turns || DEFAULT_TURNS), used: nums(s.used, SEATS), ring: nums(s.ring), sh: nums(s.sh, SEATS * 2, -1), pts: nums(s.pts, SEATS),
      t0: Number(s.t0 || 0), until: Number(s.until || 0),
      last: l ? {
        seat: Number(l.seat || 0), ring: nums(l.ring), sh: nums(l.sh, SEATS * 2, -1), pts: nums(l.pts, SEATS), vx: Number(l.vx || 0), vy: Number(l.vy || 0),
        at: Number(l.at || 0), dur: Number(l.dur || 0), got: nums(l.got), robbed: nums(l.robbed), stuck: !!l.stuck, paid: !!l.paid, again: !!l.again, fresh: !!l.fresh,
      } : null,
    }
  },
  turn: (s) => (s.phase === 'over' ? -1 : s.cur),
  apply(s, seat, a, rnd) {
    if (s.phase === 'over' || !Number.isFinite(a.now)) return null
    if (a.t === 'tick') {
      if (a.now < s.until && !(a.away && a.now >= s.t0 + AWAY_MS)) return null
      const b = botShot(s, rnd)
      return shoot(s, b.vx, b.vy, b.x, a.now, rnd)
    }
    if (a.t !== 'shoot' || seat !== s.cur || a.now < s.t0) return null
    const v = Math.sqrt(a.vx * a.vx + a.vy * a.vy)
    if (!(v >= VMIN - 0.1 && v <= VMAX + 0.1)) return null
    return shoot(s, a.vx, a.vy, Number(a.x ?? 50), a.now, rnd)
  },
  bot(s: BBiState, seat: number, rnd: () => number, now: number = Date.now()): BBiAction {
    if (s.phase === 'over' || seat !== s.cur || now < s.t0 + BOT_MS) return { t: 'tick', now }
    return { t: 'shoot', ...botShot(s, rnd), now }
  },
  result: (s) => (s.phase === 'over' ? ranking(s) : null),
}
