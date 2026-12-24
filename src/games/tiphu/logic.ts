// "Tỉ Phú Xuyên Việt": luật chơi (đổ xúc xắc, mua đất, xây nhà, thu tiền thuê), xu ảo.
// Trạng thái là JSON thuần; thời gian luôn do người gọi truyền vào qua `now` trong hành động.
//
// Mỗi hành động có thể kéo theo hoạt cảnh (xúc xắc lăn, quân đi từng ô, lật thẻ). Kết quả được ghi ngay vào trạng thái,
// còn t0 là lúc hoạt cảnh xong: giao diện giữ số tiền cũ tới t0, và giờ suy nghĩ (until) chỉ tính từ t0.
//
// Người chưa tới lượt vẫn thao tác: đoán xúc xắc, đấu giá, oẳn tù tì trả giá tiền thuê.
// Nhật ký dùng ký hiệu @0..@5 thay cho tên ghế.

import type { GameDef } from '../types'
import { pace } from '../pace'
import { CARDS, LEVEL_NAMES, MAX_LEVEL, N, START, WORLDS, groupTiles, jamTile, stallTiles, worldOf } from './map'

export const MAX_SEATS = 6
export const START_CASH = 2000
export const SALARY = 200
export const BAIL = 100
export const BUS_FARE = 50
export const POT_MIN = 100
export const REVIVE_CASH = 500
export const REVIVE_NEED = 3
export const SETS_TO_WIN = 3
export const ROUND_CHOICES = [8, 10, 12, 16]
export const DEFAULT_ROUNDS = 10
export const BID_STEP = 10
/** Mấy vòng cuối là cao điểm: tiền thuê nhân đôi */
export const RUSH_ROUNDS = 3
export const EMOTES = ['😂', '😭', '😡', '🤑', '👏', '🍅']
const EMOTE_GAP = 1200

export const DICE_MS = 1600
export const STEP_MS = 320
/** Mỗi bước bao lâu; đi xa (xe từ Bến Xe) thì bước nhanh hơn cho khỏi chờ */
export const stepMs = (steps: number) => (steps > 12 ? Math.round((STEP_MS * 12) / steps) : STEP_MS)
export const JUMP_MS = 1200
export const CARD_MS = 4000
export const DUEL_MS = 3800
const REST_MS = 800

export type Phase = 'roll' | 'buy' | 'up' | 'auction' | 'duel' | 'take' | 'card' | 'bus' | 'debt' | 'over'
export const LIMIT: Record<Phase, number> = {
  roll: 20000, buy: 20000, up: 15000, auction: 12000, duel: 12000, take: 16000, card: 12000, bus: 20000, debt: 40000, over: 0,
}
const BID_EXTEND = 6000
/** Ghế để hết giờ 2 lần liền thì các lượt sau chỉ chờ ngắn, tới khi thao tác lại */
const IDLE_MS = 2500

/** Đoán xúc xắc: 1 = nhỏ (2–6), 2 = đúng 7, 3 = lớn (8–12) */
export const GUESS_PAY = [0, 30, 100, 30]
export const guessOf = (sum: number) => (sum < 7 ? 1 : sum === 7 ? 2 : 3)

export type TPAction =
  | { t: 'tick'; now: number }
  | { t: 'roll'; now: number }
  | { t: 'bail'; now: number }
  | { t: 'build'; tile: number; now: number }
  | { t: 'guess'; g: number; now: number }
  | { t: 'yes'; n?: number; now: number } // mua / xây n cấp / mua lại, tuỳ pha
  | { t: 'no'; now: number }
  | { t: 'bid'; amt: number; now: number }
  | { t: 'pass'; now: number }
  | { t: 'hand'; h: number; now: number } // 0 kéo, 1 búa, 2 bao
  | { t: 'pick'; i: number; now: number }
  | { t: 'go'; tile: number; now: number }
  | { t: 'sell'; tile: number; now: number }
  | { t: 'emote'; e: number; now: number }

export type EvKind =
  | 'roll' | 'salary' | 'pay' | 'free' | 'buy' | 'build' | 'take' | 'won' | 'nobid' | 'duel' | 'card' | 'tax' | 'pot'
  | 'jam' | 'unjam' | 'storm' | 'sell' | 'bust' | 'revive' | 'guess' | 'bus' | 'over'
export interface Ev {
  k: EvKind
  seat: number
  to: number // ghế thứ hai, -1 nếu không có
  amt: number
  tile: number
}
export interface Move {
  seat: number
  from: number
  to: number
  dir: number // 1 tiến, -1 lùi, 0 bay thẳng
  at: number // lúc bắt đầu đi
  seq: number
}

export interface TPState {
  v: 1
  seq: number
  order: number[] // thứ tự đi
  cur: number // ghế đang đi
  round: number
  rounds: number
  map: number // bản đồ trong WORLDS
  fx: boolean // luật mới (vốn 2.000, thuê nhẹ, đi xe có lương). Không có = ván mở từ trước, hoặc trong ván còn người mở trang bản cũ
  visit: boolean // luật xây mới: chỉ xây trên ô đất của mình khi quân dừng ở đó. Không có = được xây ở đâu cũng được trước khi lắc, như ván mở từ trước
  phase: Phase
  t0: number // lúc hoạt cảnh xong
  until: number // hạn chót của pha
  cash: number[]
  pos: number[]
  out: boolean[]
  stuck: boolean[]
  free: number[] // số lần được miễn tiền thuê
  luck: number[] // số lần đoán đúng khi đã phá sản
  back: boolean[] // đã làm lại từ đầu một lần
  idle: number[]
  guess: number[]
  own: number[] // chủ của từng ô, -1 nếu chưa có
  lvl: number[]
  dice: number[]
  rollSeq: number
  rollAt: number
  again: boolean // đổ đôi, được đi tiếp
  dbl: number
  built: boolean // đã xây trong lượt này
  pot: number
  tile: number // ô đang xử lý
  bid: number
  by: number // người trả giá cao nhất
  passed: number[]
  hands: number[] // [người thuê, chủ đất], -1 là chưa ra
  duel: { payer: number; owner: number; amt: number; at: number } // lần trả giá gần nhất
  debtTo: number
  debt: number
  deal: number[] // 3 thẻ úp
  card: number // thẻ vừa lật
  cardAt: number
  emo: number[] // cảm xúc vừa thả của từng ghế, -1 nếu chưa
  emoAt: number[]
  mv: Move
  evs: Ev[] // chuyện vừa xảy ra trong hành động gần nhất
  gone: number[] // thứ tự phá sản
  why: '' | 'rounds' | 'last' | 'sets'
  winner: number
  log: string[]
}

