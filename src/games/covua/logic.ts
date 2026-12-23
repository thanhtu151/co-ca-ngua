// Cờ Vua: ván đấu 2 người có đồng hồ, xin hoà, xin đi lại, đầu hàng. Trạng thái là JSON thuần.
// Thế cờ hiện tại nằm ở fen; moves là toàn bộ nước đi (ký hiệu "e2e4", cách nhau bằng dấu cách)
// để dựng lại bàn cờ, xét lặp thế và đi lại.
//
// Phòng tới 8 người: hai người đánh, những người còn lại ngồi khán đài. Khán đài đoán nước kế tiếp,
// chọn bên cổ vũ, ném đồ, hiến kế khi được hỏi. Hết ván thì người thắng ở lại, người đầu hàng đợi vào thay.
// Buổi chơi chỉ dừng khi chủ phòng về phòng chờ, nên result() luôn là null.
import type { GameDef } from '../types'
import { pace } from '../../lib/pace'
import { think, quickScore, type Level } from './ai'
import { START, canMate, deadDraw, fromUci, inCheck, legal, make, parseFen, posKey, toFen, toUci, type Pos, type Side } from './engine'

export type CVEnd = '' | 'mate' | 'time' | 'resign' | 'agree' | 'stale' | 'repeat' | 'fifty' | 'dead' | 'timedead'
export type CVAsk = 'draw' | 'undo'
export const EMOTES = ['👏', '😎', '🤔', '😱', '😭', '🔥', '🙏', '☕']
export const TOSSES = ['🍅', '🌹', '🩴', '🍬']
const SEATS = 8
/** Điểm chung của cả phòng */
export const PTS = { win: 10, draw: 4, exact: 3, piece: 1, fan: 5 }
/** Chọn bên cổ vũ được tới hết nước thứ mấy (tính cả hai bên) */
export const FAN_UNTIL = 10
export const HELPS = 2

export type CVAction =
  | { t: 'mv'; m: string; now: number }
  | { t: 'tick'; now: number }
  | { t: 'resign' }
  | { t: 'ask'; what: CVAsk }
  | { t: 'reply'; ok: boolean; now: number }
  | { t: 'emo'; e: number; now: number }
  | { t: 'toss'; k: number; to: number; now: number }
  | { t: 'guess'; m: string }
  | { t: 'fan'; side: Side }
  | { t: 'help' }
  | { t: 'next'; now: number; away: number[] }

export interface CVState {
  v: 1
  white: number // ghế cầm Trắng
  black: number
  fen: string
  moves: string
  clk: [number, number] // mili giây còn lại lúc bắt đầu lượt: Trắng, Đen
  clk0: number // giờ ban đầu mỗi bên
  inc: number // mili giây được cộng sau mỗi nước
  t0: number // lúc đồng hồ của lượt này bắt đầu chạy
  level: Level
  ask: { seat: number; what: CVAsk } | null
  asked: [number, number] // số nước đã đi lúc mỗi bên xin lần cuối, để không xin liên tục
  no: number // ghế vừa bị từ chối lời xin, -1 nếu không có
  end: CVEnd
  win: number // ghế thắng, -1 nếu hoà hoặc chưa xong
  emo: { seat: number; e: number; at: number }[]
  toss: { seat: number; to: number; k: number; at: number }[]
  people: number[] // mọi ghế trong phòng
  queue: number[] // khán đài, theo thứ tự chờ vào đánh
  bots: number[]
  pts: number[] // điểm chung theo ghế
  wins: number[] // số ván thắng theo ghế
  streak: number // người đang giữ bàn thắng liền mấy ván
  champ: number // người vừa thắng ván trước và ở lại, -1 nếu chưa có
  round: number
  guess: { seat: number; m: string }[] // lời đoán cho nước sắp đi
  hit: { seat: number; p: number }[] // ai vừa đoán trúng, được mấy điểm
  scored: number // đã chấm đoán tới nước thứ mấy, để đi lại không được chấm hai lần
  fans: number[] // theo ghế: 1 cổ vũ Trắng, -1 cổ vũ Đen, 0 chưa chọn
  help: [number, number] // số lần còn được hỏi khán đài
  helpAt: number // đang hỏi khán đài cho nước thứ mấy, -1 nếu không
  seq: number
}

