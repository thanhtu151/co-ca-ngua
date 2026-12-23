// Di chuyển và điều khiển nhân vật. Mỗi máy tự chạy nhân vật của mình (máy điều khiển chạy thêm ghế máy và ghế
// mất kết nối), rồi chỉ gửi tin khi đổi hướng hay dừng; máy khác tự đoán đoạn đường ở giữa.
import { BOT_RUN } from '../../lib/pace'
import { BORROW_MS, GRACE_MS, H, HOME, LINE, MAX_KICKS, MAX_THROW, MIN_THROW, SETUP_MS, SKID, W, canPos, canStop, dist, handOf, spawnOf, type Ev, type Match, type World } from './world'

/** Tin di chuyển: a = hướng (0..31, -1 đứng yên), v = tốc độ, k = lượt canh, c = 1 đang ngắm */
export interface MoveMsg {
  x: number
  y: number
  a: number
  v: number
  t: number
  k: number
  c: number
}
export interface Pt {
  x: number
  y: number
}
export type NewEv = Omit<Ev, 'id'>

export const DIRS = 32
const TURN = (Math.PI * 2) / DIRS
export const angleOf = (a: number) => a * TURN
export const dirOf = (x: number, y: number) => ((Math.round(Math.atan2(y, x) / TURN) % DIRS) + DIRS) % DIRS

export const RUN = 4.1
export const KEEPER_RUN = 4.65
const CARRY = 0.85
const DASH = 2.2
const DASH_MS = 280
export const DASH_WAIT = 2_600
export const REACH = 0.62 // chạm dép, chạm lon
export const TAG_R = 0.82
const SEND_GAP = 80
const HEARTBEAT = 1_000

export function bound(p: Pt, keeper: boolean): Pt {
  return { x: Math.min(W - 0.5, Math.max(0.5, p.x)), y: Math.min(keeper ? LINE - 0.4 : H - 0.55, Math.max(0.75, p.y)) }
}

/** Vị trí của người ở máy khác lúc t, đoán từ tin gần nhất */
export function predict(msg: MoveMsg, t: number, keeper: boolean): Pt {
  if (msg.a < 0) return { x: msg.x, y: msg.y }
  const d = (Math.min(HEARTBEAT * 1.6, Math.max(0, t - msg.t)) / 1000) * msg.v
  return bound({ x: msg.x + Math.cos(angleOf(msg.a)) * d, y: msg.y + Math.sin(angleOf(msg.a)) * d }, keeper)
}

/** Dấu ngắm sau khi giữ nút ms: lực lên xuống đều, tay hơi đung đưa */
export function aimAt(ms: number, phase: number): { far: number; sway: number } {
  const p = 1 - Math.abs(((ms / 950) % 2) - 1)
  return { far: MIN_THROW + p * (MAX_THROW - MIN_THROW), sway: 0.15 * Math.sin(ms / 330 + phase) }
}

export interface Ctx {
  match: Match
  world(): World
  emit(e: NewEv): void
  send(seat: number, m: MoveMsg): void
  pos(seat: number): Pt
}

const r2 = (x: number) => Math.round(x * 100) / 100

export class Pilot {
  seat: number
  /** Hệ số tốc độ chạy; máy chơi chạy chậm hơn người một chút */
  pace = 1
  p: Pt
  a = -1
  k: number
  /** Lúc bắt đầu ngắm, -1 = không ngắm */
  charge = -1
  phase = 0
  /** Hướng ngắm (rad) */
  aim = -Math.PI / 2
  dashUntil = -Infinity
  dashReady = 0
  /** Lúc bắt đầu cúi dựng lon, -1 = chưa */
  setting = -1
  private sent: MoveMsg | null = null
  private last: Partial<Record<Ev['e'], number>> = {}

  constructor(seat: number, p: Pt, k: number) {
    this.seat = seat
    this.p = { ...p }
    this.k = k
  }

