// Di chuyển, nhảy và đánh cầu. Mỗi máy tự chạy nhân vật của mình (máy điều khiển chạy thêm ghế máy và ghế
// mất kết nối), rồi chỉ gửi tin khi đổi hướng, nhảy hay vung vợt; máy khác tự đoán đoạn ở giữa.
import { FULL_POWER, HALF, NET, SERVE_MS, SERVE_WAIT, SHOT, along, fly, sideOf, spawnX, type Ev, type Flight, type Fun, type Match, type World } from './world'

/** Tin di chuyển: a = hướng (-1, 0, 1), j = lúc nhảy, w = lúc vung vợt (-1 = không), h = 1 đánh mạnh, k = pha cầu */
export interface MoveMsg {
  x: number
  a: number
  j: number
  w: number
  h: number
  t: number
  k: number
}
export type NewEv = Omit<Ev, 'id'>
export type NewFun = Omit<Fun, 'id'>
/** Nhật ký chung của trận: cú đánh hoặc tương tác */
export type ArenaEv = NewEv | NewFun

const RUN = 4.3
/** Một mình chống hai thì nhanh chân hơn */
const RUN_ALONE = 5.1
const JUMP_V = 4.5
const JUMP_G = 13
export const JUMP_MS = Math.round(((2 * JUMP_V) / JUMP_G) * 1000)
/** Tầm với của vợt quanh vai */
export const REACH = 1.25
const SHOULDER = 1.35
/** Vung sớm chừng này vẫn chạm được cầu, nhưng quá RUSH thì cầu dễ bay lệch */
const ARM_MS = 200
const RUSH_MS = 90
const SWING_MS = 420
const SEND_GAP = 70
const HEARTBEAT = 1_000
const r2 = (x: number) => Math.round(x * 100) / 100

export const speedOf = (m: Match, seat: number) => {
  const mine = m.players.filter((p) => m.team[p] === m.team[seat]).length
  return mine < m.players.length - mine ? RUN_ALONE : RUN
}
export const jumpZ = (j: number, t: number) => {
  const s = (t - j) / 1000
  return j < 0 || s <= 0 || t >= j + JUMP_MS ? 0 : JUMP_V * s - (JUMP_G * s * s) / 2
}
export function bound(m: Match, seat: number, x: number): number {
  const side = sideOf(m.team[seat])
  return side * Math.min(HALF + 0.9, Math.max(0.4, x * side))
}
/** Vị trí của người ở máy khác lúc t, đoán từ tin gần nhất */
export function predict(m: Match, seat: number, msg: MoveMsg, t: number): number {
  return bound(m, seat, msg.x + (msg.a * speedOf(m, seat) * Math.min(HEARTBEAT * 1.6, Math.max(0, t - msg.t))) / 1000)
}
/** Khoảng cách từ vai tới cầu */
export function gap(m: Match, seat: number, x: number, z: number, c: { x: number; y: number }): number {
  const dx = c.x - (x - sideOf(m.team[seat]) * 0.25)
  const dy = c.y - (z + SHOULDER)
  return Math.sqrt(dx * dx + dy * dy)
}

// ---------------------------------------------------------------- chọn lực đánh

/** Kiểu đánh theo nút bấm, độ cao của cầu và đang nhảy hay không */
export function pick(strong: boolean, air: boolean, y: number): number {
  if (!strong) return y >= 1.6 ? SHOT.drop : SHOT.net
  if (air && y >= 2.1) return SHOT.smash
  return y >= 1.9 ? SHOT.clear : y >= 1.2 ? SHOT.drive : SHOT.lob
}

/** Vận tốc để cầu rơi ở x = to khi đánh từ (x, y) với góc ang; đánh từ trái sang phải */
function push(x: number, y: number, ang: number, to: number): { u: number; v: number } | null {
  const c = Math.cos(ang)
  const s = Math.sin(ang)
  let lo = 0.5
  let hi = 45
  if (fly(x, y, c * hi, s * hi, true).land < to) return null
  for (let i = 0; i < 13; i++) {
    const m = (lo + hi) / 2
    if (fly(x, y, c * m, s * m, true).land < to) lo = m
    else hi = m
  }
  return { u: c * hi, v: s * hi }
}
/** Cầu qua lưới cao hơn mép lưới bao nhiêu */
function over(x: number, y: number, u: number, v: number): number {
  const p = fly(x, y, u, v, true)
  const i = p.xs.findIndex((q) => q >= 0)
  return i < 0 ? -9 : p.ys[i] - NET
}

