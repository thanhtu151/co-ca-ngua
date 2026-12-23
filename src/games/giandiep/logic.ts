// Luật game "Ai Là Gián Điệp" (trò chơi suy luận bằng từ).
// Trạng thái là JSON thuần; thời gian luôn do người gọi truyền vào qua `now` (ms) trong hành động.
//
// Quyết định luật:
// - Cả phòng nhận cùng một từ, gián điệp nhận một từ gần giống. Không ai được báo mình thuộc phe nào.
// - 4–6 người: 1 gián điệp; 7–8 người: 2 (cùng một từ). Phòng từ 6 người chọn tay được 1 hoặc 2.
// - Mỗi vòng: viết gợi ý cùng lúc (giấu tới khi đủ) → bàn bạc, giăng dây nghi ngờ → bỏ phiếu kín → công bố.
// - Gợi ý không được chứa từ của chính mình, không được trùng gợi ý các vòng trước.
// - Hoà phiếu: bầu lại một lần giữa những người hoà; vẫn hoà hoặc không ai bầu thì không ai bị loại.
// - Gián điệp bị loại được đoán từ của cả phòng một lần: đúng thì phe gián điệp thắng ngay.
// - Dân thắng khi hết gián điệp. Gián điệp thắng khi số gián điệp ≥ số dân còn lại, hoặc qua hết MAX_ROUNDS vòng.
import type { GameDef } from '../types'
import { pace } from '../../lib/pace'
import { PAIRS, TOPICS, VAGUE, type Topic } from './words'

export const MAX_SEATS = 8
export const MIN_PLAYERS = 4
export const MAX_ROUNDS = 8
export const WORD_MS = 15_000
export const VOTE_MS = 20_000
export const REVEAL_MS = 7_000
export const GUESS_MS = 30_000
export const CLUE_CHOICES = [30, 45, 60] as const
export const TALK_CHOICES = [30, 60, 90] as const
export const DEFAULT_CLUE = 45
export const DEFAULT_TALK = 60
export const CLUE_MAX = 40
export const THROWS = ['🍅', '❤️', '👏', '🤔', '🥚', '😂'] as const

export type Phase = 'word' | 'clue' | 'talk' | 'vote' | 'reveal' | 'guess' | 'over'
export type Side = 'town' | 'spy'
export const NONE = -1

export interface Clue {
  r: number
  seat: number
  text: string // '' = không kịp viết
}
/** Món đồ ném gần nhất của một ghế; n tăng dần để máy khác biết có cú ném mới */
export interface Throw {
  n: number
  e: number
  to: number
}

export interface GDState {
  v: 1
  players: number[]
  clueSec: number
  talkSec: number
  pair: number // số thứ tự cặp từ trong PAIRS
  words: [string, string] // [từ của cả phòng, từ của gián điệp]
  spies: number[]
  alive: number[] // [MAX_SEATS] 1 = còn chơi
  phase: Phase
  round: number
  t0: number
  dur: number
  ready: number[] // [MAX_SEATS] 1 = xong việc của pha word/talk
  draft: string[] // [MAX_SEATS] gợi ý vòng này, chưa công bố
  clues: Clue[] // gợi ý đã công bố, mọi vòng
  sus: number[] // [MAX_SEATS] đang nghi ai (công khai, chỉ để bàn bạc)
  votes: number[] // [MAX_SEATS] phiếu; kín tới pha reveal
  cand: number[] // những người hoà phiếu, chỉ được bầu trong nhóm này
  again: number // 1 = đang bầu lại
  out: number // người bị loại ở lần công bố gần nhất, -1 không ai
  guess: string // lần đoán gần nhất của gián điệp
  winner: Side | ''
  how: 'found' | 'guess' | 'last' | 'rounds' | ''
  thr: Throw[] // [MAX_SEATS]
  seq: number
}

export type GDAction =
  | { t: 'tick'; now: number }
  | { t: 'ready'; now: number }
  | { t: 'clue'; text: string; now: number }
  | { t: 'sus'; target: number; now: number } // -1 = gỡ dây
  | { t: 'vote'; target: number; now: number }
  | { t: 'guess'; text: string; now: number }
  | { t: 'throw'; e: number; to: number; now: number }

// ---------------------------------------------------------------- chữ

