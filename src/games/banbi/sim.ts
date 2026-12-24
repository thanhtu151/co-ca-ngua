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

/** Ba cách bắn: lăn sát đất, ném bổng vừa, thả bổng cao. c, s là phần lực đi ngang và phần hất lên */
export const ROLL_SHOT = 0
export const THROW = 1
export const LOB = 2
export const KINDS = [{ c: 1, s: 0 }, { c: 0.94, s: 0.34 }, { c: 0.62, s: 0.785 }]
const GRAVITY = 260
const HOP = 0.32 // chạm đất nảy lên bao nhiêu
const HOP_MIN = 14

/** Ba lỗ của kiểu chơi bắn lỗ: [x, y] theo thứ tự phải vào */
export const HOLES = [36, 66, 66, 46, 38, 22]
export const HOLE_R = 4.6
const HOLE_V = 62 // lăn nhanh hơn mức này thì vọt qua miệng lỗ
const HOLE_DROP = 95 // rơi từ trên xuống thì dễ lọt hơn
const HOLE_DRAG = 200
/** Hit.b khi không phải chạm bi */
export const WALL_HIT = -1
export const LAND = -2
export const SINK = -3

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
  z: number // cao cách mặt đất, 0 là nằm trên đất
  vx: number
  vy: number
  vz: number
  hole: number // đang nằm trong lỗ nào, -1 là không
  r: number
  m: number
  roll: number // quãng đường đã lăn, chỉ để vẽ
}
export interface Hit {
  step: number
  a: number
  b: number // hoặc WALL_HIT, LAND, SINK
  x: number
  y: number
  v: number
}

export const inRing = (x: number, y: number) => (x - RING.x) * (x - RING.x) + (y - RING.y) * (y - RING.y) <= RING.r * RING.r

/** ring: [x, y, loại, ...]; sh: [x, y] của từng ghế, x < 0 là bi còn trên tay; rocks: [x, y, số lượt còn lại, ...] */
export function makeBalls(ring: number[], sh: number[], rocks: number[] = []): Ball[] {
  const out: Ball[] = []
  for (let i = 0; i < ring.length; i += 3)
    out.push({ id: i / 3, x: ring[i], y: ring[i + 1], z: 0, vx: 0, vy: 0, vz: 0, hole: -1, r: radiusOf(ring[i + 2]), m: massOf(ring[i + 2]), roll: 0 })
  for (let p = 0; p * 2 < sh.length; p++)
    if (sh[p * 2] >= 0) out.push({ id: shooterId(p), x: sh[p * 2], y: sh[p * 2 + 1], z: 0, vx: 0, vy: 0, vz: 0, hole: -1, r: SHOOTER_R, m: SHOOTER_M, roll: 0 })
  for (let i = 0; i < rocks.length; i += 3) out.push({ id: 200 + i / 3, x: rocks[i], y: rocks[i + 1], z: 0, vx: 0, vy: 0, vz: 0, hole: -1, r: ROCK_R, m: ROCK_M, roll: 0 })
  return out
}

const still = (b: Ball) => b.vx === 0 && b.vy === 0 && b.vz === 0 && b.z === 0

export class Sim {
  balls: Ball[]
  hits: Hit[] = []
  step = 0
  done = false
  private holes: number[]
  /** (vx, vy) là lực kéo; kind chia lực đó ra đi ngang và hất lên */
  constructor(balls: Ball[], shooter: number, vx: number, vy: number, kind = ROLL_SHOT, holes: number[] = []) {
    this.balls = balls
    this.holes = holes
    const b = balls.find((x) => x.id === shooter)
    if (b) {
      b.vx = vx * KINDS[kind].c
      b.vy = vy * KINDS[kind].c
      b.vz = Math.sqrt(vx * vx + vy * vy) * KINDS[kind].s
    }
  }

