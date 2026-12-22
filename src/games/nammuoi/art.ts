// Vẽ "Năm Mười" trên canvas. Đơn vị là mét xóm: gọi hàm khi ngữ cảnh đã được phóng để 1 = một đơn vị.
import { INK, box, line, noise, oval, paint, poly } from '../tatlon/art'
import { H, POST, W, type Block, type Pt, type VMap } from './map'

type G = CanvasRenderingContext2D
export const VIEW_W = 14
export const VIEW_H = 12

/** Nền của cả xóm: đất, cỏ, nhà, rào, ao. Vẽ một lần cho mỗi lượt rồi giữ lại. */
export function ground(g: G, map: VMap) {
  g.fillStyle = '#a9cf7a'
  g.fillRect(0, 0, W, H)
  for (let i = 0; i < 90; i++) oval(g, noise(i) * W, noise(i + 200) * H, 0.6 + noise(i + 40) * 1.1, 0.35 + noise(i + 60) * 0.5, i % 2 ? 'rgba(125,178,86,.28)' : 'rgba(214,232,150,.35)')
  // đường đất chạy ngang dọc qua gốc cây
  g.lineCap = 'round'
  for (const [c, w] of [['#c99a63', 1.75], ['#e3bd86', 1.55]] as const) {
    g.strokeStyle = c
    g.lineWidth = w
    g.beginPath()
    g.moveTo(-1, 7.6)
    g.bezierCurveTo(5, 5.4, 8, 10.4, POST.x, POST.y)
    g.bezierCurveTo(16, 7.6, 19, 11.6, W + 1, 11.2)
    g.moveTo(9.4, -1)
    g.bezierCurveTo(9.6, 4, 11.6, 6, POST.x, POST.y)
    g.bezierCurveTo(12.4, 12.4, 15, 14, 14.8, H + 1)
    g.stroke()
    oval(g, POST.x, POST.y + 0.2, 2.5 + (w > 1.6 ? 0.1 : 0), 2 + (w > 1.6 ? 0.1 : 0), c)
  }
  for (let i = 0; i < 130; i++) {
    const x = noise(i + 9) * W
    const y = noise(i + 77) * H
    if (i % 5 === 0) {
      for (let k = 0; k < 5; k++) oval(g, x + Math.cos(k * 1.256) * 0.07, y + Math.sin(k * 1.256) * 0.06, 0.05, 0.045, i % 2 ? '#fff' : '#ffd1e3')
      oval(g, x, y, 0.04, 0.035, '#f2b933')
    } else if (i % 5 < 4) line(g, [x - 0.09, y - 0.15, x, y, x + 0.02, y - 0.2, x, y, x + 0.11, y - 0.13], '#74a84c', 0.035)
    else oval(g, x, y, 0.1, 0.07, '#cdbf9f', INK, 0.02)
  }
  for (const b of map.blocks) {
    if (b.type === 'pond') pond(g, b)
    else if (b.type === 'hedge') hedge(g, b)
    else house(g, b)
  }
  // rào tre quanh xóm
  g.save()
  for (let x = 0.15; x < W; x += 0.42) box(g, x, -0.25, 0.17, 0.85, 0.06, '#d8b46a', INK, 0.035)
  line(g, [0, 0.12, W, 0.12], INK, 0.13)
  line(g, [0, 0.12, W, 0.12], '#c49a4d', 0.07)
  g.restore()
}

