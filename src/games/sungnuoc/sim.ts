// Nhân vật và tia nước. Mỗi máy tự chạy nhân vật của mình (máy điều khiển chạy thêm ghế máy và ghế mất kết nối),
// chỉ gửi tin khi đổi hướng, đổi hướng ngắm, bóp hay nhả cò. Tia nước do từng máy tự dựng từ các tin đó.
import { dist, type Field, type Pt } from './map'
import { MOOD_GAP, SPLASH_R, SPOT_R, THROW_R, foes, isSafe, isUp, itemAt, type Ev, type Match, type World } from './world'

/** Tin di chuyển: a = hướng chạy (0..31, -1 đứng yên), v = tốc độ, f = hướng súng (0..63), g = 1 đang bắn, h = độ ướt, w = nước trong súng, k = áo thứ mấy */
export interface MoveMsg {
  x: number
  y: number
  a: number
  v: number
  f: number
  g: number
  h: number
  w: number
  k: number
  t: number
}
export type NewEv = Omit<Ev, 'id'>

export const DIRS = 32
export const AIMS = 64
const step = (n: number) => (Math.PI * 2) / n
export const angleOf = (a: number, n = DIRS) => a * step(n)
export const dirOf = (rad: number, n = DIRS) => ((Math.round(rad / step(n)) % n) + n) % n
/** Góc lệch có dấu từ a tới b */
export const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))

export const RUN = 4.1
const FIRING = 0.72 // vừa bắn vừa chạy thì chậm lại
export const DROP_MS = 110
const DROP_SPEED = 10.5
export const RANGE = 5.6
const HIT_R = 0.46
/** Mỗi giọt làm ướt chừng này trên 100 */
export const WET = 8
const COST = 1.7
export const REFILL_MS = 1_500
const DRY_WAIT = 3_500
const DRY_RATE = 8 // mỗi giây
const BALLOON_WET = 60
/** Mỗi giọt trúng người thì đẩy lùi một chút, bóng nước đẩy mạnh hơn */
const PUSH = 0.045
const BLAST = 0.7
/** Đồng đội bắn vào thì được tiếp nước */
const GIFT = 4
export const GIFT_BELOW = 60
const GAP = 90
const HEARTBEAT = 1_000
export const STALE = HEARTBEAT * 1.7

const r2 = (x: number) => Math.round(x * 100) / 100

/** Vị trí của người ở máy khác lúc t, đoán từ tin gần nhất */
export function predict(map: Field, m: MoveMsg, t: number): Pt {
  if (m.a < 0) return { x: m.x, y: m.y }
  const d = (Math.min(STALE, Math.max(0, t - m.t)) / 1000) * m.v
  return map.walk({ x: m.x, y: m.y }, Math.cos(angleOf(m.a)) * d, Math.sin(angleOf(m.a)) * d)
}
export const spraying = (m: MoveMsg, t: number) => m.g === 1 && t - m.t < STALE

/** Hướng tới người dễ bắn trúng nhất quanh hướng ang, null nếu không có ai */
export function assist(from: Pt, ang: number, cone: number, targets: Pt[], range = RANGE + 0.4): number | null {
  let best: number | null = null
  let top = Infinity
  for (const q of targets) {
    const d = dist(from, q)
    if (d > range || d < 0.05) continue
    const to = Math.atan2(q.y - from.y, q.x - from.x)
    const off = Math.abs(turnTo(ang, to))
    if (off > cone || off * 2 + d / 4 >= top) continue
    top = off * 2 + d / 4
    best = to
  }
  return best
}

export interface Ctx {
  match: Match
  world(): World
  emit(e: NewEv): void
  send(seat: number, m: MoveMsg): void
  pos(seat: number): Pt
}
export interface Input {
  go: Pt | null
  aim: number | null // rad, null = theo hướng chạy
  fire: boolean
}

export class Pilot {
  seat: number
  /** Hệ số tốc độ chạy; máy chơi chạy chậm hơn người một chút */
  pace = 1
  p: Pt
  k: number
  a = -1
  aim = Math.PI / 2
  firing = false
  filling = false
  wet = 0
  water = 100
  /** Hết sạch nước, phải múc thêm mới bắn tiếp */
  empty = false
  lastHit = -Infinity
  /** Lúc gần nhất được đồng đội tiếp nước */
  gifted = -Infinity
  private by = -1
  private sent: MoveMsg | null = null
  private told = { u: -Infinity, n: -Infinity, m: -Infinity }
  private splashed = new Set<string>()

  constructor(seat: number, p: Pt, k: number, last?: MoveMsg) {
    this.seat = seat
    this.p = { ...p }
    this.k = k
    if (last && last.k === k) {
      this.wet = Math.min(99, last.h)
      this.water = last.w
      this.aim = angleOf(last.f, AIMS)
    }
  }