const tidy = (x: string) => x.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** Bỏ dấu, chữ thường, chỉ giữ chữ và số */
export const plain = (x: string) => tidy(x.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd'))

/** Câu có nhắc nguyên từ không. Câu gõ có dấu thì so có dấu, để "cho mình" không bị tính là "chó". */
export function mentions(text: string, word: string): boolean {
  if (!word) return false
  const has = (a: string, b: string) => ` ${a} `.includes(` ${b} `)
  const t = tidy(text)
  if (has(t, tidy(word))) return true
  return plain(text) === t && has(t, plain(word))
}

export const cleanClue = (x: unknown) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, CLUE_MAX).trim() : '')

/** Lý do gợi ý chưa dùng được; '' nếu ổn */
export function clueProblem(s: GDState, seat: number, raw: string): string {
  const text = cleanClue(raw)
  if (!plain(text)) return 'Viết vài chữ nhé.'
  if (mentions(text, wordOf(s, seat))) return 'Không được nhắc thẳng từ của bạn.'
  if (s.clues.some((c) => c.text && tidy(c.text) === tidy(text))) return 'Gợi ý này có người dùng rồi.'
  return ''
}

// ---------------------------------------------------------------- tiện ích

export const isSpy = (s: GDState, p: number) => s.spies.includes(p)
export const wordOf = (s: GDState, p: number) => (s.players.includes(p) ? s.words[isSpy(s, p) ? 1 : 0] : '')
export const alivePlayers = (s: GDState) => s.players.filter((p) => s.alive[p] === 1)
export const isAlive = (s: GDState, p: number) => s.players.includes(p) && s.alive[p] === 1
export const spiesLeft = (s: GDState) => alivePlayers(s).filter((p) => isSpy(s, p)).length
export const spyCount = (n: number, want = 0) => (n >= 6 && (want === 1 || want === 2) ? want : n >= 7 ? 2 : 1)

export const deadline = (s: GDState) => (s.phase !== 'over' && s.t0 ? s.t0 + s.dur : 0)
export function remainingMs(s: GDState, now: number): number {
  if (s.phase === 'over') return 0
  return s.t0 ? Math.max(0, Math.min(s.dur, s.t0 + s.dur - now)) : s.dur
}

/** Ghế đã xong việc của pha hiện tại chưa */
export function isDone(s: GDState, p: number): boolean {
  if (s.phase === 'word' || s.phase === 'talk') return s.ready[p] === 1
  if (s.phase === 'clue') return s.draft[p] !== ''
  if (s.phase === 'vote') return s.votes[p] >= 0
  return false
}

/** Những người ghế p được phép bầu */
export const votable = (s: GDState, p: number) => (s.cand.length ? s.cand : alivePlayers(s)).filter((x) => x !== p && isAlive(s, x))

export function tally(s: GDState): number[] {
  const c = Array(MAX_SEATS).fill(0) as number[]
  for (const p of alivePlayers(s)) if (s.votes[p] >= 0) c[s.votes[p]]++
  // người vừa bị loại cũng đã bỏ phiếu
  if (s.out >= 0 && s.votes[s.out] >= 0) c[s.votes[s.out]]++
  return c
}

const pickInt = (rnd: () => number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(rnd() * n)))
const pickOne = <T,>(rnd: () => number, xs: T[]): T => xs[pickInt(rnd, xs.length)]
const fill = <T,>(v: T): T[] => Array(MAX_SEATS).fill(v)
const clone = (s: GDState): GDState => JSON.parse(JSON.stringify(s))

/** Danh sách cặp từ vừa chơi, lưu trong tuỳ chọn phòng (chuỗi ≤ 40 ký tự) để ván sau không lặp */
export function rememberPair(recent: unknown, pair: number): string {
  const old = recentPairs(recent).filter((x) => x !== pair)
  return [...old, pair].slice(-12).join(',')
}
const recentPairs = (x: unknown) => (typeof x === 'string' && x ? x.split(',').map(Number).filter(Number.isInteger) : [])

// ---------------------------------------------------------------- pha

function setPhase(s: GDState, phase: Phase, now: number, dur: number) {
  s.phase = phase
  s.t0 = now
  s.dur = dur
  s.ready = fill(0)
}

function startRound(s: GDState, now: number) {
  s.round++
  s.draft = fill('')
  s.sus = fill(NONE)
  s.votes = fill(NONE)
  s.cand = []
  s.again = 0
  s.out = NONE
  setPhase(s, 'clue', now, s.clueSec * 1000)
}

function finish(s: GDState, now: number, winner: Side, how: GDState['how']) {
  s.winner = winner
  s.how = how
  setPhase(s, 'over', now, 0)
}

