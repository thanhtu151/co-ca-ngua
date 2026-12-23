// Bài đổi hệ (homot) — game bỏ bài theo chủ đề Tết (4 hệ: Mai, Đào, Trúc, Sen).
// Toàn bộ trạng thái là JSON thuần để lưu trên Firebase.
//
// Lưu ý về hợp đồng GameDef: turn() chỉ trả một ghế, nhưng 'call' (hô) và 'catch' (Bắt lỗi)
// có thể gửi từ ghế KHÔNG tới lượt. apply() chấp nhận hai hành động này từ mọi ghế đang chơi;
// các hành động còn lại ('play', 'draw', 'pass') chỉ hợp lệ với ghế đang tới lượt.
//
// Nhật ký (log) dùng ký hiệu @0..@3 thay cho tên ghế; giao diện thay bằng tên qua formatLog().

import { HOMOT_CALL, HOMOT_NAME } from './name'
import type { GameDef } from '../types'
import { pace } from '../../lib/pace'

export type Suit = 'mai' | 'dao' | 'truc' | 'sen'
export const SUITS: Suit[] = ['mai', 'dao', 'truc', 'sen']
export const SUIT_INFO: Record<Suit, { name: string; color: string; dark: string; soft: string }> = {
  mai: { name: 'Mai', color: '#E9B200', dark: '#8F6A00', soft: '#FFF3C4' },
  dao: { name: 'Đào', color: '#E8578A', dark: '#9E2754', soft: '#FFE0EA' },
  truc: { name: 'Trúc', color: '#1F9E89', dark: '#0F5F52', soft: '#D5F2EC' },
  sen: { name: 'Sen', color: '#6B5BD2', dark: '#3E3290', soft: '#E6E2FA' },
}

export type Rank = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'skip' | 'rev' | 'd2' | 'lixi' | 'p4'
export interface Card {
  id: string
  suit: Suit | null // null = lá đa sắc
  rank: Rank
}

export type HMAction =
  | { t: 'play'; card: string; suit?: Suit }
  | { t: 'draw' }
  | { t: 'pass' }
  | { t: 'call' }
  | { t: 'catch'; target: number }

export interface HMLast {
  seat: number
  t: HMAction['t'] | 'deal'
  card: string // '' nếu không có
  suit: Suit | '' // hệ được chọn khi đánh lá đa sắc
  target: number // ghế bị ảnh hưởng (bị phạt rút / bị bắt lỗi), -1 nếu không có
  n: number // số lá bị phạt rút / số lá vừa rút
  seq: number
}

export interface HMState {
  v: 1
  seats: number[] // các ghế đang chơi, theo thứ tự ngồi
  hands: string[][] // 4 phần tử theo ghế; ghế trống là []
  draw: string[] // chồng rút, phần tử cuối là lá trên cùng
  discard: string[] // chồng bài đã đánh, phần tử cuối là lá trên cùng
  suit: Suit // hệ hiện hành
  dir: 1 | -1
  turn: number // -1 khi hết ván
  drawn: string // lá vừa rút có thể đánh ngay ('' nếu không có); chỉ của ghế đang tới lượt
  called: boolean[] // 4 phần tử: đã hô
  winner: number // -1 nếu chưa xong
  last: HMLast
  log: string[]
  seq: number
}

const NUM_RANKS: Rank[] = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']
const ACTION_RANKS: Rank[] = ['skip', 'rev', 'd2']
export const RANK_LABEL: Record<Rank, string> = {
  '0': '0', '1': '1', '2': '2', '3': '3', '4': '4', '5': '5', '6': '6', '7': '7', '8': '8', '9': '9',
  skip: 'Bỏ lượt', rev: 'Đổi chiều', d2: 'Thêm 2', lixi: 'Lì xì', p4: 'Pháo +4',
}
const LOG_MAX = 30
export const TOTAL_CARDS = 108

/** Bộ bài đầy đủ 108 lá */
export function fullDeck(): string[] {
  const out: string[] = []
  for (const s of SUITS) {
    out.push(`${s}-0-a`)
    for (const r of [...NUM_RANKS.slice(1), ...ACTION_RANKS]) out.push(`${s}-${r}-a`, `${s}-${r}-b`)
  }
  for (let i = 0; i < 4; i++) out.push(`w-lixi-${i}`, `w-p4-${i}`)
  return out
}

export function parseCard(id: string): Card {
  const [a, b] = id.split('-')
  if (a === 'w') return { id, suit: null, rank: b as Rank }
  return { id, suit: a as Suit, rank: b as Rank }
}

export const isWild = (id: string) => id.startsWith('w-')
export const isNumber = (id: string) => NUM_RANKS.includes(parseCard(id).rank)