  step(ctx: Ctx, t: number, dt: number, want: Pt | null) {
    let w = ctx.world()
    if (w.k !== this.k) {
      this.k = w.k
      this.p = spawnOf(ctx.match, w, this.seat)
      this.charge = -1
      this.a = -1
      this.dashUntil = -Infinity
      this.dashReady = 0
    }
    const live = t >= w.start && t < ctx.match.dur
    const keeper = w.keeper === this.seat
    if (this.charge >= 0 && !this.canThrow(w, t)) this.charge = -1
    this.a = live && want && this.charge < 0 ? dirOf(want.x, want.y) : -1
    const v = this.speed(w, t)
    if (this.a >= 0) this.p = bound({ x: this.p.x + (Math.cos(angleOf(this.a)) * v * dt) / 1000, y: this.p.y + (Math.sin(angleOf(this.a)) * v * dt) / 1000 }, keeper)
    if (live) {
      const { x, y } = this.p
      const c = w.can
      const cp = canPos(c, t)
      const atCan = !c.up && c.holder < 0 && !cp.flying && dist(x, y, c.x, c.y) < REACH + 0.1
      if (keeper) {
        if (atCan) this.tell(ctx, { e: 'l' }, t)
        if (c.holder !== this.seat || dist(x, y, HOME.x, HOME.y) > 0.7) this.setting = -1
        else if (this.setting < 0) this.setting = t
        else if (t - this.setting >= SETUP_MS) this.tell(ctx, { e: 'd' }, t)
      } else {
        w.shoes[this.seat].forEach((h, i) => {
          if (h.out && t >= h.t2 && dist(x, y, h.x, h.y) < REACH) this.tell(ctx, { e: 'n', i }, t)
        })
        w = ctx.world()
        if (atCan && c.kicks < MAX_KICKS && this.a >= 0) {
          const to = canStop(c.x, c.y, Math.cos(angleOf(this.a)), Math.sin(angleOf(this.a)), 2.4)
          this.tell(ctx, { e: 'k', u: r2(to.u), v: r2(to.v) }, t, 900)
        }
        if (y >= LINE) {
          if (w.loot[this.seat]) this.tell(ctx, { e: 's', x: r2(x) }, t)
          else if (!handOf(w, this.seat) && t >= w.emptyAt[this.seat] + BORROW_MS) this.tell(ctx, { e: 'm', x: r2(x) }, t)
        } else if (w.can.up && t >= w.can.upAt + GRACE_MS) {
          const q = ctx.pos(w.keeper)
          if (dist(x, y, q.x, q.y) < TAG_R) this.tell(ctx, { e: 'b', x: r2(x), y: r2(y) }, t)
        }
      }
    }
    this.report(ctx, t, v)
  }

  private speed(w: World, t: number) {
    const base = this.pace * (w.keeper === this.seat ? KEEPER_RUN * (w.can.holder === this.seat ? CARRY : 1) : RUN)
    return t < this.dashUntil ? base * DASH : base
  }

  /** Gửi sự kiện, không lặp lại cùng loại quá dày */
  private tell(ctx: Ctx, e: Partial<NewEv> & { e: Ev['e'] }, t: number, gap = 120) {
    if (t - (this.last[e.e] ?? -Infinity) < gap && e.e !== 'n') return
    this.last[e.e] = t
    ctx.emit({ s: this.seat, t, k: this.k, ...e })
  }

  canThrow(w: World, t: number) {
    return t >= w.start && w.k === this.k && w.keeper !== this.seat && this.p.y >= LINE && handOf(w, this.seat) > 0
  }

  /** Bắt đầu ngắm; trả false nếu lúc này không ném được */
  hold(w: World, t: number, rnd: () => number): boolean {
    if (this.charge >= 0 || !this.canThrow(w, t)) return false
    this.charge = t
    this.phase = rnd() * Math.PI * 2
    this.aim = Math.atan2(HOME.y - this.p.y, HOME.x - this.p.x)
    return true
  }

  /** Chỗ dép sẽ rơi nếu thả tay lúc t */
  mark(t: number): { u: number; v: number; ang: number; far: number } {
    const { far, sway } = aimAt(Math.max(0, t - this.charge), this.phase)
    const ang = this.aim + sway
    return { u: this.p.x + Math.cos(ang) * far, v: this.p.y + Math.sin(ang) * far, ang, far }
  }

