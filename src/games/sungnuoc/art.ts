// Vẽ "Bắn Súng Nước" trên canvas. Đơn vị là mét sân: gọi hàm khi ngữ cảnh đã được phóng để 1 = một đơn vị.
import { drawHead } from '../../look/draw'
import { lookOf } from '../../look/look'
import { skinOf } from '../../look/shapes'
import { H, W, type Block, type Field } from './map'

export type G = CanvasRenderingContext2D
export const INK = '#3a2412'
const SKIN = '#ffd9b3'
const DARK = '#40291c'
const WATER = '#4fb4ea'
const FOAM = '#e4f7ff'
/** Lề cỏ quanh xóm */
export const PAD = 0.7

function paint(g: G, fill?: string, stroke?: string, lw = 0.05) {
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
function box(g: G, x: number, y: number, w: number, h: number, r: number, fill?: string, stroke?: string, lw?: number) {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  paint(g, fill, stroke, lw)
}
export function oval(g: G, x: number, y: number, rx: number, ry: number, fill?: string, stroke?: string, lw?: number, rot = 0) {
  g.beginPath()
  g.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), rot, 0, Math.PI * 2)
  paint(g, fill, stroke, lw)
}
function poly(g: G, pts: number[], fill?: string, stroke?: string, lw?: number) {
  g.beginPath()
  for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1])
  g.closePath()
  paint(g, fill, stroke, lw)
}
function line(g: G, pts: number[], color: string, lw: number) {
  g.beginPath()
  g.moveTo(pts[0], pts[1])
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1])
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.strokeStyle = color
  g.lineWidth = lw
  g.stroke()
}
/** Dãy số giả ngẫu nhiên cố định, để nền luôn giống nhau */
const noise = (i: number) => {
  const x = Math.sin(i * 127.1) * 43758.5453
  return x - Math.floor(x)
}

type Theme = Field['theme']
/** Màu nền ở rìa sân */
export const GRASS: Record<Theme, string> = { xom: '#8fbf5f', cho: '#b9b46a', ao: '#86bd66', truong: '#9cc06c', dong: '#dcb95a' }
const TUFT: Record<Theme, [string, string]> = { xom: ['#99c869', '#86b657'], cho: ['#c3bd76', '#ada85e'], ao: ['#93c873', '#7bb25b'], truong: ['#a7ca78', '#92b762'], dong: ['#e6c66c', '#d0ab4c'] }

/** Lối đi lát gạch */
function road(g: G, x: number, y: number, w: number, h: number, rim = '#c79a63', main = '#efcf97', light = '#f5d9a6', dark = '#e8c58a') {
  box(g, x - 0.12, y - 0.12, w + 0.24, h + 0.24, 0.5, rim)
  box(g, x, y, w, h, 0.42, main)
  g.save()
  g.beginPath()
  g.roundRect(x, y, w, h, 0.42)
  g.clip()
  for (let r = Math.floor(y); r < y + h; r++)
    for (let c = Math.floor(x) - 1; c < x + w; c++) {
      const n = noise(r * 41 + c * 13)
      if (n > 0.55) box(g, c + (r % 2) * 0.5 + 0.04, r + 0.04, 0.92, 0.92, 0.12, n > 0.8 ? light : dark)
    }
  g.restore()
}
/** Mặt ao có hoa sen */
function pond(g: G, b: Block) {
  const at = (pad: number, dy: number, fill?: string, stroke?: string, lw?: number) => box(g, b.x - b.r - pad, b.y - b.r - pad + dy, b.w + (b.r + pad) * 2, b.h + (b.r + pad) * 2, b.r + pad, fill, stroke, lw)
  at(0.14, 0, '#b98d55', INK, 0.06)
  at(-0.06, 0, '#2f7ea8')
  at(-0.12, 0.12, '#58b7dc')
  const cx = b.x + b.w / 2
  const cy = b.y + b.h / 2
  const rx = b.w / 2 + b.r
  const ry = b.h / 2 + b.r
  for (let i = 0; i < 9; i++) line(g, [cx + (noise(i + 3) - 0.6) * rx * 1.2, cy + (i / 8 - 0.5) * ry * 1.3, cx + (noise(i + 3) - 0.6) * rx * 1.2 + 0.5, cy + (i / 8 - 0.5) * ry * 1.3], 'rgba(255,255,255,.45)', 0.05)
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + b.look
    const d = 0.3 + (i / 9) * 0.45
    const x = cx + Math.cos(a) * rx * d
    const y = cy + Math.sin(a) * ry * d
    g.beginPath()
    g.moveTo(x, y)
    g.ellipse(x, y, 0.34, 0.23, 0, 0.3 + i, 5.9 + i)
    g.closePath()
    paint(g, i % 2 ? '#4f9d4b' : '#64b156', INK, 0.035)
    if (i % 3 === 0) {
      for (const k of [-0.13, 0.13, 0]) oval(g, x + k, y - 0.15 - (k ? 0 : 0.05), 0.08, 0.15, k ? '#ff9fc0' : '#ffd0e0', INK, 0.025, k * 3)
    }
  }
}
/** Hoa phượng, lá, rau rơi trên đất */
const specks = (g: G, n: number, colors: string[], from: number) => {
  for (let i = 0; i < n; i++) oval(g, noise(i + from) * W, noise(i + from * 3) * H, 0.09, 0.05, colors[i % colors.length], undefined, 0, i)
}