/** Sau khi đã xử lý xong người bị loại: hết ván hay sang vòng mới */
function nextRound(s: GDState, now: number) {
  const spies = spiesLeft(s)
  if (!spies) finish(s, now, 'town', 'found')
  else if (spies >= alivePlayers(s).length - spies) finish(s, now, 'spy', 'last')
  else if (s.round >= MAX_ROUNDS) finish(s, now, 'spy', 'rounds')
  else startRound(s, now)
}

function countVotes(s: GDState, now: number) {
  const c = tally(s)
  const max = Math.max(...c)
  const top = max > 0 ? s.players.filter((p) => c[p] === max) : []
  s.cand = []
  if (top.length === 1) {
    s.out = top[0]
    s.alive[s.out] = 0
  } else if (top.length > 1 && !s.again) s.cand = top
  setPhase(s, 'reveal', now, REVEAL_MS)
}

function endPhase(s: GDState, now: number) {
  switch (s.phase) {
    case 'word':
      return startRound(s, now)
    case 'clue':
      for (const p of alivePlayers(s)) s.clues.push({ r: s.round, seat: p, text: s.draft[p] })
      return setPhase(s, 'talk', now, s.talkSec * 1000)
    case 'talk':
      return setPhase(s, 'vote', now, VOTE_MS)
    case 'vote':
      return countVotes(s, now)
    case 'reveal':
      if (s.cand.length) {
        s.again = 1
        s.votes = fill(NONE)
        return setPhase(s, 'vote', now, VOTE_MS)
      }
      if (s.out >= 0 && isSpy(s, s.out)) {
        s.guess = ''
        return setPhase(s, 'guess', now, GUESS_MS)
      }
      return nextRound(s, now)
    case 'guess':
      return nextRound(s, now)
  }
}

// ---------------------------------------------------------------- hành động

const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x)

function doAct(s: GDState, seat: number, a: GDAction): boolean {
  if (!s.players.includes(seat)) return false
  if (a.t === 'throw') {
    // người đã bị loại vẫn được ném đồ cho đỡ buồn
    if (!isInt(a.e) || a.e < 0 || a.e >= THROWS.length || !s.players.includes(a.to) || a.to === seat) return false
    s.thr[seat] = { n: s.thr[seat].n + 1, e: a.e, to: a.to }
    return true
  }
  if (a.t === 'guess') {
    const text = cleanClue(a.text)
    if (s.phase !== 'guess' || seat !== s.out || s.guess || !plain(text)) return false
    s.guess = text
    return true
  }
  if (!isAlive(s, seat)) return false
  switch (a.t) {
    case 'ready':
      if ((s.phase !== 'word' && s.phase !== 'talk') || s.ready[seat]) return false
      s.ready[seat] = 1
      return true
    case 'clue': {
      const text = cleanClue(a.text)
      if (s.phase !== 'clue' || clueProblem(s, seat, text) || s.draft[seat] === text) return false
      s.draft[seat] = text
      return true
    }
    case 'sus':
      if (s.phase !== 'talk' || !isInt(a.target) || a.target === seat || s.sus[seat] === a.target) return false
      if (a.target !== NONE && !isAlive(s, a.target)) return false
      s.sus[seat] = a.target
      return true
    case 'vote':
      if (s.phase !== 'vote' || !isInt(a.target) || s.votes[seat] === a.target || !votable(s, seat).includes(a.target)) return false
      s.votes[seat] = a.target
      return true
  }
  return false
}

export function apply(s0: GDState, seat: number, a: GDAction): GDState | null {
  if (!a || typeof a !== 'object' || !(Number.isFinite(a.now) && a.now > 0)) return null
  if (a.t === 'tick') {
    if (s0.phase === 'over' || (s0.t0 && a.now < s0.t0 + s0.dur)) return s0
    const s = clone(s0)
    if (s.t0) endPhase(s, a.now)
    else s.t0 = a.now
    s.seq++
    return s
  }
  const s = clone(s0)
  if (!doAct(s, seat, a)) return null
  if (!s.t0) s.t0 = a.now
  if (a.t === 'guess') {
    if (plain(s.guess) === plain(s.words[0])) finish(s, a.now, 'spy', 'guess')
    else endPhase(s, a.now)
  } else if (a.t !== 'throw' && a.t !== 'sus' && alivePlayers(s).every((p) => isDone(s, p))) endPhase(s, a.now)
  s.seq++
  return s
}