export const TIMES: { id: string; name: string; min: number; inc: number }[] = [
  { id: '3+2', name: '3 phút, cộng 2 giây mỗi nước', min: 3, inc: 2 },
  { id: '5+3', name: '5 phút, cộng 3 giây mỗi nước', min: 5, inc: 3 },
  { id: '10+5', name: '10 phút, cộng 5 giây mỗi nước', min: 10, inc: 5 },
  { id: '20+10', name: '20 phút, cộng 10 giây mỗi nước', min: 20, inc: 10 },
]
export const DEFAULT_TIME = '10+5'
export const LEVELS: [Level, string][] = [['easy', 'Dễ'], ['normal', 'Vừa'], ['hard', 'Khó']]
export const SIDES: [string, string][] = [['random', 'Bốc thăm'], ['host', 'Chủ phòng'], ['guest', 'Đối thủ']]
/** Chờ mọi người nhìn thấy bàn cờ rồi đồng hồ mới chạy */
const INTRO = 3000
const EMO_GAP = 1200

export const moveList = (s: CVState) => (s.moves ? s.moves.split(' ') : [])
export const sideToMove = (s: CVState): Side => (s.fen.split(' ')[1] === 'b' ? -1 : 1)
export const seatOf = (s: CVState, side: Side) => (side > 0 ? s.white : s.black)
export const sideOf = (s: CVState, seat: number): Side | 0 => (seat < 0 ? 0 : seat === s.white ? 1 : seat === s.black ? -1 : 0)
export const turn = (s: CVState) => (s.end ? -1 : seatOf(s, sideToMove(s)))
export const other = (s: CVState, seat: number) => (seat === s.white ? s.black : s.white)

/** Thời gian còn lại của một bên */
export function clockOf(s: CVState, side: Side, now: number): number {
  const left = s.clk[side > 0 ? 0 : 1]
  return s.end || sideToMove(s) !== side ? left : Math.max(0, left - Math.max(0, now - s.t0))
}
export const deadline = (s: CVState) => (s.end ? 0 : s.t0 + s.clk[sideToMove(s) > 0 ? 0 : 1])

/** Đi lại từ đầu, trả thế cờ và số lần mỗi thế đã xuất hiện */
function replay(moves: string[]): { p: Pos; seen: Map<string, number> } {
  const p = parseFen(START)
  const seen = new Map([[posKey(p), 1]])
  for (const u of moves) {
    make(p, fromUci(u))
    const k = posKey(p)
    seen.set(k, (seen.get(k) || 0) + 1)
  }
  return { p, seen }
}

const zeros = () => Array<number>(SEATS).fill(0)

export function newState(seats: number[], rnd: () => number, o: Record<string, unknown> = {}): CVState {
  const bots = Array.isArray(o.bots) ? (o.bots as number[]) : []
  const rank = (x: number) => (x === o.host ? 0 : bots.includes(x) ? 2 : 1)
  // người thật được đánh trước, máy ngồi khán đài
  const [host, guest, ...queue] = [...seats].sort((a, b) => rank(a) - rank(b) || a - b)
  const hostWhite = o.side === 'host' || (o.side !== 'guest' && rnd() < 0.5)
  const time = TIMES.find((x) => x.id === o.time) || TIMES.find((x) => x.id === DEFAULT_TIME)!
  return {
    v: 1,
    white: hostWhite ? host : guest,
    black: hostWhite ? guest : host,
    fen: START,
    moves: '',
    clk: [time.min * 60_000, time.min * 60_000],
    clk0: time.min * 60_000,
    inc: time.inc * 1000,
    t0: (typeof o.now === 'number' ? o.now : Date.now()) + INTRO,
    level: LEVELS.some(([l]) => l === o.level) ? (o.level as Level) : 'normal',
    ask: null,
    asked: [-1, -1],
    no: -1,
    end: '',
    win: -1,
    emo: [],
    toss: [],
    people: [...seats],
    queue,
    bots,
    pts: zeros(),
    wins: zeros(),
    streak: 0,
    champ: -1,
    round: 1,
    guess: [],
    hit: [],
    scored: 0,
    fans: zeros(),
    help: [HELPS, HELPS],
    helpAt: -1,
    seq: 0,
  }
}

function finish(s: CVState, end: CVEnd, win = -1): CVState {
  const pts = [...s.pts], wins = [...s.wins]
  if (win >= 0) {
    pts[win] += PTS.win
    wins[win]++
    for (const f of s.queue) if (s.fans[f] === sideOf(s, win)) pts[f] += PTS.fan
  } else for (const x of [s.white, s.black]) pts[x] += PTS.draw
  return { ...s, end, win, ask: null, pts, wins, guess: [], helpAt: -1, streak: win < 0 ? 0 : win === s.champ ? s.streak + 1 : 1 }
}

