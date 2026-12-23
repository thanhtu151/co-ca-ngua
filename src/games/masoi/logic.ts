// Luật game "Ma Sói Công Sở" (trò chơi suy luận xã hội kiểu ma sói dân gian, chủ đề văn phòng).
// Trạng thái là JSON thuần; thời gian luôn do người gọi truyền vào qua `now` (ms) trong hành động.
//
// Quyết định luật (ghi rõ để mọi máy hiểu giống nhau):
// - Chia vai theo số người (ROLE_TABLE): Sói 1 (5–6 người), 2 (7–9), 3 (10); luôn có Tiên tri + Bảo vệ;
//   Phù thuỷ từ 7 người; còn lại là Dân làng.
// - Đêm: sói bầu nạn nhân theo đa số phiếu đã bỏ; HOÀ → chọn ngẫu nhiên trong nhóm hoà (đêm nào cũng có
//   nguy hiểm, ván không bị kéo dài). Nếu hết giờ mà không sói nào bỏ phiếu → cắn ngẫu nhiên một người không phải sói.
// - Bảo vệ che một người mỗi đêm (được tự che), không được che cùng một người hai đêm liên tiếp.
// - Tiên tri soi một người (không phải mình) mỗi đêm, thấy ngay kết quả "Sói / Không phải sói".
// - Phù thuỷ (có từ 7 người) có bước riêng sau khi sói chọn xong: thấy người SẼ chết đêm nay (đã tính bảo vệ),
//   có 1 bình cứu và 1 bình độc cho cả ván, có thể dùng cả hai trong một đêm, được tự cứu, không tự đầu độc.
//   Bước này chỉ bỏ qua khi Phù thuỷ đã chết (vai người chết được công khai nên không lộ gì thêm).
// - Sáng: công bố người chết (không nói nguyên nhân) và vai của họ.
// - Bỏ phiếu: mỗi người còn sống chọn một người khác hoặc "bỏ qua". Người nhiều phiếu nhất bị loại khi
//   số phiếu của họ là duy nhất cao nhất VÀ lớn hơn số phiếu "bỏ qua"; ngược lại không ai bị loại.
// - Thắng: Dân thắng khi hết sói; Sói thắng khi số sói ≥ số người còn lại. Kiểm tra sau mỗi buổi sáng
//   và sau mỗi lần công bố kết quả bỏ phiếu. Quá MAX_NIGHTS đêm mà chưa xong → Sói thắng (dân không tìm ra).
import type { GameDef } from '../types'
import { pace } from '../../lib/pace'

export const MAX_SEATS = 10
export const MIN_PLAYERS = 5
export const ROLE_MS = 8_000
export const NIGHT_MS = 30_000
export const WITCH_MS = 12_000
export const DAWN_MS = 6_000
export const VOTE_MS = 25_000
export const VERDICT_MS = 6_000
export const DAY_CHOICES = [60, 75, 90] as const
export const DEFAULT_DAY = 75
export const MAX_NIGHTS = 20
export const FEED_MAX = 40
export const LOG_MAX = 30
export const NOTES_MAX = 30

export type Role = 'wolf' | 'seer' | 'guard' | 'witch' | 'villager'
export type Team = 'wolf' | 'village'
export type Phase = 'role' | 'night' | 'witch' | 'dawn' | 'day' | 'vote' | 'verdict' | 'over'

/** Giá trị trong pick[] khi chưa hành động trong pha hiện tại */
export const NONE = -2
/** Giá trị "bỏ qua" (phiếu trắng) */
export const SKIP = -1

/** Ghi chú riêng của từng ghế (giao diện chỉ hiện cho đúng người đó) */
export interface Note {
  n: number // đêm thứ mấy
  k: 'check' | 'victim' | 'heal' | 'poison' | 'protect'
  target: number
  wolf?: boolean // với 'check'
}

/** Sự kiện công khai */
export interface FeedItem {
  k: 'start' | 'night' | 'death' | 'peace' | 'day' | 'out' | 'noout' | 'win'
  n?: number
  seat?: number
  role?: Role
  team?: Team
  votes?: number
}

