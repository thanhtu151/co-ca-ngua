// Hình vẽ canvas cho Nhảy Bao Bố: thú trong bao bố, sân đình, vũng bùn, giỏ quà, vỏ chuối
import { drawHead } from '../../look/draw'
import { lookOf } from '../../look/look'
import { skinOf } from '../../look/shapes'

export const INK = '#3a2412'
/** Màu dây buộc bao, trùng màu ghế ở phòng chờ */
export const SEAT_COLORS = ['#F59E2B', '#E2483D', '#2FA05A', '#8A5CD1', '#2D9CDB', '#E86FB0', '#8A6A44', '#1F9E89']

type Ctx = CanvasRenderingContext2D
type Ears = 'cat' | 'rabbit' | 'round' | 'frog' | 'dog' | 'pig' | 'duck'
interface Look {
  body: string
  ears: Ears
  earIn: string
}
const LOOKS: Look[] = [
  { body: '#f7b25c', ears: 'cat', earIn: '#ffd9c9' },
  { body: '#fdf6ee', ears: 'rabbit', earIn: '#ffc2cf' },
  { body: '#b97a4a', ears: 'round', earIn: '#e7b98f' },
  { body: '#8fce6a', ears: 'frog', earIn: '#8fce6a' },
  { body: '#e6c79c', ears: 'dog', earIn: '#a9713f' },
  { body: '#f9b4c0', ears: 'pig', earIn: '#f08ba0' },
  { body: '#ffe07a', ears: 'duck', earIn: '#f39a2b' },
  { body: '#ffffff', ears: 'round', earIn: '#3b3533' },
]

const paths = new Map<string, Path2D>()
function P(d: string): Path2D {
  let p = paths.get(d)
  if (!p) paths.set(d, (p = new Path2D(d)))
  return p
}
function shape(c: Ctx, d: string, fill: string | null, stroke: string | null = INK, w = 3) {
  const p = P(d)
  if (fill) {
    c.fillStyle = fill
    c.fill(p)
  }
  if (stroke) {
    c.strokeStyle = stroke
    c.lineWidth = w
    c.stroke(p)
  }
}
function oval(c: Ctx, x: number, y: number, rx: number, ry: number, fill: string | null, stroke: string | null = null, w = 3, rot = 0) {
  c.beginPath()
  c.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), rot, 0, 7)
  if (fill) {
    c.fillStyle = fill
    c.fill()
  }
  if (stroke) {
    c.strokeStyle = stroke
    c.lineWidth = w
    c.stroke()
  }
}

function ears(c: Ctx, l: Look, flap: number) {
  switch (l.ears) {
    case 'cat':
      shape(c, 'M-23 -84 L-22 -110 L-5 -96 Z', l.body)
      shape(c, 'M23 -84 L22 -110 L5 -96 Z', l.body)
      break
    case 'rabbit':
      for (const s of [-1, 1]) {
        c.save()
        c.translate(s * 9, -94)
        c.rotate(s * 0.12 - flap)
        oval(c, 0, -17, 7.5, 21, l.body, INK)
        oval(c, 0, -16, 3, 13, l.earIn)
        c.restore()
      }
      break
    case 'round':
      oval(c, -19, -93, 9.5, 9.5, l.earIn, INK)
      oval(c, 19, -93, 9.5, 9.5, l.earIn, INK)
      break
    case 'frog':
      oval(c, -13, -96, 10.5, 10.5, l.body, INK)
      oval(c, 13, -96, 10.5, 10.5, l.body, INK)
      break
    case 'dog':
      for (const s of [-1, 1]) {
        c.save()
        c.translate(s * 20, -92)
        c.scale(s, 1)
        c.rotate(-0.1 - Math.abs(flap) * 1.6)
        shape(c, 'M-4 0 Q18 2 13 28 Q4 30 0 14 Z', l.earIn)
        c.restore()
      }
      break
    case 'pig':
      shape(c, 'M-23 -86 L-25 -104 L-7 -97 Z', l.earIn)
      shape(c, 'M23 -86 L25 -104 L7 -97 Z', l.earIn)
      break
    case 'duck':
      shape(c, 'M-4 -96 Q-10 -112 2 -110 Q0 -104 8 -106 Q8 -98 4 -96 Z', l.body)
      break
  }
}

export interface CritterPose {
  squash: number // 0 thẳng .. 1 thu mình lấy đà; âm = vươn người
  tilt: number // radian
  face: 'ok' | 'effort' | 'dizzy' | 'happy' | 'sad'
  flap: number
  t: number
}

