// "Tạt Lon": sân chơi là hàm thuần của (trận, nhật ký sự kiện, thời điểm).
//
// Mỗi máy chỉ gửi vài sự kiện nhỏ (ném dép, nhặt dép, dựng lon, bị bắt…) rồi tự dựng lại cả sân bằng Sim.
// Dép có trúng lon không, lon văng đi đâu, điểm số, ai canh tiếp đều suy ra được, nên sự kiện tới trễ
// hay sai thứ tự thì mọi máy vẫn ra cùng một sân.
// Mọi mốc thời gian là ms tính từ lúc trận bắt đầu.

export const W = 13
export const H = 11
export const SEATS = 6
/** Vạch ném: đứng từ vạch trở xuống là an toàn */
export const LINE = 7.6
/** Tâm vòng phấn, chỗ dựng lon */
export const HOME = { x: 6.5, y: 2.6 }
export const PAIR = 2 // mỗi người một đôi dép

export const SWITCH_MS = 2_400 // nghỉ giữa hai lượt canh
export const KEEP_MS = 40_000 // canh lâu nhất chừng này rồi đổi người
export const BORROW_MS = 12_000 // hết dép bao lâu thì được mượn một chiếc
export const SETUP_MS = 700 // cúi dựng lon trong vòng phấn mất chừng này
export const GRACE_MS = 250 // lon vừa dựng thì chưa bắt ngay
export const DOUBLE_MS = 30_000 // cuối trận nhân đôi điểm
export const MAX_KICKS = 2 // mỗi lần lon đổ chỉ được đá lon đi chừng này lần

export const PTS = { hit: 1, back: 2, tag: 3 }

/** Tầm chạm giữa dép và lon */
export const HIT_R = 0.62
/** Dép rà sát đất từ trước chỗ rơi SKIM tới sau chỗ rơi SKID */
export const SKIM = 0.9
export const SKID = 1.3
export const MIN_THROW = 2.5
export const MAX_THROW = 9.5

export interface Ev {
  id: string
  s: number // ghế
  t: number
  k: number // lượt canh thứ mấy
  /** q ném, n nhặt dép, s về tới vạch, m mượn dép, l nhặt lon, d dựng lon, k đá lon, b bị bắt */
  e: 'q' | 'n' | 's' | 'm' | 'l' | 'd' | 'k' | 'b'
  i?: number // q, n: chiếc dép nào
  x?: number // q: chỗ đứng ném
  y?: number
  u?: number // q: chỗ dép rơi, k: chỗ lon dừng
  v?: number
}

export interface Shoe {
  out: boolean
  x0: number
  y0: number
  x1: number // chỗ chạm đất
  y1: number
  x: number // chỗ nằm yên
  y: number
  t0: number
  t1: number
  t2: number
}

export interface Can {
  up: boolean
  upAt: number
  holder: number // ghế đang cầm lon, -1 = không ai
  x0: number
  y0: number
  x: number
  y: number
  t0: number // lúc bắt đầu văng
  t1: number // lúc nằm yên
  kicks: number
}

export interface Fx {
  id: string
  t: number
  type: 'hit' | 'miss' | 'back' | 'tag' | 'time' | 'kick' | 'up' | 'pick' | 'borrow' | 'throw'
  s: number
  x: number
  y: number
  pts: number
}

export interface World {
  k: number
  keeper: number
  start: number // lúc lượt canh bắt đầu
  why: 'first' | 'tag' | 'time'
  prev: number // người canh lượt trước
  can: Can
  shoes: Shoe[][] // [ghế][chiếc]
  loot: number[] // số dép đã nhặt ngoài sân mà chưa đem về vạch
  emptyAt: number[] // lúc hết sạch dép
  score: number[]
  hits: number[]
  tags: number[]
  kept: number[] // số lượt đã canh
  fx: Fx[]
}

export interface Match {
  players: number[]
  first: number // người canh đầu tiên
  dur: number
}

export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by)
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
export const flyMs = (d: number) => 240 + d * 65
const SKID_MS = 260
export const CAN_MS = 520