/** Tính vận tốc cho cú đánh. off: lệch chỗ rơi (m). Trả vận tốc theo chiều sân thật. */
export function shoot(shot: number, x: number, y: number, side: number, off: number): { u: number; v: number } {
  const x0 = -Math.abs(x) || -0.01
  const deg = Math.PI / 180
  let best: { u: number; v: number } | null = null
  const first = (from: number, to: number, step: number, target: number, clear: number) => {
    for (let a = from; a <= to; a += step) {
      const r = push(x0, y, a * deg, target)
      if (r && over(x0, y, r.u, r.v) >= clear) return r
    }
    return null
  }
  if (shot === SHOT.smash || shot === SHOT.fire) {
    // giữ nguyên lực, tìm góc cắm xuống sâu nhất mà vẫn qua lưới
    const speed = shot === SHOT.fire ? 29 : 21
    const want = 2.6 - x0 * 0.3 + off
    for (let a = -60; a <= 25 && !best; a += 1) {
      const u = Math.cos(a * deg) * speed
      const v = Math.sin(a * deg) * speed
      if (over(x0, y, u, v) >= 0.08 && fly(x0, y, u, v, true).land >= want) best = { u, v }
    }
  } else if (shot === SHOT.drop) best = first(-20, 75, 5, 1.25 + off * 0.5, 0.1)
  else if (shot === SHOT.net) best = first(35, 80, 5, 0.95 + off * 0.5, 0.12)
  else if (shot === SHOT.short) best = first(20, 75, 5, 1.9 + off * 0.5, 0.12)
  else if (shot === SHOT.drive) best = first(4, 60, 4, 4.1 + off, 0.15)
  else {
    // đứng càng sâu càng phải đánh bổng vừa thôi, không thì cầu lên quá cao
    const base = shot === SHOT.clear ? 56 + x0 * 5 : 66 + x0 * 6
    best = first(base, 84, 4, 4.5 + off, 0.3)
  }
  best ??= first(20, 84, 4, 3.6, 0.1) ?? { u: 6, v: 12 }
  return { u: r2(best.u) * -side, v: r2(best.v) }
}

export interface Ctx {
  match: Match
  world(): World
  emit(e: NewEv): void
  send(seat: number, m: MoveMsg): void
  pos(seat: number): number
}

export class Pilot {
  seat: number
  x: number
  k: number
  a = 0
  /** Lúc nhảy, -1 = đứng đất */
  j = -1
  /** Lúc vung vợt, -1 = không */
  w = -1
  strong = true
  /** Lần bấm này đã trúng cầu chưa */
  private spent = true
  private sent: MoveMsg | null = null
  private hit = ''

  constructor(seat: number, x: number, k: number) {
    this.seat = seat
    this.x = x
    this.k = k
  }
  z(t: number) {
    return jumpZ(this.j, t)
  }

  step(ctx: Ctx, t: number, dt: number, want: number, rnd: () => number) {
    const m = ctx.match
    const w = ctx.world()
    if (w.k !== this.k) {
      this.k = w.k
      this.x = spawnX(m, w.k, w.server, this.seat)
      this.j = -1
      this.w = -1
      this.spent = true
    }
    const live = t >= 0 && w.over < 0
    this.a = live ? Math.sign(want) : 0
    if (this.a) {
      const to = bound(m, this.seat, this.x + (this.a * speedOf(m, this.seat) * dt) / 1000)
      if (to === this.x) this.a = 0
      this.x = to
    }
    if (this.j >= 0 && t >= this.j + JUMP_MS) this.j = -1
    if (this.w >= 0 && t >= this.w + SWING_MS) this.w = -1
    if (live) {
      if (!w.n && w.server === this.seat && t >= w.start + SERVE_MS) this.serve(ctx, w, t, rnd() < 0.7, rnd)
      else if (this.w >= 0 && !this.spent && t <= this.w + ARM_MS) this.strike(ctx, w, t, rnd)
    }
    this.report(ctx, t)
  }

  jump(w: World, t: number): boolean {
    if (this.j >= 0 || t < 0 || w.over >= 0) return false
    this.j = t
    return true
  }

  /** Vung vợt; người giao thì phát cầu luôn */
  swing(ctx: Ctx, t: number, strong: boolean, rnd: () => number): boolean {
    const w = ctx.world()
    if (this.w >= 0 || t < 0 || w.over >= 0) return false
    if (!w.n && w.server === this.seat) return this.serve(ctx, w, t, strong, rnd)
    this.w = t
    this.strong = strong
    this.spent = false
    this.strike(ctx, w, t, rnd)
    return true
  }

