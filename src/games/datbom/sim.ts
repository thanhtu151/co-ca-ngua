// Di chuyển và điều khiển nhân vật. Mỗi máy tự chạy nhân vật của mình (máy điều khiển chạy thêm các ghế máy và ghế
// mất kết nối), rồi chỉ gửi tin khi đổi hướng hay dừng; máy khác tự đoán đoạn đường ở giữa.
import { BOT_RUN } from '../../lib/pace'
import {
  CLOSE_AT, DX, DY, FLAME_MS, GHOST_COOLDOWN, GHOST_RANGE, H, W,
  bombOn, bombPos, bombsOut, cellAt, derive, dropOn, flameOn, inside, isPillar, speedOf, walled, xOf, yOf,
  type Ev, type World,
} from './world'

/** Đang đứng ở ô (x, y), đi về hướng d (-1 = đứng yên) được q phần của ô */
export interface Mv {
  x: number
  y: number
  d: number
  q: number
}
/** Tin di chuyển gửi cho máy khác. n = 1: tới ô kế thì dừng. v = tốc độ (ô/giây) */
export interface MoveMsg extends Mv {
  t: number
  n: number
  v: number
}

export type Pass = (x: number, y: number) => boolean
export type NewEv = Omit<Ev, 'id'>

const EPS = 1e-6
export const INVULN_MS = 1_500
const SEND_GAP = 70
const HEARTBEAT = 1_000

export const posOf = (m: Mv) => (m.d < 0 ? { x: m.x, y: m.y } : { x: m.x + DX[m.d] * m.q, y: m.y + DY[m.d] * m.q })
/** Ô đang chiếm: qua nửa đường thì tính sang ô mới */
export const cellXY = (m: Mv) => (m.d >= 0 && m.q >= 0.5 ? { x: m.x + DX[m.d], y: m.y + DY[m.d] } : { x: m.x, y: m.y })

function flip(m: Mv) {
  m.x += DX[m.d]
  m.y += DY[m.d]
  m.d = (m.d + 2) % 4
  m.q = 1 - m.q
}

/** Đi dist ô. want = các hướng đang giữ, hướng mới nhất đứng đầu; hướng đầu bị chắn thì thử hướng sau. */
export function walk(m: Mv, dist: number, want: number[], pass: Pass) {
  for (let i = 0; i < 40 && dist > EPS; i++) {
    if (m.d < 0 || m.q <= EPS) {
      m.q = 0
      m.d = want.find((d) => pass(m.x + DX[d], m.y + DY[d])) ?? -1
      if (m.d < 0) return
    } else {
      const w = want[0]
      const back = w === (m.d + 2) % 4
      // vừa lỡ qua ngã rẽ một chút thì cho quay lại rẽ
      const missed = w !== undefined && !back && w !== m.d && m.q < 0.3 && pass(m.x + DX[w], m.y + DY[w])
      const shut = m.q < 0.5 && !pass(m.x + DX[m.d], m.y + DY[m.d])
      if (back || missed || shut) flip(m)
    }
    const step = Math.min(dist, 1 - m.q)
    m.q += step
    dist -= step
    if (m.q >= 1 - EPS) {
      m.x += DX[m.d]
      m.y += DY[m.d]
      m.q = 0
    }
  }
  if (m.q <= EPS && !want.length) m.d = -1
}

/** Vị trí của người chơi ở máy khác lúc t, đoán từ tin gần nhất */
export function predict(msg: MoveMsg, t: number, pass: Pass): Mv {
  const m: Mv = { x: msg.x, y: msg.y, d: msg.d, q: msg.q }
  if (m.d < 0) return m
  const dist = (Math.min(HEARTBEAT * 1.6, Math.max(0, t - msg.t)) / 1000) * msg.v
  if (m.q > 0) {
    const first = Math.min(dist, 1 - m.q)
    walk(m, first, msg.n ? [] : [m.d], () => true)
    if (!msg.n && dist > first) walk(m, dist - first, [msg.d], pass)
  } else walk(m, msg.n ? Math.min(1, dist) : dist, [m.d], pass)
  return m
}