/** Chỗ lon dừng khi bị đẩy từ (x, y) theo hướng (dx, dy): luôn nằm trên sân, trước vạch */
export function canStop(x: number, y: number, dx: number, dy: number, d: number): { u: number; v: number } {
  const n = Math.hypot(dx, dy) || 1
  let u = x + (dx / n) * d
  let v = y + (dy / n) * d
  // chạm tường thì dội lại
  if (u < 0.8) u = 1.6 - u
  if (u > W - 0.8) u = 2 * (W - 0.8) - u
  if (v < 0.9) v = 1.8 - v
  return { u: clamp(u, 0.8, W - 0.8), v: clamp(v, 0.9, LINE - 1) }
}

/** Lúc và chỗ dép quẹt trúng lon đang dựng, null nếu trượt. Bay cao quá thì qua đầu lon. */
export function hitAt(x0: number, y0: number, u: number, v: number): { d: number; x: number; y: number } | null {
  const len = dist(x0, y0, u, v)
  if (len < 0.01) return null
  const dx = (u - x0) / len
  const dy = (v - y0) / len
  const along = (HOME.x - x0) * dx + (HOME.y - y0) * dy
  const off = Math.abs((HOME.x - x0) * dy - (HOME.y - y0) * dx)
  if (off > HIT_R) return null
  const half = Math.sqrt(HIT_R ** 2 - off ** 2)
  const from = Math.max(len - SKIM, along - half)
  if (from > Math.min(len + SKID, along + half)) return null
  return { d: from, x: x0 + dx * from, y: y0 + dy * from }
}

const inHand = (): Shoe => ({ out: false, x0: 0, y0: 0, x1: 0, y1: 0, x: 0, y: 0, t0: 0, t1: 0, t2: 0 })
const freshCan = (): Can => ({ up: true, upAt: -Infinity, holder: -1, x0: HOME.x, y0: HOME.y, x: HOME.x, y: HOME.y, t0: 0, t1: 0, kicks: 0 })

export const handOf = (w: World, s: number) => w.shoes[s].filter((x) => !x.out).length
/** Vị trí dép lúc t; z = độ cao */
export function shoePos(h: Shoe, t: number): { x: number; y: number; z: number; flying: boolean } {
  if (t >= h.t2) return { x: h.x, y: h.y, z: 0, flying: false }
  if (t >= h.t1) {
    const p = 1 - (1 - (t - h.t1) / Math.max(1, h.t2 - h.t1)) ** 2
    return { x: h.x1 + (h.x - h.x1) * p, y: h.y1 + (h.y - h.y1) * p, z: 0, flying: true }
  }
  const p = clamp((t - h.t0) / Math.max(1, h.t1 - h.t0), 0, 1)
  return { x: h.x0 + (h.x1 - h.x0) * p, y: h.y0 + (h.y1 - h.y0) * p, z: Math.sin(p * Math.PI) * 1.1 + (1 - p) * 0.35, flying: true }
}
/** Vị trí lon lúc t (khi không ai cầm) */
export function canPos(c: Can, t: number): { x: number; y: number; z: number; flying: boolean } {
  if (c.up || t >= c.t1) return { x: c.x, y: c.y, z: 0, flying: false }
  const p = clamp((t - c.t0) / Math.max(1, c.t1 - c.t0), 0, 1)
  const q = 1 - (1 - p) ** 2
  return { x: c.x0 + (c.x - c.x0) * q, y: c.y0 + (c.y - c.y0) * q, z: Math.abs(Math.sin(p * Math.PI * 2)) * (1 - p) * 0.8, flying: true }
}

/** Người canh kế tiếp khi hết giờ canh: ai canh ít nhất, rồi tới người ngồi kế */
function nextKeeper(m: Match, w: World): number {
  const i = m.players.indexOf(w.keeper)
  const order = m.players.map((_, n) => m.players[(i + 1 + n) % m.players.length]).filter((p) => p !== w.keeper)
  return order.sort((a, b) => w.kept[a] - w.kept[b])[0] ?? w.keeper
}

/** Dựng sân theo thời gian. Gọi at(t) với t tăng dần; có sự kiện chen vào quá khứ thì tự dựng lại từ đầu. */
export class Sim {
  readonly m: Match
  private evs: Ev[] = []
  private w!: World
  private done = -Infinity
  private next = 0
  private hitsDue: { t: number; s: number; i: number; id: string }[] = []

  constructor(m: Match) {
    this.m = m
    this.reset()
  }

