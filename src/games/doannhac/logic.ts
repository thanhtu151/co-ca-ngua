// Luật "Đoán Bài Hát": mỗi lượt một người làm nhạc công, cả phòng đoán tên bài.
// Bài đàn: nhạc công gõ nhịp, mỗi lần gõ đàn hát lên nốt kế tiếp. Nhạc trẻ: nhạc công tự bấm đàn hoặc gõ trống, kèm xếp emoji.
// Tiếng đàn KHÔNG nằm trong trạng thái (gửi riêng qua gnotes để không đụng giao dịch của phòng).
import type { GameDef } from '../types'
import { editDistance, guessPoints, isLetter, normText } from '../vedoan/logic'
import { EMOJIS, EMOJI_KEYS, SONGS, TUNES, songById, type Song } from './songs'

export const MAX_SEATS = 8
export const CHOOSE_MS = 20_000
export const REVEAL_MS = 9_000
export const ROUND_CHOICES = [1, 2, 3] as const
export const PLAY_CHOICES = [45, 60, 75] as const
export const DECKS = ['mix', 'tune', 'emoji'] as const
export type Deck = (typeof DECKS)[number]
export const PERFORMER_PTS = 20
/** Điểm khi chọn đúng trong 4 đáp án (thấp hơn gõ tên) */
export const PICK_PTS = 25
/** 4 đáp án hiện ra khi đã qua phần này của lượt */
export const PICK_AT = 0.6
const HINT_AT = [0.35, 0.5, 0.8]
export const MAX_CLUE = 10
export const MAX_GUESS_LEN = 60
export const FEED_MAX = 40

export type Phase = 'choose' | 'play' | 'reveal' | 'over'

export interface FeedItem {
  seat: number // -1: hệ thống
  k: 'turn' | 'say' | 'near' | 'ok' | 'miss' | 'reveal' | 'skip'
  text?: string
}

export interface DNState {
  v: 1
  players: number[]
  host: number
  rounds: number
  playSec: number
  deck: Deck
  round: number
  idx: number
  phase: Phase
  performer: number // -1 khi hết ván
  options: string[] // id các bài để chọn
  song: string // id bài; '' khi đang chọn
  choices: string[] // 4 id bài cho phần chọn nhanh
  hintIdx: number[] // vị trí chữ cái sẽ mở dần
  clue: string[] // emoji đã xếp
  t0: number
  dur: number
  got: number[] // [8] điểm đoán đúng lượt này; 0 = chưa đúng
  locked: number[] // ghế chọn nhanh sai, hết quyền đoán lượt này
  order: number[]
  gained: number[]
  scores: number[]
  feed: FeedItem[]
  used: string[]
  seq: number
}

export type DNAction =
  | { t: 'tick'; now: number }
  | { t: 'choose'; i: number; now: number }
  | { t: 'clue'; list: string[]; now: number }
  | { t: 'guess'; text: string; now: number }
  | { t: 'pick'; i: number; now: number }
  | { t: 'skip'; now: number }

// ---------------------------------------------------------------- so khớp tên bài

const keyOf = (s: string) => normText(s).replace(/ /g, '')
const keysOf = (song: Song) => [song.title, ...song.alias].map(keyOf)

export function isCorrect(guess: string, song: Song): boolean {
  const g = keyOf(guess)
  return g.length > 0 && keysOf(song).includes(g)
}

export function isNear(guess: string, song: Song): boolean {
  const g = keyOf(guess)
  if (g.length < 3) return false
  return keysOf(song).some((w) => {
    const d = editDistance(g, w)
    return d <= 1 || 1 - d / Math.max(g.length, w.length) >= 0.7
  })
}

// ---------------------------------------------------------------- thời gian

export function deadline(s: DNState): number {
  return s.phase === 'over' ? 0 : s.t0 + s.dur
}
export function remainingMs(s: DNState, now: number): number {
  return s.phase === 'over' ? 0 : Math.min(s.dur, Math.max(0, s.t0 + s.dur - now))
}
const progress = (s: DNState, now: number) => (s.dur ? (now - s.t0) / s.dur : 0)

