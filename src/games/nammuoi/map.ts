// Cái xóm của một lượt tìm: sinh ra từ tên trận và số lượt, nên mọi máy tự dựng ra cùng một xóm mà không phải gửi cho nhau.
// Có thêm tầm nhìn (nhà và hàng rào che mắt) và tìm đường cho máy chơi.

export const W = 24
export const H = 18
/** Gốc cây nơi người tìm úp mặt đếm */
export const POST = { x: 12, y: 9 }
export const TRUNK = 0.55
/** Bán kính thân người khi va vào nhà, rào */
export const BODY = 0.3

export interface Pt {
  x: number
  y: number
}
export interface Block extends Pt {
  w: number
  h: number
  type: 'house' | 'hedge' | 'pond'
  look: number
}
/** Món đồ thật trong xóm. kind trùng với dáng người trốn có thể giả làm */
export interface Prop extends Pt {
  kind: number
}
export interface VMap {
  blocks: Block[] // x, y là góc trên bên trái
  props: Prop[]
}

/** Dáng để giả làm: 1..KINDS (0 là người) */
export const KIND_NAMES = ['', 'chum nước', 'bụi chuối', 'đống rơm', 'lồng gà', 'chậu bông']
export const KINDS = KIND_NAMES.length - 1

export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/** Dãy ngẫu nhiên lặp lại được từ một chuỗi */
export function seeded(text: string): () => number {
  let a = 2166136261
  for (const c of text) a = Math.imul(a ^ c.charCodeAt(0), 16777619)
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const YARDS = [[4, 3], [12, 2.6], [20, 3], [3.6, 9], [20.4, 9], [4, 15], [12, 15.4], [20, 15]]
const FENCES = [[8, 5.8], [16, 5.8], [7.6, 12.2], [16.4, 12.2]]

export function makeMap(seed: string): VMap {
  const rnd = seeded(seed)
  const blocks: Block[] = []
  const order = YARDS.map((c) => ({ c, r: rnd() })).sort((a, b) => a.r - b.r)
  order.forEach(({ c }, i) => {
    if (i > 5) return // hai chỗ để làm sân trống
    const pond = i === 5
    const w = pond ? 3 : 3 + rnd() * 0.8
    const h = pond ? 1.9 : 2.4 + rnd() * 0.4
    const x = c[0] + (rnd() - 0.5) * 0.8
    const y = c[1] + (rnd() - 0.5) * 0.6
    blocks.push({ x: x - w / 2, y: y - h / 2, w, h, type: pond ? 'pond' : 'house', look: Math.floor(rnd() * 4) })
  })
  for (const [x, y] of FENCES) {
    const flat = rnd() < 0.5
    const w = flat ? 2.6 : 0.6
    const h = flat ? 0.6 : 2.4
    blocks.push({ x: x - w / 2, y: y - h / 2, w, h, type: 'hedge', look: Math.floor(rnd() * 4) })
  }
  const props: Prop[] = []
  const free = (p: Pt) =>
    p.x > 0.7 && p.x < W - 0.7 && p.y > 1.1 && p.y < H - 0.6 && dist(p, POST) > NEAR + 0.2 && blocks.every((b) => gap(b, p) > 0.5) && props.every((q) => dist(p, q) > 0.95)
  const map = { blocks, props }
  for (let guard = 0; props.length < 44 && guard < 900; guard++) {
    // từng cụm vài món đứng gần nhau, để có chỗ chen vào
    const c = { x: rnd() * W, y: rnd() * H }
    const kinds = [1 + Math.floor(rnd() * KINDS), 1 + Math.floor(rnd() * KINDS)]
    const n = 1 + Math.floor(rnd() * 4)
    for (let i = 0; i < n && props.length < 44; i++) {
      const p = { x: r2(c.x + (rnd() - 0.5) * 2.6), y: r2(c.y + (rnd() - 0.5) * 2.2), kind: kinds[rnd() < 0.7 ? 0 : 1] }
      if (free(p)) props.push(p)
    }
  }
  return map
}
export const r2 = (x: number) => Math.round(x * 100) / 100

/** Sát gốc cây chừng này thì không được giả dạng */
export const NEAR = 3.2

/** Khoảng cách từ điểm tới mép khối, 0 nếu nằm trong */
export function gap(b: Block, p: Pt) {
  return Math.hypot(p.x - clamp(p.x, b.x, b.x + b.w), p.y - clamp(p.y, b.y, b.y + b.h))
}
export const blocked = (m: VMap, p: Pt, r = BODY) =>
  p.x < BODY || p.x > W - BODY || p.y < 0.8 || p.y > H - 0.3 || dist(p, POST) < TRUNK + r || m.blocks.some((b) => gap(b, p) < r)

/** Đẩy người ra khỏi nhà, rào, gốc cây và mép sân */
export function settle(m: VMap, p: Pt): Pt {
  let { x, y } = p
  for (const b of m.blocks) {
    const cx = clamp(x, b.x, b.x + b.w)
    const cy = clamp(y, b.y, b.y + b.h)
    const d = Math.hypot(x - cx, y - cy)
    if (d >= BODY) continue
    if (d > 1e-6) {
      x = cx + ((x - cx) / d) * BODY
      y = cy + ((y - cy) / d) * BODY
      continue
    }
    const out = [x - b.x, b.x + b.w - x, y - b.y, b.y + b.h - y]
    const i = out.indexOf(Math.min(...out))
    if (i === 0) x = b.x - BODY
    else if (i === 1) x = b.x + b.w + BODY
    else if (i === 2) y = b.y - BODY
    else y = b.y + b.h + BODY
  }
  const d = Math.hypot(x - POST.x, y - POST.y)
  if (d < TRUNK + BODY) {
    const k = (TRUNK + BODY) / (d || 1)
    x = POST.x + (d ? x - POST.x : 0) * k
    y = POST.y + (d ? y - POST.y : 1) * k
  }
  return { x: clamp(x, BODY, W - BODY), y: clamp(y, 0.8, H - 0.3) }
}

/** Khoảng cách từ a theo hướng (dx, dy) tới khối, Infinity nếu không chạm */
function ray(b: Block, a: Pt, dx: number, dy: number): number {
  let lo = 0
  let hi = Infinity
  for (const [o, d, from, to] of [[a.x, dx, b.x, b.x + b.w], [a.y, dy, b.y, b.y + b.h]]) {
    if (Math.abs(d) < 1e-9) {
      if (o < from || o > to) return Infinity
      continue
    }
    const t1 = (from - o) / d
    const t2 = (to - o) / d
    lo = Math.max(lo, Math.min(t1, t2))
    hi = Math.min(hi, Math.max(t1, t2))
  }
  return lo <= hi ? lo : Infinity
}
const tall = (m: VMap) => m.blocks.filter((b) => b.type !== 'pond')

/** Từ a có nhìn thấy b không. Ao không che mắt. */
export function sees(m: VMap, a: Pt, b: Pt, far: number): boolean {
  const d = dist(a, b)
  if (d > far) return false
  if (d < 0.01) return true
  return tall(m).every((k) => ray(k, a, (b.x - a.x) / d, (b.y - a.y) / d) >= d)
}

/** Viền vùng nhìn thấy quanh a */
export function sight(m: VMap, a: Pt, far: number): Pt[] {
  const walls = tall(m)
  const angles: number[] = []
  for (let i = 0; i < 72; i++) angles.push((i / 72) * Math.PI * 2 - Math.PI)
  for (const b of walls)
    for (const [x, y] of [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]]) {
      const q = Math.atan2(y - a.y, x - a.x)
      angles.push(q - 1e-3, q, q + 1e-3)
    }
  return angles
    .sort((p, q) => p - q)
    .map((q) => {
      const dx = Math.cos(q)
      const dy = Math.sin(q)
      // lấn vào khối một chút để thấy được mặt tường
      const d = Math.min(far, ...walls.map((b) => ray(b, a, dx, dy) + 0.5))
      return { x: a.x + dx * d, y: a.y + dy * d }
    })
}

