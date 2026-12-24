// Vẽ "Bom Dưa Hấu" trên canvas. Đơn vị là ô: gọi hàm khi ngữ cảnh đã được phóng để 1 = một ô.
import { drawHead } from '../../look/draw'
import { lookOf } from '../../look/look'
import { COLORS, DEEP } from './look'
import { CELLS, DX, DY, FLAME_MS, H, W, isPillar, xOf, yOf, type Blast, type Item } from './world'

type G = CanvasRenderingContext2D
const INK = '#3a2412'
/** Lề quanh sân (ô), chỗ hồn ma chạy */
export const PAD = 0.95
export const VIEW_W = W + PAD * 2
export const VIEW_H = H + PAD * 2

function box(g: G, x: number, y: number, w: number, h: number, r: number, fill?: string, stroke?: string, lw = 0.05) {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  if (fill) {
    g.fillStyle = fill
    g.fill()
  }
  if (stroke) {
    g.strokeStyle = stroke
    g.lineWidth = lw
    g.stroke()
  }
}
function oval(g: G, x: number, y: number, rx: number, ry: number, fill?: string, stroke?: string, lw = 0.05, rot = 0) {
  g.beginPath()
  g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2)
  if (fill) {
    g.fillStyle = fill
    g.fill()
  }
  if (stroke) {
    g.strokeStyle = stroke
    g.lineWidth = lw
    g.stroke()
  }
}
function poly(g: G, pts: number[], fill?: string, stroke?: string, lw = 0.05) {
  g.beginPath()
  for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1])
  g.closePath()
  g.lineJoin = 'round'
  if (fill) {
    g.fillStyle = fill
    g.fill()
  }
  if (stroke) {
    g.strokeStyle = stroke
    g.lineWidth = lw
    g.stroke()
  }
}

/** Khối gạch; gốc = góc trên trái của ô */
export function brick(g: G) {
  box(g, 0.03, -0.16, 0.94, 1.13, 0.12, '#8f4a33', INK)
  box(g, 0.03, -0.16, 0.94, 0.86, 0.12, '#cf7a55', INK)
  g.strokeStyle = '#8f4a33'
  g.lineWidth = 0.045
  g.beginPath()
  for (const y of [0.12, 0.4]) {
    g.moveTo(0.08, y)
    g.lineTo(0.92, y)
  }
  for (const [x, y] of [[0.5, -0.12], [0.28, 0.12], [0.72, 0.12], [0.5, 0.4]]) {
    g.moveTo(x, y)
    g.lineTo(x, y + 0.27)
  }
  g.stroke()
  // rêu phủ trên đầu
  g.fillStyle = '#7cb342'
  g.beginPath()
  g.roundRect(0.055, -0.135, 0.89, 0.13, 0.08)
  for (const x of [0.2, 0.47, 0.76]) g.ellipse(x, 0, 0.12, 0.08, 0, 0, Math.PI * 2)
  g.fill()
}

/** Sọt tre */
export function crate(g: G) {
  poly(g, [0.06, 0.1, 0.94, 0.1, 0.86, 0.94, 0.14, 0.94], '#d99a45', INK)
  g.save()
  g.beginPath()
  g.moveTo(0.06, 0.1)
  g.lineTo(0.94, 0.1)
  g.lineTo(0.86, 0.94)
  g.lineTo(0.14, 0.94)
  g.clip()
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 5; c++) box(g, 0.02 + c * 0.2, 0.24 + r * 0.18, 0.17, 0.13, 0.03, (r + c) % 2 ? '#f2c777' : '#bd7c2f')
  g.restore()
  poly(g, [0.06, 0.1, 0.94, 0.1, 0.86, 0.94, 0.14, 0.94], undefined, INK)
  box(g, 0, 0.02, 1, 0.2, 0.1, '#f2c777', INK)
}