const eight = <T,>(x: T): T[] => Array.from({ length: 8 }, () => x)

// ---------- tính toán ----------

/** Dấu "trang này biết luật mới" mà mỗi người ghi vào tuỳ chọn phòng lúc ngồi vào ghế. Trang bản cũ không ghi */
export const knowsKey = (uid: string) => 'tp2_' + uid.slice(0, 16)
/** Mọi người trong ván đều mở bản mới thì mới chơi luật và bản đồ mới; ghế máy thì không cần */
type SeatIds = ({ id: string; bot?: boolean } | null)[]
const every = (seats: SeatIds, opts: Record<string, unknown>, key: (uid: string) => string) =>
  seats.every((q) => !q || (q.bot && q.id.startsWith('bot')) || opts[key(q.id)] === true)
export const allKnow = (seats: SeatIds, opts: Record<string, unknown>) => every(seats, opts, knowsKey)
/** Dấu "biết luật chỉ xây khi dừng ở ô đất của mình", ghi kèm dấu tp2_ */
export const visitKey = (uid: string) => 'tp3_' + uid.slice(0, 16)
export const allVisit = (seats: SeatIds, opts: Record<string, unknown>) => allKnow(seats, opts) && every(seats, opts, visitKey)

export const tilesOf = (s: TPState) => worldOf(s.map).tiles
export const alive = (s: TPState) => s.order.filter((p) => !s.out[p])
export const buildCost = (s: TPState, tile: number) => Math.round(tilesOf(s)[tile].price / 20) * 10
export const fullGroup = (s: TPState, seat: number, g: number) => g >= 0 && groupTiles(s.map, g).every((i) => s.own[i] === seat)
export const setsOf = (s: TPState, seat: number) => {
  let n = 0
  for (let g = 0; g < 8; g++) if (fullGroup(s, seat, g)) n++
  return n
}
const RENT = [0.2, 0.5, 1, 1.6]
/** Luật chỉ xây khi dừng ở ô: xây được ít lần hơn nên nhà đắt khách hơn */
const VISIT_RENT = [0.4, 0.9, 1.4, 1.9]
const STALL_RENT = [0, 40, 100, 180]
// luật cũ, dùng khi trong phòng còn người mở trang bản cũ: đừng sửa số
const OLD_START_CASH = 1200
const OLD_RENT = [0.4, 1, 1.9, 3]
const OLD_STALL_RENT = [0, 70, 160, 300]
export const stallRents = (s: TPState) => (s.fx ? STALL_RENT : OLD_STALL_RENT)
export function rentAt(s: TPState, price: number, lvl: number, full: boolean) {
  return Math.round((price * (s.visit ? VISIT_RENT : s.fx ? RENT : OLD_RENT)[lvl] * (full ? 1.5 : 1)) / 10) * 10
}
export const isRush = (s: TPState) => s.round > s.rounds - RUSH_ROUNDS
export function rentOf(s: TPState, tile: number): number {
  const o = s.own[tile]
  if (o < 0) return 0
  const t = tilesOf(s)[tile]
  const x = isRush(s) ? 2 : 1
  if (t.k === 'stall') return x * stallRents(s)[stallTiles(s.map).filter((i) => s.own[i] === o).length]
  return x * rentAt(s, t.price, s.lvl[tile], fullGroup(s, o, t.g))
}
/** Vì sao tiền thuê ra số đó, để người chơi đọc */
export function rentWhy(s: TPState, tile: number): string {
  const o = s.own[tile]
  const t = tilesOf(s)[tile]
  const why = [t.k === 'stall' ? `chủ có ${stallTiles(s.map).filter((i) => s.own[i] === o).length} hàng rong` : LEVEL_NAMES[s.lvl[tile]].toLowerCase()]
  if (fullGroup(s, o, t.g)) why.push('đủ vùng ×1,5')
  if (isRush(s)) why.push('cao điểm ×2')
  return why.join(', ')
}
/** Giá trị ô kể cả nhà đã xây */
export const tileValue = (s: TPState, tile: number) => tilesOf(s)[tile].price + s.lvl[tile] * buildCost(s, tile)
export const takePrice = (s: TPState, tile: number) => Math.round((tileValue(s, tile) * 1.5) / 10) * 10
/** Bán một cấp nhà, hoặc bán đất khi không còn nhà */
export const sellPrice = (s: TPState, tile: number) =>
  Math.round(((s.lvl[tile] > 0 ? buildCost(s, tile) : tilesOf(s)[tile].price) * 0.7) / 10) * 10
export function liquid(s: TPState, seat: number): number {
  let v = 0
  s.own.forEach((o, i) => {
    if (o === seat) v += Math.round((tilesOf(s)[i].price * 0.7) / 10) * 10 + s.lvl[i] * Math.round((buildCost(s, i) * 0.7) / 10) * 10
  })
  return v
}
export function worth(s: TPState, seat: number): number {
  if (s.out[seat]) return 0
  let v = s.cash[seat]
  s.own.forEach((o, i) => o === seat && (v += tileValue(s, i)))
  return v
}
export const canBuild = (s: TPState, seat: number, tile: number) =>
  tilesOf(s)[tile]?.k === 'land' && s.own[tile] === seat && s.lvl[tile] < MAX_LEVEL && s.cash[seat] >= buildCost(s, tile)
/** Dừng ở ô của mình thì xây được tối đa mấy cấp một lần (luật cũ: một cấp) */
export function maxBuild(s: TPState, seat: number, tile: number): number {
  if (!canBuild(s, seat, tile)) return 0
  return s.visit ? Math.min(MAX_LEVEL - s.lvl[tile], Math.floor(s.cash[seat] / buildCost(s, tile))) : 1
}
export const minBid = (s: TPState) => (s.by < 0 ? Math.round((tilesOf(s)[s.tile].price * 0.6) / 10) * 10 : s.bid + BID_STEP)
export const canBid = (s: TPState, seat: number) =>
  s.phase === 'auction' && s.order.includes(seat) && !s.out[seat] && s.by !== seat && !s.passed.includes(seat) && s.cash[seat] >= minBid(s)
