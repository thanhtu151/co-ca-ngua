// Vẽ vòng "Đấu bóng bay": đối thủ cầm bóng đứng bên kia ruộng, tên bay qua lại, bóng của mình ở cạnh cung
import { critter } from '../baobo/art'
import { INK, SEAT_COLORS, flying } from './art'
import { FLY_MS, type BNState } from './range'
import { REFILL_MS, balloonOf, balloonsAt, crownOf, foeOf, radius, spotOf, type Ev, type Spot } from './battle'

type Ctx = CanvasRenderingContext2D
export interface Frame {
  c: Ctx
  s: BNState
  evs: Ev[]
  me: number
  e: number // giờ trong vòng
  cx: number
  cy: number
  u: number
  W: number
  H: number
  names: string[]
  t: number // giờ máy, cho hoạt cảnh
}

function balloon(c: Ctx, x: number, y: number, r: number, color: string) {
  c.beginPath()
  c.ellipse(x, y, r * 0.92, r * 1.06, 0, 0, 7)
  c.fillStyle = color
  c.fill()
  c.strokeStyle = INK
  c.lineWidth = Math.max(1.6, r * 0.12)
  c.stroke()
  c.beginPath()
  c.moveTo(x, y + r * 1.02)
  c.lineTo(x - r * 0.18, y + r * 1.26)
  c.lineTo(x + r * 0.18, y + r * 1.26)
  c.closePath()
  c.fillStyle = color
  c.fill()
  c.stroke()
  c.beginPath()
  c.ellipse(x - r * 0.35, y - r * 0.42, r * 0.17, r * 0.28, 0.5, 0, 7)
  c.fillStyle = 'rgba(255,255,255,.75)'
  c.fill()
}
/** Bóng nổ: tia văng ra trong 0,35 giây */
function burst(c: Ctx, x: number, y: number, r: number, f: number, color: string) {
  c.lineCap = 'round'
  for (const [w, col] of [[r * 0.42, INK], [r * 0.24, color]] as const) {
    c.strokeStyle = col
    c.lineWidth = Math.max(0, w * (1 - f))
    c.beginPath()
    for (let i = 0; i < 9; i++) {
      const a = (i * Math.PI * 2) / 9 + 0.3
      c.moveTo(x + Math.cos(a) * r * (0.5 + f), y + Math.sin(a) * r * (0.5 + f))
      c.lineTo(x + Math.cos(a) * r * (1 + f * 1.3), y + Math.sin(a) * r * (1 + f * 1.3))
    }
    c.stroke()
  }
}
function label(c: Ctx, text: string, x: number, y: number, size: number, color: string, max = 999) {
  c.font = `800 ${size}px "Baloo 2", system-ui, sans-serif`
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.lineJoin = 'round'
  let show = text
  while (show.length > 3 && c.measureText(show).width > max) show = show.slice(0, -2).trimEnd() + '…'
  c.lineWidth = size * 0.32
  c.strokeStyle = '#fff'
  c.strokeText(show, x, y)
  c.fillStyle = color
  c.fillText(show, x, y)
}

/** Chỗ mũi tên cắm tới trong mắt người xem */
function landing(f: Frame, v: Ev): { x: number; y: number } {
  const { s, me } = f
  if (v.by === me) return s.shots[me][v.n]
  if (v.to < 0) return { x: (((v.by * 37 + v.n * 17) % 11) / 11 - 0.5) * 5, y: -2.6 }
  const p = spotOf(s, me, v.to, v.at)
  if (v.kind === 'pop') return balloonOf(s, p, v.to, v.j, v.at)
  return { x: p.x + (v.n % 2 ? 0.75 : -0.75) * p.k, y: p.y - 1.5 * p.k }
}