/** Nền, hàng rào và trụ: vẽ một lần rồi giữ lại */
export function ground(g: G) {
  g.fillStyle = '#e9c98d'
  g.fillRect(0, 0, VIEW_W, VIEW_H)
  // lối đi quanh sân có vết chân
  g.fillStyle = '#d9b472'
  for (let i = 0; i < 46; i++) {
    const a = (i * 0.618) % 1
    const [x, y] = i % 2 ? [a * VIEW_W, i % 4 > 1 ? 0.25 + (i % 5) * 0.08 : VIEW_H - 0.55 + (i % 5) * 0.08] : [i % 4 ? 0.2 + (i % 5) * 0.09 : VIEW_W - 0.6 + (i % 5) * 0.09, a * VIEW_H]
    g.beginPath()
    g.ellipse(x, y, 0.1, 0.05, i, 0, Math.PI * 2)
    g.fill()
  }
  g.save()
  g.translate(PAD, PAD)
  box(g, -0.12, -0.12, W + 0.24, H + 0.24, 0.2, '#6a9a3a', INK, 0.07)
  for (let c = 0; c < CELLS; c++) {
    const x = xOf(c)
    const y = yOf(c)
    g.fillStyle = (x + y) % 2 ? '#a9d46a' : '#b9e07c'
    g.fillRect(x, y, 1, 1)
    if ((c * 7) % 11 === 0) {
      g.strokeStyle = '#86b84a'
      g.lineWidth = 0.05
      g.lineCap = 'round'
      g.beginPath()
      g.moveTo(x + 0.3, y + 0.7)
      g.lineTo(x + 0.25, y + 0.52)
      g.moveTo(x + 0.36, y + 0.7)
      g.lineTo(x + 0.4, y + 0.48)
      g.stroke()
    }
  }
  for (let c = 0; c < CELLS; c++)
    if (isPillar(c)) {
      g.save()
      g.translate(xOf(c), yOf(c))
      brick(g)
      g.restore()
    }
  g.restore()
}

/** Quả bom dưa hấu, gốc = tâm ô. left = 0..1 phần thời gian còn lại */
export function melon(g: G, t: number, left: number, color: string) {
  const beat = 1 + Math.sin(t / (60 + left * 90)) * 0.06
  oval(g, 0, 0.36, 0.34, 0.1, 'rgba(58,36,18,.25)')
  g.save()
  g.scale(beat, 2 - beat)
  oval(g, 0, 0.02, 0.39, 0.37, left < 0.22 && Math.floor(t / 70) % 2 ? '#ff8d7a' : '#4fae4a')
  g.save()
  g.beginPath()
  g.ellipse(0, 0.02, 0.39, 0.37, 0, 0, Math.PI * 2)
  g.clip()
  g.strokeStyle = '#1f6b34'
  g.lineWidth = 0.075
  for (const x of [-0.27, -0.1, 0.1, 0.27]) {
    g.beginPath()
    g.moveTo(x * 0.3, -0.38)
    g.quadraticCurveTo(x * 2.1, 0.02, x * 0.3, 0.42)
    g.stroke()
  }
  g.restore()
  oval(g, 0, 0.02, 0.39, 0.37, undefined, INK)
  oval(g, -0.15, -0.14, 0.08, 0.05, 'rgba(255,255,255,.75)', undefined, 0, -0.6)
  // lá mang màu người đặt
  oval(g, 0.13, -0.38, 0.13, 0.07, color, INK, 0.035, -0.35)
  g.strokeStyle = '#5b3a1c'
  g.lineWidth = 0.06
  g.lineCap = 'round'
  g.beginPath()
  g.moveTo(0, -0.34)
  g.quadraticCurveTo(-0.02, -0.46, -0.1, -0.5)
  g.stroke()
  g.restore()
  const s = 0.07 + Math.abs(Math.sin(t / 45)) * 0.06
  star(g, -0.12, -0.52, s, '#ffd23f')
}

function star(g: G, x: number, y: number, r: number, fill: string) {
  g.beginPath()
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    const k = i % 2 ? r * 0.45 : r
    g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k)
  }
  g.fillStyle = fill
  g.fill()
}