export interface MSState {
  v: 1
  players: number[]
  host: number
  bots: number[] // ghế máy: nghĩ một lúc rồi mới hành động
  daySec: number
  roles: (Role | '')[] // [MAX_SEATS]
  alive: number[] // [MAX_SEATS] 1 = còn sống
  phase: Phase
  night: number // đêm hiện tại (1-based); ngày sau đêm n cũng là n
  t0: number // 0 = đồng hồ chưa chạy
  dur: number
  pick: number[] // [MAX_SEATS] lựa chọn trong pha hiện tại (NONE = chưa)
  victim: number // người sẽ chết vì sói đêm nay (đã tính bảo vệ), -1 không có
  protect: number // người được bảo vệ đêm nay
  lastGuard: number // người được bảo vệ đêm trước
  healLeft: number // 1/0
  poisonLeft: number // 1/0
  healed: number // 1 nếu đêm nay phù thuỷ cứu
  poisoned: number // ghế bị đầu độc đêm nay, -1
  deaths: number[] // người chết sáng nay
  out: number // người bị loại ở lần bỏ phiếu gần nhất, -1
  tally: number[] // [MAX_SEATS] số phiếu (công bố ở verdict); phần tử cuối không dùng
  skips: number // số phiếu bỏ qua ở lần bỏ phiếu gần nhất
  winner: Team | ''
  priv: Note[][] // [MAX_SEATS]
  feed: FeedItem[]
  log: string[]
  seq: number
}

export type MSAction =
  | { t: 'tick'; now: number }
  | { t: 'night'; target: number; now: number }
  | { t: 'witch'; heal?: boolean; poison?: number; now: number }
  | { t: 'vote'; target: number; now: number }
  | { t: 'ready'; now: number }

// ---------------------------------------------------------------- vai

/** Bảng chia vai theo số người chơi */
export const ROLE_TABLE: Record<number, Role[]> = (() => {
  const t: Record<number, Role[]> = {}
  for (let n = MIN_PLAYERS; n <= MAX_SEATS; n++) {
    const wolves = n <= 6 ? 1 : n <= 9 ? 2 : 3
    const r: Role[] = Array(wolves).fill('wolf')
    r.push('seer', 'guard')
    if (n >= 7) r.push('witch')
    while (r.length < n) r.push('villager')
    t[n] = r
  }
  return t
})()

export function rolesFor(n: number): Role[] {
  const k = Math.max(MIN_PLAYERS, Math.min(MAX_SEATS, n))
  const r = ROLE_TABLE[k].slice(0, n)
  while (r.length < n) r.push('villager')
  return r
}

export const teamOf = (r: Role | ''): Team => (r === 'wolf' ? 'wolf' : 'village')

// ---------------------------------------------------------------- tiện ích

export function deadline(s: MSState): number {
  return s.t0 ? s.t0 + s.dur : 0
}

export function remainingMs(s: MSState, now: number): number {
  if (s.phase === 'over') return 0
  if (!s.t0) return s.dur
  return Math.max(0, s.t0 + s.dur - now)
}

function pickInt(rnd: () => number, n: number): number {
  return Math.min(n - 1, Math.max(0, Math.floor(rnd() * n)))
}
function pickOne<T>(rnd: () => number, xs: T[]): T {
  return xs[pickInt(rnd, xs.length)]
}

export const isAlive = (s: MSState, p: number) => s.players.includes(p) && s.alive[p] === 1
export const alivePlayers = (s: MSState) => s.players.filter((p) => s.alive[p] === 1)
export const aliveWith = (s: MSState, r: Role) => alivePlayers(s).filter((p) => s.roles[p] === r)

function clone(s: MSState): MSState {
  return JSON.parse(JSON.stringify(s)) as MSState
}

function pushFeed(s: MSState, f: FeedItem) {
  s.feed.push(f)
  if (s.feed.length > FEED_MAX) s.feed = s.feed.slice(-FEED_MAX)
}
function pushLog(s: MSState, l: string) {
  s.log.push(l)
  if (s.log.length > LOG_MAX) s.log = s.log.slice(-LOG_MAX)
}
function note(s: MSState, seat: number, n: Note) {
  const a = s.priv[seat]
  a.push(n)
  if (a.length > NOTES_MAX) s.priv[seat] = a.slice(-NOTES_MAX)
}

/** Ai cần hành động trong pha hiện tại (để kết thúc sớm và để giao diện biết) */
export function actors(s: MSState): number[] {
  const al = alivePlayers(s)
  switch (s.phase) {
    case 'role':
    case 'day':
    case 'vote':
      return al
    case 'night':
      return al.filter((p) => s.roles[p] === 'wolf' || s.roles[p] === 'seer' || s.roles[p] === 'guard')
    case 'witch':
      return al.filter((p) => s.roles[p] === 'witch')
    default:
      return []
  }
}