/** Đầu của người ngồi ghế này, tâm khoảng (0, -72); dùng cả ở thanh tiến trình */
export function head(c: Ctx, seat: number, face: CritterPose['face'], flap = 0) {
  const look = lookOf(seat)
  if (look) drawHead(c, look, { x: 0, y: -74, r: 28, accent: SEAT_COLORS[seat % SEAT_COLORS.length], mood: face, turn: 0.2 })
  else animal(c, seat, face, flap)
}

function animal(c: Ctx, seat: number, face: CritterPose['face'], flap = 0) {
  const l = LOOKS[seat % LOOKS.length]
  const panda = seat % LOOKS.length === 7
  c.lineJoin = c.lineCap = 'round'
  ears(c, l, flap)
  oval(c, 0, -74, 28, 26, l.body, INK)
  if (panda) {
    oval(c, 0, -76, 7, 8, l.earIn)
    oval(c, 19, -76, 6.5, 8, l.earIn)
  }
  const eye = panda ? '#fff' : INK
  if (face === 'effort') {
    shape(c, 'M-5 -82 L3 -77 L-5 -73', null, eye)
    shape(c, 'M24 -82 L16 -77 L24 -73', null, eye)
  } else if (face === 'dizzy') {
    shape(c, 'M-4 -81 L4 -73 M4 -81 L-4 -73 M15 -81 L23 -73 M23 -81 L15 -73', null, eye, 2.6)
  } else if (face === 'happy') {
    shape(c, 'M-5 -75 Q0 -82 5 -75 M14 -75 Q19 -82 24 -75', null, eye)
  } else {
    oval(c, 0, -77, 3.6, 3.8, eye)
    oval(c, 19, -77, 3.6, 3.8, eye)
  }
  if (l.ears === 'duck') shape(c, 'M5 -71 Q20 -75 28 -68 Q18 -61 5 -65 Z', l.earIn)
  else if (l.ears === 'pig') {
    oval(c, 10, -67, 8, 5.8, l.earIn, INK)
    shape(c, 'M7.5 -67 v.1 M12.5 -67 v.1', null)
  } else if (face === 'happy') shape(c, 'M4 -68 Q10 -57 16 -68 Z', '#8a3b2c')
  else if (face === 'dizzy' || face === 'sad') shape(c, 'M5 -62 Q10 -67 15 -62', null)
  else shape(c, 'M5 -67 Q10 -62 15 -67', null)
  oval(c, -9, -68, 4, 3.4, 'rgba(255,125,105,.5)')
  oval(c, 24, -68, 3, 3.2, 'rgba(255,125,105,.5)')
}

/** Một con thú đứng trong bao, chân ở gốc toạ độ, cao khoảng 110, quay mặt sang phải */
export function critter(c: Ctx, seat: number, p: CritterPose) {
  const l = LOOKS[seat % LOOKS.length]
  const color = SEAT_COLORS[seat % SEAT_COLORS.length]
  const look = lookOf(seat)
  const paw = look ? skinOf(look) : seat % LOOKS.length === 7 ? l.earIn : l.body
  c.save()
  c.lineJoin = c.lineCap = 'round'
  c.rotate(p.tilt)
  c.scale(1 + p.squash * 0.2, 1 - p.squash * 0.3)
  // đầu nhô khỏi miệng bao, thu mình thì tụt xuống
  c.save()
  c.translate(0, p.squash * 9)
  head(c, seat, p.face, p.flap)
  c.restore()
  // bao bố
  shape(c, 'M-27 -50 Q-34 -24 -29 -3 Q-26 3 -14 1 Q0 -4 14 1 Q26 3 29 -3 Q34 -24 27 -50 Q0 -42 -27 -50 Z', '#d8ab6c')
  c.save()
  c.clip(P('M-27 -50 Q-34 -24 -29 -3 Q-26 3 -14 1 Q0 -4 14 1 Q26 3 29 -3 Q34 -24 27 -50 Q0 -42 -27 -50 Z'))
  shape(c, 'M-34 -36 L6 4 M-34 -22 L-8 4 M-24 -48 L28 4 M-8 -48 L34 -6 M8 -48 L34 -22 M34 -36 L-6 4 M34 -22 L8 4 M24 -48 L-28 4 M8 -48 L-34 -6 M-8 -48 L-34 -22', null, 'rgba(122,78,34,.22)', 1.6)
  c.fillStyle = 'rgba(90,54,20,.16)'
  c.fillRect(-40, -50, 17, 60)
  c.restore()
  // miếng vá và viền miệng bao theo màu ghế
  shape(c, 'M-2 -30 h17 v16 h-17 Z', color, INK, 2)
  shape(c, 'M1 -30 v-3 M7 -30 v-3 M12 -30 v-3 M1 -14 v3 M7 -14 v3 M12 -14 v3', null, INK, 1.8)
  shape(c, 'M-29 -53 Q0 -43 29 -53 L28 -43 Q0 -34 -28 -43 Z', color)
  // hai tay nắm miệng bao
  oval(c, -17, -47, 7.5, 6, paw, INK, 2.6)
  oval(c, 20, -47, 7.5, 6, paw, INK, 2.6)
  c.restore()
  if (p.face === 'dizzy') {
    c.save()
    c.rotate(p.tilt)
    for (let i = 0; i < 3; i++) {
      const a = p.t / 260 + (i * Math.PI * 2) / 3
      star(c, Math.cos(a) * 30, -104 + Math.sin(a) * 8, 6)
    }
    c.restore()
  }
}

