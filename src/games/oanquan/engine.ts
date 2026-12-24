// Ô ăn quan — luật truyền thống (2 người) và "bàn 4 cạnh" (3–4 người).
//
// Bàn là một vòng ô. Với K cạnh (2 hoặc 4), vòng có 6K ô:
//   ô 6k là ô quan (đầu bàn / góc bàn), ô 6k+1..6k+5 là 5 ô dân của cạnh k.
//   2p: ô 0 = quan trái, 1..5 = cạnh 0 (người thứ nhất), ô 6 = quan phải, 7..11 = cạnh 1.
//   4p: ô 0,6,12,18 = 4 góc; cạnh k thuộc ghế k nếu ghế k có người, ngược lại bỏ trống (-1).
// Hướng dir = +1 là đi theo chiều tăng chỉ số ô (trên giao diện: ô của mình ở dưới, +1 = sang phải).
//
// Quyết định luật (ghi rõ để giao diện và test dùng chung):
// - Ô quan giữ "quan" (đếm riêng, 0/1, mỗi quan = 10 điểm) và sỏi thường (1 điểm) được rải vào.
// - Không có luật "quan non": được ăn ô quan bất cứ lúc nào, miễn ô đó không trống.
// - Không được bốc ô quan để rải tiếp: rải xong mà ô kế tiếp là ô quan còn quân → mất lượt.
// - Ô kế tiếp là ô dân có quân → bốc lên rải tiếp. Ô kế tiếp trống và ô sau nó có quân → ăn,
//   rồi xét tiếp (trống + có quân → ăn tiếp). Hai ô trống liền nhau hoặc gặp ô có quân → hết lượt.
//   Ô quan đã bị ăn sạch (không quan, không sỏi) được coi như ô trống.
// - Đến lượt mà các ô dân của mình đều trống → tự động rải 1 sỏi vào mỗi ô từ phần đã ăn.
//   Không đủ thì vay (phần sỏi đã ăn có thể âm, tức là điểm âm).
// - Hết ván khi mọi ô quan đều trống; sỏi còn trên mỗi cạnh thuộc về chủ cạnh đó
//   (cạnh không có chủ giữ nguyên trên bàn). Có giới hạn MAX_MOVES lượt để ván luôn kết thúc.
// - 3 người: dùng bàn 4 cạnh, cạnh của ghế trống vẫn có sỏi, vẫn được rải qua và bị ăn, nhưng không ai bốc.
// - Bật "bán nhà" thì chơi nhiều ván liền, luật ở houses.ts.
// - Mỗi lượt bốc tiếp tối đa MAX_PICKS lần để chuỗi rải luôn dừng.
import type { GameDef } from '../types'
import { pace } from '../pace'
import { compareMatch, matchDone, newMatch, sellable, sellHouse, settle, type OQDeed, type OQMatch, type OQSale } from './houses'

export type Dir = 1 | -1
export interface OQMove { cell: number; dir: Dir }
/** rải quân, bán một nhà, hoặc vào ván sau */
export type OQAction = OQMove | { sell: number } | { next: true }
export type OQMode = '2p' | '4p'

export interface OQLast {
  seat: number
  from: number
  dir: Dir
  /** các ô theo thứ tự bàn tay đi qua: ô bốc đầu tiên, từng ô rải, các ô bốc tiếp */
  path: number[]
  /** các ô bốc lên rải tiếp (cũng nằm trong path) */
  picks: number[]
  /** các ô bị ăn theo thứ tự */
  captures: number[]
  gainStones: number
  gainQuan: number
  seq: number
}

export interface OQSpread { seat: number; debt: boolean; seq: number }

export interface OQState {
  mode: OQMode
  /** các ghế có người, tăng dần (thứ tự lượt chơi) */
  players: number[]
  /** chủ của từng cạnh (ghế 0..3 hoặc -1 nếu không có chủ) */
  sides: number[]
  /** số sỏi thường trên từng ô (6K ô) */
  stones: number[]
  /** số quan trên từng ô (chỉ ô 6k có thể là 1) */
  quan: number[]
  /** sỏi đã ăn theo ghế (4 phần tử), có thể âm khi vay */
  capStones: number[]
  /** quan đã ăn theo ghế (4 phần tử) */
  capQuan: number[]
  /** điểm theo ghế = capStones + 10 * capQuan */
  scores: number[]
  turn: number
  over: boolean
  moves: number
  seq: number
  last: OQLast | null
  spread: OQSpread | null
  log: string[]
  /** trận nhiều ván có bán nhà; null khi chơi một ván */
  match: OQMatch | null
}

