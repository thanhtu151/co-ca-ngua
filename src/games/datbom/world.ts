// "Bom Dưa Hấu": sân chơi là hàm thuần của (seed, nhật ký sự kiện).
//
// Mỗi máy chỉ gửi vài sự kiện nhỏ (đặt bom, đá bom, nhặt đồ, trúng nước dưa) rồi tự dựng lại cả sân bằng derive().
// Bom nổ lúc nào, nổ lan tới đâu, sọt nào vỡ, rơi ra gì đều suy ra được, nên không máy nào phải gửi kết quả
// và sự kiện tới trễ hay sai thứ tự thì mọi máy vẫn ra cùng một sân.
// Mọi mốc thời gian ở đây là ms tính từ lúc hiệp bắt đầu.

export const W = 13
export const H = 11
export const CELLS = W * H
export const SEATS = 4
export const FUSE_MS = 2_200
export const FLAME_MS = 420
/** Bom trúng nước dưa của quả khác thì nổ theo sau chừng này */
export const CHAIN_MS = 90
/** Từ lúc này gạch rơi dần từ ngoài vào trong */
export const CLOSE_FROM = 70_000
export const CLOSE_STEP = 210
const KICK_SPEED = 9 // ô/giây
/** Bom hồn ma ném vào bay trên trời chừng này mới chạm đất */
export const TOSS_MS = 400
export const GHOST_COOLDOWN = 3_500
export const GHOST_RANGE = 1

export const START_BOMBS = 2
export const START_RANGE = 2
const MAX_BOMBS = 6
const MAX_RANGE = 7
const MAX_SHOES = 4

/** Hướng: 0 lên, 1 phải, 2 xuống, 3 trái */
export const DX = [0, 1, 0, -1]
export const DY = [-1, 0, 1, 0]

/** b: thêm bom, r: nước dưa bắn xa hơn, v: chạy nhanh, s: nón lá đỡ một lần, k: đá được bom */
export type Item = 'b' | 'r' | 'v' | 's' | 'k'

export interface Ev {
  id: string
  s: number // ghế
  t: number
  y: 'b' | 'k' | 'p' | 'h' | 'd' // đặt bom, đá bom, nhặt đồ, nón lá đỡ hộ, bị loại
  c: number // ô xảy ra
  r?: number // b: tầm nổ
  g?: number // b: 1 = hồn ma ném vào
  b?: string // k: id của bom
  to?: number // k: ô bom dừng lại
  by?: number // d: ghế đặt bom, -1 = bị gạch rơi trúng
}

export interface Bomb {
  id: string
  s: number
  c: number
  r: number
  ghost: boolean
  from: number // lúc nằm trên sân (bom ném thì là lúc chạm đất)
  at: number // lúc nổ
  kicks: { t: number; from: number; to: number }[]
}

export interface Blast {
  id: string
  s: number
  t: number
  c: number
  arms: number[] // số ô nước dưa bắn tới theo 4 hướng
  cells: number[]
}

export interface Drop {
  c: number
  item: Item
  from: number
  until: number // bị nhặt, bị nổ hoặc bị gạch đè
  by: number // ghế đã nhặt, -1 nếu không ai
}

export interface Stats {
  bombs: number
  range: number
  shoes: number
  shield: number
  kick: boolean
  hitAt: number // lần nón lá đỡ gần nhất
  dead: number // lúc bị loại, Infinity nếu còn
  deadCell: number
  by: number
}

export interface World {
  crate: number[] // lúc sọt biến mất; -Infinity = vốn không có sọt
  drops: (Drop | undefined)[] // theo ô
  bombs: Bomb[]
  blasts: Blast[]
  stats: Stats[]
}

export const cellAt = (x: number, y: number) => y * W + x
export const xOf = (c: number) => c % W
export const yOf = (c: number) => Math.floor(c / W)
export const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H
export const isPillar = (c: number) => xOf(c) % 2 === 1 && yOf(c) % 2 === 1

