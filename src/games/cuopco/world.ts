// "Cướp Cờ": sân chơi là hàm thuần của (trận, nhật ký sự kiện, thời điểm), cùng cách làm với Tạt Lon.
//
// Mỗi máy chỉ gửi vài sự kiện nhỏ (giật cờ, về vạch, bị chạm, hò reo). Quản trò gọi số nào, lúc nào, điểm số
// đều suy ra được từ hạt giống của trận, nên sự kiện tới trễ hay sai thứ tự thì mọi máy vẫn ra cùng một sân.
// Mọi mốc thời gian là ms tính từ lúc trận bắt đầu.

export const W = 14
export const H = 9
export const SEATS = 8
/** Vạch của đội trái; đội phải đối xứng */
export const LINE = 1.9
export const FLAG = { x: W / 2, y: 4.7 }

export const SHOW_MS = 1_900 // khoe kết quả lượt trước
export const HUSH_MS = 700 // quản trò hô "Số…" rồi ngưng ít nhất chừng này
export const HUSH_VAR_MS = 1_700 // …cộng thêm tới chừng này, không ai đoán được
export const EXTRA_MS = 8_000 // rình nhau lâu quá thì gọi thêm một số
export const LIMIT_MS = 18_000 // hết lượt, không ai có điểm
export const GRACE_MS = 260 // vừa giật cờ thì chưa bắt được ngay
export const DOUBLE_CHANCE = 0.4
export const MAX_PASS = 2 // mỗi lượt chuyền cờ tối đa chừng này lần
export const POWER = 4 // hò reo đủ chừng này tiếng thì được ném một bao bột
export const LOB_MS = 850 // bao bột bay bao lâu
/** Câu trêu nhau, dùng được mọi lúc */
export const SAYS = ['Lêu lêu! 😜', 'Sợ à? 😏', 'Giật đi! 👉', 'Hay lắm! 👏', 'Huhu 😭']

export interface Ev {
  id: string
  s: number // ghế
  t: number
  k: number // lượt gọi thứ mấy
  /** g giật cờ, h đem cờ về vạch, b đang cầm cờ thì bị chạm, c hò reo, r ném bao bột, u dính bột, p chuyền cờ, m nói */
  e: 'g' | 'h' | 'b' | 'c' | 'r' | 'u' | 'p' | 'm'
  x?: number
  y?: number
  o?: number // b: ai chạm, p: chuyền cho ai
  i?: number // m: câu nào
}

export interface Fx {
  id: string
  t: number
  type: 'call' | 'extra' | 'grab' | 'home' | 'tag' | 'time' | 'cheer' | 'throw' | 'splat' | 'dusty' | 'pass' | 'say'
  s: number
  x: number
  y: number
  i?: number // say: câu nào
}

/** Bao bột đang bay tới (x, y), rơi lúc land */
export interface Bag {
  id: string
  s: number
  t: number
  land: number
  x: number
  y: number
}

export interface World {
  k: number
  nums: number[] // các số đang được gọi (1, 2…)
  on: number[] // ghế được gọi
  hush: number // lúc quản trò bắt đầu hô "Số…"
  start: number // lúc gọi số, được chạy
  extraAt: number // lúc gọi thêm số, Infinity = không gọi thêm
  extra: number // số sẽ gọi thêm
  holder: number
  grabAt: number // lúc giật hoặc nhận cờ
  from: number // ai vừa chuyền cờ, -1 = tự giật
  passes: number
  bags: Bag[] // bao bột ném trong lượt này
  power: number[] // đã hò được mấy tiếng, giữ qua các lượt
  cheers: { s: number; t: number }[] // tiếng hò reo trong lượt này
  score: [number, number]
  flags: number[]
  tags: number[]
  called: number[] // số lần mỗi số được gọi
  last: { type: 'home' | 'tag' | 'time'; team: number; s: number } | null
  over: boolean
  overAt: number
  fx: Fx[]
}

export interface Match {
  players: number[]
  team: number[] // [8] 0 = đỏ (trái), 1 = xanh (phải), -1 = không chơi
  need: number
  seed: number
}

