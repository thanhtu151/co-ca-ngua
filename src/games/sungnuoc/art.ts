// Vẽ "Bắn Súng Nước" trên canvas. Đơn vị là mét sân: gọi hàm khi ngữ cảnh đã được phóng để 1 = một đơn vị.
import { BUSHES, H, JARS, RECTS, TREES, W, type Rect } from './map'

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

/** Nền xóm: đường gạch, cỏ, vũng nước. Vẽ một lần rồi giữ lại. Gốc = góc trên trái kể cả lề */
export function ground(g: G) {
  g.fillStyle = '#8fbf5f'
  g.fillRect(0, 0, W + PAD * 2, H + PAD * 2)
  g.save()
  g.translate(PAD, PAD)
  for (let i = 0; i < 90; i++) oval(g, noise(i) * (W + 1) - 0.5, noise(i + 200) * (H + 1) - 0.5, 0.5 + noise(i + 50) * 0.7, 0.3, i % 2 ? '#99c869' : '#86b657')
  // đường xóm lát gạch: một vòng quanh nhà và lối cắt ngang giữa xóm
  const road = (x: number, y: number, w: number, h: number) => {
    box(g, x - 0.12, y - 0.12, w + 0.24, h + 0.24, 0.5, '#c79a63')
    box(g, x, y, w, h, 0.42, '#efcf97')
    g.save()
    g.beginPath()
    g.roundRect(x, y, w, h, 0.42)
    g.clip()
    for (let r = Math.floor(y); r < y + h; r++)
      for (let c = Math.floor(x) - 1; c < x + w; c++) {
        const n = noise(r * 41 + c * 13)
        if (n > 0.55) box(g, c + (r % 2) * 0.5 + 0.04, r + 0.04, 0.92, 0.92, 0.12, n > 0.8 ? '#f5d9a6' : '#e8c58a')
      }
    g.restore()
  }
  road(0.3, 0.3, W - 0.6, 2)
  road(0.3, H - 2.3, W - 0.6, 2)
  road(0.3, 0.3, 2.6, H - 0.6)
  road(W - 2.9, 0.3, 2.6, H - 0.6)
  road(0.3, 7.6, W - 0.6, 2.8)
  road(8.5, 0.3, 2, H - 0.6)
  road(15.5, 0.3, 2, H - 0.6)
  // cỏ, hoa dại, dép bỏ quên
  for (let i = 0; i < 70; i++) {
    const x = noise(i + 7) * W
    const y = noise(i + 91) * H
    if (i % 4) line(g, [x - 0.08, y - 0.14, x, y, x + 0.02, y - 0.19, x, y, x + 0.1, y - 0.12], '#5f9a3f', 0.04)
    else for (let k = 0; k < 5; k++) oval(g, x + Math.cos(k * 1.26) * 0.07, y + Math.sin(k * 1.26) * 0.07, 0.05, 0.05, k ? '#fff' : '#ffd23f')
  }
  // vũng nước quanh lu
  for (const j of JARS) oval(g, j.x + 0.1, j.y + 0.35, 1.25, 0.8, 'rgba(79,180,234,.3)')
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
export function house(g: G, r: Rect) {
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
export function wall(g: G, { w, h }: Rect) {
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

export function tree(g: G) {
  oval(g, 0, 0.08, 0.75, 0.3, 'rgba(58,36,18,.25)')
  poly(g, [-0.17, 0.12, -0.1, -0.7, 0.1, -0.7, 0.17, 0.12], '#96633a', INK, 0.055)
  for (const [x, y, r] of [[-0.5, -1, 0.48], [0.5, -1, 0.48], [0, -0.85, 0.5], [0, -1.45, 0.56]]) oval(g, x, y, r, r * 0.88, '#4f9444', INK, 0.055)
  for (const [x, y, r] of [[-0.45, -1.08, 0.36], [0.42, -1.08, 0.36], [0, -1.05, 0.46], [0, -1.52, 0.42]]) oval(g, x, y, r, r * 0.8, '#63ab54')
  for (const [x, y] of [[-0.5, -0.92], [0.35, -0.88], [0.1, -1.4], [-0.2, -1.62], [0.58, -1.2]]) oval(g, x, y, 0.1, 0.12, '#ffb52e', INK, 0.03)
}

/** Bụi cây, bán kính r, gốc = tâm */
export function bush(g: G, r: number, t: number, shaking: boolean) {
  const sway = shaking ? Math.sin(t / 45) * 0.05 : 0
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
export const SOLIDS: Solid[] = [
  ...RECTS.map((r) => ({
    y: r.y + r.h, x0: r.x - 0.4, y0: r.y - 1.4, w: r.w + 0.8, h: r.h + 1.8,
    draw: (g: G) => {
      g.translate(0.4, 1.4)
      if (r.kind === 'house') house(g, r)
      else wall(g, r)
    },
  })),
  ...TREES.map((c) => ({
    y: c.y + 0.1, x0: c.x - 1.2, y0: c.y - 2.2, w: 2.4, h: 2.8,
    draw: (g: G) => {
      g.translate(1.2, 2.2)
      tree(g)
    },
  })),
]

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

/** Một đứa trẻ trong xóm; gốc = giữa hai chân, cao khoảng 1,2 */
export function kid(g: G, seat: number, pose: Pose, t: number) {
  const { main, deep, dir } = pose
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
    line(g, [s * 0.1, 0.24, x, 0.36 - lift], SKIN, 0.09)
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
      line(g, [s * 0.19, 0.06, x, y], SKIN, 0.09)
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
  if (pose.coat) {
    // mũ trùm áo mưa
    g.beginPath()
    g.arc(0, -0.17, 0.39, Math.PI * 0.95, Math.PI * 0.05)
    if (front) g.quadraticCurveTo(0, -0.62, -0.385, -0.11)
    else g.quadraticCurveTo(0, 0.25, -0.385, -0.11)
    g.closePath()
    paint(g, '#ffe14d', INK, 0.05)
  } else hair(g, seat, false, front, main, deep)
  if (pose.crown) {
    const y = pose.coat ? -0.5 : seat === 0 ? -0.66 : -0.52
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
export function miniMap(g: G) {
  box(g, -0.6, -0.6, W + 1.2, H + 1.2, 1.4, 'rgba(255,250,240,.82)', INK, 0.5)
  for (const b of BUSHES) oval(g, b.x, b.y, b.r, b.r, '#7fbf6d')
  for (const r of RECTS) box(g, r.x, r.y, r.w, r.h, 0.3, '#b98a5c')
  for (const c of TREES) oval(g, c.x, c.y, 0.6, 0.6, '#4f9444')
  for (const j of JARS) oval(g, j.x, j.y, 0.95, 0.95, '#2d9cdb', '#fff', 0.25)
}
