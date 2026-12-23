// Luật "Bắn Cung": mỗi vòng cả phòng cùng bắn vào một tấm bia, mỗi người 3 mũi tên, không ai phải chờ lượt.
//
// Đồng bộ: mỗi phát bắn là một hành động lên trạng thái phòng (điểm ngắm, lực kéo, thời điểm buông dây).
// Điểm rơi được tính trong apply() từ gió, lực và vị trí bia nên mọi máy ra cùng một kết quả.
// Toạ độ: 1 đơn vị trên mặt phẳng tấm bia, gốc ở chỗ bia đứng yên, y dương là xuống dưới.
import type { GameDef } from '../types'
import {
  ARROWS, DEFAULT_ROUNDS, FLY_MS, arrowsOf, clamp, hash, impact, landing, perfectAim, ringOf, round3, shootMs, stageOf,
  type BNState, type Duel, type Hen, type Shot, type Stage, type Step,
} from './range'
import { aimAt, balloonsAt, battlePoints, canStep, crownOf, foeOf, replay } from './battle'

export const MAX_SEATS = 8
/** Đếm ngược và giới thiệu vòng */
export const READY_MS = 4_000
/** Chờ các mũi tên buông sát giờ tới nơi */
export const GRACE_MS = 1_500
/** Bảng điểm giữa hai vòng: đủ lâu để thách đấu và trêu nhau */
export const SHOW_MS = 8_000
/** Kéo đủ chừng này thì tên bay hết lực */
export const DRAW_MS = 800
/** Hai phát liền nhau phải cách ít nhất chừng này */
export const RELOAD_MS = 500
/** Mũi tên của người khác ở gần hơn chừng này (đơn vị mặt bia) thì bị chẻ đôi */
const SPLIT = 0.07
export const SPLIT_BONUS = 3
export const HEN_MS = 4_500
export const HEN_MAX = 2
/** Người thua kèo tay đôi mất chừng này điểm cho người thắng */
export const DUEL_STAKE = 5
/** Đồ ném trêu nhau, chỉ để vui, không ảnh hưởng điểm */
export const TOYS = ['🍅', '🌸', '👏', '😂']
export const TOY_MS = 700
const FX_KEEP = 10
/** Từ vòng điểm này trở lên thì được một con gà */
export const HEN_FROM = 9
export const ROUND_CHOICES = [3, 5, 7]

/** Dấu "trang này biết luật mới" mà mỗi người ghi vào tuỳ chọn phòng lúc ngồi vào ghế. Trang bản cũ không ghi */
export const knowsKey = (uid: string) => 'bn2_' + uid.slice(0, 16)
/** Mọi người trong ván đều mở bản mới thì mới chơi luật mới; ghế máy thì không cần */
export const allKnow = (seats: ({ id: string; bot?: boolean } | null)[], opts: Record<string, unknown>) =>
  seats.every((q) => !q || (q.bot && q.id.startsWith('bot')) || opts[knowsKey(q.id)] === true)

export type BNAction =
  | { t: 'tick'; now: number }
  | { t: 'shoot'; k: number; n: number; e: number; x: number; y: number; p: number }
  | { t: 'step'; k: number; d: number; e: number }
  | { t: 'hen'; k: number; to: number; e: number }
  | { t: 'shoo'; k: number; e: number }
  | { t: 'dare'; to: number }
  | { t: 'reply'; a: number; ok: boolean; now: number }
  | { t: 'toy'; to: number; i: number; now: number }

export function pointsOf(st: Stage, shot: Shot): number {
  return shot.s * st.mult + (shot.c ? SPLIT_BONUS : 0)
}

/** Con gà đang quấy ghế seat lúc e */
export function henOn(s: BNState, seat: number, e: number): Hen | null {
  return s.hens.find((h) => h.to === seat && e >= h.e && e < h.e + HEN_MS && !h.off) || null
}

