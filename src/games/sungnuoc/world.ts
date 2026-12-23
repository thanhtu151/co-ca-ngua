// "Bắn Súng Nước": phần chung của trận là hàm thuần của (trận, nhật ký sự kiện, thời điểm).
//
// Nhật ký chỉ có việc lớn: ai ướt sũng, ai nhặt đồ, ai ném bóng nước. Tia nước không ghi vào nhật ký mà mỗi máy
// tự dựng từ tin di chuyển (sim.ts); máy của người bị bắn quyết định mình ướt bao nhiêu.
// Sự kiện tới trễ hay sai thứ tự thì mọi máy vẫn ra cùng một điểm số.
// Mọi mốc thời gian là ms tính từ lúc trận bắt đầu.
import type { Pt } from '../../lib/motion'
import { H, W, type Field } from './map'

export const SEATS = 8
export const DOWN_MS = 3_000 // ướt sũng thì về thay áo chừng này
export const SAFE_MS = 1_500 // áo mới, chưa ai làm ướt được
export const ITEM_MS = 11_000 // nhặt xong bao lâu thì đồ mọc lại
export const COAT_MS = 9_000 // áo mưa dùng được bao lâu
export const MAX_BALLOONS = 2
export const THROW_R = 6.5 // ném bóng nước xa nhất
export const SPLASH_R = 1.75
export const SPOT_R = 0.75
/** Có từ chừng này điểm và đang dẫn đầu một mình thì đội vương miện */
export const CROWN_MIN = 2
/** Thả cảm xúc cách nhau ít nhất chừng này */
export const MOOD_GAP = 900
export const MOOD_MS = 2_400
export const MOODS = ['😜 Lêu lêu!', '😂 Ha ha!', '😡 Nhớ mặt nha!', '🙏 Tha đi mà!', '💪 Vô đây!', '💙 Cảm ơn!']
export const flyMs = (d: number) => 260 + d * 75

export interface Ev {
  id: string
  s: number // ghế
  t: number
  /** u ướt sũng, n nhặt đồ, q ném bóng nước, m thả cảm xúc */
  e: 'u' | 'n' | 'q' | 'm'
  k: number // áo thứ mấy (số lần đã ướt sũng)
  by?: number // u: ai bắn
  i?: number // u: chỗ mặc áo mới, n: chỗ đồ, m: cảm xúc nào
  x?: number // u: chỗ đứng, q: chỗ ném
  y?: number
  u?: number // q: chỗ bóng rơi
  v?: number
}
export type ItemKind = 'balloon' | 'coat'

export interface Shot {
  id: string
  s: number
  x0: number
  y0: number
  x: number
  y: number
  t0: number
  t1: number
}
export interface Fx {
  id: string
  t: number
  type: 'soak' | 'pick'
  s: number // người được lợi: người bắn, người nhặt
  to: number // người bị ướt
  x: number
  y: number
  pts: number
  item?: ItemKind
  revenge?: boolean // trả được thù
  streak?: number // đã hạ liền mấy người mà chưa ướt sũng
}
export interface World {
  score: number[]
  downs: number[] // cũng là số thứ tự chiếc áo đang mặc
  bornAt: number[] // lúc mặc áo hiện tại, có thể ở tương lai khi đang thay áo
  spawn: number[]
  diedAt: Pt[]
  balloons: number[]
  coat: number[] // áo mưa dùng tới lúc nào
  taken: { n: number; at: number }[] // từng chỗ đồ: đã nhặt mấy lần, có lại lúc nào
  crown: number // ghế đang đội vương miện, -1 = chưa ai
  grudge: number[] // ai vừa làm mình ướt sũng: hạ lại người đó được thêm điểm, -1 = không có thù
  streak: number[]
  mood: { i: number; t: number }[]
  shots: Shot[]
  fx: Fx[]
}
export interface Match {
  players: number[]
  team: number[]
  dur: number
  rid: string
  map: Field
}

export const foes = (m: Match, a: number, b: number) => a !== b && (m.team[a] < 0 || m.team[a] !== m.team[b])
/** Trước cả lúc đếm ngược */
const LONG_AGO = -1e6
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/** Món đồ đang nằm ở một chỗ: xoay vòng cố định theo trận nên mọi máy thấy giống nhau */
export function itemAt(m: Match, w: World, i: number, t: number): ItemKind | null {
  if (t < w.taken[i].at) return null
  let h = i * 7 + w.taken[i].n * 5
  for (const c of m.rid) h = (h * 31 + c.charCodeAt(0)) % 9973
  return h % 3 === 0 ? 'coat' : 'balloon'
}