  tick() {
    if (this.done) return
    this.step++
    const bs = this.balls
    for (const b of bs) {
      if (still(b)) continue
      if (b.z > 0 || b.vz !== 0) this.fly(b)
      else this.slide(b)
      if (b.x < b.r) this.wall(b, b.r - b.x, 0)
      else if (b.x > W - b.r) this.wall(b, W - b.r - b.x, 0)
      if (b.y < b.r) this.wall(b, 0, b.r - b.y)
      else if (b.y > H - b.r) this.wall(b, 0, H - b.r - b.y)
    }
    for (let i = 0; i < bs.length; i++)
      for (let j = i + 1; j < bs.length; j++) {
        const a = bs[i]
        const b = bs[j]
        if (a.hole >= 0 || b.hole >= 0 || (still(a) && still(b))) continue
        const dx = b.x - a.x
        const dy = b.y - a.y
        const dz = b.z - a.z
        const reach = a.r + b.r
        const d2 = dx * dx + dy * dy + dz * dz
        if (d2 >= reach * reach || d2 === 0) continue
        const d = Math.sqrt(d2)
        const nx = dx / d
        const ny = dy / d
        const nz = dz / d
        const lap = (reach - d) / (a.m + b.m)
        a.x -= nx * lap * b.m
        a.y -= ny * lap * b.m
        a.z -= nz * lap * b.m
        b.x += nx * lap * a.m
        b.y += ny * lap * a.m
        b.z += nz * lap * a.m
        const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny + (a.vz - b.vz) * nz
        if (closing > 0) {
          const k = ((1 + BOUNCE) * closing) / (a.m + b.m)
          a.vx -= k * b.m * nx
          a.vy -= k * b.m * ny
          a.vz -= k * b.m * nz
          b.vx += k * a.m * nx
          b.vy += k * a.m * ny
          b.vz += k * a.m * nz
          this.hits.push({ step: this.step, a: a.id, b: b.id, x: a.x + nx * a.r, y: a.y + ny * a.r, v: closing })
        }
        for (const c of [a, b])
          if (isRock(c.id)) c.z = c.vz = 0
          else if (c.z <= 0) {
            // bị đè xuống đất thì đất đỡ lại
            c.z = 0
            if (c.vz < 0) c.vz = 0
          }
      }
    this.done = this.step >= MAX_STEPS || bs.every(still)
  }
  private slide(b: Ball) {
    const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy)
    const h = this.over(b)
    if (h >= 0 && v < HOLE_V) return this.sink(b, h, v)
    const left = v - (ROLL + DRAG * v + (h >= 0 ? HOLE_DRAG : 0)) * DT
    if (left <= 0) {
      b.vx = b.vy = 0
      return
    }
    b.vx *= left / v
    b.vy *= left / v
    b.x += b.vx * DT
    b.y += b.vy * DT
    b.roll += left * DT
  }
  private fly(b: Ball) {
    b.x += b.vx * DT
    b.y += b.vy * DT
    b.z += b.vz * DT
    b.vz -= GRAVITY * DT
    const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy)
    b.roll += v * DT
    if (b.z > 0 || b.vz > 0) return
    const down = -b.vz
    b.z = 0
    const h = this.over(b)
    if (h >= 0 && v < HOLE_DROP) return this.sink(b, h, down)
    // rơi càng dốc thì đất ăn càng nhiều đà
    const keep = 0.95 - (0.9 * down) / (v + down)
    b.vx *= keep
    b.vy *= keep
    b.vz = down > HOP_MIN ? down * HOP : 0
    this.hits.push({ step: this.step, a: b.id, b: LAND, x: b.x, y: b.y, v: down })
  }
  /** Tâm bi đang ở trên miệng lỗ nào */
  private over(b: Ball) {
    for (let i = 0; i < this.holes.length; i += 2) {
      const dx = b.x - this.holes[i]
      const dy = b.y - this.holes[i + 1]
      if (dx * dx + dy * dy < HOLE_R * HOLE_R) return i / 2
    }
    return -1
  }
  private sink(b: Ball, h: number, v: number) {
    b.vx = b.vy = b.vz = b.z = 0
    b.hole = h
    this.hits.push({ step: this.step, a: b.id, b: SINK, x: b.x, y: b.y, v })
  }
  private wall(b: Ball, px: number, py: number) {
    const v = px ? Math.abs(b.vx) : Math.abs(b.vy)
    b.x += px
    b.y += py
    if (px) b.vx *= -WALL
    else b.vy *= -WALL
    this.hits.push({ step: this.step, a: b.id, b: WALL_HIT, x: b.x, y: b.y, v })
  }
  run() {
    while (!this.done) this.tick()
    return this
  }
}

export interface Path {
  dots: [number, number, number][] // [x, y, cao], cách đều nhau
  end: [number, number, number]
  ball: Ball | null // viên chạm đầu tiên, đang ở chỗ cũ
}
/** Đường ngắm: bay hoặc lăn thử cho tới khi chạm viên đầu tiên, chạm bờ, lọt lỗ hoặc quá max. Không cho thấy hết để còn phải ước lượng */
export function trace(balls: Ball[], shooter: number, vx: number, vy: number, kind: number, holes: number[], max: number, gap = 3.4): Path {
  const copy = balls.map((b) => ({ ...b }))
  const me = copy.find((b) => b.id === shooter)
  const dots: Path['dots'] = []
  if (!me) return { dots, end: [0, 0, 0], ball: null }
  const sim = new Sim(copy, shooter, vx, vy, kind, holes)
  let next = me.r + 2.5
  let end: Path['end'] = [me.x, me.y, me.z]
  while (!sim.done) {
    const n = sim.hits.length
    const before: Path['end'] = [me.x, me.y, me.z]
    sim.tick()
    for (const h of sim.hits.slice(n)) {
      if (h.b === LAND) continue
      const id = h.a === shooter ? h.b : h.a
      return { dots, end: before, ball: balls.find((b) => b.id === id) ?? null }
    }
    end = [me.x, me.y, me.z]
    if (me.roll >= next) {
      next += gap
      dots.push(end)
    }
    if (me.roll > max) break
  }
  return { dots, end, ball: null }
}