export function needsAct(s: MSState, seat: number): boolean {
  return actors(s).includes(seat) && s.pick[seat] === NONE
}

/** Kết quả soi của tiên tri (seat) cho từng người: undefined = chưa soi */
export function checksOf(s: MSState, seat: number): Map<number, boolean> {
  const m = new Map<number, boolean>()
  for (const n of s.priv[seat] ?? []) if (n.k === 'check') m.set(n.target, !!n.wolf)
  return m
}

/** Kiểu đếm phiếu sói: mục tiêu đang dẫn đầu (giao diện cho sói) */
export function wolfVotes(s: MSState): number[] {
  const c = Array(MAX_SEATS).fill(0) as number[]
  for (const w of aliveWith(s, 'wolf')) if (s.pick[w] >= 0) c[s.pick[w]]++
  return c
}

/** Đếm phiếu ban ngày hiện tại (công khai) */
export function dayVotes(s: MSState): { tally: number[]; skips: number } {
  const tally = Array(MAX_SEATS).fill(0) as number[]
  let skips = 0
  for (const p of alivePlayers(s)) {
    const v = s.pick[p]
    if (v === SKIP) skips++
    else if (v >= 0) tally[v]++
  }
  return { tally, skips }
}

export function winnerOf(s: MSState): Team | '' {
  const al = alivePlayers(s)
  const w = al.filter((p) => s.roles[p] === 'wolf').length
  if (w === 0) return 'village'
  if (w >= al.length - w) return 'wolf'
  return ''
}

// ---------------------------------------------------------------- pha

function setPhase(s: MSState, phase: Phase, now: number, dur: number) {
  s.phase = phase
  s.t0 = now
  s.dur = dur
  s.pick = Array(MAX_SEATS).fill(NONE)
}

function startNight(s: MSState, now: number) {
  s.night++
  setPhase(s, 'night', now, NIGHT_MS)
  s.victim = -1
  s.protect = -1
  s.healed = 0
  s.poisoned = -1
  s.deaths = []
  pushFeed(s, { k: 'night', n: s.night })
}

/** Hết pha đêm: chốt nạn nhân của sói, ghi nhận bảo vệ */
function resolveWolves(s: MSState, rnd: () => number) {
  const wolves = aliveWith(s, 'wolf')
  const c = wolfVotes(s)
  const max = Math.max(...c)
  let target = -1
  if (max > 0) target = pickOne(rnd, c.map((v, i) => (v === max ? i : -1)).filter((i) => i >= 0))
  else if (wolves.length) {
    const prey = alivePlayers(s).filter((p) => s.roles[p] !== 'wolf')
    if (prey.length) target = pickOne(rnd, prey)
  }
  const guard = aliveWith(s, 'guard')[0]
  s.protect = guard !== undefined && s.pick[guard] >= 0 ? s.pick[guard] : -1
  s.lastGuard = s.protect
  if (guard !== undefined && s.protect >= 0) note(s, guard, { n: s.night, k: 'protect', target: s.protect })
  s.victim = target >= 0 && target !== s.protect ? target : -1
  pushLog(s, `n${s.night}:bite:${target}:guard:${s.protect}`)
}

function startDawn(s: MSState, now: number) {
  setPhase(s, 'dawn', now, DAWN_MS)
  const dead: number[] = []
  if (s.victim >= 0 && !s.healed) dead.push(s.victim)
  if (s.poisoned >= 0 && !dead.includes(s.poisoned)) dead.push(s.poisoned)
  dead.sort((a, b) => a - b)
  s.deaths = dead
  for (const p of dead) {
    s.alive[p] = 0
    pushFeed(s, { k: 'death', n: s.night, seat: p, role: s.roles[p] || 'villager' })
  }
  if (!dead.length) pushFeed(s, { k: 'peace', n: s.night })
  pushLog(s, `n${s.night}:dawn:${dead.join(',') || '-'}`)
}