/** Nước dưa bắn ra bốn phía; gốc = tâm ô nổ, age tính bằng ms */
export function splash(g: G, b: Blast, age: number) {
  const p = age / FLAME_MS
  const grow = Math.min(1, p * 5)
  const fat = p < 0.2 ? 0.6 + p * 2 : Math.max(0, 1 - Math.max(0, p - 0.45) * 1.8)
  const layer = (half: number, end: number, fill: string) => {
    g.fillStyle = fill
    const h = half * fat
    if (h <= 0) return
    for (let d = 0; d < 4; d++) {
      const n = (b.arms[d] + end) * grow
      g.save()
      g.rotate(((d - 1) * Math.PI) / 2)
      g.beginPath()
      g.roundRect(-h, -h, n + h, h * 2, h)
      g.fill()
      g.restore()
    }
  }
  layer(0.46, 0.46, '#2e8b45')
  layer(0.41, 0.41, '#d9f0a8')
  layer(0.35, 0.34, '#f2475a')
  layer(0.17, 0.2, '#ff8f97')
  g.fillStyle = '#3a1a16'
  for (let d = 0; d < 4; d++)
    for (let i = 0; i <= b.arms[d] * 2; i++) {
      const at = (i * 0.5 + 0.15) * grow
      const off = (i % 2 ? 0.17 : -0.17) * fat
      g.beginPath()
      g.ellipse(DX[d] * at - DY[d] * off, DY[d] * at + DX[d] * off, 0.045 * fat, 0.03 * fat, d, 0, Math.PI * 2)
      g.fill()
    }
}

export function hat(g: G) {
  poly(g, [-0.36, 0.08, 0, -0.26, 0.36, 0.08], '#f3dda3', INK, 0.045)
  g.strokeStyle = '#c9a865'
  g.lineWidth = 0.025
  g.beginPath()
  g.moveTo(-0.24, -0.02)
  g.lineTo(0.24, -0.02)
  g.moveTo(-0.13, -0.12)
  g.lineTo(0.13, -0.12)
  g.stroke()
}

/** Món đồ trên sân, gốc = tâm ô */
export function drop(g: G, item: Item, t: number) {
  const up = Math.sin(t / 260) * 0.04
  oval(g, 0, 0.38, 0.26, 0.07, 'rgba(58,36,18,.22)')
  g.save()
  g.translate(0, up)
  box(g, -0.37, -0.37, 0.74, 0.74, 0.2, '#fffaf0', INK)
  box(g, -0.31, -0.31, 0.62, 0.62, 0.15, { b: '#d5f0c4', r: '#ffd3d6', v: '#cfe8fb', s: '#ffe9b0', k: '#e6d8fa' }[item])
  icon(g, item)
  g.restore()
}

export function icon(g: G, item: Item) {
  if (item === 'b') {
    g.save()
    g.translate(-0.03, 0.04)
    g.scale(0.55, 0.55)
    oval(g, 0, 0, 0.39, 0.37, '#4fae4a', INK, 0.08)
    g.strokeStyle = '#1f6b34'
    g.lineWidth = 0.09
    g.beginPath()
    for (const x of [-0.18, 0.05]) {
      g.moveTo(x * 0.4, -0.33)
      g.quadraticCurveTo(x * 2, 0, x * 0.4, 0.33)
    }
    g.stroke()
    g.restore()
    plus(g, 0.18, -0.16)
  } else if (item === 'r') {
    // miếng dưa
    g.beginPath()
    g.arc(0, -0.12, 0.27, 0, Math.PI)
    g.closePath()
    g.fillStyle = '#2e8b45'
    g.fill()
    g.beginPath()
    g.arc(0, -0.12, 0.21, 0, Math.PI)
    g.closePath()
    g.fillStyle = '#f2475a'
    g.fill()
    for (const [x, y] of [[-0.09, -0.05], [0.09, -0.05], [0, 0.02]]) oval(g, x, y, 0.022, 0.032, '#3a1a16')
    plus(g, 0.17, 0.17)
  } else if (item === 'v') {
    // dép tổ ong
    for (const x of [-0.12, 0.12]) {
      box(g, x - 0.09, -0.23, 0.18, 0.46, 0.09, '#ffe082', INK, 0.035)
      for (const y of [0.02, 0.1]) for (const k of [-0.035, 0.035]) oval(g, x + k, y, 0.016, 0.016, INK)
      box(g, x - 0.1, -0.13, 0.2, 0.11, 0.04, '#f5b93f', INK, 0.03)
    }
  } else if (item === 's') {
    g.save()
    g.translate(0, 0.07)
    g.scale(0.78, 0.86)
    hat(g)
    g.restore()
  } else {
    // bàn chân sút
    g.beginPath()
    g.moveTo(-0.2, -0.24)
    g.lineTo(-0.02, -0.24)
    g.lineTo(0, -0.02)
    g.quadraticCurveTo(0.2, 0, 0.2, 0.12)
    g.lineTo(-0.2, 0.12)
    g.closePath()
    g.fillStyle = '#8a5cd1'
    g.fill()
    g.strokeStyle = INK
    g.lineWidth = 0.035
    g.stroke()
    box(g, -0.22, 0.12, 0.44, 0.07, 0.03, '#fff', INK, 0.03)
  }
}
function plus(g: G, x: number, y: number) {
  oval(g, x, y, 0.1, 0.1, '#f6c23e', INK, 0.03)
  g.fillStyle = INK
  g.fillRect(x - 0.055, y - 0.015, 0.11, 0.03)
  g.fillRect(x - 0.015, y - 0.055, 0.03, 0.11)
}