/** 0 hoà, 1 người thuê thắng, -1 chủ đất thắng */
export function duelWinner(a: number, b: number): number {
  if (a === b) return 0
  if (a < 0) return -1
  if (b < 0) return 1
  return (a - b + 3) % 3 === 1 ? 1 : -1
}
/** Ghế nào đang phải ra quyết định (nhiều ghế khi đấu giá, oẳn tù tì) */
export function waiting(s: TPState): number[] {
  if (s.phase === 'over') return []
  if (s.phase === 'auction') return alive(s).filter((p) => canBid(s, p))
  if (s.phase === 'duel') return [s.cur, s.own[s.tile]].filter((_, i) => s.hands[i] < 0)
  return [s.cur]
}

// ---------- tiện ích ----------

function clone(s: TPState): TPState {
  return JSON.parse(JSON.stringify(s))
}
function say(s: TPState, line: string) {
  s.log.push(line)
  if (s.log.length > 24) s.log.splice(0, s.log.length - 24)
}
function ev(s: TPState, k: EvKind, seat: number, x: Partial<Ev> = {}) {
  s.evs.push({ k, seat, to: -1, amt: 0, tile: -1, ...x })
}
/** Mở một pha: `lead` là thời gian hoạt cảnh trước khi được thao tác */
function enter(s: TPState, phase: Phase, now: number, lead: number) {
  s.phase = phase
  s.t0 = now + lead
  const who = waiting(s)
  const away = who.length > 0 && who.every((p) => s.idle[p] >= 2)
  s.until = s.t0 + (away ? Math.min(IDLE_MS, LIMIT[phase]) : LIMIT[phase])
}

function finish(s: TPState, why: TPState['why'], winner: number, now: number, lead: number) {
  s.why = why
  s.winner = winner
  s.phase = 'over'
  s.t0 = now + lead
  s.until = 0
  ev(s, 'over', winner)
  const how = why === 'sets' ? `gom đủ ${SETS_TO_WIN} vùng` : why === 'last' ? 'trụ lại cuối cùng' : 'giàu nhất khi hết vòng'
  say(s, `@${winner} ${how}, thắng ván!`)
}
const richest = (s: TPState, seats: number[]) => seats.slice().sort((a, b) => worth(s, b) - worth(s, a) || s.cash[b] - s.cash[a])[0]

function nextTurn(s: TPState, now: number, lead: number) {
  s.tile = -1
  const left = alive(s)
  if (left.length <= 1) return finish(s, 'last', left[0] ?? s.cur, now, lead)
  if (s.again && !s.out[s.cur] && !s.stuck[s.cur]) {
    s.again = false
    return enter(s, 'roll', now, lead)
  }
  const n = s.order.length
  let i = s.order.indexOf(s.cur)
  do {
    i++
    if (i >= n) {
      i = 0
      s.round++
      if (s.round > s.rounds) {
        s.round = s.rounds
        return finish(s, 'rounds', richest(s, left), now, lead)
      }
      if (s.round === s.rounds - RUSH_ROUNDS + 1) say(s, `Vào cao điểm: từ vòng này tiền thuê nhân đôi!`)
    }
  } while (s.out[s.order[i]])
  s.cur = s.order[i]
  s.again = false
  s.dbl = 0
  s.built = false
  enter(s, 'roll', now, lead)
}

/** Đổi chủ một ô; trả true nếu đủ vùng để thắng ngay */
function give(s: TPState, tile: number, seat: number, now: number, lead: number): boolean {
  s.own[tile] = seat
  const g = tilesOf(s)[tile].g
  if (fullGroup(s, seat, g)) say(s, `@${seat} gom đủ vùng, tiền thuê ở đó tăng 1,5 lần.`)
  if (setsOf(s, seat) < SETS_TO_WIN) return false
  finish(s, 'sets', seat, now, lead)
  return true
}

function moveBy(s: TPState, seat: number, steps: number, now: number, lead: number) {
  const from = s.pos[seat]
  const to = (from + steps + N) % N
  s.pos[seat] = to
  s.mv = { seat, from, to, dir: steps > 0 ? 1 : -1, at: now + lead, seq: s.seq }
  if (steps > 0 && from + steps >= N) {
    s.cash[seat] += SALARY
    ev(s, 'salary', seat, { amt: SALARY })
    say(s, `@${seat} qua Xuất Phát, nhận ${SALARY} xu lương.`)
  }
  land(s, seat, now, lead + Math.abs(steps) * stepMs(Math.abs(steps)) + REST_MS)
}
function jumpTo(s: TPState, seat: number, to: number, now: number, lead: number) {
  s.mv = { seat, from: s.pos[seat], to, dir: 0, at: now + lead, seq: s.seq }
  s.pos[seat] = to
  if (to === START) {
    s.cash[seat] += SALARY
    ev(s, 'salary', seat, { amt: SALARY })
    say(s, `@${seat} về Xuất Phát, nhận ${SALARY} xu lương.`)
  }
  land(s, seat, now, lead + JUMP_MS + REST_MS)
}

