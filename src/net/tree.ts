// Cây dữ liệu kiểu Firebase Realtime Database, dùng chung cho trình duyệt và máy chủ Cloudflare (worker/).
// Mọi hàm đều không sửa cây cũ: nhánh không đổi giữ nguyên tham chiếu, nên so sánh rất nhanh.
export type Node = string | number | boolean | null | { [k: string]: Node }

export const split = (path: string) => path.split('/').filter(Boolean)
const isObj = (x: unknown): x is Record<string, Node> => !!x && typeof x === 'object'

/** Bỏ null và nhánh rỗng, mảng thành object, {'.sv':'timestamp'} thành giờ máy chủ */
export function clean(v: unknown, now: number): Node {
  if (v === null || v === undefined) return null
  if (typeof v !== 'object') {
    if (typeof v === 'number' && !Number.isFinite(v)) throw new Error('số không hợp lệ')
    return v as Node
  }
  const sv = (v as Record<string, unknown>)['.sv']
  if (sv !== undefined) return now
  const out: Record<string, Node> = Object.create(null)
  let any = false
  for (const [k, x] of Object.entries(v)) {
    if (/[.#$[\]/]/.test(k) || !k || k.length > 200) throw new Error('khoá không hợp lệ')
    const c = clean(x, now)
    if (c === null) continue
    out[k] = c
    any = true
  }
  return any ? out : null
}

export function getAt(root: Node, path: string[]): Node {
  let n = root
  for (const k of path) {
    if (!isObj(n)) return null
    n = n[k] ?? null
  }
  return n
}

export function setAt(root: Node, path: string[], v: Node, i = 0): Node {
  if (i === path.length) return v
  const base = isObj(root) ? root : null
  const child = setAt(base?.[path[i]] ?? null, path, v, i + 1)
  if (child === (base?.[path[i]] ?? null)) return root
  const out: Record<string, Node> = Object.assign(Object.create(null), base)
  if (child === null) delete out[path[i]]
  else out[path[i]] = child
  for (const _ in out) return out
  return null
}

export function same(a: Node, b: Node): boolean {
  if (a === b) return true
  if (!isObj(a) || !isObj(b)) return false
  const ka = Object.keys(a)
  if (ka.length !== Object.keys(b).length) return false
  return ka.every((k) => k in b && same(a[k], b[k]))
}

const INT = /^(0|[1-9][0-9]{0,8})$/
/** Thứ tự khoá của Firebase: số trước (tăng dần), rồi tới chữ */
export function sortedKeys(n: Node): string[] {
  if (!isObj(n)) return []
  return Object.keys(n).sort((a, b) => {
    const x = INT.test(a), y = INT.test(b)
    if (x && y) return Number(a) - Number(b)
    return x !== y ? (x ? -1 : 1) : a < b ? -1 : a > b ? 1 : 0
  })
}

/** Giá trị trả cho game: object toàn khoá số liền nhau thành mảng, giống Firebase */
export function toValue(n: Node): unknown {
  if (!isObj(n)) return n
  const keys = sortedKeys(n)
  if (keys.every((k) => INT.test(k)) && Number(keys[keys.length - 1]) < 2 * keys.length) {
    const arr: unknown[] = []
    for (const k of keys) arr[Number(k)] = toValue(n[k])
    return arr
  }
  return Object.fromEntries(keys.map((k) => [k, toValue(n[k])]))
}

/** Hai đường dẫn nằm trên cùng một nhánh */
export const overlaps = (a: string[], b: string[]) => {
  for (let i = Math.min(a.length, b.length) - 1; i >= 0; i--) if (a[i] !== b[i]) return false
  return true
}