// ---------------------------------------------------------------- tìm đường cho máy

const CELL = 0.5
const GW = W / CELL
const GH = H / CELL
const mid = (i: number): Pt => ({ x: ((i % GW) + 0.5) * CELL, y: (Math.floor(i / GW) + 0.5) * CELL })
const cellOf = (p: Pt) => clamp(Math.floor(p.y / CELL), 0, GH - 1) * GW + clamp(Math.floor(p.x / CELL), 0, GW - 1)

/** Bảng đường đi của một xóm; mỗi đích tính một lần rồi nhớ lại */
export class Paths {
  readonly map: VMap
  private free: boolean[]
  private memo = new Map<number, Float64Array>()

  constructor(map: VMap) {
    this.map = map
    this.free = Array.from({ length: GW * GH }, (_, i) => !blocked(map, mid(i)))
  }

  /** Ô trống gần p nhất */
  private near(p: Pt): number {
    const c = cellOf(p)
    if (this.free[c]) return c
    let best = c
    let top = Infinity
    this.free.forEach((ok, i) => {
      const d = ok ? dist(mid(i), p) : Infinity
      if (d < top) {
        top = d
        best = i
      }
    })
    return best
  }

  private field(to: number): Float64Array {
    const old = this.memo.get(to)
    if (old) return old
    const f = new Float64Array(GW * GH).fill(Infinity)
    f[to] = 0
    let wave = [to]
    // các bước chỉ dài 1 hoặc 1,41 nên quét nhiều lượt nhanh hơn dùng hàng đợi ưu tiên
    while (wave.length) {
      const next: number[] = []
      for (const i of wave)
        for (const [j, d] of this.around(i))
          if (f[i] + d < f[j] - 1e-9) {
            f[j] = f[i] + d
            next.push(j)
          }
      wave = next
    }
    if (this.memo.size > 80) this.memo.clear()
    this.memo.set(to, f)
    return f
  }

