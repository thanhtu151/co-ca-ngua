// Trợ giúp cho người chơi ở luật sân thật: tự chạy đón cầu, canh lúc vung vợt, và nói vì sao thua điểm.
// Chỉ lái nhân vật của chính máy này, không đụng tới luật hay tin gửi cho máy khác.
import { bound, boundZ, gap, reachOf, type Pilot } from './sim'
import { along, boxZ, sideOf, wideOf, type Match, type World } from './world'

export interface Go {
  x: number
  z: number
}
const STAY: Go = { x: 0, z: 0 }
/** Đứng yên mà cầu rơi gần chừng này thì tự nhích chân tới */
const NUDGE = 1.3
/** Tự chạy cũng phải nhìn cầu một nhịp như người */
const LOOK_MS = 180
/** Cầu cách vai chừng này thì đánh trúng tâm vợt */
const SWEET = 1.1
/** Vung vợt xong còn chờ cầu tới được chừng này */
const ARM_MS = 200

/** Chỗ nên đứng để đón cầu đang bay sang; đánh đôi mà đồng đội gần hơn thì nhường */
export function spotOf(m: Match, w: World, me: Pilot, t: number, at: (seat: number) => Go): Go | null {
  const f = me.incoming(m, w, t)
  if (!m.real || !f) return null
  const p = me.seat
  let ms = f.path.ms
  while (ms > 0 && along(f.path, ms).y < 1.45) ms -= 24
  const c = along(f.path, Math.max(ms, t - f.t0))
  const to = { x: bound(m, p, c.x + sideOf(m.team[p]) * 0.35), z: boundZ(c.z) }
  if (w.n > 1) {
    const far = (q: number) => Math.hypot(at(q).x - to.x, at(q).z - to.z)
    if (m.players.some((q) => q !== p && m.team[q] === m.team[p] && far(q) + 0.3 < far(p))) return null
  }
  return to
}

const toward = (me: Pilot, to: Go): Go => {
  const [dx, dz] = [to.x - me.x, to.z - me.lane]
  return { x: Math.abs(dx) < 0.1 ? 0 : dx, z: Math.abs(dz) < 0.1 ? 0 : dz }
}

/** Đôi chân của người chơi: theo phím bấm, hoặc tự chạy đón cầu rồi về chỗ */
export class Walker {
  private key = ''
  /** Người chơi đang tự lái: 'idle' lúc cầu ở bên kia, 'ball' lúc cầu đang bay sang mình */
  private own: '' | 'idle' | 'ball' = ''

  step(m: Match, w: World, me: Pilot, t: number, go: Go, spot: Go | null, auto: boolean): Go {
    const key = w.k + ':' + w.n
    if (key !== this.key) {
      this.key = key
      this.own = ''
    }
    if (spot && this.own === 'idle') this.own = '' // cầu sang rồi thì lại tự chạy
    if (go.x || go.z) {
      // đang tự chạy thì giữ hướng ngang là để nhắm góc; bấm lên, xuống mới là giành lại đôi chân tới hết đường cầu này
      if (!auto || !spot || go.x || this.own) {
        this.own = spot ? 'ball' : 'idle'
        return go
      }
    }
    if (!auto || this.own) return spot && Math.hypot(spot.x - me.x, spot.z - me.lane) < NUDGE ? toward(me, spot) : STAY
    if (spot) return t < w.flight!.t0 + LOOK_MS ? STAY : toward(me, spot)
    if (!w.n || w.done) return STAY
    const mates = m.players.filter((q) => m.team[q] === m.team[me.seat])
    return toward(me, { x: sideOf(m.team[me.seat]) * 2.9, z: mates.length > 1 ? boxZ(m, w, me.seat) * 1.1 : 0 })
  }
}

/** Còn bao nhiêu ms nữa thì cầu vào đúng tâm vợt nếu đứng ở (x, z); -1 = không tới được */
export function sweetIn(m: Match, w: World, seat: number, x: number, z: number, t: number): number {
  const f = w.flight
  if (!f) return -1
  const side = sideOf(m.team[seat])
  for (let at = Math.max(t, f.t0 + 60); at < f.end; at += 16) {
    const c = along(f.path, at - f.t0)
    if (c.x * side >= 0.03 && gap(m, seat, x, 0, c, c.z - z) <= SWEET) return at - t
  }
  return -1
}