// ---------------------------------------------------------------- máy

/** Ghế máy chỉ dựa vào từ của chính nó và gợi ý công khai, không nhìn vai người khác */
function botClue(s: GDState, seat: number, rnd: () => number): string {
  const p = PAIRS[s.pair]
  const word = wordOf(s, seat)
  const k = p ? p.words.indexOf(word) : -1
  const free = (xs: string[]) => xs.filter((x) => !clueProblem(s, seat, x) && !s.draft.includes(x))
  const groups = k >= 0 ? (rnd() < 0.6 ? [p.both, p.own[k]] : [p.own[k], p.both]) : []
  for (const g of [...groups, VAGUE]) {
    const f = free(g)
    if (f.length) return pickOne(rnd, f)
  }
  return `quen thuộc lần ${s.round}`
}

function botSuspect(s: GDState, seat: number, rnd: () => number): number {
  const p = PAIRS[s.pair]
  const k = p ? p.words.indexOf(wordOf(s, seat)) : -1
  const pool = votable(s, seat)
  if (!pool.length) return NONE
  const w = pool.map((x) => {
    let v = 1 + 0.6 * alivePlayers(s).filter((y) => s.sus[y] === x).length
    for (const c of s.clues) {
      if (c.seat !== x) continue
      if (!c.text) v += 1
      else if (k >= 0 && p.own[1 - k].includes(c.text)) v += 2.5
      else if (k >= 0 && p.own[k].includes(c.text)) v *= 0.4
    }
    return v
  })
  let r = rnd() * w.reduce((a, b) => a + b, 0)
  for (let i = 0; i < pool.length; i++) if ((r -= w[i]) <= 0) return pool[i]
  return pool[pool.length - 1]
}

/** Có `now`: nước đi của ghế máy (tick nếu chưa tới lúc). Không có `now`: hết giờ, trả tick đúng hạn chót. */
export function bot(s: GDState, seat: number, rnd: () => number, now?: number): GDAction {
  if (!now) return { t: 'tick', now: deadline(s) || Date.now() }
  const idle: GDAction = { t: 'tick', now }
  if (s.phase === 'guess' && seat === s.out && !s.guess) {
    if (now - s.t0 < pace(6000, 13_000, s.t0, seat)) return idle
    const p = PAIRS[s.pair]
    const wrong = PAIRS.filter((x) => x.topic === p?.topic && x !== p).map((x) => x.words[0])
    const right = p?.words.find((x) => x !== wordOf(s, seat))
    return { t: 'guess', text: (rnd() < 0.35 && right) || (wrong.length ? pickOne(rnd, wrong) : 'chịu'), now }
  }
  if (!isAlive(s, seat) || isDone(s, seat)) return idle
  const el = now - s.t0
  // mỗi máy một nhịp: đọc, nghĩ rồi mới gõ hay bấm
  const after = (min: number, max: number) => el > pace(min, max, s.t0, seat, max)
  if (s.phase === 'word') return after(2500, 7000) ? { t: 'ready', now } : idle
  if (s.phase === 'clue') return after(6000, 18_000) ? { t: 'clue', text: botClue(s, seat, rnd), now } : idle
  if (s.phase === 'talk') {
    if (s.sus[seat] === NONE && after(5000, 15_000)) return { t: 'sus', target: botSuspect(s, seat, rnd), now }
    return after(15_000, 25_000) ? { t: 'ready', now } : idle
  }
  if (s.phase === 'vote' && after(4000, 12_000)) return { t: 'vote', target: botSuspect(s, seat, rnd), now }
  return idle
}

// ---------------------------------------------------------------- GameDef

const oneOf = (x: unknown, xs: readonly number[], d: number) => (xs.includes(Number(x)) ? Number(x) : d)

