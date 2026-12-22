// Mô hình nét vẽ cho "Vẽ Vời Đoán Ý" — đồng bộ riêng (không nằm trong trạng thái game).
// Toạ độ chuẩn hoá 0..1000 (số nguyên) trên khung vuông, nên mọi màn hình vẽ ra giống nhau.
// Một nét dài được gửi thành nhiều mảnh nhỏ (≤ 200 điểm), id mảnh dạng `${nhóm}.${k}`;
// các mảnh nối nhau chung 1 điểm đầu/cuối nên ghép lại vẫn liền.

export type Tool = 'pen' | 'eraser' | 'fill'

export interface Stroke {
  id: string // `${group}.${k}` — group là id nét gốc, k là số thứ tự mảnh
  seat: number
  color: string // '#rrggbb'
  size: number // độ dày theo đơn vị 0..1000
  tool: Tool
  pts: number[] // x0,y0,x1,y1,... số nguyên 0..1000 (fill: đúng 1 điểm)
}

export const CANVAS_UNITS = 1000
export const MAX_CHUNK_POINTS = 200
export const PAPER = '#fffdf7'

/** 12 màu: 6 đậm + 6 pastel */
export const PALETTE = [
  '#3a2a14', '#e2483d', '#f39a2b', '#f6c23e', '#3ea65b', '#3b82c4',
  '#ffffff', '#ffb3c1', '#ffd8a8', '#c3e8cc', '#bfdcff', '#dccaf3',
]
export const PALETTE_NAMES = ['Nâu đậm', 'Đỏ', 'Cam', 'Vàng', 'Xanh lá', 'Xanh dương', 'Trắng', 'Hồng phấn', 'Đào', 'Bạc hà', 'Xanh trời', 'Tím oải hương']
export const SIZES = [4, 10, 22, 44]
/** Cỡ tẩy có sẵn: to hơn bút để xoá nhanh */
export const ERASER_SIZES = [22, 44, 80, 120]
export const MIN_SIZE = 2
export const MAX_SIZE = 120

export function quantize(v: number): number {
  return Math.max(0, Math.min(CANVAS_UNITS, Math.round(v)))
}

/** Khoảng cách từ điểm p tới đoạn ab (bình phương) */
function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const L = dx * dx + dy * dy
  let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0
  t = Math.max(0, Math.min(1, t))
  const x = ax + t * dx - px
  const y = ay + t * dy - py
  return x * x + y * y
}

/** Rút gọn điểm (Ramer–Douglas–Peucker, không đệ quy). Luôn giữ điểm đầu và cuối. pts phẳng x,y. */
export function simplify(pts: number[], eps = 1.5): number[] {
  const n = pts.length >> 1
  if (n <= 2) return pts.slice(0, n * 2)
  const keep = new Uint8Array(n)
  keep[0] = keep[n - 1] = 1
  const stack: [number, number][] = [[0, n - 1]]
  const e2 = eps * eps
  while (stack.length) {
    const [a, b] = stack.pop()!
    let best = -1
    let bd = e2
    for (let i = a + 1; i < b; i++) {
      const d = segDist2(pts[2 * i], pts[2 * i + 1], pts[2 * a], pts[2 * a + 1], pts[2 * b], pts[2 * b + 1])
      if (d > bd) {
        bd = d
        best = i
      }
    }
    if (best >= 0) {
      keep[best] = 1
      stack.push([a, best], [best, b])
    }
  }
  const out: number[] = []
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[2 * i], pts[2 * i + 1])
  return out
}

/** Bỏ điểm quá gần điểm trước (dùng khi đang vẽ). Giữ điểm cuối. */
export function dropClose(pts: number[], minDist = 2): number[] {
  const n = pts.length >> 1
  if (n <= 2) return pts.slice(0, n * 2)
  const out = [pts[0], pts[1]]
  const m2 = minDist * minDist
  for (let i = 1; i < n - 1; i++) {
    const dx = pts[2 * i] - out[out.length - 2]
    const dy = pts[2 * i + 1] - out[out.length - 1]
    if (dx * dx + dy * dy >= m2) out.push(pts[2 * i], pts[2 * i + 1])
  }
  out.push(pts[2 * n - 2], pts[2 * n - 1])
  return out
}

/** Chia nét dài thành các mảnh ≤ max điểm; mảnh sau bắt đầu bằng điểm cuối của mảnh trước. */
export function chunkStroke(s: Stroke, maxPts = MAX_CHUNK_POINTS): Stroke[] {
  const max = Math.max(2, Math.floor(maxPts))
  const group = strokeGroup(s.id)
  const n = s.pts.length >> 1
  if (n <= max) return [{ ...s, id: `${group}.0`, pts: s.pts.slice(0, n * 2) }]
  const out: Stroke[] = []
  let start = 0
  let k = 0
  for (;;) {
    const end = Math.min(n, start + max)
    out.push({ ...s, id: `${group}.${k++}`, pts: s.pts.slice(start * 2, end * 2) })
    if (end >= n) break
    start = end - 1
  }
  return out
}

/** Ghép lại các mảnh (theo thứ tự) thành mảng điểm gốc */
export function joinChunks(chunks: Stroke[]): number[] {
  const out: number[] = []
  chunks.forEach((c, i) => out.push(...(i === 0 ? c.pts : c.pts.slice(2))))
  return out
}

export function strokeGroup(id: string): string {
  const i = id.lastIndexOf('.')
  return i > 0 ? id.slice(0, i) : id
}

/** Id nhóm ngẫu nhiên ngắn */
export function newGroupId(seat: number): string {
  return `${seat}-${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
}

/** Bỏ nhóm nét cuối cùng của ghế seat (dùng cho Hoàn tác) — trả về id các mảnh cần xoá */
export function lastGroupOf(strokes: Stroke[], seat: number): string[] {
  for (let i = strokes.length - 1; i >= 0; i--) {
    if (strokes[i].seat === seat) {
      const g = strokeGroup(strokes[i].id)
      return strokes.filter((s) => strokeGroup(s.id) === g).map((s) => s.id)
    }
  }
  return []
}

/** Dựng lại một nét từ dữ liệu Firebase thô; null nếu hỏng */
export function normalizeStroke(raw: unknown): Stroke | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const p = o.pts
  const ptsRaw: unknown[] = Array.isArray(p)
    ? p
    : p && typeof p === 'object'
      ? Object.keys(p).filter((k) => /^\d+$/.test(k)).map(Number).sort((a, b) => a - b).map((k) => (p as Record<string, unknown>)[k])
      : []
  const pts = ptsRaw.map((v) => quantize(Number(v) || 0))
  if (pts.length % 2) pts.pop()
  if (!pts.length) return null
  const tool: Tool = o.tool === 'eraser' || o.tool === 'fill' ? o.tool : 'pen'
  const color = typeof o.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(o.color) ? o.color : '#3a2a14'
  const size = Math.max(1, Math.min(120, Number(o.size) || 10))
  return { id: typeof o.id === 'string' ? o.id : '', seat: Number(o.seat) || 0, color, size, tool, pts }
}

/** Chuyển danh sách thô (object/array) thành danh sách nét theo thứ tự khoá */
export function normalizeStrokes(raw: unknown): Stroke[] {
  if (!raw || typeof raw !== 'object') return []
  const vals = Array.isArray(raw) ? raw : Object.keys(raw).sort().map((k) => (raw as Record<string, unknown>)[k])
  return vals.map(normalizeStroke).filter((s): s is Stroke => !!s)
}