export function cardPoints(id: string): number {
  const c = parseCard(id)
  if (c.suit === null) return 50
  if (NUM_RANKS.includes(c.rank)) return Number(c.rank)
  return 20
}

export const handPoints = (h: string[]) => h.reduce((a, c) => a + cardPoints(c), 0)

export function cardName(id: string): string {
  const c = parseCard(id)
  if (!c.suit) return RANK_LABEL[c.rank]
  return `${SUIT_INFO[c.suit].name} ${RANK_LABEL[c.rank]}`
}

export const topCard = (s: HMState) => s.discard[s.discard.length - 1]

/** Lá này có hợp lệ để đánh lên bàn không (không xét lượt) */
export function matches(s: HMState, id: string): boolean {
  const c = parseCard(id)
  if (!c.suit) return true
  if (c.suit === s.suit) return true
  const top = topCard(s)
  if (!top) return true
  const t = parseCard(top)
  return t.suit !== null && t.rank === c.rank
}

/** Các lá ghế seat có thể đánh ngay bây giờ */
export function playableCards(s: HMState, seat: number): string[] {
  if (s.turn !== seat || s.winner >= 0) return []
  if (s.drawn) return s.hands[seat].includes(s.drawn) && matches(s, s.drawn) ? [s.drawn] : []
  return s.hands[seat].filter((c) => matches(s, c))
}

export function nextSeat(s: HMState, from: number, steps = 1): number {
  const n = s.seats.length
  const i = s.seats.indexOf(from)
  return s.seats[(((i + steps * s.dir) % n) + n) % n]
}

export const canCall = (s: HMState, seat: number) =>
  s.winner < 0 && s.seats.includes(seat) && !s.called[seat] &&
  (s.hands[seat].length === 1 || (s.hands[seat].length === 2 && s.turn === seat))

export const catchable = (s: HMState, target: number) =>
  s.winner < 0 && s.seats.includes(target) && s.hands[target].length === 1 && !s.called[target]

function shuffle<T>(a: T[], rnd: () => number): T[] {
  const r = a.slice()
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rnd() * (i + 1)))
    ;[r[i], r[j]] = [r[j], r[i]]
  }
  return r
}

function clone(s: HMState): HMState {
  return {
    ...s,
    seats: s.seats.slice(),
    hands: s.hands.map((h) => h.slice()),
    draw: s.draw.slice(),
    discard: s.discard.slice(),
    called: s.called.slice(),
    last: { ...s.last },
    log: s.log.slice(),
  }
}

function log(s: HMState, line: string) {
  s.log.push(line)
  if (s.log.length > LOG_MAX) s.log.splice(0, s.log.length - LOG_MAX)
}

/** Rút n lá cho seat (tự trộn lại chồng bài đã đánh khi hết). Trả về các lá đã rút. */
function drawCards(s: HMState, seat: number, n: number, rnd: () => number): string[] {
  const got: string[] = []
  for (let i = 0; i < n; i++) {
    if (!s.draw.length) {
      if (s.discard.length <= 1) break
      const top = s.discard.pop()!
      s.draw = shuffle(s.discard, rnd)
      s.discard = [top]
      log(s, 'Chồng rút đã hết, bài đã đánh được trộn lại.')
    }
    const c = s.draw.pop()!
    s.hands[seat].push(c)
    got.push(c)
  }
  if (s.hands[seat].length > 1) s.called[seat] = false
  return got
}

export function newState(seats: number[], rnd: () => number): HMState {
  const order = [...new Set(seats)].filter((x) => x >= 0 && x < 4).sort((a, b) => a - b)
  const deck = shuffle(fullDeck(), rnd)
  const hands: string[][] = [[], [], [], []]
  for (let k = 0; k < 7; k++) for (const p of order) hands[p].push(deck.pop()!)
  // Lật lá mở màn: chỉ lấy lá số, các lá khác trả về đáy chồng rút
  let start = deck.pop()!
  while (!isNumber(start)) {
    deck.unshift(start)
    start = deck.pop()!
  }
  const first = order[Math.min(order.length - 1, Math.floor(rnd() * order.length))]
  return {
    v: 1,
    seats: order,
    hands,
    draw: deck,
    discard: [start],
    suit: parseCard(start).suit!,
    dir: 1,
    turn: first,
    drawn: '',
    called: [false, false, false, false],
    winner: -1,
    last: { seat: -1, t: 'deal', card: start, suit: '', target: -1, n: 0, seq: 0 },
    log: [`Chia mỗi người 7 lá. Lá mở màn: ${cardName(start)}. @${first} đi trước.`],
    seq: 0,
  }
}

function setLast(s: HMState, seat: number, t: HMLast['t'], extra: Partial<HMLast> = {}) {
  s.seq++
  s.last = { seat, t, card: '', suit: '', target: -1, n: 0, ...extra, seq: s.seq }
}

