// Di chuyển và điều khiển nhân vật. Mỗi máy tự chạy nhân vật của mình (máy điều khiển chạy thêm ghế máy và ghế
// mất kết nối), rồi chỉ gửi tin khi đổi hướng, đổi dáng hay dừng; máy khác tự đoán đoạn đường ở giữa.
import { BOT_RUN } from '../../lib/pace'
import { NEAR, Paths, TRUNK, dist, r2, sees, settle, type Pt, type VMap } from './map'
import { MOTES, MOTE_WAIT, RATTLE_WAIT, TAUNTS, TAUNT_WAIT, TOMATO_WAIT, giggleAt, hidersOf, limitOf, openAt, stageOf, type Ev, type Match, type World } from './world'

/** Tin di chuyển: a = hướng (0..31, -1 đứng yên), v = tốc độ, k = lượt tìm, c = dáng đang giả (0 = người) */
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

export const DIRS = 32
const TURN = (Math.PI * 2) / DIRS
export const angleOf = (a: number) => a * TURN
export const dirOf = (x: number, y: number) => ((Math.round(Math.atan2(y, x) / TURN) % DIRS) + DIRS) % DIRS

export const RUN = 3.6
export const SEEKER_RUN = 4.6
const SHUFFLE = 1.1 // đang giả làm đồ vật thì chỉ nhích từng chút
const FLY = 5.5
const DASH = 2.1
const DASH_MS = 280
export const DASH_WAIT = 3_200
/** Người tìm nhìn xa chừng này */
export const EYES = 5.8
/** Người tìm nghe được tiếng chân chạy (không giả dạng) trong tầm này, dù bị nhà che */
export const EARS = 9
/** Đom đóm ném cà chua khi ở gần người tìm chừng này */
export const THROW_R = 3
export const POINT_R = 1.5 // với tay chỉ mặt
const HOME_R = TRUNK + 0.65
const NOTICE_MS = 300 // thấy người đang chạy bao lâu thì nhận ra
const SEND_GAP = 80
const HEARTBEAT = 1_000

/** Người đã về gốc hoặc bị bắt thì thành đom đóm bay tự do */
export const isFly = (w: World, s: number) => s !== w.seeker && (w.status[s] === 'safe' || w.status[s] === 'caught')
const inYard = (p: Pt): Pt => ({ x: Math.min(23.7, Math.max(0.3, p.x)), y: Math.min(17.7, Math.max(0.8, p.y)) })

/** Đi tiếp ms theo hướng a; chia bước nhỏ để trượt dọc tường giống hệt máy của người đó */
function walk(map: VMap, p: Pt, a: number, v: number, ms: number, fly: boolean): Pt {
  const dx = Math.cos(angleOf(a))
  const dy = Math.sin(angleOf(a))
  if (fly) return inYard({ x: p.x + (dx * v * ms) / 1000, y: p.y + (dy * v * ms) / 1000 })
  let q = p
  for (let left = ms; left > 0; left -= 50) {
    const d = (v * Math.min(50, left)) / 1000
    q = settle(map, { x: q.x + dx * d, y: q.y + dy * d })
  }
  return q
}

/** Vị trí của người ở máy khác lúc t, đoán từ tin gần nhất */
export function predict(map: VMap, msg: MoveMsg, t: number, fly: boolean): Pt {
  if (msg.a < 0) return { x: msg.x, y: msg.y }
  return walk(map, msg, msg.a, msg.v, Math.min(HEARTBEAT * 1.6, Math.max(0, t - msg.t)), fly)
}

/** Chỗ đứng đầu lượt: người tìm úp mặt vào gốc cây, cả nhóm đứng quanh */
export function spawnOf(map: VMap, m: Match, w: World, s: number): Pt {
  const { post } = map
  if (s === w.seeker) return { x: post.x, y: post.y + TRUNK + 0.35 }
  const rest = hidersOf(m, w)
  const a = ((rest.indexOf(s) + 0.5) / rest.length) * Math.PI * 2 + Math.PI / 2
  return { x: post.x + Math.cos(a) * 1.9, y: post.y + Math.sin(a) * 1.9 }
}