export function drawArena(f: Frame) {
  const { c, s, evs, me, e, cx, cy, u, W, names, t } = f
  const X = (x: number) => cx + x * u
  const Y = (y: number) => cy + y * u
  const foes = s.players.filter((p) => p !== me).map((p) => ({ p, spot: spotOf(s, me, p, e) }))
  const crown = crownOf(s)
  const grudge = me >= 0 ? foeOf(evs, me, e) : -1
  const far = foes.filter((q) => q.spot.k < 0.9)
  if (far.length) {
    // hàng sau đứng trên giàn tre
    const w = Math.min(W * 0.5, u * 2.9)
    c.lineCap = 'round'
    for (const [lw, col] of [[11, INK], [6, '#c99358']] as const) {
      c.strokeStyle = col
      c.lineWidth = lw
      c.beginPath()
      for (const k of [-0.94, -0.32, 0.32, 0.94]) {
        c.moveTo(cx + w * k, Y(-0.08))
        c.lineTo(cx + w * k, Y(0.95))
      }
      c.stroke()
      c.lineWidth = lw * 1.5
      c.beginPath()
      c.moveTo(cx - w, Y(-0.05))
      c.lineTo(cx + w, Y(-0.05))
      c.stroke()
    }
  }
  const body = (p: number, spot: Spot) => {
    const { up, back } = balloonsAt(evs, p, e)
    const k = (u * spot.k) / 112
    const x = X(spot.x)
    const y = Y(spot.y)
    const hurt = evs.some((v) => v.kind === 'pop' && v.to === p && e >= v.at && e < v.at + 700)
    const last = s.shots[p].at(-1)
    const loose = last && e >= last.e && e < last.e + 260
    c.fillStyle = 'rgba(40,30,10,.22)'
    c.beginPath()
    c.ellipse(x, y + 2, 34 * k, 8 * k, 0, 0, 7)
    c.fill()
    // dây bóng
    const hand = { x: x - 17 * k, y: y - 47 * k }
    up.forEach((on, j) => {
      if (!on) return
      const b = balloonOf(s, spot, p, j, e)
      c.strokeStyle = 'rgba(58,36,18,.75)'
      c.lineWidth = 1.5
      c.beginPath()
      c.moveTo(hand.x, hand.y)
      c.quadraticCurveTo(X(b.x), (hand.y + Y(b.y)) / 2 + 10 * k, X(b.x), Y(b.y) + radius(spot.k) * u)
      c.stroke()
    })
    c.save()
    c.translate(x, y)
    const flip = spot.x > 0.3 ? -1 : 1
    c.scale(k * flip, k)
    critter(c, p, { squash: loose ? 0.4 : 0.06 + 0.05 * Math.sin(t / 300 + p), tilt: hurt ? Math.sin(t / 40) * 0.12 : 0, face: hurt ? 'dizzy' : back ? 'sad' : loose ? 'effort' : 'ok', flap: 0, t })
    // cung nhỏ cầm tay
    c.lineCap = 'round'
    for (const [lw, col] of [[8, INK], [4, '#c06a22']] as const) {
      c.strokeStyle = col
      c.lineWidth = lw
      c.beginPath()
      c.arc(14, -38, 30, -1.05, 1.05)
      c.stroke()
    }
    c.restore()
    up.forEach((on, j) => {
      if (!on) return
      const b = balloonOf(s, spot, p, j, e)
      balloon(c, X(b.x), Y(b.y), radius(spot.k) * u, SEAT_COLORS[p])
    })
    if (p === crown) label(c, '👑', x, y - 112 * k, 22 * k + 6, INK)
    label(c, names[p] || `Người ${p + 1}`, x, y + 13, Math.max(12, 15 * k + 2), INK, u * 1.25)
    if (back) label(c, `⏳ ${Math.ceil(Math.max(0, back - e) / 1000)}`, x, y + 28, 12, INK)
    else if (p === grudge) label(c, '🎯 Trả đũa', x, y + 29, 13, '#a3220f')
  }
  for (const q of [...foes].sort((a, b) => a.spot.k - b.spot.k)) body(q.p, q.spot)

  for (const v of evs) {
    if (v.kind === 'pop' && v.to !== me && e >= v.at && e < v.at + 350) {
      const spot = spotOf(s, me, v.to, v.at)
      const b = balloonOf(s, spot, v.to, v.j, v.at)
      burst(c, X(b.x), Y(b.y), radius(spot.k) * u, (e - v.at) / 350, SEAT_COLORS[v.to])
    }
    if (v.to === me || e < v.e || e > v.at + 260) continue
    // tên bay giữa những người khác, hoặc tên của mình
    const g = (e - v.e) / FLY_MS
    const to = landing(f, v)
    const own = v.by === me
    const from = own ? { x: 0, y: (f.H * 0.8 - cy) / u } : { x: spotOf(s, me, v.by, v.e).x, y: spotOf(s, me, v.by, v.e).y - 0.45 }
    const lift = own ? 0.45 : 0.7
    const x = from.x + (to.x - from.x) * g
    const y = from.y + (to.y - from.y) * g - Math.sin(Math.min(1, g) * Math.PI) * lift
    if (g > 1 && v.kind === 'pop') continue
    c.globalAlpha = g > 1 ? Math.max(0, 1 - (g - 1) * 3.6) : 1
    const a = Math.atan2(to.y - from.y - Math.cos(Math.min(1, g) * Math.PI) * Math.PI * lift, to.x - from.x)
    flying(c, X(x), Y(y), a, (own ? 1.1 * (1 - Math.min(1, g) * 0.7) : 0.32) * (u / 78), SEAT_COLORS[v.by])
    c.globalAlpha = 1
  }
}