export function star(c: Ctx, x: number, y: number, r: number, fill = '#ffd84d') {
  c.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2
    const q = i % 2 ? r * 0.45 : r
    c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q)
  }
  c.closePath()
  c.fillStyle = fill
  c.fill()
  c.strokeStyle = INK
  c.lineWidth = 1.5
  c.stroke()
}

/** Vũng bùn dài w, tâm (0,0); h = nửa bề dày trên màn hình */
export function mudPatch(c: Ctx, w: number, h: number, t: number, i: number) {
  oval(c, 0, 0, w / 2, h, '#7b4e2b', '#5b371c', 2.5)
  oval(c, -w * 0.08, -h * 0.18, w * 0.36, h * 0.55, '#95633a')
  oval(c, -w * 0.18, -h * 0.35, w * 0.12, h * 0.16, 'rgba(255,235,205,.55)')
  const b = (t / 900 + i * 0.37) % 1
  oval(c, w * 0.18, h * 0.1, 1.5 + b * 4, 1 + b * 2.4, null, `rgba(60,34,14,${1 - b})`, 1.6)
}

export function basket(c: Ctx, k: number, t: number) {
  c.save()
  c.scale(k, k)
  oval(c, 0, 1, 20, 5, 'rgba(58,36,18,.2)')
  c.translate(0, Math.sin(t / 300) * 1.5)
  shape(c, 'M-14 -14 Q-13 -30 0 -30 Q13 -30 14 -14', null, '#8a5a2c', 3.5)
  // hộp quà ló ra khỏi giỏ
  shape(c, 'M-11 -27 H11 V-12 H-11 Z', '#e86fb0', INK, 2.2)
  shape(c, 'M0 -27 V-12', null, '#fff', 3.2)
  shape(c, 'M0 -27 Q-11 -37 -10 -28 Q-8 -25 0 -27 Q8 -25 10 -28 Q11 -37 0 -27 Z', '#ffd84d', INK, 2)
  shape(c, 'M-19 -15 H19 L14 0 H-14 Z', '#e2a659')
  shape(c, 'M-17 -8 H17 M-9 -15 L-7 0 M0 -15 V0 M9 -15 L7 0', null, '#a8713a', 1.8)
  c.restore()
}

export function peel(c: Ctx, k: number, x = 0, y = 0, rot = 0) {
  c.save()
  c.translate(x, y)
  c.rotate(rot)
  c.scale(k, k)
  c.lineJoin = 'round'
  shape(c, 'M-3 -17 Q-7 -8 -21 -1 Q-22 5 -13 3 Q-4 1 0 -5 Q-2 3 5 6 Q9 6 8 0 Q7 -5 5 -7 Q12 -2 20 1 Q25 -1 19 -6 Q9 -10 4 -17 Z', '#ffd84d', INK, 2.4)
  shape(c, 'M-3 -17 L-2 -22 L3 -22 L4 -17 Z', '#8a6a2c', INK, 2)
  c.restore()
}

