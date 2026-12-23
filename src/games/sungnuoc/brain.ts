// Máy chơi: nghĩ cách quãng cho giống phản xạ người, ngắm có sai số.
import { bearing, dist, toward, type Pt } from '../../lib/motion'
import { BOT_RUN } from '../../lib/pace'
import { BODY } from './map'
import { RANGE, hiddenFrom, turnTo, type Ctx, type Pilot } from './sim'
import { MAX_BALLOONS, foes, isSafe, isUp, itemAt, type World } from './world'

/** Chỗ cách `to` một khoảng far, về phía `from`; d = khoảng cách giữa hai điểm */
const beside = (to: Pt, from: Pt, d: number, far: number): Pt => ({ x: to.x + ((from.x - to.x) / d) * far, y: to.y + ((from.y - to.y) / d) * far })

export class Brain {
  private rnd: () => number
  private nextThink = 0
  private goal: Pt | null = null
  private prey = -1
  private aim = 0
  private side = 1
  private flip = 0
  private fire = false
  private nextThrow = 4_000
  private roam: Pt | null = null
  private wander = 0
  private phase: number
  private calm: number // càng cao càng nhát
  private jar = false
  private heard = 0 // đã nghe tới việc thứ mấy
  private say: { i: number; t: number } | null = null
  private listened = 0

  constructor(rnd: () => number) {
    this.rnd = rnd
    this.phase = rnd() * 9
    this.calm = 62 + rnd() * 45
  }

  step(ctx: Ctx, me: Pilot, t: number, dt: number, firing: (seat: number) => boolean) {
    const w = ctx.world()
    this.banter(ctx, w, me, t)
    if (!isUp(w, me.seat, t) || w.downs[me.seat] !== me.k) {
      this.prey = -1
      this.goal = this.roam = null
      this.fire = this.jar = false
      me.step(ctx, t, dt, { go: null, aim: null, fire: false }, BOT_RUN)
      return
    }
    if (t >= this.nextThink) {
      this.nextThink = t + 220 + this.rnd() * 200
      this.think(ctx, w, me, t, firing)
    }
    const q = this.prey >= 0 ? ctx.pos(this.prey) : null
    if (q) {
      // xoay súng theo người, tay run nhẹ
      const to = bearing(me.p, q) + 0.17 * Math.sin(t / 370 + this.phase) + 0.09 * Math.sin(t / 139 + this.phase * 2)
      const turn = turnTo(this.aim, to)
      const max = (3 * dt) / 1000
      this.aim += Math.max(-max, Math.min(max, turn))
    }
    let go: Pt | null = null
    if (this.goal && dist(this.goal, me.p) > 0.25) {
      go = toward(me.p, ctx.match.map.nextStep(me.p, this.goal))
      if (Math.hypot(go.x, go.y) < 0.05) go = null
    }
    if (!q && go) this.aim = Math.atan2(go.y, go.x)
    me.step(ctx, t, dt, { go, aim: this.aim, fire: this.fire }, BOT_RUN)
  }

  /** Trêu lại người ta: hạ được ai, bị hạ, hay có người đứng gần thả cảm xúc */
  private banter(ctx: Ctx, w: World, me: Pilot, t: number) {
    const pick = (list: number[], chance: number) => {
      if (!this.say && this.rnd() < chance) this.say = { i: list[Math.floor(this.rnd() * list.length)], t: t + 350 + this.rnd() * 700 }
    }
    this.heard = Math.min(this.heard, w.fx.length)
    for (; this.heard < w.fx.length; this.heard++) {
      const f = w.fx[this.heard]
      if (f.type !== 'soak' || t - f.t > 1_000) continue
      if (f.s === me.seat) pick([0, 1, 4], 0.45)
      else if (f.to === me.seat) pick([2, 2, 3], 0.45)
    }
    for (const p of ctx.match.players) {
      const q = w.mood[p]
      if (p === me.seat || q.t <= this.listened || t - q.t > 600) continue
      this.listened = q.t
      if (dist(ctx.pos(p), me.p) < 7) pick(foes(ctx.match, p, me.seat) ? [0, 1, 4] : [5], 0.3)
    }
    if (this.say && t >= this.say.t) {
      me.cheer(ctx, t, this.say.i)
      this.say = null
    }
  }

