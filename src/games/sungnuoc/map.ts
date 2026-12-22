// Bản đồ xóm: nhà, tường, cây, lu nước, bụi cây. Mọi thứ đối xứng qua tâm để hai phía công bằng.
export const W = 26
export const H = 18
export const BODY = 0.34 // bán kính người

export interface Pt {
  x: number
  y: number
}
export interface Rect extends Pt {
  w: number
  h: number
  kind: 'house' | 'wall'
  look: number
}
export interface Disc extends Pt {
  r: number
}

const twin = <T extends Pt>(p: T): T => ({ ...p, x: W - p.x, y: H - p.y })
const both = <T extends Pt>(list: T[]): T[] => list.flatMap((p) => [p, twin(p)])
const rect = (x: number, y: number, w: number, h: number, kind: Rect['kind'], look: number): Rect[] => [
  { x, y, w, h, kind, look },
  { x: W - x - w, y: H - y - h, w, h, kind, look: look + 1 },
]

export const RECTS: Rect[] = [
  ...rect(4, 3, 4, 3, 'house', 0),
  ...rect(11, 2, 4, 2, 'house', 2),
  ...rect(18, 3, 4, 3, 'house', 4),
  ...rect(9, 7, 3, 0.7, 'wall', 0),
  ...rect(6, 8, 0.7, 2.4, 'wall', 0),
]
/** Lu nước: đứng cạnh để múc */
export const JARS: Disc[] = [{ x: W / 2, y: H / 2, r: 0.6 }, ...both([{ x: 1.6, y: 1.6, r: 0.6 }, { x: 24.4, y: 1.6, r: 0.6 }])]
export const TREES: Disc[] = both([{ x: 9.5, y: 5.2, r: 0.35 }, { x: 16.5, y: 5.2, r: 0.35 }, { x: 2.5, y: 10.6, r: 0.35 }])
/** Bụi cây: đi xuyên qua được, đứng trong đó thì khó thấy */
export const BUSHES: Disc[] = both([{ x: 9, y: 10.1, r: 1 }, { x: 13, y: 5.6, r: 1 }, { x: 2.3, y: 13.3, r: 1.1 }, { x: 23.3, y: 10.4, r: 1 }])
/** Chỗ mọc đồ */
export const SPOTS: Pt[] = both([{ x: 13, y: 7.2 }, { x: 16.6, y: 3 }, { x: 9.4, y: 3 }, { x: 3.2, y: 8.8 }])
export const SPAWNS: Pt[] = both([{ x: 1.3, y: 4.6 }, { x: 24.7, y: 4.6 }, { x: 9.4, y: 1 }, { x: 16.6, y: 1 }])

/** Lu ở trong tầm múc nước */
export const JAR_REACH = 1.45
export const nearJar = (p: Pt) => JARS.some((j) => dist(p, j) < JAR_REACH)
export const bushAt = (p: Pt) => BUSHES.findIndex((b) => dist(p, b) < b.r)
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)

const HARD = [...JARS, ...TREES]

/** Điểm có nằm trong vật cản không, nới thêm pad */
export function blocked(x: number, y: number, pad = 0): boolean {
  if (x < pad || y < pad || x > W - pad || y > H - pad) return true
  for (const r of RECTS) if ((x - Math.min(r.x + r.w, Math.max(r.x, x))) ** 2 + (y - Math.min(r.y + r.h, Math.max(r.y, y))) ** 2 <= pad ** 2) return true
  for (const c of HARD) if ((x - c.x) ** 2 + (y - c.y) ** 2 < (c.r + pad) ** 2) return true
  return false
}

