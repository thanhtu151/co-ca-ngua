// Luật cờ vua thuần (không biết gì về phòng chơi): sinh nước đi, đi/lùi, chiếu, hoà.
// Ô đánh số 0..63 theo thứ tự FEN: 0 = a8, 7 = h8, 56 = a1, 63 = h1.
// Quân: 1..6 = Tốt, Mã, Tượng, Xe, Hậu, Vua; số dương là Trắng, số âm là Đen.
// Kiểm bằng perft trong tests/covua.test.ts.

export type Side = 1 | -1
export const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6
export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

export interface Pos {
  b: number[]
  side: Side
  castle: number // bit 1: K, 2: Q, 4: k, 8: q
  ep: number // ô bắt tốt qua đường, -1 nếu không có
  half: number
  full: number
  kings: [number, number] // vua trắng, vua đen
}
export interface Move {
  from: number
  to: number
  promo: number // 0 hoặc N/B/R/Q
}

const GLYPH = '.PNBRQK'
export const fileOf = (s: number) => s & 7
export const rowOf = (s: number) => s >> 3
export const sqName = (s: number) => 'abcdefgh'[s & 7] + (8 - (s >> 3))
export const sqOf = (n: string) => (8 - Number(n[1])) * 8 + 'abcdefgh'.indexOf(n[0])

export function parseFen(fen: string): Pos {
  const [rows, side, castle, ep, half, full] = fen.split(' ')
  const b: number[] = []
  for (const c of rows) {
    if (c === '/') continue
    if (c >= '1' && c <= '8') for (let i = 0; i < Number(c); i++) b.push(0)
    else b.push(GLYPH.indexOf(c.toUpperCase()) * (c === c.toUpperCase() ? 1 : -1))
  }
  return {
    b,
    side: side === 'b' ? -1 : 1,
    castle: ['K', 'Q', 'k', 'q'].reduce((a, c, i) => a | ((castle || '').includes(c) ? 1 << i : 0), 0),
    ep: ep && ep !== '-' ? sqOf(ep) : -1,
    half: Number(half) || 0,
    full: Number(full) || 1,
    kings: [b.indexOf(K), b.indexOf(-K)],
  }
}

export function toFen(p: Pos): string {
  const rows: string[] = []
  for (let r = 0; r < 8; r++) {
    let row = '', gap = 0
    for (let f = 0; f < 8; f++) {
      const x = p.b[r * 8 + f]
      if (!x) { gap++; continue }
      if (gap) row += gap
      gap = 0
      row += x > 0 ? GLYPH[x] : GLYPH[-x].toLowerCase()
    }
    rows.push(row + (gap || ''))
  }
  const c = ['K', 'Q', 'k', 'q'].filter((_, i) => p.castle & (1 << i)).join('') || '-'
  return `${rows.join('/')} ${p.side > 0 ? 'w' : 'b'} ${c} ${p.ep >= 0 ? sqName(p.ep) : '-'} ${p.half} ${p.full}`
}

const build = (dirs: [number, number][], far: boolean) =>
  Array.from({ length: 64 }, (_, s) =>
    dirs.map(([dx, dy]) => {
      const ray: number[] = []
      let x = (s & 7) + dx, y = (s >> 3) + dy
      while (x >= 0 && x < 8 && y >= 0 && y < 8) {
        ray.push(y * 8 + x)
        if (!far) break
        x += dx
        y += dy
      }
      return ray
    }).filter((r) => r.length),
  )
const DIAG: [number, number][] = [[1, 1], [1, -1], [-1, 1], [-1, -1]]
const LINE: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const JUMP: [number, number][] = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]
const KNIGHT = build(JUMP, false).map((r) => r.flat())
const KING = build([...DIAG, ...LINE], false).map((r) => r.flat())
const BISHOP = build(DIAG, true)
const ROOK = build(LINE, true)
const QUEEN = BISHOP.map((r, i) => [...r, ...ROOK[i]])

