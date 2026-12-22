// Máy chơi cờ vua: tìm kiếm alpha-beta có giới hạn thời gian, ba mức Dễ / Vừa / Khó.
import { B, K, N, P, Q, R, inCheck, legal, make, posKey, pseudo, unmake, type Move, type Pos, type Side } from './engine'

export type Level = 'easy' | 'normal' | 'hard'
const VAL = [0, 100, 320, 330, 500, 950, 0]
const ADVANCE = [0, 0, 4, 12, 24, 45, 80, 0]
const MATE = 100_000

function spot(kind: number, s: number, side: Side, endgame: boolean): number {
  const f = s & 7
  const up = side > 0 ? 7 - (s >> 3) : s >> 3 // 0 = hàng nhà mình
  const far = Math.max(Math.abs(f - 3.5), Math.abs(up - 3.5)) - 0.5 // 0 = trung tâm, 3 = rìa
  switch (kind) {
    case P: return ADVANCE[up] + (f === 3 || f === 4 ? (up >= 2 ? 16 : -8) : 0)
    case N: return 18 - 14 * far
    case B: return 12 - 6 * far - (up === 0 ? 8 : 0)
    case R: return (up === 6 ? 18 : 0) + (up === 0 && (f === 3 || f === 4) ? 8 : 0)
    case Q: return 4 - 3 * far
    case K: return endgame ? 24 - 12 * far : (up === 0 ? 0 : -25 * up) + (f <= 2 || f >= 6 ? 24 : f === 4 ? 0 : -8)
  }
  return 0
}

/** Điểm thế cờ, nhìn từ bên đang tới lượt (100 = một tốt) */
export function evaluate(p: Pos): number {
  let heavy = 0
  for (const x of p.b) {
    const k = Math.abs(x)
    if (k > P && k < K) heavy += VAL[k]
  }
  const endgame = heavy < 2600
  let sum = 0
  for (let s = 0; s < 64; s++) {
    const x = p.b[s]
    if (!x) continue
    const side: Side = x > 0 ? 1 : -1
    sum += side * (VAL[x * side] + spot(x * side, s, side, endgame))
  }
  if (endgame) {
    // tàn cuộc: bên hơn quân dồn vua đối phương ra góc
    const lead: Side = sum > 0 ? 1 : -1
    if (Math.abs(sum) > 300) {
      const a = p.kings[lead > 0 ? 0 : 1], z = p.kings[lead > 0 ? 1 : 0]
      const edge = Math.max(Math.abs((z & 7) - 3.5), Math.abs((z >> 3) - 3.5))
      const gap = Math.abs((a & 7) - (z & 7)) + Math.abs((a >> 3) - (z >> 3))
      sum += lead * (edge * 14 - gap * 5)
    }
  }
  return sum * p.side
}

class Stop extends Error {}

export class Searcher {
  nodes = 0
  private end = Infinity
  private killers: number[] = []
  private p: Pos
  constructor(p: Pos) {
    this.p = p
  }

  private order(ms: Move[], ply: number, first?: Move): Move[] {
    const { b } = this.p
    const score = (m: Move) => {
      if (first && m.from === first.from && m.to === first.to && m.promo === first.promo) return 1e6
      const cap = Math.abs(b[m.to])
      if (cap || m.promo) return 1e4 + VAL[cap] * 10 + VAL[m.promo] - VAL[Math.abs(b[m.from])]
      return this.killers[ply] === m.from * 64 + m.to ? 5000 : 0
    }
    return ms.map((m) => [score(m), m] as const).sort((x, y) => y[0] - x[0]).map((x) => x[1])
  }

  private tick() {
    if ((++this.nodes & 511) === 0 && performance.now() > this.end) throw new Stop()
  }

  /** Xét hết các nước ăn quân để không dừng giữa chừng một pha đổi quân */
  private quiet(a: number, z: number): number {
    this.tick()
    const p = this.p
    const base = evaluate(p)
    if (base >= z) return base
    let best = base
    if (base > a) a = base
    for (const m of this.order(pseudo(p, true), 99)) {
      const u = make(p, m)
      if (inCheck(p, -p.side as Side)) { unmake(p, m, u); continue }
      const v = -this.quiet(-z, -a)
      unmake(p, m, u)
      if (v > best) best = v
      if (v > a) a = v
      if (a >= z) break
    }
    return best
  }

