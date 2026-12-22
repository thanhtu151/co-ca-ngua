// Bản đồ của một lượt tìm: sinh ra từ tên trận và số lượt, nên mọi máy tự dựng ra cùng một nơi mà không phải gửi cho nhau.
// Mỗi lượt đổi bối cảnh và xếp lại hết gốc cây, đường, nhà, rào, đồ vật, để chơi nhiều cũng không thuộc được chỗ trốn.
// Có thêm tầm nhìn (nhà và hàng rào che mắt) và tìm đường cho máy chơi.

export const W = 24
export const H = 18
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
  scene: number // bối cảnh, chỉ số trong SCENES
  post: Pt // gốc cây nơi người tìm úp mặt đếm
  roads: number[][] // mỗi đường: điểm ở mép sân rồi hai điểm uốn, chạy tới gốc cây
  blocks: Block[] // x, y là góc trên bên trái
  kinds: number[] // [0..4] năm món đồ của lượt này, chỉ số trong THINGS
  props: Prop[]
}

/** Các món đồ vẽ được; thứ tự khớp với hàm thing trong art.ts */
export const THINGS = [
  'chum nước', 'bụi chuối', 'đống rơm', 'lồng gà', 'chậu bông',
  'sọt dưa hấu', 'gánh hàng rong', 'dù che nắng', 'xe kem', 'bao gạo',
  'bàn học', 'cặp sách', 'thùng rác chim cánh cụt', 'trống trường', 'quả địa cầu',
  'cây dừa', 'thuyền thúng', 'lâu đài cát', 'phao bơi', 'ván lướt sóng',
  'đèn ông sao', 'đầu lân', 'mâm cỗ', 'đèn lồng', 'ông tiến sĩ giấy',
]
/** Mỗi lượt lấy 5 món trong kho đồ của bối cảnh */
export const SCENES = [
  { name: 'Xóm quê', things: [0, 1, 2, 3, 4, 6] },
  { name: 'Chợ phiên', things: [5, 6, 7, 8, 9, 3, 0] },
  { name: 'Sân trường', things: [10, 11, 12, 13, 14, 4] },
  { name: 'Bãi biển', things: [15, 16, 17, 18, 19, 7] },
  { name: 'Đêm Trung thu', things: [20, 21, 22, 23, 24, 13] },
]
/** Số dáng để giả làm mỗi lượt: 1..KINDS (0 là người) */
export const KINDS = 5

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

function shuffle<T>(list: readonly T[], rnd: () => number): T[] {
  return list.map((v) => ({ v, r: rnd() })).sort((a, b) => a.r - b.r).map((x) => x.v)
}

/** Lối đi hẹp nhất giữa hai khối, đủ rộng để không chỗ nào bị bịt kín */
const LANE = 1.3
const PROPS = 44

/** Trận có tên bắt đầu bằng dấu này chơi trên bản đồ kiểu mới. Trang mở từ trước bản đồ mới chỉ biết kiểu cũ. */
export const NEW_MAPS = 'v2'

/** Bản đồ lượt `round` của trận `seed`. Mọi máy chọn kiểu theo tên trận nên luôn dựng ra cùng một nơi. */
export const makeMap = (seed: string, round = 0): VMap => (seed.startsWith(NEW_MAPS) ? newMap(seed, round) : oldMap(seed + '/' + round))

const YARDS = [[4, 3], [12, 2.6], [20, 3], [3.6, 9], [20.4, 9], [4, 15], [12, 15.4], [20, 15]]
const FENCES = [[8, 5.8], [16, 5.8], [7.6, 12.2], [16.4, 12.2]]

/** Xóm kiểu cũ, gốc cây luôn ở giữa. Phải giữ y nguyên từng phép tính: phòng có trang cũ vẫn chơi trên bản đồ này. */
export function oldMap(seed: string): VMap {
  const rnd = seeded(seed)
  const post = { x: 12, y: 9 }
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
  scatter(props, blocks, post, rnd, 900)
  const roads = [[-1, 7.6, 5, 5.4, 8, 10.4], [W + 1, 11.2, 19, 11.6, 16, 7.6], [9.4, -1, 9.6, 4, 11.6, 6], [14.8, H + 1, 15, 14, 12.4, 12.4]]
  return { scene: 0, post, roads, blocks, kinds: [0, 1, 2, 3, 4], props }
}

const roomFor = (p: Pt, props: Prop[], blocks: Block[], post: Pt) =>
  p.x > 0.7 && p.x < W - 0.7 && p.y > 1.1 && p.y < H - 0.6 && dist(p, post) > NEAR + 0.2 && blocks.every((b) => gap(b, p) > 0.5) && props.every((q) => dist(p, q) > 0.95)