const FLOOR: Record<Theme, (g: G, m: Field) => void> = {
  // một vòng quanh nhà và lối cắt ngang giữa xóm
  xom: (g) => {
    road(g, 0.3, 0.3, W - 0.6, 2)
    road(g, 0.3, H - 2.3, W - 0.6, 2)
    road(g, 0.3, 0.3, 2.6, H - 0.6)
    road(g, W - 2.9, 0.3, 2.6, H - 0.6)
    road(g, 0.3, 7.6, W - 0.6, 2.8)
    road(g, 8.5, 0.3, 2, H - 0.6)
    road(g, 15.5, 0.3, 2, H - 0.6)
  },
  // nền chợ đất nện, lối chính lát đá
  cho: (g) => {
    box(g, 0.2, 0.2, W - 0.4, H - 0.4, 0.8, '#e2bd88', '#b98d55', 0.12)
    for (let i = 0; i < 60; i++) oval(g, 1 + noise(i + 11) * (W - 2), 1 + noise(i + 77) * (H - 2), 0.4 + noise(i) * 0.7, 0.22, i % 2 ? '#e9c896' : '#d8b07a')
    road(g, 0.5, 7.9, W - 1, 2.2, '#a08a72', '#cdbba2', '#dccdb7', '#bfab90')
    road(g, 12, 0.5, 2, H - 1, '#a08a72', '#cdbba2', '#dccdb7', '#bfab90')
    specks(g, 90, ['#5a9a45', '#7fbf4d', '#e2783d', '#f3e3b0'], 21)
  },
  // đường đất quanh ao, cầu gỗ bắc giữa hai ao
  ao: (g, m) => {
    road(g, 0.4, 0.4, W - 0.8, 1.7, '#b28a52', '#dcb981', '#e4c591', '#d2ac72')
    road(g, 0.4, H - 2.1, W - 0.8, 1.7, '#b28a52', '#dcb981', '#e4c591', '#d2ac72')
    road(g, 12.1, 1, 1.8, H - 2, '#b28a52', '#dcb981', '#e4c591', '#d2ac72')
    for (const b of m.blocks) if (b.kind === 'pond') pond(g, b)
    for (let y = 6.3; y < 11.7; y += 0.45) box(g, 11.85, y, 2.3, 0.4, 0.08, noise(y * 9) > 0.5 ? '#c08a52' : '#ad7842', INK, 0.045)
    for (const x of [11.9, 14.1]) {
      line(g, [x, 6.2, x, 11.8], INK, 0.2)
      line(g, [x, 6.2, x, 11.8], '#e2b277', 0.11)
    }
  },
  // sân xi măng kẻ vạch
  truong: (g) => {
    box(g, 0.4, 0.4, W - 0.8, H - 0.8, 0.5, '#ded5c2', '#a99a80', 0.12)
    for (let y = 1; y < H - 1; y += 2)
      for (let x = 1; x < W - 1; x += 2) if (noise(x * 7 + y * 31) > 0.5) box(g, x + 0.05, y + 0.05, 1.9, 1.9, 0.08, noise(x + y * 5) > 0.5 ? '#e7dfcf' : '#d5cbb6')
    const white = 'rgba(255,255,255,.95)'
    box(g, 4.6, 5, W - 9.2, H - 10, 0.1, 'rgba(226,120,80,.22)', white, 0.11)
    line(g, [W / 2, 5, W / 2, H - 5], white, 0.11)
    oval(g, W / 2, H / 2, 1.9, 1.9, 'rgba(255,255,255,.25)', white, 0.11)
    specks(g, 110, ['#e2483d', '#f0693f', '#5a9a45'], 33)
  },
  // ruộng đã gặt, bờ đất chạy ngang dọc
  dong: (g) => {
    for (let y = 0.5; y < H; y += 0.55)
      for (let x = 0.3 + (Math.round(y * 2) % 2) * 0.3; x < W; x += 0.62) line(g, [x - 0.05, y - 0.16, x, y, x + 0.06, y - 0.14], noise(x * 3 + y * 17) > 0.5 ? '#c39a3c' : '#efd98c', 0.045)
    const dirt = ['#a97b45', '#cfa468', '#dab47b', '#c4965a'] as const
    road(g, 0.4, 8.1, W - 0.8, 1.8, ...dirt)
    road(g, 0.4, 0.4, 1.6, H - 0.8, ...dirt)
    road(g, W - 2, 0.4, 1.6, H - 0.8, ...dirt)
    road(g, 10.4, 0.4, 1.3, H - 0.8, ...dirt)
    road(g, 14.3, 0.4, 1.3, H - 0.8, ...dirt)
  },
}

/** Nền sân. Vẽ một lần rồi giữ lại. Gốc = góc trên trái kể cả lề */
export function ground(g: G, m: Field) {
  const [light, dark] = TUFT[m.theme]
  g.fillStyle = GRASS[m.theme]
  g.fillRect(0, 0, W + PAD * 2, H + PAD * 2)
  g.save()
  g.translate(PAD, PAD)
  for (let i = 0; i < 90; i++) oval(g, noise(i) * (W + 1) - 0.5, noise(i + 200) * (H + 1) - 0.5, 0.5 + noise(i + 50) * 0.7, 0.3, i % 2 ? light : dark)
  FLOOR[m.theme](g, m)
  // cỏ, hoa dại
  if (m.theme === 'xom' || m.theme === 'ao')
    for (let i = 0; i < 70; i++) {
      const x = noise(i + 7) * W
      const y = noise(i + 91) * H
      if (m.blocks.some((b) => b.kind === 'pond' && Math.abs(x - 13) < 7 && y > 5.8 && y < 12.2)) continue
      if (i % 4) line(g, [x - 0.08, y - 0.14, x, y, x + 0.02, y - 0.19, x, y, x + 0.1, y - 0.12], '#5f9a3f', 0.04)
      else for (let k = 0; k < 5; k++) oval(g, x + Math.cos(k * 1.26) * 0.07, y + Math.sin(k * 1.26) * 0.07, 0.05, 0.05, k ? '#fff' : '#ffd23f')
    }
  // vũng nước quanh lu
  for (const j of m.jars) oval(g, j.x + 0.1, j.y + 0.35, 1.25, 0.8, 'rgba(79,180,234,.3)')
  g.restore()
}

/** Sào phơi đồ quanh rìa xóm và khung viền */
export function edge(g: G) {
  g.beginPath()
  g.roundRect(-0.12, -0.12, W + 0.24, H + 0.24, 0.3)
  paint(g, undefined, '#7a4d26', 0.24)
  g.setLineDash([0.02, 0.62])
  g.lineCap = 'round'
  paint(g, undefined, '#f0c987', 0.17)
  g.setLineDash([])
}

const ROOFS = [['#d9694f', '#b84d36'], ['#4f9fc4', '#357b9d'], ['#e0a03a', '#b87a1f'], ['#6cab5e', '#4b8540'], ['#c77bb0', '#9e5588'], ['#8a78c9', '#6656a3']]
/** Phần mái nhô lên trên chân nhà */
export const LIFT = 0.55

