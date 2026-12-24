// Các bản đồ: nhà, tường, cây, lu nước, bụi cây, ao. Mọi thứ đối xứng qua tâm để hai phía công bằng.
// Bản đồ chỉ là số thứ tự trong trạng thái trận, mỗi máy tự dựng ra nên không tốn thêm tin nào.
// Chỉ thêm bản đồ mới vào cuối danh sách, đừng xếp lại hay sửa hình bản đồ cũ khi còn trang chưa tải lại.
export const W = 26
export const H = 18
export const BODY = 0.34 // bán kính người

export interface Pt {
  x: number
  y: number
}
export type Kind = 'house' | 'wall' | 'stall' | 'crate' | 'pond' | 'fence' | 'school' | 'bench' | 'table' | 'drum' | 'stack' | 'cart' | 'tree' | 'jar'
/** Vật cản: hình chữ nhật nới thêm r ở mọi phía, nên w = h = 0 là hình tròn và ao là chữ nhật bo góc */
export interface Block extends Pt {
  w: number
  h: number
  r: number
  kind: Kind
  look: number
  /** Thấp: người không đi qua được nhưng tia nước bay qua được */
  low?: boolean
}
export interface Disc extends Pt {
  r: number
}

const twin = <T extends Pt & { w?: number; h?: number }>(p: T): T => ({ ...p, x: W - p.x - (p.w ?? 0), y: H - p.y - (p.h ?? 0) })
const both = <T extends Pt>(list: T[]): T[] => list.flatMap((p) => [p, twin(p)])
const LOW: Kind[] = ['crate', 'pond', 'fence', 'bench', 'table', 'cart']
const box = (kind: Kind, x: number, y: number, w: number, h: number, look = 0, r = 0): Block[] => {
  const b: Block = { x, y, w, h, r, kind, look, low: LOW.includes(kind) }
  return [b, { ...twin(b), look: look + 1 }]
}
const spot = (kind: Kind, r: number, list: number[][]): Block[] => list.map(([x, y], look) => ({ x, y, w: 0, h: 0, r, kind, look }))
/** Các điểm kèm điểm đối xứng, xen kẽ: 0, 0', 1, 1'... */
const pts = (...list: number[][]): Pt[] => both(list.map(([x, y]) => ({ x, y })))
const discs = (...list: number[][]): Disc[] => both(list.map(([x, y, r]) => ({ x, y, r })))
const xy = (list: Pt[]) => list.map((p) => [p.x, p.y])

export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)
/** Đứng cách mép nước chừng này thì múc được */
const REACH = 0.85
const edgeOf = (p: Pt, b: Block) => Math.hypot(p.x - Math.min(b.x + b.w, Math.max(b.x, p.x)), p.y - Math.min(b.y + b.h, Math.max(b.y, p.y))) - b.r

interface Plan {
  name: string
  tip: string
  /** Kiểu nền, cây và bụi */
  theme: 'xom' | 'cho' | 'ao' | 'truong' | 'dong'
  solid: Block[]
  trees: Pt[]
  jars: Pt[]
  bushes: Disc[]
  /** Chỗ mọc đồ */
  spots: Pt[]
  /** 8 chỗ mặc áo mới: 0, 3, 4, 7 ở nửa trái, còn lại ở nửa phải */
  spawns: Pt[]
}

export class Field {
  readonly id: number
  readonly name: string
  readonly tip: string
  readonly theme: Plan['theme']
  readonly blocks: Block[]
  readonly jars: Disc[]
  /** Bụi cây: đi xuyên qua được, đứng trong đó thì khó thấy */
  readonly bushes: Disc[]
  readonly spots: Pt[]
  readonly spawns: Pt[]
  /** Nơi múc nước để máy chơi tìm tới: các lu và vài điểm trên bờ ao */
  readonly taps: Disc[]
  private water: Block[]
  private free: boolean[]
  private fields = new Map<number, Int16Array>()

