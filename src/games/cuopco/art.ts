// Vẽ "Cướp Cờ" trên canvas, đơn vị là mét sân. Nhân vật dùng chung nét vẽ với Tạt Lon.
import { lookOf } from '../../look/look'
import { skinOf } from '../../look/shapes'
import { box, kid, line, oval, poly, type Pose } from '../tatlon/art'
import { COLORS, DEEP } from './look'
import { FLAG, H, LINE, W } from './world'

type G = CanvasRenderingContext2D
const INK = '#3a2412'
export const PAD = 0.3
export const TOP = 1.05
export const VIEW_W = W + PAD * 2
export const VIEW_H = H + PAD + TOP
/** Chỗ quản trò đứng */
export const CALLER = { x: 6.1, y: 0.62 }
/** Dáng riêng của từng ghế, trong một đội không ai trùng ai */
const LOOKS = [0, 1, 2, 3, 4, 5, 1, 2]
export const SIZE = 1.12

const noise = (i: number) => {
  const x = Math.sin(i * 127.1) * 43758.5453
  return x - Math.floor(x)
}
function chalk(g: G, draw: (off: number) => void) {
  for (let i = 0; i < 3; i++) {
    g.strokeStyle = `rgba(255,255,255,${0.85 - i * 0.22})`
    g.lineWidth = 0.11 - i * 0.025
    g.setLineDash(i ? [0.35, 0.08 + i * 0.05] : [])
    g.beginPath()
    draw((i - 1) * 0.04)
    g.stroke()
  }
  g.setLineDash([])
}

/** Sân đình ngày hội: luỹ tre, dây cờ đuôi nheo, hai khu đội. Vẽ một lần rồi giữ lại. */
export function ground(g: G) {
  g.fillStyle = '#e9c58c'
  g.fillRect(0, 0, VIEW_W, VIEW_H)
  g.save()
  g.translate(PAD, TOP)
  // nền đất nện, loang lổ
  for (let i = 0; i < 46; i++) oval(g, noise(i + 5) * W, noise(i + 90) * H, 0.5 + noise(i) * 0.9, 0.2 + noise(i + 7) * 0.35, i % 2 ? 'rgba(255,240,205,.4)' : 'rgba(196,148,88,.2)')
  for (let i = 0; i < 34; i++) {
    const x = noise(i + 3) * W
    const y = 0.9 + noise(i + 71) * (H - 1)
    if (i % 3) line(g, [x - 0.07, y - 0.12, x, y, x + 0.02, y - 0.16, x, y, x + 0.09, y - 0.1], '#8fae52', 0.035)
    else oval(g, x, y, 0.07, 0.045, '#c8a16b')
  }
  // khu của hai đội
  for (const t of [0, 1]) {
    g.globalAlpha = 0.72
    g.fillStyle = ['#f0a48c', '#a3cdea'][t]
    g.fillRect(t ? W - LINE : -PAD, -TOP, LINE + PAD, VIEW_H)
    g.globalAlpha = 1
    const x = t ? W - LINE : LINE
    chalk(g, (o) => {
      g.moveTo(x + o, 0.5)
      g.lineTo(x - o, H + PAD)
    })
  }
  chalk(g, (o) => g.ellipse(FLAG.x, FLAG.y, 0.95 + o, 0.72 + o, 0, 0, Math.PI * 2))
  // luỹ tre phía sau
  g.fillStyle = '#cfe6c0'
  g.fillRect(-PAD, -TOP, VIEW_W, TOP + 0.2)
  for (let i = 0; i < 40; i++) {
    const x = -PAD + i * 0.375 + noise(i) * 0.15
    line(g, [x, 0.25, x + (noise(i + 9) - 0.5) * 0.35, -TOP - 0.1], i % 3 ? '#7fae4b' : '#6a9a3e', 0.1)
  }
  for (let i = 0; i < 70; i++) oval(g, noise(i + 40) * VIEW_W - PAD, -TOP + noise(i + 11) * 0.55, 0.24, 0.07, ['#8cbd56', '#6fa443', '#a5cf6b'][i % 3], undefined, 0, noise(i + 23) * 3)
  box(g, -PAD - 0.1, 0.08, VIEW_W + 0.2, 0.17, 0, '#d9a75c', INK, 0.04)
  for (let i = 0; i < 25; i++) box(g, -PAD + i * 0.6, -0.16, 0.13, 0.55, 0.05, '#e6bb73', INK, 0.04)
  // dây cờ đuôi nheo
  for (const [a, b] of [[-PAD, W / 2], [W / 2, W + PAD]]) {
    const at = (p: number) => [a + (b - a) * p, -TOP + 0.1 + Math.sin(p * Math.PI) * 0.36]
    line(g, Array.from({ length: 17 }, (_, i) => at(i / 16)).flat(), INK, 0.035)
    for (let i = 0; i < 11; i++) {
      const [x, y] = at((i + 0.5) / 11)
      poly(g, [x - 0.17, y, x + 0.17, y, x, y + 0.36], ['#e2483d', '#f2c033', '#2d8fd5', '#e86fb0', '#3fae68'][i % 5], INK, 0.03)
    }
  }
  g.restore()
}