export const QUAN_VALUE = 10

/** Hoạt cảnh rải quân: mỗi ô mất chừng này, nước càng dài thì tay càng nhanh */
export const stepMs = (frames: number) => Math.max(55, Math.min(180, Math.round(7000 / Math.max(1, frames))))
/** Lúc ăn quân thì dừng lại lâu hơn */
export const CAPTURE_SLOW = 2.2

/** Máy chờ rải xong quân của nước trước, rồi đếm quân một lúc như người */
export function botWait(s: OQState, seat: number): number {
  const l = s.last
  const n = l ? l.path.length + l.captures.length : 0
  const show = l && l.seq === s.seq ? stepMs(n) * (l.path.length + l.captures.length * CAPTURE_SLOW) : 0
  // bán nhà xong thì để cả bàn kịp đọc kết quả
  if (s.match?.phase === 'ready') return Math.round(show) + pace(6000, 8000, s.seq, seat)
  return Math.round(show) + pace(1300, 3600, s.seq, seat, s.stones.reduce((a, x, i) => a + x * (i + 1), 0))
}
export const START_STONES = 5
export const MAX_MOVES = 400
export const MAX_PICKS = 60
const MAX_PATH = 800
const LOG_MAX = 30
export const SEAT_NAMES = ['Cam', 'Đỏ', 'Xanh', 'Tím']

export const sideCount = (s: { sides: number[] }) => s.sides.length
export const cellCount = (s: { sides: number[] }) => s.sides.length * 6
export const isQuanCell = (i: number) => i % 6 === 0
export const sideOf = (i: number) => (isQuanCell(i) ? -1 : Math.floor(i / 6))
export const ownerOf = (s: OQState, i: number) => (isQuanCell(i) ? -1 : (s.sides[sideOf(i)] ?? -1))
export const sideCells = (k: number) => [1, 2, 3, 4, 5].map((j) => k * 6 + j)
/** Quân còn trong ô lúc hết ván về ai: người đã mua nhà, hoặc chủ của cạnh */
export const keeperOf = (s: OQState, i: number) => (s.match && s.match.keep[i] >= 0 ? s.match.keep[i] : ownerOf(s, i))
export const mySide = (s: OQState, seat: number) => s.sides.indexOf(seat)

const mod = (a: number, n: number) => ((a % n) + n) % n

function calcScores(capStones: number[], capQuan: number[]) {
  return [0, 1, 2, 3].map((i) => capStones[i] + QUAN_VALUE * capQuan[i])
}

function pushLog(log: string[], line: string) {
  const out = [...log, line]
  return out.length > LOG_MAX ? out.slice(out.length - LOG_MAX) : out
}

function freshBoard(n: number) {
  const capStones = [0, 0, 0, 0]
  const capQuan = [0, 0, 0, 0]
  return {
    stones: Array.from({ length: n }, (_, i) => (isQuanCell(i) ? 0 : START_STONES)),
    quan: Array.from({ length: n }, (_, i) => (isQuanCell(i) ? 1 : 0)),
    capStones, capQuan, scores: calcScores(capStones, capQuan),
  }
}

export function newOQ(seats: number[], options?: Record<string, unknown>): OQState {
  const players = [...new Set(seats.filter((x) => Number.isInteger(x) && x >= 0 && x < 4))].sort((a, b) => a - b)
  let mode: OQMode = options?.mode === '2p' || options?.mode === '4p' ? options.mode : players.length > 2 ? '4p' : '2p'
  if (players.length > 2) mode = '4p'
  // 2p: cạnh 0 thuộc người có ghế nhỏ hơn; 4p: cạnh k thuộc ghế k
  const sides = mode === '2p'
    ? [players[0] ?? -1, players[1] ?? -1]
    : [0, 1, 2, 3].map((k) => (players.includes(k) ? k : -1))
  return {
    mode, players, sides, ...freshBoard(sides.length * 6),
    turn: players[0] ?? -1,
    over: players.length < 2,
    moves: 0, seq: 0, last: null, spread: null,
    log: [mode === '2p' ? 'Ván mới: bàn 2 người, mỗi bên 5 ô dân.' : `Ván mới: bàn 4 cạnh, ${players.length} người chơi.`],
    match: options?.houses === 'on' ? newMatch(sides.length * 6) : null,
  }
}