export interface Ctx {
  match: Match
  world(): World
  map(k: number): VMap
  emit(e: NewEv): void
  send(seat: number, m: MoveMsg): void
  pos(seat: number): Pt
  /** Dáng đang giả của ghế (0 = người) */
  form(seat: number): number
}

/** Thứ mà người tìm đang với tới được: người trốn (u) hoặc món đồ thật (i) */
export interface Target extends Pt {
  u: number
  i: number
}

export class Pilot {
  seat: number
  /** Hệ số tốc độ chạy; máy chơi chạy chậm hơn người một chút */
  pace = 1
  p: Pt
  a = -1
  k: number
  form = 0
  face = Math.PI / 2
  dashUntil = -Infinity
  dashReady = 0
  private noticed = new Map<number, number>()
  private sent: MoveMsg | null = null
  private last: Partial<Record<Ev['e'], number>> = {}

  constructor(seat: number, p: Pt, k: number, form = 0) {
    this.seat = seat
    this.p = { ...p }
    this.k = k
    this.form = form
  }

  step(ctx: Ctx, t: number, dt: number, want: Pt | null) {
    const w = ctx.world()
    if (w.k !== this.k) {
      this.k = w.k
      this.p = spawnOf(ctx.map(w.k), ctx.match, w, this.seat)
      this.form = 0
      this.a = -1
      this.dashUntil = -Infinity
      this.dashReady = 0
      this.noticed.clear()
    }
    const map = ctx.map(w.k)
    const stage = stageOf(w, t)
    const seeker = w.seeker === this.seat
    const fly = isFly(w, this.seat)
    // bị thấy, đã xong phần mình, hoặc chưa tới giờ thì hiện nguyên hình
    if (this.form && (fly || w.status[this.seat] === 'seen' || stage === 'break' || stage === 'over')) this.form = 0
    const free = seeker ? stage === 'seek' && t >= w.stun : stage === 'count' || stage === 'seek'
    this.a = free && want ? dirOf(want.x, want.y) : -1
    if (this.a >= 0) this.face = angleOf(this.a)
    const v = this.pace * (fly ? FLY : seeker ? SEEKER_RUN : this.form ? SHUFFLE : RUN) * (t < this.dashUntil && !this.form ? DASH : 1)
    if (this.a >= 0) this.p = walk(map, this.p, this.a, v, dt, fly)
    if (stage === 'seek' && free) {
      const home = dist(this.p, map.post) < HOME_R
      if (seeker) {
        for (const u of hidersOf(ctx.match, w)) {
          const seen = w.status[u] === 'hide' && !ctx.form(u) && sees(map, this.p, ctx.pos(u), EYES)
          const ms = seen ? (this.noticed.get(u) ?? 0) + dt : 0
          this.noticed.set(u, ms)
          if (ms >= NOTICE_MS) {
            this.noticed.set(u, 0)
            this.tell(ctx, { e: 's', u }, t, 0)
          }
        }
        if (home && ctx.match.players.some((p) => ctx.world().status[p] === 'seen')) this.tell(ctx, { e: 'h' }, t)
      } else if (home && !fly) this.tell(ctx, { e: 'h' }, t)
    }
    this.report(ctx, t, v, fly)
  }

  /** Gửi sự kiện, không lặp lại cùng loại quá dày */
  private tell(ctx: Ctx, e: Partial<NewEv> & { e: Ev['e'] }, t: number, gap = 250) {
    if (t - (this.last[e.e] ?? -Infinity) < gap) return
    this.last[e.e] = t
    ctx.emit({ s: this.seat, t, k: this.k, ...e })
  }