/** Ván kế: thắng ở lại cầm Đen, người đầu hàng đợi vào cầm Trắng. Phòng hai người thì đổi màu. */
function nextRound(s: CVState, now: number, away: number[]): CVState {
  const i = s.queue.findIndex((x) => !away.includes(x))
  let white = s.black, black = s.white
  const queue = [...s.queue]
  if (i >= 0) {
    // hoà thì người đang giữ bàn nhường ghế, chưa ai giữ bàn thì Trắng nhường
    const out = s.win >= 0 ? other(s, s.win) : s.champ >= 0 ? s.champ : s.white
    black = other(s, out)
    white = queue.splice(i, 1)[0]
    queue.push(out)
  }
  const full = s.clk0
  return {
    ...s,
    white, black, queue,
    champ: s.win,
    round: s.round + 1,
    fen: START, moves: '', clk: [full, full], t0: now + INTRO,
    ask: null, asked: [-1, -1], no: -1, end: '', win: -1,
    guess: [], hit: [], scored: 0, fans: zeros(), help: [HELPS, HELPS], helpAt: -1,
  }
}

/** Khán đài: ở trong phòng nhưng không đánh ván này */
export const isFan = (s: CVState, seat: number) => s.queue.includes(seat)
export const canCheer = (s: CVState, seat: number) => !s.end && isFan(s, seat) && !s.fans[seat] && moveList(s).length < FAN_UNTIL
export const canHelp = (s: CVState, seat: number) =>
  !s.end && turn(s) === seat && s.queue.length > 0 && s.helpAt < 0 && s.help[seat === s.white ? 0 : 1] > 0
/** Mỗi người chỉ thả cảm xúc hoặc ném đồ một lần trong chốc lát */
const tooSoon = (s: CVState, seat: number, now: number) => [...s.emo, ...s.toss].some((x) => x.seat === seat && now - x.at < EMO_GAP)

/** Bên đang đi hết giờ: thua, trừ khi đối phương không còn đủ quân để chiếu hết */
function flag(s: CVState): CVState {
  const side = sideToMove(s)
  const clk: [number, number] = [...s.clk]
  clk[side > 0 ? 0 : 1] = 0
  const foe = -side as Side
  return canMate(parseFen(s.fen), foe) ? finish({ ...s, clk }, 'time', seatOf(s, foe)) : finish({ ...s, clk }, 'timedead')
}