  constructor(id: number, p: Plan) {
    this.id = id
    this.name = p.name
    this.tip = p.tip
    this.theme = p.theme
    this.blocks = [...p.solid, ...spot('jar', 0.6, xy(p.jars)), ...spot('tree', 0.35, xy(p.trees))]
    this.jars = p.jars.map((j) => ({ ...j, r: 0.6 }))
    this.bushes = p.bushes
    this.spots = p.spots
    this.spawns = p.spawns
    this.water = this.blocks.filter((b) => b.kind === 'jar' || b.kind === 'pond')
    const shore = (b: Block): Disc[] => [[b.x - b.r, b.y + b.h / 2], [b.x + b.w + b.r, b.y + b.h / 2], [b.x + b.w / 2, b.y - b.r], [b.x + b.w / 2, b.y + b.h + b.r]].map(([x, y]) => ({ x, y, r: 0 }))
    this.taps = [...this.jars, ...p.solid.filter((b) => b.kind === 'pond').flatMap(shore)]
    this.free = Array.from({ length: W * H }, (_, i) => !this.blocked((i % W) + 0.5, Math.floor(i / W) + 0.5, 0.2))
  }

  /** Có đang đứng cạnh nước để múc không */
  nearWater(p: Pt): boolean {
    return this.water.some((b) => edgeOf(p, b) < REACH)
  }
  bushAt(p: Pt): number {
    return this.bushes.findIndex((b) => dist(p, b) < b.r)
  }

  /** Điểm có nằm trong vật cản không, nới thêm pad. over = tính cho tia nước, bay qua được vật thấp */
  blocked(x: number, y: number, pad = 0, over = false): boolean {
    if (x < pad || y < pad || x > W - pad || y > H - pad) return true
    for (const b of this.blocks) {
      if (over && b.low) continue
      const dx = x - Math.min(b.x + b.w, Math.max(b.x, x))
      const dy = y - Math.min(b.y + b.h, Math.max(b.y, y))
      const d = dx * dx + dy * dy
      if (d < (b.r + pad) ** 2 || (!d && !b.r)) return true
    }
    return false
  }
  /** Tia nước có bị chặn ở đây không */
  stops(x: number, y: number): boolean {
    return this.blocked(x, y, 0, true)
  }

  /** Đẩy người ra khỏi vật cản, nên chạy sát tường thì trượt theo tường */
  settle(p: Pt): Pt {
    let { x, y } = p
    for (let k = 0; k < 2; k++) {
      for (const b of this.blocks) {
        const cx = Math.min(b.x + b.w, Math.max(b.x, x))
        const cy = Math.min(b.y + b.h, Math.max(b.y, y))
        const d = Math.hypot(x - cx, y - cy)
        const need = b.r + BODY
        if (d >= need) continue
        if (d > 1e-6) {
          x = cx + ((x - cx) / d) * need
          y = cy + ((y - cy) / d) * need
        } else {
          // lọt hẳn vào trong: ra bằng cạnh gần nhất
          const out = [b.y + b.h - y, x - b.x, b.x + b.w - x, y - b.y]
          const i = out.indexOf(Math.min(...out))
          if (i === 0) y = b.y + b.h + need
          else if (i === 1) x = b.x - need
          else if (i === 2) x = b.x + b.w + need
          else y = b.y - need
        }
      }
      x = Math.min(W - BODY, Math.max(BODY, x))
      y = Math.min(H - BODY, Math.max(BODY, y))
    }
    return { x, y }
  }