/** Lò xo có đệm đỏ; wob = độ rung sau khi vừa bật */
export function springPad(c: Ctx, x: number, y: number, k: number, wob: number) {
  c.save()
  c.translate(x, y)
  c.scale(k, k)
  c.lineJoin = c.lineCap = 'round'
  oval(c, 0, 2, 27, 6, 'rgba(58,36,18,.22)')
  oval(c, 0, 0, 20, 5, '#5f7f96', INK, 2.4)
  const top = -17 - wob * 22
  c.beginPath()
  c.moveTo(-12, -1)
  for (let i = 1; i <= 5; i++) c.lineTo(i % 2 ? 12 : -12, -1 + ((top + 1) * i) / 5)
  c.strokeStyle = INK
  c.lineWidth = 6
  c.stroke()
  c.strokeStyle = '#dfe9ef'
  c.lineWidth = 3
  c.stroke()
  oval(c, 0, top, 24, 6.5, '#2d8fd5', INK, 2.6)
  shape(c, `M-8 ${top + 1} L0 ${top - 3} L8 ${top + 1}`, null, '#fff', 2.6)
  c.restore()
}

/** Bẫy đấm: hộp gỗ có găng đỏ; out = 1 lúc găng vừa bật ra */
export function fistTrap(c: Ctx, x: number, y: number, k: number, out: number, t: number) {
  c.save()
  c.translate(x, y)
  c.scale(k, k)
  c.lineJoin = c.lineCap = 'round'
  oval(c, 2, 2, 24, 6, 'rgba(58,36,18,.22)')
  const gx = -4 - out * 34
  const gy = -23 - out * 16 + Math.sin(t / 240) * 1.2 * (1 - out)
  if (out > 0) shape(c, `M4 -14 L${(gx * 0.3).toFixed(1)} -30 L${(gx * 0.5).toFixed(1)} -16 L${gx.toFixed(1)} ${gy.toFixed(1)}`, null, '#8d9aa3', 4)
  shape(c, 'M-15 -16 H19 V0 H-15 Z', '#b9793f')
  shape(c, 'M-15 -8 H19 M2 -16 V0', null, '#7f4c20', 1.8)
  oval(c, gx, gy, 13, 11, '#e2341f', INK, 2.6)
  oval(c, gx + 7, gy + 7, 5.5, 4.5, '#e2341f', INK, 2.2)
  oval(c, gx - 4, gy - 4, 4, 2.6, 'rgba(255,255,255,.65)')
  c.restore()
}

/** Dây thừng có thòng lọng; slack = độ chùng */
export function rope(c: Ctx, x0: number, y0: number, x1: number, y1: number, k: number, slack: number, t: number) {
  c.save()
  c.lineCap = 'round'
  c.beginPath()
  c.moveTo(x0, y0)
  c.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 - slack * 90 * k, x1, y1)
  c.moveTo(x1 + 19 * k, y1)
  c.ellipse(x1, y1, 19 * k, 9 * k, slack ? Math.sin(t / 70) * 0.35 : 0, 0, 7)
  c.strokeStyle = INK
  c.lineWidth = 7 * k
  c.stroke()
  c.strokeStyle = '#f0c987'
  c.lineWidth = 3.6 * k
  c.stroke()
  c.restore()
}

/** Bong bóng khiên quanh người, sắp hết thì mờ dần (không chớp để khỏi nhức mắt) */
export function shield(c: Ctx, x: number, y: number, k: number, t: number, left: number) {
  c.save()
  c.globalAlpha = Math.min(1, 0.25 + left / 2000)
  const r = (58 + Math.sin(t / 300) * 1.5) * k
  oval(c, x, y, r * 0.86, r, 'rgba(150,215,255,.13)', '#2d8fd5', 3)
  oval(c, x - r * 0.4, y - r * 0.5, r * 0.12, r * 0.24, 'rgba(255,255,255,.8)', null, 0, 0.5)
  c.restore()
}

/** Vệt gió sau lưng lúc bay xa, đốt pháo thì có thêm lửa */
export function trail(c: Ctx, x: number, y: number, k: number, t: number, fire: boolean) {
  c.save()
  c.translate(x, y)
  c.scale(k, k)
  c.lineCap = 'round'
  for (let i = 0; i < 4; i++) {
    const dx = 36 + ((t / 5 + i * 17) % 26)
    shape(c, `M${(-dx).toFixed(1)} ${i * 15 - 24} h-26`, null, 'rgba(255,255,255,.9)', 3.5)
  }
  if (fire) {
    const f = 1 + Math.sin(t / 45) * 0.12
    c.translate(-26, 14)
    c.scale(f, 1)
    oval(c, -18, 0, 20, 9, '#ff8a2b', INK, 2.2)
    oval(c, -12, 0, 12, 5.5, '#ffe07a')
    shape(c, 'M-4 -9 H20 L30 0 L20 9 H-4 Z', '#e2341f', INK, 2.4)
    shape(c, 'M6 -9 V9', null, '#fff', 3)
  }
  c.restore()
}

