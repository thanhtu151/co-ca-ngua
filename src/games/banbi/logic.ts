// Luật "Bắn Bi": 2–6 người, bi cái mỗi người một viên, bắn văng bi khỏi vòng tròn để lấy.
import type { GameDef } from '../types'
import { pace } from '../../lib/pace'
import { CAT, HZ, LINE, H, LINE_MAX, LINE_MIN, RING, ROCK_R, SHOOTER_R, W, isBoss, isRock, STEEL, Sim, VALUE, VMAX, VMIN, inRing, makeBalls, radiusOf, shooterId } from './sim'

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
/** Máy ngắm chậm lại một chút để mọi người kịp đoán và phá */
const BOT_MS = [3_400, 7_000] as const
const BOT_NEXT_MS = [2_400, 4_600] as const

/** Năng lượng để phá nhau: đoán đúng cú bắn của người khác, hoặc bị chọi mất điểm thì được thêm */
export const POWER_START = 2
export const POWER_MAX = 5
export const COST = { dust: 2, rock: 3, wipe: 1 }
export const MAX_ROCKS = 3
/** Lá phiếu đoán */
export const HIT = 1
export const MISS = 2

export interface Shot {
  seat: number
  ring: number[] // sân ngay trước cú bắn, để máy nào cũng chiếu lại được
  sh: number[]
  rocks: number[]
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
  right: number[] // ghế đoán đúng cú này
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
  power: number[]
  bets: number[] // 0 chưa đoán, 1 đoán trúng, 2 đoán trượt
  dust: number // ghế vừa thổi bụi vào cú này, -1 là không có
  rocks: number[] // sỏi: [x, y, số lượt còn lại, ...]
  t0: number // từ lúc này mới được bắn
  until: number
  last: Shot | null
}
export type BBiAction = { t: 'shoot'; vx: number; vy: number; x?: number; now: number } | { t: 'tick'; now: number; away?: boolean }
  | { t: 'bet'; v: number; n: number } // n: số thứ tự cú bắn, bấm trễ sang cú sau thì bỏ
  | { t: 'dust'; n: number }
  | { t: 'rock'; n: number; x: number; y: number }
  | { t: 'wipe'; n: number }

const r2 = (v: number) => Math.round(v * 100) / 100
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/** Số bi trong vòng theo số người */
export const ringSize = (n: number) => 7 + n * 3

/** Rải một mẻ bi mới, chừa chỗ bi cái đang nằm trong vòng */
function layout(n: number, rnd: () => number, sh: number[] = [], rocks: number[] = []): number[] {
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
  const mine = makeBalls([], sh, rocks)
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
function freeSpot(ring: number[], sh: number[], rocks: number[]): [number, number] {
  const balls = makeBalls(ring, sh, rocks)
  for (let d = 0; d < RING.r - 3; d += 2)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + d
      const x = r2(RING.x + Math.cos(a) * d)
      const y = r2(RING.y + Math.sin(a) * d)
      if (balls.every((b) => (b.x - x) ** 2 + (b.y - y) ** 2 > (b.r + radiusOf(0) + 0.1) ** 2)) return [x, y]
    }
  return [RING.x, RING.y]
}

/** Thả sỏi ở đây được không: trong sân, cách vạch bắn, không đè bi, không dí sát bi cái đang bắn */
export function rockFits(s: BBiState, x: number, y: number): boolean {
  if (!(x >= ROCK_R + 4 && x <= W - ROCK_R - 4 && y >= ROCK_R + 4 && y <= Math.min(H, LINE) - 9)) return false
  return makeBalls(s.ring, s.sh, s.rocks).every((b) => {
    const gap = b.r + ROCK_R + (b.id === shooterId(s.cur) ? 7 : 0.4)
    return (b.x - x) ** 2 + (b.y - y) ** 2 > gap * gap
  })
}

export function ranking(s: Pick<BBiState, 'order' | 'pts'>): number[] {
  return [...s.order].sort((a, b) => s.pts[b] - s.pts[a])
}
export function winners(s: Pick<BBiState, 'order' | 'pts'>): number[] {
  const top = Math.max(...s.order.map((p) => s.pts[p]))
  return s.order.filter((p) => s.pts[p] === top)
}