export const maxRounds = (need: number) => need * 4
export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by)
export const mates = (m: Match, team: number) => m.players.filter((p) => m.team[p] === team).sort((a, b) => a - b)
export const numbers = (m: Match) => Math.max(mates(m, 0).length, mates(m, 1).length)
/** Số n (từ 1) của mỗi đội là ai; đội ít người thì một người giữ nhiều số */
export const seatsOf = (m: Match, n: number): number[] => [0, 1].flatMap((t) => { const a = mates(m, t); return a.length ? [a[(n - 1) % a.length]] : [] })
export const numbersOf = (m: Match, s: number): number[] => Array.from({ length: numbers(m) }, (_, i) => i + 1).filter((n) => seatsOf(m, n).includes(s))

/** Chỗ đứng sau vạch */
export function spawnOf(m: Match, s: number): { x: number; y: number } {
  const a = mates(m, m.team[s])
  const i = a.indexOf(s)
  const gap = Math.min(3, 6.5 / Math.max(1, a.length - 1))
  return { x: m.team[s] ? W - LINE + 0.85 : LINE - 0.85, y: 5.15 + (i - (a.length - 1) / 2) * gap }
}
export const isHome = (team: number, x: number) => (team ? x >= W - LINE : x <= LINE)

/** Số ngẫu nhiên [0, 1) cố định theo trận, lượt và công dụng */
function pick(seed: number, k: number, use: number): number {
  let a = (seed ^ Math.imul(k + 1, 0x9e3779b1) ^ Math.imul(use + 1, 0x85ebca6b)) | 0
  a = Math.imul(a ^ (a >>> 15), 0x2c1b3c6d)
  a = Math.imul(a ^ (a >>> 12), 0x297a2d39)
  return ((a ^ (a >>> 15)) >>> 0) / 4294967296
}

export class Sim {
  readonly m: Match
  private evs: Ev[] = []
  private w!: World
  private done = -Infinity
  private next = 0

  constructor(m: Match) {
    this.m = m
    this.reset()
  }

  private reset() {
    const z = () => Array(SEATS).fill(0) as number[]
    this.w = {
      k: -1, nums: [], on: [], hush: 0, start: 0, extraAt: Infinity, extra: 0, holder: -1, grabAt: 0, from: -1, passes: 0, bags: [], power: z(), cheers: [],
      score: [0, 0], flags: z(), tags: z(), called: Array(numbers(this.m) + 1).fill(0), last: null, over: false, overAt: Infinity, fx: [],
    }
    this.deal(0)
    this.done = -Infinity
    this.next = 0
  }

  /** Chọn số cho lượt kế: ngẫu nhiên nhưng nghiêng về số ít được gọi */
  private deal(from: number) {
    const { w, m } = this
    const k = ++w.k
    const all = w.called.map((_, i) => i).slice(1)
    const least = Math.min(...all.map((n) => w.called[n]))
    const bag = all.flatMap((n) => (w.called[n] === least ? [n, n, n] : [n]))
    const one = bag[Math.floor(pick(m.seed, k, 0) * bag.length)] ?? 1
    const on = seatsOf(m, one)
    // số thứ hai phải là hai người khác hẳn, để hai bên luôn bằng quân
    const more = all.filter((n) => seatsOf(m, n).every((s) => !on.includes(s)))
    const two = more[Math.floor(pick(m.seed, k, 1) * more.length)] ?? 0
    const both = !!two && k >= 2 && pick(m.seed, k, 2) < DOUBLE_CHANCE
    w.nums = both ? [one, two].sort((a, b) => a - b) : [one]
    for (const n of w.nums) w.called[n]++
    w.on = w.nums.flatMap((n) => seatsOf(m, n))
    w.hush = from
    w.start = Math.round(from + HUSH_MS + pick(m.seed, k, 3) * HUSH_VAR_MS)
    w.extra = both ? 0 : two
    w.extraAt = w.extra ? w.start + EXTRA_MS : Infinity
    w.holder = w.from = -1
    w.passes = 0
    w.bags = []
    w.cheers = []
    w.fx.push({ id: 'c' + k, t: w.start, type: 'call', s: -1, x: FLAG.x, y: 1 })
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
    const w = this.w
    for (;;) {
      const e = this.evs[this.next]
      const limit = w.over ? Infinity : w.start + LIMIT_MS
      const extra = w.over ? Infinity : w.extraAt
      const at = Math.min(e ? e.t : Infinity, limit, extra)
      if (at > t || at === Infinity) break
      if (extra === at) this.more(at)
      else if (limit === at) this.finish(at, 'time', -1, -1, 'l' + w.k, FLAG.x, FLAG.y)
      else {
        this.next++
        this.apply(e)
      }
    }
    this.done = Math.max(this.done, t)
    return w
  }