const ROOFS = [['#cf5f45', '#b34a34'], ['#d9a94f', '#bd8c36'], ['#c9684e', '#a84f39'], ['#b98d57', '#98703f']]
const WALLS = ['#fdf0cf', '#cfe8ee', '#ffe0c2', '#e4efc8']
function house(g: G, b: Block) {
  const { x, y, w, h, look } = b
  const [roof, deep] = ROOFS[look]
  oval(g, x + w / 2, y + h, w / 2 + 0.12, 0.2, 'rgba(48,60,20,.25)')
  const eave = y + h * 0.56
  box(g, x + 0.12, eave - 0.2, w - 0.24, h * 0.44 + 0.18, 0.06, WALLS[look], INK, 0.055)
  // cửa và cửa sổ
  const dx = x + w * (look % 2 ? 0.3 : 0.62)
  box(g, dx - 0.24, y + h - 0.76, 0.48, 0.74, 0.04, '#8a5a34', INK, 0.045)
  oval(g, dx + 0.13, y + h - 0.36, 0.035, 0.035, '#ffd76a')
  const sx = x + w * (look % 2 ? 0.7 : 0.25)
  box(g, sx - 0.25, y + h - 0.7, 0.5, 0.4, 0.03, '#7fb9d6', INK, 0.045)
  line(g, [sx, y + h - 0.7, sx, y + h - 0.3], INK, 0.035)
  // mái
  poly(g, [x + 0.3, y, x + w - 0.3, y, x + w + 0.1, eave, x - 0.1, eave], roof, INK, 0.06)
  g.save()
  g.beginPath()
  g.moveTo(x + 0.3, y)
  g.lineTo(x + w - 0.3, y)
  g.lineTo(x + w + 0.1, eave)
  g.lineTo(x - 0.1, eave)
  g.clip()
  const rows = 4
  for (let r = 1; r <= rows; r++) {
    const ry = y + ((eave - y) * r) / rows
    if (look % 2) for (let q = x - 0.1; q < x + w + 0.1; q += 0.16) line(g, [q, ry - 0.24, q + 0.03, ry], deep, 0.035) // mái lá
    else for (let q = x - 0.1 + (r % 2) * 0.13; q < x + w + 0.2; q += 0.27) {
      g.beginPath()
      g.arc(q, ry - 0.08, 0.13, 0, Math.PI)
      paint(g, undefined, deep, 0.045)
    }
  }
  g.restore()
  box(g, x + 0.22, y - 0.05, w - 0.44, 0.16, 0.07, deep, INK, 0.045)
}
function hedge(g: G, b: Block) {
  oval(g, b.x + b.w / 2, b.y + b.h, b.w / 2 + 0.1, 0.16, 'rgba(48,60,20,.25)')
  box(g, b.x, b.y, b.w, b.h, 0.2, '#3f8a45', INK, 0.055)
  const n = Math.round(b.w * b.h * 9)
  for (let i = 0; i < n; i++) {
    const x = b.x + 0.14 + noise(i + b.look * 9) * (b.w - 0.28)
    const y = b.y + 0.12 + noise(i + 31 + b.look) * (b.h - 0.26)
    oval(g, x, y, 0.13, 0.1, i % 3 ? '#57a653' : '#74bd62')
    if (i % 4 === 0) oval(g, x, y, 0.06, 0.055, b.look % 2 ? '#e2483d' : '#ffd23f', INK, 0.018)
  }
}
function pond(g: G, b: Block) {
  const x = b.x + b.w / 2
  const y = b.y + b.h / 2
  oval(g, x, y, b.w / 2 + 0.12, b.h / 2 + 0.1, '#c49a63', INK, 0.05)
  oval(g, x, y + 0.04, b.w / 2 - 0.02, b.h / 2 - 0.06, '#6cc0d8')
  oval(g, x - 0.3, y - 0.25, 0.6, 0.13, 'rgba(255,255,255,.4)')
  for (const [a, c] of [[-0.8, 0.3], [0.7, -0.2], [0.35, 0.42]]) {
    g.beginPath()
    g.ellipse(x + a, y + c, 0.26, 0.17, 0, 0.4, Math.PI * 2 - 0.1)
    g.lineTo(x + a, y + c)
    g.closePath()
    paint(g, '#4d9d4f', INK, 0.035)
  }
  for (let k = 0; k < 5; k++) oval(g, x + 0.7 + Math.cos(k * 1.256) * 0.09, y - 0.27 + Math.sin(k * 1.256) * 0.06, 0.075, 0.06, '#ffb3d1', INK, 0.02)
}