/** Đuổi gà trong khoảng này thì gà bay ngược về người thả; càng ném qua lại càng phải nhanh */
export function returnMs(h: Hen): number {
  return Math.max(900, 1_900 - 300 * h.n)
}

/** Kèo đã nhận của ghế seat trong danh sách */
export function duelOf(list: Duel[], seat: number): Duel | null {
  return list.find((d) => d.ok && (d.a === seat || d.b === seat)) || null
}

/** Danh sách kèo còn đặt hoặc nhận được lúc này */
export function openDuels(s: BNState): 'next' | 'duels' {
  return s.phase === 'show' ? 'next' : 'duels'
}

export function roundPoints(s: BNState, seat: number): number {
  const st = stageOf(s)
  if (st.battle) return battlePoints(replay(s), seat) * st.mult
  return s.shots[seat].reduce((a, q) => a + pointsOf(st, q), 0)
}

/** Chốt vòng: tính các kèo tay đôi */
function settle(s: BNState, end: number): BNState {
  const total = s.total.slice()
  // vòng bia cộng điểm ngay từng mũi, vòng đấu bóng cộng một lần lúc chốt
  if (stageOf(s).battle) {
    const evs = replay(s)
    for (const p of s.players) total[p] += battlePoints(evs, p) * stageOf(s).mult
  }
  const duels = s.duels
    .filter((d) => d.ok)
    .map((d) => {
      const diff = roundPoints(s, d.a) - roundPoints(s, d.b)
      if (!diff) return { ...d, w: -2 }
      const [w, l] = diff > 0 ? [d.a, d.b] : [d.b, d.a]
      const pay = Math.min(DUEL_STAKE, total[l])
      total[w] += pay
      total[l] -= pay
      return { ...d, w, d: pay }
    })
  return { ...s, phase: 'show', end, total, duels }
}

// ---------------------------------------------------------------- GameDef

const zeros = () => Array<number>(MAX_SEATS).fill(0)
const noSteps = (): Step[][] => Array.from({ length: MAX_SEATS }, () => [])
const noShots = (): Shot[][] => Array.from({ length: MAX_SEATS }, () => [])
const newSeed = (rnd: () => number) => 1 + Math.floor(rnd() * 1e9)

export function newState(seats: number[], rnd: () => number, options?: Record<string, unknown>): BNState {
  const players = [...new Set(seats.filter((x) => Number.isInteger(x) && x >= 0 && x < MAX_SEATS))]
  const bots = Array.isArray(options?.bots) ? (options.bots as unknown[]).map(Number) : []
  const rounds = Number(options?.rounds)
  return {
    v: 1,
    ...(options?.x === true ? { x: 1 as const } : {}),
    players,
    bots: bots.filter((b) => players.includes(b)),
    rounds: ROUND_CHOICES.includes(rounds) ? rounds : DEFAULT_ROUNDS,
    round: 1,
    phase: 'shoot',
    t0: (Number(options?.now) || Date.now()) + READY_MS,
    end: 0,
    seed: newSeed(rnd),
    shots: noShots(),
    steps: noSteps(),
    total: zeros(),
    tens: zeros(),
    stock: zeros(),
    hens: [],
    duels: [],
    next: [],
    fx: [],
    seq: 0,
  }
}