  private around(i: number): [number, number][] {
    const x = i % GW
    const y = Math.floor(i / GW)
    const ok = (a: number, b: number) => a >= 0 && b >= 0 && a < GW && b < GH && this.free[b * GW + a]
    const out: [number, number][] = []
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue
        if (!ok(x + dx, y + dy) || (dx && dy && (!ok(x + dx, y) || !ok(x, y + dy)))) continue
        out.push([(y + dy) * GW + x + dx, dx && dy ? CELL * Math.SQRT2 : CELL])
      }
    return out
  }

  /** Độ dài đường đi, Infinity nếu không tới được */
  far(from: Pt, to: Pt): number {
    return this.field(this.near(to))[this.near(from)]
  }

  /** Hướng nên đi từ from để tới to, null nếu đã tới */
  step(from: Pt, to: Pt): Pt | null {
    const d = dist(from, to)
    if (d < 0.12) return null
    if (this.open(from, to, d)) return { x: to.x - from.x, y: to.y - from.y }
    const f = this.field(this.near(to))
    let i = this.near(from)
    // nhắm tới ô xa nhất trên đường mà đi thẳng được, cho đường chạy mượt
    let aim = mid(i)
    for (let n = 0; n < 8 && f[i] > 0; n++) {
      const next = this.around(i).sort((a, b) => f[a[0]] + a[1] - f[b[0]] - b[1])[0]
      if (!next || f[next[0]] >= f[i]) break
      i = next[0]
      const q = mid(i)
      if (n && !this.open(from, q, dist(from, q))) break
      aim = q
    }
    return { x: aim.x - from.x, y: aim.y - from.y }
  }

  private open(a: Pt, b: Pt, d: number): boolean {
    for (let s = 0.2; s < d; s += 0.2) if (blocked(this.map, { x: a.x + ((b.x - a.x) * s) / d, y: a.y + ((b.y - a.y) * s) / d }, BODY - 0.02)) return false
    return true
  }
}