/** Xử lý ô vừa tới */
function land(s: TPState, seat: number, now: number, lead: number) {
  const i = s.pos[seat]
  const t = tilesOf(s)[i]
  s.tile = i
  if (t.k === 'jam') {
    s.stuck[seat] = true
    s.again = false
    ev(s, 'jam', seat, { tile: i })
    say(s, `@${seat} mắc vào Kẹt Xe.`)
    return nextTurn(s, now, lead + 500)
  }
  if (t.k === 'pot') {
    s.cash[seat] += s.pot
    ev(s, 'pot', seat, { amt: s.pot })
    say(s, `@${seat} đập Hũ Lì Xì, được ${s.pot} xu!`)
    s.pot = POT_MIN
    return nextTurn(s, now, lead + 900)
  }
  if (t.k === 'tax') {
    const amt = Math.round(s.cash[seat] / 100) * 10
    s.cash[seat] -= amt
    s.pot += amt
    ev(s, 'tax', seat, { amt })
    say(s, `@${seat} đóng thuế ${amt} xu vào Hũ Lì Xì.`)
    return nextTurn(s, now, lead + 700)
  }
  if (t.k === 'card') return enter(s, 'card', now, lead)
  if (t.k === 'bus' && s.cash[seat] >= BUS_FARE) return enter(s, 'bus', now, lead)
  if (!t.price) return nextTurn(s, now, lead)
  const o = s.own[i]
  if (o < 0) return s.cash[seat] >= t.price ? enter(s, 'buy', now, lead) : startAuction(s, now, lead)
  if (o === seat) return canBuild(s, seat, i) ? enter(s, 'up', now, lead) : nextTurn(s, now, lead)
  if (s.free[seat] > 0) {
    s.free[seat]--
    ev(s, 'free', seat, { to: o, tile: i })
    say(s, `@${seat} gặp người quen ở ${t.name}, khỏi trả tiền thuê.`)
    return nextTurn(s, now, lead + 700)
  }
  s.hands = [-1, -1]
  enter(s, 'duel', now, lead)
}

function startAuction(s: TPState, now: number, lead: number) {
  s.bid = 0
  s.by = -1
  s.passed = []
  s.phase = 'auction'
  if (!alive(s).some((p) => canBid(s, p))) return nextTurn(s, now, lead)
  say(s, `${tilesOf(s)[s.tile].name} được đem đấu giá.`)
  enter(s, 'auction', now, lead)
}
function closeAuction(s: TPState, now: number) {
  if (s.by < 0) {
    ev(s, 'nobid', s.cur, { tile: s.tile })
    say(s, `Không ai mua ${tilesOf(s)[s.tile].name}.`)
    return nextTurn(s, now, 500)
  }
  s.cash[s.by] -= s.bid
  ev(s, 'won', s.by, { amt: s.bid, tile: s.tile })
  say(s, `@${s.by} thắng đấu giá ${tilesOf(s)[s.tile].name} với ${s.bid} xu.`)
  if (!give(s, s.tile, s.by, now, 1200)) nextTurn(s, now, 1200)
}

function endDuel(s: TPState, now: number) {
  const payer = s.cur
  const owner = s.own[s.tile]
  const w = duelWinner(s.hands[0], s.hands[1])
  const base = rentOf(s, s.tile)
  const amt = Math.round((base * (w > 0 ? 0.5 : w < 0 ? 1.5 : 1)) / 10) * 10
  s.duel = { payer, owner, amt, at: now }
  ev(s, 'duel', payer, { to: owner, amt, tile: s.tile })
  say(s, `@${payer} vào ${tilesOf(s)[s.tile].name} của @${owner}, thuê ${base} xu (${rentWhy(s, s.tile)}). ${w > 0 ? 'Thắng oẳn tù tì nên chỉ trả nửa.' : w < 0 ? 'Thua oẳn tù tì nên trả gấp rưỡi.' : 'Oẳn tù tì hoà nên trả đủ.'}`)
  settle(s, payer, owner, amt, now, DUEL_MS)
}
function settle(s: TPState, seat: number, to: number, amt: number, now: number, lead: number) {
  if (s.cash[seat] < amt) {
    if (s.cash[seat] + liquid(s, seat) < amt) return bust(s, seat, to, amt, now, lead)
    s.debt = amt
    s.debtTo = to
    say(s, `@${seat} thiếu tiền, phải bán bớt nhà đất.`)
    return enter(s, 'debt', now, lead)
  }
  s.cash[seat] -= amt
  s.cash[to] += amt
  s.debt = 0
  s.debtTo = -1
  ev(s, 'pay', seat, { to, amt, tile: s.tile })
  say(s, `@${seat} trả @${to} ${amt} xu tiền thuê.`)
  const i = s.tile
  if (s.own[i] === to && s.lvl[i] < MAX_LEVEL && s.cash[seat] >= takePrice(s, i)) return enter(s, 'take', now, lead)
  nextTurn(s, now, lead)
}
function bust(s: TPState, seat: number, to: number, amt: number, now: number, lead: number) {
  const all = s.cash[seat] + liquid(s, seat)
  s.cash[seat] = 0
  s.cash[to] += all
  s.own.forEach((o, i) => {
    if (o !== seat) return
    s.own[i] = -1
    s.lvl[i] = 0
  })
  s.out[seat] = true
  s.stuck[seat] = false
  s.free[seat] = 0
  s.luck[seat] = 0
  s.guess[seat] = 0
  s.gone.push(seat)
  s.again = false
  s.debt = 0
  s.debtTo = -1
  ev(s, 'bust', seat, { to, amt: all })
  say(s, `@${seat} phá sản: phải trả ${amt} xu mà cả tiền lẫn nhà đất chỉ còn ${all} xu. @${to} nhận hết.`)
  nextTurn(s, now, lead + 1200)
}

/** Ô nên bán trước: nhà rẻ trước, đất lẻ trước, giữ vùng đã đủ */
function cheapestSale(s: TPState, seat: number): number {
  let best = -1
  let score = Infinity
  s.own.forEach((o, i) => {
    if (o !== seat) return
    const v = sellPrice(s, i) + (s.lvl[i] ? 0 : 60) + (fullGroup(s, seat, tilesOf(s)[i].g) ? 400 : 0)
    if (v < score) {
      score = v
      best = i
    }
  })
  return best
}
function sellOne(s: TPState, seat: number, tile: number) {
  const amt = sellPrice(s, tile)
  s.cash[seat] += amt
  if (s.lvl[tile] > 0) s.lvl[tile]--
  else s.own[tile] = -1
  ev(s, 'sell', seat, { amt, tile })
}