  private reset() {
    const z = () => Array(SEATS).fill(0) as number[]
    this.w = {
      k: 0, keeper: this.m.first, start: 0, why: 'first', prev: -1, can: freshCan(),
      shoes: [], loot: z(), emptyAt: Array(SEATS).fill(Infinity), score: z(), hits: z(), tags: z(), kept: z(), fx: [],
    }
    this.deal()
    this.done = -Infinity
    this.next = 0
  }

  private deal() {
    this.w.can = freshCan()
    this.w.shoes = Array.from({ length: SEATS }, () => Array.from({ length: PAIR }, inHand))
    this.w.loot.fill(0)
    this.w.emptyAt.fill(Infinity)
    this.w.kept[this.w.keeper]++
    this.hitsDue = []
  }

  setEvents(all: Ev[]) {
    const evs = [...all].sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    // phần đã chạy qua không đổi thì chạy tiếp, khỏi dựng lại
    let same = evs.length >= this.next
    for (let i = 0; same && i < this.next; i++) same = evs[i].id === this.evs[i].id
    if (same && evs.length > this.next && evs[this.next].t <= this.done) same = false
    this.evs = evs
    if (!same) {
      const t = this.done
      this.reset()
      this.at(t)
    }
  }

  at(t: number): World {
    const end = Math.min(t, this.m.dur)
    while (end > this.done || this.next < this.evs.length) {
      const e = this.evs[this.next]
      const hit = this.hitsDue.reduce<(typeof this.hitsDue)[number] | null>((a, b) => (!a || b.t < a.t ? b : a), null)
      const limit = this.w.start + KEEP_MS
      const at = Math.min(e ? e.t : Infinity, hit ? hit.t : Infinity, limit)
      if (at > end) break
      if (hit && hit.t === at) {
        this.hitsDue.splice(this.hitsDue.indexOf(hit), 1)
        this.knock(hit)
      } else if (limit === at) this.swap(at, nextKeeper(this.m, this.w), 'time', 'time' + this.w.k)
      else {
        this.next++
        this.apply(e)
      }
    }
    this.done = Math.max(this.done, end)
    return this.w
  }

  private pay(s: number, pts: number, t: number) {
    const got = pts * (t >= this.m.dur - DOUBLE_MS ? 2 : 1)
    this.w.score[s] += got
    return got
  }

  private knock({ t, s, i, id }: { t: number; s: number; i: number; id: string }) {
    const w = this.w
    const c = w.can
    if (!c.up) return
    const h = w.shoes[s][i]
    const p = hitAt(h.x0, h.y0, h.x1, h.y1)!
    // dép khựng lại cạnh vòng phấn, lon văng đi tiếp, hơi lệch theo chỗ trúng
    const dx = h.x1 - h.x0
    const dy = h.y1 - h.y0
    const n = Math.hypot(dx, dy) || 1
    const side = (HOME.x - h.x0) * dy - (HOME.y - h.y0) * dx > 0 ? 1 : -1
    Object.assign(h, { x1: p.x, y1: p.y, x: clamp(p.x + (side * -dy * 0.9) / n, 0.6, W - 0.6), y: clamp(p.y + (side * dx * 0.9) / n + 0.3, 0.8, LINE - 0.6), t1: t, t2: t + SKID_MS })
    let mix = 7
    for (const ch of id) mix = (mix * 31 + ch.charCodeAt(0)) % 9973
    const bend = ((mix % 100) / 100 - 0.5) * 1.6
    const { u, v } = canStop(HOME.x, HOME.y, dx - dy * bend, dy + dx * bend, 3.2 + ((mix >> 3) % 10) / 7)
    w.can = { up: false, upAt: Infinity, holder: -1, x0: HOME.x, y0: HOME.y, x: u, y: v, t0: t, t1: t + CAN_MS, kicks: 0 }
    w.hits[s]++
    w.fx.push({ id: id + 'h', t, type: 'hit', s, x: HOME.x, y: HOME.y, pts: this.pay(s, PTS.hit, t) })
  }

  private swap(t: number, keeper: number, why: 'tag' | 'time', id: string) {
    const w = this.w
    w.prev = w.keeper
    w.k++
    w.keeper = keeper
    w.start = Math.ceil(t) + SWITCH_MS
    w.why = why
    this.deal()
    if (why === 'time') w.fx.push({ id, t, type: 'time', s: keeper, x: HOME.x, y: HOME.y, pts: 0 })
  }