/** Nhà nhìn chếch từ trên: mái ngói, tường trước có cửa. Gốc = góc trên trái của chân nhà */
export function house(g: G, r: Block) {
  const [roof, deep] = ROOFS[r.look % ROOFS.length]
  const { w, h } = r
  oval(g, w / 2, h - 0.02, w / 2 + 0.12, 0.25, 'rgba(58,36,18,.25)')
  const wall = 1
  // tường trước
  box(g, 0.05, h - wall - 0.2, w - 0.1, wall + 0.2, 0.06, '#fff0cf', INK, 0.06)
  g.fillStyle = '#e9d2a3'
  g.fillRect(0.09, h - 0.2, w - 0.18, 0.17)
  // cửa và cửa sổ
  const door = r.look % 2 ? w * 0.28 : w * 0.72
  box(g, door - 0.34, h - 0.86, 0.68, 0.85, 0.06, '#8a5a30', INK, 0.05)
  line(g, [door, h - 0.8, door, h - 0.06], INK, 0.035)
  oval(g, door + 0.1, h - 0.42, 0.04, 0.04, '#ffd23f', INK, 0.02)
  const win = w - door
  box(g, win - 0.42, h - 0.78, 0.84, 0.46, 0.05, '#a9e0f5', INK, 0.05)
  line(g, [win, h - 0.78, win, h - 0.32], INK, 0.035)
  for (const s of [-1, 1]) box(g, win + s * 0.52 - 0.11, h - 0.8, 0.22, 0.5, 0.03, deep, INK, 0.035)
  // chậu hoa trước cửa sổ
  for (const k of [-0.25, 0, 0.25]) oval(g, win + k, h - 0.27, 0.11, 0.09, '#5a9a45', INK, 0.025)
  for (const k of [-0.25, 0, 0.25]) oval(g, win + k, h - 0.31, 0.045, 0.045, '#ff8fb8')
  // mái
  const top = -LIFT
  const eave = h - wall + 0.05
  const ridge = top + (eave - top) * 0.36
  poly(g, [0.35, top, w - 0.35, top, w + 0.12, ridge, -0.12, ridge], deep, INK, 0.06)
  poly(g, [-0.12, ridge, w + 0.12, ridge, w + 0.2, eave, -0.2, eave], roof, INK, 0.06)
  g.save()
  g.beginPath()
  g.rect(-0.18, ridge, w + 0.36, eave - ridge)
  g.clip()
  const rows = Math.max(2, Math.round((eave - ridge) / 0.34))
  for (let i = 1; i <= rows; i++)
    for (let x = -0.4 + (i % 2) * 0.2; x < w + 0.4; x += 0.4) {
      g.beginPath()
      g.arc(x, ridge + ((eave - ridge) * (i - 0.45)) / rows, 0.2, 0.15, Math.PI - 0.15)
      paint(g, undefined, deep, 0.045)
    }
  g.restore()
  line(g, [-0.1, ridge, w + 0.1, ridge], INK, 0.17)
  line(g, [-0.1, ridge, w + 0.1, ridge], '#fff0cf', 0.08)
  // ăng-ten và mèo
  if (r.look % 3 === 0) {
    const c = w * 0.3
    oval(g, c, ridge - 0.15, 0.3, 0.17, '#f4f0ea', INK, 0.045)
    oval(g, c - 0.24, ridge - 0.26, 0.15, 0.13, '#e9a24a', INK, 0.045)
    poly(g, [c - 0.37, ridge - 0.32, c - 0.33, ridge - 0.5, c - 0.24, ridge - 0.37], '#e9a24a', INK, 0.035)
    poly(g, [c - 0.12, ridge - 0.32, c - 0.14, ridge - 0.5, c - 0.24, ridge - 0.37], '#e9a24a', INK, 0.035)
  } else {
    const c = w * 0.68
    line(g, [c, ridge - 0.05, c, ridge - 0.75], INK, 0.06)
    for (const k of [0.3, 0.5, 0.7]) line(g, [c - 0.28 + k * 0.12, ridge - k, c + 0.28 - k * 0.12, ridge - k], INK, 0.045)
  }
}

/** Tường gạch thấp */
export function wall(g: G, { w, h }: Block) {
  const up = 0.35
  oval(g, w / 2, h, w / 2 + 0.05, 0.12, 'rgba(58,36,18,.25)')
  box(g, 0, -up, w, h + up, 0.08, '#c96f4a', INK, 0.06)
  g.save()
  g.beginPath()
  g.rect(0.04, h - up, w - 0.08, up)
  g.clip()
  g.fillStyle = '#b05a38'
  g.fillRect(0, h - up, w, up)
  for (let x = 0.3; x < w; x += 0.6) line(g, [x, h - up, x, h - up / 2, x + 0.3, h - up / 2, x + 0.3, h], '#8e4527', 0.035)
  g.restore()
  box(g, 0.06, -up + 0.06, w - 0.12, h - 0.12, 0.06, '#e2916c')
  line(g, [0.05, h - up, w - 0.05, h - up], INK, 0.045)
}