  /** Đi từ p theo (dx, dy), chia bước nhỏ để không xuyên tường */
  walk(p: Pt, dx: number, dy: number): Pt {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.25))
    let q = p
    for (let i = 0; i < n; i++) q = this.settle({ x: q.x + dx / n, y: q.y + dy / n })
    return q
  }

  /** Đường thẳng từ a tới b có thông không; over = cho tia nước thay vì cho người đi */
  clear(a: Pt, b: Pt, pad = 0, over = false): boolean {
    const n = Math.ceil(dist(a, b) / 0.2)
    for (let i = 1; i < n; i++) if (this.blocked(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n, pad, over)) return false
    return true
  }

  // ---- tìm đường cho máy: loang từ đích ra cả sân, nhớ lại theo ô đích
  private nearFree(p: Pt): number {
    const c = cellOf(p)
    if (this.free[c]) return c
    let best = c
    let top = Infinity
    for (let i = 0; i < this.free.length; i++) {
      if (!this.free[i]) continue
      const d = Math.hypot((i % W) + 0.5 - p.x, Math.floor(i / W) + 0.5 - p.y)
      if (d < top) [top, best] = [d, i]
    }
    return best
  }
  private field(goal: number): Int16Array {
    let f = this.fields.get(goal)
    if (f) return f
    f = new Int16Array(W * H).fill(-1)
    f[goal] = 0
    const q = [goal]
    for (let i = 0; i < q.length; i++) {
      const c = q[i]
      const x = c % W
      for (const [ok, n] of [[x > 0, c - 1], [x < W - 1, c + 1], [c >= W, c - W], [c < W * (H - 1), c + W]] as [boolean, number][])
        if (ok && this.free[n] && f[n] < 0) {
          f[n] = f[c] + 1
          q.push(n)
        }
    }
    this.fields.set(goal, f)
    return f
  }
  /** Số ô phải đi, -1 nếu không tới được */
  pathLen(a: Pt, b: Pt): number {
    return this.field(this.nearFree(b))[this.nearFree(a)]
  }

  /** Chỗ kế tiếp cần đi tới trên đường từ a đến b */
  nextStep(a: Pt, b: Pt): Pt {
    if (this.clear(a, b, BODY - 0.04)) return b
    const f = this.field(this.nearFree(b))
    let c = this.nearFree(a)
    let to: Pt = { x: (c % W) + 0.5, y: Math.floor(c / W) + 0.5 }
    // đi theo ô có số nhỏ dần, nhắm tới ô xa nhất còn thấy thẳng
    for (let k = 0; k < 8; k++) {
      const x = c % W
      const n = [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, c - W, c + W].find((i) => i >= 0 && i < f.length && f[i] >= 0 && f[i] < f[c])
      if (n === undefined) break
      c = n
      const p = { x: (c % W) + 0.5, y: Math.floor(c / W) + 0.5 }
      if (k && !this.clear(a, p, BODY - 0.04)) break
      to = p
    }
    return to
  }
}
const cellOf = (p: Pt) => Math.min(H - 1, Math.max(0, Math.floor(p.y))) * W + Math.min(W - 1, Math.max(0, Math.floor(p.x)))

const CORNERS = pts([1.6, 1.6], [24.4, 1.6])
const SPAWNS = pts([1.3, 4.6], [24.7, 4.6], [9.4, 1], [16.6, 1])