// ---------------------------------------------------------------- cảnh nền

/** Nền trời, đồi, nhà, khán giả. cam = mét ở mép trái, m = px mỗi mét, g = mép trên đường đua */
export function backdrop(c: Ctx, w: number, g: number, cam: number, m: number, t: number, cheer: number, tint = ['#8fd4f2', '#e4f6f2']) {
  const sky = c.createLinearGradient(0, 0, 0, g)
  sky.addColorStop(0, tint[0])
  sky.addColorStop(1, tint[1])
  c.fillStyle = sky
  c.fillRect(0, 0, w, g + 2)
  const s = g / 150
  oval(c, w * 0.82, 34 * s, 19 * s, 19 * s, '#ffe28a')
  oval(c, w * 0.82, 34 * s, 27 * s, 27 * s, 'rgba(255,226,138,.35)')
  tile(cam * m * 0.06 + t / 160, 260 * s, w, (x, i) => {
    const y = (24 + (i % 3) * 13) * s
    c.fillStyle = 'rgba(255,255,255,.9)'
    c.beginPath()
    c.ellipse(x + 40 * s, y, 26 * s, 9 * s, 0, 0, 7)
    c.ellipse(x + 30 * s, y - 7 * s, 13 * s, 10 * s, 0, 0, 7)
    c.ellipse(x + 48 * s, y - 9 * s, 15 * s, 12 * s, 0, 0, 7)
    c.fill()
  })
  tile(cam * m * 0.14, 330 * s, w, (x) => {
    oval(c, x + 100 * s, g, 150 * s, 74 * s, '#b4dfa0')
    oval(c, x + 265 * s, g, 120 * s, 56 * s, '#a5d68f')
  })
  // luỹ tre và mái đình
  tile(cam * m * 0.34, 380 * s, w, (x, i) => {
    house(c, x + 95 * s, g - 12 * s, s, i % 2 === 0)
    for (let k = 0; k < 4; k++) bamboo(c, x + (205 + k * 34) * s, g - 8 * s, s * (0.85 + ((i + k) % 3) * 0.12), t + k * 700)
  })
  c.fillStyle = '#86c566'
  c.fillRect(0, g - 16 * s, w, 18 * s)
  // cờ dây
  const step = 34 * s
  tile(cam * m * 0.8, step * 6, w, (x) => {
    c.beginPath()
    c.moveTo(x, 8 * s)
    c.quadraticCurveTo(x + step * 3, 34 * s, x + step * 6, 8 * s)
    c.strokeStyle = INK
    c.lineWidth = 1.6
    c.stroke()
    for (let k = 0; k < 6; k++) {
      const u = (k + 0.5) / 6
      const y = 8 * s + 52 * s * u * (1 - u)
      const sway = Math.sin(t / 400 + k) * 2 * s
      c.beginPath()
      c.moveTo(x + u * step * 6 - 7 * s, y)
      c.lineTo(x + u * step * 6 + 7 * s, y)
      c.lineTo(x + u * step * 6 + sway, y + 15 * s)
      c.closePath()
      c.fillStyle = ['#e2483d', '#f6c23e', '#2d8fd5', '#fff', '#2fa05a', '#e86fb0'][k]
      c.fill()
      c.lineWidth = 1.3
      c.stroke()
    }
  })
  // khán giả sau hàng rào tre
  const gap = Math.max(34, m * 0.62)
  tile(cam * m, gap, w, (x, i) => {
    const hop = Math.max(0, Math.sin(t / (cheer ? 110 : 260) + i * 1.9)) * (cheer ? 9 : 3) * s
    c.save()
    c.translate(x + gap / 2, g + 18 * s - hop)
    c.scale(0.4 * s, 0.4 * s)
    if (i % 3 === 0) flag(c, SEAT_COLORS[((i % 8) + 8) % 8], t + i * 300)
    animal(c, (((i * 5) % 8) + 8) % 8, i % 2 ? 'happy' : 'ok')
    c.restore()
  })
  c.fillStyle = '#c99655'
  c.strokeStyle = INK
  c.lineWidth = 1.6
  tile(cam * m, 26 * s, w, (x) => {
    c.beginPath()
    c.roundRect(x + 9 * s, g - 15 * s, 6 * s, 17 * s, 2)
    c.fill()
    c.stroke()
  })
  for (const y of [-11, -4]) {
    c.fillRect(0, g + y * s, w, 3.6 * s)
    c.beginPath()
    c.moveTo(0, g + y * s)
    c.lineTo(w, g + y * s)
    c.moveTo(0, g + (y + 3.6) * s)
    c.lineTo(w, g + (y + 3.6) * s)
    c.stroke()
  }
}