/** Các chữ cái đang mở; chỉ phụ thuộc thời gian nên không cần ghi lên máy chủ */
export function revealedAt(s: DNState, now: number): number[] {
  if (s.phase !== 'play') return []
  return s.hintIdx.slice(0, HINT_AT.filter((x) => progress(s, now) >= x).length)
}
export function pickOpen(s: DNState, now: number): boolean {
  return s.phase === 'play' && progress(s, now) >= PICK_AT
}

// ---------------------------------------------------------------- chọn bài

const pickInt = (rnd: () => number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(rnd() * n)))
const zeros = (): number[] => Array(MAX_SEATS).fill(0)

function draw(pool: readonly Song[], n: number, avoid: Set<string>, rnd: () => number): Song[] {
  let left = pool.filter((x) => !avoid.has(x.id))
  if (left.length < n) left = pool.slice()
  const out: Song[] = []
  while (out.length < n && left.length) out.push(left.splice(pickInt(rnd, left.length), 1)[0])
  return out
}

export function pickOptions(deck: Deck, used: string[], rnd: () => number): string[] {
  const avoid = new Set(used)
  const nTune = deck === 'tune' ? 3 : deck === 'emoji' ? 0 : 1 + pickInt(rnd, 2)
  return [...draw(TUNES, nTune, avoid, rnd), ...draw(EMOJIS, 3 - nTune, avoid, rnd)].map((x) => x.id)
}

/** Đáp án đúng + 3 bài cùng loại (ưu tiên cùng chủ đề), xáo thứ tự */
export function makeChoices(song: Song, rnd: () => number): string[] {
  const same = SONGS.filter((x) => x.kind === song.kind && x.id !== song.id)
  const near = draw(same.filter((x) => x.cat === song.cat), 3, new Set(), rnd)
  const rest = draw(same.filter((x) => x.cat !== song.cat), 3 - near.length, new Set(), rnd)
  const all = [...near, ...rest]
  all.splice(pickInt(rnd, 4), 0, song)
  return all.map((x) => x.id)
}

function pickHints(title: string, rnd: () => number): number[] {
  const pos = [...title].flatMap((ch, i) => (isLetter(ch) ? [i] : []))
  const want = Math.min(HINT_AT.length, Math.floor(pos.length / 3))
  const out: number[] = []
  while (out.length < want) out.push(pos.splice(pickInt(rnd, pos.length), 1)[0])
  return out
}

// ---------------------------------------------------------------- chuyển pha

function clone(s: DNState): DNState {
  return JSON.parse(JSON.stringify(s))
}
function pushFeed(s: DNState, f: FeedItem) {
  s.feed = [...s.feed, f].slice(-FEED_MAX)
}

function startChoose(s: DNState, now: number, rnd: () => number) {
  s.phase = 'choose'
  s.performer = s.players[s.idx]
  s.options = pickOptions(s.deck, s.used, rnd)
  s.song = ''
  s.choices = []
  s.hintIdx = []
  s.clue = []
  s.t0 = now
  s.dur = CHOOSE_MS
  s.got = zeros()
  s.locked = []
  s.order = []
  s.gained = zeros()
  pushFeed(s, { seat: s.performer, k: 'turn' })
}

function startPlay(s: DNState, i: number, now: number, rnd: () => number) {
  const song = songById(s.options[i])!
  s.song = song.id
  s.used = [...s.used, song.id].slice(-40)
  s.choices = makeChoices(song, rnd)
  s.hintIdx = pickHints(song.title, rnd)
  s.phase = 'play'
  s.t0 = now
  s.dur = s.playSec * 1000
}

function startReveal(s: DNState, now: number) {
  const song = songById(s.song)
  s.phase = 'reveal'
  s.t0 = now
  s.dur = REVEAL_MS
  pushFeed(s, song ? { seat: -1, k: 'reveal', text: song.title } : { seat: s.performer, k: 'skip' })
}

function nextTurn(s: DNState, now: number, rnd: () => number) {
  s.idx++
  if (s.idx >= s.players.length) {
    s.idx = 0
    s.round++
  }
  if (s.round <= s.rounds) return startChoose(s, now, rnd)
  s.round = s.rounds
  s.phase = 'over'
  s.performer = -1
  s.options = []
  s.t0 = now
  s.dur = 0
}

