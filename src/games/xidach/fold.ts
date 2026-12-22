// Hình học của việc nặn bài: nhấc mép lá bài úp lên thì phần giấy lật qua đường gấp, để lộ mặt trong
import { CH, CW, PIPS, SIDE_X, isFace } from './pips'
import { RANKS, cardName, evaluate, rankOf } from './logic'

export type Pt = [number, number]
/** Mép đang nhấc: 0 trái, 1 phải, 2 dưới, 3 trên */
export type Edge = 0 | 1 | 2 | 3

const RECT: Pt[] = [[0, 0], [CW, 0], [CW, CH], [0, CH]]

export interface Fold {
  /** phần lưng bài còn nằm yên */
  rest: Pt[]
  /** phần đã nhấc lên, theo toạ độ lúc còn nằm */
  flap: Pt[]
  /** tỉ lệ diện tích đã nhấc, 0..1 */
  open: number
  /** ma trận CSS đặt mặt bài lên phần giấy đã lật */
  matrix: [number, number, number, number, number, number]
}

const area = (p: Pt[]) => Math.abs(p.reduce((a, [x, y], i) => a + x * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * y, 0)) / 2

function cut(poly: Pt[], side: (p: Pt) => number): Pt[] {
  const out: Pt[] = []
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]
    const da = side(a)
    const db = side(b)
    if (da >= 0) out.push(a)
    if (da * db < 0) {
      const t = da / (da - db)
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    }
  })
  return out
}

/** Điểm `from` trên mép lá bài được kéo tới `to` */
export function foldAt(from: Pt, to: Pt): Fold | null {
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  const len = Math.hypot(dx, dy)
  if (len < 1) return null
  const nx = dx / len
  const ny = dy / len
  const m = ((from[0] + to[0]) / 2) * nx + ((from[1] + to[1]) / 2) * ny
  const side = ([x, y]: Pt) => m - (x * nx + y * ny)
  const flap = cut(RECT, side)
  if (flap.length < 3) return null
  const rest = cut(RECT, (p) => -side(p))
  const a = 1 - 2 * nx * nx
  const b = -2 * nx * ny
  return { flap, rest, open: area(flap) / (CW * CH), matrix: [-a, -b, b, 1 - 2 * ny * ny, a * CW + 2 * m * nx, b * CW + 2 * m * ny] }
}

export const inFlap = (f: Fold, [x, y]: Pt) => {
  let sign = 0
  return f.flap.every(([ax, ay], i) => {
    const [bx, by] = f.flap[(i + 1) % f.flap.length]
    const s = Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax))
    if (!s) return true
    if (!sign) sign = s
    return s === sign
  })
}

export function nearestEdge([x, y]: Pt): { edge: Edge; from: Pt } {
  const d = [x, CW - x, CH - y, y]
  const edge = d.indexOf(Math.min(...d)) as Edge
  return { edge, from: edge === 0 ? [0, y] : edge === 1 ? [CW, y] : edge === 2 ? [x, CH] : [x, 0] }
}

/** Nhấc thẳng từ một mép để lộ đúng tỉ lệ `open` */
export function foldFrom(edge: Edge, open: number): Fold | null {
  const go = 2 * open * (edge < 2 ? CW : CH)
  // hơi chéo tay cho tự nhiên
  if (edge === 0) return foldAt([0, CH * 0.6], [go, CH * 0.6 - go * 0.12])
  if (edge === 1) return foldAt([CW, CH * 0.6], [CW - go, CH * 0.6 - go * 0.12])
  if (edge === 2) return foldAt([CW * 0.6, CH], [CW * 0.6 - go * 0.1, CH - go])
  return foldAt([CW * 0.6, 0], [CW * 0.6 - go * 0.1, go])
}

/** Người nặn giỏi nhìn mép là đoán được: đọc giúp những gì vừa lộ ra */
export function readPeel(f: Fold, edge: Edge, card: number): string {
  const rank = rankOf(card)
  const xs = [SIDE_X, 0.5, 1 - SIDE_X]
  // mặt bài soi gương so với lưng; cách xếp nút đối xứng nên dùng chung toạ độ
  if (edge < 2) {
    const x = (edge === 0 ? SIDE_X : 1 - SIDE_X) * CW
    if (![0.19, 0.4, 0.5, 0.6, 0.81].every((y) => inFlap(f, [x, y * CH]))) return ''
    if (isFace(rank)) return 'Có viền! J, Q hoặc K'
    const n = PIPS[rank].filter((p) => p[0] === SIDE_X).length
    return n === 0 ? 'Trắng bìa! Át, 2 hoặc 3' : n === 2 ? 'Cạnh có 2 nút: 4 hoặc 5' : n === 3 ? 'Cạnh có 3 nút: 6, 7 hoặc 8' : 'Cạnh có 4 nút: 9 hoặc 10'
  }
  const y = (edge === 3 ? 0.19 : 0.81) * CH
  if (!xs.every((x) => inFlap(f, [x * CW, y]))) return ''
  if (isFace(rank)) return 'Có viền! J, Q hoặc K'
  return rank === 0 ? 'Trống trơn: Át!' : rank < 3 ? '1 nút ở giữa: 2 hoặc 3' : '2 nút: từ 4 tới 10'
}

/** Trước khi nặn: ra lá nào thì đẹp, lá nào thì quắc */
export function odds(known: number[]): string {
  if (!known.length) return 'Kéo mép lá bài để nặn từ từ'
  if (known.length === 1) {
    const r = rankOf(known[0])
    if (r === 0) return 'Đang có Át! Ra 10, J, Q, K là xì dách, ra Át nữa là xì bàng'
    if (r >= 9) return `Đang có ${cardName(known[0])}. Ra Át là xì dách!`
    return `Đang có ${cardName(known[0])}, nặn tiếp lá này`
  }
  const now = evaluate(known).pts
  const kinds = RANKS.map((_, r) => evaluate([...known, r]))
  const bad = kinds.map((v, r) => (v.kind === 'quac' ? r : -1)).filter((r) => r >= 0)
  const head = `Đang ${now} điểm.`
  if (known.length === 4 && bad.length < 13) return `${head} ${bad.length ? `Dưới ${RANKS[Math.min(...bad.filter((r) => r > 0))]} là ngũ linh!` : 'Lá nào cũng ra ngũ linh!'}`
  if (bad.length === 13) return `${head} Lá nào cũng quắc…`
  if (!bad.length) return `${head} Lá nào cũng an toàn`
  const jack = kinds.map((v, r) => (v.kind !== 'quac' && v.pts === 21 && r < 9 ? r : -1)).find((r) => r >= 0)
  const low = Math.min(...bad.filter((r) => r > 0))
  return `${head} ${low >= 9 ? 'Ra lá 10 điểm' : `Từ ${RANKS[low]} trở lên`} là quắc${jack !== undefined && jack >= 0 ? `, ra ${RANKS[jack] === 'A' ? 'Át' : RANKS[jack]} là đúng 21` : ''}`
}
