// Máy chơi ca rô: chấm từng ô theo thế công của mình và thế phải đỡ, mức Khó tìm thêm chuỗi nước ép thắng.
import { CELLS, DIRS, SIZE, xOf, yOf } from './rules'

export type Level = 'easy' | 'normal' | 'hard'
export interface Rule { need: number; block: boolean }

// thế của một đường sau khi đánh vào ô giữa
const TWO = 1, SHUT3 = 2, OPEN3 = 3, FOUR = 4, OPEN4 = 5, WIN = 6
// một ô trên đường: 0 trống, 1 quân mình, 2 quân khác, 3 ngoài bàn
const memo = new Map<string, number>()

function run(l: number[], i: number, mid: number, r: Rule): boolean {
  let a = i, b = i
  while (l[a - 1] === 1) a--
  while (l[b + 1] === 1) b++
  if (a > mid || b < mid) return false
  const n = b - a + 1
  return n > r.need || (n === r.need && !(r.block && l[a - 1] === 2 && l[b + 1] === 2))
}

/** Xếp loại một đường, ô giữa đã là quân mình */
function shape(l: number[], r: Rule, deep = 2): number {
  const key = l.join('') + r.need + (r.block ? 'b' : '') + deep
  const known = memo.get(key)
  if (known !== undefined) return known
  const mid = l.length >> 1
  let v = 0
  if (run(l, mid, mid, r)) v = WIN
  else {
    let wins = 0, best = 0
    for (let i = 1; i < l.length - 1; i++) {
      if (l[i]) continue
      l[i] = 1
      if (run(l, i, mid, r)) wins++
      else if (deep) best = Math.max(best, shape(l, r, deep - 1))
      l[i] = 0
    }
    v = wins > 1 ? OPEN4 : wins ? FOUR : best === OPEN4 ? OPEN3 : best === FOUR ? SHUT3 : best === OPEN3 ? TWO : 0
  }
  memo.set(key, v)
  return v
}

type Grid = Int8Array // -1 trống, còn lại là số phe
const toGrid = (cells: string): Grid => Int8Array.from(cells, (x) => (x === '.' ? -1 : Number(x)))

/** Bốn đường qua ô c nếu phe p đánh vào đó */
function shapes(g: Grid, c: number, p: number, r: Rule): number[] {
  const x = xOf(c), y = yOf(c)
  return DIRS.map(([dx, dy]) => {
    const l: number[] = []
    for (let k = -r.need; k <= r.need; k++) {
      const u = x + dx * k, v = y + dy * k
      const q = u < 0 || v < 0 || u >= SIZE || v >= SIZE ? -2 : g[v * SIZE + u]
      l.push(k === 0 || q === p ? 1 : q === -2 ? 3 : q < 0 ? 0 : 2)
    }
    return shape(l, r)
  })
}

const BASE = [0, 60, 90, 700, 800, 0, 0]
/** [mình đánh thì được, đối thủ sắp đánh ô này thì phải đỡ] */
function worth(s: number[]): [number, number] {
  const n = (v: number) => s.filter((x) => x === v).length
  if (n(WIN)) return [1e9, 1e8]
  if (n(OPEN4) || n(FOUR) > 1) return [1e7, 4e6]
  if (n(FOUR) && n(OPEN3)) return [6e6, 2e6]
  if (n(OPEN3) > 1) return [1e6, 5e5]
  const sum = s.reduce((a, x) => a + BASE[x], 0)
  return [sum, sum * 0.8]
}

/** Các ô gần quân đã đánh; bàn trống thì ô giữa */
function near(g: Grid): number[] {
  const on = new Uint8Array(CELLS)
  let any = false
  for (let c = 0; c < CELLS; c++) {
    if (g[c] < 0) continue
    any = true
    const x = xOf(c), y = yOf(c)
    for (let v = Math.max(0, y - 2); v <= Math.min(SIZE - 1, y + 2); v++)
      for (let u = Math.max(0, x - 2); u <= Math.min(SIZE - 1, x + 2); u++) on[v * SIZE + u] = 1
  }
  if (!any) return [CELLS >> 1]
  const out: number[] = []
  for (let c = 0; c < CELLS; c++) if (on[c] && g[c] < 0) out.push(c)
  return out.length ? out : Array.from(g.keys()).filter((c) => g[c] < 0)
}

