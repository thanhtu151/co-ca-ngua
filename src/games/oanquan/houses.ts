// Bán nhà (bán ruộng): hết một ván, ai thiếu quân để bày lại bàn thì bán ô dân của mình cho người thắng.
//
// - Bày lại phần của mình cần SHARE điểm (5 ô × 5 quân + 1 quan). Cứ thiếu HOUSE_PRICE điểm là bán một nhà
//   cho người nhiều điểm nhất ván đó. Còn thiếu lẻ từ PAWN_PRICE điểm thì cầm tạm một nhà trong đúng ván sau,
//   hết ván chia đôi quân trong nhà đó (lẻ thì chủ nhà lấy phần hơn). Thiếu dưới 5 thì được cho qua.
// - Nhà đã bán vẫn nằm bên cạnh cũ và chủ cũ vẫn bốc quân ở đó. Quân còn trong nhà lúc hết ván về chủ mới.
// - Hơn người giữ nhà mình từ HOUSE_PRICE điểm thì chuộc lại một nhà. Người thua đang giữ nhà của người thắng
//   thì trả lại nhà đó trước, hết rồi mới bán nhà mình.
// - Bán tới LOSE_AT nhà là thua hẳn.
// Nguồn: https://mancala.fandom.com/wiki/%C3%94_%C4%82n_Quan (cầm ruộng, bán ruộng, chuộc ruộng, bán 3-4 ô là thua).
// Trang đó viết cho 2 người và không nói thiếu dưới 5, chia lẻ, chơi 3-4 người, giới hạn số ván: các chỗ này tự chọn.
import type { OQState } from './engine'

export const SHARE = 35
export const HOUSE_PRICE = 10
export const PAWN_PRICE = 5
export const HOUSES = 5
export const LOSE_AT = 3
export const MATCH_ROUNDS = 5
/** Lựa chọn ở phòng chờ */
export const HOUSE_CHOICES: [string, string][] = [
  ['on', `Có, tối đa ${MATCH_ROUNDS} ván`],
  ['off', 'Không, chơi một ván'],
]
export const HOUSE_DEFAULT = 'on'

/** Khoản phải trả: bán đứt n nhà, hoặc cầm tạm (pawn) một nhà */
export interface OQSale { seat: number; to: number; n: number; pawn: boolean }
/** Một lần nhà đổi chủ: seat là chủ gốc, to là người mua, người nhận cầm, hoặc người trả lại (back) */
export interface OQDeed { kind: 'sell' | 'pawn' | 'back'; seat: number; to: number; cell: number }

export interface OQMatch {
  round: number
  max: number
  /** play: đang chơi; sell: người thua chọn nhà để bán; ready: chờ vào ván sau */
  phase: 'play' | 'sell' | 'ready'
  /** ghế đang giữ từng ô đã bán, -1 nếu chưa bán */
  keep: number[]
  /** ghế nhận cầm từng ô trong ván này, -1 nếu không */
  pawn: number[]
  /** các khoản còn phải bán, người đầu danh sách chọn trước */
  sales: OQSale[]
  /** nhà đổi chủ sau ván vừa rồi */
  deeds: OQDeed[]
  /** tổng điểm các ván theo ghế */
  total: number[]
}

type Sides = number[]
const cellsOf = (sides: Sides, seat: number) => {
  const k = sides.indexOf(seat)
  return k < 0 ? [] : [1, 2, 3, 4, 5].map((j) => k * 6 + j)
}

export const newMatch = (cells: number): OQMatch => ({
  round: 1, max: MATCH_ROUNDS, phase: 'play', keep: Array(cells).fill(-1), pawn: Array(cells).fill(-1), sales: [], deeds: [], total: [0, 0, 0, 0],
})