/** Ô s có đang bị quân của bên `by` nhắm tới không */
export function attacked(b: number[], s: number, by: Side): boolean {
  const f = s & 7
  const r = s + 8 * by // hàng mà tốt bên `by` đứng để ăn được ô s
  if (r >= 0 && r < 64) {
    if (f > 0 && b[r - 1] === P * by) return true
    if (f < 7 && b[r + 1] === P * by) return true
  }
  for (const t of KNIGHT[s]) if (b[t] === N * by) return true
  for (const t of KING[s]) if (b[t] === K * by) return true
  for (const ray of BISHOP[s])
    for (const t of ray) {
      const x = b[t] * by
      if (x === B || x === Q) return true
      if (x) break
    }
  for (const ray of ROOK[s])
    for (const t of ray) {
      const x = b[t] * by
      if (x === R || x === Q) return true
      if (x) break
    }
  return false
}

export const kingOf = (p: Pos, side: Side) => p.kings[side > 0 ? 0 : 1]
export const inCheck = (p: Pos, side: Side = p.side) => attacked(p.b, kingOf(p, side), -side as Side)

function pawnTo(out: Move[], from: number, to: number) {
  const r = to >> 3
  if (r === 0 || r === 7) for (const promo of [Q, N, R, B]) out.push({ from, to, promo })
  else out.push({ from, to, promo: 0 })
}

/** Nước đi chưa xét vua mình có bị chiếu sau đó hay không */
export function pseudo(p: Pos, capsOnly = false): Move[] {
  const { b, side } = p
  const out: Move[] = []
  for (let s = 0; s < 64; s++) {
    const x = b[s] * side
    if (x <= 0) continue
    if (x === P) {
      const up = -8 * side
      const one = s + up
      const row = one >> 3
      if (!b[one] && (!capsOnly || row === 0 || row === 7)) {
        pawnTo(out, s, one)
        if (!capsOnly && s >> 3 === (side > 0 ? 6 : 1) && !b[one + up]) out.push({ from: s, to: one + up, promo: 0 })
      }
      for (const d of [-1, 1]) {
        const f = (s & 7) + d
        if (f < 0 || f > 7) continue
        const t = one + d
        if (b[t] * side < 0 || t === p.ep) pawnTo(out, s, t)
      }
    } else if (x === N || x === K) {
      for (const t of (x === N ? KNIGHT : KING)[s]) {
        const y = b[t] * side
        if (y < 0 || (!y && !capsOnly)) out.push({ from: s, to: t, promo: 0 })
      }
      if (x === K && !capsOnly) {
        const [short, long] = side > 0 ? [1, 2] : [4, 8]
        const foe = -side as Side
        if (p.castle & short && !b[s + 1] && !b[s + 2] && !attacked(b, s, foe) && !attacked(b, s + 1, foe)) out.push({ from: s, to: s + 2, promo: 0 })
        if (p.castle & long && !b[s - 1] && !b[s - 2] && !b[s - 3] && !attacked(b, s, foe) && !attacked(b, s - 1, foe)) out.push({ from: s, to: s - 2, promo: 0 })
      }
    } else {
      for (const ray of (x === B ? BISHOP : x === R ? ROOK : QUEEN)[s])
        for (const t of ray) {
          const y = b[t] * side
          if (y > 0) break
          if (y < 0) {
            out.push({ from: s, to: t, promo: 0 })
            break
          }
          if (!capsOnly) out.push({ from: s, to: t, promo: 0 })
        }
    }
  }
  return out
}

const KEEP: Record<number, number> = { 60: 12, 63: 14, 56: 13, 4: 3, 7: 11, 0: 7 }
const keep = (s: number) => KEEP[s] ?? 15

export interface Undo {
  cap: number
  capSq: number
  castle: number
  ep: number
  half: number
}

/** Đi trực tiếp trên p; lùi lại bằng unmake */
export function make(p: Pos, m: Move): Undo {
  const { b, side } = p
  const x = b[m.from]
  const kind = x * side
  let capSq = m.to
  if (kind === P && m.to === p.ep && !b[m.to]) capSq = m.to + 8 * side
  const u: Undo = { cap: b[capSq], capSq, castle: p.castle, ep: p.ep, half: p.half }
  b[capSq] = 0
  b[m.from] = 0
  b[m.to] = m.promo ? m.promo * side : x
  if (kind === K) {
    p.kings[side > 0 ? 0 : 1] = m.to
    if (m.to - m.from === 2) { b[m.to - 1] = b[m.to + 1]; b[m.to + 1] = 0 }
    else if (m.from - m.to === 2) { b[m.to + 1] = b[m.to - 2]; b[m.to - 2] = 0 }
  }
  p.castle &= keep(m.from) & keep(m.to)
  p.ep = -1
  if (kind === P && Math.abs(m.to - m.from) === 16) {
    // chỉ ghi ô qua đường khi có tốt đối phương đứng cạnh, để so thế cờ lặp cho đúng
    const f = m.to & 7
    if ((f > 0 && b[m.to - 1] === -P * side) || (f < 7 && b[m.to + 1] === -P * side)) p.ep = (m.from + m.to) / 2
  }
  p.half = kind === P || u.cap ? 0 : p.half + 1
  if (side < 0) p.full++
  p.side = -side as Side
  return u
}

