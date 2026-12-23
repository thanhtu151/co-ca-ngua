// Máy chơi cờ tướng: tìm kiếm alpha-beta đào sâu dần, bảng nhớ thế cờ, tính tiếp các nước ăn quân.
// Trong lúc tính, nước đi chưa xét tướng bị ăn; ăn được tướng là thắng, nên chiếu hết và hết nước đi đều tự ra điểm thua.
import { START, colOf, inCheck, kindOf, legalMoves, parseBoard, pseudo, rowOf, unpackMoves, type Board, type Move } from './rules'

const MATE = 30_000
const VAL = [0, 0, 120, 125, 290, 620, 300, 35]

/** Giá trị quân theo ô, tính cho Đỏ (đi từ hàng 9 lên hàng 0) */
function placed(k: number, i: number): number {
  const r = rowOf(i), c = colOf(i)
  const mid = 4 - Math.abs(c - 4) // 0 ở biên, 4 ở lộ giữa
  const up = 9 - r // đã tiến bao xa
  switch (k) {
    case 1: return (up ? -14 * up : 6) + (c === 4 ? 4 : 0)
    case 2: return r === 8 && c === 4 ? 6 : r === 7 ? -4 : 2
    case 3: return c === 4 ? 9 : c === 0 || c === 8 ? -8 : 2
    case 4: {
      if (up === 0) return -14
      const fwd = [0, 0, 8, 10, 14, 20, 24, 24, 16, 2][up]
      return fwd + mid * 3 - (c === 0 || c === 8 ? 10 : 0)
    }
    case 5: return (up === 0 ? -8 : 0) + mid * 2 + [0, 2, 0, 2, 8, 10, 12, 16, 14, 8][up]
    case 6: return (c === 4 ? 14 : mid) + (up === 2 ? 4 : up >= 8 ? 10 : up === 0 ? 0 : 2)
    default: {
      if (up <= 4) return up === 4 ? 6 : c === 4 ? 6 : 0
      const deep = [0, 0, 0, 0, 0, 30, 42, 52, 48, 8][up]
      return deep + mid * (up >= 7 ? 7 : 4)
    }
  }
}
/** PST[quân][ô], dương là lợi cho Đỏ */
const PST: Int32Array[] = Array.from({ length: 16 }, (_, p) => {
  const t = new Int32Array(90)
  const k = p & 7
  if (k) for (let i = 0; i < 90; i++) t[i] = p > 8 ? -(VAL[k] + placed(k, 89 - i)) : VAL[k] + placed(k, i)
  return t
})

/** Điểm thế cờ nhìn từ phía Đỏ (một Xe khoảng 620) */
export function evaluate(b: Board): number {
  let s = 0
  for (let i = 0; i < 90; i++) if (b[i]) s += PST[b[i]][i]
  return s
}

// khoá thế cờ: hai số 32 bit cho mỗi quân ở mỗi ô, sinh từ hạt giống cố định
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return (t ^ (t >>> 14)) | 0
}
const zr = seeded(20261222)
const Z1 = Int32Array.from({ length: 16 * 90 }, zr)
const Z2 = Int32Array.from({ length: 16 * 90 }, zr)
const TURN = 0x5bd1e995

const TT_BITS = 18
const TT_MASK = (1 << TT_BITS) - 1
const MAX_PLY = 40

class Stop extends Error {}

export interface Limits { depth: number; nodes: number; until: number }

class Search {
  private b: Board
  private side: 0 | 1
  score = 0 // phía Đỏ
  h1 = 0
  h2 = 0
  nodes = 0
  path: number[] = [] // khoá các thế đã qua, kể cả trong ván thật
  ttKey = new Int32Array(1 << TT_BITS)
  ttMove = new Int16Array(1 << TT_BITS)
  ttVal = new Int16Array(1 << TT_BITS)
  ttInfo = new Uint8Array(1 << TT_BITS) // độ sâu * 4 + loại (1 đúng, 2 ít nhất, 3 nhiều nhất)
  history = new Int32Array(8100)
  killers = new Int32Array(MAX_PLY * 2)
  bufs = Array.from({ length: MAX_PLY + 1 }, () => new Int32Array(140))
  ords = Array.from({ length: MAX_PLY + 1 }, () => new Int32Array(140))
  lim: Limits