  private serve(ctx: Ctx, w: World, t: number, strong: boolean, rnd: () => number): boolean {
    if (t < w.start + SERVE_WAIT || this.hit === w.k + ':0' || w.k !== this.k) return false
    const side = sideOf(ctx.match.team[this.seat])
    this.w = t
    this.strong = false // vung từ dưới lên
    this.spent = true
    this.send(ctx, w.k, 0, t, bound(ctx.match, this.seat, this.x - side * 0.4), 0.95, strong ? SHOT.high : SHOT.short, (rnd() - 0.5) * 0.7, 0)
    return true
  }

  /** Cầu đang bay sang sân mình */
  incoming(m: Match, w: World, t: number): Flight | null {
    const f = w.flight
    return f && !w.done && m.team[f.e.s] !== m.team[this.seat] && t >= f.t0 + 60 && t < f.end && f.path.net < 0 ? f : null
  }

  private strike(ctx: Ctx, w: World, t: number, rnd: () => number) {
    const m = ctx.match
    const f = this.incoming(m, w, t)
    if (!f || this.hit === w.k + ':' + w.n) return
    const side = sideOf(m.team[this.seat])
    const c = along(f.path, t - f.t0)
    if (c.x * side < 0.03 || c.y < 0.08) return
    const z = this.z(t)
    const d = gap(m, this.seat, this.x, z, c)
    if (d > REACH) return
    this.spent = true
    const rush = t - this.w > RUSH_MS
    const good = !rush && d <= 0.95
    let shot = pick(this.strong, z > 0.12, c.y)
    if (shot === SHOT.smash && w.power[this.seat] >= FULL_POWER) shot = SHOT.fire
    this.send(ctx, w.k, w.n, t, c.x, c.y, shot, (rnd() - 0.5) * (rush ? 2 : good ? 0.7 : 1.1), good ? 1 : 0)
  }

  private send(ctx: Ctx, k: number, n: number, t: number, x: number, y: number, shot: number, off: number, q: number) {
    this.hit = k + ':' + n
    const { u, v } = shoot(shot, x, y, sideOf(ctx.match.team[this.seat]), off)
    ctx.emit({ s: this.seat, t: Math.floor(t), k, n, x: r2(x), y: r2(y), u, v, c: shot, q })
  }

  private report(ctx: Ctx, t: number) {
    const o = this.sent
    if (o && o.k === this.k) {
      const same = o.a === this.a && o.j === Math.floor(this.j) && o.w === Math.floor(this.w)
      if (t - o.t < SEND_GAP) return
      const off = Math.abs(predict(ctx.match, this.seat, o, t) - this.x)
      if (same && off < 0.12 && (!this.a || t - o.t < HEARTBEAT)) return
    }
    this.sent = { x: r2(this.x), a: this.a, j: Math.floor(this.j), w: Math.floor(this.w), h: this.strong ? 1 : 0, t: Math.floor(t), k: this.k }
    ctx.send(this.seat, this.sent)
  }
}

// ---------------------------------------------------------------- máy (bot)

interface Skill {
  react: number // ms
  miss: number
  missSmash: number
  jump: number // tỉ lệ chọn nhảy đập
  jitter: number // ms lệch lúc bấm
  smart: number // tỉ lệ đánh vào chỗ trống, biết bỏ cầu ra ngoài
}
const SKILLS: Skill[] = [
  { react: 520, miss: 0.2, missSmash: 0.65, jump: 0.2, jitter: 130, smart: 0.35 },
  { react: 390, miss: 0.1, missSmash: 0.45, jump: 0.4, jitter: 90, smart: 0.65 },
  { react: 270, miss: 0.04, missSmash: 0.25, jump: 0.65, jitter: 50, smart: 0.9 },
]
interface Plan {
  x: number
  t: number
  jump: boolean
}

/** Máy chơi: nhìn đường cầu sau một nhịp phản xạ, chọn chỗ đón rồi canh giờ vung vợt */
export class Brain {
  private rnd: () => number
  private key = ''
  private seen = 0
  private plan: Plan | null = null
  private pressAt = 0
  private strong = true
  private left = false // bỏ cầu này
  private serveAt = 0
  private rest = 2.7
  constructor(rnd: () => number) {
    this.rnd = rnd
  }