export const MAPS: Field[] = (
  [
    {
      name: 'Xóm Nhỏ',
      tip: 'Nhà cửa san sát, núp góc tường rồi thò ra bắn.',
      theme: 'xom',
      solid: [
        ...box('house', 4, 3, 4, 3, 0), ...box('house', 11, 2, 4, 2, 2), ...box('house', 18, 3, 4, 3, 4),
        ...box('wall', 9, 7, 3, 0.7), ...box('wall', 6, 8, 0.7, 2.4),
      ],
      trees: pts([9.5, 5.2], [16.5, 5.2], [2.5, 10.6]),
      jars: [{ x: 13, y: 9 }, ...CORNERS],
      bushes: discs([9, 10.1, 1], [13, 5.6, 1], [2.3, 13.3, 1.1], [23.3, 10.4, 1]),
      spots: pts([13, 7.2], [16.6, 3], [9.4, 3], [3.2, 8.8]),
      spawns: SPAWNS,
    },
    {
      name: 'Chợ Quê',
      tip: 'Lối đi giữa các sạp rất hẹp, quẹo góc là đụng nhau. Nước bay qua được sọt rau.',
      theme: 'cho',
      solid: [
        ...box('stall', 3.6, 2.9, 3, 1.2, 0), ...box('stall', 8.4, 2.9, 3, 1.2, 2), ...box('stall', 14.6, 2.9, 3, 1.2, 4), ...box('stall', 19.4, 2.9, 3, 1.2, 6),
        ...box('stall', 5.4, 6.3, 3, 1.2, 3), ...box('stall', 17.6, 6.3, 3, 1.2, 5),
        ...box('crate', 10.5, 6.5, 1.6, 0.8, 0), ...box('crate', 13.9, 6.5, 1.6, 0.8, 1),
      ],
      trees: pts([3.2, 5.7], [22.8, 5.7]),
      jars: [{ x: 13, y: 9 }, ...pts([1.4, 9], [13, 1.55])],
      bushes: discs([7, 9, 1.05], [1.5, 1.5, 1], [24.5, 1.5, 1], [13, 4.9, 0.95]),
      spots: pts([4.2, 9], [7.5, 5.2], [18.5, 5.2], [10, 9]),
      spawns: SPAWNS,
    },
    {
      name: 'Bờ Ao',
      tip: 'Bắn được qua mặt ao, đứng bờ nào cũng múc được nước. Coi chừng bị chặn trên cầu.',
      theme: 'ao',
      solid: [
        ...box('pond', 7.9, 7.7, 2.1, 2.6, 0, 1.7),
        ...box('house', 3.6, 2.2, 3.8, 2.5, 1), ...box('house', 18.6, 2.2, 3.8, 2.5, 4),
        ...box('fence', 3.2, 7.4, 0.35, 3.2),
      ],
      trees: pts([10.6, 3.2], [15.4, 3.2], [2.2, 6.2]),
      jars: CORNERS,
      bushes: discs([8.9, 4.9, 1], [17.1, 4.9, 1], [1.5, 9, 1], [13, 1.8, 1]),
      spots: pts([13, 7.4], [13, 4.6], [4.8, 6.2], [21.2, 6.2]),
      spawns: SPAWNS,
    },
    {
      name: 'Sân Trường',
      tip: 'Sân rộng, ít chỗ núp. Nước bay qua được ghế đá và bàn bóng.',
      theme: 'truong',
      solid: [
        ...box('school', 8, 1.9, 10, 2.3, 0),
        ...box('wall', 3.2, 3.2, 2.6, 0.7), ...box('wall', 20.2, 3.2, 2.6, 0.7),
        ...box('bench', 8.8, 6.6, 2.2, 0.6), ...box('bench', 15, 6.6, 2.2, 0.6),
        ...box('table', 5.6, 8.25, 2.6, 1.5),
        ...spot('drum', 0.55, [[13, 9]]),
      ],
      trees: pts([5.8, 6], [20.2, 6], [2, 7.2]),
      jars: pts([10.4, 9], [1.5, 1.5], [24.5, 1.5]),
      bushes: discs([13, 5.5, 0.95], [2.9, 9.6, 1], [24.4, 6.6, 0.95], [7, 14.9, 0.95]),
      spots: pts([13, 7.3], [4.5, 1.9], [21.5, 1.9], [7, 7.3]),
      spawns: SPAWNS,
    },
    {
      name: 'Đồng Rơm',
      tip: 'Lúa cao quá đầu, núp trong đó thì ở xa không ai thấy. Vòng quanh đống rơm mà đánh úp.',
      theme: 'dong',
      solid: [
        ...both(spot('stack', 1.15, [[5.4, 4], [13, 3.6], [20.6, 4], [8.9, 6.9], [17.1, 6.9]])).map((b, i) => ({ ...b, look: i })),
        ...box('cart', 3.2, 7.6, 1.9, 1.1),
      ],
      trees: pts([1.6, 7.2], [24.4, 7.2]),
      jars: [{ x: 13, y: 9 }, ...CORNERS],
      bushes: discs([9.2, 4, 1.35], [16.8, 4, 1.35], [6, 6.9, 1.2], [20, 6.9, 1.2], [13, 6.3, 1.2], [2.6, 10.8, 1.2]),
      spots: pts([11.2, 5.6], [14.8, 5.6], [3.2, 5.8], [22.8, 5.8]),
      spawns: SPAWNS,
    },
  ] satisfies Plan[]
).map((p, i) => new Field(i, p))