  canDisguise(map: VMap, w: World, t: number) {
    const stage = stageOf(w, t)
    return this.seat !== w.seeker && w.k === this.k && w.status[this.seat] === 'hide' && (stage === 'count' || stage === 'seek') && dist(this.p, map.post) > NEAR
  }

  /** Giả làm món đồ, hoặc hiện nguyên hình khi form = 0 */
  disguise(map: VMap, w: World, t: number, form: number): boolean {
    if (form && !this.canDisguise(map, w, t)) return false
    this.form = form
    return true
  }

  /** Thứ gần tay nhất mà người tìm có thể chỉ mặt; at = chỗ bấm chuột */
  target(ctx: Ctx, t: number, at?: Pt): Target | null {
    const w = ctx.world()
    if (this.seat !== w.seeker || w.k !== this.k || stageOf(w, t) !== 'seek' || t < w.stun) return null
    const map = ctx.map(w.k)
    const all: Target[] = map.props.flatMap((q, i) => (w.checked.includes(i) ? [] : [{ x: q.x, y: q.y, u: -1, i }]))
    for (const u of hidersOf(ctx.match, w)) if (w.status[u] === 'hide') all.push({ ...ctx.pos(u), u, i: -1 })
    const eye = at ?? { x: this.p.x + Math.cos(this.face) * 0.6, y: this.p.y + Math.sin(this.face) * 0.6 }
    let best: Target | null = null
    for (const q of all) if (dist(q, this.p) < POINT_R && sees(map, this.p, q, POINT_R) && (!best || dist(q, eye) < dist(best, eye))) best = q
    return best
  }

  point(ctx: Ctx, t: number, q: Target) {
    this.tell(ctx, q.u >= 0 ? { e: 'p', u: q.u } : { e: 'p', u: -1, i: q.i }, t)
  }

  /** Trêu người tìm: chỉ được điểm khi đang giả dạng và người tìm đủ gần để nghe thấy */
  canTaunt(ctx: Ctx, t: number): boolean {
    const w = ctx.world()
    return !!this.form && w.k === this.k && stageOf(w, t) === 'seek' && w.status[this.seat] === 'hide' && w.taunts[this.seat] < TAUNTS &&
      t >= w.taunted[this.seat] + TAUNT_WAIT && dist(ctx.pos(w.seeker), this.p) < EARS
  }
  taunt(ctx: Ctx, t: number): boolean {
    if (!this.canTaunt(ctx, t)) return false
    this.tell(ctx, { e: 'u' }, t)
    return true
  }

  mote(ctx: Ctx, t: number, i: number) {
    const w = ctx.world()
    if (MOTES[i] && w.k === this.k && t >= w.moted[this.seat] + MOTE_WAIT) this.tell(ctx, { e: 'm', i }, t)
  }

  /** Đom đóm ở sát người tìm thì ném cà chua vào mặt */
  canThrow(ctx: Ctx, t: number): boolean {
    const w = ctx.world()
    return isFly(w, this.seat) && w.k === this.k && stageOf(w, t) === 'seek' && t >= w.thrown[this.seat] + TOMATO_WAIT && dist(ctx.pos(w.seeker), this.p) < THROW_R
  }
  toss(ctx: Ctx, t: number): boolean {
    if (!this.canThrow(ctx, t)) return false
    this.tell(ctx, { e: 'c' }, t)
    return true
  }

  /** Đom đóm gõ vào món đồ gần nhất để đánh lạc hướng người tìm */
  rattle(ctx: Ctx, t: number): boolean {
    const w = ctx.world()
    if (!isFly(w, this.seat) || stageOf(w, t) !== 'seek' || t < w.rattled[this.seat] + RATTLE_WAIT) return false
    const i = nearest(ctx.map(w.k), this.p, 1.8)
    if (i < 0) return false
    this.tell(ctx, { e: 'r', i }, t)
    return true
  }