function playCard(s: TPState, c: number, now: number) {
  const seat = s.cur
  const others = alive(s).filter((p) => p !== seat)
  s.card = c
  s.cardAt = now
  ev(s, 'card', seat, { amt: c })
  say(s, `@${seat} lật thẻ ${CARDS[c].name}: ${CARDS[c].text}`)
  const lead = CARD_MS
  if (c === 0) s.cash[seat] += 200
  else if (c === 1)
    for (const p of others) {
      const x = Math.min(40, s.cash[p])
      s.cash[p] -= x
      s.cash[seat] += x
    }
  else if (c === 2) {
    const x = Math.min(80, s.cash[seat])
    s.cash[seat] -= x
    s.pot += x
  } else if (c === 3)
    for (const p of others) {
      const x = Math.min(30, s.cash[seat])
      s.cash[seat] -= x
      s.cash[p] += x
    }
  else if (c === 4) return moveBy(s, seat, 3, now, lead)
  else if (c === 5) return moveBy(s, seat, -2, now, lead)
  else if (c === 6) return jumpTo(s, seat, START, now, lead)
  else if (c === 7) return jumpTo(s, seat, jamTile(s.map), now, lead)
  else if (c === 8) s.free[seat]++
  else if (c === 9) {
    const built = others.filter((p) => s.own.some((o, i) => o === p && s.lvl[i] > 0))
    if (built.length) {
      const p = richest(s, built)
      const tile = s.own.map((o, i) => (o === p && s.lvl[i] > 0 ? i : -1)).filter((i) => i >= 0).sort((a, b) => s.lvl[b] - s.lvl[a] || b - a)[0]
      s.lvl[tile]--
      ev(s, 'storm', p, { tile })
      say(s, `Bão làm tốc mái nhà của @${p} ở ${tilesOf(s)[tile].name}.`)
    } else say(s, 'May quá, chưa đối thủ nào có nhà để tốc mái.')
  } else if (c === 10) {
    const tile = s.own.map((o, i) => (o === seat && tilesOf(s)[i].k === 'land' && s.lvl[i] < MAX_LEVEL ? i : -1)).filter((i) => i >= 0).pop()
    if (tile !== undefined) {
      s.lvl[tile]++
      ev(s, 'build', seat, { tile })
      say(s, `${tilesOf(s)[tile].name} của @${seat} lên ${LEVEL_NAMES[s.lvl[tile]].toLowerCase()}.`)
    } else {
      s.cash[seat] += 50
      say(s, `@${seat} chưa có đất để xây, nhận 50 xu tiền công.`)
    }
  } else if (c === 11) {
    s.debt = 0 // vé bay miễn phí
    return enter(s, 'bus', now, lead)
  }
  nextTurn(s, now, lead)
}
/** Đang ở pha chọn điểm đến: đi từ Bến Xe thì mất tiền vé, bay thì không */
/** Xe chạy vòng theo bàn cờ, qua Xuất Phát có lương; bay thẳng (thẻ Vé máy bay, luật cũ) thì không */
export const byRoad = (s: TPState) => s.fx && fareOf(s) > 0
export const fareOf = (s: TPState) => (tilesOf(s)[s.pos[s.cur]].k === 'bus' ? BUS_FARE : 0)

function doRoll(s: TPState, now: number, rnd: () => number) {
  const seat = s.cur
  const d = () => Math.min(6, 1 + Math.floor(rnd() * 6))
  const [a, b] = [d(), d()]
  const sum = a + b
  s.dice = [a, b]
  s.rollSeq++
  s.rollAt = now
  ev(s, 'roll', seat, { amt: sum })
  // trả thưởng người đoán trúng
  for (const p of s.order) {
    const g = s.guess[p]
    s.guess[p] = 0
    if (!g || p === seat || g !== guessOf(sum)) continue
    if (s.out[p]) {
      s.luck[p] += g === 2 ? 2 : 1
      ev(s, 'guess', p, { amt: 0 })
      if (s.luck[p] >= REVIVE_NEED && !s.back[p]) {
        s.out[p] = false
        s.back[p] = true
        s.cash[p] = REVIVE_CASH
        s.pos[p] = START
        s.gone = s.gone.filter((x) => x !== p)
        ev(s, 'revive', p, { amt: REVIVE_CASH })
        say(s, `@${p} làm lại từ đầu với ${REVIVE_CASH} xu!`)
      }
    } else {
      s.cash[p] += GUESS_PAY[g]
      ev(s, 'guess', p, { amt: GUESS_PAY[g] })
    }
  }
  const twin = a === b
  if (s.stuck[seat]) {
    s.stuck[seat] = false
    if (!twin) {
      say(s, `@${seat} đổ ${sum}, chưa thoát kẹt xe. Lượt sau đường thông.`)
      return nextTurn(s, now, DICE_MS + 700)
    }
    ev(s, 'unjam', seat)
    say(s, `@${seat} đổ đôi, lách khỏi kẹt xe!`)
  } else if (twin) {
    s.dbl++
    if (s.dbl >= 3) {
      say(s, `@${seat} đổ đôi 3 lần liền, phóng nhanh quá nên vào Kẹt Xe.`)
      return jumpTo(s, seat, jamTile(s.map), now, DICE_MS)
    }
    s.again = true
  }
  say(s, `@${seat} đổ được ${sum}${s.again ? ', đổ đôi nên được đi tiếp' : ''}.`)
  moveBy(s, seat, sum, now, DICE_MS)
}

// ---------- hợp đồng game ----------

export function newState(seats: number[], rnd: () => number, options?: Record<string, unknown>): TPState {
  const list = [...new Set(seats)].filter((x) => x >= 0 && x < MAX_SEATS).sort((a, b) => a - b)
  const k = Math.min(list.length - 1, Math.floor(rnd() * list.length))
  const order = [...list.slice(k), ...list.slice(0, k)]
  const r = Number(options?.rounds)
  const now = Number(options?.now) || 0
  const fx = options?.fx === true
  const visit = fx && options?.visit === true
  const start = fx ? START_CASH : OLD_START_CASH
  const s: TPState = {
    v: 1, seq: 1, order, cur: order[0], round: 1, rounds: ROUND_CHOICES.includes(r) ? r : DEFAULT_ROUNDS, map: fx && WORLDS[Number(options?.map)] ? Number(options?.map) : 0, fx, visit,
    phase: 'roll', t0: 0, until: 0,
    cash: eight(0).map((_, i) => (list.includes(i) ? start : 0)),
    pos: eight(0), out: eight(false), stuck: eight(false), free: eight(0), luck: eight(0), back: eight(false), idle: eight(0), guess: eight(0),
    own: Array(N).fill(-1), lvl: Array(N).fill(0),
    dice: [6, 6], rollSeq: 0, rollAt: 0, again: false, dbl: 0, built: false, pot: POT_MIN, tile: -1,
    bid: 0, by: -1, passed: [], hands: [-1, -1], duel: { payer: -1, owner: -1, amt: 0, at: 0 }, debtTo: -1, debt: 0, deal: [0, 1, 2], card: -1, cardAt: 0, emo: eight(-1), emoAt: eight(0),
    mv: { seat: -1, from: 0, to: 0, dir: 0, at: 0, seq: 0 }, evs: [], gone: [], why: '', winner: -1,
    log: [`Mỗi người có ${start} xu. @${order[0]} đi trước.`],
  }
  enter(s, 'roll', now, 1500)
  return s
}