function fresh(m: Match): World {
  const z = () => Array(SEATS).fill(0) as number[]
  // chia đều chỗ xuất phát; chơi đội thì mỗi đội một nửa xóm
  const spawn = z()
  const sides = [[0, 4, 3, 7], [1, 5, 2, 6]] // nửa trái, nửa phải
  const used = [0, 0]
  m.players.forEach((p, n) => {
    const t = m.team[p] >= 0 ? m.team[p] : n % 2
    spawn[p] = sides[t][used[t]++ % 4]
  })
  return {
    score: z(), downs: z(), bornAt: Array(SEATS).fill(LONG_AGO), spawn, diedAt: Array.from({ length: SEATS }, () => ({ x: W / 2, y: H / 2 })),
    balloons: Array(SEATS).fill(1), coat: Array(SEATS).fill(LONG_AGO), taken: m.map.spots.map((_, i) => ({ n: 0, at: 2_000 + i * 400 })), crown: -1,
    grudge: Array(SEATS).fill(-1), streak: z(), mood: Array.from({ length: SEATS }, () => ({ i: 0, t: LONG_AGO })), shots: [], fx: [],
  }
}

/** Dựng trận theo thời gian. Có sự kiện chen vào quá khứ thì tự dựng lại từ đầu. */
export class Sim {
  readonly m: Match
  private evs: Ev[] = []
  private w: World
  private done = -Infinity
  private next = 0

  constructor(m: Match) {
    this.m = m
    this.w = fresh(m)
  }

  setEvents(all: Ev[]) {
    const evs = [...all].sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    let same = evs.length >= this.next
    for (let i = 0; same && i < this.next; i++) same = evs[i].id === this.evs[i].id
    this.evs = evs
    if (!same) {
      this.w = fresh(this.m)
      this.next = 0
    }
    this.run()
  }

  at(t: number): World {
    if (t > this.done) this.done = t
    this.run()
    return this.w
  }

  private run() {
    const end = Math.min(this.done, this.m.dur)
    while (this.next < this.evs.length && this.evs[this.next].t <= end) this.apply(this.evs[this.next++])
  }

  private apply(e: Ev) {
    const { w, m } = this
    const { s, t } = e
    // trêu nhau thì lúc đang thay áo vẫn được
    if (e.e === 'm') {
      if (m.players.includes(s) && t - w.mood[s].t >= MOOD_GAP && MOODS[e.i ?? -1]) w.mood[s] = { i: e.i!, t }
      return
    }
    // tin của chiếc áo cũ, hoặc lúc đang thay áo, thì bỏ
    if (!m.players.includes(s) || e.k !== w.downs[s] || t < w.bornAt[s]) return
    const x = clamp(e.x ?? W / 2, 0, W)
    const y = clamp(e.y ?? H / 2, 0, H)
    if (e.e === 'u') {
      const by = e.by ?? -1
      if (!m.players.includes(by) || !foes(m, by, s) || t < w.bornAt[s] + SAFE_MS) return
      const revenge = w.grudge[by] === s
      const pts = 1 + (w.crown === s ? 1 : 0) + (revenge ? 1 : 0)
      if (revenge) w.grudge[by] = -1
      w.grudge[s] = by
      w.streak[s] = 0
      w.streak[by]++
      w.score[by] += pts
      w.downs[s]++
      w.bornAt[s] = t + DOWN_MS
      w.spawn[s] = clamp(Math.round(e.i ?? 0), 0, m.map.spawns.length - 1)
      w.diedAt[s] = { x, y }
      w.balloons[s] = Math.max(1, w.balloons[s])
      w.coat[s] = LONG_AGO
      const [a, b] = [...m.players].sort((p, q) => w.score[q] - w.score[p])
      w.crown = w.score[a] >= CROWN_MIN && w.score[a] > (w.score[b] ?? 0) ? a : -1
      w.fx.push({ id: e.id, t, type: 'soak', s: by, to: s, x, y, pts, revenge, streak: w.streak[by] })
    } else if (e.e === 'n') {
      const spot = w.taken[e.i ?? -1]
      const kind = spot && itemAt(m, w, e.i!, t)
      if (!kind || (kind === 'balloon' && w.balloons[s] >= MAX_BALLOONS)) return
      if (kind === 'coat') w.coat[s] = t + COAT_MS
      else w.balloons[s]++
      spot.n++
      spot.at = t + ITEM_MS
      w.fx.push({ id: e.id, t, type: 'pick', s, to: s, ...m.map.spots[e.i!], pts: 0, item: kind })
    } else if (e.e === 'q' && w.balloons[s] > 0) {
      const dx = (e.u ?? x) - x
      const dy = (e.v ?? y) - y
      const far = Math.hypot(dx, dy)
      const d = Math.min(THROW_R, far)
      const k = far ? d / far : 0
      w.balloons[s]--
      w.shots.push({ id: e.id, s, x0: x, y0: y, x: clamp(x + dx * k, 0.2, W - 0.2), y: clamp(y + dy * k, 0.2, H - 0.2), t0: t, t1: Math.ceil(t + flyMs(d)) })
    }
  }
}

export const isUp = (w: World, s: number, t: number) => t >= w.bornAt[s]
export const isSafe = (w: World, s: number, t: number) => t < w.bornAt[s] + SAFE_MS