  dash(w: World, t: number): boolean {
    const stage = stageOf(w, t)
    if (t < this.dashReady || this.form || isFly(w, this.seat) || !(stage === 'seek' || (stage === 'count' && this.seat !== w.seeker))) return false
    this.dashUntil = t + DASH_MS
    this.dashReady = t + DASH_WAIT
    return true
  }

  private report(ctx: Ctx, t: number, v: number, fly: boolean) {
    const old = this.sent
    if (old && old.k === this.k) {
      if (t - old.t < SEND_GAP) return
      const off = dist(predict(ctx.map(this.k), old, t, fly), this.p)
      if (old.a === this.a && old.c === this.form && off < 0.25 && (this.a < 0 ? off < 0.03 : old.v === r2(v) && t - old.t < HEARTBEAT)) return
    }
    this.sent = { x: r2(this.p.x), y: r2(this.p.y), a: this.a, v: r2(v), t: Math.floor(t), k: this.k, c: this.form }
    ctx.send(this.seat, this.sent)
  }
}

/** Món đồ thật gần p nhất trong tầm far, -1 nếu không có */
export function nearest(map: VMap, p: Pt, far: number): number {
  let best = -1
  map.props.forEach((q, i) => {
    if (dist(q, p) < far && (best < 0 || dist(q, p) < dist(map.props[best], p))) best = i
  })
  return best
}

// ---------------------------------------------------------------- máy (bot)

/** Máy chơi: nghĩ cách quãng cho giống phản xạ người. Lúc đi tìm, máy chỉ dùng thứ nằm trong tầm mắt. */
export class Brain {
  private rnd: () => number
  private nextThink = 0
  private goal: Pt | null = null
  private kind = 1
  private brave = 0
  private k = -1
  private paths: Paths | null = null
  private suspect = new Map<number, number>() // ghế → độ nghi ngờ
  private visits: number[] = []
  private nextRattle = 0
  private checkedNoise = new Set<string>()
  private nextMote = 0
  private last: Pt = { x: 0, y: 0 } // chỗ gần nhất còn thấy người tìm
  private lastT = 0

  constructor(rnd: () => number) {
    this.rnd = rnd
  }

  step(ctx: Ctx, me: Pilot, t: number, dt: number) {
    me.pace = BOT_RUN
    const w = ctx.world()
    const map = ctx.map(w.k)
    if (this.k !== w.k || this.paths?.map !== map) {
      this.k = w.k
      this.paths = new Paths(map)
      this.goal = null
      this.brave = this.rnd()
      this.suspect.clear()
      this.visits = map.props.map(() => 0)
      this.last = map.post
      this.lastT = 0
      this.nextThink = w.start + 400 + this.rnd() * 800
    }
    // có chuyện vui thì máy cũng thả cảm xúc
    const news = w.fx.at(-1)
    if (news && t > this.nextMote && t - news.t < 900 && ['taunt', 'wrong', 'spot', 'tomato', 'caught'].includes(news.type)) {
      this.nextMote = t + 5_000 + this.rnd() * 15_000
      if (this.rnd() < 0.3) me.mote(ctx, t, news.type === 'spot' && news.s === me.seat ? 2 : news.type === 'caught' && news.s === me.seat ? 5 : [0, 0, 3, 1][Math.floor(this.rnd() * 4)])
    }
    if (t >= this.nextThink) {
      this.nextThink = t + 190 + this.rnd() * 170
      const stage = stageOf(w, t)
      if (stage === 'break' || stage === 'over') this.goal = null
      else if (w.seeker === me.seat) this.goal = stage === 'seek' ? this.seek(ctx, w, me, t) : null
      else if (isFly(w, me.seat)) this.goal = this.buzz(ctx, w, me, t)
      else this.goal = this.hide(ctx, w, me, t)
    }
    const g = this.goal
    const far = g ? dist(g, me.p) : 0
    me.step(ctx, t, dt, !g || far < 0.12 ? null : isFly(w, me.seat) ? { x: g.x - me.p.x, y: g.y - me.p.y } : this.paths.step(me.p, g))
  }