function num(x: unknown, d = 0): number {
  return typeof x === 'number' && Number.isFinite(x) ? x : d
}
const rec = (x: unknown) => (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
const list = (x: unknown): unknown[] => Object.values(rec(x)).filter((v) => v !== null && v !== undefined)
function dense(x: unknown): number[] {
  const o = rec(x)
  return zeros().map((_, i) => num(o[i]))
}
function seatList(x: unknown): number[] {
  return [...new Set(list(x).filter((v): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < MAX_SEATS))]
}

function duelList(x: unknown): Duel[] {
  return list(x).map((q) => {
    const h = rec(q)
    return { a: num(h.a), b: num(h.b), ok: num(h.ok), w: num(h.w, -1), d: num(h.d) }
  })
}

export function normalize(raw: unknown): BNState {
  const o = rec(raw)
  const players = seatList(o.players)
  const shots = rec(o.shots)
  const steps = rec(o.steps)
  const rounds = num(o.rounds)
  return {
    v: 1,
    ...(o.x === 1 ? { x: 1 as const } : {}),
    players,
    bots: seatList(o.bots).filter((b) => players.includes(b)),
    rounds: ROUND_CHOICES.includes(rounds) ? rounds : DEFAULT_ROUNDS,
    round: Math.max(1, num(o.round, 1)),
    phase: o.phase === 'show' || o.phase === 'over' ? o.phase : 'shoot',
    t0: num(o.t0),
    end: num(o.end),
    seed: num(o.seed, 1),
    shots: noShots().map((_, i) =>
      list(shots[i])
        .slice(0, o.x === 1 ? 12 : ARROWS)
        .map((q) => {
          const h = rec(q)
          return { x: num(h.x), y: num(h.y), s: num(h.s), e: num(h.e), c: num(h.c) }
        }),
    ),
    steps: noSteps().map((_, i) =>
      list(steps[i]).map((q) => {
        const h = rec(q)
        return { e: num(h.e), d: num(h.d) < 0 ? -1 : 1 }
      }),
    ),
    total: dense(o.total),
    tens: dense(o.tens),
    stock: dense(o.stock),
    hens: list(o.hens).map((q) => {
      const h = rec(q)
      return { by: num(h.by), to: num(h.to), e: num(h.e), off: num(h.off), n: num(h.n) }
    }),
    duels: duelList(o.duels),
    next: duelList(o.next),
    fx: list(o.fx).map((q) => {
      const h = rec(q)
      return { by: num(h.by), to: num(h.to), i: num(h.i), at: num(h.at) }
    }),
    seq: num(o.seq),
  }
}

export function deadline(s: BNState): number {
  if (s.phase === 'shoot') {
    const st = stageOf(s)
    // vòng đấu bóng: cả phòng hết tên thì chỉ còn chờ mũi cuối bay tới, người bị bắn vẫn kịp né
    const done = st.battle && s.players.every((p) => s.shots[p].length >= arrowsOf(st))
    const ms = done ? Math.max(...s.shots.flat().map((q) => q.e)) + FLY_MS : shootMs(st)
    return s.t0 + Math.min(ms, shootMs(st)) + GRACE_MS
  }
  return s.phase === 'show' ? s.end + SHOW_MS : 0
}

export function turn(s: BNState): number {
  return s.phase === 'over' || !s.players.length ? -1 : Math.min(...s.players)
}

const at = (xs: number[], i: number, d: number) => xs.map((x, j) => (j === i ? x + d : x))

export function apply(s: BNState, seat: number, a: BNAction, rnd: () => number): BNState | null {
  if (!a || !s.players.includes(seat)) return null
  if (a.t === 'tick') {
    if (s.phase === 'over' || !Number.isFinite(a.now) || a.now < deadline(s)) return null
    if (s.phase === 'shoot') return { ...settle(s, a.now), seq: s.seq + 1 }
    if (s.round >= s.rounds) return { ...s, phase: 'over', seq: s.seq + 1 }
    return {
      ...s,
      phase: 'shoot',
      round: s.round + 1,
      t0: a.now + READY_MS,
      end: 0,
      seed: newSeed(rnd),
      shots: noShots(),
      steps: noSteps(),
      hens: [],
      duels: s.next,
      next: [],
      seq: s.seq + 1,
    }
  }
  if (a.t === 'toy') {
    if (s.phase === 'over' || a.to === seat || !s.players.includes(a.to) || !TOYS[a.i] || !Number.isFinite(a.now)) return null
    if (s.fx.some((f) => f.by === seat && a.now < f.at + TOY_MS)) return null
    return { ...s, fx: [...s.fx, { by: seat, to: a.to, i: a.i, at: a.now }].slice(-FX_KEEP), seq: s.seq + 1 }
  }
  if (a.t === 'dare') {
    if (s.phase !== 'show' || s.round >= s.rounds || a.to === seat || !s.players.includes(a.to)) return null
    if (duelOf(s.next, seat) || duelOf(s.next, a.to) || s.next.some((d) => d.a === seat || (d.a === a.to && d.b === seat))) return null
    return { ...s, next: [...s.next, { a: seat, b: a.to, ok: 0, w: -1, d: 0 }], seq: s.seq + 1 }
  }
  if (a.t === 'reply') {
    // nhận kèo được tới lúc bắt đầu bắn
    const where = openDuels(s)
    if (s.phase === 'over' || !Number.isFinite(a.now) || (s.phase === 'shoot' && a.now >= s.t0)) return null
    const d = s[where].find((q) => q.a === a.a && q.b === seat && !q.ok)
    if (!d) return null
    // đã nhận một kèo thì các lời thách khác dính tới hai người này đều bỏ
    const rest = s[where].filter((q) => q !== d && !(a.ok && [q.a, q.b].some((p) => p === seat || p === a.a)))
    return { ...s, [where]: a.ok ? [...rest, { ...d, ok: 1 }] : rest, seq: s.seq + 1 }
  }
  if (s.phase !== 'shoot' || a.k !== s.t0 || !Number.isFinite(a.e) || a.e < 0 || a.e > shootMs(stageOf(s))) return null
  const e = Math.round(a.e)
  if (stageOf(s).battle) return battleMove(s, seat, a, e)
  if (a.t === 'hen') {
    if (a.to === seat || !s.players.includes(a.to) || s.stock[seat] < 1) return null
    if (s.shots[a.to].length >= ARROWS || henOn(s, a.to, e)) return null
    return { ...s, stock: at(s.stock, seat, -1), hens: [...s.hens, { by: seat, to: a.to, e, off: 0, n: 0 }], seq: s.seq + 1 }
  }
  if (a.t === 'shoo') {
    const h = henOn(s, seat, e)
    if (!h) return null
    const hens = s.hens.map((q) => (q === h ? { ...q, off: Math.max(1, e) } : q))
    // đuổi nhanh thì gà bay ngược về người thả, nếu người đó còn đang bắn
    if (e - h.e <= returnMs(h) && s.shots[h.by].length < ARROWS && !henOn(s, h.by, e)) hens.push({ by: seat, to: h.by, e, off: 0, n: h.n + 1 })
    return { ...s, hens, seq: s.seq + 1 }
  }
  if (a.t !== 'shoot') return null
  const mine = s.shots[seat]
  if (![a.x, a.y, a.p].every(Number.isFinite) || a.n !== mine.length || mine.length >= ARROWS) return null
  if (mine.length && e < mine[mine.length - 1].e + RELOAD_MS) return null
  const st = stageOf(s)
  const hit = impact(st, s.seed, e, clamp(a.x, -6, 6), clamp(a.y, -6, 6), a.p)
  const ring = ringOf(hit.x, hit.y)
  const split = ring > 0 && s.players.some((p) => p !== seat && s.shots[p].some((q) => q.s > 0 && Math.hypot(q.x - hit.x, q.y - hit.y) < SPLIT))
  const shot: Shot = { ...hit, s: ring, e, c: split ? 1 : 0 }
  const shots = s.shots.map((q, i) => (i === seat ? [...q, shot] : q))
  const done = s.players.every((p) => shots[p].length >= ARROWS)
  // phát cuối cùng gửi lên chưa chắc là phát tới bia muộn nhất
  const last = Math.max(...shots.flat().map((q) => q.e))
  // bắn được điểm cao, hoặc vừa bắn xong cả ba mũi, thì có thêm gà
  const n: BNState = {
    ...s,
    shots,
    total: at(s.total, seat, pointsOf(st, shot)),
    tens: at(s.tens, seat, ring === 10 ? 1 : 0),
    stock: s.stock.map((x, i) => (i === seat ? Math.min(HEN_MAX, x + (ring >= (s.x ? 8 : HEN_FROM) ? 1 : 0) + (mine.length + 1 === ARROWS ? 1 : 0)) : x)),
    seq: s.seq + 1,
  }
  return done ? settle(n, s.t0 + last + st.flight) : n
}

/** Vòng đấu bóng: chỉ ghi nhật ký, ai trúng ai thì replay() tính */
function battleMove(s: BNState, seat: number, a: BNAction, e: number): BNState | null {
  const st = stageOf(s)
  if (a.t === 'step') {
    if (Math.abs(a.d) !== 1 || !canStep(s, seat, a.d, e)) return null
    return { ...s, steps: s.steps.map((q, i) => (i === seat ? [...q, { e, d: a.d }] : q)), seq: s.seq + 1 }
  }
  if (a.t !== 'shoot') return null
  const mine = s.shots[seat]
  if (![a.x, a.y, a.p].every(Number.isFinite) || a.n !== mine.length || mine.length >= arrowsOf(st)) return null
  if (mine.length && e < mine[mine.length - 1].e + RELOAD_MS) return null
  const to = landing(st, s.seed, e, clamp(a.x, -6, 6), clamp(a.y, -6, 6), a.p)
  const shots = s.shots.map((q, i) => (i === seat ? [...q, { x: round3(to.x), y: round3(to.y), s: 0, e, c: 0 }] : q))
  return { ...s, shots, seq: s.seq + 1 }
}

/** Lúc máy định buông mũi tên thứ n */
export function botTime(seed: number, seat: number, n: number): number {
  return 4_000 + n * 6_000 + hash(seed, 50 + seat * 7 + n) * 4_200
}

export function bot(s: BNState, seat: number, rnd: () => number, now = 0): BNAction {
  const wait: BNAction = { t: 'tick', now }
  const e = now - s.t0
  // bị ném thì ném trả
  const hit = s.phase === 'over' ? undefined : s.fx.find((f) => f.to === seat && now > f.at + 1_100 && now < f.at + 5_000 && !s.fx.some((g) => g.by === seat && g.at > f.at))
  if (hit && rnd() < 0.5) return { t: 'toy', to: hit.by, i: hit.i === 0 ? 0 : Math.floor(rnd() * TOYS.length), now }
  if (s.phase === 'show' || e < 0) {
    const dare = s[openDuels(s)].find((d) => d.b === seat && !d.ok)
    if (dare && now > s.end + 1_500) return { t: 'reply', a: dare.a, ok: true, now }
  }
  if (s.phase === 'show' && now > s.end + 2_500 && s.round < s.rounds && rnd() < 0.05) {
    // thách người ngay trên mình
    const order = standings(s)
    const to = order[order.indexOf(seat) - 1] ?? order[1]
    if (to !== undefined && !s.next.some((d) => d.a === seat || d.b === seat || d.a === to || d.b === to)) return { t: 'dare', to }
  }
  const stage = stageOf(s)
  if (s.phase !== 'shoot' || e < 0 || e > shootMs(stage)) return wait
  const g3 = () => (rnd() + rnd() + rnd() - 1.5) * 2 // gần như phân phối chuẩn, độ lệch 1
  if (stage.battle) return battleBot(s, seat, rnd, e, g3) ?? wait
  const n = s.shots[seat].length
  if (s.x && n < ARROWS && e >= 3_500 + n * 4_800 + hash(s.seed, 50 + seat * 7 + n) * 3_600) {
    const aim = perfectAim(stage, s.seed, e)
    const err = (0.2 + 0.1 * hash(seat, 9) - 0.02 * n) * (henOn(s, seat, e) ? 1.9 : 1)
    return { t: 'shoot', k: s.t0, n, e, x: aim.x + g3() * err, y: aim.y + g3() * err, p: 1 }
  }
  if (!s.x && n < ARROWS && e >= botTime(s.seed, seat, n)) {
    const st = stageOf(s)
    const aim = perfectAim(st, s.seed, e)
    // tay nghề mỗi máy một khác; mũi sau chỉnh khéo hơn mũi trước
    const err = (0.34 + 0.22 * hash(seat, 9) - 0.05 * n) * (henOn(s, seat, e) ? 1.9 : 1) * (st.id === 'calm' ? 0.8 : 1)
    const g = () => (rnd() + rnd() + rnd() - 1.5) * 1.35
    return { t: 'shoot', k: s.t0, n, e, x: aim.x + g() * err, y: aim.y + g() * err, p: 1 }
  }
  const pest = henOn(s, seat, e)
  if (pest && e > pest.e + 700 && rnd() < 0.4) return { t: 'shoo', k: s.t0, e }
  if (s.stock[seat] > 0 && e > 2_000 && rnd() < 0.12) {
    // chọc người đang dẫn đầu mà còn tên
    const to = s.players.filter((p) => p !== seat && s.shots[p].length < ARROWS && !henOn(s, p, e)).sort((a, b) => s.total[b] - s.total[a])[0]
    if (to !== undefined) return { t: 'hen', k: s.t0, to, e }
  }
  return wait
}

function battleBot(s: BNState, seat: number, rnd: () => number, e: number, g3: () => number): BNAction | null {
  const evs = replay(s)
  // có mũi tên sắp trúng mình: né, không phải lúc nào cũng kịp
  if (evs.some((q) => q.kind === 'pop' && q.to === seat && q.at > e + 120 && q.e < e - 250) && rnd() < 0.45) {
    const ways = [-1, 1].filter((d) => canStep(s, seat, d, e))
    if (ways.length) return { t: 'step', k: s.t0, d: ways[Math.floor(rnd() * ways.length)], e }
  }
  const mine = s.shots[seat]
  const n = mine.length
  const wait = 2_300 + hash(s.seed, 90 + seat * 11 + n) * 2_600
  if (n >= arrowsOf(stageOf(s)) || e < (n ? mine[n - 1].e : 0) + wait) return null
  const open = s.players.filter((p) => p !== seat && balloonsAt(evs, p, e + FLY_MS).up.some(Boolean))
  if (!open.length) return null
  const foe = foeOf(evs, seat, e)
  const top = crownOf(s)
  const r = rnd()
  // máy hay nhắm người thật hơn, để người chơi luôn có tên mà né
  const people = open.filter((p) => !s.bots.includes(p))
  const pool = people.length && rnd() < 0.4 ? people : open
  const to = r < 0.4 && open.includes(foe) ? foe : r < 0.55 && open.includes(top) ? top : pool[Math.floor(rnd() * pool.length)]
  const aim = aimAt(s, evs, seat, to, e)
  if (!aim) return null
  const err = 0.15 + 0.1 * hash(seat, 9)
  return { t: 'shoot', k: s.t0, n, e, x: aim.x + g3() * err, y: aim.y + g3() * err, p: 1 }
}

export function standings(s: BNState): number[] {
  return [...s.players].sort((a, b) => s.total[b] - s.total[a] || s.tens[b] - s.tens[a] || a - b)
}

export function result(s: BNState): number[] | null {
  return s.phase === 'over' ? standings(s) : null
}

export const BanCung: GameDef<BNState, BNAction> = {
  id: 'bancung',
  name: 'Bắn Cung',
  minPlayers: 2,
  maxPlayers: MAX_SEATS,
  newState,
  normalize,
  turn,
  apply,
  bot,
  result,
}
