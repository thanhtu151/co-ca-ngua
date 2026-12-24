// Vẽ "Bắn Bi" trên canvas. Đơn vị là đơn vị sân (xem sim.ts), ngữ cảnh đã được phóng sẵn.
import { COLORS, DEEP } from './look'
import { CHASE_MODE, RING_MODE } from './logic'
import { CAT, H, LINE, LINE_MAX, LINE_MIN, RING, STEEL, W } from './sim'

type G = CanvasRenderingContext2D
const INK = '#3a2412'
/** Bờ gạch quanh sân */
export const EDGE = 4
export const VIEW_W = W + EDGE * 2
export const VIEW_H = H + EDGE * 2

/** Dãy số giả ngẫu nhiên cố định, để nền luôn giống nhau */
const noise = (i: number) => {
  const x = Math.sin(i * 127.1) * 43758.5453
  return x - Math.floor(x)
}
function oval(g: G, x: number, y: number, rx: number, ry: number, fill: string, rot = 0) {
  g.beginPath()
  g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2)
  g.fillStyle = fill
  g.fill()
}
/** Nét vạch bằng que trên đất: rãnh tối, gờ sáng */
function scratch(g: G, path: () => void) {
  g.lineCap = 'round'
  for (const [dy, color, lw] of [[0.45, 'rgba(255,240,205,.75)', 1.1], [0, '#8d5a30', 1.15], [-0.1, '#6f4322', 0.5]] as const) {
    g.save()
    g.translate(0, dy)
    g.beginPath()
    path()
    g.strokeStyle = color
    g.lineWidth = lw
    g.stroke()
    g.restore()
  }
}
function leaf(g: G, x: number, y: number, a: number, color: string, k = 1) {
  g.save()
  g.translate(x, y)
  g.rotate(a)
  g.scale(k, k)
  g.beginPath()
  g.moveTo(-3, 0)
  g.quadraticCurveTo(0, -2.4, 3.4, 0)
  g.quadraticCurveTo(0, 2.4, -3, 0)
  g.fillStyle = color
  g.fill()
  g.strokeStyle = 'rgba(58,36,18,.55)'
  g.lineWidth = 0.35
  g.stroke()
  g.beginPath()
  g.moveTo(-4.2, 0)
  g.lineTo(2.4, 0)
  g.stroke()
  g.restore()
}

/** Sân đất đầu xóm. Vẽ một lần rồi giữ lại. */
export function ground(g: G, mode: number) {
  g.fillStyle = '#7fae4e'
  g.fillRect(0, 0, VIEW_W, VIEW_H)
  // hàng gạch bờ
  const brick = (x: number, y: number, w: number, h: number, i: number) => {
    g.beginPath()
    g.roundRect(x + 0.2, y + 0.2, w - 0.4, h - 0.4, 0.8)
    g.fillStyle = ['#c9634a', '#d47457', '#bd5740', '#d98264'][Math.floor(noise(i) * 4)]
    g.fill()
    g.strokeStyle = INK
    g.lineWidth = 0.45
    g.stroke()
  }
  const nx = 12
  const ny = 13
  for (let i = 0; i < nx; i++) for (const y of [0, VIEW_H - EDGE]) brick((i * VIEW_W) / nx, y, VIEW_W / nx, EDGE, i + y)
  for (let i = 0; i < ny; i++) for (const x of [0, VIEW_W - EDGE]) brick(x, EDGE + (i * H) / ny, EDGE, H / ny, i + x + 40)
  g.save()
  g.translate(EDGE, EDGE)
  g.beginPath()
  g.rect(0, 0, W, H)
  g.clip()
  const dirt = g.createRadialGradient(50, 45, 10, 50, 50, 78)
  dirt.addColorStop(0, '#e9c08a')
  dirt.addColorStop(0.65, '#ddab72')
  dirt.addColorStop(1, '#c48d56')
  g.fillStyle = dirt
  g.fillRect(0, 0, W, H)
  for (let i = 0; i < 34; i++) oval(g, noise(i) * W, noise(i + 50) * H, 4 + noise(i + 90) * 9, 2 + noise(i + 20) * 4, i % 2 ? 'rgba(255,232,190,.2)' : 'rgba(140,88,44,.09)', noise(i + 7) * 3)
  for (let i = 0; i < 210; i++) oval(g, noise(i + 300) * W, noise(i + 700) * H, 0.25 + noise(i) * 0.35, 0.25, i % 3 ? 'rgba(110,66,32,.35)' : 'rgba(255,244,220,.6)')
  // bóng cây đổ xuống góc sân
  for (let i = 0; i < 16; i++) oval(g, 78 + noise(i + 11) * 30, -4 + noise(i + 33) * 26, 5, 3.4, 'rgba(92,70,30,.13)', noise(i) * 3)
  // cỏ mọc ở mép sân
  g.lineCap = 'round'
  for (let i = 0; i < 44; i++) {
    const side = i % 4
    const k = noise(i + 5)
    const x = side === 0 ? 1.2 : side === 1 ? W - 1.2 : k * W
    const y = side === 2 ? 2.4 : side === 3 ? H - 0.4 : k * H
    g.strokeStyle = i % 3 ? '#6c9a3f' : '#8bb85a'
    g.lineWidth = 0.55
    g.beginPath()
    for (const [a, b] of [[-1.2, -1.8], [0, -2.5], [1.2, -1.9]]) {
      g.moveTo(x, y)
      g.lineTo(x + a, y + b)
    }
    g.stroke()
  }
  leaf(g, 9, 14, 0.5, '#e2ad3b')
  leaf(g, 91, 71, 2.2, '#c98236', 0.9)
  leaf(g, 13, 79, -0.6, '#d9953a', 0.8)
  leaf(g, 86, 9, 1.2, '#8db04a')
  // vòng và vạch
  if (mode === RING_MODE) scratch(g, () => g.arc(RING.x, RING.y, RING.r, 0, Math.PI * 2))
  if (mode !== CHASE_MODE) {
    scratch(g, () => {
      g.moveTo(LINE_MIN - 5, LINE)
      g.lineTo(LINE_MAX + 5, LINE)
    })
    g.fillStyle = 'rgba(94,55,26,.75)'
    g.font = '800 3.4px "Be Vietnam Pro", system-ui, sans-serif'
    g.textAlign = 'right'
    g.textBaseline = 'top'
    g.fillText('VẠCH BẮN', LINE_MAX + 5, LINE + 8.5)
  }
  g.restore()
}