/** Lá cờ cắm trên cán; gốc = chân cán */
export function flag(g: G, t: number, glow = false) {
  if (glow) {
    const p = (t / 1100) % 1
    g.globalAlpha = 0.8 * (1 - p)
    oval(g, 0, 0, 0.35 + p * 0.6, 0.24 + p * 0.45, undefined, '#fff', 0.07)
    g.globalAlpha = 1
  }
  line(g, [0, 0, 0, -1.35], INK, 0.15)
  line(g, [0, 0, 0, -1.35], '#d9a75c', 0.08)
  const w = (x: number) => Math.sin(t / 130 - x * 4) * 0.07 * x
  g.beginPath()
  g.moveTo(0, -1.36)
  for (let x = 0; x <= 0.9; x += 0.15) g.lineTo(x, -1.36 + x * 0.16 + w(x))
  g.lineTo(0.62, -1.02 + w(0.7))
  for (let x = 0.9; x >= 0; x -= 0.15) g.lineTo(x, -0.68 - x * 0.16 + w(x))
  g.closePath()
  g.fillStyle = '#ffb21f'
  g.fill()
  g.lineJoin = 'round'
  g.strokeStyle = INK
  g.lineWidth = 0.05
  g.stroke()
  oval(g, 0.29, -1.02 + w(0.3), 0.13, 0.13, '#fff3c4', '#d9820f', 0.035)
  oval(g, 0, -1.4, 0.07, 0.07, '#e2483d', INK, 0.03)
}

export interface Look extends Pose {
  reach: boolean
  flag: boolean
  dusty: boolean
  nums: string // số áo
}