  private walk(depth: number, a: number, z: number, ply: number): number {
    const p = this.p
    const check = inCheck(p)
    if (check && ply < 12) depth++
    if (depth <= 0) return this.quiet(a, z)
    this.tick()
    if (p.half >= 100) return 0
    let best = -Infinity
    for (const m of this.order(pseudo(p), ply)) {
      const quietMove = !p.b[m.to] && !m.promo
      const u = make(p, m)
      if (inCheck(p, -p.side as Side)) { unmake(p, m, u); continue }
      const v = -this.walk(depth - 1, -z, -a, ply + 1)
      unmake(p, m, u)
      if (v > best) best = v
      if (v > a) a = v
      if (a >= z) {
        if (quietMove) this.killers[ply] = m.from * 64 + m.to
        break
      }
    }
    if (best === -Infinity) return check ? ply - MATE : 0
    return best
  }

  /** Chấm điểm mọi nước hợp lệ; hết giờ thì giữ kết quả của độ sâu trước */
  rank(maxDepth: number, ms: number, seen: Map<string, number>): { m: Move; v: number }[] {
    const p = this.p
    // hết giờ là văng ra giữa chừng khi quân đang đi dở, nên phải khôi phục thế cờ
    const save = { ...p, b: p.b.slice(), kings: p.kings.slice() as [number, number] }
    let list = this.order(legal(p), 0).map((m) => ({ m, v: 0 }))
    const start = performance.now()
    for (let d = 1; d <= maxDepth; d++) {
      this.end = d === 1 ? Infinity : start + ms
      try {
        const next: { m: Move; v: number }[] = []
        let a = -Infinity
        for (const { m } of list) {
          const u = make(p, m)
          // thế này đã ra hai lần thì đi nữa là hoà
          const rep = (seen.get(posKey(p)) || 0) >= 2
          // cửa sổ rộng hơn nước tốt nhất một chút để mức dễ còn chọn được nước gần bằng
          const v = rep ? 0 : -this.walk(d - 1, -Infinity, -(a - 60), 1)
          unmake(p, m, u)
          next.push({ m, v })
          if (v > a) a = v
        }
        list = next.sort((x, y) => y.v - x.v)
        if (list.length < 2 || Math.abs(list[0].v) > MATE - 100) break
      } catch (e) {
        if (!(e instanceof Stop)) throw e
        Object.assign(p, save, { b: save.b.slice(), kings: save.kings.slice() })
        break
      }
    }
    return list
  }
}

const PLAN: Record<Level, { depth: number; ms: number; noise: number; slip: number }> = {
  easy: { depth: 1, ms: 60, noise: 90, slip: 0.22 },
  normal: { depth: 2, ms: 150, noise: 25, slip: 0 },
  hard: { depth: 12, ms: 350, noise: 6, slip: 0 },
}

export function think(p0: Pos, level: Level, rnd: () => number, seen: Map<string, number> = new Map()): Move | null {
  const p: Pos = { ...p0, b: p0.b.slice(), kings: [...p0.kings] }
  const plan = PLAN[level]
  const list = new Searcher(p).rank(plan.depth, plan.ms, seen)
  if (!list.length) return null
  // mức dễ thỉnh thoảng đi bừa như người mới chơi, trừ khi có nước chiếu hết
  if (list[0].v > MATE - 100) return list[0].m
  if (plan.slip && rnd() < plan.slip) return list[Math.min(list.length - 1, Math.floor(rnd() * list.length))].m
  let best = list[0], top = -Infinity
  for (const x of list) {
    if (x.v < list[0].v - 60) continue
    const v = x.v + rnd() * plan.noise
    if (v > top) { top = v; best = x }
  }
  return best.m
}

/** Điểm nhanh của bên đang tới lượt, sau khi tính hết các pha ăn quân */
export function quickScore(p0: Pos): number {
  const p: Pos = { ...p0, b: p0.b.slice(), kings: [...p0.kings] }
  return new Searcher(p).rank(1, 50, new Map())[0]?.v ?? 0
}