function startVerdict(s: MSState, now: number) {
  const { tally, skips } = dayVotes(s)
  s.tally = tally
  s.skips = skips
  const max = Math.max(...tally)
  const top = tally.map((v, i) => (v === max ? i : -1)).filter((i) => i >= 0)
  s.out = max > 0 && top.length === 1 && max > skips ? top[0] : -1
  setPhase(s, 'verdict', now, VERDICT_MS)
  if (s.out >= 0) {
    s.alive[s.out] = 0
    pushFeed(s, { k: 'out', n: s.night, seat: s.out, role: s.roles[s.out] || 'villager', votes: max })
  } else pushFeed(s, { k: 'noout', n: s.night })
  pushLog(s, `n${s.night}:vote:${s.out}`)
}

function finish(s: MSState, now: number, w: Team) {
  s.winner = w
  setPhase(s, 'over', now, 0)
  pushFeed(s, { k: 'win', team: w })
  pushLog(s, `win:${w}`)
}

/** Kết thúc pha hiện tại (hết giờ hoặc mọi người đã hành động xong) */
function endPhase(s: MSState, now: number, rnd: () => number) {
  switch (s.phase) {
    case 'role':
      startNight(s, now)
      break
    case 'night':
      resolveWolves(s, rnd)
      if (aliveWith(s, 'witch').length) {
        const w = aliveWith(s, 'witch')[0]
        setPhase(s, 'witch', now, WITCH_MS)
        note(s, w, { n: s.night, k: 'victim', target: s.victim })
      } else startDawn(s, now)
      break
    case 'witch':
      startDawn(s, now)
      break
    case 'dawn': {
      const w = winnerOf(s)
      if (w) finish(s, now, w)
      else {
        setPhase(s, 'day', now, s.daySec * 1000)
        pushFeed(s, { k: 'day', n: s.night })
      }
      break
    }
    case 'day':
      setPhase(s, 'vote', now, VOTE_MS)
      break
    case 'vote':
      startVerdict(s, now)
      break
    case 'verdict': {
      const w = winnerOf(s) || (s.night >= MAX_NIGHTS ? 'wolf' : '')
      if (w) finish(s, now, w)
      else startNight(s, now)
      break
    }
    case 'over':
      break
  }
}

function allDone(s: MSState): boolean {
  const a = actors(s)
  return a.length > 0 && a.every((p) => s.pick[p] !== NONE)
}

/** Sau mỗi thay đổi: nếu mọi người cần hành động đã xong thì sang pha mới (có thể nối nhiều pha) */
function settle(s: MSState, now: number, rnd: () => number) {
  for (let i = 0; i < 12 && s.phase !== 'over' && allDone(s); i++) endPhase(s, now, rnd)
}

/** Máy nghĩ bao lâu ở mỗi pha trước khi chọn */
const THINK: Partial<Record<Phase, [number, number]>> = { role: [1800, 5500], night: [4000, 12_000], witch: [3000, 8000], day: [8000, 18_000], vote: [4000, 13_000] }
/** Máy đã nghĩ xong chưa. Cố định theo pha và ghế nên ai điều khiển cũng ra cùng một lúc */
function botReady(s: MSState, seat: number, now: number): boolean {
  const [lo, hi] = THINK[s.phase] ?? [0, 0]
  return !s.t0 || now - s.t0 >= pace(lo, hi, s.t0, seat, s.night)
}

// ---------------------------------------------------------------- hành động

function validNow(now: unknown): now is number {
  return typeof now === 'number' && Number.isFinite(now) && now > 0
}
const isSeatNum = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x)

/** Áp dụng hành động (không phải tick) lên bản sao s. Trả false nếu không hợp lệ. */
function doAct(s: MSState, seat: number, a: MSAction): boolean {
  if (!isAlive(s, seat)) return false
  const role = s.roles[seat]
  if (a.t === 'ready') {
    if ((s.phase !== 'role' && s.phase !== 'day') || s.pick[seat] !== NONE) return false
    s.pick[seat] = 1
    return true
  }
  if (a.t === 'night') {
    if (s.phase !== 'night' || !isSeatNum(a.target) || !isAlive(s, a.target)) return false
    const t = a.target
    if (role === 'wolf') {
      if (s.roles[t] === 'wolf') return false
      s.pick[seat] = t
      return true
    }
    if (role === 'seer') {
      if (t === seat || s.pick[seat] !== NONE) return false
      s.pick[seat] = t
      note(s, seat, { n: s.night, k: 'check', target: t, wolf: s.roles[t] === 'wolf' })
      return true
    }
    if (role === 'guard') {
      if (t === s.lastGuard) return false
      s.pick[seat] = t
      return true
    }
    return false
  }
  if (a.t === 'witch') {
    if (s.phase !== 'witch' || role !== 'witch' || s.pick[seat] !== NONE) return false
    const heal = a.heal === true
    const poison = a.poison === undefined || a.poison === null || a.poison === SKIP ? -1 : a.poison
    if (heal && (!s.healLeft || s.victim < 0)) return false
    if (poison !== -1) {
      if (!isSeatNum(poison) || !s.poisonLeft || poison === seat || !isAlive(s, poison)) return false
    }
    if (heal) {
      s.healLeft = 0
      s.healed = 1
      note(s, seat, { n: s.night, k: 'heal', target: s.victim })
    }
    if (poison >= 0) {
      s.poisonLeft = 0
      s.poisoned = poison
      note(s, seat, { n: s.night, k: 'poison', target: poison })
    }
    s.pick[seat] = 1
    return true
  }
  if (a.t === 'vote') {
    if (s.phase !== 'vote' || !isSeatNum(a.target)) return false
    if (a.target !== SKIP && (a.target === seat || !isAlive(s, a.target))) return false
    if (s.pick[seat] === a.target) return false
    s.pick[seat] = a.target
    return true
  }
  return false
}