const inPlay = (s: OQState) => !s.match || s.match.phase === 'play'

export function isLegal(s: OQState, seat: number, a: OQMove): boolean {
  if (s.over || !inPlay(s) || seat !== s.turn || !a || typeof a !== 'object') return false
  const n = cellCount(s)
  if (!Number.isInteger(a.cell) || a.cell < 0 || a.cell >= n) return false
  if (a.dir !== 1 && a.dir !== -1) return false
  if (isQuanCell(a.cell) || ownerOf(s, a.cell) !== seat) return false
  return s.stones[a.cell] > 0
}

export function legalMoves(s: OQState, seat: number): OQMove[] {
  if (s.over || !inPlay(s) || seat !== s.turn) return []
  const k = mySide(s, seat)
  if (k < 0) return []
  const out: OQMove[] = []
  for (const c of sideCells(k)) if (s.stones[c] > 0) out.push({ cell: c, dir: -1 }, { cell: c, dir: 1 })
  return out
}

export interface OQFrame {
  stones: number[]
  quan: number[]
  /** vị trí bàn tay */
  hand: number
  /** số sỏi còn trong tay */
  inHand: number
  /** ô vừa bị ăn ở khung này (-1 nếu không) */
  cap: number
}

interface SowResult {
  stones: number[]
  quan: number[]
  path: number[]
  picks: number[]
  captures: number[]
  gainStones: number
  gainQuan: number
}

/** Thực hiện một nước rải (không kiểm tra hợp lệ). rec nhận từng khung để giao diện diễn hoạt. */
function sow(s: OQState, a: OQMove, rec?: (f: OQFrame) => void): SowResult {
  const n = cellCount(s)
  const st = s.stones.slice()
  const q = s.quan.slice()
  const dir = a.dir
  const path: number[] = [a.cell]
  const picks: number[] = []
  const captures: number[] = []
  let gainStones = 0, gainQuan = 0
  const push = (c: number) => { if (path.length < MAX_PATH) path.push(c) }
  const frame = (hand: number, inHand: number, cap = -1) => rec?.({ stones: st.slice(), quan: q.slice(), hand, inHand, cap })

  let pos = a.cell
  let hand = st[pos]
  st[pos] = 0
  frame(pos, hand)
  let pickCount = 0
  for (;;) {
    while (hand > 0) {
      pos = mod(pos + dir, n)
      st[pos]++
      hand--
      push(pos)
      frame(pos, hand)
    }
    const nx = mod(pos + dir, n)
    if (!isQuanCell(nx) && st[nx] > 0) {
      if (++pickCount > MAX_PICKS) break
      pos = nx
      hand = st[nx]
      st[nx] = 0
      picks.push(nx)
      push(nx)
      frame(pos, hand)
      continue
    }
    // xét ăn liên tiếp
    let p = pos
    for (let guard = 0; guard < n; guard++) {
      const e = mod(p + dir, n)
      if (st[e] > 0 || q[e] > 0) break
      const t = mod(e + dir, n)
      if (st[t] === 0 && q[t] === 0) break
      gainStones += st[t]
      gainQuan += q[t]
      st[t] = 0
      q[t] = 0
      captures.push(t)
      frame(t, 0, t)
      p = t
    }
    break
  }
  return { stones: st, quan: q, path, picks, captures, gainStones, gainQuan }
}

/** Dựng lại các khung diễn hoạt của nước a trên trạng thái s (trước khi đi). */
export function traceMove(s: OQState, a: OQMove): OQFrame[] {
  const frames: OQFrame[] = []
  sow(s, a, (f) => { if (frames.length < MAX_PATH) frames.push(f) })
  return frames
}

function allQuanEmpty(stones: number[], quan: number[]) {
  for (let i = 0; i < stones.length; i += 6) if (stones[i] > 0 || quan[i] > 0) return false
  return true
}