export interface Pose {
  dir: number // hướng mặt
  walk: number // 0 = đứng yên, không thì pha bước chân
  hat: boolean
  blink: boolean // đang được bảo vệ sau khi nón đỡ
  ko: number // 0..1 đang ngã
  happy?: boolean
}

/** Đầu con vật có sẵn của từng ghế */
function animal(g: G, seat: number, pose: Pose, t: number, side: number, main: string) {
  const front = pose.dir !== 0
  // tai, mào phía sau đầu
  const ear = (fn: (s: number) => void) => [-1, 1].forEach(fn)
  if (seat === 0) ear((s) => {
    poly(g, [s * 0.33, -0.22, s * 0.29, -0.56, s * 0.07, -0.4], main, INK, 0.045)
    if (front) poly(g, [s * 0.26, -0.3, s * 0.26, -0.47, s * 0.14, -0.38], '#ffc9b5')
  })
  if (seat === 1) for (const [x, y, r] of [[-0.12, -0.45, 0.09], [0, -0.51, 0.11], [0.12, -0.45, 0.09]]) oval(g, x + side * 0.04, y, r, r, '#ffcf4a', INK, 0.04)
  if (seat === 3) ear((s) => {
    oval(g, s * 0.15, -0.55, 0.085, 0.24, main, INK, 0.045, s * 0.14)
    if (front) oval(g, s * 0.15, -0.54, 0.04, 0.16, '#ffc9dd', undefined, 0, s * 0.14)
  })
  if (seat === 2) ear((s) => oval(g, s * 0.2, -0.4, 0.13, 0.13, main, INK, 0.045))
  // đầu
  oval(g, 0, -0.16, 0.36, 0.3, main, INK, 0.05)
  if (front) {
    const dx = side * 0.12
    oval(g, dx, -0.07, 0.22, 0.15, '#fff3dc')
    const ey = seat === 2 ? -0.38 : -0.2
    const ex = seat === 2 ? 0.2 : 0.14
    for (const s of [-1, 1]) {
      if (seat === 2) oval(g, s * ex, ey, 0.085, 0.085, '#fff')
      if (pose.ko) {
        g.strokeStyle = INK
        g.lineWidth = 0.04
        g.beginPath()
        for (const k of [-1, 1]) {
          g.moveTo(dx + s * ex - 0.05, ey - 0.05 * k)
          g.lineTo(dx + s * ex + 0.05, ey + 0.05 * k)
        }
        g.stroke()
      } else {
        const x = (seat === 2 ? side * 0.03 : dx) + s * ex
        oval(g, x, ey, 0.05, Math.floor(t / 180 + seat * 5) % 19 ? 0.065 : 0.012, INK)
        oval(g, x + 0.015, ey - 0.025, 0.018, 0.018, '#fff')
      }
      oval(g, dx + s * 0.22, -0.08, 0.05, 0.03, 'rgba(255,110,110,.55)')
    }
    if (seat === 1) poly(g, [dx - 0.08, -0.1, dx + 0.08, -0.1, dx, 0.02], '#f59e2b', INK, 0.035)
    else {
      if (seat !== 2) oval(g, dx, -0.1, 0.035, 0.025, '#e0607a')
      g.strokeStyle = INK
      g.lineWidth = 0.03
      g.lineCap = 'round'
      g.beginPath()
      g.arc(dx - 0.045, -0.07, 0.045, 0.1, Math.PI - 0.1)
      g.moveTo(dx + 0.09, -0.066)
      g.arc(dx + 0.045, -0.07, 0.045, 0.1, Math.PI - 0.1)
      g.stroke()
    }
  }
}