/** Gốc cây đa giữa xóm; gốc toạ độ = tâm thân cây. fade < 1 khi có người đứng sau tán lá */
export function tree(g: G, t: number, fade: number) {
  oval(g, 0, 0.32, 1.15, 0.42, 'rgba(48,60,20,.28)')
  for (const [a, b] of [[-0.85, 0.42], [0.85, 0.4], [-0.3, 0.62], [0.35, 0.6]]) {
    line(g, [a * 0.4, 0.05, a, b], INK, 0.3)
    line(g, [a * 0.4, 0.05, a, b], '#9a6a42', 0.2)
  }
  g.beginPath()
  g.moveTo(-0.52, 0.42)
  g.quadraticCurveTo(-0.36, -0.6, -0.5, -1.7)
  g.lineTo(0.5, -1.7)
  g.quadraticCurveTo(0.36, -0.6, 0.52, 0.42)
  g.quadraticCurveTo(0, 0.62, -0.52, 0.42)
  paint(g, '#a87548', INK, 0.06)
  for (const [x, y] of [[-0.2, -0.9], [0.15, -0.4], [0.1, -1.2]]) line(g, [x, y, x + 0.03, y + 0.35], '#835630', 0.05)
  // dấu tay trên thân cây: chỗ chạm để thoát
  box(g, -0.3, -0.5, 0.6, 0.42, 0.1, '#fff6dc', INK, 0.045)
  g.fillStyle = '#d92f45'
  g.font = '800 0.24px "Be Vietnam Pro", system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText('GỐC', 0, -0.28)
  g.save()
  g.globalAlpha *= fade
  const sway = Math.sin(t / 900) * 0.04
  const tufts = [[-1.25, -2.1, 0.75], [1.25, -2.1, 0.75], [-0.7, -2.7, 0.8], [0.7, -2.7, 0.8], [0, -2.2, 0.95], [0, -3, 0.7]]
  for (const [x, y, r] of tufts) oval(g, x + sway, y, r + 0.045, r * 0.8 + 0.045, INK)
  for (const [x, y, r] of tufts) oval(g, x + sway, y, r, r * 0.8, '#4c9a4a')
  for (const [x, y, r] of tufts) oval(g, x + sway - r * 0.2, y - r * 0.25, r * 0.5, r * 0.3, '#6db85c')
  for (const x of [-1.1, -0.75, 0.8, 1.15]) line(g, [x, -1.65, x + sway * 2, -1.05], '#8a6a3c', 0.05)
  g.restore()
}

/** Món đồ trong xóm, thật hay giả đều vẽ bằng hàm này nên giống hệt nhau. Gốc toạ độ = chân món đồ. */
export function thing(g: G, kind: number, seed: number, wiggle = 0) {
  oval(g, 0, 0.03, kind === 3 ? 0.52 : 0.38, 0.13, 'rgba(48,60,20,.28)')
  g.save()
  if (wiggle) g.transform(1, 0, wiggle, 1, 0, 0)
  if (seed % 2) g.scale(-1, 1)
  if (kind === 1) {
    // chum nước
    g.beginPath()
    g.moveTo(-0.2, 0.05)
    g.bezierCurveTo(-0.52, -0.2, -0.45, -0.62, -0.23, -0.72)
    g.lineTo(0.23, -0.72)
    g.bezierCurveTo(0.45, -0.62, 0.52, -0.2, 0.2, 0.05)
    g.closePath()
    paint(g, '#b5673c', INK, 0.055)
    line(g, [-0.38, -0.44, -0.15, -0.38, 0.12, -0.38, 0.38, -0.44], '#8d4a27', 0.05)
    line(g, [-0.29, -0.5, -0.33, -0.25], 'rgba(255,255,255,.45)', 0.06)
    oval(g, 0, -0.73, 0.27, 0.1, '#7e4224', INK, 0.05)
    oval(g, 0, -0.72, 0.19, 0.06, '#69b9d4')
  } else if (kind === 2) {
    // bụi chuối
    for (const [x, h] of [[-0.12, -0.6], [0.12, -0.5]]) {
      line(g, [x, 0, x * 1.4, h], INK, 0.19)
      line(g, [x, 0, x * 1.4, h], '#b9cf77', 0.12)
    }
    for (const [a, len] of [[-2.75, 0.68], [-0.4, 0.68], [-2.2, 0.8], [-0.95, 0.8], [-1.57, 0.78]]) {
      g.save()
      g.translate(0, -0.48)
      g.rotate(a)
      g.beginPath()
      g.moveTo(0, 0)
      g.quadraticCurveTo(len * 0.5, -0.26, len, 0.02)
      g.quadraticCurveTo(len * 0.5, 0.2, 0, 0)
      paint(g, a < -1.6 ? '#5cae4d' : '#6fbd57', INK, 0.045)
      line(g, [0.05, 0, len * 0.85, 0.01], '#d9ec9a', 0.03)
      g.restore()
    }
    for (let i = 0; i < 3; i++) oval(g, 0.1 + i * 0.09, -0.36 + i * 0.02, 0.045, 0.1, '#ffd23f', INK, 0.025, -0.3)
  } else if (kind === 3) {
    // đống rơm
    g.beginPath()
    g.moveTo(-0.52, 0.02)
    g.bezierCurveTo(-0.55, -0.5, -0.2, -0.88, 0, -0.95)
    g.bezierCurveTo(0.2, -0.88, 0.55, -0.5, 0.52, 0.02)
    g.quadraticCurveTo(0, 0.16, -0.52, 0.02)
    paint(g, '#efc95a', INK, 0.055)
    for (let i = 0; i < 13; i++) {
      const x = (noise(i + 5) - 0.5) * 0.72
      const y = -0.08 - noise(i + 50) * (0.62 - Math.abs(x) * 0.8)
      line(g, [x, y, x + (x > 0 ? 0.09 : -0.09), y + 0.15], i % 2 ? '#c99a2e' : '#fbe59a', 0.035)
    }
    line(g, [0, -0.9, 0, -1.12], INK, 0.1)
    line(g, [0, -0.9, 0, -1.12], '#a8733c', 0.05)
  } else if (kind === 4) {
    // lồng gà
    oval(g, 0.02, -0.2, 0.15, 0.13, '#fff', INK, 0.035)
    oval(g, -0.12, -0.32, 0.08, 0.08, '#fff', INK, 0.03)
    poly(g, [-0.19, -0.33, -0.27, -0.3, -0.19, -0.28], '#f0932b', INK, 0.02)
    oval(g, -0.12, -0.41, 0.04, 0.03, '#e2483d')
    oval(g, -0.14, -0.33, 0.014, 0.018, INK)
    for (const w of [0.42, 0.24, 0.06]) {
      for (const [c, lw] of [[INK, 0.075], ['#d9ad5b', 0.04]] as const) {
        g.beginPath()
        g.ellipse(0, 0, w, 0.7, 0, Math.PI, 0)
        paint(g, undefined, c, lw)
      }
    }
    for (const [y, w] of [[0, 0.42], [-0.26, 0.39], [-0.5, 0.3]]) {
      line(g, [-w, y, w, y], INK, 0.085)
      line(g, [-w, y, w, y], '#c8963f', 0.045)
    }
    oval(g, 0, -0.71, 0.09, 0.05, '#c8963f', INK, 0.035)
  } else {
    // chậu bông
    for (const [x, y] of [[-0.24, -0.55], [0.22, -0.58], [0, -0.75], [-0.05, -0.48]]) oval(g, x, y, 0.2, 0.17, '#4f9c48', INK, 0.04)
    for (const [x, y] of [[-0.28, -0.6], [0.25, -0.66], [0, -0.82], [-0.02, -0.52], [0.13, -0.45]]) {
      for (let k = 0; k < 5; k++) oval(g, x + Math.cos(k * 1.256) * 0.06, y + Math.sin(k * 1.256) * 0.06, 0.045, 0.045, '#ffd23f', '#a8720c', 0.012)
      oval(g, x, y, 0.035, 0.035, '#e2483d')
    }
    poly(g, [-0.3, -0.36, 0.3, -0.36, 0.22, 0.06, -0.22, 0.06], '#3f7fb5', INK, 0.05)
    box(g, -0.35, -0.44, 0.7, 0.15, 0.05, '#5b9bd0', INK, 0.045)
    line(g, [-0.16, -0.16, -0.05, -0.08, 0.06, -0.16, 0.16, -0.08], '#dff0fb', 0.045)
  }
  g.restore()
}