  step(ctx: Ctx, t: number, dt: number, input: Input) {
    const w = ctx.world()
    if (w.downs[this.seat] !== this.k) {
      this.k = w.downs[this.seat]
      this.p = { ...ctx.match.map.spawns[w.spawn[this.seat]] }
      this.wet = 0
      this.water = 100
      this.empty = false
      this.by = -1
    }
    const live = isUp(w, this.seat, t) && t < ctx.match.dur
    const go = live ? input.go : null
    this.a = go ? dirOf(Math.atan2(go.y, go.x)) : -1
    if (input.aim !== null) this.aim = input.aim
    else if (this.a >= 0) this.aim = angleOf(this.a)
    if (this.empty && this.water >= 12) this.empty = false
    this.firing = live && input.fire && !this.empty
    const v = RUN * this.pace * (this.firing ? FIRING : 1)
    if (this.a >= 0) this.p = ctx.match.map.walk(this.p, (Math.cos(angleOf(this.a)) * v * dt) / 1000, (Math.sin(angleOf(this.a)) * v * dt) / 1000)
    this.filling = false
    if (live) {
      if (this.firing) {
        this.water = Math.max(0, this.water - (COST * dt) / DROP_MS)
        if (!this.water) this.empty = true
      } else if (this.water < 100 && ctx.match.map.nearWater(this.p)) {
        this.filling = true
        this.water = Math.min(100, this.water + (100 * dt) / REFILL_MS)
      }
      if (t - this.lastHit > DRY_WAIT && this.wet < 100) this.wet = Math.max(0, this.wet - (DRY_RATE * dt) / 1000)
      ctx.match.map.spots.forEach((q, i) => {
        if (dist(q, this.p) > SPOT_R || t - this.told.n < 150) return
        const kind = itemAt(ctx.match, w, i, t)
        if (!kind || (kind === 'balloon' && w.balloons[this.seat] > 1)) return
        this.told.n = t
        ctx.emit({ s: this.seat, t, k: this.k, e: 'n', i })
      })
      for (const h of w.shots) {
        if (t < h.t1 || t > h.t1 + 1_500 || this.splashed.has(h.id)) continue
        this.splashed.add(h.id)
        const d = dist(h, this.p)
        if (d < SPLASH_R && foes(ctx.match, h.s, this.seat)) this.soak(ctx, t, h.s, BALLOON_WET * (1 - (d / SPLASH_R) * 0.5), { x: ((this.p.x - h.x) / (d || 1)) * BLAST, y: ((this.p.y - h.y) / (d || 1)) * BLAST })
      }
    }
    this.report(ctx, t, v)
  }

  /** Bị dính nước; trả false nếu lúc này không ướt được */
  soak(ctx: Ctx, t: number, by: number, amount: number, push?: Pt): boolean {
    const w = ctx.world()
    if (w.downs[this.seat] !== this.k || !isUp(w, this.seat, t) || isSafe(w, this.seat, t) || t >= ctx.match.dur) return false
    this.wet = Math.min(100, this.wet + amount * (w.coat[this.seat] > t ? 0.5 : 1))
    this.lastHit = t
    if (push) this.p = ctx.match.map.walk(this.p, push.x, push.y)
    this.by = by
    if (this.wet >= 100 && t - this.told.u > 400) {
      this.told.u = t
      ctx.emit({ s: this.seat, t, k: this.k, e: 'u', by: this.by, i: this.farSpawn(ctx, t), x: r2(this.p.x), y: r2(this.p.y) })
    }
    return true
  }

  /** Trúng một giọt nước: của đối thủ thì ướt và bị đẩy lùi, của đồng đội thì được tiếp nước */
  splat(ctx: Ctx, t: number, d: Drop): boolean {
    if (foes(ctx.match, d.s, this.seat)) return this.soak(ctx, t, d.s, WET, { x: (d.vx / DROP_SPEED) * PUSH, y: (d.vy / DROP_SPEED) * PUSH })
    this.water = Math.min(100, this.water + GIFT)
    this.gifted = t
    return false
  }

  /** Thả cảm xúc, lúc đang thay áo vẫn được */
  cheer(ctx: Ctx, t: number, i: number): boolean {
    if (t < 0 || t >= ctx.match.dur || t - this.told.m < MOOD_GAP + 50) return false
    this.told.m = t
    ctx.emit({ s: this.seat, t, k: this.k, e: 'm', i })
    return true
  }

  /** Mặc áo mới ở chỗ xa đối thủ nhất */
  private farSpawn(ctx: Ctx, t: number): number {
    const w = ctx.world()
    const others = ctx.match.players.filter((p) => foes(ctx.match, p, this.seat) && isUp(w, p, t)).map((p) => ctx.pos(p))
    const room = ctx.match.map.spawns.map((q) => Math.min(9, ...others.map((o) => dist(o, q))) + dist(q, this.p) * 0.05)
    return room.indexOf(Math.max(...room))
  }

