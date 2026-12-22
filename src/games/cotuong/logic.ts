// Ván cờ tướng 2 người theo hợp đồng chung của sảnh: lượt đi, đồng hồ, xin đi lại, cầu hoà, xin thua, luật lặp thế.
import type { GameDef } from '../types'
import {
  A, E, K, START, boardText, checkers, inCheck, kindOf, legalMoves, other, packMove, parseBoard, play, sideOf, unpackMoves,
  type Board, type Move, type Side,
} from './rules'
import { evaluate, quickMove } from './ai'

export const TIME_CHOICES = [5, 10, 20, 0] // phút mỗi bên, 0 là không tính giờ
export const DEFAULT_MINUTES = 10
export const LEVELS = [{ id: 1, name: 'Dễ' }, { id: 2, name: 'Vừa' }, { id: 3, name: 'Khó' }]
export const DEFAULT_LEVEL = 2
/** Đủ số nước này (tính cả hai bên) mà không ai ăn quân thì hoà */
export const QUIET_PLIES = 120
/** Bị từ chối cầu hoà thì đợi chừng này nước mới được xin tiếp */
export const ASK_GAP = 6
/** Mỗi bên được hỏi khán đài chừng này lần một ván */
export const HELPS = 3
const DRIFT_MS = 1500

export type Why = '' | 'mate' | 'stuck' | 'resign' | 'time' | 'perpetual' | 'agree' | 'repeat' | 'quiet' | 'bare'
export interface Ask { t: 'draw' | 'undo'; by: Side }

export interface CTState {
  v: 1
  /** ghế cầm Đỏ, ghế cầm Đen */
  players: number[]
  bots: number[]
  level: number
  board: string
  moves: string // mỗi nước 4 chữ số
  cur: Side
  /** hai bên lần lượt: giờ còn lại (ms) khi lượt hiện tại bắt đầu */
  clocks: number[]
  /** 0 là không tính giờ */
  minutes: number
  t0: number
  /** mã ván, để lời đoán của ván trước không lẫn sang ván sau */
  gid: number
  /** số lần mỗi bên còn được hỏi khán đài, và lượt (số nước đã đi) đang được hỏi */
  helps: number[]
  helpPly: number
  ask: Ask | null
  /** số nước đã đi khi mỗi bên cầu hoà lần cuối */
  asked: number[]
  /** lời báo gần nhất cho cả bàn: xin đi lại được đồng ý, từ chối… */
  note: { t: 'undone' | 'refused'; by: Side; what: 'draw' | 'undo'; seq: number } | null
  over: boolean
  winner: number // phe thắng, -1 là hoà hoặc chưa xong
  why: Why
  seq: number
}

export type CTAction =
  | { t: 'move'; from: number; to: number; now?: number; ply?: number }
  | { t: 'resign' }
  | { t: 'help' }
  | { t: 'ask'; what: 'draw' | 'undo' }
  | { t: 'answer'; ok: boolean; now?: number }
  | { t: 'tick'; now?: number }

export const sideOfSeat = (s: CTState, seat: number): Side | -1 => s.players.indexOf(seat) as Side | -1
export const plies = (s: CTState) => s.moves.length / 4
export const perMoveMs = (minutes: number) => (minutes <= 5 ? 60_000 : minutes <= 10 ? 120_000 : 180_000)

/** Lúc bên đang đi hết giờ; 0 nếu ván không tính giờ */
export function deadline(s: CTState): number {
  if (s.over || !s.minutes) return 0
  return s.t0 + Math.min(s.clocks[s.cur], perMoveMs(s.minutes))
}

/** Các thế cờ từ đầu ván tới giờ */
export function boardsOf(moves: string): Board[] {
  const out = [parseBoard(START)]
  for (const m of unpackMoves(moves)) out.push(play(out[out.length - 1], m))
  return out
}

/** Thế cuối cùng (cur sắp đi) đã lặp mấy lần, và bên nào chiếu liên tục suốt đoạn lặp (-1 nếu không có hoặc cả hai) */
export function repetition(boards: Board[], cur: Side): { times: number; chaser: Side | -1 } {
  const n = boards.length - 1
  const text = boards.map(boardText)
  let times = 1, first = n
  for (let i = n - 2; i >= 0; i -= 2) if (text[i] === text[n]) { times++; first = i }
  if (times < 2) return { times, chaser: -1 }
  const always: Record<Side, boolean> = { 0: true, 1: true }
  for (let i = first + 1; i <= n; i++) {
    const mover = (n - i) % 2 ? cur : other(cur)
    if (!inCheck(boards[i], other(mover))) always[mover] = false
  }
  return { times, chaser: always[0] === always[1] ? -1 : always[0] ? 0 : 1 }
}

