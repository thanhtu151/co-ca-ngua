// Hình vẽ canvas cho Bắn Cung: bãi bắn ngoài đồng, tấm bia, cây cung, mũi tên, con gà quấy rối
import type { StageId } from './range'

export const INK = '#3a2412'
/** Trùng màu ghế ở phòng chờ */
export const SEAT_COLORS = ['#F59E2B', '#E2483D', '#2FA05A', '#8A5CD1', '#2D9CDB', '#E86FB0', '#8A6A44', '#1F9E89']

type Ctx = CanvasRenderingContext2D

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
function path(c: Ctx, d: string, fill: string | null, stroke: string | null = INK, w = 3) {
  const p = new Path2D(d)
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

/** Cảnh nền không đổi trong một vòng, vẽ một lần rồi dùng lại. gy = đường chân trời. */
export function scenery(c: Ctx, W: number, H: number, gy: number, stage: StageId) {
  const night = stage === 'night'
  const dusk = stage === 'lantern'
  const sky = c.createLinearGradient(0, 0, 0, gy)
  sky.addColorStop(0, night ? '#101b3f' : dusk ? '#f08a5d' : '#8fd3f0')
  sky.addColorStop(1, night ? '#33406f' : dusk ? '#ffe1a1' : '#eaf8f3')
  c.fillStyle = sky
  c.fillRect(0, 0, W, gy + 2)
  const sun = Math.min(W, H) * 0.075
  oval(c, W * 0.84, gy * 0.24, sun, sun, night ? '#f6efc9' : dusk ? '#fff0b8' : '#ffd84d')
  if (night) for (let i = 0; i < 40; i++) oval(c, ((i * 73) % 101) / 101 * W, ((i * 37) % 53) / 53 * gy * 0.7, 1.2, 1.2, '#fff')
  // núi xa
  const hill = (base: number, h: number, color: string, k: number, off: number) => {
    c.beginPath()
    c.moveTo(0, gy + 2)
    for (let x = 0; x <= W + 8; x += 8) c.lineTo(x, base - h * (0.5 + 0.32 * Math.sin((x / H) * k + off) + 0.18 * Math.sin((x / H) * k * 2.3 + off * 2)))
    c.lineTo(W, gy + 2)
    c.closePath()
    c.fillStyle = color
    c.fill()
  }
  hill(gy, H * 0.24, night ? '#27345f' : dusk ? '#c97b6b' : '#a9d3cf', 3.1, 1)
  hill(gy, H * 0.12, night ? '#1f3a4a' : dusk ? '#8c7a52' : '#7fbf8a', 4.7, 3)
  // ruộng lúa: các dải ngang thưa dần về phía người bắn
  const field = night ? ['#23492f', '#1d3f29'] : dusk ? ['#a99a45', '#9a8b3c'] : ['#9fd062', '#8fc455']
  let y = gy
  for (let i = 0; y < H; i++) {
    const h = 6 + i * i * 2.2
    c.fillStyle = field[i % 2]
    c.fillRect(0, y, W, h + 1)
    y += h
  }
  // đường đất dẫn tới bia
  c.beginPath()
  c.moveTo(W / 2 - H * 0.11, gy + H * 0.12)
  c.lineTo(W / 2 + H * 0.11, gy + H * 0.12)
  c.lineTo(W / 2 + H * 0.42, H)
  c.lineTo(W / 2 - H * 0.42, H)
  c.closePath()
  c.fillStyle = night ? '#4b4433' : dusk ? '#d3a566' : '#e8c98f'
  c.fill()
  // luỹ tre và đống rơm hai bên
  c.lineCap = c.lineJoin = 'round'
  const bamboo = (bx: number, s: number) => {
    for (let i = 0; i < 6; i++) {
      const x = bx + (i - 2.5) * 9 * s
      const top = gy - (90 + ((i * 47) % 40)) * s
      const lean = (i - 2.5) * 9 * s
      c.strokeStyle = night ? '#1b4a2f' : '#4c9a4a'
      c.lineWidth = 4 * s
      c.beginPath()
      c.moveTo(x, gy + 8 * s)
      c.quadraticCurveTo(x, (gy + top) / 2, x + lean, top)
      c.stroke()
      for (let j = 0; j < 6; j++) {
        const f = 0.35 + j * 0.13
        const side = j % 2 ? 1 : -1
        oval(c, x + lean * f * f + side * 10 * s, gy - (gy - top) * f, 11 * s, 3.6 * s, night ? '#225c39' : j % 3 ? '#6bbb55' : '#5aa94c', null, 0, side * 0.5)
      }
    }
  }
  const k = H / 460
  bamboo(W * 0.06, 1.15 * k)
  bamboo(W * 0.95, k)
  const straw = (x: number, yy: number, s: number) => {
    c.save()
    c.translate(x, yy)
    c.scale(s, s)
    path(c, 'M-34 0 Q-36 -44 0 -62 Q36 -44 34 0 Z', night ? '#7d6a38' : '#eec65a', INK, 2.5)
    path(c, 'M-22 -6 Q-20 -30 -8 -46 M-4 -4 Q-4 -30 2 -50 M16 -5 Q16 -28 8 -44', null, 'rgba(120,78,20,.45)', 2)
    path(c, 'M0 -60 V-76', null, INK, 3)
    c.restore()
  }
  if (W > 520) straw(W * 0.2, gy + 26 * k, 0.9 * k)
  if (W > 520) straw(W * 0.8, gy + 34 * k, 1.05 * k)
}

const BANDS = ['#fbf7ec', '#33302e', '#3f9be0', '#e2483d', '#ffd23f']

/** Tấm bia tâm (x, y) bán kính r px. gy: mặt đất nơi chân giá đứng. */
export function target(c: Ctx, stage: StageId, x: number, y: number, r: number, gy: number, W: number, t: number) {
  c.lineCap = c.lineJoin = 'round'
  const wood = '#a9713f'
  const pole = (x1: number, y1: number, x2: number, y2: number, w: number) => {
    for (const [s, col] of [[w + 4, INK], [w, wood]] as const) {
      c.strokeStyle = col
      c.lineWidth = s
      c.beginPath()
      c.moveTo(x1, y1)
      c.lineTo(x2, y2)
      c.stroke()
    }
  }
  if (stage === 'slide') {
    pole(0, gy, W, gy, 6)
    pole(x - r * 0.45, y + r * 0.7, x - r * 0.45, gy - 6, 5)
    pole(x + r * 0.45, y + r * 0.7, x + r * 0.45, gy - 6, 5)
    for (const s of [-1, 1]) oval(c, x + s * r * 0.45, gy - 6, 8, 8, '#8a6a44', INK, 3)
  } else if (stage === 'balloon') {
    const by = y - r * 2.55
    c.strokeStyle = INK
    c.lineWidth = 2
    c.beginPath()
    for (const s of [-1, 1]) {
      c.moveTo(x + s * r * 0.8, by + r * 0.55)
      c.lineTo(x + s * r * 0.6, y - r * 0.75)
    }
    c.stroke()
    oval(c, x, by, r * 1.15, r * 1.2, '#e2483d', INK, 3)
    oval(c, x, by, r * 0.62, r * 1.2, '#ffd84d', INK, 2)
    oval(c, x, by, r * 0.2, r * 1.2, '#e2483d', INK, 2)
  } else if (stage === 'lantern') {
    c.strokeStyle = INK
    c.lineWidth = 3
    c.beginPath()
    for (const s of [-1, 1]) {
      c.moveTo(W / 2, -10)
      c.lineTo(x + s * r * 0.5, y - r * 0.8)
    }
    c.stroke()
    // tua đèn
    for (let i = -2; i <= 2; i++) {
      c.strokeStyle = '#e2483d'
      c.lineWidth = 3
      c.beginPath()
      c.moveTo(x + i * 5, y + r)
      c.quadraticCurveTo(x + i * 6, y + r * 1.3, x + i * 6 + Math.sin(t / 300 + i) * 4, y + r * 1.6)
      c.stroke()
    }
  } else {
    pole(x, y - r * 1.15, x - r * 0.95, gy + r * 0.25, 6)
    pole(x, y - r * 1.15, x + r * 0.95, gy + r * 0.25, 6)
  }
  // rơm bện quanh mép
  oval(c, x + 3, y + 4, r * 1.09, r * 1.09, INK)
  oval(c, x, y, r * 1.09, r * 1.09, '#e6bd62', INK, 3)
  for (let i = 0; i < 5; i++) {
    const q = r * (1 - i * 0.2)
    oval(c, x, y, q, q, BANDS[i])
    oval(c, x, y, q - r * 0.1, q - r * 0.1, null, i === 1 ? 'rgba(255,255,255,.55)' : 'rgba(58,36,18,.35)', 1)
  }
  oval(c, x, y, r, r, null, INK, 2)
}

/** Mũi tên cắm trên bia (nhìn từ phía sau): đuôi chĩa về phía người bắn */
export function stuck(c: Ctx, x: number, y: number, color: string, mine: boolean, split: boolean, lean: number, u: number) {
  const L = u * 0.32
  const ex = x + lean * L
  const ey = y + L * 0.8
  c.lineCap = 'round'
  oval(c, x, y, 2.6, 2.6, INK)
  for (const [w, col] of [[mine ? 7 : 5, mine ? '#fff' : INK], [mine ? 4 : 2.6, mine ? INK : '#c99358']] as const) {
    c.strokeStyle = col
    c.lineWidth = w
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(ex, ey)
    c.stroke()
  }
  const f = mine ? 7 : 5
  for (const s of [-1, 1]) oval(c, ex + s * f * 0.7, ey, f * 0.55, f, color, mine ? '#fff' : INK, 1.5, s * 0.35)
  if (split) path(c, `M${x - 9} ${y - 9} l5 5 M${x + 9} ${y - 9} l-5 5 M${x} ${y - 13} v6`, null, '#fff', 2.5)
}

/** Mũi tên đang bay, đầu ở (x, y), hướng a, cỡ k */
export function flying(c: Ctx, x: number, y: number, a: number, k: number, color: string) {
  c.save()
  c.translate(x, y)
  c.rotate(a)
  c.scale(k, k)
  c.lineCap = c.lineJoin = 'round'
  path(c, 'M-96 0 H-8', null, INK, 8)
  path(c, 'M-96 0 H-8', null, '#d9a566', 4)
  path(c, 'M0 0 L-16 -7 L-12 0 L-16 7 Z', '#dfe6ea', INK, 2.5)
  path(c, 'M-76 0 L-90 -11 H-106 L-94 0 L-106 11 H-90 Z', color, INK, 2.5)
  c.restore()
}

/**
 * Cây cung nằm ngang trước mặt người bắn. (x, y) là tay cầm, a là góc xoay theo điểm ngắm,
 * draw 0..1 độ căng dây, k là cỡ, nocked: có mũi tên trên dây hay không.
 */
export function bow(c: Ctx, x: number, y: number, a: number, draw: number, k: number, color: string, nocked: boolean) {
  c.save()
  c.translate(x, y)
  c.rotate(a)
  c.scale(k, k)
  c.lineCap = c.lineJoin = 'round'
  const tx = 150 - draw * 22
  const ty = 34 + draw * 26
  const ny = ty + 4 + draw * 74
  path(c, `M${-tx} ${ty} L0 ${ny} L${tx} ${ty}`, null, '#fff8e6', 3)
  const limb = `M${-tx - 10} ${ty - 14} Q${-tx - 2} ${ty + 6} ${-tx + 16} ${ty - 4} Q-70 ${-4 - draw * 4} 0 0 Q70 ${-4 - draw * 4} ${tx - 16} ${ty - 4} Q${tx + 2} ${ty + 6} ${tx + 10} ${ty - 14}`
  path(c, limb, null, INK, 17)
  path(c, limb, null, '#b5651d', 10)
  path(c, limb, null, 'rgba(255,220,160,.55)', 3)
  if (nocked) {
    path(c, `M0 ${ny} L0 -74`, null, INK, 9)
    path(c, `M0 ${ny} L0 -74`, null, '#d9a566', 5)
    path(c, 'M0 -92 L-8 -72 L0 -77 L8 -72 Z', '#dfe6ea', INK, 2.5)
    path(c, `M0 ${ny - 20} L-12 ${ny - 6} V${ny + 8} L0 ${ny - 4} L12 ${ny + 8} V${ny - 6} Z`, color, INK, 2.5)
  }
  path(c, 'M-20 -9 H20 V9 H-20 Z', color, INK, 3)
  if (draw > 0.02) {
    oval(c, -11, ny + 8, 10, 12, '#ffe3c2', INK, 3)
    oval(c, 11, ny + 8, 10, 12, '#ffe3c2', INK, 3)
  }
  c.restore()
}

export function hen(c: Ctx, x: number, y: number, k: number, t: number, left: boolean) {
  c.save()
  c.translate(x, y + Math.sin(t / 90) * 5 * k)
  c.scale(left ? -k : k, k)
  c.lineCap = c.lineJoin = 'round'
  const flap = Math.sin(t / 60)
  path(c, 'M-34 -8 L-58 -30 L-50 -8 L-60 4 L-34 8 Z', '#e08a1e', INK, 3)
  path(c, 'M-6 26 V42 M-12 44 L-6 42 L0 44 M12 26 V42 M6 44 L12 42 L18 44', null, '#d9862a', 4)
  oval(c, 0, 4, 40, 28, '#fff3dc', INK, 3.5)
  oval(c, 34, -24, 18, 18, '#fff3dc', INK, 3.5)
  path(c, 'M24 -40 Q22 -56 32 -48 Q36 -60 42 -48 Q52 -52 46 -38 Z', '#e2483d', INK, 2.5)
  path(c, 'M50 -28 L66 -22 L50 -16 Z', '#f5a623', INK, 2.5)
  path(c, 'M46 -14 Q52 -2 42 -6 Z', '#e2483d', INK, 2)
  oval(c, 39, -28, 3.4, 4.2, INK)
  c.save()
  c.translate(-4, -6)
  c.rotate(flap * 0.7)
  path(c, 'M0 0 Q-10 -44 -46 -44 Q-40 -30 -44 -22 Q-34 -18 -36 -8 Q-20 8 0 0 Z', '#f7d9a0', INK, 3)
  c.restore()
  c.restore()
}

/** Cờ gió treo trên cọc: dài ra và bay theo chiều gió */
export function flag(c: Ctx, x: number, y: number, k: number, wind: number, t: number) {
  c.save()
  c.translate(x, y)
  c.scale(k, k)
  c.lineCap = c.lineJoin = 'round'
  path(c, 'M0 0 V-120', null, INK, 8)
  path(c, 'M0 0 V-120', null, '#c99358', 4)
  const p = Math.min(1, Math.abs(wind) / 5)
  const dir = wind < 0 ? -1 : 1
  const top: string[] = []
  const bot: string[] = []
  for (let i = 0; i <= 8; i++) {
    const f = i / 8
    const wave = Math.sin(t / (260 - p * 140) - f * 5) * 5 * f
    const px = dir * f * (18 + 56 * p)
    const sag = (1 - p) * 46 * f * f
    const hh = 15 * (1 - f)
    top.push(`${px.toFixed(1)} ${(-104 + sag + wave - hh).toFixed(1)}`)
    bot.unshift(`${px.toFixed(1)} ${(-104 + sag + wave + hh).toFixed(1)}`)
  }
  path(c, `M${[...top, ...bot].join(' L')} Z`, '#e2483d', INK, 3)
  c.restore()
}

/** Điểm ngắm: vòng ngoài khép dần theo lực kéo, đổi xanh khi tay đang vững */
export function sight(c: Ctx, x: number, y: number, u: number, power: number, steady: boolean, tired: boolean) {
  const r = u * 0.3
  const col = tired ? '#d3301c' : steady ? '#17803d' : '#7a4a12'
  for (const [w, s] of [[6, '#fff'], [3, col]] as const) {
    c.strokeStyle = s
    c.lineWidth = w
    c.beginPath()
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      c.moveTo(x + dx * r * 0.45, y + dy * r * 0.45)
      c.lineTo(x + dx * r * 1.25, y + dy * r * 1.25)
    }
    c.stroke()
    c.beginPath()
    c.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + power * Math.PI * 2)
    c.stroke()
  }
  oval(c, x, y, 3.2, 3.2, col, '#fff', 1.5)
}