const AWNING = ['#e2483d', '#2d8fd5', '#2fa05a', '#f0a02b', '#8a5cd1', '#e86fb0', '#1f9e89', '#d9694f']
/** Sạp chợ: bàn hàng phía trước, mái bạt sọc phía trên */
function stall(g: G, { w, h, look }: Block) {
  const color = AWNING[look % AWNING.length]
  oval(g, w / 2, h, w / 2 + 0.15, 0.2, 'rgba(58,36,18,.25)')
  for (const x of [0.08, w - 0.08]) line(g, [x, -0.7, x, h - 0.05], INK, 0.15)
  for (const x of [0.08, w - 0.08]) line(g, [x, -0.7, x, h - 0.05], '#b98048', 0.08)
  box(g, 0, h - 0.62, w, 0.6, 0.05, '#b98048', INK, 0.055)
  for (let x = 0.4; x < w; x += 0.4) line(g, [x, h - 0.5, x, h - 0.06], '#8f5e30', 0.035)
  // hàng bày trên sạp
  const goods = [['#e2483d', '#ff8a5c'], ['#5a9a45', '#8ccf5c'], ['#f0a02b', '#ffd23f'], ['#8a5cd1', '#c39cf0']]
  for (let k = 0; k < 3; k++) {
    const [deep, light] = goods[(look + k) % goods.length]
    const x = (w * (k + 0.5)) / 3
    for (const [dx, dy] of [[-0.24, 0], [0, 0], [0.24, 0], [-0.12, -0.17], [0.12, -0.17]]) {
      oval(g, x + dx, h - 0.7 + dy, 0.14, 0.13, deep, INK, 0.035)
      oval(g, x + dx - 0.04, h - 0.74 + dy, 0.045, 0.04, light)
    }
  }
  // mái bạt
  const top = -0.95
  const eave = h - 1.05
  const n = Math.round(w / 0.5)
  for (let i = 0; i < n; i++) {
    const a = i / n
    const b = (i + 1) / n
    const at = (k: number, pad: number) => -pad + (w + pad * 2) * k
    g.beginPath()
    g.moveTo(at(a, 0), top)
    g.lineTo(at(b, 0), top)
    g.lineTo(at(b, 0.2), eave)
    g.quadraticCurveTo(at((a + b) / 2, 0.2), eave + 0.3, at(a, 0.2), eave)
    g.closePath()
    paint(g, i % 2 ? '#fff6e2' : color, INK, 0.045)
  }
  line(g, [0, top, w, top], INK, 0.12)
}
/** Sọt rau thấp xếp cạnh nhau */
function crate(g: G, { w, h, look }: Block) {
  oval(g, w / 2, h, w / 2 + 0.08, 0.14, 'rgba(58,36,18,.25)')
  for (const k of [0, 1]) {
    const x = (k * w) / 2
    box(g, x + 0.03, 0.12, w / 2 - 0.06, h - 0.14, 0.12, '#c8925a', INK, 0.055)
    for (const y of [0.42, 0.6]) line(g, [x + 0.08, y, x + w / 2 - 0.08, y], '#8f5e30', 0.04)
    const veg = (look + k) % 2
    for (let i = 0; i < 5; i++) oval(g, x + 0.18 + (i % 3) * 0.21, 0.13 + (i > 2 ? -0.12 : 0.05), 0.15, 0.14, veg ? '#63ab54' : '#f0803a', INK, 0.035)
  }
}
/** Hàng rào tre thấp */
function fence(g: G, { w, h }: Block) {
  const x = w / 2
  oval(g, x + 0.1, h / 2, 0.22, h / 2 + 0.1, 'rgba(58,36,18,.2)')
  for (const up of [0.12, 0.42]) {
    line(g, [x, -up, x, h - up], INK, 0.13)
    line(g, [x, -up, x, h - up], '#b98f3f', 0.07)
  }
  for (let k = 0; k <= 6; k++) {
    const y = (h * k) / 6
    line(g, [x - 0.1, y, x + 0.1, y - 0.62], INK, 0.17)
    line(g, [x - 0.1, y, x + 0.1, y - 0.62], '#e0bd68', 0.1)
  }
}
/** Dãy lớp học mái ngói, tường vàng */
function school(g: G, { w, h, look }: Block) {
  oval(g, w / 2, h, w / 2 + 0.15, 0.25, 'rgba(58,36,18,.25)')
  const top = -LIFT - 0.3
  box(g, 0.05, h - 1.35, w - 0.1, 1.33, 0.05, '#ffd977', INK, 0.06)
  g.fillStyle = '#c9803f'
  g.fillRect(0.09, h - 0.24, w - 0.18, 0.2)
  const n = Math.round(w / 1.25)
  for (let i = 0; i < n; i++) {
    const x = (w * (i + 0.5)) / n
    if (i % 3 === 1) box(g, x - 0.3, h - 1.05, 0.6, 1.03, 0.04, '#4b8a6a', INK, 0.05)
    else {
      box(g, x - 0.36, h - 0.98, 0.72, 0.52, 0.04, '#a9e0f5', INK, 0.05)
      line(g, [x, h - 0.98, x, h - 0.46], INK, 0.035)
    }
  }
  const eave = h - 1.2
  const ridge = top + 0.5
  poly(g, [0.4, top, w - 0.4, top, w + 0.12, ridge, -0.12, ridge], '#a8452f', INK, 0.06)
  poly(g, [-0.12, ridge, w + 0.12, ridge, w + 0.2, eave, -0.2, eave], '#d9694f', INK, 0.06)
  for (let i = 1; i < 4; i++) line(g, [-0.1, ridge + ((eave - ridge) * i) / 4, w + 0.1, ridge + ((eave - ridge) * i) / 4], '#b84d36', 0.045)
  for (let x = 0.4; x < w; x += 0.5) line(g, [x, ridge + 0.05, x, eave - 0.05], '#c65a41', 0.04)
  // bảng tên
  box(g, w / 2 - 1.75, ridge + 0.06, 3.5, 0.62, 0.1, '#fff6e2', INK, 0.055)
  g.font = '800 0.4px "Be Vietnam Pro", system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = '#a92c23'
  g.fillText(look % 2 ? 'NHÀ ĂN' : 'LỚP HỌC', w / 2, ridge + 0.39)
}
function bench(g: G, { w, h }: Block) {
  oval(g, w / 2, h, w / 2, 0.12, 'rgba(58,36,18,.25)')
  for (const x of [0.25, w - 0.45]) box(g, x, 0.2, 0.2, h - 0.18, 0.03, '#8d8577', INK, 0.045)
  box(g, 0, -0.06, w, 0.4, 0.08, '#cfc7b8', INK, 0.055)
  line(g, [0.12, 0.03, w - 0.12, 0.03], '#efe9dd', 0.05)
}
/** Bàn bóng */
function table(g: G, { w, h }: Block) {
  oval(g, w / 2, h, w / 2, 0.16, 'rgba(58,36,18,.25)')
  for (const x of [0.15, w - 0.3]) box(g, x, h - 0.4, 0.15, 0.4, 0.02, '#6b6357', INK, 0.04)
  box(g, 0, -0.2, w, h, 0.05, '#2d7fb8', INK, 0.06)
  box(g, 0.1, -0.1, w - 0.2, h - 0.2, 0.02, undefined, '#fff', 0.05)
  line(g, [0.1, h / 2 - 0.2, w - 0.1, h / 2 - 0.2], '#fff', 0.035)
  box(g, w / 2 - 0.05, -0.42, 0.1, h + 0.12, 0.03, 'rgba(255,255,255,.85)', INK, 0.04)
}
/** Trống trường, gốc = tâm */
function drum(g: G) {
  oval(g, 0, 0.42, 0.62, 0.2, 'rgba(58,36,18,.28)')
  for (const s of [-1, 1]) line(g, [s * 0.5, 0.42, -s * 0.35, -0.2], INK, 0.17)
  for (const s of [-1, 1]) line(g, [s * 0.5, 0.42, -s * 0.35, -0.2], '#96633a', 0.09)
  g.beginPath()
  g.moveTo(-0.46, -0.95)
  g.bezierCurveTo(-0.72, -0.6, -0.72, -0.2, -0.46, 0.12)
  g.quadraticCurveTo(0, 0.3, 0.46, 0.12)
  g.bezierCurveTo(0.72, -0.2, 0.72, -0.6, 0.46, -0.95)
  g.closePath()
  paint(g, '#c5382e', INK, 0.06)
  for (const y of [-0.74, -0.02]) {
    g.beginPath()
    g.moveTo(-0.58, y)
    g.quadraticCurveTo(0, y + 0.22, 0.58, y)
    paint(g, undefined, '#ffd23f', 0.07)
  }
  oval(g, 0, -0.95, 0.47, 0.19, '#f6e2b8', INK, 0.055)
}
/** Đống rơm, gốc = tâm, bán kính r */
function stack(g: G, r: number, look: number) {
  oval(g, 0, 0.35, r + 0.12, r * 0.62, 'rgba(58,36,18,.25)')
  line(g, [0, -r * 1.2, 0, -r * 1.2 - 0.6], INK, 0.15)
  line(g, [0, -r * 1.2, 0, -r * 1.2 - 0.6], '#96633a', 0.08)
  g.beginPath()
  g.moveTo(-r, 0.3)
  g.bezierCurveTo(-r * 1.02, -r * 0.8, -r * 0.5, -r * 1.35, 0, -r * 1.42)
  g.bezierCurveTo(r * 0.5, -r * 1.35, r * 1.02, -r * 0.8, r, 0.3)
  g.quadraticCurveTo(0, r * 1.02, -r, 0.3)
  g.closePath()
  paint(g, '#efbf4b', INK, 0.07)
  g.save()
  g.clip()
  for (let i = 0; i < 46; i++) {
    const x = (noise(i + look * 50) * 2 - 1) * r
    const y = 0.7 - noise(i + 300 + look * 50) * r * 2.1
    line(g, [x, y, x + x * 0.12, y + 0.34], i % 3 ? '#d79f2f' : '#ffe08a', 0.055)
  }
  g.restore()
}
/** Xe kéo chở lúa */
function cart(g: G, { w, h }: Block) {
  oval(g, w / 2, h, w / 2 + 0.1, 0.16, 'rgba(58,36,18,.25)')
  for (let i = 0; i < 7; i++) oval(g, 0.3 + (i * (w - 0.6)) / 6, 0.05 - (i % 2) * 0.14, 0.27, 0.2, i % 2 ? '#ffd86b' : '#efbf4b', INK, 0.04)
  box(g, 0, 0.15, w, h - 0.45, 0.06, '#b98048', INK, 0.055)
  line(g, [0.1, 0.4, w - 0.1, 0.4], '#8f5e30', 0.045)
  for (const x of [0.42, w - 0.42]) {
    oval(g, x, h - 0.25, 0.32, 0.32, '#8a5a30', INK, 0.055)
    oval(g, x, h - 0.25, 0.1, 0.1, '#ffd23f', INK, 0.035)
  }
}

