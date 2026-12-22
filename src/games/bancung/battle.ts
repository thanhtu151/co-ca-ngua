// Vòng "Đấu bóng bay": mỗi người giữ ba quả bóng, bắn nổ bóng của người khác và né tên bắn vào mình.
//
// Trạng thái phòng chỉ lưu nhật ký: các phát bắn (điểm rơi trên mặt phẳng trước mắt người bắn) và các lần né.
// Ai nổ bóng, ai né được đều tính lại từ nhật ký bằng replay(), nên tin tới trễ thì mọi máy vẫn ra cùng kết quả.
import { hash, stageOf, windAt, type BNState } from './logic'

export const BALLOONS = 3
/** Tên bay tới người kia mất chừng này: đủ để thấy mà né */
export const FLY_MS = 950
/** Hai lần né phải cách nhau chừng này */
export const STEP_GAP = 1_300
/** Bước sang bên mất chừng này */
const STEP_MS = 240
/** Mất hết bóng thì chừng này sau có lại ba quả */
export const REFILL_MS = 4_500
export const POP = 5
export const POP_LOSS = 2
/** Thưởng thêm khi bắn người vừa bắn nổ bóng mình, hoặc bắn người đang dẫn đầu */
export const REVENGE = 3
export const CROWN = 2
export const DODGE = 2
const LANE = 0.52

export interface Step {
  e: number
  d: number // -1 trái, 1 phải (theo mắt người xem ở phía đối diện thì vẫn là trái, phải màn hình)
}
export interface Ev {
  kind: 'pop' | 'dodge' | 'miss'
  at: number // lúc tên tới nơi
  e: number // lúc buông dây
  by: number
  n: number // mũi thứ mấy của người bắn
  to: number // người bị nhắm, -1 nếu bắn vu vơ
  j: number // quả bóng nổ
  pts: number // người bắn (pop) hoặc người né (dodge) được bao nhiêu
  revenge: boolean
  crown: boolean
}
export interface Spot {
  x: number
  y: number // chỗ đặt chân
  k: number // to nhỏ theo xa gần
}

/** Ô đứng -1, 0, 1 của ghế lúc e */
export function laneAt(s: BNState, seat: number, e: number): number {
  let l = 0
  for (const q of s.steps[seat]) if (q.e <= e) l += q.d
  return l
}
/** Vị trí ngang đang trượt giữa hai ô */
export function slideAt(s: BNState, seat: number, e: number): number {
  let l = 0
  for (const q of s.steps[seat]) if (q.e <= e) l += q.d * Math.min(1, (e - q.e) / STEP_MS)
  return l
}
export function canStep(s: BNState, seat: number, d: number, e: number): boolean {
  const last = s.steps[seat].at(-1)
  return (!last || e >= last.e + STEP_GAP) && Math.abs(laneAt(s, seat, e) + d) <= 1
}

/** Chỗ đứng của ghế `to` trong mắt ghế `viewer`; `lane` để hỏi nếu người đó đứng yên ở ô ấy */
export function spotOf(s: BNState, viewer: number, to: number, e: number, lane?: number): Spot {
  const others = s.players.filter((p) => p !== viewer)
  const i = others.indexOf(to)
  const n = others.length
  const l = lane ?? slideAt(s, to, e)
  if (n <= 4) {
    const k = n <= 2 ? 1.15 : 1
    return { x: (i - (n - 1) / 2) * (n === 2 ? 2.4 : n === 4 ? 1.25 : 1.4) + l * LANE * (n > 2 ? 0.8 : 1.25), y: 1.05, k }
  }
  const front = Math.ceil(n / 2)
  const near = i < front
  const m = near ? front : n - front
  const j = near ? i : i - front
  return { x: (j - (m - 1) / 2) * (m === 4 ? 1.26 : 1.4) + l * LANE * 0.75, y: near ? 1.3 : -0.12, k: near ? 0.95 : 0.85 }
}
export const radius = (k: number) => 0.2 * k
/** Tâm quả bóng thứ j, đung đưa theo gió */
export function balloonOf(s: BNState, spot: Spot, seat: number, j: number, e: number): { x: number; y: number } {
  const ph = hash(s.seed, 200 + seat * 5 + j) * 6.28
  return {
    x: spot.x + ((j - 1) * 0.4 + 0.13 * Math.sin(e / 620 + ph)) * spot.k,
    y: spot.y - (1.62 + (j === 1 ? 0.26 : 0) + 0.07 * Math.sin(e / 480 + ph * 2)) * spot.k,
  }
}

/** Người đang dẫn đầu khi vào vòng, -1 nếu chưa rõ */
export function crownOf(s: BNState): number {
  const top = Math.max(...s.players.map((p) => s.total[p]))
  const lead = s.players.filter((p) => s.total[p] === top)
  return top > 0 && lead.length === 1 ? lead[0] : -1
}