export const unsold = (sides: Sides, keep: number[], seat: number) => cellsOf(sides, seat).filter((c) => keep[c] < 0)
export const soldBy = (sides: Sides, keep: number[], seat: number) => HOUSES - unsold(sides, keep, seat).length
/** Số nhà đang có: nhà mình chưa bán cộng nhà mua được */
export const houseCount = (sides: Sides, keep: number[], seat: number) =>
  unsold(sides, keep, seat).length + keep.filter((x) => x === seat).length

/** Tính ai chuộc, ai phải bán sau một ván */
export function settle(sides: Sides, players: number[], scores: number[], keep0: number[], last: boolean) {
  const keep = keep0.slice()
  const deeds: OQDeed[] = []
  const sales: OQSale[] = []
  const order = [...players].sort((a, b) => scores[b] - scores[a] || players.indexOf(a) - players.indexOf(b))
  const giveBack = (seat: number, holder: number) => {
    const cell = cellsOf(sides, seat).find((c) => keep[c] === holder)
    if (cell === undefined) return false
    keep[cell] = -1
    deeds.push({ kind: 'back', seat, to: holder, cell })
    return true
  }
  for (const p of order) {
    const holder = [...order].reverse().find((h) => scores[p] - scores[h] >= HOUSE_PRICE && cellsOf(sides, p).some((c) => keep[c] === h))
    if (holder !== undefined) giveBack(p, holder)
  }
  const top = order[0]
  for (const p of [...order].reverse()) {
    if (p === top) continue
    const short = SHARE - scores[p]
    let owe = Math.floor(short / HOUSE_PRICE) - deeds.filter((d) => d.to === p).length
    while (owe > 0 && giveBack(top, p)) owe--
    const n = Math.min(owe, LOSE_AT - soldBy(sides, keep, p))
    if (n > 0) sales.push({ seat: p, to: top, n, pawn: false })
    if (short > 0 && short % HOUSE_PRICE >= PAWN_PRICE) sales.push({ seat: p, to: top, n: 1, pawn: true })
  }
  // không còn ván sau thì khỏi cầm nhà
  if (last || sales.some((x) => !x.pawn && soldBy(sides, keep, x.seat) + x.n >= LOSE_AT))
    return { keep, deeds, sales: sales.filter((x) => !x.pawn) }
  return { keep, deeds, sales }
}

export const sellable = (m: OQMatch, sides: Sides, seat: number) => unsold(sides, m.keep, seat).filter((c) => m.pawn[c] < 0)

/** Người đầu danh sách bán (hoặc cầm) ô cell; null nếu không bán được */
export function sellHouse(m: OQMatch, sides: Sides, seat: number, cell: number): OQMatch | null {
  const sale = m.sales[0]
  if (m.phase !== 'sell' || !sale || sale.seat !== seat || !sellable(m, sides, seat).includes(cell)) return null
  const keep = m.keep.slice()
  const pawn = m.pawn.slice()
  ;(sale.pawn ? pawn : keep)[cell] = sale.to
  return {
    ...m, keep, pawn,
    sales: sale.n > 1 ? [{ ...sale, n: sale.n - 1 }, ...m.sales.slice(1)] : m.sales.slice(1),
    deeds: [...m.deeds, { kind: sale.pawn ? 'pawn' : 'sell', seat, to: sale.to, cell }],
  }
}

export const isBroke = (s: OQState, seat: number) => !!s.match && soldBy(s.sides, s.match.keep, seat) >= LOSE_AT
export const matchDone = (m: OQMatch, sides: Sides, players: number[]) =>
  !m.sales.length && (m.round >= m.max || players.some((p) => soldBy(sides, m.keep, p) >= LOSE_AT))

/** So hai người khi hết trận: người thua hẳn xếp dưới, rồi tới số nhà, rồi tổng điểm */
export function compareMatch(s: OQState, a: number, b: number) {
  const m = s.match!
  return Number(isBroke(s, a)) - Number(isBroke(s, b))
    || houseCount(s.sides, m.keep, b) - houseCount(s.sides, m.keep, a)
    || m.total[b] - m.total[a]
}
