// Vẽ một khung hình "Cầu Lông" bằng canvas 2D: trọn cả sân khi máy không chạy 3D, hoặc chỉ phần chữ và bong bóng phủ lên sân 3D.
import { TEAM_COLORS } from './look'
import { DOWN, UP, VIEW_W, bubble, floatText, mark, net, player, shade, shuttle, skyArrow, spark, splat, tag, thrown } from './art'
import { HALF, SHORT, WIDE } from './world'
import { flatLane, type Actor, type Spot, type Stage } from './stage'

type G = CanvasRenderingContext2D
/** Chỗ nằm trên đầu một ghế, cách mặt sân h mét */
export type Place = (seat: number, h: number) => Spot | null

function put(g: G, x: number, y: number, s: number, fn: () => void) {
  g.save()
  g.translate(x, y)
  g.scale(s, s)
  fn()
  g.restore()
}

/** Tên, tia chạm vợt, chữ và cảm xúc */
export function overlay(g: G, st: Stage, place: Place, hit: (x: number, y: number, z: number) => Spot) {
  const b = st.ball
  const fly = b && hit(b.x, b.y, b.z)
  for (const a of [...st.fans, ...st.actors]) {
    const at = place(a.p, 1.78 + (a.raise ? 0.38 : 0))
    if (!at) continue
    // cầu bay ngang bảng tên thì tên mờ đi
    const hides = fly && Math.abs(fly.x - at.x) < 0.75 * at.s && Math.abs(fly.y - at.y) < 0.4 * at.s
    g.globalAlpha = hides ? 0.25 : 1
    put(g, at.x, at.y, at.s, () => tag(g, a.label, a.tint, 0))
    g.globalAlpha = 1
  }
  // cầu bay cao khỏi khung thì có mũi tên chỉ
  if (fly && fly.y < -UP - 0.05) skyArrow(g, Math.max(-VIEW_W / 2 + 0.4, Math.min(VIEW_W / 2 - 0.4, fly.x)))
  if (b && b.age < 800) {
    const at = hit(b.x0, b.y0, b.z0)
    if (b.age < 260) put(g, at.x, at.y, at.s, () => spark(g, Math.max(0, b.age) / 260, b.smash))
    if (b.text) put(g, at.x, at.y, at.s, () => floatText(g, b.text, b.smash ? '#e2483d' : '#1f7a4a', Math.max(0, b.age) / 800))
  }
  for (const f of st.funs) {
    if (f.kind === 'throw') continue
    const at = place(f.kind === 'thanks' ? f.to : f.from, f.kind === 'emote' ? 2.05 : 1.75)
    if (!at) continue
    if (f.kind === 'emote') put(g, at.x + 0.66 * at.s, at.y, at.s, () => bubble(g, f.text, 0, f.p))
    else put(g, at.x, at.y, at.s, () => floatText(g, f.text, f.color, f.p))
  }
  if (st.map) court(g, st)
  if (st.guide) guide(g, st.guide, st.small ? 1.5 : 1)
}

/** Sơ đồ sân nhìn từ trên xuống, phía mình ở dưới */
function court(g: G, st: Stage) {
  const k = st.small ? 0.3 : 0.23
  const [w, h] = [(WIDE + 0.45) * 2 * k, (HALF + 0.6) * 2 * k]
  put(g, -VIEW_W / 2 + w / 2 + 0.18, DOWN - h / 2 - 0.18, 1, () => {
    const f = -st.mySide
    const at = (x: number, z: number): [number, number] => [f * z * k, -f * x * k]
    const dot = (x: number, z: number, r: number, fill: string) => {
      g.beginPath()
      g.arc(...at(x, z), r * k, 0, Math.PI * 2)
      g.fillStyle = fill
      g.fill()
      g.stroke()
    }
    g.fillStyle = 'rgba(31,110,72,.88)'
    g.strokeStyle = '#3a2412'
    g.lineWidth = 0.05
    g.fillRect(-w / 2, -h / 2, w, h)
    g.strokeRect(-w / 2, -h / 2, w, h)
    g.strokeStyle = 'rgba(255,255,255,.75)'
    g.lineWidth = 0.025
    g.strokeRect(-st.wide * k, -HALF * k, st.wide * 2 * k, HALF * 2 * k)
    g.beginPath()
    g.moveTo(-w / 2, 0)
    g.lineTo(w / 2, 0)
    g.lineWidth = 0.05
    g.stroke()
    g.strokeStyle = '#3a2412'
    g.lineWidth = 0.025
    for (const a of st.actors) dot(a.x, a.z, a.me ? 0.6 : 0.45, a.me ? '#ffe45c' : TEAM_COLORS[a.team])
    if (st.mark) {
      g.beginPath()
      g.arc(...at(st.mark.x, st.mark.z), 0.7 * k, 0, Math.PI * 2)
      g.strokeStyle = '#ffe45c'
      g.lineWidth = 0.05
      g.stroke()
      g.strokeStyle = '#3a2412'
      g.lineWidth = 0.025
    }
    if (st.ball) dot(st.ball.x, st.ball.z, 0.32, '#fff')
  })
}