  release(ctx: Ctx, t: number) {
    if (this.charge < 0) return
    const m = this.mark(t)
    this.charge = -1
    this.fling(ctx, t, m.u, m.v)
  }

  fling(ctx: Ctx, t: number, u: number, v: number) {
    const w = ctx.world()
    if (!this.canThrow(w, t)) return
    ctx.emit({ s: this.seat, t, k: this.k, e: 'q', i: w.shoes[this.seat].findIndex((h) => !h.out), x: r2(this.p.x), y: r2(this.p.y), u: r2(u), v: r2(v) })
  }

  dash(w: World, t: number): boolean {
    if (t < this.dashReady || t < w.start || this.charge >= 0) return false
    this.dashUntil = t + DASH_MS
    this.dashReady = t + DASH_WAIT
    return true
  }

  private report(ctx: Ctx, t: number, v: number) {
    const old = this.sent
    const c = this.charge >= 0 ? 1 : 0
    if (old && old.k === this.k) {
      if (t - old.t < SEND_GAP) return
      const g = predict(old, t, ctx.world().keeper === this.seat)
      const off = dist(g.x, g.y, this.p.x, this.p.y)
      if (old.a === this.a && old.c === c && off < 0.25 && (this.a < 0 ? off < 0.03 : old.v === r2(v) && t - old.t < HEARTBEAT)) return
    }
    this.sent = { x: r2(this.p.x), y: r2(this.p.y), a: this.a, v: r2(v), t: Math.floor(t), k: this.k, c }
    ctx.send(this.seat, this.sent)
  }
}

// ---------------------------------------------------------------- máy (bot)

/** Máy chơi: nghĩ cách quãng cho giống phản xạ người, ngắm có sai số */
export class Brain {
  private rnd: () => number
  private nextThink = 0
  private goal: Pt | null = null
  private throwAt = -1
  private letGo = 0
  private spot = -1
  private brave: number
  private k = -1

  constructor(rnd: () => number) {
    this.rnd = rnd
    this.brave = 0.6 + rnd() * 1.2
  }

  step(ctx: Ctx, me: Pilot, t: number, dt: number) {
    me.pace = BOT_RUN
    const w = ctx.world()
    if (this.k !== w.k) {
      this.k = w.k
      this.goal = null
      this.throwAt = -1
      this.spot = -1
      this.nextThink = w.start + 500 + this.rnd() * 900
      me.charge = -1
    }
    if (me.charge >= 0) {
      me.step(ctx, t, dt, null)
      if (me.charge >= 0 && t >= this.letGo) {
        me.charge = -1
        // sai số gần với người chơi tầm trung
        const d = dist(me.p.x, me.p.y, HOME.x, HOME.y)
        const n = () => this.rnd() + this.rnd() + this.rnd() - 1.5
        const ang = Math.atan2(HOME.y - me.p.y, HOME.x - me.p.x) + n() * 0.24
        const far = Math.min(MAX_THROW, Math.max(MIN_THROW, d - SKID * 0.2 + n() * 2.6))
        me.fling(ctx, t, me.p.x + Math.cos(ang) * far, me.p.y + Math.sin(ang) * far)
        this.throwAt = -1
        this.spot = -1
        this.goal = null
        this.nextThink = t + 500 + this.rnd() * 700
      }
      return
    }
    if (t >= this.nextThink && t >= w.start) {
      this.nextThink = t + 190 + this.rnd() * 180
      this.goal = w.keeper === me.seat ? this.keep(ctx, w, me, t) : this.play(ctx, w, me, t)
    }
    const g = this.goal
    const near = !g || dist(g.x, g.y, me.p.x, me.p.y) < 0.12
    me.step(ctx, t, dt, near ? null : { x: g!.x - me.p.x, y: g!.y - me.p.y })
  }