/** Lu nước, gốc = tâm; full = đang có người múc */
export function jar(g: G, t: number, near: boolean) {
  oval(g, 0, 0.42, 0.66, 0.24, 'rgba(58,36,18,.28)')
  g.beginPath()
  g.moveTo(-0.4, -0.55)
  g.bezierCurveTo(-0.78, -0.25, -0.7, 0.28, -0.36, 0.48)
  g.quadraticCurveTo(0, 0.6, 0.36, 0.48)
  g.bezierCurveTo(0.7, 0.28, 0.78, -0.25, 0.4, -0.55)
  g.closePath()
  paint(g, '#a9623a', INK, 0.06)
  g.beginPath()
  g.moveTo(-0.6, -0.1)
  g.quadraticCurveTo(0, 0.12, 0.6, -0.1)
  paint(g, undefined, '#7d4322', 0.06)
  line(g, [-0.42, -0.3, -0.48, 0.1], 'rgba(255,255,255,.35)', 0.08)
  oval(g, 0, -0.55, 0.47, 0.2, '#c47a4d', INK, 0.055)
  oval(g, 0, -0.55, 0.36, 0.14, WATER, INK, 0.035)
  const p = (t / 1400) % 1
  oval(g, 0.02, -0.55, 0.3 * p, 0.11 * p, undefined, `rgba(255,255,255,${0.9 * (1 - p)})`, 0.035)
  // gáo dừa
  line(g, [0.2, -0.58, 0.66, -0.86], INK, 0.12)
  line(g, [0.2, -0.58, 0.66, -0.86], '#d9a765', 0.065)
  oval(g, 0.17, -0.56, 0.14, 0.09, '#8a5a30', INK, 0.035)
  if (near) {
    const y = -1.15 + Math.sin(t / 200) * 0.06
    poly(g, [-0.17, y, 0.17, y, 0, y + 0.22], '#fff', INK, 0.05)
  }
}

/** Dừa ở bờ ao, phượng ở sân trường, còn lại là cây ăn trái */
function tree(g: G, theme: Theme) {
  oval(g, 0, 0.08, 0.75, 0.3, 'rgba(58,36,18,.25)')
  if (theme === 'ao') {
    line(g, [0, 0.05, 0.08, -0.6, 0, -1.35], INK, 0.27)
    line(g, [0, 0.05, 0.08, -0.6, 0, -1.35], '#b08457', 0.17)
    for (const y of [-0.2, -0.5, -0.8]) line(g, [-0.03, y, 0.14, y], '#7d5a36', 0.035)
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (1.12 + i * 0.127) + (i % 2 ? 0.25 : -0.12)
      const x = Math.cos(a) * 1.05
      const y = -1.4 + Math.sin(a) * 0.55
      g.beginPath()
      g.moveTo(0, -1.4)
      g.quadraticCurveTo(x * 0.55, y - 0.42, x, y + 0.42)
      g.quadraticCurveTo(x * 0.5, y + 0.02, 0, -1.28)
      g.closePath()
      paint(g, i % 2 ? '#4f9d4b' : '#69b656', INK, 0.05)
    }
    for (const x of [-0.14, 0.12, 0]) oval(g, x, -1.22 + (x ? 0 : 0.08), 0.12, 0.13, '#8fbf4a', INK, 0.04)
    return
  }
  const red = theme === 'truong'
  poly(g, [-0.17, 0.12, -0.1, -0.7, 0.1, -0.7, 0.17, 0.12], '#96633a', INK, 0.055)
  for (const [x, y, r] of [[-0.5, -1, 0.48], [0.5, -1, 0.48], [0, -0.85, 0.5], [0, -1.45, 0.56]]) oval(g, x, y, r, r * 0.88, red ? '#c93a2c' : '#4f9444', INK, 0.055)
  for (const [x, y, r] of [[-0.45, -1.08, 0.36], [0.42, -1.08, 0.36], [0, -1.05, 0.46], [0, -1.52, 0.42]]) oval(g, x, y, r, r * 0.8, red ? '#ee5a3c' : '#63ab54')
  for (const [x, y] of [[-0.5, -0.92], [0.35, -0.88], [0.1, -1.4], [-0.2, -1.62], [0.58, -1.2]]) oval(g, x, y, 0.1, 0.12, red ? '#63ab54' : '#ffb52e', INK, 0.03)
}

/** Bụi cây, bán kính r, gốc = tâm */
export function bush(g: G, theme: Theme, r: number, t: number, shaking: boolean) {
  const sway = shaking ? Math.sin(t / 45) * 0.05 : 0
  if (theme === 'dong') {
    // khóm lúa chín
    oval(g, 0, 0.12, r * 0.98, r * 0.66, '#7f8a34')
    for (let i = 0; i < 45; i++) {
      const row = Math.floor(i / 9)
      const x = ((i % 9) / 8 - 0.5) * r * 1.75 * Math.sqrt(1 - ((row - 2) / 3) ** 2)
      const y = (row - 2) * r * 0.29 + 0.22 + ((i % 9) % 2) * 0.07
      const top = y - 0.75 - noise(i) * 0.2
      const lean = (noise(i + 9) - 0.5) * 0.4 + sway * 3
      line(g, [x, y, x + lean * 0.4, top], i % 2 ? '#a9ad3f' : '#8ea03c', 0.075)
      oval(g, x + lean * 0.4 + 0.05, top, 0.07, 0.19, i % 3 ? '#f2c544' : '#ffdf7a', '#a87a1c', 0.025, lean + 0.3)
    }
    return
  }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.4
    oval(g, Math.cos(a) * r * 0.66 + sway, Math.sin(a) * r * 0.5 - 0.25, r * 0.4, r * 0.36, '#3f8a45', INK, 0.055)
  }
  oval(g, sway, -0.28, r * 0.82, r * 0.62, '#4c9b50')
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4
    const d = r * 0.16 * Math.sqrt(i * 2)
    oval(g, Math.cos(a) * d + sway, Math.sin(a) * d * 0.75 - 0.32, r * 0.2, r * 0.13, '#66b562', undefined, 0, a)
  }
  for (const [x, y] of [[-0.45, -0.5], [0.4, -0.15], [0.1, -0.75]]) oval(g, x * r + sway, y * r - 0.1, 0.075, 0.075, '#ff7d9c', INK, 0.025)
}

/** Vật cản đứng yên, vẽ sẵn thành hình để mỗi khung chỉ phải dán */
export interface Solid {
  y: number // mép chân, để xếp trước sau
  x0: number
  y0: number
  w: number
  h: number
  draw(g: G): void
}
const RECTS: Partial<Record<Block['kind'], (g: G, b: Block) => void>> = { house, wall, stall, crate, fence, school, bench, table, cart }
/** Lu vẽ riêng vì mặt nước động đậy, ao đã nằm sẵn trong nền */
export const solidsOf = (m: Field): Solid[] =>
  m.blocks.flatMap((b): Solid[] => {
    const draw = RECTS[b.kind]
    if (draw)
      return [{
        y: b.y + b.h, x0: b.x - 0.4, y0: b.y - 1.6, w: b.w + 0.8, h: b.h + 2,
        draw: (g) => {
          g.translate(0.4, 1.6)
          draw(g, b)
        },
      }]
    if (b.kind === 'jar' || b.kind === 'pond') return []
    return [{
      y: b.y + (b.kind === 'stack' ? 0.5 : 0.1), x0: b.x - 1.6, y0: b.y - 2.6, w: 3.2, h: 3.9,
      draw: (g) => {
        g.translate(1.6, 2.6)
        if (b.kind === 'stack') stack(g, b.r, b.look)
        else if (b.kind === 'drum') drum(g)
        else tree(g, m.theme)
      },
    }]
  })