function score(s: DNState, seat: number, pts: number, now: number) {
  s.got[seat] = pts
  s.order.push(seat)
  s.gained[seat] += pts
  s.scores[seat] += pts
  s.gained[s.performer] += PERFORMER_PTS
  s.scores[s.performer] += PERFORMER_PTS
  pushFeed(s, { seat, k: 'ok' })
  endIfDone(s, now)
}
function endIfDone(s: DNState, now: number) {
  if (s.players.every((p) => p === s.performer || s.got[p] > 0 || s.locked.includes(p))) startReveal(s, now)
}

// ---------------------------------------------------------------- GameDef

export function newState(seats: number[], rnd: () => number, options?: Record<string, unknown>): DNState {
  const players = [...new Set(seats.filter((x) => Number.isInteger(x) && x >= 0 && x < MAX_SEATS))]
  const pick = <T,>(list: readonly T[], x: unknown, d: T): T => (list.includes(x as T) ? (x as T) : d)
  const host = Number(options?.host)
  const s: DNState = {
    v: 1,
    players,
    host: players.includes(host) ? host : (players[0] ?? 0),
    rounds: pick<number>(ROUND_CHOICES, Number(options?.rounds), 2),
    playSec: pick<number>(PLAY_CHOICES, Number(options?.playSeconds), 60),
    deck: pick<Deck>(DECKS, options?.deck, 'tune'),
    round: 1,
    idx: 0,
    phase: 'choose',
    performer: players[0] ?? -1,
    options: [],
    song: '',
    choices: [],
    hintIdx: [],
    clue: [],
    t0: 0,
    dur: CHOOSE_MS,
    got: zeros(),
    locked: [],
    order: [],
    gained: zeros(),
    scores: zeros(),
    feed: [],
    used: [],
    seq: 0,
  }
  startChoose(s, Number(options?.now) || Date.now(), rnd)
  return s
}

const num = (x: unknown, d = 0): number => (typeof x === 'number' && Number.isFinite(x) ? x : d)
const str = (x: unknown): string => (typeof x === 'string' ? x : '')
/** Mảng từ Firebase: có thể là mảng, object {0:..} hoặc đã biến mất */
const arr = (x: unknown): unknown[] => (x && typeof x === 'object' ? Object.values(x).filter((v) => v !== null && v !== undefined) : [])
const strs = (x: unknown): string[] => arr(x).filter((v): v is string => typeof v === 'string')
const nums = (x: unknown): number[] => arr(x).filter((v): v is number => typeof v === 'number')
const seatList = (x: unknown): number[] => nums(x).filter((v) => Number.isInteger(v) && v >= 0 && v < MAX_SEATS)
function dense(x: unknown): number[] {
  const out = zeros()
  if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (/^[0-7]$/.test(k)) out[+k] = num(v)
  return out
}

export function normalize(raw: unknown): DNState {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const players = seatList(o.players)
  const phase = str(o.phase) as Phase
  return {
    v: 1,
    players,
    host: num(o.host, players[0] ?? 0),
    rounds: num(o.rounds, 2),
    playSec: num(o.playSec, 60),
    deck: DECKS.includes(o.deck as Deck) ? (o.deck as Deck) : 'tune',
    round: num(o.round, 1),
    idx: num(o.idx),
    phase: ['choose', 'play', 'reveal', 'over'].includes(phase) ? phase : 'choose',
    performer: num(o.performer, -1),
    options: strs(o.options).filter(songById),
    song: songById(str(o.song)) ? str(o.song) : '',
    choices: strs(o.choices).filter(songById),
    hintIdx: nums(o.hintIdx),
    clue: strs(o.clue),
    t0: num(o.t0),
    dur: num(o.dur),
    got: dense(o.got),
    locked: seatList(o.locked),
    order: seatList(o.order),
    gained: dense(o.gained),
    scores: dense(o.scores),
    feed: arr(o.feed).map((f) => {
      const r = f as Record<string, unknown>
      return { seat: num(r.seat, -1), k: str(r.k) as FeedItem['k'], ...(typeof r.text === 'string' ? { text: r.text } : {}) }
    }),
    used: strs(o.used),
    seq: num(o.seq),
  }
}

export function turn(s: DNState): number {
  return s.phase === 'over' ? -1 : s.performer
}