function quietPlies(moves: string): number {
  const b = parseBoard(START)
  let q = 0
  for (const m of unpackMoves(moves)) {
    q = b[m.to] ? 0 : q + 1
    b[m.to] = b[m.from]
    b[m.from] = 0
  }
  return q
}

const canAttack = (b: Board) => b.some((p) => p !== 0 && ![K, A, E].includes(kindOf(p)))

function end(s: CTState, winner: Side | -1, why: Why): CTState {
  return { ...s, over: true, winner, why, ask: null }
}

const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : x && typeof x === 'object' ? Object.values(x) : [])
const num = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) ? x : d)
const side = (x: unknown): Side => (x === 1 ? 1 : 0)
const isBot = (s: CTState, x: Side) => s.bots.includes(s.players[x])

/** Xin đi lại thì lùi về đúng lượt của người xin */
const undoCount = (s: CTState, by: Side) => (s.cur === by ? 2 : 1)

function undo(s: CTState, by: Side, now?: number): CTState {
  const n = undoCount(s, by)
  const moves = s.moves.slice(0, s.moves.length - n * 4)
  return {
    ...s, moves, board: boardText(boardsOf(moves).at(-1)!), cur: by, t0: now ?? s.t0, ask: null, helpPly: -1,
    asked: s.asked.map((x) => Math.min(x, moves.length / 4)),
    note: { t: 'undone', by, what: 'undo', seq: s.seq + 1 }, seq: s.seq + 1,
  }
}

export const canUndo = (s: CTState, x: Side) => !s.over && plies(s) >= (s.cur === x ? 2 : 1)
export const canAskDraw = (s: CTState, x: Side) => !s.over && plies(s) >= 10 && (s.asked[x] < 0 || plies(s) - s.asked[x] >= ASK_GAP)