  throwAt(ctx: Ctx, t: number, u: Pt): boolean {
    const w = ctx.world()
    if (w.downs[this.seat] !== this.k || !isUp(w, this.seat, t) || !w.balloons[this.seat] || t >= ctx.match.dur) return false
    const d = Math.max(0.01, dist(this.p, u))
    const k = Math.min(1, THROW_R / d)
    ctx.emit({ s: this.seat, t, k: this.k, e: 'q', x: r2(this.p.x), y: r2(this.p.y), u: r2(this.p.x + (u.x - this.p.x) * k), v: r2(this.p.y + (u.y - this.p.y) * k) })
    return true
  }

  private report(ctx: Ctx, t: number, v: number) {
    const f = dirOf(this.aim, AIMS)
    const g = this.firing ? 1 : 0
    const old = this.sent
    if (old && old.k === this.k) {
      const age = t - old.t
      if (age < GAP) return
      const q = predict(ctx.match.map, old, t)
      const off = dist(q, this.p)
      const swing = Math.min((f - old.f + AIMS) % AIMS, (old.f - f + AIMS) % AIMS)
      const still = this.a < 0 && !g
      const same =
        old.a === this.a && old.g === g && off < (this.a < 0 ? 0.04 : 0.25) &&
        (g ? swing < 1 : swing < 4 || age < 300) &&
        (Math.abs(old.h - this.wet) < 9 || age < 250) &&
        ((this.a < 0 || old.v === r2(v)) && (still || age < HEARTBEAT)) &&
        (Math.abs(old.h - this.wet) + Math.abs(old.w - this.water) < 1 || age < HEARTBEAT)
      if (same) return
    }
    this.sent = { x: r2(this.p.x), y: r2(this.p.y), a: this.a, v: r2(v), f, g, h: Math.round(this.wet), w: Math.round(this.water), k: this.k, t: Math.floor(t) }
    ctx.send(this.seat, this.sent)
  }
}

// ---------------------------------------------------------------- tia nước

export interface Drop {
  s: number
  x: number
  y: number
  vx: number
  vy: number
  d: number // đã bay bao xa
}
export interface Splash {
  x: number
  y: number
  t: number
  hit: number // ghế bị trúng, -1 = trúng tường hoặc rơi xuống đất
}
export interface Shooter {
  s: number
  p: Pt
  aim: number
}
export interface Body {
  s: number
  p: Pt
  /** Đang cần tiếp nước: tia nước của đồng đội không bay xuyên qua nữa */
  thirsty?: boolean
}

export class Spray {
  drops: Drop[] = []
  splashes: Splash[] = []
  private due = new Map<number, number>()
  private n = 0

  /** bodies: những người có thể trúng nước; onHit trả false thì giọt nước coi như trúng người miễn nhiễm */
  step(m: Match, t: number, dt: number, shooters: Shooter[], bodies: Body[], onHit: (drop: Drop, seat: number) => void) {
    for (const h of shooters) {
      let next = Math.max(this.due.get(h.s) ?? 0, t - dt)
      while (next < t) {
        // hơi toè cho giống nước thật
        const j = Math.sin(++this.n * 12.9898) * 0.075
        const c = Math.cos(h.aim + j)
        const s = Math.sin(h.aim + j)
        const late = ((t - next) / 1000) * DROP_SPEED
        this.drops.push({ s: h.s, x: h.p.x, y: h.p.y, vx: c * DROP_SPEED, vy: s * DROP_SPEED, d: 0 })
        this.move(m, this.drops[this.drops.length - 1], late, t, bodies, onHit)
        next += DROP_MS
      }
      this.due.set(h.s, next)
    }
    const old = this.drops.length
    for (let i = 0; i < old; i++) this.move(m, this.drops[i], (DROP_SPEED * dt) / 1000, t, bodies, onHit)
    this.drops = this.drops.filter((q) => q.d < RANGE)
    while (this.splashes.length && (t - this.splashes[0].t > 350 || this.splashes.length > 90)) this.splashes.shift()
  }

  private move(m: Match, q: Drop, far: number, t: number, bodies: Body[], onHit: (drop: Drop, seat: number) => void) {
    const n = Math.max(1, Math.ceil(far / 0.2))
    for (let i = 0; i < n && q.d < RANGE; i++) {
      q.x += (q.vx / DROP_SPEED) * (far / n)
      q.y += (q.vy / DROP_SPEED) * (far / n)
      q.d += far / n
      const b = bodies.find((o) => o.s !== q.s && (o.thirsty || foes(m, q.s, o.s)) && dist(o.p, q) < HIT_R)
      if (b) onHit(q, b.s)
      if (b || q.d >= RANGE || m.map.stops(q.x, q.y)) {
        this.splashes.push({ x: q.x, y: q.y, t, hit: b ? b.s : -1 })
        q.d = RANGE
      }
    }
  }
}

/** Người đứng trong bụi mà không bắn, không ở sát mình thì mình không thấy */
export function hiddenFrom(map: Field, eye: Pt | null, q: Pt, firing: boolean): boolean {
  const b = map.bushAt(q)
  if (b < 0 || firing || !eye) return false
  return map.bushAt(eye) !== b && dist(eye, q) > 2.3
}