  step(ctx: Ctx, me: Pilot, t: number, dt: number) {
    const m = ctx.match
    const w = ctx.world()
    const sk = SKILLS[m.level] ?? SKILLS[1]
    const side = sideOf(m.team[me.seat])
    const key = w.k + ':' + w.n
    if (key !== this.key) {
      this.key = key
      this.plan = null
      this.left = false
      this.seen = t + sk.react * (0.8 + this.rnd() * 0.5)
      this.serveAt = w.start + SERVE_WAIT + 900 + this.rnd() * 1_600
      this.rest = this.base(m, me.seat)
    }
    let goal = side * this.rest
    if (!w.n) {
      goal = me.x
      if (w.server === me.seat && t >= this.serveAt) me.swing(ctx, t, this.rnd() < 0.65, this.rnd)
    } else if (me.incoming(m, w, t) && t >= this.seen && !this.left) {
      const f = w.flight!
      if (!this.plan) this.think(ctx, me, f, t, sk)
      const p = this.plan as Plan | null
      if (p) {
        goal = p.x
        if (p.jump && t >= p.t - 330 && Math.abs(p.x - me.x) < 0.7) {
          me.jump(w, t)
          p.jump = false
        }
        if (t >= this.pressAt && me.w < 0 && gap(m, me.seat, me.x, me.z(t), along(f.path, t - f.t0)) < REACH) me.swing(ctx, t, this.strong, this.rnd)
      }
    }
    me.step(ctx, t, dt, Math.abs(goal - me.x) < 0.09 ? 0 : goal - me.x, this.rnd)
  }

  private base(m: Match, seat: number): number {
    const mates = m.players.filter((p) => m.team[p] === m.team[seat])
    return (mates.length < 2 ? 2.8 : mates[0] === seat ? 1.8 : 3.9) + (this.rnd() - 0.5) * 0.5
  }

  private think(ctx: Ctx, me: Pilot, f: Flight, t: number, sk: Skill) {
    const m = ctx.match
    const side = sideOf(m.team[me.seat])
    if (Math.abs(f.path.land) > HALF + 0.2 && this.rnd() < sk.smart) {
      this.left = true
      return
    }
    // đánh đôi: ai gần chỗ cầu tới hơn thì người đó đỡ
    const mate = m.players.find((p) => p !== me.seat && m.team[p] === m.team[me.seat])
    if (mate !== undefined) {
      const mid = along(f.path, f.path.ms - 350).x
      const mine = Math.abs(me.x - mid)
      const his = Math.abs(ctx.pos(mate) - mid)
      if (his < mine || (his === mine && mate < me.seat)) {
        this.left = true
        return
      }
    }
    const v = speedOf(m, me.seat)
    const spots: (Plan & { y: number })[] = []
    for (let at = Math.max(t, f.t0 + 80); at < f.end; at += 24) {
      const c = along(f.path, at - f.t0)
      if (c.x * side < 0.15 || c.y < 0.25 || c.y > 3.1) continue
      const x = bound(m, me.seat, c.x + side * 0.4)
      if (Math.abs(x - me.x) / v > (at - t) / 1000 + 0.12) continue
      spots.push({ x, t: at, jump: c.y > 2.35, y: c.y })
    }
    const wantJump = this.rnd() < sk.jump
    const p =
      (wantJump && spots.find((s) => s.jump && s.y < 2.95 && s.t - t > 340)) ||
      spots.find((s) => !s.jump && s.y > 1.9) ||
      spots.find((s) => !s.jump) ||
      null
    // không kịp thì vẫn cố chạy tới chỗ cầu rơi
    this.plan = p ? { x: p.x, t: p.t, jump: p.jump } : { x: bound(m, me.seat, f.path.land + side * 0.3), t: f.end, jump: false }
    const smash = f.e.c === SHOT.smash || f.e.c === SHOT.fire
    const slip = this.rnd() < (smash ? sk.missSmash : sk.miss)
    this.pressAt = slip ? f.end + 1 : (p ? p.t : t) + (this.rnd() - 0.3) * sk.jitter
    // đối thủ đứng sâu thì bỏ nhỏ, đứng gần lưới thì đánh sâu
    const foes = m.players.filter((q) => m.team[q] !== m.team[me.seat]).map((q) => Math.abs(ctx.pos(q)))
    const deep = foes.reduce((a, b) => a + b, 0) / (foes.length || 1)
    this.strong = p?.jump ? this.rnd() < 0.88 : this.rnd() < sk.smart ? deep < 3.1 : this.rnd() < 0.65
  }
}
