// Vật lý bi: bước cố định, chỉ dùng + - * / và căn bậc hai nên mọi máy tính ra cùng một đường lăn.
export const W = 100
export const H = 108
/** Vòng tròn vẽ trên đất */
export const RING = { x: 50, y: 42, r: 27 }
/** Vạch bắn */
export const LINE = 92
export const LINE_MIN = 10
export const LINE_MAX = 90

/** Bi thường mang số 0–5 (chỉ khác màu), rồi tới hai loại đặc biệt */
export const CAT = 6
export const STEEL = 7
export const VALUE = [1, 1, 1, 1, 1, 1, 3, 2]
export const SHOOTER_R = 3.3
export const radiusOf = (kind: number) => (kind === STEEL ? 2.9 : 2.6)
const massOf = (kind: number) => (kind === STEEL ? 2.2 : 1)
const SHOOTER_M = 1.5

export const VMAX = 130
export const VMIN = 18
export const HZ = 120
const DT = 1 / HZ
const ROLL = 58 // đất hãm đều
const DRAG = 0.35 // hãm thêm khi lăn nhanh
const BOUNCE = 0.84
const WALL = 0.5
const MAX_STEPS = HZ * 8

/** Viên sỏi người chờ lượt thả ra chặn đường: nặng như đá tảng nên không nhúc nhích */
export const ROCK_R = 3
const ROCK_M = 1e6
export const isRock = (id: number) => id >= 200
export const isBoss = (id: number) => id >= 100 && id < 200

/** id của bi cái ghế p; bi trong vòng có id là thứ tự trong danh sách */
export const shooterId = (p: number) => 100 + p

export interface Ball {
  id: number
  x: number
  y: number
  vx: number
  vy: number
  r: number
  m: number
  roll: number // quãng đường đã lăn, chỉ để vẽ
}
export interface Hit {
  step: number
  a: number
  b: number // -1: chạm bờ gạch
  x: number
  y: number
  v: number
}

export const inRing = (x: number, y: number) => (x - RING.x) * (x - RING.x) + (y - RING.y) * (y - RING.y) <= RING.r * RING.r

/** ring: [x, y, loại, ...]; sh: [x, y] của từng ghế, x < 0 là bi còn trên tay; rocks: [x, y, số lượt còn lại, ...] */
export function makeBalls(ring: number[], sh: number[], rocks: number[] = []): Ball[] {
  const out: Ball[] = []
  for (let i = 0; i < ring.length; i += 3)
    out.push({ id: i / 3, x: ring[i], y: ring[i + 1], vx: 0, vy: 0, r: radiusOf(ring[i + 2]), m: massOf(ring[i + 2]), roll: 0 })
  for (let p = 0; p * 2 < sh.length; p++)
    if (sh[p * 2] >= 0) out.push({ id: shooterId(p), x: sh[p * 2], y: sh[p * 2 + 1], vx: 0, vy: 0, r: SHOOTER_R, m: SHOOTER_M, roll: 0 })
  for (let i = 0; i < rocks.length; i += 3) out.push({ id: 200 + i / 3, x: rocks[i], y: rocks[i + 1], vx: 0, vy: 0, r: ROCK_R, m: ROCK_M, roll: 0 })
  return out
}

export class Sim {
  balls: Ball[]
  hits: Hit[] = []
  step = 0
  done = false
  constructor(balls: Ball[], shooter: number, vx: number, vy: number) {
    this.balls = balls
    const b = balls.find((x) => x.id === shooter)
    if (b) {
      b.vx = vx
      b.vy = vy
    }
  }

  tick() {
    if (this.done) return
    this.step++
    const bs = this.balls
    for (const b of bs) {
      if (b.vx === 0 && b.vy === 0) continue
      const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy)
      const left = v - (ROLL + DRAG * v) * DT
      if (left <= 0) {
        b.vx = b.vy = 0
        continue
      }
      b.vx *= left / v
      b.vy *= left / v
      b.x += b.vx * DT
      b.y += b.vy * DT
      b.roll += left * DT
      if (b.x < b.r) this.wall(b, b.r - b.x, 0)
      else if (b.x > W - b.r) this.wall(b, W - b.r - b.x, 0)
      if (b.y < b.r) this.wall(b, 0, b.r - b.y)
      else if (b.y > H - b.r) this.wall(b, 0, H - b.r - b.y)
    }
    for (let i = 0; i < bs.length; i++)
      for (let j = i + 1; j < bs.length; j++) {
        const a = bs[i]
        const b = bs[j]
        if (a.vx === 0 && a.vy === 0 && b.vx === 0 && b.vy === 0) continue
        const dx = b.x - a.x
        const dy = b.y - a.y
        const reach = a.r + b.r
        const d2 = dx * dx + dy * dy
        if (d2 >= reach * reach || d2 === 0) continue
        const d = Math.sqrt(d2)
        const nx = dx / d
        const ny = dy / d
        const lap = (reach - d) / (a.m + b.m)
        a.x -= nx * lap * b.m
        a.y -= ny * lap * b.m
        b.x += nx * lap * a.m
        b.y += ny * lap * a.m
        const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
        if (closing <= 0) continue
        const k = ((1 + BOUNCE) * closing) / (a.m + b.m)
        a.vx -= k * b.m * nx
        a.vy -= k * b.m * ny
        b.vx += k * a.m * nx
        b.vy += k * a.m * ny
        this.hits.push({ step: this.step, a: a.id, b: b.id, x: a.x + nx * a.r, y: a.y + ny * a.r, v: closing })
      }
    this.done = this.step >= MAX_STEPS || bs.every((b) => b.vx === 0 && b.vy === 0)
  }
  private wall(b: Ball, px: number, py: number) {
    const v = px ? Math.abs(b.vx) : Math.abs(b.vy)
    b.x += px
    b.y += py
    if (px) b.vx *= -WALL
    else b.vy *= -WALL
    this.hits.push({ step: this.step, a: b.id, b: -1, x: b.x, y: b.y, v })
  }
  run() {
    while (!this.done) this.tick()
    return this
  }
}

/** Đường ngắm: bi cái đi thẳng tới đâu thì chạm viên đầu tiên (tối đa max) */
export function firstHit(balls: Ball[], shooter: number, dx: number, dy: number, max: number): { d: number; ball: Ball | null } {
  const me = balls.find((b) => b.id === shooter)
  let best = max
  let ball: Ball | null = null
  if (!me) return { d: 0, ball }
  for (const b of balls) {
    if (b === me) continue
    const ox = b.x - me.x
    const oy = b.y - me.y
    const along = ox * dx + oy * dy
    const side = ox * ox + oy * oy - along * along
    const reach = (b.r + me.r) * (b.r + me.r)
    if (along <= 0 || side >= reach) continue
    const d = Math.max(0, along - Math.sqrt(reach - side))
    if (d < best) {
      best = d
      ball = b
    }
  }
  return { d: best, ball }
}
