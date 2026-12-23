// Di chuyển và điều khiển nhân vật. Mỗi máy tự chạy nhân vật của mình (máy điều khiển chạy thêm ghế máy và ghế
// mất kết nối), rồi chỉ gửi tin khi đổi hướng hay dừng; máy khác tự đoán đoạn đường ở giữa.
import { BOT_RUN } from '../../lib/pace'
import { angleOf, dirOf, type Pt } from '../tatlon/sim'
import { EXTRA_MS, FLAG, GRACE_MS, H, LIMIT_MS, LINE, LOB_MS, MAX_PASS, POWER, SAYS, W, dist, isHome, spawnOf, type Ev, type Match, type World } from './world'

export { angleOf, type Pt }

/** Tin di chuyển: a = hướng (0..31, -1 đứng yên), v = tốc độ, k = lượt, c = 1 đang vươn tay (nhử) */
export interface MoveMsg {
  x: number
  y: number
  a: number
  v: number
  t: number
  k: number
  c: number
}
export type NewEv = Omit<Ev, 'id'>

export const RUN = 3.9
export const HOLD_RUN = 3.2 // cầm cờ thì chậm hơn và không vọt được, bù lại được chạy trước
const DASH = 2.1
const DASH_MS = 280
export const DASH_WAIT = 3_000
export const CHEER_CUT = 250 // mỗi tiếng hò của đồng đội rút ngắn chờ vọt
export const CHEER_MAX = 6
export const CHEER_GAP = 700
export const REACH = 0.95 // tới gần cờ chừng này là giật được
export const TAG_R = 0.72
/** Bao bột rơi cách chừng này là dính */
export const DUST_R = 0.8
export const DUST_MS = 1_000
const DUST_SLOW = 0.4
export const PASS_R = 6
export const SAY_GAP = 1_000
const FEINT_MS = 340
const FEINT_WAIT = 700
/** Đè phím chạy trước khi quản trò gọi số thì bị khựng chừng này */
export const JAM_MS = 550
const SEND_GAP = 80
const HEARTBEAT = 1_000

/** Người được gọi chạy khắp sân, trừ khu sau vạch của đội bạn */
export function bound(p: Pt, team: number): Pt {
  const lo = team ? LINE + 0.25 : 0.6
  const hi = team ? W - 0.6 : W - LINE - 0.25
  return { x: Math.min(hi, Math.max(lo, p.x)), y: Math.min(H - 0.3, Math.max(1.1, p.y)) }
}

/** Vị trí của người ở máy khác lúc t, đoán từ tin gần nhất */
export function predict(msg: MoveMsg, t: number, team: number): Pt {
  if (msg.a < 0) return { x: msg.x, y: msg.y }
  const d = (Math.min(HEARTBEAT * 1.6, Math.max(0, t - msg.t)) / 1000) * msg.v
  return bound({ x: msg.x + Math.cos(angleOf(msg.a)) * d, y: msg.y + Math.sin(angleOf(msg.a)) * d }, team)
}

export interface Ctx {
  match: Match
  world(): World
  emit(e: NewEv): void
  send(seat: number, m: MoveMsg): void
  pos(seat: number): Pt
  /** Người kia có đang vươn tay không (giật thật hay nhử thì nhìn như nhau) */
  reaching(seat: number): boolean
}

const r2 = (x: number) => Math.round(x * 100) / 100

export class Pilot {
  seat: number
  /** Hệ số tốc độ chạy; máy chơi chạy chậm hơn người một chút */
  pace = 1
  p: Pt
  a = -1
  k: number
  dashUntil = -Infinity
  dashAt = -Infinity
  /** Đang vươn tay tới lúc nào */
  reachUntil = -Infinity
  /** Dính bột tới lúc nào */
  dustUntil = -Infinity
  private bags = new Set<string>()
  private feintAt = -Infinity
  private early = false
  private sent: MoveMsg | null = null
  private last: Partial<Record<Ev['e'], number>> = {}

  constructor(seat: number, p: Pt, k: number) {
    this.seat = seat
    this.p = { ...p }
    this.k = k
  }