  constructor(moves: string, lim: Limits) {
    this.b = parseBoard(START)
    this.side = 0
    this.lim = lim
    for (let i = 0; i < 90; i++) if (this.b[i]) this.flip(this.b[i], i)
    this.score = evaluate(this.b)
    for (const m of unpackMoves(moves)) this.make(m.from * 90 + m.to)
  }
  /** Các nước đi được ngay lúc này, kèm giá trị quân ăn được */
  options(): { m: Move; gain: number }[] {
    return legalMoves(this.b, this.side).map((m) => ({ m, gain: VAL[kindOf(this.b[m.to])] }))
  }
  flip(p: number, i: number) {
    this.h1 ^= Z1[p * 90 + i]
    this.h2 ^= Z2[p * 90 + i]
  }
  make(m: number): number {
    const from = (m / 90) | 0, to = m % 90
    const p = this.b[from], cap = this.b[to]
    this.path.push(this.h1)
    if (cap) {
      this.score -= PST[cap][to]
      this.flip(cap, to)
    }
    this.score += PST[p][to] - PST[p][from]
    this.flip(p, from)
    this.flip(p, to)
    this.b[to] = p
    this.b[from] = 0
    this.h1 ^= TURN
    this.side = this.side ? 0 : 1
    return cap
  }
  unmake(m: number, cap: number) {
    const from = (m / 90) | 0, to = m % 90
    const p = this.b[to]
    this.side = this.side ? 0 : 1
    this.h1 ^= TURN
    this.b[from] = p
    this.b[to] = cap
    this.flip(p, from)
    this.flip(p, to)
    this.score -= PST[p][to] - PST[p][from]
    if (cap) {
      this.score += PST[cap][to]
      this.flip(cap, to)
    }
    this.path.pop()
  }
  tick() {
    if (++this.nodes > this.lim.nodes || ((this.nodes & 1023) === 0 && Date.now() > this.lim.until)) throw new Stop()
  }
  order(n: number, ply: number, tt: number) {
    const buf = this.bufs[ply], ord = this.ords[ply]
    for (let i = 0; i < n; i++) {
      const m = buf[i]
      const cap = this.b[m % 90]
      if (m === tt) ord[i] = 1 << 30
      else if (cap) ord[i] = (1 << 28) + (cap & 7 ? VAL[cap & 7] * 16 : 0) + ((cap & 7) === 1 ? 1 << 27 : 0) - VAL[this.b[(m / 90) | 0] & 7]
      else if (m === this.killers[ply * 2] || m === this.killers[ply * 2 + 1]) ord[i] = 1 << 27
      else ord[i] = this.history[m]
    }
  }
  pick(i: number, n: number, ply: number): number {
    const buf = this.bufs[ply], ord = this.ords[ply]
    let best = i
    for (let j = i + 1; j < n; j++) if (ord[j] > ord[best]) best = j
    const m = buf[best], o = ord[best]
    buf[best] = buf[i]; ord[best] = ord[i]
    buf[i] = m; ord[i] = o
    return m
  }
  quiesce(alpha: number, beta: number, ply: number): number {
    this.tick()
    const stand = this.side ? -this.score : this.score
    if (ply >= MAX_PLY) return stand
    let best = stand
    if (best >= beta) return best
    if (best > alpha) alpha = best
    const n = pseudo(this.b, this.side, true, this.bufs[ply])
    this.order(n, ply, -1)
    for (let i = 0; i < n; i++) {
      const m = this.pick(i, n, ply)
      const k = this.b[m % 90] & 7
      if (k === 1) return MATE - ply
      if (stand + VAL[k] + 110 < alpha) continue
      const cap = this.make(m)
      const v = -this.quiesce(-beta, -alpha, ply + 1)
      this.unmake(m, cap)
      if (v > best) {
        best = v
        if (v >= beta) return v
        if (v > alpha) alpha = v
      }
    }
    return best
  }
  /** Thế này đã có trước đó: chiếu mãi thì bên chiếu thua, còn lại coi là hoà */
  repeated(check: boolean): number | null {
    const p = this.path
    for (let i = p.length - 2; i >= 0 && i >= p.length - 60; i -= 2)
      if (p[i] === this.h1) return check ? 3000 : 0
    return null
  }
  node(depth: number, alpha: number, beta: number, ply: number, nullOk: boolean): number {
    const check = inCheck(this.b, this.side)
    const rep = this.repeated(check)
    if (rep !== null) return rep
    if (check) depth++
    if (depth <= 0) return this.quiesce(alpha, beta, ply)
    this.tick()
    if (ply >= MAX_PLY - 1) return this.side ? -this.score : this.score

    const slot = this.h1 & TT_MASK
    let tt = -1
    if (this.ttKey[slot] === this.h2 && this.ttInfo[slot]) {
      tt = this.ttMove[slot]
      const flag = this.ttInfo[slot] & 3, d = this.ttInfo[slot] >> 2
      const v = this.ttVal[slot]
      if (d >= depth && Math.abs(v) < MATE - 200 && (flag === 1 || (flag === 2 && v >= beta) || (flag === 3 && v <= alpha))) return v
    }
    if (nullOk && !check && depth >= 3 && Math.abs(beta) < MATE - 200 && (this.side ? -this.score : this.score) >= beta) {
      this.path.push(this.h1)
      this.h1 ^= TURN
      this.side = this.side ? 0 : 1
      let v = 0
      try {
        v = -this.node(depth - 3, -beta, -beta + 1, ply + 1, false)
      } finally {
        this.side = this.side ? 0 : 1
        this.h1 ^= TURN
        this.path.pop()
      }
      if (v >= beta && v < MATE - 200) return v
    }

    const n = pseudo(this.b, this.side, false, this.bufs[ply])
    this.order(n, ply, tt)
    let best = -MATE + ply // hết nước đi cũng là thua
    let bestMove = -1
    let flag = 3
    for (let i = 0; i < n; i++) {
      const m = this.pick(i, n, ply)
      if ((this.b[m % 90] & 7) === 1) return MATE - ply
      const cap = this.make(m)
      let v: number
      if (i === 0) v = -this.node(depth - 1, -beta, -alpha, ply + 1, true)
      else {
        // nước đứng cuối danh sách thì ngó nông trước, có triển vọng mới tính kỹ
        const cut = depth >= 3 && i >= 6 && !cap && !check ? (i >= 18 ? 2 : 1) : 0
        v = -this.node(depth - 1 - cut, -alpha - 1, -alpha, ply + 1, true)
        if (v > alpha && (cut || v < beta)) v = -this.node(depth - 1, -beta, -alpha, ply + 1, true)
      }
      this.unmake(m, cap)
      if (v > best) {
        best = v
        bestMove = m
        if (v > alpha) {
          alpha = v
          flag = 1
        }
        if (v >= beta) {
          flag = 2
          if (!cap) {
            this.history[m] = Math.min(1 << 26, this.history[m] + depth * depth)
            if (this.killers[ply * 2] !== m) {
              this.killers[ply * 2 + 1] = this.killers[ply * 2]
              this.killers[ply * 2] = m
            }
          }
          break
        }
      }
    }
    this.ttKey[slot] = this.h2
    this.ttMove[slot] = bestMove
    this.ttVal[slot] = best
    this.ttInfo[slot] = (Math.min(depth, 63) << 2) | flag
    return best
  }
}