  private think(ctx: Ctx, w: World, me: Pilot, t: number, firing: (seat: number) => boolean) {
    const m = ctx.match
    const { map } = m
    this.fire = false
    // người thấy được gần nhất, ưu tiên người đội vương miện
    let best = Infinity
    this.prey = -1
    for (const p of m.players) {
      if (!foes(m, me.seat, p) || !isUp(w, p, t)) continue
      const q = ctx.pos(p)
      if (hiddenFrom(map, me.p, q, firing(p))) continue
      const d = dist(me.p, q) - (p === w.crown ? 2 : 0) - (p === w.grudge[me.seat] ? 2 : 0) + (isSafe(w, p, t) ? 5 : 0)
      if (d < best) [best, this.prey] = [d, p]
    }
    const q = this.prey >= 0 ? ctx.pos(this.prey) : null
    const far = q ? dist(me.p, q) : Infinity
    const sees = !!q && map.clear(me.p, q, 0, true)
    if (far > 9) this.prey = -1

    // hết nước thì về lu; đang múc thì múc cho gần đầy trừ khi bị áp sát
    if (me.water < 14) this.jar = true
    else if (me.water > 88 || (me.water > 45 && far < 3.5)) this.jar = false
    if (this.jar) {
      const near = [...map.taps].sort((a, b) => map.pathLen(me.p, a) - map.pathLen(me.p, b) + (q ? (dist(b, q) - dist(a, q)) * 0.6 : 0))
      const j = near[0]
      const d = Math.max(0.01, dist(j, me.p))
      const stand = j.r + BODY + 0.25
      this.goal = d < stand + 0.2 ? null : d < 3 ? beside(j, me.p, d, stand) : j
      return
    }
    // ném bóng khi có người trong tầm, kể cả sau tường
    if (q && w.balloons[me.seat] && t >= this.nextThrow && far > 1.8 && far < 6.2 && !isSafe(w, this.prey, t)) {
      this.nextThrow = t + 3_500 + this.rnd() * 5_000
      const off = () => (this.rnd() + this.rnd() - 1) * 1.5
      if (this.rnd() < 0.7) me.throwAt(ctx, t, { x: q.x + off(), y: q.y + off() })
    }
    // ướt quá thì lánh đi cho khô
    if (q && me.wet > this.calm && far < 6.5) {
      const away = [...map.taps, ...map.spots].sort((a, b) => dist(b, q) - dist(b, me.p) * 0.6 - (dist(a, q) - dist(a, me.p) * 0.6))
      this.goal = away[0]
      this.fire = sees && far < RANGE - 1 && this.rnd() < 0.5
      return
    }
    const item = map.spots.map((p, i) => ({ p, i, d: dist(p, me.p) }))
      .filter(({ i, d }) => {
        const k = itemAt(m, w, i, t)
        return k && d < (q ? 3 : 8) && (k !== 'balloon' || w.balloons[me.seat] < MAX_BALLOONS)
      })
      .sort((a, b) => a.d - b.d)[0]
    if (q && sees && far < RANGE + 0.3) {
      this.fire = !isSafe(w, this.prey, t) && Math.abs(turnTo(this.aim, bearing(me.p, q))) < 0.45
      // vừa bắn vừa lượn quanh
      if (t > this.flip) {
        this.flip = t + 700 + this.rnd() * 1_300
        this.side = this.rnd() < 0.5 ? -1 : 1
      }
      const a = bearing(q, me.p) + this.side * 0.55
      this.goal = item ? item.p : { x: q.x + Math.cos(a) * 3.3, y: q.y + Math.sin(a) * 3.3 }
      return
    }
    if (item) this.goal = item.p
    else if (q && far < 9) this.goal = q
    else {
      if (!this.roam || dist(this.roam, me.p) < 1 || t > this.wander) {
        // nhìn bản đồ nhỏ rồi mò tới gần người khác, thỉnh thoảng đi lang thang
        const prey = m.players.filter((p) => foes(m, me.seat, p) && isUp(w, p, t)).map((p) => ctx.pos(p)).sort((a, b) => dist(a, me.p) - dist(b, me.p))[0]
        this.wander = t + 2_500
        this.roam = prey && this.rnd() < 0.75 ? prey : map.spots[Math.floor(this.rnd() * map.spots.length)]
      }
      this.goal = this.roam
    }
  }
}