const metres = (d: number) => d.toFixed(1).replace('.', ',') + ' m'

/** Theo dõi đường cầu bay sang mình để hết pha thì nói vì sao mất điểm và sửa thế nào */
export class Coach {
  private id = ''
  private swing = -1
  private inAt = -1
  private outAt = -1
  private left = false
  private dx = 0
  private dz = 0

  watch(m: Match, w: World, me: Pilot, t: number, spot: Go | null) {
    const f = w.flight
    if (!m.real || !f || m.team[f.e.s] === m.team[me.seat] || t > f.end) return
    if (f.e.id !== this.id) {
      this.id = f.e.id
      this.swing = this.inAt = this.outAt = -1
      this.left = false
    }
    if (this.swing < 0 && me.w >= f.t0) this.swing = me.w
    if (me.incoming(m, w, t)) this.left = !spot
    const c = along(f.path, t - f.t0)
    const side = sideOf(m.team[me.seat])
    if (c.x * side >= 0.03 && c.y >= 0.08 && gap(m, me.seat, me.x, me.z(t), c, c.z - me.lane) <= reachOf(m)) {
      if (this.inAt < 0) this.inAt = t
      this.outAt = t
    }
    this.dx = f.path.land + side * 0.3 - me.x
    this.dz = f.path.side - me.lane
  }

  /** Lời khuyên khi đội mình vừa mất điểm. front: đang nhìn về phía lưới, không thì nhìn từ bên hông sân */
  tip(m: Match, w: World, seat: number, front: boolean): string {
    const d = w.done
    const f = w.flight
    const team = m.team[seat]
    if (!m.real || !d || !f || d.team === team) return ''
    if (m.team[d.by] === team) {
      if (d.by !== seat) return 'Đồng đội đánh hỏng quả này'
      if (d.why === 'net') return w.n === 1 ? 'Giao mắc lưới. Bấm Mạnh để cầu bay cao hơn' : 'Cầu mắc lưới. Đánh sớm hơn, lúc cầu còn cao'
      if (d.why === 'serve') return 'Giao sai ô. Phải rơi vào ô vàng chéo bên kia'
      if (!f.e.q && w.n > 1) return 'Ra ngoài vì vung hơi sớm. Chờ vòng khép sát'
      return Math.abs(f.path.side) > wideOf(m) ? 'Cầu ra biên dọc. Bớt giữ hướng khi đứng gần biên' : 'Cầu quá cuối sân. Thử đánh Nhẹ'
    }
    if (d.why !== 'in' || f.e.id !== this.id) return ''
    if (w.n === 1 && w.receiver !== seat) return 'Cú giao này đồng đội phải đỡ'
    if (this.left) return 'Cầu rơi về phía đồng đội'
    if (this.inAt >= 0) {
      if (this.swing < 0) return 'Cầu trong tầm mà chưa vung. Báo sáng là đánh'
      if (this.swing + ARM_MS < this.inAt) return 'Vung sớm quá. Chờ báo sáng rồi đánh'
      if (this.swing > this.outAt) return 'Vung trễ rồi. Vừa báo sáng là đánh ngay'
    }
    const side = sideOf(m.team[seat])
    const far = Math.hypot(this.dx, this.dz)
    if (far < 0.4) return 'Suýt đỡ được. Đánh sớm hơn một chút'
    if (Math.abs(this.dx) >= Math.abs(this.dz)) return `Đứng cách cầu ${metres(far)}. ${this.dx * side > 0 ? 'Lùi sâu hơn' : 'Chạy lên sát lưới hơn'}`
    const way = front ? (this.dz * -side > 0 ? 'sang phải' : 'sang trái') : this.dz > 0 ? 'xuống phía dưới' : 'lên phía trên'
    return `Đứng cách cầu ${metres(far)}. Chạy ${way} hơn`
  }
}