/** Diễn lại cả vòng từ nhật ký; kết quả xếp theo lúc tên tới nơi */
export function replay(s: BNState): Ev[] {
  const shots = s.players
    .flatMap((by) => s.shots[by].map((q, n) => ({ by, n, q, at: q.e + FLY_MS })))
    .sort((a, b) => a.at - b.at || a.by - b.by)
  const full = [true, true, true]
  const bal = s.players.reduce<Record<number, { up: boolean[]; back: number }>>((o, p) => ((o[p] = { up: full, back: 0 }), o), {})
  const foe: Record<number, number> = {} // người vừa bắn nổ bóng mình
  const crown = crownOf(s)
  const out: Ev[] = []
  for (const { by, n, q, at } of shots) {
    const ev: Ev = { kind: 'miss', at, e: q.e, by, n, to: -1, j: -1, pts: 0, revenge: false, crown: false }
    out.push(ev)
    let near = 1
    // người đứng gần che người đứng xa
    const others = s.players.filter((p) => p !== by).sort((a, b) => spotOf(s, by, b, at).k - spotOf(s, by, a, at).k)
    let dodger = -1
    for (const p of others) {
      const b = bal[p]
      if (b.back && at >= b.back) {
        b.up = full
        b.back = 0
      }
      const test = (spot: Spot) => {
        let best = -1
        let d = radius(spot.k) + 0.03
        for (let j = 0; j < BALLOONS; j++) {
          if (!b.up[j]) continue
          const c = balloonOf(s, spot, p, j, at)
          const m = Math.hypot(c.x - q.x, c.y - q.y)
          if (m < near) {
            near = m
            ev.to = p
          }
          if (m < d) {
            d = m
            best = j
          }
        }
        return best
      }
      const hit = test(spotOf(s, by, p, at))
      if (hit >= 0) {
        ev.kind = 'pop'
        ev.to = p
        ev.j = hit
        ev.revenge = foe[by] === p
        ev.crown = p === crown
        ev.pts = POP + (ev.revenge ? REVENGE : 0) + (ev.crown ? CROWN : 0)
        if (ev.revenge) delete foe[by]
        foe[p] = by
        b.up = b.up.map((u, j) => u && j !== hit)
        if (!b.up.some(Boolean)) b.back = at + REFILL_MS
        break
      }
      // đứng yên ở ô lúc tên rời dây thì đã trúng: né được
      if (dodger < 0 && laneAt(s, p, q.e) !== laneAt(s, p, at) && test(spotOf(s, by, p, at, laneAt(s, p, q.e))) >= 0) dodger = p
    }
    if (ev.kind === 'miss' && dodger >= 0) {
      ev.kind = 'dodge'
      ev.to = dodger
      ev.pts = DODGE
    }
  }
  return out
}

/** Điểm của ghế trong vòng tính tới lúc e, chưa nhân; không xuống dưới 0 */
export function battlePoints(evs: Ev[], seat: number, e = Infinity): number {
  let v = 0
  for (const q of evs) {
    if (q.at > e) break
    if (q.kind === 'pop' && q.by === seat) v += q.pts
    else if (q.kind === 'pop' && q.to === seat) v = Math.max(0, v - POP_LOSS)
    else if (q.kind === 'dodge' && q.to === seat) v += q.pts
  }
  return v
}
/** Ba quả bóng của ghế lúc e: quả nào còn, bao giờ có lại (0 = đang còn bóng) */
export function balloonsAt(evs: Ev[], seat: number, e: number): { up: boolean[]; back: number } {
  let up = [true, true, true]
  let back = 0
  for (const q of evs) {
    if (q.at > e) break
    if (q.kind !== 'pop' || q.to !== seat) continue
    if (back && q.at >= back) {
      up = [true, true, true]
      back = 0
    }
    up[q.j] = false
    if (!up.some(Boolean)) back = q.at + REFILL_MS
  }
  return back && e >= back ? { up: [true, true, true], back: 0 } : { up, back }
}
/** Người ghế này đang cần trả thù, -1 nếu không có */
export function foeOf(evs: Ev[], seat: number, e: number): number {
  let foe = -1
  for (const q of evs) {
    if (q.at > e) break
    if (q.kind !== 'pop') continue
    if (q.to === seat) foe = q.by
    else if (q.by === seat && q.to === foe) foe = -1
  }
  return foe
}

/** Chỗ phải ngắm để trúng quả bóng còn lại gần tâm nhất của ghế `to`, nếu người đó đứng yên */
export function aimAt(s: BNState, evs: Ev[], by: number, to: number, e: number): { x: number; y: number } | null {
  const at = e + FLY_MS
  const { up } = balloonsAt(evs, to, at)
  const j = [1, 0, 2].find((i) => up[i])
  if (j === undefined) return null
  const st = stageOf(s)
  const c = balloonOf(s, spotOf(s, by, to, at, laneAt(s, to, e)), to, j, at)
  return { x: c.x - windAt(st, s.seed, e) * st.drift, y: c.y }
}