  step(ctx: Ctx, t: number, dt: number, want: Pt | null) {
    const w = ctx.world()
    const m = ctx.match
    const team = m.team[this.seat]
    if (w.k !== this.k) {
      this.k = w.k
      this.p = spawnOf(m, this.seat)
      this.a = -1
      this.dashUntil = this.dashAt = this.reachUntil = this.dustUntil = -Infinity
      this.last = { m: this.last.m }
      this.bags.clear()
    }
    const live = t >= w.start && !w.over
    const on = w.on.includes(this.seat)
    if (!live) this.early = !!want
    else if (!want || t >= w.start + JAM_MS) this.early = false
    this.a = live && on && want && !this.early ? dirOf(want.x, want.y) : -1
    const holding = w.holder === this.seat
    for (const b of w.bags) {
      if (t < b.land || this.bags.has(b.id)) continue
      this.bags.add(b.id)
      if (!on || !live || t > b.land + 300 || m.team[b.s] === team || dist(b.x, b.y, this.p.x, this.p.y) > DUST_R) continue
      this.dustUntil = t + DUST_MS
      this.dashUntil = -Infinity
      this.tell(ctx, { e: 'u', x: r2(this.p.x), y: r2(this.p.y) }, t)
    }
    const v = this.pace * (holding ? HOLD_RUN : RUN) * (t < this.dashUntil ? DASH : 1) * (t < this.dustUntil ? DUST_SLOW : 1)
    if (this.a >= 0) this.p = bound({ x: this.p.x + (Math.cos(angleOf(this.a)) * v * dt) / 1000, y: this.p.y + (Math.sin(angleOf(this.a)) * v * dt) / 1000 }, team)
    if (live && holding) {
      const { x, y } = this.p
      if (isHome(team, x)) this.tell(ctx, { e: 'h', x: r2(x), y: r2(y) }, t)
      else if (t >= w.grabAt + GRACE_MS) {
        const o = w.on.find((p) => {
          if (m.team[p] === team) return false
          const q = ctx.pos(p)
          return dist(x, y, q.x, q.y) < TAG_R
        })
        if (o !== undefined) this.tell(ctx, { e: 'b', x: r2(x), y: r2(y), o }, t)
      }
    }
    this.report(ctx, t, v)
  }

  /** Gửi sự kiện, không lặp lại cùng loại quá dày */
  private tell(ctx: Ctx, e: Partial<NewEv> & { e: Ev['e'] }, t: number, gap = 300) {
    if (t - (this.last[e.e] ?? -Infinity) < gap) return false
    this.last[e.e] = t
    ctx.emit({ s: this.seat, t, k: this.k, ...e })
    return true
  }

  /** Lúc nào vọt được lần nữa; đồng đội hò reo thì mau lại sức */
  dashReady(ctx: Ctx, t: number): number {
    const team = ctx.match.team[this.seat]
    const n = ctx.world().cheers.filter((c) => ctx.match.team[c.s] === team && c.t > this.dashAt && c.t <= t).length
    return this.dashAt + DASH_WAIT - Math.min(CHEER_MAX, n) * CHEER_CUT
  }
  canGrab(w: World) {
    return w.holder < 0 && w.on.includes(this.seat) && dist(this.p.x, this.p.y, FLAG.x, FLAG.y) < REACH
  }

  /** Đồng đội đứng gần nhất để chuyền cờ, -1 nếu không chuyền được */
  passTo(ctx: Ctx, t: number): number {
    const w = ctx.world()
    if (w.holder !== this.seat || w.passes >= MAX_PASS || t < w.grabAt + GRACE_MS) return -1
    const d = (p: number) => dist(ctx.pos(p).x, ctx.pos(p).y, this.p.x, this.p.y)
    const near = w.on.filter((p) => p !== this.seat && ctx.match.team[p] === ctx.match.team[this.seat]).sort((a, b) => d(a) - d(b))[0]
    return near !== undefined && d(near) < PASS_R ? near : -1
  }
  /** Chỗ ném bao bột: nhắm người bên kia đang cầm cờ hoặc gần cờ nhất, đón đầu người đang chạy về */
  private aim(ctx: Ctx, t: number): Pt | null {
    const w = ctx.world()
    const m = ctx.match
    const foes = w.on.filter((p) => m.team[p] !== m.team[this.seat])
    const d = (p: number) => (p === w.holder ? -1 : dist(ctx.pos(p).x, ctx.pos(p).y, FLAG.x, FLAG.y))
    const p = foes.sort((a, b) => d(a) - d(b))[0]
    if (p === undefined) return null
    const q = ctx.pos(p)
    const lead = p === w.holder ? ((HOLD_RUN * LOB_MS) / 1000) * (0.6 + ((t * 7) % 100) / 180) * (m.team[p] ? 1 : -1) : 0
    return bound({ x: q.x + lead, y: q.y }, m.team[p])
  }
  say(ctx: Ctx, t: number, i: number) {
    if (t >= 0 && SAYS[i]) this.tell(ctx, { e: 'm', i }, t, SAY_GAP)
  }