function onTimeout(s: TPState, now: number, rnd: () => number): boolean {
  if (s.phase === 'over' || now < s.until) return false
  for (const p of waiting(s)) if (s.phase !== 'auction') s.idle[p]++
  switch (s.phase) {
    case 'roll':
      doRoll(s, now, rnd)
      break
    case 'buy':
      startAuction(s, now, 300)
      break
    case 'auction':
      closeAuction(s, now)
      break
    case 'duel':
      endDuel(s, now)
      break
    case 'card':
      playCard(s, s.deal[0], now)
      break
    case 'debt': {
      while (s.cash[s.cur] < s.debt) {
        const i = cheapestSale(s, s.cur)
        if (i < 0) break
        sellOne(s, s.cur, i)
      }
      settle(s, s.cur, s.debtTo, s.debt, now, 600)
      break
    }
    default:
      nextTurn(s, now, 200)
  }
  return true
}

export function apply(s0: TPState, seat: number, a: TPAction, rnd: () => number): TPState | null {
  if (!a || typeof a !== 'object' || s0.phase === 'over') return null
  const now = a.now
  if (typeof now !== 'number' || !Number.isFinite(now)) return null
  const s = clone(s0)
  s.seq++
  s.evs = []
  // chia sẵn 3 thẻ úp cho lần lật kế tiếp
  const deal = () => {
    const pool = CARDS.map((_, i) => i)
    s.deal = [0, 1, 2].map(() => pool.splice(Math.min(pool.length - 1, Math.floor(rnd() * pool.length)), 1)[0])
  }
  if (a.t === 'tick') {
    deal()
    if (s0.phase === 'card') s.deal = s0.deal
    return onTimeout(s, now, rnd) ? s : null
  }
  if (!s.order.includes(seat)) return null
  if (a.t === 'emote') {
    if (!EMOTES[a.e] || now - s.emoAt[seat] < EMOTE_GAP) return null
    s.emo[seat] = a.e
    s.emoAt[seat] = now
    return s
  }
  s.idle[seat] = 0

  if (a.t === 'guess') {
    if (![1, 2, 3].includes(a.g) || s.guess[seat] === a.g) return null
    if (s.phase === 'roll' && seat === s.cur) return null
    if (s.out[seat] && s.back[seat]) return null
    s.guess[seat] = a.g
    return s
  }
  if (s.out[seat]) return null

  if (s.phase === 'auction') {
    if (a.t === 'pass') {
      if (s.passed.includes(seat) || s.by === seat) return null
      s.passed.push(seat)
    } else if (a.t === 'bid') {
      if (!canBid(s, seat) || !Number.isInteger(a.amt) || a.amt < minBid(s) || a.amt > s.cash[seat]) return null
      s.bid = a.amt
      s.by = seat
      s.until = Math.max(s.until, now + BID_EXTEND)
    } else return null
    if (!alive(s).some((p) => canBid(s, p))) closeAuction(s, now)
    return s
  }
  if (s.phase === 'duel') {
    if (a.t !== 'hand' || ![0, 1, 2].includes(a.h)) return null
    const i = seat === s.cur ? 0 : seat === s.own[s.tile] ? 1 : -1
    if (i < 0 || s.hands[i] >= 0) return null
    s.hands[i] = a.h
    if (s.hands[0] >= 0 && s.hands[1] >= 0) endDuel(s, now)
    return s
  }

  if (seat !== s.cur) return null
  const i = s.tile
  switch (s.phase) {
    case 'roll':
      if (a.t === 'roll') {
        deal()
        doRoll(s, now, rnd)
        return s
      }
      if (a.t === 'bail') {
        if (!s.stuck[seat] || s.cash[seat] < BAIL) return null
        s.cash[seat] -= BAIL
        s.pot += BAIL
        s.stuck[seat] = false
        ev(s, 'unjam', seat, { amt: BAIL })
        say(s, `@${seat} trả ${BAIL} xu đi đường tắt, thoát kẹt xe.`)
        return s
      }
      if (a.t === 'build') {
        if (s.visit || s.built || !canBuild(s, seat, a.tile)) return null
        s.built = true
        buildOn(s, seat, a.tile)
        s.until = Math.max(s.until, now + 8000)
        return s
      }
      return null
    case 'buy':
      if (a.t === 'yes') {
        s.cash[seat] -= tilesOf(s)[i].price
        ev(s, 'buy', seat, { amt: tilesOf(s)[i].price, tile: i })
        say(s, `@${seat} mua ${tilesOf(s)[i].name} giá ${tilesOf(s)[i].price} xu.`)
        if (!give(s, i, seat, now, 700)) nextTurn(s, now, 700)
        return s
      }
      if (a.t === 'no') {
        startAuction(s, now, 300)
        return s
      }
      return null
    case 'up':
      if (a.t === 'yes') {
        const n = a.n ?? 1
        if (!Number.isInteger(n) || n < 1 || n > maxBuild(s, seat, i)) return null
        buildOn(s, seat, i, n)
      } else if (a.t !== 'no') return null
      nextTurn(s, now, a.t === 'yes' ? 700 : 200)
      return s
    case 'take':
      if (a.t === 'yes') {
        const amt = takePrice(s, i)
        const o = s.own[i]
        if (s.cash[seat] < amt) return null
        s.cash[seat] -= amt
        s.cash[o] += amt
        ev(s, 'take', seat, { to: o, amt, tile: i })
        say(s, `@${seat} mua lại ${tilesOf(s)[i].name} từ @${o} giá ${amt} xu.`)
        if (!give(s, i, seat, now, 1000)) nextTurn(s, now, 1000)
        return s
      }
      if (a.t !== 'no') return null
      nextTurn(s, now, 200)
      return s
    case 'card':
      if (a.t !== 'pick' || ![0, 1, 2].includes(a.i)) return null
      {
        const c = s.deal[a.i]
        deal()
        playCard(s, c, now)
      }
      return s
    case 'bus':
      if (a.t === 'no') {
        nextTurn(s, now, 200)
        return s
      }
      if (a.t !== 'go' || !tilesOf(s)[a.tile] || a.tile === s.pos[seat]) return null
      {
        const fare = fareOf(s)
        const road = byRoad(s)
        if (s.cash[seat] < fare) return null
        s.cash[seat] -= fare
        ev(s, 'bus', seat, { amt: fare, tile: a.tile })
        if (road) {
          // xe chạy theo chiều bàn cờ nên qua Xuất Phát vẫn có lương
          say(s, `@${seat} đi xe tới ${tilesOf(s)[a.tile].name}, vé ${fare} xu.`)
          moveBy(s, seat, (a.tile - s.pos[seat] + N) % N, now, 100)
        } else {
          say(s, `@${seat} ${fare ? 'đi' : 'bay'} thẳng tới ${tilesOf(s)[a.tile].name}.`)
          jumpTo(s, seat, a.tile, now, 100)
        }
      }
      return s
    case 'debt':
      if (a.t !== 'sell' || s.own[a.tile] !== seat) return null
      sellOne(s, seat, a.tile)
      if (s.cash[seat] >= s.debt) settle(s, seat, s.debtTo, s.debt, now, 500)
      return s
    default:
      return null
  }
}
function buildOn(s: TPState, seat: number, tile: number, n = 1) {
  const amt = buildCost(s, tile) * n
  s.cash[seat] -= amt
  s.lvl[tile] += n
  ev(s, 'build', seat, { amt, tile })
  say(s, `@${seat} xây ${LEVEL_NAMES[s.lvl[tile]].toLowerCase()} ở ${tilesOf(s)[tile].name}, tốn ${amt} xu.`)
}