export const livePass =
  (w: World, t: number): Pass =>
  (x, y) =>
    inside(x, y) && !walled(w, cellAt(x, y), t) && !bombOn(w, cellAt(x, y), t)

/** Hồn ma chạy quanh mép sân */
export const ringPass: Pass = (x, y) => x >= -1 && y >= -1 && x <= W && y <= H && !inside(x, y)

/** Ô bom rơi xuống khi hồn ma đứng ở mép (x, y) ném vào; -1 nếu không có chỗ */
export function tossCell(w: World, x: number, y: number, t: number): number {
  const dx = x < 0 ? 1 : x >= W ? -1 : 0
  const dy = y < 0 ? 1 : y >= H ? -1 : 0
  // nhắm sâu vào 3 ô; ô đó vướng thì rơi xuống ô trống gần nhất
  let best = -1
  let top = 5
  for (let c = 0; c < W * H; c++) {
    const far = Math.abs(xOf(c) - x - dx * 3) + Math.abs(yOf(c) - y - dy * 3)
    if (far < top && !walled(w, c, t) && !bombOn(w, c, t)) {
      best = c
      top = far
    }
  }
  return best
}

export function ghostWait(w: World, s: number, t: number): number {
  let last = Math.max(w.stats[s].dead - GHOST_COOLDOWN + 1_500, -Infinity)
  for (const b of w.bombs) if (b.s === s && b.ghost) last = Math.max(last, b.from)
  return Math.max(0, last + GHOST_COOLDOWN - t)
}

export interface Ctx {
  world(): World
  emit(e: NewEv): void
  send(seat: number, m: MoveMsg): void
  /** Ô đang có người (để bom đá không lăn xuyên người) */
  occupied(except: number): Set<number>
  ghosts: boolean // có hồn ma ném bom không (từ 3 người)
}

/** Một nhân vật do máy này điều khiển */
export class Pilot {
  seat: number
  mv: Mv
  ghost = false
  /** Máy tự nghĩ ở mỗi giữa ô, nên không được trôi quá giữa ô theo hướng cũ */
  auto = false
  private sent: MoveMsg
  private picked = -1
  private struck = -Infinity
  private gone = false
  constructor(seat: number, mv: Mv) {
    this.seat = seat
    this.mv = { ...mv }
    this.sent = { ...mv, t: -SEND_GAP, n: 0, v: 0 }
  }

  /** Đang ở giữa ô, chỗ duy nhất rẽ được */
  get centred(): boolean {
    return this.mv.d < 0 || this.mv.q <= EPS
  }

  /** pace = hệ số tốc độ; máy chơi chạy chậm hơn người một chút */
  step(ctx: Ctx, t: number, dt: number, want: number[], pace = 1) {
    let w = ctx.world()
    const st = w.stats[this.seat]
    const m = this.mv
    if (st.dead <= t || this.gone) {
      this.gone = true
      if (!ctx.ghosts || st.dead + 900 > t) return
      if (!this.ghost) {
        this.ghost = true
        this.mv = ringSpot(cellXY(m).x, cellXY(m).y)
      }
      walk(this.mv, this.limit((dt / 1000) * 7), want, ringPass)
      this.report(ctx, t, want, 7, ringPass)
      return
    }
    const v = speedOf(st) * pace
    // đá bom: đi thẳng vào quả bom đang nằm yên
    if (st.kick && want.length && m.q <= EPS) {
      const d = want[0]
      const nx = m.x + DX[d]
      const ny = m.y + DY[d]
      const b = inside(nx, ny) ? bombOn(w, cellAt(nx, ny), t) : undefined
      if (b && !bombPos(b, t).rolling && b.at - t > 60) {
        const busy = ctx.occupied(this.seat)
        let to = cellAt(nx, ny)
        for (let x = nx + DX[d], y = ny + DY[d]; inside(x, y); x += DX[d], y += DY[d]) {
          const c = cellAt(x, y)
          if (walled(w, c, t) || bombOn(w, c, t) || busy.has(c)) break
          to = c
        }
        if (to !== cellAt(nx, ny)) {
          ctx.emit({ s: this.seat, t, y: 'k', c: cellAt(nx, ny), b: b.id, to })
          w = ctx.world()
        }
      }
    }
    walk(m, this.limit((dt / 1000) * v), want, livePass(w, t))
    this.report(ctx, t, want, v, livePass(w, t))
    const at = cellXY(m)
    const c = cellAt(at.x, at.y)
    if (dropOn(w, c, t)) {
      if (this.picked !== c) {
        this.picked = c
        ctx.emit({ s: this.seat, t, y: 'p', c })
        w = ctx.world()
      }
    }
    if (t >= CLOSE_AT[c]) return this.die(ctx, t, c, -1)
    const f = flameOn(w, c, t)
    if (!f || t < Math.max(this.struck, w.stats[this.seat].hitAt) + INVULN_MS) return
    if (w.stats[this.seat].shield > 0) {
      this.struck = t
      ctx.emit({ s: this.seat, t, y: 'h', c })
    } else this.die(ctx, t, c, f.s)
  }