/** Nhân vật, gốc = tâm ô */
export function critter(g: G, seat: number, pose: Pose, t: number) {
  const main = COLORS[seat]
  const deep = DEEP[seat]
  const bob = pose.walk ? Math.abs(Math.sin(pose.walk)) * 0.07 : Math.sin(t / 320 + seat) * 0.012
  const front = pose.dir !== 0
  const side = pose.dir === 1 ? 1 : pose.dir === 3 ? -1 : 0
  oval(g, 0, 0.38, 0.3, 0.09, 'rgba(58,36,18,.28)')
  g.save()
  if (pose.ko) {
    g.globalAlpha = Math.max(0, 1 - pose.ko * pose.ko)
    g.translate(0, -pose.ko * 0.5)
    g.rotate(pose.ko * 9)
    g.scale(1 - pose.ko * 0.4, 1 - pose.ko * 0.4)
  } else if (pose.blink && Math.floor(t / 90) % 2) g.globalAlpha = 0.45
  if (pose.happy) g.translate(0, -Math.abs(Math.sin(t / 140)) * 0.22)
  const sw = pose.walk ? Math.sin(pose.walk) * 0.09 : 0
  oval(g, -0.12 + (side ? sw : 0), 0.35 - (side ? 0 : Math.max(0, sw)), 0.1, 0.07, deep, INK, 0.04)
  oval(g, 0.12 - (side ? sw : 0), 0.35 - (side ? 0 : Math.max(0, -sw)), 0.1, 0.07, deep, INK, 0.04)
  g.translate(0, -bob)
  // thân
  oval(g, 0, 0.17, 0.23, 0.2, main, INK, 0.045)
  if (front) oval(g, side * 0.06, 0.2, 0.13, 0.13, '#fff3dc')
  const look = lookOf(seat)
  if (look) drawHead(g, look, { x: 0, y: -0.16, r: 0.36, accent: deep, mood: pose.ko ? 'dizzy' : pose.happy ? 'happy' : Math.floor(t / 180 + seat * 5) % 19 ? 'ok' : 'blink', turn: side * 0.2, back: !front, bare: pose.hat })
  else animal(g, seat, pose, t, side, main)
  if (pose.hat) {
    g.translate(0, seat === 3 && !look ? -0.42 : -0.46)
    hat(g)
  }
  g.restore()
}

/** Hồn ma: áo choàng trắng mang tai của con vật */
export function spook(g: G, seat: number, t: number, ready: boolean) {
  const y = Math.sin(t / 240 + seat) * 0.06 - 0.05
  oval(g, 0, 0.4, 0.22, 0.06, 'rgba(58,36,18,.2)')
  g.save()
  g.translate(0, y)
  g.beginPath()
  g.moveTo(-0.3, 0.3)
  g.lineTo(-0.3, -0.1)
  g.arc(0, -0.1, 0.3, Math.PI, 0)
  g.lineTo(0.3, 0.3)
  for (let i = 0; i < 3; i++) g.quadraticCurveTo(0.2 - i * 0.2, i % 2 ? 0.36 : 0.18, 0.1 - i * 0.2, 0.3)
  g.closePath()
  g.fillStyle = 'rgba(255,255,255,.92)'
  g.fill()
  g.strokeStyle = INK
  g.lineWidth = 0.045
  g.lineJoin = 'round'
  g.stroke()
  box(g, -0.27, 0.05, 0.54, 0.1, 0.05, COLORS[seat])
  for (const s of [-1, 1]) oval(g, s * 0.11, -0.1, 0.045, 0.07, INK)
  oval(g, 0, 0, 0.04, 0.03, '#e0607a')
  if (ready) {
    g.translate(0.27, -0.27)
    g.scale(0.36, 0.36)
    melon(g, t, 1, COLORS[seat])
  }
  g.restore()
}

export function tag(g: G, text: string, color: string, t: number) {
  const y = -0.98 + Math.sin(t / 170) * 0.05
  box(g, -0.5, y - 0.2, 1, 0.38, 0.19, color, INK, 0.05)
  poly(g, [-0.1, y + 0.18, 0.1, y + 0.18, 0, y + 0.31], INK)
  g.fillStyle = '#fff'
  g.font = '800 0.27px "Be Vietnam Pro", system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, 0, y)
}