/** Đẩy người ra khỏi vật cản, nên chạy sát tường thì trượt theo tường */
export function settle(p: Pt): Pt {
  let { x, y } = p
  for (let k = 0; k < 2; k++) {
    for (const r of RECTS) {
      const cx = Math.min(r.x + r.w, Math.max(r.x, x))
      const cy = Math.min(r.y + r.h, Math.max(r.y, y))
      const d = Math.hypot(x - cx, y - cy)
      if (d >= BODY) continue
      if (d > 1e-6) {
        x = cx + ((x - cx) / d) * BODY
        y = cy + ((y - cy) / d) * BODY
      } else {
        // lọt hẳn vào trong: ra bằng cạnh gần nhất
        const out = [x - r.x, r.x + r.w - x, y - r.y, r.y + r.h - y]
        const i = out.indexOf(Math.min(...out))
        if (i === 0) x = r.x - BODY
        else if (i === 1) x = r.x + r.w + BODY
        else if (i === 2) y = r.y - BODY
        else y = r.y + r.h + BODY
      }
    }
    for (const c of HARD) {
      const d = Math.hypot(x - c.x, y - c.y)
      const need = c.r + BODY
      if (d >= need) continue
      const ux = d > 1e-6 ? (x - c.x) / d : 0
      const uy = d > 1e-6 ? (y - c.y) / d : 1
      x = c.x + ux * need
      y = c.y + uy * need
    }
    x = Math.min(W - BODY, Math.max(BODY, x))
    y = Math.min(H - BODY, Math.max(BODY, y))
  }
  return { x, y }
}

/** Đi từ p theo (dx, dy), chia bước nhỏ để không xuyên tường */
export function walk(p: Pt, dx: number, dy: number): Pt {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.25))
  let q = p
  for (let i = 0; i < n; i++) q = settle({ x: q.x + dx / n, y: q.y + dy / n })
  return q
}

/** Đường thẳng từ a tới b có thông không */
export function clear(a: Pt, b: Pt, pad = 0): boolean {
  const n = Math.ceil(dist(a, b) / 0.2)
  for (let i = 1; i < n; i++) if (blocked(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n, pad)) return false
  return true
}

// ---- tìm đường cho máy: loang từ đích ra cả xóm, nhớ lại theo ô đích
const FREE = Array.from({ length: W * H }, (_, i) => !blocked((i % W) + 0.5, Math.floor(i / W) + 0.5, 0.2))
const fields = new Map<number, Int16Array>()
const cellOf = (p: Pt) => Math.min(H - 1, Math.max(0, Math.floor(p.y))) * W + Math.min(W - 1, Math.max(0, Math.floor(p.x)))

function nearFree(p: Pt): number {
  const c = cellOf(p)
  if (FREE[c]) return c
  let best = c
  let top = Infinity
  for (let i = 0; i < FREE.length; i++) {
    if (!FREE[i]) continue
    const d = Math.hypot((i % W) + 0.5 - p.x, Math.floor(i / W) + 0.5 - p.y)
    if (d < top) [top, best] = [d, i]
  }
  return best
}
function field(goal: number): Int16Array {
  let f = fields.get(goal)
  if (f) return f
  f = new Int16Array(W * H).fill(-1)
  f[goal] = 0
  const q = [goal]
  for (let i = 0; i < q.length; i++) {
    const c = q[i]
    const x = c % W
    for (const [ok, n] of [[x > 0, c - 1], [x < W - 1, c + 1], [c >= W, c - W], [c < W * (H - 1), c + W]] as [boolean, number][])
      if (ok && FREE[n] && f[n] < 0) {
        f[n] = f[c] + 1
        q.push(n)
      }
  }
  fields.set(goal, f)
  return f
}
/** Số ô phải đi, -1 nếu không tới được */
export const pathLen = (a: Pt, b: Pt) => field(nearFree(b))[nearFree(a)]

/** Chỗ kế tiếp cần đi tới trên đường từ a đến b */
export function nextStep(a: Pt, b: Pt): Pt {
  if (clear(a, b, BODY - 0.04)) return b
  const f = field(nearFree(b))
  let c = nearFree(a)
  let to: Pt = { x: (c % W) + 0.5, y: Math.floor(c / W) + 0.5 }
  // đi theo ô có số nhỏ dần, nhắm tới ô xa nhất còn thấy thẳng
  for (let k = 0; k < 8; k++) {
    const x = c % W
    const n = [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, c - W, c + W].find((i) => i >= 0 && i < f.length && f[i] >= 0 && f[i] < f[c])
    if (n === undefined) break
    c = n
    const p = { x: (c % W) + 0.5, y: Math.floor(c / W) + 0.5 }
    if (k && !clear(a, p, BODY - 0.04)) break
    to = p
  }
  return to
}