export const GLASS = ['#3f9be0', '#e4574b', '#46ad63', '#f0a92e', '#9a68d6', '#ec79ae']

/** Một viên bi bán kính 1 tại gốc toạ độ. spin: góc xoay của vân bên trong */
export function marble(g: G, color: string, deep: string, look: 'glass' | 'cat' | 'steel' | 'boss', spin: number) {
  const body = g.createRadialGradient(-0.3, -0.35, 0.1, 0, 0, 1)
  if (look === 'steel') {
    body.addColorStop(0, '#ffffff')
    body.addColorStop(0.45, '#b9c2cc')
    body.addColorStop(1, '#5b6673')
  } else {
    body.addColorStop(0, look === 'boss' ? color : '#ffffff')
    body.addColorStop(look === 'boss' ? 0.5 : 0.35, color)
    body.addColorStop(1, deep)
  }
  g.beginPath()
  g.arc(0, 0, 1, 0, Math.PI * 2)
  g.fillStyle = body
  g.fill()
  g.save()
  g.clip()
  g.rotate(spin)
  if (look === 'cat') {
    g.fillStyle = '#2b1a0c'
    g.beginPath()
    g.ellipse(0, 0, 0.2, 0.74, 0, 0, Math.PI * 2)
    g.fill()
  } else if (look === 'boss') {
    // dải trắng có chấm màu ở giữa, lăn tới đâu thấy xoay tới đó
    g.fillStyle = '#fffaf0'
    g.fillRect(-1, -0.36, 2, 0.72)
    oval(g, 0, 0, 0.5, 0.5, '#fffaf0')
    oval(g, 0, 0, 0.27, 0.27, deep)
  } else if (look === 'glass') {
    g.lineWidth = 0.24
    for (const [c, a] of [['rgba(255,255,255,.85)', 0], [deep, 0.9]] as const) {
      g.strokeStyle = c
      g.beginPath()
      g.moveTo(-0.75, -0.2 + a * 0.4)
      g.bezierCurveTo(-0.2, -0.75 + a, 0.2, 0.65 - a * 0.3, 0.75, 0.1 + a * 0.3)
      g.stroke()
    }
  }
  g.restore()
  g.beginPath()
  g.arc(0, 0, 1, 0, Math.PI * 2)
  g.strokeStyle = INK
  g.lineWidth = 0.16
  g.stroke()
  // ánh sáng đứng yên dù bi lăn
  oval(g, -0.36, -0.42, 0.26, 0.17, 'rgba(255,255,255,.95)', -0.7)
  oval(g, 0.38, 0.46, 0.13, 0.08, 'rgba(255,255,255,.55)', -0.7)
}
export const smallMarble = (g: G, kind: number, spin: number) =>
  kind === CAT ? marble(g, '#ffd23e', '#c77a08', 'cat', spin) : kind === STEEL ? marble(g, '', '', 'steel', spin) : marble(g, GLASS[kind] ?? GLASS[0], '#33425e', 'glass', spin)
export const bossMarble = (g: G, seat: number, spin: number) => marble(g, COLORS[seat], DEEP[seat], 'boss', spin)

/** Viên sỏi chặn đường */
export function rock(g: G, x: number, y: number, r: number) {
  g.save()
  g.translate(x, y)
  g.scale(r, r)
  g.beginPath()
  g.moveTo(-0.95, 0.25)
  g.lineTo(-0.72, -0.62)
  g.lineTo(0.02, -1)
  g.lineTo(0.78, -0.58)
  g.lineTo(0.98, 0.24)
  g.lineTo(0.5, 0.86)
  g.lineTo(-0.5, 0.88)
  g.closePath()
  g.fillStyle = '#8d8a86'
  g.fill()
  g.lineJoin = 'round'
  g.strokeStyle = INK
  g.lineWidth = 0.17
  g.stroke()
  g.beginPath()
  g.moveTo(-0.6, -0.45)
  g.lineTo(0, -0.78)
  g.lineTo(0.42, -0.42)
  g.lineTo(-0.2, -0.08)
  g.closePath()
  g.fillStyle = '#bbb7b1'
  g.fill()
  g.restore()
}

/** Đám bụi cuộn trước mặt người bắn */
export function dust(g: G, x: number, y: number, t: number) {
  for (let i = 0; i < 16; i++) {
    const a = noise(i + 2) * Math.PI * 2 + t / 1400
    const d = 5 + noise(i + 30) * 13
    const r = 5 + noise(i + 60) * 4 + Math.sin(t / 300 + i)
    oval(g, x + Math.cos(a) * d * 1.3, y - 13 + Math.sin(a) * d * 0.8, r, r * 0.85, i % 2 ? 'rgba(226,196,150,.62)' : 'rgba(196,155,104,.5)')
  }
}