export interface Thought { move: Move | null; score: number; depth: number; nodes: number }

/**
 * Chọn nước cho bên đang tới lượt. noise > 0: chấm đủ từng nước rồi cộng nhiễu, để máy yếu đi và ván nào cũng khác.
 */
export function search(moves: string, lim: Limits, noise: number, rnd: () => number): Thought {
  const s = new Search(moves, lim)
  let root = s.options().map(({ m, gain }) => ({ m, gain, code: m.from * 90 + m.to, v: 0, n: (rnd() - 0.5) * 2 * noise }))
  if (!root.length) return { move: null, score: -MATE, depth: 0, nodes: 0 }
  // xếp sẵn: ăn quân lớn trước
  root.sort((x, y) => y.gain - x.gain)
  let best = root[0], done = 0
  try {
    for (let d = 1; d <= lim.depth; d++) {
      let alpha = -MATE
      let top = root[0], topV = -Infinity
      const vals = new Map<number, number>()
      for (const r of root) {
        const cap = s.make(r.code)
        let v: number
        if (noise > 0 || topV === -Infinity) v = -s.node(d - 1, -MATE, noise > 0 ? MATE : -alpha, 1, true)
        else {
          v = -s.node(d - 1, -alpha - 1, -alpha, 1, true)
          if (v > alpha) v = -s.node(d - 1, -MATE, -alpha, 1, true)
        }
        s.unmake(r.code, cap)
        vals.set(r.code, v)
        // không để nhiễu làm bỏ lỡ chiếu hết hoặc tự nộp tướng
        const seen = Math.abs(v) > MATE - 200 ? v : v + r.n
        if (seen > topV) {
          topV = seen
          top = r
        }
        if (v > alpha) alpha = v
      }
      for (const r of root) r.v = vals.get(r.code)! + (noise > 0 ? r.n : 0)
      best = top
      best.v = vals.get(top.code)!
      done = d
      root = [best, ...root.filter((x) => x !== best).sort((x, y) => y.v - x.v)]
      if (Math.abs(best.v) > MATE - 200) break
    }
  } catch (e) {
    if (!(e instanceof Stop)) throw e
  }
  return { move: best.m, score: best.v, depth: done, nodes: s.nodes }
}

/** Sức chơi từng mức. quick: bản tính gọn theo số thế cờ, chạy được ngay trên luồng chính. */
export function think(moves: string, level: number, rnd: () => number, quick = false): Thought {
  const opening = moves.length < 8 * 4
  if (level <= 1) return search(moves, { depth: 2, nodes: quick ? 8_000 : 60_000, until: Infinity }, 110, rnd)
  if (level === 2) return search(moves, { depth: 3, nodes: quick ? 20_000 : 250_000, until: quick ? Infinity : Date.now() + 1500 }, 18, rnd)
  if (opening) return search(moves, { depth: 4, nodes: quick ? 60_000 : 900_000, until: quick ? Infinity : Date.now() + 1500 }, 8, rnd)
  return search(moves, { depth: 24, nodes: quick ? 60_000 : 20_000_000, until: quick ? Infinity : Date.now() + 1800 }, 0, rnd)
}

export const quickMove = (moves: string, level: number, rnd: () => number): Move | null => think(moves, level, rnd, true).move