/** Lúc gạch rơi xuống từng ô, xoắn ốc từ góc trên bên trái vào giữa */
export const CLOSE_AT: number[] = (() => {
  const at = Array(CELLS).fill(-Infinity) // trụ: chắn từ đầu
  const seen = Array(CELLS).fill(false)
  let x = 0
  let y = 0
  let d = 1
  let n = 0
  for (let i = 0; i < CELLS; i++) {
    const c = cellAt(x, y)
    seen[c] = true
    if (!isPillar(c)) at[c] = CLOSE_FROM + CLOSE_STEP * n++
    if (!inside(x + DX[d], y + DY[d]) || seen[cellAt(x + DX[d], y + DY[d])]) d = (d + 1) % 4
    x += DX[d]
    y += DY[d]
  }
  return at
})()
/** Lúc ô cuối cùng bị lấp: tới đây hiệp chắc chắn đã xong */
export const CLOSE_END = Math.max(...CLOSE_AT)

function rng(seed: number): () => number {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const SPAWNS = [cellAt(0, 0), cellAt(W - 1, H - 1), cellAt(W - 1, 0), cellAt(0, H - 1)]

const DECK: Item[] = ['b', 'b', 'b', 'r', 'r', 'r', 'v', 'v', 's', 'k']

export interface Field {
  crates: boolean[]
  hidden: (Item | undefined)[]
}

const fields = new Map<number, Field>()

/** Sọt đối xứng bốn góc để không ai được lợi chỗ đứng; đồ trong sọt thì ngẫu nhiên */
export function field(seed: number): Field {
  const old = fields.get(seed)
  if (old) return old
  const rnd = rng(seed)
  const crates = Array(CELLS).fill(false)
  const hidden: (Item | undefined)[] = Array(CELLS).fill(undefined)
  for (let y = 0; y <= (H - 1) / 2; y++)
    for (let x = 0; x <= (W - 1) / 2; x++) {
      const on = rnd() < 0.68
      if (x + y <= 1 || isPillar(cellAt(x, y)) || !on) continue
      for (const [a, b] of [[x, y], [W - 1 - x, y], [x, H - 1 - y], [W - 1 - x, H - 1 - y]]) crates[cellAt(a, b)] = true
    }
  for (let c = 0; c < CELLS; c++) if (crates[c] && rnd() < 0.42) hidden[c] = DECK[Math.floor(rnd() * DECK.length)]
  if (fields.size > 8) fields.clear()
  const f = { crates, hidden }
  fields.set(seed, f)
  return f
}

/** Vị trí bom (số lẻ khi đang lăn) */
export function bombPos(b: Bomb, t: number): { x: number; y: number; rolling: boolean } {
  let c = b.c
  for (const k of b.kicks) {
    if (k.t > t) break
    const dist = Math.abs(xOf(k.to) - xOf(k.from)) + Math.abs(yOf(k.to) - yOf(k.from))
    const p = dist ? ((t - k.t) / 1000) * KICK_SPEED / dist : 1
    if (p < 1) return { x: xOf(k.from) + (xOf(k.to) - xOf(k.from)) * p, y: yOf(k.from) + (yOf(k.to) - yOf(k.from)) * p, rolling: true }
    c = k.to
  }
  return { x: xOf(c), y: yOf(c), rolling: false }
}

export function bombCell(b: Bomb, t: number): number {
  const p = bombPos(b, t)
  return cellAt(Math.round(p.x), Math.round(p.y))
}

export function derive(seed: number, events: Ev[]): World {
  const f = field(seed)
  const evs = [...events].sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1))
  const crate = f.crates.map((on, c) => (on ? CLOSE_AT[c] : -Infinity))
  const drops: (Drop | undefined)[] = Array(CELLS).fill(undefined)
  const picks = new Map<number, Ev[]>()
  const bombs: Bomb[] = []
  const byId = new Map<string, Bomb>()
  for (const e of evs) {
    if (e.y === 'b') {
      const from = e.t + (e.g ? TOSS_MS : 0)
      const b: Bomb = { id: e.id, s: e.s, c: e.c, r: e.r || 1, ghost: !!e.g, from, at: from + FUSE_MS, kicks: [] }
      bombs.push(b)
      byId.set(e.id, b)
    } else if (e.y === 'p') picks.set(e.c, [...(picks.get(e.c) || []), e])
  }
  for (const e of evs) if (e.y === 'k' && e.b && e.to !== undefined) byId.get(e.b)?.kicks.push({ t: e.t, from: e.c, to: e.to })

  /** Người nhặt món ở ô c sớm nhất, trước mốc t */
  const taker = (d: Drop, t: number) => picks.get(d.c)?.find((e) => e.t >= d.from && e.t < Math.min(t, d.until))
  const expose = (c: number, t: number) => {
    crate[c] = t
    const item = f.hidden[c]
    if (item) drops[c] = { c, item, from: t + FLAME_MS, until: CLOSE_AT[c], by: -1 }
  }

  const blasts: Blast[] = []
  const pending = new Set(bombs)
  while (pending.size) {
    let b!: Bomb
    for (const x of pending) if (!b || x.at < b.at) b = x
    pending.delete(b)
    const T = b.at
    const c0 = bombCell(b, T)
    if (T >= CLOSE_AT[c0]) continue // bị gạch đè, xịt luôn
    const cells = [c0]
    const arms = [0, 0, 0, 0]
    for (let d = 0; d < 4; d++)
      for (let i = 1; i <= b.r; i++) {
        const x = xOf(c0) + DX[d] * i
        const y = yOf(c0) + DY[d] * i
        if (!inside(x, y)) break
        const c = cellAt(x, y)
        if (T >= CLOSE_AT[c]) break // trụ hoặc gạch đã rơi
        cells.push(c)
        arms[d] = i
        // sọt vừa vỡ cùng lúc bởi quả khác vẫn chắn, để kết quả không phụ thuộc thứ tự
        if (crate[c] >= T && f.crates[c]) break
      }
    // sọt ngay dưới bom chỉ xảy ra khi tin tới trễ, bỏ qua
    for (const c of cells) {
      if (f.crates[c] && crate[c] > T) expose(c, T)
      const it = drops[c]
      if (it && it.from <= T && it.until > T && !taker(it, T)) it.until = T
    }
    for (const o of pending) if (o.from <= T && o.at > T + CHAIN_MS && cells.includes(bombCell(o, T))) o.at = T + CHAIN_MS
    blasts.push({ id: b.id, s: b.s, t: T, c: c0, arms, cells })
  }

  const stats: Stats[] = Array.from({ length: SEATS }, () => ({
    bombs: START_BOMBS, range: START_RANGE, shoes: 0, shield: 0, kick: false, hitAt: -Infinity, dead: Infinity, deadCell: -1, by: -1,
  }))
  for (const d of drops) {
    if (!d) continue
    const e = taker(d, Infinity)
    if (!e) continue
    d.until = e.t
    d.by = e.s
    const st = stats[e.s]
    if (d.item === 'b') st.bombs = Math.min(MAX_BOMBS, st.bombs + 1)
    else if (d.item === 'r') st.range = Math.min(MAX_RANGE, st.range + 1)
    else if (d.item === 'v') st.shoes = Math.min(MAX_SHOES, st.shoes + 1)
    else if (d.item === 's') st.shield++
    else st.kick = true
  }
  for (const e of evs) {
    const st = stats[e.s]
    if (e.y === 'h') {
      st.shield = Math.max(0, st.shield - 1)
      st.hitAt = e.t
    } else if (e.y === 'd' && st.dead === Infinity) Object.assign(st, { dead: e.t, deadCell: e.c, by: e.by ?? -1 })
  }
  return { crate, drops, bombs, blasts, stats }
}

export const speedOf = (st: Stats) => 4.3 + st.shoes * 0.55 // ô/giây

/** Trụ, sọt hoặc gạch rơi đang chắn ô này */
export function walled(w: World, c: number, t: number): boolean {
  return t >= CLOSE_AT[c] || t < w.crate[c]
}

export function bombOn(w: World, c: number, t: number): Bomb | undefined {
  return w.bombs.find((b) => t >= b.from && t < b.at && bombCell(b, t) === c)
}

export function flameOn(w: World, c: number, t: number): Blast | undefined {
  return w.blasts.find((b) => t >= b.t && t < b.t + FLAME_MS && b.cells.includes(c))
}

export function dropOn(w: World, c: number, t: number): Drop | undefined {
  const d = w.drops[c]
  return d && t >= d.from && t < d.until ? d : undefined
}

/** Số bom của ghế s còn nằm trên sân (không tính bom hồn ma) */
export function bombsOut(w: World, s: number, t: number): number {
  return w.bombs.filter((b) => b.s === s && !b.ghost && t >= b.from && t < b.at).length
}