// ---------------------------------------------------------------- nhân vật

export interface Pose {
  dir: number // hướng súng (rad)
  walk: number // 0 = đứng yên, không thì pha bước chân
  wet: number // 0..100
  main: string
  deep: string
  coat: boolean
  fire: boolean
  crown?: boolean
  happy?: boolean
  gun?: boolean
}

function cap(g: G, color: string, front: boolean) {
  g.beginPath()
  g.arc(0, -0.15, 0.345, Math.PI, 0)
  if (front) {
    g.quadraticCurveTo(0.24, -0.32, 0.06, -0.33)
    g.quadraticCurveTo(-0.18, -0.33, -0.345, -0.15)
  } else {
    g.quadraticCurveTo(0.3, 0.12, 0, 0.12)
    g.quadraticCurveTo(-0.3, 0.12, -0.345, -0.15)
  }
  g.closePath()
  paint(g, color, INK, 0.045)
}
/** Kiểu tóc hoặc mũ riêng của từng ghế. back = lớp nằm sau đầu */
function hair(g: G, seat: number, back: boolean, front: boolean, main: string, deep: string) {
  if (back) {
    if (seat === 1) for (const s of [-1, 1]) {
      oval(g, s * 0.42, -0.1, 0.1, 0.19, DARK, INK, 0.04, s * -0.35)
      oval(g, s * 0.36, -0.26, 0.07, 0.07, main, INK, 0.03)
    }
    else if (seat === 3) box(g, -0.38, -0.42, 0.76, 0.5, 0.2, DARK, INK, 0.045)
    else if (seat === 5) oval(g, 0, -0.56, 0.16, 0.15, DARK, INK, 0.045)
    else if (seat === 7) for (const [x, y] of [[-0.3, -0.3], [0.3, -0.3], [-0.17, -0.48], [0.17, -0.48], [0, -0.52]]) oval(g, x, y, 0.17, 0.16, '#6b3f22', INK, 0.045)
    return
  }
  if (!front || [1, 3, 5].includes(seat)) cap(g, seat === 7 ? '#6b3f22' : DARK, front)
  if (seat === 0) {
    poly(g, [-0.46, -0.3, 0, -0.74, 0.46, -0.3], '#f3dda3', INK, 0.045)
    g.beginPath()
    g.ellipse(0, -0.3, 0.46, 0.085, 0, 0, Math.PI)
    paint(g, '#e2c47c', INK, 0.045)
  } else if (seat === 2 || seat === 6) {
    g.beginPath()
    g.arc(0, -0.26, 0.345, Math.PI, 0)
    g.closePath()
    paint(g, seat === 6 ? '#f3e6c4' : main, INK, 0.045)
    // số 6 đội mũ tai bèo, số 2 mũ lưỡi trai
    if (seat === 6) oval(g, 0, -0.25, 0.47, 0.1, '#f3e6c4', INK, 0.045)
    else if (front) oval(g, 0, -0.25, 0.32, 0.085, deep, INK, 0.04)
    if (seat === 6) line(g, [-0.31, -0.33, 0.31, -0.33], main, 0.07)
  } else if (seat === 3) {
    for (const s of [-1, 1]) poly(g, [0.2, -0.47, 0.2 + s * 0.16, -0.58, 0.2 + s * 0.16, -0.38], main, INK, 0.03)
    oval(g, 0.2, -0.475, 0.045, 0.045, '#fff', INK, 0.025)
  } else if (seat === 4) {
    poly(g, [-0.35, -0.2, -0.42, -0.42, -0.26, -0.4, -0.24, -0.62, -0.08, -0.47, 0.02, -0.68, 0.12, -0.47, 0.28, -0.6, 0.27, -0.4, 0.42, -0.4, 0.35, -0.2, ...(front ? [0.18, -0.31, 0.02, -0.26, -0.16, -0.32] : [0.3, 0, -0.3, 0])], DARK, INK, 0.045)
  } else if (seat === 5) line(g, [-0.13, -0.46, 0.13, -0.46], main, 0.07)
  else if (seat === 7 && front) for (const x of [-0.2, 0, 0.2]) oval(g, x, -0.38, 0.13, 0.1, '#6b3f22', INK, 0.04)
}

/** Súng nước nhìn ngang, nòng hướng sang phải; gốc = tay cầm */
export function gun(g: G, main: string, deep: string) {
  box(g, -0.13, 0.02, 0.12, 0.2, 0.04, deep, INK, 0.04)
  oval(g, 0, -0.17, 0.15, 0.12, WATER, INK, 0.04) // bình nước
  oval(g, -0.04, -0.2, 0.05, 0.03, FOAM)
  box(g, -0.2, -0.09, 0.44, 0.16, 0.06, main, INK, 0.045)
  box(g, 0.23, -0.06, 0.16, 0.09, 0.03, '#ffd23f', INK, 0.04)
}

/** Đầu đứa trẻ có sẵn của từng ghế, chưa có lớp tóc hay mũ phía trước */
function child(g: G, seat: number, pose: Pose, t: number, side: number) {
  const { main, deep } = pose
  const front = Math.sin(pose.dir) > -0.5
  hair(g, seat, true, front, main, deep)
  oval(g, 0, -0.15, 0.345, 0.3, SKIN, INK, 0.05)
  if (front) {
    const dx = side * 0.1
    const blink = Math.floor(t / 180 + seat * 5) % 19 === 0
    for (const s of [-1, 1]) {
      const x = dx + s * 0.125
      if (pose.wet > 70 && !pose.happy) line(g, [x - 0.05 * s, -0.16, x + 0.03 * s, -0.12, x - 0.05 * s, -0.08], INK, 0.035)
      else {
        oval(g, x, -0.12, 0.045, blink ? 0.012 : 0.062, INK)
        if (!blink) oval(g, x + 0.015, -0.145, 0.017, 0.017, '#fff')
      }
      oval(g, dx + s * 0.21, -0.03, 0.05, 0.03, 'rgba(255,110,90,.5)')
    }
    g.beginPath()
    if (pose.happy || pose.fire) {
      g.arc(dx, -0.03, 0.065, 0, Math.PI)
      g.closePath()
      paint(g, '#b8332e', INK, 0.025)
    } else if (pose.wet > 70) {
      g.arc(dx, 0.03, 0.05, Math.PI + 0.3, -0.3)
      paint(g, undefined, INK, 0.032)
    } else {
      g.arc(dx, -0.045, 0.05, 0.25, Math.PI - 0.25)
      paint(g, undefined, INK, 0.032)
    }
  }
}