/** Chấm mọi ô cho phe me */
function rank(g: Grid, me: number, r: Rule): { c: number; v: number }[] {
  return near(g).map((c) => {
    const v = worth(shapes(g, c, me, r))[0] + worth(shapes(g, c, 1 - me, r))[1]
    // bằng nhau thì thích gần giữa bàn
    return { c, v: v - Math.hypot(xOf(c) - SIZE / 2, yOf(c) - SIZE / 2) }
  }).sort((a, b) => b.v - a.v)
}

/** Ép bằng các nước bốn liên tiếp tới khi thắng: trả nước đầu, -1 nếu không có */
function force(g: Grid, me: number, r: Rule, depth: number, budget: { n: number; until: number }): number {
  const foe = 1 - me
  if (budget.n-- <= 0 || Date.now() > budget.until) return -1
  const fours: number[] = []
  let must = -1
  for (const c of near(g)) {
    const s = shapes(g, c, me, r)
    if (s.includes(WIN)) return c
    if (shapes(g, c, foe, r).includes(WIN)) must = c
    if (s.includes(FOUR) || s.includes(OPEN4)) fours.push(c)
  }
  if (!depth) return -1
  for (const c of must < 0 ? fours : fours.filter((x) => x === must)) {
    g[c] = me
    const ends = near(g).filter((x) => shapes(g, x, me, r).includes(WIN))
    let won = false
    if (!near(g).some((x) => shapes(g, x, foe, r).includes(WIN))) {
      if (ends.length > 1) won = true
      else if (ends.length === 1) {
        g[ends[0]] = foe
        won = force(g, me, r, depth - 1, budget) >= 0
        g[ends[0]] = -1
      }
    }
    g[c] = -1
    if (won) return c
  }
  return -1
}

/** Nước máy chọn cho phe me, -1 nếu bàn đã đầy */
export function think(cells: string, me: number, r: Rule, level: Level, rnd: () => number): number {
  const g = toGrid(cells)
  const list = rank(g, me, r)
  if (!list.length) return -1
  const top = list[0].v
  if (level === 'easy') {
    // thấy nước thắng và nước phải đỡ gấp, còn lại đánh theo hứng
    if (top >= 5e7 && rnd() < 0.9) return list[0].c
    const pool = list.slice(0, 7)
    return pool[Math.floor(rnd() ** 1.5 * pool.length)].c
  }
  if (level === 'hard' && top < 5e7) {
    // điện thoại yếu thì nghĩ nông hơn, không để màn hình khựng
    const until = Date.now() + 160
    const win = force(g, me, r, 7, { n: 300, until: until - 80 })
    if (win >= 0) return win
    if (force(g, 1 - me, r, 6, { n: 200, until }) >= 0)
      for (const { c } of list.slice(0, 8)) {
        g[c] = me
        const still = force(g, 1 - me, r, 6, { n: 100, until }) >= 0
        g[c] = -1
        if (!still) return c
      }
  }
  if (top >= 1e5) return list[0].c
  if (level === 'hard') {
    // nhìn thêm một nước: bớt điểm nếu đối thủ có nước đáp quá tốt
    const seen = list.slice(0, 8).map(({ c, v }) => {
      g[c] = me
      const reply = rank(g, 1 - me, r)[0]?.v ?? 0
      g[c] = -1
      return { c, v: v - Math.min(reply, 1e6) * 0.55 + rnd() * 12 }
    }).sort((a, b) => b.v - a.v)
    return seen[0].c
  }
  const good = list.filter((x) => x.v >= top - 60 - Math.abs(top) * 0.06).slice(0, 4)
  return good[Math.floor(rnd() * good.length)].c
}