function nextPlayer(s: OQState, seat: number) {
  const ps = s.players
  const i = ps.indexOf(seat)
  return ps[(i + 1) % ps.length]
}

function describeGain(name: string, st: number, qn: number) {
  if (st === 0 && qn === 0) return `${name} đi xong, không ăn được quân nào.`
  const parts: string[] = []
  if (st > 0) parts.push(`${st} quân`)
  if (qn > 0) parts.push(`${qn} quan`)
  return `${name} ăn ${parts.join(' và ')}.`
}

export function rank(s: OQState): number[] {
  if (s.match && s.over) return [...s.players].sort((a, b) => compareMatch(s, a, b) || s.players.indexOf(a) - s.players.indexOf(b))
  return [...s.players].sort((a, b) => s.scores[b] - s.scores[a] || s.players.indexOf(a) - s.players.indexOf(b))
}

function finish(s: OQState, reason: string): OQState {
  const stones = s.stones.slice()
  const capStones = s.capStones.slice()
  const sum = [0, 0, 0, 0]
  for (let c = 0; c < stones.length; c++) {
    const to = keeperOf(s, c)
    if (to < 0) continue
    const half = s.match && s.match.pawn[c] >= 0 ? Math.floor(stones[c] / 2) : 0
    if (half) sum[s.match!.pawn[c]] += half
    sum[to] += stones[c] - half
    stones[c] = 0
  }
  const swept = s.players.filter((p) => sum[p] > 0).map((p) => `${SEAT_NAMES[p]} +${sum[p]}`)
  for (const p of s.players) capStones[p] += sum[p]
  const scores = calcScores(capStones, s.capQuan)
  let log = pushLog(s.log, swept.length ? `${reason} Thu quân còn lại: ${swept.join(', ')}.` : reason)
  if (s.match) return closeRound({ ...s, stones, capStones, scores, log }, s.match)
  const out: OQState = { ...s, stones, capStones, scores, over: true, turn: -1 }
  const r = rank(out)
  const best = scores[r[0]]
  const top = r.filter((x) => scores[x] === best)
  log = pushLog(log, top.length > 1
    ? `Ván kết thúc: hòa giữa ${top.map((x) => SEAT_NAMES[x]).join(', ')} với ${best} điểm.`
    : `Ván kết thúc: ${SEAT_NAMES[r[0]]} thắng với ${best} điểm.`)
  out.log = log
  return out
}

/** Hết một ván của trận bán nhà: chuộc và trả nhà, rồi chờ người thiếu quân chọn nhà bán */
function closeRound(s: OQState, m: OQMatch): OQState {
  const { keep, deeds, sales } = settle(s.sides, s.players, s.scores, m.keep, m.round >= m.max)
  let log = pushLog(s.log, `Hết ván ${m.round}: ${rank(s).map((p) => `${SEAT_NAMES[p]} ${s.scores[p]}`).join(', ')} điểm.`)
  for (const d of deeds) log = pushLog(log, `${SEAT_NAMES[d.seat]} chuộc lại một nhà từ ${SEAT_NAMES[d.to]}.`)
  for (const x of sales) log = pushLog(log, `${SEAT_NAMES[x.seat]} thiếu quân, phải ${x.pawn ? 'cầm' : 'bán'} ${x.n} nhà cho ${SEAT_NAMES[x.to]}.`)
  return afterSale({ ...s, log }, { ...m, keep, pawn: m.pawn.map(() => -1), deeds, sales, total: m.total.map((x, i) => x + s.scores[i]) })
}

const starter = (s: OQState, round: number) => s.players[(round - 1) % s.players.length]

function afterSale(s: OQState, m: OQMatch): OQState {
  if (m.sales.length) return { ...s, match: { ...m, phase: 'sell' }, turn: m.sales[0].seat }
  const out: OQState = { ...s, match: { ...m, phase: 'ready' }, turn: starter(s, m.round + 1) }
  if (!matchDone(m, s.sides, s.players)) return out
  out.over = true
  out.turn = -1
  const r = rank(out)
  const top = r.filter((p) => compareMatch(out, p, r[0]) === 0)
  out.log = pushLog(s.log, top.length > 1
    ? `Trận kết thúc: hòa giữa ${top.map((x) => SEAT_NAMES[x]).join(', ')}.`
    : `Trận kết thúc: ${SEAT_NAMES[r[0]]} thắng.`)
  return out
}