/** Dấu phấn: món này đã bị chỉ nhầm, chắc chắn là đồ thật */
export function tick(g: G) {
  line(g, [-0.17, -0.38, -0.04, -0.24, 0.2, -0.54], INK, 0.17)
  line(g, [-0.17, -0.38, -0.04, -0.24, 0.2, -0.54], '#fff', 0.09)
}

/** Người đã xong phần mình thành đom đóm */
export function firefly(g: G, t: number, color: string) {
  const y = -0.75 + Math.sin(t / 260) * 0.12
  oval(g, 0, 0.02, 0.13, 0.05, 'rgba(48,60,20,.22)')
  const glow = 0.3 + Math.sin(t / 170) * 0.06
  oval(g, 0, y + 0.08, glow, glow, 'rgba(255,238,120,.45)')
  const flap = Math.abs(Math.sin(t / 45)) * 0.5
  for (const s of [-1, 1]) oval(g, s * 0.14, y - 0.1, 0.15, 0.07, 'rgba(255,255,255,.85)', INK, 0.025, s * -flap)
  oval(g, 0, y + 0.1, 0.1, 0.13, '#ffe45c', INK, 0.035)
  oval(g, 0, y - 0.06, 0.11, 0.1, color, INK, 0.035)
  for (const s of [-1, 1]) oval(g, s * 0.04, y - 0.07, 0.018, 0.025, '#fff')
}