  private more(t: number) {
    const w = this.w
    w.extraAt = Infinity
    if (w.holder >= 0) return
    w.nums = [...w.nums, w.extra]
    w.called[w.extra]++
    w.on = [...w.on, ...seatsOf(this.m, w.extra)]
    w.fx.push({ id: 'x' + w.k, t, type: 'extra', s: -1, x: FLAG.x, y: 1 })
  }

  private finish(t: number, type: 'home' | 'tag' | 'time', team: number, s: number, id: string, x: number, y: number) {
    const w = this.w
    w.last = { type, team, s }
    if (team >= 0) w.score[team]++
    if (type === 'home') w.flags[s]++
    if (type === 'tag') w.tags[s]++
    w.fx.push({ id, t, type, s, x, y })
    if (Math.max(...w.score) >= this.m.need || w.k + 1 >= maxRounds(this.m.need)) {
      w.over = true
      w.overAt = t
      w.holder = -1
    } else this.deal(Math.ceil(t) + SHOW_MS)
  }

  private apply(e: Ev) {
    const { w, m } = this
    const { s, t } = e
    if (!m.players.includes(s)) return
    if (e.e === 'm') {
      if (SAYS[e.i ?? -1]) w.fx.push({ id: e.id, t, type: 'say', s, x: 0, y: 0, i: e.i })
      return
    }
    // tin của lượt khác tới trễ thì bỏ
    if (w.over || e.k !== w.k || t < w.start) return
    const x = Math.min(W, Math.max(0, e.x ?? FLAG.x))
    const y = Math.min(H, Math.max(0, e.y ?? FLAG.y))
    const on = w.on.includes(s)
    if (e.e === 'c') {
      if (on) return
      w.cheers.push({ s, t })
      w.power[s] = Math.min(POWER, w.power[s] + 1)
      w.fx.push({ id: e.id, t, type: 'cheer', s, x: 0, y: 0 })
    } else if (e.e === 'r') {
      if (on || w.power[s] < POWER) return
      w.power[s] = 0
      const land = t + LOB_MS
      w.bags.push({ id: e.id, s, t, land, x, y })
      w.fx.push({ id: e.id, t, type: 'throw', s, x, y }, { id: e.id + 'p', t: land, type: 'splat', s, x, y })
    } else if (e.e === 'u') w.fx.push({ id: e.id, t, type: 'dusty', s, x, y })
    else if (e.e === 'p' && w.holder === s && t >= w.grabAt + GRACE_MS && w.passes < MAX_PASS) {
      const o = e.o ?? -1
      if (o === s || !w.on.includes(o) || m.team[o] !== m.team[s]) return
      w.holder = o
      w.from = s
      w.grabAt = t
      w.passes++
      w.fx.push({ id: e.id, t, type: 'pass', s, x, y })
    } else if (e.e === 'g' && on && w.holder < 0) {
      w.holder = s
      w.grabAt = t
      w.fx.push({ id: e.id, t, type: 'grab', s, x: FLAG.x, y: FLAG.y })
    } else if (e.e === 'h' && w.holder === s) this.finish(t, 'home', m.team[s], s, e.id, x, y)
    else if (e.e === 'b' && w.holder === s && t >= w.grabAt + GRACE_MS) {
      const o = e.o ?? -1
      if (w.on.includes(o) && m.team[o] === 1 - m.team[s]) this.finish(t, 'tag', m.team[o], o, e.id, x, y)
    }
  }
}