// ---------- máy chơi ----------

const jitter = (a: number, b: number, c: number) => (((a * 73 + b * 151 + c * 283 + 17) * 2654435761) % 1000) / 1000
/** Mức máy thấy đáng trả cho một ô */
function valueTo(s: TPState, seat: number, tile: number): number {
  const t = tilesOf(s)[tile]
  let v = t.price * (0.8 + 0.35 * jitter(seat, tile, s.round))
  if (t.k === 'stall') return v + stallTiles(s.map).filter((i) => s.own[i] === seat).length * 50
  const mate = groupTiles(s.map, t.g).find((i) => i !== tile)!
  if (s.own[mate] === seat) v += t.price * (setsOf(s, seat) === SETS_TO_WIN - 1 ? 2 : 0.6)
  else if (s.own[mate] >= 0) v += t.price * 0.15 // chặn người khác gom vùng
  return v
}
/** Lợi hại khi dừng ở một ô */
function stopScore(s: TPState, seat: number, tile: number): number {
  const t = tilesOf(s)[tile]
  if (t.k === 'jam') return -90
  if (t.k === 'pot') return s.pot
  if (t.k === 'tax') return -s.cash[seat] / 10
  if (t.k === 'start') return SALARY
  if (!t.price) return 20
  if (s.own[tile] < 0) return s.cash[seat] >= t.price ? Math.max(0, valueTo(s, seat, tile) - t.price * 0.6) : 0
  if (s.own[tile] === seat) return canBuild(s, seat, tile) ? (s.visit ? 120 : 60) : 10
  return -rentOf(s, tile)
}

/** Máy nghĩ bao lâu ở mỗi pha */
const THINK: Record<Phase, [number, number]> = {
  roll: [2800, 5000], buy: [2800, 5600], up: [2500, 4800], auction: [1800, 4200], duel: [2000, 4400], take: [2800, 5600], card: [2000, 4000], bus: [3000, 6000], debt: [2500, 5000], over: [0, 0],
}
/** Lúc máy ra tay. Đang đấu giá thì tính lại từ lần trả giá gần nhất */
function botAt(s: TPState, seat: number): number {
  const [lo, hi] = THINK[s.phase]
  const from = s.phase !== 'auction' || s.by < 0 ? s.t0 : s.until > s.t0 + LIMIT.auction ? s.until - BID_EXTEND : s.t0 + 1800
  // bị rút ngắn giờ thì vẫn phải kịp
  return Math.min(from + pace(lo, hi, s.t0, seat, s.bid, s.built ? 1 : 0), s.until - 1000)
}