/** Phần của mình, vẽ đè lên cung: ba quả bóng và những mũi tên đang bay tới */
export function drawMine(f: Frame, x0: number) {
  const { c, s, evs, me, e, cx, cy, u, H, names, t } = f
  const { up, back } = balloonsAt(evs, me, e)
  const r = Math.min(24, u * 0.27)
  // chừa chỗ cho hai nút Né ở hai góc
  const room = Math.max(0, f.W / 2 - 104 - r * 3.3)
  const bx = cx + Math.max(-room, Math.min(room, x0 - cx))
  const at = (j: number) => ({ x: bx + (j - 1) * r * 2.3 + Math.sin(t / 600 + j * 2) * 3, y: H - r * 1.7 + Math.sin(t / 480 + j) * 3 })
  up.forEach((on, j) => {
    if (on) balloon(c, at(j).x, at(j).y, r, SEAT_COLORS[me])
  })
  if (back) label(c, `⏳ ${Math.ceil(Math.min(REFILL_MS, Math.max(0, back - e)) / 1000)}`, bx, H - r * 1.7, 16, INK)
  for (const v of evs) {
    if (v.to !== me || v.by === me || e < v.e) continue
    const j = v.j < 0 ? 1 : v.j
    if (v.kind === 'pop' && e >= v.at) {
      if (e < v.at + 350) burst(c, at(j).x, at(j).y, r, (e - v.at) / 350, SEAT_COLORS[me])
      continue
    }
    const g = (e - v.e) / FLY_MS
    if (g > 1.15) continue
    // tên to dần khi lao về phía mình; trượt hay đã né thì vụt qua bên cạnh
    const src = spotOf(s, me, v.by, v.e)
    const sx = cx + src.x * u
    const sy = cy + (src.y - 0.45) * u
    const side = v.kind === 'pop' ? 0 : (v.n % 2 ? 1 : -1) * u * 1.5
    const ex = at(j).x + side
    const ey = at(j).y - 20
    const x = sx + (ex - sx) * g * g
    const y = sy + (ey - sy) * g * g - Math.sin(Math.min(1, g) * Math.PI) * u * 0.5
    flying(c, x, y, Math.atan2(ey - sy, ex - sx), (0.35 + g * g * 1.1) * (u / 78), SEAT_COLORS[v.by])
    if (v.kind === 'pop') label(c, `${names[v.by] || ''} bắn bạn!`, Math.max(90, Math.min(f.W - 90, sx)), sy - u * 0.15, 15, '#a3220f', 170)
  }
}