function ensureClock(s: MSState, now: number): boolean {
  if (s.t0 || s.phase === 'over') return false
  s.t0 = now
  return true
}

function tick(s0: MSState, now: number, rnd: () => number): MSState {
  if (s0.phase === 'over') return s0
  const s = clone(s0)
  let changed = ensureClock(s, now)
  const before = `${s.phase}:${s.night}`
  if (now >= s.t0 + s.dur) endPhase(s, now, rnd)
  settle(s, now, rnd) // ví dụ toàn ghế máy đã xong từ đầu pha
  if (`${s.phase}:${s.night}` !== before) changed = true
  if (!changed) return s0 // không đổi gì: trả lại đúng object cũ
  s.seq++
  return s
}

// ---------------------------------------------------------------- GameDef

export function newState(seats: number[], rnd: () => number, options?: Record<string, unknown>): MSState {
  const players = [...new Set(seats.filter((x) => Number.isInteger(x) && x >= 0 && x < MAX_SEATS))]
  const d = Number(options?.daySeconds ?? options?.daySec)
  const h = Number(options?.host)
  const now = Number(options?.now)
  const botsOpt = Array.isArray(options?.bots) ? (options.bots as unknown[]) : []
  const deck = rolesFor(players.length)
  for (let i = deck.length - 1; i > 0; i--) {
    const j = pickInt(rnd, i + 1)
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  const roles: (Role | '')[] = Array(MAX_SEATS).fill('')
  const alive = Array(MAX_SEATS).fill(0) as number[]
  players.forEach((p, i) => {
    roles[p] = deck[i]
    alive[p] = 1
  })
  const s: MSState = {
    v: 1,
    players,
    host: players.includes(h) ? h : (players[0] ?? 0),
    bots: players.filter((p) => botsOpt.includes(p)),
    daySec: (DAY_CHOICES as readonly number[]).includes(d) ? d : DEFAULT_DAY,
    roles,
    alive,
    phase: 'role',
    night: 0,
    t0: Number.isFinite(now) && now > 0 ? now : 0,
    dur: ROLE_MS,
    pick: Array(MAX_SEATS).fill(NONE),
    victim: -1,
    protect: -1,
    lastGuard: -1,
    healLeft: 1,
    poisonLeft: 1,
    healed: 0,
    poisoned: -1,
    deaths: [],
    out: -1,
    tally: Array(MAX_SEATS).fill(0),
    skips: 0,
    winner: '',
    priv: Array.from({ length: MAX_SEATS }, () => []),
    feed: [{ k: 'start' }],
    log: [`roles:${players.map((p) => `${p}${roles[p][0]}`).join(',')}`],
    seq: 0,
  }
  return s
}

function arr(x: unknown): unknown[] {
  if (Array.isArray(x)) return x
  if (x && typeof x === 'object') {
    const o = x as Record<string, unknown>
    const keys = Object.keys(o).filter((k) => /^\d+$/.test(k)).map(Number).sort((a, b) => a - b)
    return keys.map((k) => o[String(k)])
  }
  return []
}
/** Mảng dày độ dài n (Firebase có thể bỏ phần tử / biến mảng thành object có lỗ) */
function dense<T>(x: unknown, n: number, d: T, f: (v: unknown) => T): T[] {
  const out: T[] = Array(n).fill(d)
  if (Array.isArray(x)) x.forEach((v, i) => i < n && v !== undefined && v !== null && (out[i] = f(v)))
  else if (x && typeof x === 'object')
    for (const [k, v] of Object.entries(x)) if (/^\d+$/.test(k) && +k < n && v !== undefined && v !== null) out[+k] = f(v)
  return out
}
function num(x: unknown, d = 0): number {
  const n = Number(x)
  return x !== null && x !== '' && Number.isFinite(n) ? n : d
}
const ROLES: Role[] = ['wolf', 'seer', 'guard', 'witch', 'villager']
const PHASES: Phase[] = ['role', 'night', 'witch', 'dawn', 'day', 'vote', 'verdict', 'over']
const FEED_KINDS: FeedItem['k'][] = ['start', 'night', 'death', 'peace', 'day', 'out', 'noout', 'win']
const NOTE_KINDS: Note['k'][] = ['check', 'victim', 'heal', 'poison', 'protect']
const asRole = (x: unknown): Role | '' => (ROLES.includes(x as Role) ? (x as Role) : '')
const asSeat = (x: unknown) => num(x, -1)

export function normalize(raw: unknown): MSState {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const players = [...new Set(arr(o.players).map(asSeat).filter((x) => Number.isInteger(x) && x >= 0 && x < MAX_SEATS))]
  const phase = PHASES.includes(o.phase as Phase) ? (o.phase as Phase) : 'role'
  const feed: FeedItem[] = arr(o.feed).flatMap((f) => {
    const r = (f && typeof f === 'object' ? f : {}) as Record<string, unknown>
    if (!FEED_KINDS.includes(r.k as FeedItem['k'])) return []
    const it: FeedItem = { k: r.k as FeedItem['k'] }
    if (r.n !== undefined) it.n = num(r.n)
    if (r.seat !== undefined) it.seat = asSeat(r.seat)
    if (asRole(r.role)) it.role = asRole(r.role) as Role
    if (r.team === 'wolf' || r.team === 'village') it.team = r.team
    if (r.votes !== undefined) it.votes = num(r.votes)
    return [it]
  })
  const priv = dense<Note[]>(o.priv, MAX_SEATS, [], (v) =>
    arr(v).flatMap((x) => {
      const r = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
      if (!NOTE_KINDS.includes(r.k as Note['k'])) return []
      const nt: Note = { n: num(r.n), k: r.k as Note['k'], target: asSeat(r.target) }
      if (r.k === 'check') nt.wolf = r.wolf === true
      return [nt]
    }),
  ).map((a) => a.slice())
  const w = o.winner
  return {
    v: 1,
    players,
    host: num(o.host, players[0] ?? 0),
    bots: arr(o.bots).map(asSeat).filter((x) => players.includes(x)),
    daySec: num(o.daySec, DEFAULT_DAY) || DEFAULT_DAY,
    roles: dense<Role | ''>(o.roles, MAX_SEATS, '', asRole),
    alive: dense(o.alive, MAX_SEATS, 0, (v) => (num(v) === 1 || v === true ? 1 : 0)),
    phase,
    night: num(o.night),
    t0: num(o.t0),
    dur: num(o.dur),
    pick: dense(o.pick, MAX_SEATS, NONE, (v) => num(v, NONE)),
    victim: num(o.victim, -1),
    protect: num(o.protect, -1),
    lastGuard: num(o.lastGuard, -1),
    healLeft: num(o.healLeft) ? 1 : 0,
    poisonLeft: num(o.poisonLeft) ? 1 : 0,
    healed: num(o.healed) ? 1 : 0,
    poisoned: num(o.poisoned, -1),
    deaths: arr(o.deaths).map(asSeat).filter((x) => x >= 0),
    out: num(o.out, -1),
    tally: dense(o.tally, MAX_SEATS, 0, (v) => num(v)),
    skips: num(o.skips),
    winner: w === 'wolf' || w === 'village' ? w : '',
    priv,
    feed,
    log: arr(o.log).map((x) => (typeof x === 'string' ? x : '')),
    seq: num(o.seq),
  }
}

/** Chỉ dùng để "ai đó lái đồng hồ": ghế còn sống nhỏ nhất; -1 khi hết ván */
export function turn(s: MSState): number {
  if (s.phase === 'over') return -1
  const al = alivePlayers(s)
  return al.length ? Math.min(...al) : -1
}

export function apply(s0: MSState, seat: number, a: MSAction, rnd: () => number): MSState | null {
  if (!a || typeof a !== 'object' || !validNow((a as { now?: unknown }).now)) return null
  const now = a.now
  if (a.t === 'tick') return tick(s0, now, rnd)
  if (s0.phase === 'over') return null
  const s = clone(s0)
  if (!doAct(s, seat, a)) return null
  ensureClock(s, now)
  settle(s, now, rnd)
  s.seq++
  return s
}

/** Lựa chọn kiểu "máy" cho ghế seat trong pha hiện tại; null nếu ghế không cần hành động */
function botChoice(s: MSState, seat: number, rnd: () => number, now: number): MSAction | null {
  if (!needsAct(s, seat)) return null
  const role = s.roles[seat]
  const others = alivePlayers(s).filter((p) => p !== seat)
  if (s.phase === 'role' || s.phase === 'day') return { t: 'ready', now }
  if (s.phase === 'night') {
    if (role === 'wolf') {
      const prey = others.filter((p) => s.roles[p] !== 'wolf')
      const mates = aliveWith(s, 'wolf').map((w) => s.pick[w]).filter((t) => t >= 0)
      const t = mates.length && rnd() < 0.7 ? pickOne(rnd, mates) : pickOne(rnd, prey)
      return t === undefined ? null : { t: 'night', target: t, now }
    }
    if (role === 'seer') {
      const seen = checksOf(s, seat)
      const fresh = others.filter((p) => !seen.has(p))
      const t = pickOne(rnd, fresh.length ? fresh : others)
      return t === undefined ? null : { t: 'night', target: t, now }
    }
    if (role === 'guard') {
      const ok = alivePlayers(s).filter((p) => p !== s.lastGuard)
      const t = pickOne(rnd, ok)
      return t === undefined ? null : { t: 'night', target: t, now }
    }
    return null
  }
  if (s.phase === 'witch') {
    const heal = s.healLeft === 1 && s.victim >= 0 && rnd() < 0.5
    return heal ? { t: 'witch', heal: true, now } : { t: 'witch', now }
  }
  if (s.phase === 'vote') {
    if (role === 'seer') {
      const seen = checksOf(s, seat)
      const wolves = others.filter((p) => seen.get(p) === true)
      if (wolves.length) return { t: 'vote', target: pickOne(rnd, wolves), now }
    }
    const pool = role === 'wolf' ? others.filter((p) => s.roles[p] !== 'wolf') : others
    if (!pool.length || rnd() < 0.25) return { t: 'vote', target: SKIP, now }
    return { t: 'vote', target: pickOne(rnd, pool), now }
  }
  return null
}

/** Hành động máy / hết giờ.
 * - Ghế máy (s.bots) hoặc khi người gọi truyền `now` (ghế được giao cho máy): trả hành động máy của ghế
 *   nếu ghế còn việc trong pha; nếu không thì tick.
 * - Còn lại (hết giờ cho người thật): luôn là tick tại thời điểm hết hạn của pha, để mọi máy ra cùng kết quả.
 *   Người thật vắng mặt: sói không ai cắn → cắn ngẫu nhiên; bỏ phiếu → coi như không bỏ; vai khác → không làm gì.
 */
export function bot(s: MSState, seat: number, rnd: () => number, now?: number): MSAction {
  const dl = deadline(s)
  const t = validNow(now) ? now : dl || Date.now()
  if (validNow(now) && !botReady(s, seat, now)) return { t: 'tick', now: t }
  if (s.phase !== 'over' && (s.bots.includes(seat) || validNow(now))) {
    const a = botChoice(s, seat, rnd, t)
    if (a) return a
  }
  return { t: 'tick', now: t }
}

/** Người thắng trước (theo thứ tự ghế), rồi người thua */
export function result(s: MSState): number[] | null {
  if (s.phase !== 'over' || !s.winner) return null
  const win = s.players.filter((p) => teamOf(s.roles[p]) === s.winner)
  const lose = s.players.filter((p) => teamOf(s.roles[p]) !== s.winner)
  return [...win, ...lose]
}

export const MaSoi: GameDef<MSState, MSAction> = {
  id: 'masoi',
  name: 'Ma Sói Công Sở',
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_SEATS,
  newState,
  normalize,
  turn,
  apply,
  bot,
  result,
}
