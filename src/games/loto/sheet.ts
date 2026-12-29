// Tờ lô tô: 9 hàng 9 cột, mỗi hàng 5 số, mỗi cột 5 số. Cột đầu 1–9, cột cuối 80–90.
// Tờ sinh từ một con số (seed) nên phòng chỉ lưu seed, máy nào cũng dựng ra cùng một tờ.
export const N = 9
export const TOP = 90
export const colOf = (n: number) => Math.min(8, Math.floor(n / 10))

export function seeded(seed: number): () => number {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffled<T>(list: T[], rnd: () => number): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function build(seed: number): number[] {
  const rnd = seeded(seed)
  const pick = () => Math.floor(rnd() * N)
  const has = Array.from({ length: N }, (_, r) => Array.from({ length: N }, (_, c) => (c + r * 2) % N < 5))
  // đổi chéo hai hàng hai cột: số ô có số của mỗi hàng, mỗi cột giữ nguyên
  for (let k = 0; k < 400; k++) {
    const a = pick(), b = pick(), c = pick(), d = pick()
    if (has[a][c] && !has[a][d] && !has[b][c] && has[b][d]) {
      has[a][c] = has[b][d] = false
      has[a][d] = has[b][c] = true
    }
  }
  const cells: number[] = Array(N * N).fill(0)
  for (let c = 0; c < N; c++) {
    const from = c === 0 ? 1 : c * 10, to = c === 8 ? TOP : c * 10 + 9
    const nums = shuffled(Array.from({ length: to - from + 1 }, (_, i) => from + i), rnd)
    // trong mỗi khung ba hàng, số nhỏ nằm trên cho dễ dò
    for (let top = 0; top < N; top += 3) {
      const rows = [top, top + 1, top + 2].filter((r) => has[r][c])
      const mine = nums.splice(0, rows.length).sort((x, y) => x - y)
      rows.forEach((r, i) => (cells[r * N + c] = mine[i]))
    }
  }
  return cells
}

const cache = new Map<number, number[]>()
/** 81 ô từ trên xuống, 0 là ô trống */
export function sheet(seed: number): number[] {
  let s = cache.get(seed)
  if (!s) {
    if (cache.size > 200) cache.clear()
    cache.set(seed, (s = build(seed)))
  }
  return s
}

export const rowNums = (cells: number[], row: number) => cells.slice(row * N, row * N + N).filter(Boolean)