export function apply(s0: CVState, seat: number, a: CVAction): CVState | null {
  if (!a || typeof a !== 'object') return null
  const s: CVState = { ...s0, seq: s0.seq + 1 }
  if (a.t === 'emo') {
    // hết ván vẫn thả cảm xúc được
    if (!s.people.includes(seat) || !EMOTES[a.e] || typeof a.now !== 'number' || tooSoon(s, seat, a.now)) return null
    return { ...s, emo: [...s.emo.filter((x) => x.seat !== seat), { seat, e: a.e, at: a.now }] }
  }
  if (a.t === 'toss') {
    if (!s.people.includes(seat) || !s.people.includes(a.to) || a.to === seat || !TOSSES[a.k] || typeof a.now !== 'number' || tooSoon(s, seat, a.now)) return null
    return { ...s, toss: [...s.toss.filter((x) => x.seat !== seat), { seat, to: a.to, k: a.k, at: a.now }] }
  }
  if (a.t === 'next') return s.end && s.people.includes(seat) && typeof a.now === 'number' ? nextRound(s, a.now, Array.isArray(a.away) ? a.away : []) : null
  if (s.end) return null
  if (a.t === 'fan') {
    if (!canCheer(s, seat) || (a.side !== 1 && a.side !== -1)) return null
    const fans = [...s.fans]
    fans[seat] = a.side
    return { ...s, fans }
  }
  if (a.t === 'guess') {
    if (!isFan(s, seat) || typeof a.m !== 'string' || s.guess.some((x) => x.seat === seat)) return null
    if (!legal(parseFen(s.fen)).some((m) => toUci(m).slice(0, 4) === a.m)) return null
    return { ...s, guess: [...s.guess, { seat, m: a.m }] }
  }
  if (a.t === 'help') {
    if (!canHelp(s, seat)) return null
    const help: [number, number] = [...s.help]
    help[seat === s.white ? 0 : 1]--
    return { ...s, help, helpAt: moveList(s).length }
  }
  if (a.t === 'tick') return typeof a.now === 'number' && a.now >= deadline(s) ? flag(s) : null
  const mySide = sideOf(s, seat)
  if (!mySide) return null
  const mi = mySide > 0 ? 0 : 1
  const list = moveList(s)

  if (a.t === 'resign') return finish(s, 'resign', other(s, seat))

  if (a.t === 'ask') {
    if (s.ask || s.asked[mi] === list.length) return null
    if (a.what === 'undo' ? !canUndo(s, seat) : a.what !== 'draw') return null
    const asked: [number, number] = [...s.asked]
    asked[mi] = list.length
    return { ...s, ask: { seat, what: a.what }, asked, no: -1 }
  }

  if (a.t === 'reply') {
    if (!s.ask || s.ask.seat === seat || typeof a.now !== 'number') return null
    if (!a.ok) return { ...s, ask: null, no: s.ask.seat }
    if (s.ask.what === 'draw') return finish(s, 'agree')
    // đi lại: lùi tới trước nước gần nhất của người xin; giờ đã dùng thì không trả
    const side = sideToMove(s)
    const clk: [number, number] = [...s.clk]
    clk[side > 0 ? 0 : 1] = Math.max(1000, clockOf(s, side, a.now))
    const back = list.slice(0, list.length - (turn(s) === s.ask.seat ? 2 : 1))
    return { ...s, fen: toFen(replay(back).p), moves: back.join(' '), clk, t0: Math.max(a.now, s.t0), ask: null, asked: [-1, -1], no: -1, guess: [], hit: [], helpAt: -1 }
  }

  if (a.t !== 'mv' || typeof a.m !== 'string' || typeof a.now !== 'number' || turn(s) !== seat) return null
  const p = parseFen(s.fen)
  const m = legal(p).find((x) => toUci(x) === a.m)
  if (!m) return null
  const left = clockOf(s, mySide, a.now)
  if (left <= 0) return flag(s)
  make(p, m)
  const clk: [number, number] = [...s.clk]
  clk[mi] = left + s.inc
  const moves = [...list, a.m]
  // chấm lời đoán của khán đài
  const pts = [...s.pts]
  const hit = moves.length > s.scored
    ? s.guess.flatMap((g) => {
        const p = g.m === a.m.slice(0, 4) ? PTS.exact : g.m.slice(0, 2) === a.m.slice(0, 2) ? PTS.piece : 0
        if (p) pts[g.seat] += p
        return p ? [{ seat: g.seat, p }] : []
      })
    : []
  const n: CVState = {
    ...s,
    pts,
    hit,
    scored: Math.max(s.scored, moves.length),
    guess: [],
    helpAt: -1,
    fen: toFen(p),
    moves: moves.join(' '),
    clk,
    t0: Math.max(a.now, s.t0),
    // lời xin hoà của người vừa đi vẫn còn hiệu lực; mọi lời xin khác coi như bỏ qua
    ask: s.ask && s.ask.what === 'draw' && s.ask.seat === seat ? s.ask : null,
    no: -1,
  }
  if (!legal(p).length) return inCheck(p) ? finish(n, 'mate', seat) : finish(n, 'stale')
  if (deadDraw(p)) return finish(n, 'dead')
  if (p.half >= 100) return finish(n, 'fifty')
  if ((replay(moves).seen.get(posKey(p)) || 0) >= 3) return finish(n, 'repeat')
  return n
}

/** Người này đã đi ít nhất một nước để xin đi lại */
export function canUndo(s: CVState, seat: number): boolean {
  return !s.end && !!sideOf(s, seat) && moveList(s).length >= (turn(s) === seat ? 2 : 1)
}

/** Máy nghĩ một nước bao lâu: khai cuộc nhanh, giữa ván lâu hơn, sắp hết giờ thì đi vội */
function botThink(s: CVState): number {
  const n = moveList(s).length
  const ms = n < 8 ? pace(1200, 2800, s.t0, n) : pace(1600, 5000, s.t0, n)
  // có người ngồi khán đài thì chậm lại cho họ kịp đoán
  const slow = s.queue.some((x) => !s.bots.includes(x)) ? Math.max(4000, ms) : ms
  return Math.min(slow, Math.max(700, s.clk[n % 2] / 20))
}

export function bot(s: CVState, seat: number, rnd: () => number, now: number = Date.now()): CVAction {
  const idle: CVAction = { t: 'tick', now }
  if (s.end) return idle
  if (isFan(s, seat)) return botFan(s, seat, rnd, now)
  if (s.ask && s.ask.seat !== seat) {
    if (s.ask.what === 'undo') return { t: 'reply', ok: true, now }
    const p = parseFen(s.fen)
    const mine = quickScore(p) * (turn(s) === seat ? 1 : -1)
    return { t: 'reply', ok: mine < -150 || (moveList(s).length > 60 && mine < 60), now }
  }
  if (turn(s) !== seat || now < s.t0 + botThink(s)) return idle
  const { p, seen } = replay(moveList(s))
  const m = think(p, s.level, rnd, seen)
  return m ? { t: 'mv', m: toUci(m), now } : idle
}