/** Mũi tên chỉ hướng chạy tới chỗ đón cầu; tới nơi thì báo đánh */
function guide(g: G, w: NonNullable<Stage['guide']>, s: number) {
  put(g, w.at, DOWN - 0.55 * s, s, () => {
    const far = Math.hypot(w.x, w.y)
    const ready = w.hit || far < 0.4
    g.lineJoin = 'round'
    g.lineWidth = 0.05
    g.strokeStyle = '#3a2412'
    g.fillStyle = w.hit ? '#ff8a1f' : ready ? '#7fd67f' : 'rgba(255,255,255,.92)'
    g.beginPath()
    g.arc(0, 0, w.hit ? 0.42 : 0.34, 0, Math.PI * 2)
    g.fill()
    g.stroke()
    if (w.ring >= 0) {
      // vòng khép sát là đúng nhịp
      g.beginPath()
      g.arc(0, 0, 0.42 + w.ring * 0.75, 0, Math.PI * 2)
      g.lineWidth = 0.07
      g.strokeStyle = w.hit ? '#ff8a1f' : '#ffe45c'
      g.stroke()
      g.lineWidth = 0.05
      g.strokeStyle = '#3a2412'
    }
    if (ready) {
      g.fillStyle = '#3a2412'
      g.font = `800 ${w.hit ? 0.25 : 0.2}px "Be Vietnam Pro", system-ui, sans-serif`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(w.hit ? 'Đánh!' : 'Chờ', 0, 0.01)
      return
    }
    g.rotate(Math.atan2(-w.y, w.x))
    g.fillStyle = '#e2483d'
    g.beginPath()
    for (const [x, y] of [[0.25, 0], [0.02, -0.2], [0.02, -0.08], [-0.2, -0.08], [-0.2, 0.08], [0.02, 0.08], [0.02, 0.2]]) g.lineTo(x, y)
    g.closePath()
    g.fill()
    g.stroke()
  })
}

/** Trọn sân vẽ phẳng, nhìn ngang. Phông nền đã vẽ sẵn bên dưới. */
export function flat(g: G, st: Stage) {
  const big = st.small ? 1.28 : 1 // màn hình nhỏ thì vẽ người và cầu to hơn cho dễ nhìn
  const spots = new Map<number, Spot>()
  const pose = (a: Actor) => ({ ...a, air: a.up > 0.05 })
  for (const a of st.fans) {
    spots.set(a.p, { x: a.x, y: -0.45, s: 0.74 })
    put(g, a.x, -0.45, 0.74, () => player(g, a.p, a.team, pose(a), st.pt + a.p * 410))
  }
  const deep = (z: number) => (st.real ? flatLane(z) : 0)
  if (st.real) {
    // vạch giữa ô giao cầu và ô phải giao vào
    g.strokeStyle = 'rgba(255,255,255,.8)'
    g.lineWidth = 0.03
    for (const s of [-1, 1]) {
      g.beginPath()
      g.moveTo(s * SHORT, deep(0))
      g.lineTo(s * 5.2, deep(0))
      g.stroke()
    }
    if (st.box) {
      const { x, z } = st.box
      g.fillStyle = `rgba(255,228,92,${0.4 + Math.sin(st.pt / 200) * 0.12})`
      g.fillRect(x[0], deep(z[0]), x[1] - x[0], deep(z[1]) - deep(z[0]))
    }
  }
  net(g, st.net)
  const b = st.ball
  if (b) put(g, 0, deep(b.z), 1, () => shade(g, b.x, Math.max(0.07, 0.17 - b.y * 0.02)))
  if (st.mark) put(g, 0, deep(st.mark.z), 1, () => mark(g, st.mark!.x, st.mark!.color, st.pt))
  for (const a of st.real ? [...st.actors].sort((p, q) => p.z - q.z) : st.actors) {
    const y = a.lane - a.up
    spots.set(a.p, { x: a.x, y, s: 1 })
    put(g, 0, st.real ? a.lane : 0, 1, () => shade(g, a.x, 0.3 - a.up * 0.1))
    put(g, a.x, y, big, () => player(g, a.p, a.team, pose(a), st.pt + a.p * 370))
    if (a.splat >= 0)
      put(g, a.x, y, big, () => {
        g.scale(a.face, 1)
        splat(g, a.splat)
      })
    if (a.hold) put(g, a.x + a.face * 0.4 * big, a.lane - 0.72 * big, 0.68, () => shuttle(g, Math.PI / 2, false))
  }
  if (b) {
    st.trail.forEach((q, i) => {
      const n = st.trail[i + 1]
      if (!n) return
      g.beginPath()
      g.moveTo(q.x, deep(q.z) - q.y)
      g.lineTo(n.x, deep(n.z) - n.y)
      g.lineCap = 'round'
      g.lineWidth = (b.smash ? 0.18 : 0.1) * ((i + 1) / st.trail.length)
      g.strokeStyle = b.hot ? `rgba(255,${110 + i * 8},30,.85)` : `rgba(255,255,255,${b.smash ? 0.9 : 0.75})`
      g.stroke()
    })
    put(g, b.x, deep(b.z) - b.y, 0.7 * big, () => shuttle(g, b.ang, b.hot))
  }
  overlay(
    g,
    st,
    (seat, h) => {
      const at = spots.get(seat)
      if (!at) return null
      return { x: at.x, y: at.y - h * at.s * (at.s === 1 ? (h > 1.7 ? big : 1) : 1), s: at.s }
    },
    (x, y, z) => ({ x, y: deep(z) - y, s: 1 }),
  )
  for (const f of st.funs) {
    if (f.kind !== 'throw') continue
    const [from, to] = [spots.get(f.from), spots.get(f.to)]
    if (from && to) put(g, from.x + (to.x - from.x) * f.p, from.y - 0.8 + (to.y - from.y - 0.3) * f.p - Math.sin(f.p * Math.PI) * 1.1, 1, () => thrown(g, f.flower, f.p * 9))
  }
}