export function newState(seats: number[], rnd: () => number, options: Record<string, unknown> = {}): GDState {
  const players = [...new Set(seats.filter((x) => Number.isInteger(x) && x >= 0 && x < MAX_SEATS))]
  const deck = [...players]
  for (let i = deck.length - 1; i > 0; i--) {
    const j = pickInt(rnd, i + 1)
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  const topic = TOPICS.some((x) => x.id === options.topic) ? (options.topic as Topic) : null
  const recent = recentPairs(options.recent)
  const inTopic = PAIRS.map((_, i) => i).filter((i) => !topic || PAIRS[i].topic === topic)
  const fresh = inTopic.filter((i) => !recent.includes(i))
  const pair = pickOne(rnd, fresh.length ? fresh : inTopic)
  const [a, b] = PAIRS[pair].words
  const now = Number(options.now)
  const alive = fill(0)
  for (const p of players) alive[p] = 1
  return {
    v: 1,
    players,
    clueSec: oneOf(options.clueSeconds, CLUE_CHOICES, DEFAULT_CLUE),
    talkSec: oneOf(options.talkSeconds, TALK_CHOICES, DEFAULT_TALK),
    pair,
    words: rnd() < 0.5 ? [a, b] : [b, a],
    spies: deck.slice(0, spyCount(players.length, Number(options.spies))).sort((x, y) => x - y),
    alive,
    phase: 'word',
    round: 0,
    t0: now > 0 ? now : 0,
    dur: WORD_MS,
    ready: fill(0),
    draft: fill(''),
    clues: [],
    sus: fill(NONE),
    votes: fill(NONE),
    cand: [],
    again: 0,
    out: NONE,
    guess: '',
    winner: '',
    how: '',
    thr: Array.from({ length: MAX_SEATS }, () => ({ n: 0, e: 0, to: 0 })),
    seq: 0,
  }
}

type Raw = Record<string, unknown>
const obj = (x: unknown): Raw => (x && typeof x === 'object' ? (x as Raw) : {})
const num = (x: unknown, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d)
const str = (x: unknown) => (typeof x === 'string' ? x : '')
/** Mảng có thể đã thành object {0:..,2:..}: lấy các phần tử còn lại theo thứ tự */
const arr = (x: unknown) => Object.entries(obj(x)).filter(([k, v]) => /^\d+$/.test(k) && v !== null && v !== undefined).sort((a, b) => +a[0] - +b[0]).map(([, v]) => v)
const dense = <T,>(x: unknown, f: (v: unknown) => T): T[] => Array.from({ length: MAX_SEATS }, (_, i) => f(obj(x)[i]))
const seatList = (x: unknown) => arr(x).filter((v): v is number => isInt(v) && v >= 0 && v < MAX_SEATS)
const PHASES: Phase[] = ['word', 'clue', 'talk', 'vote', 'reveal', 'guess', 'over']

export function normalize(raw: unknown): GDState {
  const o = obj(raw)
  const how = str(o.how)
  return {
    v: 1,
    players: seatList(o.players),
    clueSec: num(o.clueSec, DEFAULT_CLUE),
    talkSec: num(o.talkSec, DEFAULT_TALK),
    pair: num(o.pair, -1),
    words: [str(obj(o.words)[0]), str(obj(o.words)[1])],
    spies: seatList(o.spies),
    alive: dense(o.alive, (v) => (v === 1 ? 1 : 0)),
    phase: PHASES.includes(o.phase as Phase) ? (o.phase as Phase) : 'word',
    round: num(o.round),
    t0: num(o.t0),
    dur: num(o.dur),
    ready: dense(o.ready, (v) => (v === 1 ? 1 : 0)),
    draft: dense(o.draft, str),
    clues: arr(o.clues).map((c) => ({ r: num(obj(c).r), seat: num(obj(c).seat), text: str(obj(c).text) })),
    sus: dense(o.sus, (v) => num(v, NONE)),
    votes: dense(o.votes, (v) => num(v, NONE)),
    cand: seatList(o.cand),
    again: num(o.again),
    out: num(o.out, NONE),
    guess: str(o.guess),
    winner: o.winner === 'town' || o.winner === 'spy' ? o.winner : '',
    how: (['found', 'guess', 'last', 'rounds'].includes(how) ? how : '') as GDState['how'],
    thr: dense(o.thr, (v) => ({ n: num(obj(v).n), e: num(obj(v).e), to: num(obj(v).to) })),
    seq: num(o.seq),
  }
}

/** Mọi người chơi cùng lúc; chỉ cần một ghế để đồng hồ chạy tiếp */
export const turn = (s: GDState) => (s.phase === 'over' ? -1 : (s.players[0] ?? -1))

export function result(s: GDState): number[] | null {
  if (s.phase !== 'over') return null
  const won = (p: number) => isSpy(s, p) === (s.winner === 'spy')
  return [...s.players.filter(won), ...s.players.filter((p) => !won(p))]
}

export const GianDiep: GameDef<GDState, GDAction> = {
  id: 'giandiep',
  name: 'Ai Là Gián Điệp',
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_SEATS,
  newState,
  normalize,
  turn,
  apply,
  bot,
  result,
}