/** Máy ngồi khán đài: chọn bên cổ vũ, thỉnh thoảng đoán, luôn hiến kế khi được hỏi */
function botFan(s: CVState, seat: number, rnd: () => number, now: number): CVAction {
  const n = moveList(s).length
  const dice = (n * 7 + seat * 5 + s.round * 3) % 11
  const asked = s.helpAt === n
  if (n > 1 && !asked && canCheer(s, seat)) return { t: 'fan', side: rnd() < 0.5 ? 1 : -1 }
  if ((asked || dice < 4) && now > s.t0 + 1500 && !s.guess.some((x) => x.seat === seat)) {
    const m = think(parseFen(s.fen), asked ? 'normal' : 'easy', rnd)
    if (m) return { t: 'guess', m: toUci(m).slice(0, 4) }
  }
  if (dice === 9 && now - s.t0 < 1500 && now > s.t0 && !tooSoon(s, seat, now - 4000)) return { t: 'emo', e: Math.floor(rnd() * EMOTES.length), now }
  return { t: 'tick', now }
}

/** Xem đầu tệp: buổi chơi do chủ phòng dừng */
export const result = (): number[] | null => null

const num = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) ? x : d)
const vals = (x: unknown): unknown[] => (Array.isArray(x) ? x : x && typeof x === 'object' ? Object.values(x) : [])
const seatsIn = (x: unknown) => vals(x).filter((v): v is number => typeof v === 'number')
/** Mảng theo ghế, chỗ thiếu là 0 */
const perSeat = (x: unknown) => zeros().map((_, i) => num(((x || {}) as Record<number, unknown>)[i], 0))
const pair = (x: unknown, d: number): [number, number] => {
  const o = (x || {}) as Record<number, unknown>
  return [num(o[0], d), num(o[1], d)]
}

export function normalize(raw: unknown): CVState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const ask = r.ask as { seat?: unknown; what?: unknown } | undefined
  return {
    v: 1,
    white: num(r.white, 0),
    black: num(r.black, 1),
    fen: typeof r.fen === 'string' ? r.fen : START,
    moves: typeof r.moves === 'string' ? r.moves : '',
    clk: pair(r.clk, 0),
    clk0: num(r.clk0, 600_000),
    inc: num(r.inc, 0),
    t0: num(r.t0, 0),
    level: LEVELS.some(([l]) => l === r.level) ? (r.level as Level) : 'normal',
    ask: ask && typeof ask.seat === 'number' ? { seat: ask.seat, what: ask.what === 'undo' ? 'undo' : 'draw' } : null,
    asked: pair(r.asked, -1),
    no: num(r.no, -1),
    end: typeof r.end === 'string' ? (r.end as CVEnd) : '',
    win: num(r.win, -1),
    emo: vals(r.emo).flatMap((x) => {
      const e = x as { seat?: unknown; e?: unknown; at?: unknown } | null
      return e && typeof e.seat === 'number' && typeof e.e === 'number' ? [{ seat: e.seat, e: e.e, at: num(e.at, 0) }] : []
    }),
    toss: vals(r.toss).flatMap((x) => {
      const e = x as { seat?: unknown; to?: unknown; k?: unknown; at?: unknown } | null
      return e && typeof e.seat === 'number' ? [{ seat: e.seat, to: num(e.to, -1), k: num(e.k, 0), at: num(e.at, 0) }] : []
    }),
    people: seatsIn(r.people),
    queue: seatsIn(r.queue),
    bots: seatsIn(r.bots),
    pts: perSeat(r.pts),
    wins: perSeat(r.wins),
    streak: num(r.streak, 0),
    champ: num(r.champ, -1),
    round: num(r.round, 1),
    guess: vals(r.guess).flatMap((x) => {
      const e = x as { seat?: unknown; m?: unknown } | null
      return e && typeof e.seat === 'number' && typeof e.m === 'string' ? [{ seat: e.seat, m: e.m }] : []
    }),
    hit: vals(r.hit).flatMap((x) => {
      const e = x as { seat?: unknown; p?: unknown } | null
      return e && typeof e.seat === 'number' ? [{ seat: e.seat, p: num(e.p, 0) }] : []
    }),
    scored: num(r.scored, 0),
    fans: perSeat(r.fans),
    help: pair(r.help, 0),
    helpAt: num(r.helpAt, -1),
    seq: num(r.seq, 0),
  }
}

export const CoVua: GameDef<CVState, CVAction> = {
  id: 'covua', name: 'Cờ Vua', minPlayers: 2, maxPlayers: SEATS,
  newState, normalize, turn, apply, bot, result,
}