/** Màn tối của người tìm, khoét chỗ nhìn thấy */
export function fog(g: G, area: Pt[]) {
  g.beginPath()
  g.rect(-1, -1, W + 2, H + 2)
  area.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)))
  g.closePath()
  g.fillStyle = 'rgba(34,28,62,.6)'
  g.fill('evenodd')
  g.beginPath()
  area.forEach((p) => g.lineTo(p.x, p.y))
  g.closePath()
  for (const [w, a] of [[0.7, 0.1], [0.4, 0.12], [0.16, 0.16]]) paint(g, undefined, `rgba(34,28,62,${a})`, w)
}

/** Vòng sóng âm: tiếng chân hoặc tiếng cười trong bóng tối */
export function noiseRing(g: G, p: number, color: string) {
  g.globalAlpha = 1 - p
  for (const k of [0.55, 1]) oval(g, 0, 0, 0.12 + p * 0.65 * k, 0.09 + p * 0.5 * k, undefined, color, 0.06)
  g.globalAlpha = 1
}
export function say(g: G, text: string, y: number, color = '#fff', ink = INK) {
  g.font = '800 0.34px "Be Vietnam Pro", system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineJoin = 'round'
  g.strokeStyle = ink
  g.lineWidth = 0.11
  g.strokeText(text, 0, y)
  g.fillStyle = color
  g.fillText(text, 0, y)
}

/** Cà chua dính lên màn hình người tìm; toạ độ là góc khung hình */
export function splat(g: G, p: number, seed: number) {
  const slide = p * p * 0.9
  g.globalAlpha = Math.min(1, (1 - p) * 2.2)
  for (let i = 0; i < 6; i++) {
    const x = VIEW_W * (0.5 + (noise(seed + i * 7) - 0.5) * 0.62)
    const y = VIEW_H * (0.45 + (noise(seed + i * 13) - 0.5) * 0.6) + slide
    const r = 1 + noise(seed + i) * 0.9
    line(g, [x, y, x + 0.1, y + r + slide * 1.4], '#d6392c', 0.4)
    for (let k = 0; k < 8; k++) oval(g, x + Math.cos(k * 0.785) * r * 0.8, y + Math.sin(k * 0.785) * r * 0.75, r * 0.38, r * 0.34, '#d6392c')
    oval(g, x, y, r, r * 0.92, '#e64a38')
    oval(g, x - r * 0.3, y - r * 0.3, r * 0.32, r * 0.2, 'rgba(255,255,255,.4)')
    for (let k = 0; k < 5; k++) oval(g, x + Math.cos(k * 1.3 + i) * r * 0.5, y + Math.sin(k * 1.3 + i) * r * 0.45, 0.1, 0.07, '#ffd98a', undefined, 0, k)
  }
  g.globalAlpha = 1
}
/** Bong bóng cảm xúc trên đầu */
export function bubble(g: G, icon: string, p: number, y: number) {
  const k = Math.min(1, p * 9)
  g.save()
  g.globalAlpha = Math.min(1, (1 - p) * 5)
  g.translate(0.42, y)
  g.scale(k, k)
  poly(g, [-0.24, 0.16, -0.02, 0.3, -0.34, 0.48], '#fff', INK, 0.045)
  oval(g, 0, 0, 0.42, 0.38, '#fff', INK, 0.045)
  oval(g, -0.13, 0.2, 0.12, 0.08, '#fff')
  g.font = '0.46px system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = INK
  g.fillText(icon, 0, 0.03)
  g.restore()
}

/** Vòng chọn quanh món đồ sắp bị chỉ mặt */
export function aim(g: G, t: number) {
  g.save()
  g.translate(0, -0.05)
  g.scale(1, 0.55)
  g.rotate(t / 500)
  g.setLineDash([0.3, 0.18])
  oval(g, 0, 0, 0.62, 0.62, undefined, INK, 0.17)
  oval(g, 0, 0, 0.62, 0.62, undefined, '#ffd23f', 0.09)
  g.restore()
}

/** Mũi tên ở mép khung hình, chỉ về phía gốc cây hoặc người tìm */
export function pointer(g: G, x: number, y: number, ang: number, color: string, label: string) {
  g.save()
  g.translate(x, y)
  g.save()
  g.rotate(ang)
  poly(g, [0.42, 0, 0.02, -0.27, 0.02, 0.27], color, INK, 0.05)
  g.restore()
  oval(g, 0, 0, 0.27, 0.27, color, INK, 0.05)
  g.font = '0.3px system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = '#fff'
  g.fillText(label, 0, 0.02)
  g.restore()
}