/** Lặp một hình theo chiều ngang; off = quãng đã cuộn, i = số thứ tự cố định của hình */
function tile(off: number, step: number, w: number, draw: (x: number, i: number) => void) {
  const from = Math.floor(off / step) - 1
  for (let i = from; i * step - off < w + step; i++) draw(i * step - off, i < 0 ? 1000 + i : i)
}

function flag(c: Ctx, color: string, t: number) {
  const k = Math.sin(t / 170) * 0.25
  c.save()
  c.translate(30, -50)
  c.rotate(0.25 + k)
  shape(c, 'M0 0 V-62', null, INK, 4)
  shape(c, 'M0 -62 Q14 -70 30 -60 V-38 Q14 -46 0 -40 Z', color, INK, 3)
  c.restore()
}

function house(c: Ctx, x: number, y: number, s: number, big: boolean) {
  c.save()
  c.translate(x, y)
  c.scale(s * (big ? 1 : 0.8), s * (big ? 1 : 0.8))
  shape(c, 'M-44 0 V-34 H44 V0 Z', '#fff1d6', INK, 2)
  shape(c, 'M-10 0 V-26 H10 V0 Z', '#a8552f', INK, 2)
  shape(c, 'M-34 -10 V-26 H-20 V-10 Z M20 -10 V-26 H34 V-10 Z', '#7fb6c9', INK, 2)
  shape(c, 'M-64 -28 Q-50 -36 -36 -60 H36 Q50 -36 64 -28 Q0 -38 -64 -28 Z', '#d2593b', INK, 2)
  shape(c, 'M-36 -60 Q-44 -64 -46 -70 M36 -60 Q44 -64 46 -70 M-22 -58 L-32 -33 M-7 -59 L-10 -35 M7 -59 L10 -35 M22 -58 L32 -33', null, '#8f3521', 2)
  c.restore()
}

function bamboo(c: Ctx, x: number, y: number, s: number, t: number) {
  c.save()
  c.translate(x, y)
  c.scale(s, s)
  c.rotate(Math.sin(t / 1400) * 0.03)
  shape(c, 'M0 0 Q-2 -40 8 -84 M9 0 Q12 -36 -4 -70', null, '#5c9a45', 4.5)
  for (const [a, b, r] of [[8, -84, 0.3], [2, -70, 2.6], [6, -62, 0.1], [-4, -70, 3], [0, -50, 0.4], [9, -40, 2.8]]) oval(c, a + Math.cos(r) * 11, b + Math.sin(r) * 8, 12, 3.6, '#74b757', null, 0, r)
  c.restore()
}

/** Cổng xuất phát hoặc đích, chân ở (x, top) và (x, bottom) */
export function gate(c: Ctx, x: number, top: number, bottom: number, text: string, color: string, k: number, front: boolean) {
  c.save()
  c.lineWidth = 2.4
  c.strokeStyle = INK
  const pole = (px: number, py: number) => {
    c.fillStyle = '#fff'
    c.fillRect(px - 4 * k, py - 104 * k, 8 * k, 104 * k)
    c.fillStyle = color
    for (let i = 0; i < 4; i++) c.fillRect(px - 4 * k, py - (104 - i * 26) * k, 8 * k, 13 * k)
    c.strokeRect(px - 4 * k, py - 104 * k, 8 * k, 104 * k)
  }
  if (!front) {
    pole(x, top)
    c.fillStyle = color
    c.beginPath()
    c.roundRect(x - 58 * k, top - 128 * k, 116 * k, 32 * k, 8 * k)
    c.fill()
    c.stroke()
    c.fillStyle = '#fff'
    c.font = `800 ${19 * k}px 'Be Vietnam Pro', system-ui, sans-serif`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(text, x, top - 111 * k)
  } else {
    c.globalAlpha = 0.9
    c.fillStyle = color
    c.beginPath()
    c.arc(x, bottom, 6 * k, 0, 7)
    c.fill()
    c.stroke()
  }
  c.restore()
}