/** Một đứa trẻ trong xóm; gốc = giữa hai chân, cao khoảng 1,2 */
export function kid(g: G, seat: number, pose: Pose, t: number) {
  const { main, deep, dir } = pose
  const look = lookOf(seat)
  const skin = look ? skinOf(look) : SKIN
  const side = Math.abs(Math.cos(dir)) > 0.38 ? Math.sign(Math.cos(dir)) : 0
  const front = Math.sin(dir) > -0.5
  const bob = pose.walk ? Math.abs(Math.sin(pose.walk)) * 0.07 : Math.sin(t / 320 + seat) * 0.012
  oval(g, 0, 0.02, 0.3, 0.1, 'rgba(58,36,18,.28)')
  g.save()
  g.translate(0, -0.42)
  if (pose.happy) g.translate(0, -Math.abs(Math.sin(t / 140)) * 0.22)
  const sw = pose.walk ? Math.sin(pose.walk) * 0.12 : 0
  for (const s of [-1, 1]) {
    const lift = side ? 0 : Math.max(0, s * sw)
    const x = s * 0.12 + (side ? s * sw : 0)
    line(g, [s * 0.1, 0.24, x, 0.36 - lift], INK, 0.15)
    line(g, [s * 0.1, 0.24, x, 0.36 - lift], skin, 0.09)
    oval(g, x + side * 0.03, 0.4 - lift, 0.11, 0.065, main, INK, 0.04)
  }
  g.translate(0, -bob)
  const aim = () => {
    if (pose.gun === false) return
    const kick = pose.fire ? Math.sin(t / 25) * 0.02 : 0
    const x = Math.cos(dir) * (0.3 - kick)
    const y = 0.07 + Math.sin(dir) * 0.16
    for (const s of [-1, 1]) {
      line(g, [s * 0.19, 0.06, x, y], INK, 0.16)
      line(g, [s * 0.19, 0.06, x, y], skin, 0.09)
    }
    g.save()
    g.translate(x, y)
    g.rotate(dir)
    if (Math.cos(dir) < 0) g.scale(1, -1)
    gun(g, main, deep)
    g.restore()
  }
  if (!front) aim()
  box(g, -0.19, 0.12, 0.38, 0.17, 0.06, deep, INK, 0.045)
  box(g, -0.22, -0.02, 0.44, 0.24, 0.1, main, INK, 0.045)
  if (pose.coat) {
    poly(g, [-0.2, -0.06, 0.2, -0.06, 0.34, 0.3, -0.34, 0.3], '#ffe14d', INK, 0.05)
    line(g, [0, -0.02, 0, 0.28], '#c9a100', 0.035)
  } else if (pose.wet > 25) {
    // áo loang nước
    g.globalAlpha = Math.min(0.75, pose.wet / 130)
    for (const [x, y, r] of [[-0.1, 0.05, 0.08], [0.1, 0.12, 0.09], [0.02, 0.18, 0.06]]) oval(g, x, y, r, r * 0.8, '#2b6f9c')
    g.globalAlpha = 1
  }
  if (look) {
    const blink = Math.floor(t / 180 + seat * 5) % 19 === 0
    drawHead(g, look, { x: 0, y: -0.15, r: 0.345, accent: main, mood: pose.happy ? 'happy' : pose.wet > 70 ? 'effort' : pose.fire ? 'open' : blink ? 'blink' : 'ok', turn: side * 0.2, back: !front, bare: pose.coat })
  } else child(g, seat, pose, t, side)
  if (pose.coat) {
    // mũ trùm áo mưa
    g.beginPath()
    g.arc(0, -0.17, 0.39, Math.PI * 0.95, Math.PI * 0.05)
    if (front) g.quadraticCurveTo(0, -0.62, -0.385, -0.11)
    else g.quadraticCurveTo(0, 0.25, -0.385, -0.11)
    g.closePath()
    paint(g, '#ffe14d', INK, 0.05)
  } else if (!look) hair(g, seat, false, front, main, deep)
  if (pose.crown) {
    const y = pose.coat ? -0.5 : look ? (look.hat ? -0.7 : -0.5) : seat === 0 ? -0.66 : -0.52
    poly(g, [-0.24, y, -0.28, y - 0.3, -0.12, y - 0.16, 0, y - 0.36, 0.12, y - 0.16, 0.28, y - 0.3, 0.24, y], '#ffcf33', INK, 0.045)
    oval(g, 0, y - 0.09, 0.045, 0.045, '#e2483d')
  }
  if (front) aim()
  g.restore()
  // nước nhỏ giọt
  if (pose.wet > 40)
    for (let i = 0; i < (pose.wet > 70 ? 4 : 2); i++) {
      const p = (t / 620 + i * 0.37) % 1
      oval(g, (i % 2 ? 1 : -1) * (0.2 + i * 0.05), -0.75 + p * 0.75, 0.035, 0.055, WATER)
    }
}

/** Tên, thanh nước trên áo; gốc = giữa hai chân */
export function tag(g: G, text: string, color: string, wet: number, mine: boolean) {
  g.font = '800 0.29px "Be Vietnam Pro", system-ui, sans-serif'
  const w = Math.max(0.9, g.measureText(text).width + 0.3)
  const y = -1.5
  box(g, -w / 2, y - 0.2, w, 0.4, 0.19, color, mine ? '#fff' : INK, mine ? 0.07 : 0.045)
  g.fillStyle = '#fff'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, 0, y + 0.015)
  if (wet < 1) return
  box(g, -0.5, y + 0.25, 1, 0.17, 0.08, '#fff', INK, 0.04)
  box(g, -0.47, y + 0.28, 0.94 * Math.min(1, wet / 100), 0.11, 0.05, wet > 70 ? '#e2483d' : '#2d9cdb')
}

/** Bong bóng lời nói trên đầu, p = 0..1 */
export function bubble(g: G, text: string, p: number) {
  const k = Math.min(1, p * 12)
  g.save()
  g.translate(0, -1.85)
  g.scale(k, k)
  g.globalAlpha = Math.min(1, (1 - p) * 5)
  g.font = '800 0.34px "Be Vietnam Pro", system-ui, sans-serif'
  const w = g.measureText(text).width + 0.36
  poly(g, [-0.12, -0.05, 0.12, -0.05, 0, 0.16], '#fff', INK, 0.05)
  box(g, -w / 2, -0.58, w, 0.55, 0.24, '#fff', INK, 0.05)
  g.fillStyle = '#fff'
  g.fillRect(-0.1, -0.1, 0.2, 0.06)
  g.fillStyle = INK
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, 0, -0.29)
  g.restore()
}

/** Dấu ngắm quanh người mình đang có thù */
export function target(g: G, t: number) {
  g.save()
  g.scale(1, 0.55)
  g.rotate(t / 500)
  oval(g, 0, 0, 0.56, 0.56, undefined, '#e2483d', 0.08)
  for (let i = 0; i < 4; i++) {
    g.rotate(Math.PI / 2)
    line(g, [0.46, 0, 0.72, 0], '#e2483d', 0.1)
  }
  g.restore()
}

/** Vòng bảo vệ lúc mới thay áo */
export function shield(g: G, t: number) {
  g.globalAlpha = 0.45 + Math.sin(t / 80) * 0.25
  oval(g, 0, -0.5, 0.62, 0.72, 'rgba(255,255,255,.35)', '#fff', 0.07)
  g.globalAlpha = 1
}