  private apply(e: Ev) {
    const w = this.w
    const { s, t } = e
    const c = w.can
    // tin của lượt canh khác tới trễ thì bỏ
    if (e.k !== w.k || t < w.start || !this.m.players.includes(s)) return
    const h = e.i === undefined ? undefined : w.shoes[s][e.i]
    const say = (type: Fx['type'], x: number, y: number, pts = 0) => w.fx.push({ id: e.id, t, type, s, x, y, pts })
    if (s === w.keeper) {
      if (e.e === 'l' && !c.up && c.holder < 0 && t >= c.t1) {
        c.holder = s
        say('pick', c.x, c.y)
      } else if (e.e === 'd' && c.holder === s) {
        w.can = { ...freshCan(), upAt: t }
        say('up', HOME.x, HOME.y)
      }
      return
    }
    if (e.e === 'q' && h && !h.out) {
      const x0 = clamp(e.x ?? HOME.x, 0, W)
      const y0 = clamp(e.y ?? H, LINE - 0.1, H)
      const far = dist(x0, y0, e.u ?? x0, e.v ?? y0)
      const d = clamp(far, MIN_THROW, MAX_THROW)
      const dx = far ? ((e.u ?? x0) - x0) / far : 0
      const dy = far ? ((e.v ?? y0) - y0) / far : -1
      const x1 = x0 + dx * d
      const y1 = y0 + dy * d
      const t1 = Math.ceil(t + flyMs(d))
      Object.assign(h, { out: true, x0, y0, x1, y1, x: clamp(x1 + dx * SKID, 0.6, W - 0.6), y: clamp(y1 + dy * SKID, 0.8, H - 0.6), t0: t, t1, t2: t1 + SKID_MS })
      if (!handOf(w, s)) w.emptyAt[s] = t
      const p = hitAt(x0, y0, x1, y1)
      if (p) this.hitsDue.push({ t: Math.ceil(p.d <= d ? t + (flyMs(d) * p.d) / d : t1 + ((p.d - d) / SKID) * SKID_MS * 0.6), s, i: e.i!, id: e.id })
      say('throw', x0, y0)
    } else if (e.e === 'n' && h?.out && t >= h.t2) {
      if (h.y < LINE) w.loot[s]++
      say('pick', h.x, h.y)
      w.shoes[s][e.i!] = inHand()
      w.emptyAt[s] = Infinity
    } else if (e.e === 's' && w.loot[s]) {
      say('back', e.x ?? HOME.x, LINE + 0.4, this.pay(s, PTS.back * w.loot[s], t))
      w.loot[s] = 0
    } else if (e.e === 'm' && !handOf(w, s) && t >= w.emptyAt[s] + BORROW_MS) {
      const i = w.shoes[s].findIndex((x) => t >= x.t2)
      if (i < 0) return
      w.shoes[s][i] = inHand()
      w.emptyAt[s] = Infinity
      say('borrow', e.x ?? HOME.x, LINE + 0.8)
    } else if (e.e === 'k' && !c.up && c.holder < 0 && t >= c.t1 && c.kicks < MAX_KICKS) {
      const { u, v } = canStop(c.x, c.y, (e.u ?? c.x) - c.x, (e.v ?? c.y) - c.y, 2.4)
      say('kick', c.x, c.y)
      w.can = { ...c, x0: c.x, y0: c.y, x: u, y: v, t0: t, t1: t + CAN_MS, kicks: c.kicks + 1 }
    } else if (e.e === 'b' && c.up && t >= c.upAt + GRACE_MS) {
      w.tags[w.keeper]++
      const pts = this.pay(w.keeper, PTS.tag, t)
      const by = w.keeper
      this.swap(t, s, 'tag', e.id)
      w.fx.push({ id: e.id, t, type: 'tag', s: by, x: clamp(e.x ?? HOME.x, 0, W), y: clamp(e.y ?? HOME.y, 0, H), pts })
    }
  }
}

/** Chỗ đứng đầu lượt */
export function spawnOf(m: Match, w: World, s: number): { x: number; y: number } {
  if (s === w.keeper) return { x: HOME.x + 1.5, y: HOME.y + 1 }
  const rest = m.players.filter((p) => p !== w.keeper)
  return { x: (W * (rest.indexOf(s) + 1)) / (rest.length + 1), y: LINE + 1.4 }
}