/** Rải đồ thành từng cụm vài món đứng gần nhau, để có chỗ chen vào */
function scatter(props: Prop[], blocks: Block[], post: Pt, rnd: () => number, tries: number) {
  for (let guard = 0; props.length < PROPS && guard < tries; guard++) {
    const c = { x: rnd() * W, y: rnd() * H }
    const mix = [1 + Math.floor(rnd() * KINDS), 1 + Math.floor(rnd() * KINDS)]
    const n = 1 + Math.floor(rnd() * 4)
    for (let i = 0; i < n && props.length < PROPS; i++) {
      const p = { x: r2(c.x + (rnd() - 0.5) * 2.6), y: r2(c.y + (rnd() - 0.5) * 2.2), kind: mix[rnd() < 0.7 ? 0 : 1] }
      if (roomFor(p, props, blocks, post)) props.push(p)
    }
  }
}

export function newMap(seed: string, round: number): VMap {
  // các lượt liền nhau trong một trận luôn khác bối cảnh
  const scene = shuffle(SCENES.map((_, i) => i), seeded(seed))[round % SCENES.length]
  const rnd = seeded(seed + '/' + round)
  const post = { x: r2(8 + rnd() * 8), y: r2(6.8 + rnd() * 4.6) }

  const blocks: Block[] = []
  const place = (type: Block['type'], size: () => [number, number], clear: number) => {
    for (let n = 0; n < 60; n++) {
      const [w, h] = size()
      const b = { x: r2(LANE + rnd() * (W - w - 2 * LANE)), y: r2(LANE + 0.8 + rnd() * (H - h - 2 * LANE - 0.8)), w, h, type, look: Math.floor(rnd() * 4) }
      const apart = blocks.every((o) => o.x > b.x + b.w + LANE || b.x > o.x + o.w + LANE || o.y > b.y + b.h + LANE || b.y > o.y + o.h + LANE)
      if (!apart || gap(b, post) < clear) continue
      blocks.push(b)
      return
    }
  }
  // có lượt nhiều nhà ít rào, có lượt ngược lại
  const houses = 3 + Math.floor(rnd() * 4)
  const ponds = Math.floor(rnd() * 3)
  for (let i = 0; i < houses; i++) place('house', () => [r2(2.4 + rnd() * 1.8), r2(2.2 + rnd() * 0.6)], 3)
  for (let i = 0; i < ponds; i++) place('pond', () => [r2(2.2 + rnd() * 1.4), r2(1.5 + rnd() * 0.7)], 3)
  for (let i = houses + ponds; i < 12; i++) place('hedge', () => (rnd() < 0.5 ? [r2(1.6 + rnd() * 1.8), 0.6] : [0.6, r2(1.5 + rnd() * 1.5)]), 2)

  const roads = shuffle([0, 1, 2, 3], rnd).slice(0, 2 + Math.floor(rnd() * 2)).map((side) => {
    const along = 0.15 + rnd() * 0.7
    const [x, y] = [[-1, H * along], [W + 1, H * along], [W * along, -1], [W * along, H + 1]][side]
    const bend = () => (rnd() - 0.5) * 7
    return [x, y, x + (post.x - x) * 0.35 + bend(), y + (post.y - y) * 0.35 + bend(), x + (post.x - x) * 0.7 + bend() / 2, y + (post.y - y) * 0.7 + bend() / 2].map(r2)
  })

  const kinds = shuffle(SCENES[scene].things, rnd).slice(0, KINDS)
  const props: Prop[] = []
  // món nào cũng có ít nhất hai cái để người giả dạng còn lẫn vào được
  for (let guard = 0; props.length < KINDS * 2 && guard < 4_000; guard++) {
    const p = { x: r2(rnd() * W), y: r2(rnd() * H), kind: 1 + (props.length % KINDS) }
    if (roomFor(p, props, blocks, post)) props.push(p)
  }
  scatter(props, blocks, post, rnd, 2_000)
  return { scene, post, roads, blocks, kinds, props }
}
/** Tên món đồ ứng với dáng 1..KINDS */
export const thingName = (m: VMap, kind: number) => THINGS[m.kinds[kind - 1]] ?? ''
export const r2 = (x: number) => Math.round(x * 100) / 100

/** Sát gốc cây chừng này thì không được giả dạng */
export const NEAR = 3.2

/** Khoảng cách từ điểm tới mép khối, 0 nếu nằm trong */
export function gap(b: Block, p: Pt) {
  return Math.hypot(p.x - clamp(p.x, b.x, b.x + b.w), p.y - clamp(p.y, b.y, b.y + b.h))
}
export const blocked = (m: VMap, p: Pt, r = BODY) =>
  p.x < BODY || p.x > W - BODY || p.y < 0.8 || p.y > H - 0.3 || dist(p, m.post) < TRUNK + r || m.blocks.some((b) => gap(b, p) < r)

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
  const d = Math.hypot(x - m.post.x, y - m.post.y)
  if (d < TRUNK + BODY) {
    const k = (TRUNK + BODY) / (d || 1)
    x = m.post.x + (d ? x - m.post.x : 0) * k
    y = m.post.y + (d ? y - m.post.y : 1) * k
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