  /** Nút chính: gần cờ thì giật, đang cầm cờ thì chuyền, không thì vọt; chưa được gọi thì hò reo, đủ hơi thì ném bột */
  act(ctx: Ctx, t: number): 'grab' | 'pass' | 'dash' | 'cheer' | 'throw' | null {
    const w = ctx.world()
    if (t < w.start || w.over || w.k !== this.k) return null
    if (!w.on.includes(this.seat)) {
      const at = w.power[this.seat] >= POWER ? this.aim(ctx, t) : null
      if (at) return this.tell(ctx, { e: 'r', x: r2(at.x), y: r2(at.y) }, t) ? 'throw' : null
      return this.tell(ctx, { e: 'c' }, t, CHEER_GAP) ? 'cheer' : null
    }
    if (w.holder === this.seat) {
      const o = this.passTo(ctx, t)
      return o >= 0 && this.tell(ctx, { e: 'p', o, x: r2(this.p.x), y: r2(this.p.y) }, t) ? 'pass' : null
    }
    if (this.canGrab(w)) {
      this.reachUntil = t + FEINT_MS
      return this.tell(ctx, { e: 'g' }, t) ? 'grab' : null
    }
    if (t < this.dustUntil || t < this.dashReady(ctx, t)) return null
    this.dashAt = t
    this.dashUntil = t + DASH_MS
    return 'dash'
  }
  /** Nhử: vươn tay y như giật thật */
  feint(ctx: Ctx, t: number): boolean {
    const w = ctx.world()
    if (t < w.start || w.over || w.k !== this.k || w.holder >= 0 || !w.on.includes(this.seat) || t < this.feintAt + FEINT_WAIT) return false
    this.feintAt = t
    this.reachUntil = t + FEINT_MS
    return true
  }

  private report(ctx: Ctx, t: number, v: number) {
    const old = this.sent
    const c = t < this.reachUntil ? 1 : 0
    if (old && old.k === this.k) {
      if (t - old.t < SEND_GAP) return
      const g = predict(old, t, ctx.match.team[this.seat])
      const off = dist(g.x, g.y, this.p.x, this.p.y)
      if (old.a === this.a && old.c === c && off < 0.25 && (this.a < 0 ? off < 0.03 : old.v === r2(v) && t - old.t < HEARTBEAT)) return
    } else if (this.a < 0 && !c) return // chưa rời chỗ thì khỏi báo
    this.sent = { x: r2(this.p.x), y: r2(this.p.y), a: this.a, v: r2(v), t: Math.floor(t), k: this.k, c }
    ctx.send(this.seat, this.sent)
  }
}

// ---------------------------------------------------------------- máy (bot)

/** Máy chơi: phản xạ có độ trễ như người, biết rình, nhử và bị nhử */
export class Brain {
  private rnd: () => number
  private k = -1
  private wake = 0 // phản xạ sau tiếng gọi
  private nerve = 0 // rình tới lúc nào thì liều
  private nextThink = 0
  private nextCheer = 0
  private goal: Pt | null = null
  private seen = -1 // người cầm cờ mà máy đã kịp nhận ra
  private seenAt = 0
  private fooled = -Infinity
  private side = 1
  private talkAt = Infinity
  private talk = 0
  private heard = 0

  constructor(rnd: () => number) {
    this.rnd = rnd
  }

  step(ctx: Ctx, me: Pilot, t: number, dt: number) {
    me.pace = BOT_RUN
    const w = ctx.world()
    if (this.k !== w.k) {
      this.k = w.k
      this.goal = null
      this.seen = -1
      this.wake = -1
      this.side = this.rnd() < 0.5 ? 1 : -1
      this.nextCheer = w.start + 500 + this.rnd() * 1500
    }
    this.chat(ctx, w, me, t)
    const on = w.on.includes(me.seat)
    if (t < w.start || w.over || !on) {
      me.step(ctx, t, dt, null)
      if (!on && t >= this.nextCheer) {
        this.nextCheer = t + 1_400 + this.rnd() * 2_200
        me.act(ctx, t)
      }
      return
    }
    if (this.wake < 0) {
      this.wake = t + 320 + this.rnd() * 430
      this.nerve = t + 1_900 + this.rnd() * 4_500
    }
    if (t >= this.wake && t >= this.nextThink) {
      this.nextThink = t + 150 + this.rnd() * 150
      this.goal = this.think(ctx, w, me, t)
    }
    const g = this.goal
    const far = g ? dist(g.x, g.y, me.p.x, me.p.y) : 0
    me.step(ctx, t, dt, far < 0.12 ? null : { x: g!.x - me.p.x, y: g!.y - me.p.y })
  }

  /** Thắng thua gì cũng nói một câu, ai trêu thì đáp lại */
  private chat(ctx: Ctx, w: World, me: Pilot, t: number) {
    const team = ctx.match.team[me.seat]
    if (this.heard > w.fx.length) this.heard = w.fx.length
    for (; this.heard < w.fx.length; this.heard++) {
      const f = w.fx[this.heard]
      if (f.t > t || t - f.t > 1_500 || f.s === me.seat || f.s < 0) continue
      const foe = ctx.match.team[f.s] !== team
      const odds = f.type === 'say' ? (foe ? 0.14 : 0.03) : f.type === 'home' || f.type === 'tag' ? 0.14 : 0
      if (this.rnd() >= odds) continue
      this.talkAt = t + 500 + this.rnd() * 900
      this.talk = f.type === 'say' ? Math.floor(this.rnd() * 3) : foe ? 4 : 3
    }
    if (t >= this.talkAt) {
      this.talkAt = Infinity
      me.say(ctx, t, this.talk)
    }
  }