  private limit(dist: number) {
    return this.auto && this.mv.d >= 0 && this.mv.q > EPS ? Math.min(dist, 1 - this.mv.q) : dist
  }

  private die(ctx: Ctx, t: number, c: number, by: number) {
    this.gone = true
    ctx.emit({ s: this.seat, t, y: 'd', c, by })
  }

  /** Bấm nút bom; trả false nếu lúc này không đặt được */
  bomb(ctx: Ctx, t: number): boolean {
    const w = ctx.world()
    const st = w.stats[this.seat]
    if (this.gone || st.dead <= t) {
      if (!this.ghost || !ctx.ghosts || ghostWait(w, this.seat, t) > 0) return false
      const at = cellXY(this.mv)
      const c = tossCell(w, at.x, at.y, t)
      if (c < 0) return false
      ctx.emit({ s: this.seat, t, y: 'b', c, r: GHOST_RANGE, g: 1 })
      return true
    }
    const at = cellXY(this.mv)
    const c = cellAt(at.x, at.y)
    if (walled(w, c, t) || bombOn(w, c, t) || bombsOut(w, this.seat, t) >= st.bombs) return false
    ctx.emit({ s: this.seat, t, y: 'b', c, r: st.range })
    return true
  }

  private report(ctx: Ctx, t: number, want: number[], v: number, pass: Pass) {
    const m = this.mv
    const n = m.d >= 0 && !want.includes(m.d) ? 1 : 0
    const old = this.sent
    if (t - old.t < SEND_GAP) return
    const a = posOf(predict(old, t, pass))
    const b = posOf(m)
    const off = Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
    // đứng yên thì tốc độ không quan trọng
    if (old.d === m.d && off < 0.25 && (m.d < 0 || (old.n === n && old.v === v && t - old.t < HEARTBEAT))) return
    this.sent = { x: m.x, y: m.y, d: m.d, q: Math.round(m.q * 100) / 100, n, v, t: Math.round(t) }
    ctx.send(this.seat, this.sent)
  }
}

/** Ô ở mép sân gần (x, y) nhất */
export function ringSpot(x: number, y: number): Mv {
  const opts = [
    { x, y: -1, k: y },
    { x: W, y, k: W - 1 - x },
    { x, y: H, k: H - 1 - y },
    { x: -1, y, k: x },
  ].sort((a, b) => a.k - b.k)
  return { x: opts[0].x, y: opts[0].y, d: -1, q: 0 }
}

// ---------------------------------------------------------------- máy (bot)

type Span = [number, number]

/** Các khoảng thời gian chết người của từng ô, tính cả bom chưa nổ */
function dangers(w: World, t: number): Span[][] {
  const out: Span[][] = Array.from({ length: W * H }, () => [])
  for (const b of w.blasts) if (b.t + FLAME_MS > t) for (const c of b.cells) out[c].push([b.t, b.t + FLAME_MS])
  for (let c = 0; c < W * H; c++) if (CLOSE_AT[c] < t + 5_000) out[c].push([CLOSE_AT[c], Infinity])
  return out
}