  private keep(ctx: Ctx, w: World, me: Pilot, t: number): Pt | null {
    const c = w.can
    if (!c.up) {
      const to = c.holder === me.seat ? HOME : { x: c.x, y: c.y }
      if (c.holder !== me.seat && dist(to.x, to.y, me.p.x, me.p.y) > 2.2) me.dash(w, t)
      return to
    }
    // ai đang ở ngoài vạch thì đuổi, ưu tiên người gần và còn xa vạch
    let best: Pt | null = null
    let top = Infinity
    for (const p of ctx.match.players) {
      if (p === me.seat) continue
      const q = ctx.pos(p)
      if (q.y >= LINE - 0.1) continue
      const d = dist(q.x, q.y, me.p.x, me.p.y) - (LINE - q.y) * 0.5
      if (d < top) {
        top = d
        best = { x: q.x, y: Math.min(LINE - 0.4, q.y + 0.35) }
      }
    }
    if (best) {
      const d = dist(best.x, best.y, me.p.x, me.p.y)
      if (d > 0.9 && d < 2.8 && this.rnd() < 0.5) me.dash(w, t)
      return best
    }
    // chưa ai lên: đứng chắn giữa vạch và chiếc dép gần vạch nhất
    const out = ctx.match.players.flatMap((p) => (p === me.seat ? [] : w.shoes[p].filter((h) => h.out && h.y < LINE)))
    if (!out.length) return { x: HOME.x + Math.sin(t / 900) * 2, y: HOME.y + 2 }
    const x = out.reduce((a, h) => a + h.x, 0) / out.length
    return { x: x + Math.sin(t / 700), y: Math.min(LINE - 1.2, Math.max(...out.map((h) => h.y)) + 0.8) }
  }

  private play(ctx: Ctx, w: World, me: Pilot, t: number): Pt | null {
    const c = w.can
    const q = ctx.pos(w.keeper)
    const home = { x: me.p.x, y: LINE + 0.7 }
    const outside = me.p.y < LINE
    // còn bao lâu (giây) thì lon được dựng lại
    const calm = c.up ? 0 : (c.holder >= 0 ? dist(q.x, q.y, HOME.x, HOME.y) : dist(q.x, q.y, c.x, c.y) + dist(c.x, c.y, HOME.x, HOME.y)) / (KEEPER_RUN * 0.9) + SETUP_MS / 1000
    // lon nằm không, mình tới trước được thì sút cho xa
    const kick = !c.up && c.holder < 0 && c.kicks < MAX_KICKS && this.brave > 0.5 && dist(me.p.x, me.p.y, c.x, c.y) < dist(q.x, q.y, c.x, c.y)
    const mine = w.shoes[me.seat].filter((h) => h.out)
    const cost = (h: Pt) => (dist(me.p.x, me.p.y, h.x, h.y) + Math.max(0, LINE - h.y)) / (RUN * BOT_RUN)
    const get = [...mine].sort((a, b) => cost(a) - cost(b))[0]
    if (kick) return { x: c.x, y: c.y - 0.3 }
    if (outside) {
      const chased = calm < 0.6 && dist(q.x, q.y, me.p.x, me.p.y) < 3
      if (chased) me.dash(w, t)
      if (get && t >= get.t1 && (cost(get) < calm + this.brave || (!chased && dist(q.x, q.y, get.x, get.y) > dist(me.p.x, me.p.y, get.x, get.y) + 1.5 - this.brave))) return get
      return home
    }
    if (get && t >= get.t1) {
      if (get.y >= LINE) return get
      if (!c.up && cost(get) < calm + this.brave) return get
      // lén nhặt khi người canh ở xa
      if (c.up && !handOf(w, me.seat) && dist(q.x, q.y, get.x, get.y) > 3.2 - this.brave && this.rnd() < 0.18 + this.brave * 0.45) return get
    }
    if (handOf(w, me.seat) && c.up) {
      if (this.throwAt < 0) this.throwAt = t + 1_200 + this.rnd() * 3_200
      if (this.spot < 0) this.spot = 2 + this.rnd() * (W - 4)
      if (t >= this.throwAt && me.hold(w, t, this.rnd)) {
        this.letGo = t + 550 + this.rnd() * 900
        return null
      }
      return { x: this.spot, y: LINE + 0.6 + (me.seat % 3) * 0.4 }
    }
    // chờ thời: nhích dần tới chỗ thẳng với dép
    return get ? { x: get.x, y: LINE + 0.45 } : home
  }
}