  private think(ctx: Ctx, w: World, me: Pilot, t: number): Pt | null {
    const m = ctx.match
    const team = m.team[me.seat]
    const home = team ? 1 : -1 // hướng về vạch nhà
    const foes = w.on.filter((p) => m.team[p] !== team).map((p) => ({ p, q: ctx.pos(p) }))
    if (w.holder !== this.seen) {
      // mắt thấy rồi tay chân mới kịp làm
      if (this.seenAt < t - 5_000 || this.seenAt < w.start) this.seenAt = t + (w.holder === me.seat ? 160 : 260 + this.rnd() * 300)
      if (t < this.seenAt) return this.goal
      this.seen = w.holder
      this.seenAt = 0
    }
    if (this.seen >= 0) {
      if (this.seen === me.seat) {
        const near = foes.sort((a, b) => dist(a.q.x, a.q.y, me.p.x, me.p.y) - dist(b.q.x, b.q.y, me.p.x, me.p.y))[0]
        const d = near ? dist(near.q.x, near.q.y, me.p.x, me.p.y) : 9
        // sắp bị bắt mà đồng đội đang trống thì chuyền
        const pal = d < 1.7 ? me.passTo(ctx, t) : -1
        if (pal >= 0) {
          const q = ctx.pos(pal)
          if (Math.min(...foes.map((f) => dist(f.q.x, f.q.y, q.x, q.y))) > d + 0.4 && this.rnd() < 0.6) me.act(ctx, t)
        }
        // chạy về, lách ra xa người đuổi
        const dodge = near && d < 2.4 ? Math.sign(me.p.y - near.q.y || this.side) * 1.4 : 0
        return { x: me.p.x + home * 3, y: Math.min(H - 0.6, Math.max(1.4, me.p.y + dodge)) }
      }
      // đồng đội cầm cờ: chạy song song về nhà để đón chuyền
      if (m.team[this.seen] === team) return { x: me.p.x + home * 2, y: ctx.pos(this.seen).y > me.p.y ? Math.max(1.6, me.p.y - 0.4) : Math.min(H - 0.6, me.p.y + 0.4) }
      const q = ctx.pos(this.seen)
      const d = dist(q.x, q.y, me.p.x, me.p.y)
      if (d > 0.9 && d < 2.6) me.act(ctx, t)
      // đón đầu về phía vạch của người đó
      return { x: q.x - home * Math.min(1.2, d * 0.45), y: q.y }
    }

    // chưa ai giật: tới gần rồi rình
    const mine = dist(me.p.x, me.p.y, FLAG.x, FLAG.y)
    const theirs = Math.min(9, ...foes.map((f) => dist(f.q.x, f.q.y, FLAG.x, FLAG.y)))
    const free = theirs > mine + 1.1 // bên kia còn xa: cứ thế mà giật
    if (foes.some((f) => ctx.reaching(f.p)) && t > this.fooled + 1_200) {
      // người kia vươn tay: đôi khi tưởng thật mà lao theo
      this.fooled = t
      if (this.rnd() < 0.3 && mine > REACH) me.act(ctx, t)
    }
    const late = t > w.start + LIMIT_MS - 6_000
    if (free || late || t > this.nerve || (theirs > 1.7 && this.rnd() < 0.12)) {
      if (me.canGrab(w)) {
        me.act(ctx, t)
        return this.goal
      }
      return FLAG
    }
    // thấy bao bột sắp rơi trúng chỗ mình thì đôi khi né kịp
    const bag = w.bags.find((b) => m.team[b.s] !== team && b.land > t && b.land - t < 450 && dist(b.x, b.y, me.p.x, me.p.y) < DUST_R)
    if (bag && me.seat % 2 === Math.floor(bag.t) % 2) return { x: me.p.x + home, y: me.p.y + this.side }
    if (mine < 1.9 && this.rnd() < 0.006) me.say(ctx, t, 1 + Math.floor(this.rnd() * 2))
    if (mine < 1.9 && this.rnd() < 0.05) me.feint(ctx, t)
    if (this.rnd() < 0.06) this.side *= -1
    const sway = Math.sin(t / 420 + me.seat) * 0.35
    const wait = t < w.start + EXTRA_MS ? 1.15 : 0.9
    return { x: FLAG.x + home * (wait + sway), y: FLAG.y + this.side * 0.5 + (w.on.length > 2 ? ((me.seat >> 1) % 2 ? 0.8 : -0.8) : 0) }
  }
}