export function apply(s0: DNState, seat: number, a: DNAction, rnd: () => number): DNState | null {
  if (!a || !Number.isFinite(a.now) || s0.phase === 'over' || !s0.players.includes(seat)) return null
  const now = a.now
  const late = now >= deadline(s0)
  const s = clone(s0)
  const guessing = s.phase === 'play' && !late && seat !== s.performer && !s.got[seat] && !s.locked.includes(seat)
  const song = songById(s.song)

  switch (a.t) {
    case 'tick':
      if (!late) return null
      if (s.phase === 'choose') startPlay(s, pickInt(rnd, s.options.length), now, rnd)
      else if (s.phase === 'play') startReveal(s, now)
      else nextTurn(s, now, rnd)
      break
    case 'choose':
      if (s.phase !== 'choose' || seat !== s.performer || !s.options[a.i]) return null
      startPlay(s, a.i, now, rnd)
      break
    case 'clue':
      if (s.phase !== 'play' || late || seat !== s.performer || song?.kind !== 'emoji') return null
      if (!Array.isArray(a.list) || a.list.length > MAX_CLUE || !a.list.every((e) => EMOJI_KEYS.includes(e))) return null
      s.clue = a.list.slice()
      break
    case 'guess': {
      if (!guessing || !song || typeof a.text !== 'string') return null
      const text = a.text.replace(/\s+/g, ' ').trim().slice(0, MAX_GUESS_LEN)
      if (!normText(text)) return null
      if (isCorrect(text, song)) score(s, seat, guessPoints(deadline(s) - now, s.dur, s.order.length), now)
      else pushFeed(s, isNear(text, song) ? { seat, k: 'near' } : { seat, k: 'say', text })
      break
    }
    case 'pick':
      if (!guessing || !pickOpen(s, now) || !s.choices[a.i]) return null
      if (s.choices[a.i] === s.song) score(s, seat, PICK_PTS, now)
      else {
        s.locked.push(seat)
        pushFeed(s, { seat, k: 'miss' })
        endIfDone(s, now)
      }
      break
    case 'skip':
      if (s.phase === 'reveal') {
        if (seat !== s.host) return null
        nextTurn(s, now, rnd)
      } else {
        if (seat !== s.host && seat !== s.performer) return null
        startReveal(s, now)
      }
      break
    default:
      return null
  }
  s.seq++
  return s
}

/** 0..1 cố định theo lượt và ghế, để máy chủ nào điều khiển thì máy (bot) cũng đoán cùng lúc */
function dice(s: DNState, seat: number): number {
  const x = Math.sin((s.t0 % 100_000) * 0.137 + seat * 78.233) * 43758.5453
  return x - Math.floor(x)
}

/** Nước đi của máy, hoặc 'tick' khi hết giờ (now bỏ trống = đúng hạn của pha) */
export function bot(s: DNState, seat: number, rnd: () => number, now = deadline(s)): DNAction {
  if (s.phase === 'choose' && seat === s.performer) {
    // hết giờ hoặc máy chọn: ưu tiên bài có giai điệu để máy đàn được
    const all = s.options.map((_, i) => i)
    const tunes = all.filter((i) => songById(s.options[i])?.kind === 'tune')
    const from = tunes.length ? tunes : all
    return { t: 'choose', i: from[pickInt(rnd, from.length)] ?? 0, now }
  }
  if (s.phase === 'play' && seat !== s.performer && !s.got[seat] && !s.locked.includes(seat) && now < deadline(s)) {
    // khoảng một nửa số lượt máy gõ đúng giữa chừng, còn lại chờ chọn nhanh
    const x = dice(s, seat)
    if (x < 0.5 && progress(s, now) >= 0.3 + x) return { t: 'guess', text: songById(s.song)?.title || '', now }
    if (progress(s, now) >= 0.7 + x * 0.2 && s.choices.length) return { t: 'pick', i: pickInt(rnd, s.choices.length), now }
  }
  return { t: 'tick', now }
}

export function result(s: DNState): number[] | null {
  if (s.phase !== 'over') return null
  return [...s.players].sort((a, b) => s.scores[b] - s.scores[a] || s.players.indexOf(a) - s.players.indexOf(b))
}

export const DoanNhac: GameDef<DNState, DNAction> = {
  id: 'doannhac',
  name: 'Đoán Bài Hát',
  minPlayers: 2,
  maxPlayers: MAX_SEATS,
  newState,
  normalize,
  turn,
  apply,
  bot,
  result,
}