function shoot(s: BBiState, vx: number, vy: number, x: number, now: number, rnd: () => number, auto = false): BBiState {
  const p = s.cur
  const sh0 = placed(s, p, x)
  const sim = new Sim(makeBalls(s.ring, sh0, s.rocks), shooterId(p), vx, vy).run()
  const pts = [...s.pts]
  const got: number[] = []
  let ring: number[] = []
  const sh = [...sh0]
  for (const b of sim.balls) {
    const bx = r2(b.x)
    const by = r2(b.y)
    if (isRock(b.id)) continue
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
    if (!isBoss(q) || robbed.includes(q - 100) || pts[q - 100] < 1) continue
    robbed.push(q - 100)
    pts[q - 100]--
    pts[p]++
  }
  // máy bắn thay người bỏ máy thì chỉ một cú, để cả phòng không phải chờ
  const again = !auto && got.length > 0 && s.chain + 1 < MAX_CHAIN
  const inside = inRing(sh[p * 2], sh[p * 2 + 1])
  const stuck = inside && !got.length
  const paid = stuck && pts[p] > 0
  if (!again && inside) sh[p * 2] = sh[p * 2 + 1] = -1
  if (paid) {
    pts[p]--
    const [fx, fy] = freeSpot(ring, sh, s.rocks)
    ring = [...ring, fx, fy, p % 6]
  }
  const fresh = !ring.length
  if (fresh) ring = layout(ringSize(s.order.length), rnd, sh, s.rocks)
  // ai đoán đúng thì được năng lượng; bị chọi mất điểm cũng được bù một chút để trả đũa
  const power = [...s.power]
  const right = s.order.filter((q) => q !== p && s.bets[q] === (got.length ? HIT : MISS))
  for (const q of [...right, ...robbed]) power[q] = Math.min(POWER_MAX, power[q] + 1)
  const rocks: number[] = []
  for (let i = 0; i < s.rocks.length; i += 3) {
    const life = s.rocks[i + 2] - (again ? 0 : 1)
    if (life > 0) rocks.push(s.rocks[i], s.rocks[i + 1], life)
  }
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
    ...s, seq: s.seq + 1, phase: over ? 'over' : 'aim', cur, chain: again ? s.chain + 1 : 0, used, ring, sh, pts, power, bets: Array(SEATS).fill(0), dust: -1, rocks, t0, until: t0 + AIM_MS,
    last: { seat: p, ring: s.ring, sh: sh0, rocks: s.rocks, pts: s.pts, vx, vy, at: now, dur, got, robbed, stuck, paid, again, right, fresh },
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

type SideAction = Extract<BBiAction, { n: number }>
/** Việc làm được trong lúc chờ (và lau bụi của người đang bắn). Không đổi seq: cú bắn vẫn là cú đó. */
function side(s: BBiState, seat: number, a: SideAction): BBiState | null {
  if (a.n !== s.seq || !s.order.includes(seat)) return null
  const mine = seat === s.cur
  const pay = (cost: number) => s.power.map((v, p) => (p === seat ? v - cost : v))
  if (a.t === 'bet') return !mine && !s.bets[seat] && (a.v === HIT || a.v === MISS) ? { ...s, bets: s.bets.map((v, p) => (p === seat ? a.v : v)) } : null
  if (s.power[seat] < COST[a.t]) return null
  if (a.t === 'wipe') return mine && s.dust >= 0 ? { ...s, dust: -1, power: pay(COST.wipe) } : null
  if (mine) return null
  if (a.t === 'dust') return s.dust < 0 ? { ...s, dust: seat, power: pay(COST.dust) } : null
  const x = r2(a.x)
  const y = r2(a.y)
  if (s.rocks.length >= MAX_ROCKS * 3 || !rockFits(s, x, y)) return null
  return { ...s, rocks: [...s.rocks, x, y, s.order.length], power: pay(COST.rock) }
}
/** Máy chờ lượt: thỉnh thoảng đoán, thỉnh thoảng phá */
function botSide(s: BBiState, seat: number, rnd: () => number): BBiAction | null {
  const r = rnd()
  if (!s.bets[seat] && r < 0.2) return { t: 'bet', v: rnd() < 0.6 ? HIT : MISS, n: s.seq }
  if (r > 0.96 && s.power[seat] >= COST.dust && s.dust < 0) return { t: 'dust', n: s.seq }
  if (r > 0.92 && s.power[seat] >= COST.rock && s.rocks.length < MAX_ROCKS * 3) {
    const x = r2(20 + rnd() * 60)
    const y = r2(25 + rnd() * 55)
    if (rockFits(s, x, y)) return { t: 'rock', n: s.seq, x, y }
  }
  return null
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
      used: zero(), ring: layout(ringSize(seats.length), rnd), sh: Array(SEATS * 2).fill(-1), pts: zero(),
      power: Array(SEATS).fill(POWER_START), bets: zero(), dust: -1, rocks: [], t0, until: t0 + AIM_MS, last: null,
    }
  },
  normalize(raw) {
    const s = (raw || {}) as Partial<BBiState>
    const l = s.last as Partial<Shot> | null | undefined
    return {
      seq: Number(s.seq || 0), phase: s.phase === 'over' ? 'over' : 'aim', order: nums(s.order), bots: nums(s.bots), cur: Number(s.cur || 0), chain: Number(s.chain || 0),
      turns: Number(s.turns || DEFAULT_TURNS), used: nums(s.used, SEATS), ring: nums(s.ring), sh: nums(s.sh, SEATS * 2, -1), pts: nums(s.pts, SEATS),
      power: nums(s.power, SEATS), bets: nums(s.bets, SEATS), dust: Number(s.dust ?? -1), rocks: nums(s.rocks),
      t0: Number(s.t0 || 0), until: Number(s.until || 0),
      last: l ? {
        seat: Number(l.seat || 0), ring: nums(l.ring), sh: nums(l.sh, SEATS * 2, -1), rocks: nums(l.rocks), pts: nums(l.pts, SEATS), vx: Number(l.vx || 0), vy: Number(l.vy || 0),
        at: Number(l.at || 0), dur: Number(l.dur || 0), got: nums(l.got), robbed: nums(l.robbed), stuck: !!l.stuck, paid: !!l.paid, again: !!l.again, right: nums(l.right), fresh: !!l.fresh,
      } : null,
    }
  },
  turn: (s) => (s.phase === 'over' ? -1 : s.cur),
  apply(s, seat, a, rnd) {
    if (s.phase === 'over') return null
    if (a.t === 'bet' || a.t === 'dust' || a.t === 'rock' || a.t === 'wipe') return side(s, seat, a)
    if (!Number.isFinite(a.now)) return null
    if (a.t === 'tick') {
      if (a.now < s.until && !(a.away && a.now >= s.t0 + AWAY_MS)) return null
      const b = botShot(s, rnd)
      return shoot(s, b.vx, b.vy, b.x, a.now, rnd, true)
    }
    if (a.t !== 'shoot' || seat !== s.cur || a.now < s.t0) return null
    const v = Math.sqrt(a.vx * a.vx + a.vy * a.vy)
    if (!(v >= VMIN - 0.1 && v <= VMAX + 0.1)) return null
    return shoot(s, a.vx, a.vy, Number(a.x ?? 50), a.now, rnd)
  },
  bot(s: BBiState, seat: number, rnd: () => number, now: number = Date.now()): BBiAction {
    if (s.phase === 'over' || now < s.t0) return { t: 'tick', now }
    if (seat !== s.cur) return botSide(s, seat, rnd) ?? { t: 'tick', now }
    if (s.dust >= 0 && s.power[seat] >= COST.wipe && rnd() < 0.2) return { t: 'wipe', n: s.seq }
    const [lo, hi] = s.chain ? BOT_NEXT_MS : BOT_MS
    if (now < s.t0 + pace(lo, hi, s.t0, seat)) return { t: 'tick', now }
    return { t: 'shoot', ...botShot(s, rnd), now }
  },
  result: (s) => (s.phase === 'over' ? ranking(s) : null),
}