export const CoTuong: GameDef<CTState, CTAction> = {
  id: 'cotuong',
  name: 'Cờ Tướng',
  minPlayers: 2,
  maxPlayers: 2,

  newState(seats, rnd, o = {}) {
    const host = seats.includes(num(o.host, -1)) ? num(o.host, -1) : seats[0]
    const guest = seats.find((x) => x !== host)!
    // ván đấu lại thì chỉ định luôn ai cầm Đỏ
    const hostRed = seats.includes(num(o.red, -1)) ? o.red === host : o.first === 'host' || (o.first !== 'guest' && rnd() < 0.5)
    const bots = arr(o.bots).filter((x): x is number => typeof x === 'number' && seats.includes(x))
    // đấu với máy thì cứ thong thả nghĩ
    const minutes = bots.length ? 0 : TIME_CHOICES.includes(num(o.minutes, -1)) ? num(o.minutes, -1) : DEFAULT_MINUTES
    return {
      v: 1, players: hostRed ? [host, guest] : [guest, host], bots,
      level: Math.min(3, Math.max(1, Math.round(num(o.level, DEFAULT_LEVEL)))),
      board: START, moves: '', cur: 0, clocks: [minutes * 60_000, minutes * 60_000], minutes, t0: num(o.now, 0),
      gid: num(o.now, 0), helps: [HELPS, HELPS], helpPly: -1,
      ask: null, asked: [-1, -1], note: null, over: false, winner: -1, why: '', seq: 0,
    }
  },

  normalize(raw) {
    const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const players = arr(o.players).map((x) => num(x, 0))
    const clocks = arr(o.clocks).map((x) => num(x, 0))
    const asked = arr(o.asked).map((x) => num(x, -1))
    const helps = arr(o.helps).map((x) => num(x, 0))
    const ask = o.ask as Ask | null | undefined
    const note = o.note as CTState['note'] | undefined
    return {
      v: 1,
      players: players.length === 2 ? players : [0, 1],
      bots: arr(o.bots).map((x) => num(x, -1)).filter((x) => x >= 0),
      level: num(o.level, DEFAULT_LEVEL),
      board: typeof o.board === 'string' && o.board.length === 90 ? o.board : START,
      moves: typeof o.moves === 'string' ? o.moves : '',
      cur: side(o.cur),
      clocks: clocks.length === 2 ? clocks : [0, 0],
      minutes: num(o.minutes, 0),
      t0: num(o.t0, 0),
      gid: num(o.gid, 0),
      helps: helps.length === 2 ? helps : [0, 0],
      helpPly: num(o.helpPly, -1),
      ask: ask ? { t: ask.t === 'undo' ? 'undo' : 'draw', by: side(ask.by) } : null,
      asked: asked.length === 2 ? asked : [-1, -1],
      note: note ? { t: note.t === 'undone' ? 'undone' : 'refused', by: side(note.by), what: note.what === 'draw' ? 'draw' : 'undo', seq: num(note.seq, 0) } : null,
      over: o.over === true,
      winner: num(o.winner, -1),
      why: (typeof o.why === 'string' ? o.why : '') as Why,
      seq: num(o.seq, 0),
    }
  },

  turn: (s) => (s.over ? -1 : s.players[s.cur]),

  apply(s, seat, a) {
    if (s.over || !a) return null
    const me = sideOfSeat(s, seat)
    const seq = s.seq + 1
    if (a.t === 'tick') {
      const dl = deadline(s)
      if (!dl || a.now === undefined || a.now < dl) return null
      return { ...end(s, other(s.cur), 'time'), seq }
    }
    if (me < 0) return null
    const mine = me as Side, foe = other(mine)

    if (a.t === 'resign') return { ...end(s, foe, 'resign'), seq }

    if (a.t === 'help') {
      if (s.cur !== mine || s.helps[mine] <= 0 || s.helpPly === plies(s)) return null
      return { ...s, helps: s.helps.map((x, i) => (i === mine ? x - 1 : x)), helpPly: plies(s), seq }
    }

    if (a.t === 'ask') {
      if (s.ask) return null
      if (a.what === 'undo') {
        if (!canUndo(s, mine)) return null
        return isBot(s, foe) ? undo(s, mine) : { ...s, ask: { t: 'undo', by: mine }, seq }
      }
      if (!canAskDraw(s, mine)) return null
      const asked = s.asked.map((x, i) => (i === mine ? plies(s) : x))
      if (isBot(s, foe)) {
        // máy chỉ nhận hoà khi ván đã dài và nó không hơn gì
        const good = evaluate(parseBoard(s.board)) * (foe ? -1 : 1)
        if (plies(s) >= 40 && good <= 30) return { ...end({ ...s, asked }, -1, 'agree'), seq }
        return { ...s, asked, note: { t: 'refused', by: foe, what: 'draw', seq }, seq }
      }
      return { ...s, asked, ask: { t: 'draw', by: mine }, seq }
    }

    if (a.t === 'answer') {
      if (!s.ask || s.ask.by === mine) return null
      if (!a.ok) return { ...s, ask: null, note: { t: 'refused', by: mine, what: s.ask.t, seq }, seq }
      return s.ask.t === 'undo' ? undo(s, foe, a.now) : { ...end(s, -1, 'agree'), seq }
    }

    if (a.t !== 'move' || s.cur !== mine) return null
    if (a.ply !== undefined && a.ply !== plies(s)) return null // nước tính cho thế cũ, trước khi đi lại
    const b = parseBoard(s.board)
    const m: Move = { from: a.from, to: a.to }
    if (!b[m.from] || sideOf(b[m.from]) !== mine) return null
    if (!legalMoves(b, mine).some((x) => x.from === m.from && x.to === m.to)) return null
    const clocks = [...s.clocks]
    if (s.minutes && a.now !== undefined) {
      const used = Math.max(0, a.now - s.t0)
      if (used > Math.min(clocks[mine], perMoveMs(s.minutes)) + DRIFT_MS) return { ...end(s, foe, 'time'), seq }
      clocks[mine] = Math.max(0, clocks[mine] - used)
    }
    const nb = play(b, m)
    const moves = s.moves + packMove(m)
    const n: CTState = { ...s, board: boardText(nb), moves, cur: foe, clocks, t0: a.now ?? s.t0, ask: null, note: null, helpPly: -1, seq }
    if (!legalMoves(nb, foe).length) return end(n, mine, checkers(nb, foe).length ? 'mate' : 'stuck')
    if (!canAttack(nb)) return end(n, -1, 'bare')
    const rep = repetition(boardsOf(moves), foe)
    if (rep.times >= 3) return rep.chaser < 0 ? end(n, -1, 'repeat') : end(n, other(rep.chaser as Side), 'perpetual')
    if (quietPlies(moves) >= QUIET_PLIES) return end(n, -1, 'quiet')
    return n
  },

  /** Nước đi nhanh, dùng khi không chạy được luồng nền (xem useBotMind) và trong kiểm thử */
  bot(s, seat, rnd) {
    const x = sideOfSeat(s, seat)
    if (s.over || x < 0) return { t: 'tick' }
    if (s.ask && s.ask.by !== x) return { t: 'answer', ok: s.ask.t === 'undo' }
    if (s.cur !== x) return { t: 'tick' }
    const m = quickMove(s.moves, s.level, rnd)
    return m ? { t: 'move', ...m, ply: plies(s) } : { t: 'resign' }
  },

  result: (s) => (!s.over ? null : s.winner < 0 ? [...s.players] : [s.players[s.winner], s.players[other(s.winner as Side)]]),
}