interface Node {
  c: number
  at: number // lúc tới giữa ô
  dist: number
  first: number // hướng bước đầu tiên
}

/** Các ô tới được mà không đi xuyên qua nước dưa */
function reach(w: World, hot: Span[][], start: number, t: number, v: number): Node[] {
  const step = 1000 / v
  const out: Node[] = [{ c: start, at: t, dist: 0, first: -1 }]
  const seen = new Set([start])
  for (let i = 0; i < out.length; i++) {
    const n = out[i]
    for (let d = 0; d < 4; d++) {
      const x = xOf(n.c) + DX[d]
      const y = yOf(n.c) + DY[d]
      if (!inside(x, y)) continue
      const c = cellAt(x, y)
      if (seen.has(c) || walled(w, c, n.at) || bombOn(w, c, n.at)) continue
      const a = n.at + step * 0.5 - 80
      const b = n.at + step * 1.5 + 80
      if (hot[c].some((s) => a < s[1] && b > s[0])) continue
      seen.add(c)
      out.push({ c, at: n.at + step, dist: n.dist + 1, first: i ? n.first : d })
    }
  }
  return out
}

const safe = (hot: Span[][], n: Node) => !hot[n.c].some((s) => s[1] > n.at)

/** Bom đặt ở ô c tầm r có với tới ô nào trong danh sách không, và phá được mấy sọt */
function aim(w: World, c: number, r: number, t: number, foes: Set<number>): { crates: number; foe: boolean } {
  let crates = 0
  let foe = foes.has(c)
  for (let d = 0; d < 4; d++)
    for (let i = 1; i <= r; i++) {
      const x = xOf(c) + DX[d] * i
      const y = yOf(c) + DY[d] * i
      if (!inside(x, y)) break
      const k = cellAt(x, y)
      if (isPillar(k) || t >= CLOSE_AT[k]) break
      if (t < w.crate[k]) {
        crates++
        break
      }
      if (foes.has(k)) foe = true
    }
  return { crates, foe }
}

/** Đặt bom xong máy khựng tối đa chừng này rồi mới chạy */
const BOMB_PAUSE = 240

/** Nước đi của máy khi đang đứng giữa ô */
export function think(seed: number, evs: Ev[], w: World, seat: number, m: Mv, t: number, foes: Set<number>, rnd: () => number): { want: number[]; bomb: boolean; run?: boolean } {
  const c = cellAt(m.x, m.y)
  const st = w.stats[seat]
  const v = speedOf(st) * BOT_RUN
  const hot = dangers(w, t)
  const nodes = reach(w, hot, c, t, v)
  const go = (n?: Node) => ({ want: n && n.first >= 0 ? [n.first] : [], bomb: false })
  if (!safe(hot, nodes[0])) {
    const exit = nodes.find((n) => safe(hot, n))
    if (exit) return { ...go(exit), run: true }
    // hết đường an toàn: tới ô nào trụ được lâu nhất
    const first = (n: Node) => Math.min(...hot[n.c].filter((s) => s[1] > n.at).map((s) => s[0]))
    return { ...go(nodes.reduce((a, b) => (first(b) > first(a) ? b : a))), run: true }
  }
  const here = aim(w, c, st.range, t, foes)
  if ((here.crates || here.foe) && bombsOut(w, seat, t) < st.bombs && !bombOn(w, c, t) && rnd() < (here.foe ? 0.7 : 0.5)) {
    const w2 = derive(seed, [...evs, { id: '~', s: seat, t, y: 'b', c, r: st.range }])
    const hot2 = dangers(w2, t)
    if (reach(w2, hot2, c, t + BOMB_PAUSE, v).some((n) => n.dist && safe(hot2, n))) return { want: [], bomb: true }
  }
  // đặt bom ở ô n thì có chỗ nào quanh đây khuất nước dưa để núp không
  const cover = (n: Node) =>
    nodes.some((k) => {
      const dx = Math.abs(xOf(k.c) - xOf(n.c))
      const dy = Math.abs(yOf(k.c) - yOf(n.c))
      return (dx && dy && dx + dy < 7) || Math.max(dx, dy) > st.range
    })
  let best: Node | undefined
  let top = 0
  for (const n of nodes) {
    if (!safe(hot, n)) continue
    const item = dropOn(w, n.c, n.at)
    const a = cover(n) ? aim(w, n.c, st.range, t, foes) : { crates: 0, foe: false }
    // cuối hiệp thì dồn vào giữa sân
    const mid = t > CLOSE_AT[0] - 6_000 ? 5 - (Math.abs(xOf(n.c) - 6) + Math.abs(yOf(n.c) - 5)) / 3 : 0
    const score = ((item ? 12 : 0) + a.crates * 2.5 + (a.foe ? 5 : 0) + Math.max(0, mid) * 3 + 0.3) / (n.dist + 2) + rnd() * 0.25
    if (score > top) {
      top = score
      best = n
    }
  }
  return go(best)
}