function applySell(s: OQState, seat: number, cell: number): OQState | null {
  const m = s.match && !s.over ? sellHouse(s.match, s.sides, seat, cell) : null
  if (!m) return null
  const { kind, to } = m.deeds[m.deeds.length - 1]
  return afterSale({ ...s, seq: s.seq + 1, log: pushLog(s.log, `${SEAT_NAMES[seat]} ${kind === 'pawn' ? 'cầm' : 'bán'} một nhà cho ${SEAT_NAMES[to]}.`) }, m)
}

/** Ai trong ván cũng bấm vào ván sau được; bàn bày lại đủ quân, nhà đã bán giữ nguyên chủ */
function nextRound(s: OQState, seat: number): OQState | null {
  const m = s.match
  if (!m || s.over || m.phase !== 'ready' || !s.players.includes(seat)) return null
  const round = m.round + 1
  const first = starter(s, round)
  return {
    ...s, ...freshBoard(s.stones.length),
    match: { ...m, round, phase: 'play', deeds: [] },
    turn: first, moves: 0, seq: s.seq + 1, last: null, spread: null,
    log: pushLog(s.log, `Ván ${round}: ${SEAT_NAMES[first]} đi trước.`),
  }
}

function applyMove(s: OQState, seat: number, a: OQMove): OQState | null {
  if (!isLegal(s, seat, a)) return null
  const r = sow(s, a)
  const capStones = s.capStones.slice()
  const capQuan = s.capQuan.slice()
  capStones[seat] += r.gainStones
  capQuan[seat] += r.gainQuan
  const seq = s.seq + 1
  let out: OQState = {
    ...s,
    stones: r.stones, quan: r.quan, capStones, capQuan,
    scores: calcScores(capStones, capQuan),
    moves: s.moves + 1, seq,
    last: { seat, from: a.cell, dir: a.dir, path: r.path, picks: r.picks, captures: r.captures, gainStones: r.gainStones, gainQuan: r.gainQuan, seq },
    spread: null,
    log: pushLog(s.log, describeGain(SEAT_NAMES[seat], r.gainStones, r.gainQuan)),
  }
  if (allQuanEmpty(out.stones, out.quan)) return finish(out, 'Các ô quan đã hết.')
  if (out.moves >= MAX_MOVES) return finish(out, `Đã đủ ${MAX_MOVES} lượt.`)
  const nxt = nextPlayer(out, seat)
  out.turn = nxt
  const k = mySide(out, nxt)
  if (k >= 0 && sideCells(k).every((c) => out.stones[c] === 0)) {
    const stones = out.stones.slice()
    for (const c of sideCells(k)) stones[c] = 1
    const cs = out.capStones.slice()
    const debt = cs[nxt] < 5
    cs[nxt] -= 5
    out = {
      ...out, stones, capStones: cs,
      scores: calcScores(cs, out.capQuan),
      spread: { seat: nxt, debt, seq },
      log: pushLog(out.log, debt
        ? `${SEAT_NAMES[nxt]} hết quân trên bàn, vay để rải 5 quân (còn ${cs[nxt]}).`
        : `${SEAT_NAMES[nxt]} hết quân trên bàn, rải 5 quân từ phần đã ăn.`),
    }
  }
  return out
}

/** Điểm ăn được ngay của một nước (quan = 10). */
export function moveGain(s: OQState, a: OQMove) {
  const r = sow(s, a)
  return r.gainStones + QUAN_VALUE * r.gainQuan
}

// ---------- chuẩn hóa dữ liệu thô từ Firebase ----------
function toArr(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw
  if (raw && typeof raw === 'object') {
    const o = raw as Record<string, unknown>
    const keys = Object.keys(o).filter((k) => /^\d+$/.test(k)).map(Number)
    if (!keys.length) return []
    const out: unknown[] = Array(Math.max(...keys) + 1).fill(undefined)
    for (const k of keys) out[k] = o[String(k)]
    return out
  }
  return []
}
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const numArr = (raw: unknown, len: number, d = 0) => {
  const a = toArr(raw)
  return Array.from({ length: len }, (_, i) => num(a[i], d))
}
const intList = (raw: unknown) => toArr(raw).filter((v): v is number => typeof v === 'number' && Number.isFinite(v))