  private hide(ctx: Ctx, w: World, me: Pilot, t: number): Pt | null {
    const map = ctx.map(w.k)
    const paths = this.paths!
    // người tìm ra khỏi tầm nhìn thì chỉ còn nhớ chỗ cũ
    const now = ctx.pos(w.seeker)
    if (dist(now, me.p) < 7.5 || this.lastT < openAt(w)) {
      this.last = now
      this.lastT = t
    }
    const q = this.last
    const sure = t - this.lastT < 2_500
    if (stageOf(w, t) === 'count') {
      const left = (openAt(w) - t) / 1000
      if (!this.goal) {
        // chọn một món đồ đi kịp, đứng sát bên rồi giả y như vậy
        for (let i = 0; i < 25; i++) {
          const o = map.props[Math.floor(this.rnd() * map.props.length)]
          const a = this.rnd() * Math.PI * 2
          const p = settle(map, { x: o.x + Math.cos(a) * 0.95, y: o.y + Math.sin(a) * 0.8 })
          const far = paths.far(me.p, p)
          if (dist(p, map.post) > NEAR + 0.3 && far < (left - 1.5) * RUN * BOT_RUN && map.props.every((r) => dist(r, p) > 0.6) && (far > 5 || i > 15)) {
            this.kind = this.rnd() < 0.8 ? o.kind : 1 + Math.floor(this.rnd() * 5)
            return p
          }
        }
        return null
      }
      if (dist(me.p, this.goal) < 0.15 || left < 0.6) me.disguise(map, w, t, this.kind)
      return this.goal
    }
    const home = map.post
    const mine = paths.far(me.p, home)
    if (w.status[me.seat] === 'seen') {
      if (mine > 1.5) me.dash(w, t)
      return home
    }
    const near = dist(q, me.p)
    const his = paths.far(q, home)
    if (me.form) {
      // máy gan thì lâu lâu trêu người tìm lấy điểm
      if (near > 4 && this.brave > 0.4 && this.rnd() < 0.012 * this.brave) me.taunt(ctx, t)
      // người tìm đi xa gốc hơn mình thì liều chạy về
      const chance = near > EYES * (1.25 - this.brave * 0.3) && (sure ? his - mine * 1.2 > 1.5 - this.brave * 2 : true)
      if (chance && t > openAt(w) + 4_000 && this.rnd() < (sure ? 0.03 : 0.006) * (0.4 + this.brave)) {
        me.disguise(map, w, t, 0)
        return home
      }
      return null
    }
    // đang chạy về mà người tìm quay lại thì đứng im giả đồ vật
    if (near < EYES + 1.2 && his < mine + 1 && me.canDisguise(map, w, t) && !sees(map, q, me.p, EYES)) {
      const o = map.props[nearest(map, me.p, 5)]
      if (o) this.kind = o.kind
      me.disguise(map, w, t, this.kind)
      return null
    }
    if (mine > 2) me.dash(w, t)
    return home
  }