/** Máy đã thành hồn ma: chạy quanh mép, tới gần đối thủ thì ném */
export function haunt(w: World, m: Mv, t: number, foes: Set<number>, rnd: () => number): { want: number[]; bomb: boolean } {
  const c = tossCell(w, m.x, m.y, t)
  const near = c >= 0 && [...foes].some((f) => Math.abs(xOf(f) - xOf(c)) + Math.abs(yOf(f) - yOf(c)) <= 2)
  const dirs = [0, 1, 2, 3].filter((d) => ringPass(m.x + DX[d], m.y + DY[d]))
  const keep = dirs.includes(m.d) && rnd() < 0.96 ? m.d : dirs[Math.floor(rnd() * dirs.length)]
  return { want: [keep], bomb: near }
}


/** Bộ não của một ghế máy: nghĩ ở mỗi giữa ô, thỉnh thoảng lơ đãng một chút cho giống người */
export class Brain {
  private want: number[] = []
  private idleTo = 0
  private nextBomb = 0
  private dir = -1 // hướng đang chạy
  private paused = false // đã khựng ở ngã rẽ này rồi
  private rnd: () => number
  constructor(rnd: () => number) {
    this.rnd = rnd
  }
  step(ctx: Ctx, p: Pilot, seed: number, evs: Ev[], t: number, dt: number, foes: Set<number>) {
    const w = ctx.world()
    if (w.stats[p.seat].dead > t) {
      if (p.centred && t >= this.idleTo) {
        const a = think(seed, evs, w, p.seat, p.mv, t, foes, this.rnd)
        this.want = a.want
        const turning = a.want.length > 0 && a.want[0] !== this.dir
        if (a.bomb) {
          // vừa đặt một quả thì từ từ mới đặt quả nữa; đặt xong tay chân cần một nhịp mới chạy
          if (t >= this.nextBomb && p.bomb(ctx, t)) {
            this.nextBomb = t + 1_000 + this.rnd() * 1_600
            this.idleTo = t + 110 + this.rnd() * (BOMB_PAUSE - 110)
          } else this.idleTo = t + 150
        }
        // tới ngã rẽ, đang yên ổn thì có lúc phải nhìn đường
        else if (turning && !a.run && !this.paused && this.rnd() < 0.35) {
          this.paused = true
          this.idleTo = t + 90 + this.rnd() * 190
          this.want = []
        }
        // đứng yên thì nghĩ thưa ra; đang đi thì đôi khi khựng lại
        else if (!a.want.length) this.idleTo = t + 160
        else if (!a.run && this.rnd() < 0.05) {
          this.idleTo = t + 150 + this.rnd() * 350
          this.want = []
        }
        if (this.want.length) {
          this.dir = this.want[0]
          this.paused = false
        }
      }
    } else if (p.ghost && p.centred) {
      const a = haunt(w, p.mv, t, foes, this.rnd)
      this.want = a.want
      if (a.bomb) p.bomb(ctx, t)
    }
    p.step(ctx, t, dt, this.want, BOT_RUN)
  }
}