function normalizeMatch(raw: unknown, cells: number): OQMatch | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const rows = (x: unknown) => toArr(x).filter((v): v is Record<string, unknown> => !!v && typeof v === 'object')
  return {
    round: num(o.round, 1), max: num(o.max, 1),
    phase: o.phase === 'sell' || o.phase === 'ready' ? o.phase : 'play',
    keep: numArr(o.keep, cells, -1),
    pawn: numArr(o.pawn, cells, -1),
    sales: rows(o.sales).map((x): OQSale => ({ seat: num(x.seat), to: num(x.to), n: num(x.n), pawn: x.pawn === true })),
    deeds: rows(o.deeds).map((x): OQDeed => ({ kind: x.kind === 'back' || x.kind === 'pawn' ? x.kind : 'sell', seat: num(x.seat), to: num(x.to), cell: num(x.cell) })),
    total: numArr(o.total, 4),
  }
}

export function normalizeOQ(raw: unknown): OQState {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const players = intList(o.players).filter((x) => x >= 0 && x < 4)
  const mode: OQMode = o.mode === '2p' ? '2p' : o.mode === '4p' ? '4p' : players.length > 2 ? '4p' : '2p'
  const k = mode === '2p' ? 2 : 4
  const sides = numArr(o.sides, k, -1)
  const n = k * 6
  const capStones = numArr(o.capStones, 4)
  const capQuan = numArr(o.capQuan, 4)
  let last: OQLast | null = null
  if (o.last && typeof o.last === 'object') {
    const l = o.last as Record<string, unknown>
    last = {
      seat: num(l.seat, -1), from: num(l.from, 0), dir: l.dir === -1 ? -1 : 1,
      path: intList(l.path), picks: intList(l.picks), captures: intList(l.captures),
      gainStones: num(l.gainStones), gainQuan: num(l.gainQuan), seq: num(l.seq),
    }
  }
  let spread: OQSpread | null = null
  if (o.spread && typeof o.spread === 'object') {
    const p = o.spread as Record<string, unknown>
    spread = { seat: num(p.seat, -1), debt: p.debt === true, seq: num(p.seq) }
  }
  const over = o.over === true
  return {
    mode, players, sides,
    stones: numArr(o.stones, n),
    quan: numArr(o.quan, n),
    capStones, capQuan,
    scores: calcScores(capStones, capQuan),
    turn: over ? -1 : num(o.turn, players[0] ?? -1),
    over,
    moves: num(o.moves), seq: num(o.seq),
    last, spread,
    log: toArr(o.log).filter((x): x is string => typeof x === 'string'),
    match: normalizeMatch(o.match, n),
  }
}

export const oanquan: GameDef<OQState, OQAction> = {
  id: 'oanquan',
  name: 'Ô ăn quan',
  minPlayers: 2,
  maxPlayers: 4,
  newState: (seats, _rnd, options) => newOQ(seats, options),
  normalize: normalizeOQ,
  turn: (s) => (s.over ? -1 : s.turn),
  apply(s, seat, a) {
    if (!a || typeof a !== 'object') return null
    if ('sell' in a) return applySell(s, seat, a.sell)
    if ('next' in a) return nextRound(s, seat)
    return applyMove(s, seat, a)
  },
  bot(s, seat, rnd) {
    if (s.match?.phase === 'ready') return { next: true }
    if (s.match?.phase === 'sell') {
      const own = sellable(s.match, s.sides, seat)
      return { sell: own[Math.min(own.length - 1, Math.floor(rnd() * own.length))] ?? -1 }
    }
    const moves = legalMoves(s, seat)
    if (!moves.length) return { cell: sideCells(Math.max(0, mySide(s, seat)))[0], dir: 1 }
    let best = -Infinity
    let pool: OQMove[] = []
    for (const m of moves) {
      const g = moveGain(s, m)
      if (g > best) { best = g; pool = [m] } else if (g === best) pool.push(m)
    }
    return pool[Math.min(pool.length - 1, Math.floor(rnd() * pool.length))]
  },
  result: (s) => (s.over ? rank(s) : null),
}