  private seek(ctx: Ctx, w: World, me: Pilot, t: number): Pt | null {
    const map = ctx.map(w.k)
    const home = map.post
    if (ctx.match.players.some((p) => w.status[p] === 'seen')) {
      if (dist(me.p, home) > 2) me.dash(w, t)
      return home
    }
    // nhìn quanh: món nào đáng nghi thì để ý dần, đang nhúc nhích hoặc khúc khích thì nghi hẳn
    let prey: number | null = null
    let top = 1
    for (const u of hidersOf(ctx.match, w)) {
      if (w.status[u] !== 'hide' || !sees(map, me.p, ctx.pos(u), EYES)) continue
      const giggle = t - giggleAt(w, u, t) < 700
      const add = (giggle ? 0.2 : 0.005) + (dist(me.p, ctx.pos(u)) < 2 ? 0.028 : 0)
      const s = (this.suspect.get(u) ?? 0) + add * (0.4 + this.rnd() * 1.2)
      this.suspect.set(u, s)
      if (s > top) {
        top = s
        prey = u
      }
    }
    if (prey !== null) {
      const at = ctx.pos(prey)
      if (dist(at, me.p) < POINT_R - 0.2) me.point(ctx, t, { ...at, u: prey, i: -1 })
      return at
    }
    // nghe tiếng trêu hoặc tiếng gõ thì ghé lại xem, có khi chỉ luôn món vừa kêu
    const heard = w.fx.findLast((f) => f.k === w.k && (f.type === 'taunt' || f.type === 'rattle') && t - f.t < 6_000)
    if (heard && !this.checkedNoise.has(heard.id)) {
      const at = heard.type === 'taunt' ? ctx.pos(heard.s) : map.props[heard.i]
      if (dist(at, me.p) > EARS || this.rnd() < 0.02) this.checkedNoise.add(heard.id)
      else {
        if (dist(at, me.p) > POINT_R - 0.3) return at
        this.checkedNoise.add(heard.id)
        const u = heard.type === 'taunt' ? heard.s : -1
        if (this.rnd() < 0.45 && (u < 0 ? !w.checked.includes(heard.i) : w.status[u] === 'hide')) me.point(ctx, t, { ...at, u, i: heard.i })
      }
    }
    // nghe tiếng chân thì chặn giữa người đó và gốc cây
    for (const u of hidersOf(ctx.match, w)) {
      const at = ctx.pos(u)
      if (w.status[u] !== 'hide' || ctx.form(u) || dist(at, me.p) > EARS) continue
      return settle(map, { x: (at.x + home.x) / 2, y: (at.y + home.y) / 2 })
    }
    // thỉnh thoảng chỉ nhầm đồ thật như người
    const i = nearest(map, me.p, POINT_R - 0.3)
    if (i >= 0 && !w.checked.includes(i) && this.rnd() < 0.012) me.point(ctx, t, { ...map.props[i], u: -1, i })
    // đi tuần: lần lượt ghé các cụm đồ lâu chưa xem, ưu tiên chỗ gần
    map.props.forEach((p, n) => {
      if (sees(map, me.p, p, 2.6)) this.visits[n] = t
    })
    if (this.goal && dist(this.goal, me.p) > 1 && dist(this.goal, home) > 0.1) return this.goal
    let best = 0
    let low = Infinity
    map.props.forEach((p, n) => {
      const cost = this.paths!.far(me.p, p) + (this.visits[n] ? 30 - Math.min(20, (t - this.visits[n]) / 2_000) : 0) + this.rnd() * 5
      if (cost < low) {
        low = cost
        best = n
      }
    })
    return settle(map, map.props[best])
  }

  private buzz(ctx: Ctx, w: World, me: Pilot, t: number): Pt | null {
    const map = ctx.map(w.k)
    if (this.nextRattle < openAt(w) || this.nextRattle < t - 9_000) this.nextRattle = t + 2_000 + this.rnd() * 5_000
    if (t >= this.nextRattle && me.rattle(ctx, t)) this.nextRattle = t + 5_000 + this.rnd() * 6_000
    if (this.goal && dist(this.goal, me.p) > 0.4) return this.goal
    if (this.rnd() > 0.15) return this.goal
    const q = ctx.pos(w.seeker)
    if (this.rnd() < 0.08 && me.canThrow(ctx, t)) me.toss(ctx, t)
    if (this.rnd() < 0.2) return q
    const some = map.props.filter((p) => dist(p, q) < 8)
    return some[Math.floor(this.rnd() * some.length)] ?? null
  }
}
export const timeLeft = (w: World, t: number) => Math.max(0, Math.ceil(((stageOf(w, t) === 'count' ? openAt(w) : limitOf(w)) - t) / 1000))