export function bot(s: TPState, seat: number, rnd: () => number, now?: number): TPAction {
  const idle: TPAction = { t: 'tick', now: now ?? s.until }
  if (now === undefined || s.phase === 'over' || !s.order.includes(seat)) return idle
  const due = now >= Math.max(s.t0, botAt(s, seat))
  if (!waiting(s).includes(seat) || (s.out[seat] && !s.back[seat])) {
    if (s.guess[seat] === 0 && seat !== s.cur && !(s.out[seat] && s.back[seat]) && rnd() < 0.25)
      return { t: 'guess', g: rnd() < 0.2 ? 2 : rnd() < 0.5 ? 1 : 3, now }
    return idle
  }
  if (!due) return idle
  const cash = s.cash[seat]
  const i = s.tile
  switch (s.phase) {
    case 'roll': {
      if (s.stuck[seat]) return cash > 500 ? { t: 'bail', now } : { t: 'roll', now }
      if (!s.visit && !s.built) {
        const mine = tilesOf(s).map((_, k) => k).filter((k) => canBuild(s, seat, k) && cash - buildCost(s, k) >= 250 + s.round * 15)
        mine.sort((x, y) => (fullGroup(s, seat, tilesOf(s)[y].g) ? 1000 : 0) + tilesOf(s)[y].price - (fullGroup(s, seat, tilesOf(s)[x].g) ? 1000 : 0) - tilesOf(s)[x].price)
        if (mine.length) return { t: 'build', tile: mine[0], now }
      }
      return { t: 'roll', now }
    }
    case 'buy':
      return cash - tilesOf(s)[i].price >= 60 || valueTo(s, seat, i) > tilesOf(s)[i].price * 1.4 ? { t: 'yes', now } : { t: 'no', now }
    case 'up': {
      const n = Math.min(maxBuild(s, seat, i), Math.floor((cash - 150) / buildCost(s, i)))
      return n > 0 ? { t: 'yes', n, now } : { t: 'no', now }
    }
    case 'auction': {
      const top = Math.min(valueTo(s, seat, i), cash - 60)
      const need = minBid(s)
      if (need > top) return { t: 'pass', now }
      const amt = need + (rnd() < 0.4 && need + 20 <= top ? 20 : 0)
      return rnd() < 0.7 ? { t: 'bid', amt, now } : idle
    }
    case 'duel':
      return { t: 'hand', h: Math.min(2, Math.floor(rnd() * 3)), now }
    case 'take': {
      const p = takePrice(s, i)
      return valueTo(s, seat, i) >= tilesOf(s)[i].price * 1.4 && cash - p >= 150 ? { t: 'yes', now } : { t: 'no', now }
    }
    case 'card':
      return { t: 'pick', i: Math.min(2, Math.floor(rnd() * 3)), now }
    case 'bus': {
      const fare = fareOf(s)
      const score = (x: number) => stopScore(s, seat, x) + (byRoad(s) && x && x < s.pos[seat] ? SALARY : 0)
      const k = tilesOf(s).map((_, x) => x).filter((x) => x !== s.pos[seat]).sort((x, y) => score(y) - score(x))[0]
      return score(k) > fare ? { t: 'go', tile: k, now } : { t: 'no', now }
    }
    case 'debt':
      return { t: 'sell', tile: cheapestSale(s, seat), now }
    default:
      return idle
  }
}

export const turn = (s: TPState) => (s.phase === 'over' ? -1 : s.cur)
export const deadline = (s: TPState) => (s.phase === 'over' ? 0 : s.until)

export function result(s: TPState): number[] | null {
  if (s.phase !== 'over') return null
  const rest = alive(s).filter((p) => p !== s.winner).sort((a, b) => worth(s, b) - worth(s, a) || s.cash[b] - s.cash[a])
  return [s.winner, ...rest, ...s.gone.filter((p) => p !== s.winner).reverse()]
}

// ---------- normalize ----------

type Raw = Record<string, unknown>
const obj = (x: unknown): Raw => (x && typeof x === 'object' ? (x as Raw) : {})
const num = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) ? x : d)
const fixed = (x: unknown, n: number, d: number) => Array.from({ length: n }, (_, i) => num(obj(x)[i], d))
const flags = (x: unknown) => Array.from({ length: 8 }, (_, i) => obj(x)[i] === true)
const list = (x: unknown) => Object.keys(obj(x)).filter((k) => /^\d+$/.test(k)).sort((a, b) => Number(a) - Number(b)).map((k) => obj(x)[k])
const nums = (x: unknown) => list(x).filter((v): v is number => typeof v === 'number')
const PHASES = Object.keys(LIMIT)

export function normalize(raw: unknown): TPState {
  const r = obj(raw)
  const m = obj(r.mv)
  const du = obj(r.duel)
  return {
    v: 1,
    seq: num(r.seq, 0),
    order: nums(r.order),
    cur: num(r.cur, 0),
    round: num(r.round, 1),
    rounds: num(r.rounds, DEFAULT_ROUNDS),
    map: WORLDS[num(r.map, 0)] ? num(r.map, 0) : 0,
    fx: r.fx === true,
    visit: r.fx === true && r.visit === true,
    phase: PHASES.includes(String(r.phase)) ? (r.phase as Phase) : 'roll',
    t0: num(r.t0, 0),
    until: num(r.until, 0),
    cash: fixed(r.cash, 8, 0),
    pos: fixed(r.pos, 8, 0),
    out: flags(r.out),
    stuck: flags(r.stuck),
    free: fixed(r.free, 8, 0),
    luck: fixed(r.luck, 8, 0),
    back: flags(r.back),
    idle: fixed(r.idle, 8, 0),
    guess: fixed(r.guess, 8, 0),
    own: fixed(r.own, N, -1),
    lvl: fixed(r.lvl, N, 0),
    dice: fixed(r.dice, 2, 6),
    rollSeq: num(r.rollSeq, 0),
    rollAt: num(r.rollAt, 0),
    again: r.again === true,
    dbl: num(r.dbl, 0),
    built: r.built === true,
    pot: num(r.pot, POT_MIN),
    tile: num(r.tile, -1),
    bid: num(r.bid, 0),
    by: num(r.by, -1),
    passed: nums(r.passed),
    hands: fixed(r.hands, 2, -1),
    duel: { payer: num(du.payer, -1), owner: num(du.owner, -1), amt: num(du.amt, 0), at: num(du.at, 0) },
    debtTo: num(r.debtTo, -1),
    debt: num(r.debt, 0),
    deal: fixed(r.deal, 3, 0),
    card: num(r.card, -1),
    cardAt: num(r.cardAt, 0),
    emo: fixed(r.emo, 8, -1),
    emoAt: fixed(r.emoAt, 8, 0),
    mv: { seat: num(m.seat, -1), from: num(m.from, 0), to: num(m.to, 0), dir: num(m.dir, 0), at: num(m.at, 0), seq: num(m.seq, 0) },
    evs: list(r.evs).map((e) => {
      const o = obj(e)
      return { k: String(o.k) as EvKind, seat: num(o.seat, -1), to: num(o.to, -1), amt: num(o.amt, 0), tile: num(o.tile, -1) }
    }),
    gone: nums(r.gone),
    why: (['rounds', 'last', 'sets'].includes(String(r.why)) ? r.why : '') as TPState['why'],
    winner: num(r.winner, -1),
    log: list(r.log).map(String),
  }
}

export const TiPhu: GameDef<TPState, TPAction> = {
  id: 'tiphu',
  name: 'Tỉ Phú Xuyên Việt',
  minPlayers: 2,
  maxPlayers: MAX_SEATS,
  newState,
  normalize,
  turn,
  apply,
  bot,
  result,
}