export function unmake(p: Pos, m: Move, u: Undo) {
  const side = (p.side = -p.side as Side)
  const { b } = p
  const x = m.promo ? P * side : b[m.to]
  b[m.to] = 0
  b[m.from] = x
  b[u.capSq] = u.cap
  if (x * side === K) {
    p.kings[side > 0 ? 0 : 1] = m.from
    if (m.to - m.from === 2) { b[m.to + 1] = b[m.to - 1]; b[m.to - 1] = 0 }
    else if (m.from - m.to === 2) { b[m.to - 2] = b[m.to + 1]; b[m.to + 1] = 0 }
  }
  p.castle = u.castle
  p.ep = u.ep
  p.half = u.half
  if (side < 0) p.full--
}

export function legal(p: Pos): Move[] {
  return pseudo(p).filter((m) => {
    const u = make(p, m)
    const ok = !inCheck(p, -p.side as Side)
    unmake(p, m, u)
    return ok
  })
}

export const toUci = (m: Move) => sqName(m.from) + sqName(m.to) + (m.promo ? 'nbrq'[m.promo - N] : '')
export const fromUci = (u: string): Move => ({ from: sqOf(u), to: sqOf(u.slice(2)), promo: u[4] ? 'nbrq'.indexOf(u[4]) + N : 0 })

/** Khoá so thế cờ lặp: vị trí quân, bên đi, quyền nhập thành, ô qua đường */
export const posKey = (p: Pos) => toFen(p).split(' ').slice(0, 4).join(' ')

/** Lực còn lại của một bên có thể chiếu hết được không (chỉ còn Vua, hoặc Vua với một Mã/Tượng thì không) */
export function canMate(p: Pos, side: Side): boolean {
  let minor = 0
  for (const v of p.b) {
    const x = v * side
    if (x === P || x === R || x === Q) return true
    if (x === N || x === B) minor++
  }
  return minor > 1
}

/** Hai bên đều không đủ quân để chiếu hết */
export function deadDraw(p: Pos): boolean {
  if (!canMate(p, 1) && !canMate(p, -1)) {
    const left = p.b.flatMap((x, s) => (x && Math.abs(x) !== K ? [{ k: Math.abs(x), c: ((s & 7) + (s >> 3)) & 1 }] : []))
    return left.length < 2 || (left.every((x) => x.k === B) && left[0].c === left[1].c)
  }
  return false
}

const VN = ['', '', 'M', 'T', 'X', 'H', 'V']
/** Ký hiệu nước đi kiểu Việt Nam: V, H, X, T, M; tốt không ghi chữ */
export function notation(p: Pos, m: Move): string {
  const k = Math.abs(p.b[m.from])
  const cap = p.b[m.to] !== 0 || (k === P && (m.from & 7) !== (m.to & 7))
  let s = ''
  if (k === K && Math.abs(m.to - m.from) === 2) s = m.to > m.from ? 'O-O' : 'O-O-O'
  else {
    if (k === P) s = cap ? sqName(m.from)[0] : ''
    else {
      s = VN[k]
      const twins = legal(p).filter((o) => o.to === m.to && o.from !== m.from && p.b[o.from] === p.b[m.from])
      if (twins.length) {
        const n = sqName(m.from)
        if (twins.every((o) => fileOf(o.from) !== fileOf(m.from))) s += n[0]
        else if (twins.every((o) => rowOf(o.from) !== rowOf(m.from))) s += n[1]
        else s += n
      }
    }
    s += (cap ? 'x' : '') + sqName(m.to) + (m.promo ? '=' + VN[m.promo] : '')
  }
  const u = make(p, m)
  if (inCheck(p)) s += legal(p).length ? '+' : '#'
  unmake(p, m, u)
  return s
}
