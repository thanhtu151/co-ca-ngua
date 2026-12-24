// Vẽ "Tạt Lon" trên canvas. Đơn vị là mét sân: gọi hàm khi ngữ cảnh đã được phóng để 1 = một đơn vị.
import { drawHead } from '../../look/draw'
import { lookOf, type Look as Chosen } from '../../look/look'
import { skinOf } from '../../look/shapes'
import { COLORS, DEEP } from './look'
import { H, HOME, LINE, W } from './world'

type G = CanvasRenderingContext2D
export const INK = '#3a2412'
const SKIN = '#ffd9b3'
/** Lề quanh sân */
export const PAD = 0.45
export const TOP = 1.05 // tường rào phía trên
export const VIEW_W = W + PAD * 2
export const VIEW_H = H + PAD + TOP

export function paint(g: G, fill?: string, stroke?: string, lw = 0.05) {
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
export function box(g: G, x: number, y: number, w: number, h: number, r: number, fill?: string, stroke?: string, lw?: number) {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  paint(g, fill, stroke, lw)
}
export function oval(g: G, x: number, y: number, rx: number, ry: number, fill?: string, stroke?: string, lw?: number, rot = 0) {
  g.beginPath()
  g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2)
  paint(g, fill, stroke, lw)
}
export function poly(g: G, pts: number[], fill?: string, stroke?: string, lw?: number) {
  g.beginPath()
  for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1])
  g.closePath()
  paint(g, fill, stroke, lw)
}
export function line(g: G, pts: number[], color: string, lw: number) {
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
export const noise = (i: number) => {
  const x = Math.sin(i * 127.1) * 43758.5453
  return x - Math.floor(x)
}

/** Nét phấn: nhiều vệt mờ chồng nhau */
function chalk(g: G, draw: (off: number) => void) {
  for (let i = 0; i < 3; i++) {
    g.strokeStyle = `rgba(255,255,255,${0.75 - i * 0.2})`
    g.lineWidth = 0.09 - i * 0.02
    g.setLineDash(i ? [0.35, 0.08 + i * 0.05] : [])
    g.beginPath()
    draw((i - 1) * 0.035)
    g.stroke()
  }
  g.setLineDash([])
}

/** Sân đầu xóm: tường rào, chậu cây, vạch và vòng phấn. Vẽ một lần rồi giữ lại. */
export function ground(g: G) {
  g.fillStyle = '#e3b883'
  g.fillRect(0, 0, VIEW_W, VIEW_H)
  g.save()
  g.translate(PAD, TOP)
  // nền gạch tàu
  for (let y = -1; y < H + 1; y++)
    for (let x = -1; x < W + 1; x++) {
      const n = noise(x * 31 + y * 17)
      g.fillStyle = ['#dfa36f', '#e2a976', '#dc9e69', '#e5ae7d'][Math.floor(n * 4)]
      g.fillRect(x + 0.02, y + 0.02, 0.96, 0.96)
    }
  // khu an toàn sau vạch sáng hơn
  g.fillStyle = 'rgba(255,246,214,.34)'
  g.fillRect(-PAD, LINE, W + PAD * 2, H - LINE + PAD)
  // cỏ mọc kẽ gạch, lá rụng
  for (let i = 0; i < 26; i++) {
    const x = noise(i + 3) * W
    const y = noise(i + 71) * H
    if (i % 3) line(g, [x - 0.07, y - 0.12, x, y, x + 0.02, y - 0.16, x, y, x + 0.09, y - 0.1], '#7fa650', 0.035)
    else oval(g, x, y, 0.13, 0.06, i % 2 ? '#e9c04b' : '#c98a3a', undefined, 0, i)
  }
  // vòng phấn và vạch ném
  g.lineCap = 'round'
  chalk(g, (o) => g.ellipse(HOME.x, HOME.y + 0.12, 0.75 + o, 0.6 + o, 0, 0, Math.PI * 2))
  chalk(g, (o) => {
    g.moveTo(-0.2, LINE + o)
    g.lineTo(W + 0.2, LINE - o)
  })
  g.fillStyle = 'rgba(255,255,255,.8)'
  g.font = '800 0.36px "Be Vietnam Pro", system-ui, sans-serif'
  g.textAlign = 'left'
  g.textBaseline = 'top'
  g.fillText('VẠCH NÉM', 0.1, LINE + 0.13)
  // tường rào
  box(g, -PAD - 0.1, -TOP - 0.2, W + PAD * 2 + 0.2, TOP + 0.35, 0, '#f3d9a4', INK, 0.06)
  g.fillStyle = '#e6c07f'
  for (let i = 0; i < 9; i++) g.fillRect(-PAD + i * 1.6 + 0.1, -TOP + 0.35 + (i % 2) * 0.22, 0.62, 0.16)
  box(g, -PAD - 0.1, -TOP - 0.2, W + PAD * 2 + 0.2, 0.36, 0, '#c8553d', INK, 0.06)
  for (let i = 0; i < 29; i++) oval(g, -PAD + i * 0.5, -TOP + 0.16, 0.25, 0.13, i % 2 ? '#d9694f' : '#c8553d', INK, 0.035)
  // chậu cây và mèo ngủ sát tường
  for (const [x, c] of [[0.5, '#e86fb0'], [12.3, '#f2c033'], [10.9, '#e2483d']] as const) {
    for (const [a, b] of [[-0.22, -0.32], [0.2, -0.36], [0, -0.55]]) oval(g, x + a, b, 0.24, 0.2, '#5a9a45', INK, 0.035)
    for (const [a, b] of [[-0.24, -0.38], [0.22, -0.42], [0, -0.6]]) oval(g, x + a, b, 0.085, 0.085, c, INK, 0.025)
    poly(g, [x - 0.27, -0.2, x + 0.27, -0.2, x + 0.2, 0.22, x - 0.2, 0.22], '#b8643f', INK, 0.045)
    box(g, x - 0.31, -0.26, 0.62, 0.14, 0.05, '#cf7a55', INK, 0.045)
  }
  oval(g, 2.3, 0.08, 0.42, 0.2, '#8f8a86', INK, 0.045)
  poly(g, [1.8, 0, 1.84, -0.26, 1.98, -0.1], '#8f8a86', INK, 0.04)
  poly(g, [2.14, -0.02, 2.14, -0.27, 2.0, -0.1], '#8f8a86', INK, 0.04)
  oval(g, 1.97, 0.05, 0.21, 0.17, '#a5a09b', INK, 0.045)
  line(g, [1.86, 0.05, 1.92, 0.07], INK, 0.03)
  line(g, [2.0, 0.07, 2.06, 0.05], INK, 0.03)
  line(g, [2.66, 0.14, 2.5, 0.28, 2.1, 0.27], '#8f8a86', 0.11)
  g.restore()
}

/** Dép tổ ong nhìn từ trên xuống, mũi hướng lên. Gốc = giữa dép */
export function sandal(g: G, color: string, deep: string) {
  g.beginPath()
  g.moveTo(-0.1, 0.3)
  g.bezierCurveTo(-0.17, 0.12, -0.2, -0.02, -0.18, -0.16)
  g.bezierCurveTo(-0.15, -0.36, 0.15, -0.38, 0.18, -0.14)
  g.bezierCurveTo(0.19, 0, 0.13, 0.14, 0.12, 0.3)
  g.bezierCurveTo(0.08, 0.39, -0.07, 0.39, -0.1, 0.3)
  g.closePath()
  paint(g, '#fff3d0', INK, 0.045)
  g.fillStyle = deep
  for (const [x, y] of [[-0.03, 0.27], [0.05, 0.27], [0.01, 0.2], [-0.05, 0.13], [0.07, 0.13], [0, -0.28]]) {
    g.beginPath()
    g.arc(x, y, 0.022, 0, Math.PI * 2)
    g.fill()
  }
  // quai dép mang màu chủ
  g.beginPath()
  g.moveTo(-0.22, 0.02)
  g.quadraticCurveTo(0, -0.12, 0.21, 0.02)
  g.lineTo(0.2, -0.16)
  g.quadraticCurveTo(0, -0.28, -0.2, -0.16)
  g.closePath()
  paint(g, color, INK, 0.04)
  g.fillStyle = 'rgba(255,255,255,.7)'
  for (const x of [-0.1, 0, 0.1]) {
    g.beginPath()
    g.arc(x, -0.13, 0.024, 0, Math.PI * 2)
    g.fill()
  }
}

/** Lon sữa; gốc = tâm đáy lon khi dựng. tilt = góc nghiêng (rad) */
export function tin(g: G, tilt: number) {
  g.save()
  g.translate(0, tilt ? -0.17 : 0)
  g.rotate(tilt)
  g.translate(0, tilt ? 0.24 : 0)
  g.beginPath()
  g.moveTo(-0.24, -0.5)
  g.lineTo(-0.24, -0.04)
  g.ellipse(0, -0.04, 0.24, 0.09, 0, Math.PI, 0, true)
  g.lineTo(0.24, -0.5)
  g.closePath()
  paint(g, '#e9eef2', INK, 0.05)
  g.beginPath()
  g.moveTo(-0.23, -0.42)
  g.quadraticCurveTo(0, -0.33, 0.23, -0.42)
  g.lineTo(0.23, -0.1)
  g.quadraticCurveTo(0, -0.01, -0.23, -0.1)
  g.closePath()
  paint(g, '#2f7fd0')
  oval(g, 0, -0.21, 0.13, 0.115, '#fff')
  // mặt bò sữa
  oval(g, 0, -0.22, 0.06, 0.065, '#fff', INK, 0.02)
  oval(g, 0, -0.175, 0.05, 0.03, '#ffb7b0', INK, 0.015)
  for (const s of [-1, 1]) {
    oval(g, s * 0.075, -0.25, 0.03, 0.018, INK, undefined, 0, s * 0.5)
    oval(g, s * 0.025, -0.235, 0.01, 0.014, INK)
  }
  oval(g, 0, -0.5, 0.24, 0.09, '#f7fafc', INK, 0.045)
  oval(g, 0, -0.5, 0.16, 0.055, '#c3ced8', INK, 0.02)
  line(g, [-0.17, -0.39, -0.17, -0.12], 'rgba(255,255,255,.65)', 0.04)
  g.restore()
}

export interface Pose {
  dir: number // góc mặt (rad)
  walk: number // 0 = đứng yên, không thì pha bước chân
  shoes: number // số dép còn mang (0..2)
  aim: boolean // đang giơ dép ngắm
  tin: boolean // đang ôm lon
  bend: boolean // đang cúi dựng lon
  keeper: boolean
  happy?: boolean
  dash?: boolean
}

/** Tóc hoặc mũ riêng của từng ghế. back = lớp nằm sau đầu */
function hair(g: G, seat: number, back: boolean, front: boolean, main: string, deep: string) {
  const dark = '#40291c'
  // năm mười có tới 8 người: ghế 7, 8 dùng lại kiểu mũ và tóc nơ, khác màu
  if (seat > 5) seat -= 4
  // nhìn từ sau lưng thì ai cũng thấy tóc
  if (!front && !back) cap(g, dark, false)
  if (seat === 0) {
    // nón lá
    if (back) return
    poly(g, [-0.46, -0.3, 0, -0.74, 0.46, -0.3], '#f3dda3', INK, 0.045)
    g.beginPath()
    g.ellipse(0, -0.3, 0.46, 0.085, 0, 0, Math.PI)
    paint(g, '#e2c47c', INK, 0.045)
    for (const k of [0.36, 0.66]) line(g, [-0.46 * k, -0.74 + 0.44 * k, 0.46 * k, -0.74 + 0.44 * k], '#c9a865', 0.022)
  } else if (seat === 1) {
    // hai bím tóc
    if (back) for (const s of [-1, 1]) {
      oval(g, s * 0.42, -0.1, 0.1, 0.19, dark, INK, 0.04, s * -0.35)
      oval(g, s * 0.36, -0.26, 0.07, 0.07, main, INK, 0.03)
    } else if (front) cap(g, dark, true)
  } else if (seat === 2) {
    // mũ lưỡi trai
    if (back) return
    g.beginPath()
    g.arc(0, -0.26, 0.345, Math.PI, 0)
    g.closePath()
    paint(g, main, INK, 0.045)
    if (front) oval(g, 0, -0.25, 0.32, 0.085, deep, INK, 0.04)
    oval(g, 0, -0.6, 0.04, 0.03, deep, INK, 0.025)
  } else if (seat === 3) {
    // tóc bob cài nơ
    if (back) box(g, -0.38, -0.42, 0.76, 0.5, 0.2, dark, INK, 0.045)
    else {
      if (front) cap(g, dark, true)
      for (const s of [-1, 1]) poly(g, [0.2, -0.47, 0.2 + s * 0.16, -0.58, 0.2 + s * 0.16, -0.38], main, INK, 0.03)
      oval(g, 0.2, -0.475, 0.045, 0.045, '#fff', INK, 0.025)
    }
  } else if (seat === 4) {
    // tóc dựng
    if (back) return
    poly(g, [-0.35, -0.2, -0.42, -0.42, -0.26, -0.4, -0.24, -0.62, -0.08, -0.47, 0.02, -0.68, 0.12, -0.47, 0.28, -0.6, 0.27, -0.4, 0.42, -0.4, 0.35, -0.2, ...(front ? [0.18, -0.31, 0.02, -0.26, -0.16, -0.32] : [0.3, 0, -0.3, 0])], dark, INK, 0.045)
  } else {
    // tóc búi
    if (back) oval(g, 0, -0.56, 0.16, 0.15, dark, INK, 0.045)
    else {
      if (front) cap(g, dark, true)
      line(g, [-0.13, -0.46, 0.13, -0.46], main, 0.07)
    }
  }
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

/** Đầu đứa trẻ có sẵn của từng ghế */
function child(g: G, seat: number, pose: Pose, t: number, side: number, main: string, deep: string) {
  const front = Math.sin(pose.dir) > -0.5
  hair(g, seat, true, front, main, deep)
  oval(g, 0, -0.15, 0.345, 0.3, SKIN, INK, 0.05)
  if (front) {
    const dx = side * 0.1
    const blink = Math.floor(t / 180 + seat * 5) % 19 === 0
    for (const s of [-1, 1]) {
      oval(g, dx + s * 0.125, -0.12, 0.045, blink ? 0.012 : 0.062, INK)
      if (!blink) oval(g, dx + s * 0.125 + 0.015, -0.145, 0.017, 0.017, '#fff')
      oval(g, dx + s * 0.21, -0.03, 0.05, 0.03, 'rgba(255,110,90,.5)')
    }
    g.beginPath()
    if (pose.happy || pose.dash) {
      g.arc(dx, -0.03, 0.065, 0, Math.PI)
      g.closePath()
      paint(g, '#b8332e', INK, 0.025)
    } else {
      g.arc(dx, -0.045, 0.05, 0.25, Math.PI - 0.25)
      paint(g, undefined, INK, 0.032)
    }
  }
  hair(g, seat, false, front, main, deep)
}

/** Một đứa trẻ trong xóm; gốc = giữa hai chân, cao khoảng 1,2 */
export function kid(g: G, seat: number, pose: Pose, t: number, main = COLORS[seat], deep = DEEP[seat], look: Chosen | null = lookOf(seat)) {
  const skin = look ? skinOf(look) : SKIN
  const side = Math.abs(Math.cos(pose.dir)) > 0.38 ? Math.sign(Math.cos(pose.dir)) : 0
  const front = Math.sin(pose.dir) > -0.5
  const bob = pose.walk ? Math.abs(Math.sin(pose.walk)) * 0.07 : Math.sin(t / 320 + seat) * 0.012
  oval(g, 0, 0.02, 0.3, 0.1, 'rgba(58,36,18,.28)')
  g.save()
  g.translate(0, -0.42)
  if (pose.happy) g.translate(0, -Math.abs(Math.sin(t / 140)) * 0.22)
  if (pose.dash) g.rotate(side * 0.18)
  const sw = pose.walk ? Math.sin(pose.walk) * 0.12 : 0
  // chân: mang dép thì thấy quai màu, không thì chân trần
  for (const s of [-1, 1]) {
    const lift = side ? 0 : Math.max(0, s * sw)
    const x = s * 0.12 + (side ? s * sw : 0)
    line(g, [s * 0.1, 0.24, x, 0.36 - lift], INK, 0.15)
    line(g, [s * 0.1, 0.24, x, 0.36 - lift], skin, 0.09)
    const worn = s < 0 ? pose.shoes > 0 : pose.shoes > 1
    oval(g, x + side * 0.03, 0.4 - lift, 0.11, 0.065, worn ? main : skin, INK, 0.04)
  }
  g.translate(0, -bob + (pose.bend ? 0.08 : 0))
  const arm = (s: number, x: number, y: number) => {
    line(g, [s * 0.19, 0.06, x, y], INK, 0.16)
    line(g, [s * 0.19, 0.06, x, y], skin, 0.09)
  }
  const hand = side || 1
  const down = (s: number) => arm(s, s * 0.3 + (side ? -s * sw : 0), 0.2 + (side ? 0 : s * sw))
  if (!front && pose.tin) hold(g)
  if (pose.tin || pose.bend) for (const s of [-1, 1]) arm(s, s * 0.17, 0.17)
  else if (pose.aim) down(-hand)
  else if (pose.happy) for (const s of [-1, 1]) arm(s, s * 0.36, -0.22)
  else for (const s of [-1, 1]) down(s)
  // áo, quần đùi
  box(g, -0.19, 0.12, 0.38, 0.17, 0.06, deep, INK, 0.045)
  box(g, -0.22, -0.02, 0.44, 0.24, 0.1, main, INK, 0.045)
  if (pose.keeper) {
    // băng đeo của người canh lon
    line(g, [-0.17, 0.01, 0.17, 0.19], INK, 0.115)
    line(g, [-0.17, 0.01, 0.17, 0.19], '#fff', 0.07)
  }
  if (front && pose.tin) {
    hold(g)
    for (const s of [-1, 1]) oval(g, s * 0.19, 0.12, 0.06, 0.06, skin, INK, 0.035)
  }
  if (look) drawHead(g, look, { x: 0, y: -0.15, r: 0.345, accent: main, mood: pose.happy ? 'happy' : pose.dash ? 'open' : Math.floor(t / 180 + seat * 5) % 19 ? 'ok' : 'blink', turn: side * 0.2, back: !front })
  else child(g, seat, pose, t, side, main, deep)
  if (pose.aim) {
    // giơ dép qua đầu
    arm(hand, hand * 0.42, -0.32)
    g.save()
    g.translate(hand * 0.46, -0.5)
    g.rotate(hand * (0.5 + Math.sin(t / 70) * 0.12))
    g.scale(0.85, 0.85)
    sandal(g, main, deep)
    g.restore()
  }
  g.restore()
}
function hold(g: G) {
  g.save()
  g.translate(0, 0.27)
  g.scale(0.78, 0.78)
  tin(g, 0)
  g.restore()
}

/** Nhãn trên đầu; gốc = giữa hai chân */
export function tag(g: G, text: string, color: string, t: number) {
  g.font = '800 0.29px "Be Vietnam Pro", system-ui, sans-serif'
  const w = g.measureText(text).width + 0.32
  const y = -1.52 + Math.sin(t / 190) * 0.03
  box(g, -w / 2, y - 0.21, w, 0.42, 0.2, color, INK, 0.045)
  poly(g, [-0.09, y + 0.21, 0.09, y + 0.21, 0, y + 0.32], INK)
  g.fillStyle = '#fff'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, 0, y + 0.015)
}

/** Dấu ngắm: đường chấm từ tay tới chỗ rơi, và đoạn dép còn trượt thêm */
export function aimLine(g: G, x: number, y: number, ang: number, far: number, skid: number, good: boolean) {
  const cx = Math.cos(ang)
  const cy = Math.sin(ang)
  for (let d = 0.7; d < far - 0.3; d += 0.42) oval(g, x + cx * d, y + cy * d, 0.075, 0.075, '#fff', INK, 0.03)
  const u = x + cx * far
  const v = y + cy * far
  line(g, [u, v, u + cx * skid, v + cy * skid], 'rgba(255,255,255,.5)', 0.26)
  const col = good ? '#3fbf5c' : '#f2475a'
  oval(g, u, v, 0.32, 0.32, 'rgba(255,255,255,.55)', INK, 0.05)
  line(g, [u - 0.14, v - 0.14, u + 0.14, v + 0.14], INK, 0.17)
  line(g, [u + 0.14, v - 0.14, u - 0.14, v + 0.14], INK, 0.17)
  line(g, [u - 0.14, v - 0.14, u + 0.14, v + 0.14], col, 0.1)
  line(g, [u + 0.14, v - 0.14, u - 0.14, v + 0.14], col, 0.1)
}

/** Vòng nhấp nháy quanh dép của mình */
export function ping(g: G, t: number, color: string) {
  const p = (t / 900) % 1
  g.globalAlpha = 1 - p
  oval(g, 0, 0, 0.32 + p * 0.3, 0.32 + p * 0.3, undefined, color, 0.08)
  g.globalAlpha = 1
}

/** Vụn sao và bụi lúc lon bị trúng, p = 0..1 */
export function burst(g: G, p: number) {
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3
    const d = 0.3 + p * 1.1
    g.save()
    g.globalAlpha = 1 - p
    g.translate(Math.cos(a) * d, Math.sin(a) * d * 0.8)
    g.rotate(p * 4 + i)
    g.beginPath()
    for (let k = 0; k < 10; k++) {
      const r = (k % 2 ? 0.07 : 0.16) * (1 - p * 0.4)
      g.lineTo(Math.cos((k * Math.PI) / 5) * r, Math.sin((k * Math.PI) / 5) * r)
    }
    g.closePath()
    paint(g, i % 2 ? '#ffd23f' : '#fff', INK, 0.03)
    g.restore()
  }
}

export function puff(g: G, p: number) {
  g.globalAlpha = 0.6 * (1 - p)
  for (let i = 0; i < 5; i++) oval(g, Math.cos(i * 1.3) * p * 0.5, Math.sin(i * 1.3) * p * 0.25, 0.08 + p * 0.09, 0.07 + p * 0.07, '#fff6e2')
  g.globalAlpha = 1
}

export function floatText(g: G, text: string, color: string, p: number) {
  g.globalAlpha = Math.min(1, (1 - p) * 2.5)
  g.font = '800 0.62px "Be Vietnam Pro", system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineJoin = 'round'
  g.strokeStyle = '#fff'
  g.lineWidth = 0.17
  g.strokeText(text, 0, -0.9 - p * 0.9)
  g.fillStyle = color
  g.fillText(text, 0, -0.9 - p * 0.9)
  g.globalAlpha = 1
}