export function balloon(g: G, color = '#ff6fa3') {
  poly(g, [-0.07, 0.24, 0.07, 0.24, 0, 0.13], color, INK, 0.035)
  oval(g, 0, -0.02, 0.2, 0.22, color, INK, 0.045)
  oval(g, -0.07, -0.1, 0.055, 0.04, 'rgba(255,255,255,.8)', undefined, 0, -0.6)
}
export function raincoat(g: G) {
  poly(g, [-0.14, -0.24, 0.14, -0.24, 0.34, 0, 0.23, 0.1, 0.17, 0.03, 0.2, 0.28, -0.2, 0.28, -0.17, 0.03, -0.23, 0.1, -0.34, 0], '#ffe14d', INK, 0.045)
  line(g, [0, -0.2, 0, 0.26], '#c9a100', 0.03)
  oval(g, 0, -0.24, 0.12, 0.07, '#e6c528', INK, 0.035)
}
/** Món đồ lơ lửng trên đất */
export function item(g: G, kind: 'balloon' | 'coat', t: number) {
  const p = (t / 1100) % 1
  oval(g, 0, 0.1, 0.32 + p * 0.25, 0.16 + p * 0.12, undefined, `rgba(255,255,255,${0.9 * (1 - p)})`, 0.06)
  oval(g, 0, 0.1, 0.22, 0.09, 'rgba(58,36,18,.25)')
  g.save()
  g.translate(0, -0.28 + Math.sin(t / 260) * 0.07)
  g.scale(1.15, 1.15)
  if (kind === 'coat') raincoat(g)
  else balloon(g)
  g.restore()
}

/** Tia nước: mỗi giọt kéo theo vệt để nối thành dòng. h = độ cao so với đất */
export function jet(g: G, x: number, y: number, vx: number, vy: number, h: number, len: number) {
  const n = Math.hypot(vx, vy) || 1
  const tx = x - (vx / n) * len
  const ty = y - (vy / n) * len
  oval(g, x, y, 0.1, 0.05, 'rgba(58,36,18,.16)')
  line(g, [tx, ty - h, x, y - h], '#2a86c4', 0.24)
  line(g, [tx, ty - h, x, y - h], WATER, 0.17)
  line(g, [tx, ty - h - 0.035, x, y - h - 0.035], FOAM, 0.05)
  oval(g, x, y - h, 0.13, 0.13, WATER, '#2a86c4', 0.035)
  oval(g, x - 0.03, y - h - 0.04, 0.045, 0.045, FOAM)
}
/** Nước văng khi trúng, p = 0..1 */
export function splash(g: G, p: number, size: number) {
  g.globalAlpha = 1 - p * p
  oval(g, 0, 0, size * (0.25 + p * 0.5), size * (0.13 + p * 0.26), undefined, FOAM, 0.06)
  const n = size > 1 ? 14 : 6
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + size
    const d = size * (0.15 + p * (0.55 + (i % 3) * 0.14))
    oval(g, Math.cos(a) * d, Math.sin(a) * d * 0.6 - Math.sin(p * Math.PI) * 0.35 * size, 0.075 * size ** 0.4 * (1 - p * 0.5), 0.095 * size ** 0.4 * (1 - p * 0.5), i % 3 ? WATER : FOAM, '#2a86c4', 0.02)
  }
  g.globalAlpha = 1
}
export function puddle(g: G, p: number) {
  g.globalAlpha = Math.min(1, (1 - p) * 3)
  oval(g, 0, 0, 0.75, 0.38, 'rgba(79,180,234,.65)', '#2a86c4', 0.04)
  oval(g, -0.2, -0.08, 0.2, 0.07, 'rgba(255,255,255,.7)')
  g.globalAlpha = 1
}

export function floatText(g: G, text: string, color: string, p: number, size = 0.62) {
  g.globalAlpha = Math.min(1, (1 - p) * 2.5)
  g.font = `800 ${size}px "Be Vietnam Pro", system-ui, sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineJoin = 'round'
  g.strokeStyle = '#fff'
  g.lineWidth = size * 0.28
  g.strokeText(text, 0, -1 - p * 0.9)
  g.fillStyle = color
  g.fillText(text, 0, -1 - p * 0.9)
  g.globalAlpha = 1
}

/** Chấm nhắm: đường mờ trước nòng súng */
export function sight(g: G, x: number, y: number, ang: number, range: number) {
  for (let d = 1; d < range; d += 0.55) {
    g.globalAlpha = 0.75 * (1 - (d / range) * 0.6)
    oval(g, x + Math.cos(ang) * d, y + Math.sin(ang) * d, 0.055, 0.055, '#fff', INK, 0.025)
  }
  g.globalAlpha = 1
}

/** Mũi tên ở mép màn hình chỉ về người ở ngoài tầm nhìn */
export function pointer(g: G, ang: number, color: string, crown: boolean) {
  oval(g, 0, 0, 0.27, 0.27, color, INK, 0.045)
  g.save()
  g.rotate(ang)
  poly(g, [0.28, -0.14, 0.5, 0, 0.28, 0.14], color, INK, 0.045)
  g.restore()
  if (crown) poly(g, [-0.13, 0.09, -0.16, -0.09, -0.06, -0.02, 0, -0.13, 0.06, -0.02, 0.16, -0.09, 0.13, 0.09], '#ffcf33', INK, 0.03)
}

/** Bản đồ nhỏ góc màn hình; 1 đơn vị = 1 mét xóm, vẽ sau khi đã thu nhỏ */
export function miniMap(g: G, m: Field) {
  box(g, -0.6, -0.6, W + 1.2, H + 1.2, 1.4, 'rgba(255,250,240,.82)', INK, 0.5)
  for (const b of m.bushes) oval(g, b.x, b.y, b.r, b.r, m.theme === 'dong' ? '#e3b93e' : '#7fbf6d')
  for (const b of m.blocks) {
    if (b.kind === 'jar') oval(g, b.x, b.y, 0.95, 0.95, '#2d9cdb', '#fff', 0.25)
    else if (b.kind === 'tree') oval(g, b.x, b.y, 0.6, 0.6, '#4f9444')
    else box(g, b.x - b.r, b.y - b.r, b.w + b.r * 2, b.h + b.r * 2, b.r || 0.3, b.kind === 'pond' ? '#58b7dc' : b.low ? '#d9bb8f' : '#b98a5c')
  }
}

/** Cả sân thu nhỏ để chọn bản đồ; gốc = góc trên trái kể cả lề */
export function preview(g: G, m: Field) {
  ground(g, m)
  g.translate(PAD, PAD)
  const put = (y: number, x0: number, y0: number, draw: (g: G) => void) => ({ y, x0, y0, draw })
  const list = [
    ...solidsOf(m).map((o) => put(o.y, o.x0, o.y0, o.draw)),
    ...m.jars.map((j) => put(j.y + 0.4, j.x, j.y, (g) => jar(g, 0, false))),
    ...m.bushes.map((b) => put(b.y + b.r * 0.6, b.x, b.y, (g) => bush(g, m.theme, b.r, 0, false))),
  ]
  for (const o of list.sort((a, b) => a.y - b.y)) {
    g.save()
    g.translate(o.x0, o.y0)
    o.draw(g)
    g.restore()
  }
}