export function apply(s0: HMState, seat: number, a: HMAction, rnd: () => number): HMState | null {
  if (!a || typeof a !== 'object' || s0.winner >= 0 || !s0.seats.includes(seat)) return null
  const s = clone(s0)

  if (a.t === 'call') {
    if (!canCall(s, seat)) return null
    s.called[seat] = true
    setLast(s, seat, 'call')
    log(s, `@${seat} hô "${HOMOT_CALL}".`)
    return s
  }

  if (a.t === 'catch') {
    const target = a.target
    if (typeof target !== 'number' || target === seat || !catchable(s, target)) return null
    const got = drawCards(s, target, 2, rnd)
    setLast(s, seat, 'catch', { target, n: got.length })
    log(s, `@${seat} bắt lỗi @${target} quên hô "${HOMOT_CALL}": @${target} rút ${got.length} lá.`)
    return s
  }

  if (s.turn !== seat) return null

  if (a.t === 'draw') {
    if (s.drawn) return null
    const got = drawCards(s, seat, 1, rnd)
    setLast(s, seat, 'draw', { n: got.length })
    if (got.length && matches(s, got[0])) {
      s.drawn = got[0]
      log(s, `@${seat} rút 1 lá và có thể đánh ngay.`)
    } else {
      log(s, got.length ? `@${seat} rút 1 lá và mất lượt.` : `@${seat} không còn bài để rút, mất lượt.`)
      s.turn = nextSeat(s, seat)
    }
    return s
  }

  if (a.t === 'pass') {
    if (!s.drawn) return null
    s.drawn = ''
    setLast(s, seat, 'pass')
    log(s, `@${seat} bỏ lượt.`)
    s.turn = nextSeat(s, seat)
    return s
  }

  if (a.t !== 'play') return null
  const id = a.card
  const hand = s.hands[seat]
  const idx = hand.indexOf(id)
  if (idx < 0) return null
  if (s.drawn && id !== s.drawn) return null
  if (!matches(s, id)) return null
  const c = parseCard(id)
  if (!c.suit && !(a.suit && SUITS.includes(a.suit))) return null

  hand.splice(idx, 1)
  s.discard.push(id)
  s.drawn = ''
  s.suit = c.suit ?? a.suit!
  setLast(s, seat, 'play', { card: id, suit: c.suit ? '' : s.suit })
  log(s, c.suit ? `@${seat} đánh ${cardName(id)}.` : `@${seat} đánh ${cardName(id)}, chọn hệ ${SUIT_INFO[s.suit].name}.`)

  if (!hand.length) {
    s.winner = seat
    s.turn = -1
    log(s, `@${seat} hết bài và thắng ván!`)
    return s
  }
  if (hand.length > 1) s.called[seat] = false

  const two = s.seats.length === 2
  const nxt = nextSeat(s, seat)
  if (c.rank === 'skip' || (c.rank === 'rev' && two)) {
    log(s, `@${nxt} bị mất lượt.`)
    s.last.target = nxt
    s.turn = nextSeat(s, seat, 2)
  } else if (c.rank === 'rev') {
    s.dir = s.dir === 1 ? -1 : 1
    log(s, 'Chiều chơi đã đổi.')
    s.turn = nextSeat(s, seat)
  } else if (c.rank === 'd2' || c.rank === 'p4') {
    const got = drawCards(s, nxt, c.rank === 'd2' ? 2 : 4, rnd)
    s.last.target = nxt
    s.last.n = got.length
    log(s, `@${nxt} rút ${got.length} lá và mất lượt.`)
    s.turn = nextSeat(s, seat, 2)
  } else {
    s.turn = nxt
  }
  return s
}

// ---------- normalize ----------

function arr(x: unknown): unknown[] {
  if (Array.isArray(x)) return x
  if (x && typeof x === 'object') {
    const o = x as Record<string, unknown>
    const keys = Object.keys(o).filter((k) => /^\d+$/.test(k)).map(Number)
    if (!keys.length) return []
    const out: unknown[] = []
    for (const k of keys) out[k] = o[k]
    return out
  }
  return []
}
const strs = (x: unknown) => arr(x).filter((v): v is string => typeof v === 'string')
const num = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) ? x : d)
const str = (x: unknown) => (typeof x === 'string' ? x : '')