/** Người chơi mặc áo màu đội, có số áo; gốc = giữa hai chân */
export function runner(g: G, seat: number, team: number, look: Look, t: number) {
  const side = Math.cos(look.dir) < 0 ? -1 : 1
  const mine = lookOf(seat)
  const skin = mine ? skinOf(mine) : '#ffd9b3'
  g.save()
  g.scale(SIZE, SIZE)
  if (look.reach) g.rotate(side * 0.2)
  const pole = () => {
    g.save()
    g.translate(-side * 0.22, -0.2)
    g.rotate(-side * 0.42)
    g.scale(-side, 1)
    flag(g, t)
    g.restore()
  }
  if (look.flag && Math.sin(look.dir) > -0.5) pole()
  kid(g, LOOKS[seat] ?? 0, look, t, COLORS[team], DEEP[team], mine)
  oval(g, 0, -0.32, look.nums.length > 1 ? 0.2 : 0.115, 0.115, '#fff', INK, 0.03)
  g.fillStyle = INK
  g.font = `800 ${look.nums.length > 1 ? 0.14 : 0.19}px "Be Vietnam Pro", system-ui, sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(look.nums, 0, -0.31)
  if (look.flag && Math.sin(look.dir) <= -0.5) pole()
  if (look.dusty) {
    // mặt mũi trắng xoá
    g.globalAlpha = 0.72
    for (const [x, y, r] of [[-0.12, -0.62, 0.17], [0.13, -0.55, 0.19], [0, -0.42, 0.15], [-0.14, -0.28, 0.12], [0.12, -0.24, 0.12]]) oval(g, x, y, r, r * 0.8, '#fff')
    g.globalAlpha = 1
  }
  if (look.reach) {
    line(g, [side * 0.2, -0.34, side * 0.62, -0.44], INK, 0.17)
    line(g, [side * 0.2, -0.34, side * 0.62, -0.44], skin, 0.1)
    oval(g, side * 0.65, -0.45, 0.085, 0.085, skin, INK, 0.04)
  }
  g.restore()
}

/** Quản trò và lời hô */
export function caller(g: G, text: string, loud: number, t: number) {
  kid(g, 0, { dir: Math.PI / 2, walk: 0, shoes: 2, aim: false, tin: false, bend: false, keeper: true, happy: false, dash: !!text }, t, '#3fae68', '#1d6e3c', null)
  if (!text) return
  const k = 1 + loud * 0.25
  g.save()
  g.translate(0.55, -0.45)
  g.scale(k, k)
  g.font = '800 0.74px "Be Vietnam Pro", system-ui, sans-serif'
  const w = g.measureText(text).width + 0.6
  poly(g, [0.1, -0.12, -0.2, 0.12, 0.1, 0.16], '#fff', INK, 0.06)
  box(g, 0, -0.5, w, 1, 0.42, '#fff', INK, 0.07)
  poly(g, [0.05, -0.1, -0.06, 0.08, 0.05, 0.12], '#fff')
  g.fillStyle = text.startsWith('Số') ? '#8a7258' : '#d92f45'
  g.textAlign = 'left'
  g.textBaseline = 'middle'
  g.fillText(text, 0.3, 0.04)
  g.restore()
}

/** Vòng nhấn mạnh người vừa được gọi */
export function spot(g: G, t: number, color: string) {
  const p = (t / 600) % 1
  oval(g, 0, 0, 0.5, 0.22, undefined, '#fff', 0.08)
  g.globalAlpha = 1 - p
  oval(g, 0, 0, 0.5 + p * 0.45, 0.22 + p * 0.22, undefined, color, 0.1)
  g.globalAlpha = 1
}

/** Bao bột; gốc = tâm bao */
export function bag(g: G, spin: number) {
  g.save()
  g.rotate(spin)
  oval(g, 0, 0.03, 0.21, 0.19, '#fbf3e4', INK, 0.045)
  poly(g, [-0.07, -0.13, -0.12, -0.28, 0.12, -0.28, 0.07, -0.13], '#fbf3e4', INK, 0.04)
  line(g, [-0.08, -0.14, 0.08, -0.14], '#e2483d', 0.05)
  g.restore()
}
/** Chỗ bao bột sắp rơi */
export function mark(g: G, p: number, color: string) {
  g.globalAlpha = 0.75
  oval(g, 0, 0, 0.8, 0.5, undefined, color, 0.07)
  oval(g, 0, 0, 0.8 * p, 0.5 * p, color)
  g.globalAlpha = 1
}
/** Bột tung toé, p = 0..1 */
export function dust(g: G, p: number) {
  g.globalAlpha = 0.9 * (1 - p)
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7
    oval(g, Math.cos(a) * (0.25 + p * 0.75), -0.25 + Math.sin(a) * (0.15 + p * 0.45) - p * 0.3, 0.2 + p * 0.2, 0.17 + p * 0.16, i % 2 ? '#fff' : '#f4ead6')
  }
  g.globalAlpha = 1
}
/** Bong bóng lời trên đầu, thay cho nhãn tên; x lệch để không tràn sân */
export function speech(g: G, text: string, color: string, p: number, shift: number) {
  const k = Math.min(1, p * 9) * (p > 0.92 ? (1 - p) / 0.08 : 1)
  g.save()
  g.translate(0, -1.62)
  g.scale(k, k)
  g.font = '800 0.4px "Be Vietnam Pro", system-ui, sans-serif'
  const w = g.measureText(text).width + 0.44
  poly(g, [-0.12, 0.22, 0.12, 0.22, 0, 0.46], '#fff', color, 0.06)
  box(g, -w / 2 + shift, -0.34, w, 0.64, 0.28, '#fff', color, 0.07)
  poly(g, [-0.09, 0.2, 0.09, 0.2, 0, 0.36], '#fff')
  g.fillStyle = INK
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, shift, 0)
  g.restore()
}

/** Nốt hò reo bay lên từ người đứng ngoài */
export function hooray(g: G, p: number, seed: number) {
  g.globalAlpha = Math.min(1, (1 - p) * 2)
  g.font = '800 0.36px "Be Vietnam Pro", system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineJoin = 'round'
  g.strokeStyle = '#fff'
  g.lineWidth = 0.12
  const text = ['Cố lên!', 'Nhanh nhanh!', 'Dô!', 'Chạy đi!'][seed % 4]
  g.strokeText(text, 0, -1.95 - p * 0.6)
  g.fillStyle = INK
  g.fillText(text, 0, -1.95 - p * 0.6)
  g.globalAlpha = 1
}
