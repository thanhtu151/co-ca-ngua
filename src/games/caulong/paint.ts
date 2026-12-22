// Vẽ một khung hình "Cầu Lông" bằng canvas 2D: trọn cả sân khi máy không chạy 3D, hoặc chỉ phần chữ và bong bóng phủ lên sân 3D.
import { UP, bubble, floatText, mark, net, player, shade, shuttle, skyArrow, spark, splat, tag, thrown } from './art'
import type { Actor, Spot, Stage } from './stage'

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
export function overlay(g: G, st: Stage, place: Place, hit: (x: number, y: number) => Spot) {
  for (const a of [...st.fans, ...st.actors]) {
    const at = place(a.p, 1.78 + (a.raise ? 0.38 : 0))
    if (at) put(g, at.x, at.y, at.s, () => tag(g, a.label, a.tint, 0))
  }
  const b = st.ball
  if (b && b.age < 800) {
    const at = hit(b.x0, b.y0)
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
  net(g, st.net)
  const b = st.ball
  if (b) shade(g, b.x, Math.max(0.07, 0.17 - b.y * 0.02))
  if (st.mark) mark(g, st.mark.x, st.mark.color, st.pt)
  for (const a of st.actors) {
    const y = a.lane - a.up
    spots.set(a.p, { x: a.x, y, s: 1 })
    shade(g, a.x, 0.3 - a.up * 0.1)
    put(g, a.x, y, big, () => player(g, a.p, a.team, pose(a), st.pt + a.p * 370))
    if (a.splat >= 0)
      put(g, a.x, y, big, () => {
        g.scale(a.face, 1)
        splat(g, a.splat)
      })
    if (a.hold) put(g, a.x + a.face * 0.4 * big, a.lane - 0.72 * big, 1, () => shuttle(g, Math.PI / 2, false))
  }
  if (b) {
    st.trail.forEach((q, i) => {
      const n = st.trail[i + 1]
      if (!n) return
      g.beginPath()
      g.moveTo(q.x, -q.y)
      g.lineTo(n.x, -n.y)
      g.lineCap = 'round'
      g.lineWidth = (b.smash ? 0.24 : 0.11) * ((i + 1) / st.trail.length)
      g.strokeStyle = b.hot ? `rgba(255,${110 + i * 8},30,.85)` : `rgba(255,255,255,${b.smash ? 0.8 : 0.55})`
      g.stroke()
    })
    if (b.y > UP - 0.25) skyArrow(g, b.x)
    put(g, b.x, -b.y, 1.12 * big, () => shuttle(g, b.ang, b.hot))
  }
  overlay(
    g,
    st,
    (seat, h) => {
      const at = spots.get(seat)
      if (!at) return null
      return { x: at.x, y: at.y - h * at.s * (at.s === 1 ? (h > 1.7 ? big : 1) : 1), s: at.s }
    },
    (x, y) => ({ x, y: -y, s: 1 }),
  )
  for (const f of st.funs) {
    if (f.kind !== 'throw') continue
    const [from, to] = [spots.get(f.from), spots.get(f.to)]
    if (from && to) put(g, from.x + (to.x - from.x) * f.p, from.y - 0.8 + (to.y - from.y - 0.3) * f.p - Math.sin(f.p * Math.PI) * 1.1, 1, () => thrown(g, f.flower, f.p * 9))
  }
}