export function normalize(raw: unknown): HMState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const hr = arr(r.hands)
  const cr = arr(r.called)
  const l = (r.last && typeof r.last === 'object' ? r.last : {}) as Record<string, unknown>
  const suit = SUITS.includes(r.suit as Suit) ? (r.suit as Suit) : 'mai'
  return {
    v: 1,
    seats: arr(r.seats).filter((v): v is number => typeof v === 'number'),
    hands: [0, 1, 2, 3].map((i) => strs(hr[i])),
    draw: strs(r.draw),
    discard: strs(r.discard),
    suit,
    dir: r.dir === -1 ? -1 : 1,
    turn: num(r.turn, -1),
    drawn: str(r.drawn),
    called: [0, 1, 2, 3].map((i) => cr[i] === true),
    winner: num(r.winner, -1),
    last: {
      seat: num(l.seat, -1),
      t: (str(l.t) || 'deal') as HMLast['t'],
      card: str(l.card),
      suit: SUITS.includes(l.suit as Suit) ? (l.suit as Suit) : '',
      target: num(l.target, -1),
      n: num(l.n, 0),
      seq: num(l.seq, 0),
    },
    log: strs(r.log),
    seq: num(r.seq, 0),
  }
}

// ---------- kết quả ----------

export function result(s: HMState): number[] | null {
  if (s.winner < 0) return null
  const rest = s.seats.filter((p) => p !== s.winner)
  rest.sort((a, b) => handPoints(s.hands[a]) - handPoints(s.hands[b]) || s.seats.indexOf(a) - s.seats.indexOf(b))
  return [s.winner, ...rest]
}

// ---------- bot ----------

function bestSuit(hand: string[], exclude: string, rnd: () => number): Suit {
  const cnt: Record<Suit, number> = { mai: 0, dao: 0, truc: 0, sen: 0 }
  for (const c of hand) {
    if (c === exclude) continue
    const p = parseCard(c)
    if (p.suit) cnt[p.suit] += 1 + cardPoints(c) / 100
  }
  let best: Suit = SUITS[Math.min(3, Math.floor(rnd() * 4))]
  for (const su of SUITS) if (cnt[su] > cnt[best]) best = su
  return best
}

/** Máy nhìn bài một lúc rồi mới đánh; vừa rút hay vừa hô thì tiếp tay nhanh hơn */
export function botWait(s: HMState, seat: number): number {
  const quick = s.drawn || s.called[seat]
  return quick ? pace(900, 1800, s.seq, seat) : pace(1300, 3400, s.seq, seat)
}

export function bot(s: HMState, seat: number, rnd: () => number): HMAction {
  // Bắt lỗi trước (không tốn lượt)
  for (const p of s.seats) if (p !== seat && catchable(s, p)) return { t: 'catch', target: p }
  const hand = s.hands[seat]
  if (canCall(s, seat) && (hand.length === 1 || playableCards(s, seat).length > 0)) return { t: 'call' }

  const play = playableCards(s, seat)
  if (!play.length) return s.drawn ? { t: 'pass' } : { t: 'draw' }

  const nxt = nextSeat(s, seat)
  const danger = s.hands[nxt].length <= 2
  const minOther = Math.min(...s.seats.filter((p) => p !== seat).map((p) => s.hands[p].length))
  const suitCount = (su: Suit | null) => (su ? hand.filter((c) => parseCard(c).suit === su).length : 0)

  let best = play[0]
  let bestScore = -Infinity
  for (const id of play) {
    const c = parseCard(id)
    let sc: number
    if (!c.suit) {
      // Giữ lá đa sắc cho lúc cần; Pháo +4 dùng khi người kế sắp hết bài
      sc = c.rank === 'p4' ? (danger ? 60 : -40) : danger ? 5 : -30
      if (hand.length <= 2) sc += 50
    } else if (c.rank === 'skip' || c.rank === 'd2' || c.rank === 'rev') {
      sc = danger ? 40 + (c.rank === 'd2' ? 10 : 0) : 12
      if (c.rank === 'rev' && s.seats.length > 2 && danger) sc = 30
    } else {
      sc = cardPoints(id) + (minOther <= 2 ? cardPoints(id) : 0)
    }
    sc += suitCount(c.suit) * 2 + rnd()
    if (sc > bestScore) {
      bestScore = sc
      best = id
    }
  }
  const c = parseCard(best)
  return c.suit ? { t: 'play', card: best } : { t: 'play', card: best, suit: bestSuit(hand, best, rnd) }
}

export const turn = (s: HMState) => (s.winner >= 0 ? -1 : s.turn)

export function formatLog(line: string, names: string[]): string {
  return line.replace(/@(\d)/g, (_, d) => names[Number(d)] || `Ghế ${Number(d) + 1}`)
}

export const HoMot: GameDef<HMState, HMAction> = {
  id: 'homot',
  name: HOMOT_NAME,
  minPlayers: 2,
  maxPlayers: 4,
  newState: (seats, rnd) => newState(seats, rnd),
  normalize,
  turn,
  apply,
  bot,
  result,
}
