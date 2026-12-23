// Vẽ "Năm Mười" trên canvas. Đơn vị là mét xóm: gọi hàm khi ngữ cảnh đã được phóng để 1 = một đơn vị.
import { INK, box, line, noise, oval, paint, poly } from '../tatlon/art'
import type { Pt } from '../../lib/motion'
import { H, W, type Block, type VMap } from './map'

type G = CanvasRenderingContext2D
export const VIEW_W = 14
export const VIEW_H = 12

/** Màu sắc của từng bối cảnh, cùng thứ tự với SCENES */
const LOOKS = [
  { base: '#a9cf7a', spots: ['rgba(125,178,86,.28)', 'rgba(214,232,150,.35)'], edge: '#c99a63', road: '#e3bd86', blade: '#74a84c', dots: ['#fff', '#ffd1e3'], fence: '#d8b46a', rail: '#c49a4d', crown: ['#4c9a4a', '#6db85c'] },
  { base: '#d9c3a0', spots: ['rgba(190,160,120,.35)', 'rgba(240,224,190,.45)'], edge: '#a8927a', road: '#c4b29a', blade: '#b09468', dots: ['#8fbf5a', '#e8843c'], fence: '#d9694f', rail: '#fff1d6', crown: ['#5aa04c', '#8abf52'] },
  { base: '#e0a884', spots: ['rgba(200,130,98,.3)', 'rgba(246,206,178,.4)'], edge: '#c0b8ac', road: '#e6e0d4', blade: '#c07a58', dots: ['#e2483d', '#f2703d'], fence: '#f6e3a0', rail: '#e2b53c', crown: ['#4c9a4a', '#e2483d'] },
  { base: '#f3dca2', spots: ['rgba(226,192,124,.4)', 'rgba(255,244,208,.55)'], edge: '#cfae72', road: '#e6c98e', blade: '#d2ac66', dots: ['#ff9d8a', '#fff'], fence: '#7cc4dc', rail: '#fff', crown: ['#3f9c6c', '#69bd84'] },
  { base: '#5f7f86', spots: ['rgba(70,96,118,.4)', 'rgba(128,160,142,.35)'], edge: '#6d6480', road: '#9a8ba0', blade: '#4d6c70', dots: ['#ffe27a', '#ffb45c'], fence: '#8a5a6a', rail: '#e0a24a', crown: ['#3f7f66', '#5c9c72'] },
]

/** Nền của cả bản đồ: đất, đường, nhà, rào, ao. Vẽ một lần cho mỗi lượt rồi giữ lại. */
export function ground(g: G, map: VMap) {
  const { scene, post } = map
  const L = LOOKS[scene]
  // cỏ hoa lá rụng cũng đổi chỗ theo lượt
  const salt = Math.round(post.x * 100 + post.y * 7)
  g.fillStyle = L.base
  g.fillRect(0, 0, W, H)
  if (scene === 2) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) box(g, x + 0.03, y + 0.03, 0.94, 0.94, 0.05, ['#e3ad89', '#dea27c', '#e7b592'][Math.floor(noise(x * 31 + y * 17) * 3)])
  for (let i = 0; i < 90; i++) oval(g, noise(i + salt) * W, noise(i + 200 + salt) * H, 0.6 + noise(i + 40) * 1.1, 0.35 + noise(i + 60) * 0.5, L.spots[i % 2])
  g.lineCap = 'round'
  for (const [c, w] of [[L.edge, 1.75], [L.road, 1.55]] as const) {
    g.strokeStyle = c
    g.lineWidth = w
    g.beginPath()
    for (const [x, y, a, b, u, v] of map.roads) {
      g.moveTo(x, y)
      g.bezierCurveTo(a, b, u, v, post.x, post.y)
    }
    g.stroke()
    oval(g, post.x, post.y + 0.2, 2.5 + (w > 1.6 ? 0.1 : 0), 2 + (w > 1.6 ? 0.1 : 0), c)
  }
  for (let i = 0; i < 130; i++) {
    const x = noise(i + 9 + salt) * W
    const y = noise(i + 77 + salt) * H
    if (i % 5 === 0) {
      for (let k = 0; k < 5; k++) oval(g, x + Math.cos(k * 1.256) * 0.07, y + Math.sin(k * 1.256) * 0.06, 0.05, 0.045, L.dots[i % 2])
      oval(g, x, y, 0.04, 0.035, '#f2b933')
    } else if (i % 5 < 4) line(g, [x - 0.09, y - 0.15, x, y, x + 0.02, y - 0.2, x, y, x + 0.11, y - 0.13], L.blade, 0.035)
    else oval(g, x, y, 0.1, 0.07, '#cdbf9f', INK, 0.02)
  }
  for (const b of map.blocks) {
    if (b.type === 'pond') pond(g, b, scene)
    else if (b.type === 'hedge') hedge(g, b, scene)
    else house(g, b, scene)
  }
  // rào quanh sân
  for (let x = 0.15; x < W; x += 0.42) box(g, x, -0.25, 0.17, 0.85, 0.06, L.fence, INK, 0.035)
  line(g, [0, 0.12, W, 0.12], INK, 0.13)
  line(g, [0, 0.12, W, 0.12], L.rail, 0.07)
}

const ROOFS = [
  [['#cf5f45', '#b34a34'], ['#d9a94f', '#bd8c36'], ['#c9684e', '#a84f39'], ['#b98d57', '#98703f']],
  [['#e2483d', '#fff1d6'], ['#3f8fc4', '#fff1d6'], ['#4c9a4a', '#fff1d6'], ['#f0932b', '#fff1d6']],
  [['#c9523c', '#a83f2c'], ['#c9523c', '#a83f2c'], ['#b8483a', '#96372b'], ['#b8483a', '#96372b']],
  [['#d9b06a', '#b98d48'], ['#4fa9c4', '#3787a0'], ['#d9b06a', '#b98d48'], ['#f08a6a', '#cf6a4c']],
  [['#7a4a4a', '#5f3638'], ['#8a5a44', '#6c4433'], ['#6a4a5e', '#503648'], ['#7a4a4a', '#5f3638']],
]
const WALLS = [
  ['#fdf0cf', '#cfe8ee', '#ffe0c2', '#e4efc8'],
  ['#c98f55', '#b98048', '#c98f55', '#b98048'],
  ['#fbe08a', '#fbe08a', '#fdeaa8', '#fdeaa8'],
  ['#fff6e2', '#d6f0f4', '#ffe3d2', '#fff6e2'],
  ['#e8b84a', '#f0c860', '#d99a4a', '#e8b84a'],
]
function house(g: G, b: Block, scene: number) {
  const { x, y, w, h, look } = b
  const [roof, deep] = ROOFS[scene][look]
  oval(g, x + w / 2, y + h, w / 2 + 0.12, 0.2, 'rgba(48,60,20,.25)')
  const eave = y + h * 0.56
  box(g, x + 0.12, eave - 0.2, w - 0.24, h * 0.44 + 0.18, 0.06, WALLS[scene][look], INK, 0.055)
  if (scene === 1) return stall(g, b, eave, roof, deep)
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
    if (look % 2 && scene !== 2) for (let q = x - 0.1; q < x + w + 0.1; q += 0.16) line(g, [q, ry - 0.24, q + 0.03, ry], deep, 0.035) // mái lá
    else for (let q = x - 0.1 + (r % 2) * 0.13; q < x + w + 0.2; q += 0.27) {
      g.beginPath()
      g.arc(q, ry - 0.08, 0.13, 0, Math.PI)
      paint(g, undefined, deep, 0.045)
    }
  }
  g.restore()
  box(g, x + 0.22, y - 0.05, w - 0.44, 0.16, 0.07, deep, INK, 0.045)
  if (scene === 2) {
    // trường học: đồng hồ trên mái
    oval(g, x + w / 2, y + h * 0.28, 0.27, 0.27, '#fff', INK, 0.05)
    line(g, [x + w / 2, y + h * 0.28 - 0.16, x + w / 2, y + h * 0.28, x + w / 2 + 0.1, y + h * 0.28 + 0.05], INK, 0.045)
  } else if (scene === 4) {
    // phố đêm: cửa sổ sáng đèn, đèn lồng treo dưới mái
    box(g, sx - 0.25, y + h - 0.7, 0.5, 0.4, 0.03, '#ffe58a', INK, 0.045)
    for (const k of [0.1, 0.45, 0.88]) {
      const lx = x + w * k
      oval(g, lx, eave + 0.2, 0.24, 0.22, 'rgba(255,190,90,.35)')
      oval(g, lx, eave + 0.18, 0.11, 0.13, '#e2483d', INK, 0.035)
    }
  }
}
/** Sạp chợ: mái bạt sọc, mặt sạp bày trái cây */
function stall(g: G, b: Block, eave: number, a: string, c: string) {
  const { x, y, w, h, look } = b
  box(g, x + 0.05, y + h - 0.72, w - 0.1, 0.24, 0.05, '#e3b878', INK, 0.045)
  const fruit = [['#e2483d', '#f0932b'], ['#8fbf5a', '#ffd23f'], ['#f0932b', '#8a5cd1'], ['#ffd23f', '#e2483d']][look]
  for (let i = 0, q = x + 0.22; q < x + w - 0.15; q += 0.2, i++) oval(g, q, y + h - 0.76 - (i % 2) * 0.06, 0.115, 0.11, fruit[Math.floor(i / 4) % 2], INK, 0.03)
  const n = Math.round(w / 0.42)
  const top = (i: number) => x + 0.25 + ((w - 0.5) * i) / n
  const low = (i: number) => x - 0.1 + ((w + 0.2) * i) / n
  for (let i = 0; i < n; i++) {
    const color = i % 2 ? c : a
    g.beginPath()
    g.arc((low(i) + low(i + 1)) / 2, eave, (low(i + 1) - low(i)) / 2, 0, Math.PI)
    paint(g, color, INK, 0.045)
    poly(g, [top(i), y, top(i + 1), y, low(i + 1), eave, low(i), eave], color, INK, 0.045)
  }
}
function hedge(g: G, b: Block, scene: number) {
  if (scene === 1 || scene === 4) return wall(g, b, scene)
  if (scene === 3) return rocks(g, b)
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
/** Thùng gỗ xếp hàng ở chợ, hoặc tường gạch ở phố đêm */
function wall(g: G, b: Block, scene: number) {
  oval(g, b.x + b.w / 2, b.y + b.h, b.w / 2 + 0.1, 0.16, 'rgba(48,40,30,.3)')
  if (scene === 4) {
    box(g, b.x, b.y, b.w, b.h, 0.05, '#b8654e', INK, 0.055)
    for (let r = 0, y = b.y + 0.2; y < b.y + b.h - 0.05; y += 0.2, r++) {
      line(g, [b.x + 0.05, y, b.x + b.w - 0.05, y], '#8a4538', 0.03)
      for (let x = b.x + 0.2 + (r % 2) * 0.17; x < b.x + b.w - 0.05; x += 0.36) line(g, [x, y - 0.17, x, y], '#8a4538', 0.03)
    }
    box(g, b.x - 0.05, b.y - 0.07, b.w + 0.1, 0.19, 0.05, '#7a4a4a', INK, 0.045)
    return
  }
  const nx = Math.max(1, Math.round(b.w / 0.62))
  const ny = Math.max(1, Math.round(b.h / 0.6))
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const [w, h] = [b.w / nx, b.h / ny]
      const [x, y] = [b.x + i * w, b.y + j * h]
      box(g, x + 0.02, y, w - 0.04, h - 0.02, 0.04, (i + j + b.look) % 2 ? '#d9a35c' : '#c98f4a', INK, 0.045)
      for (const k of [0.33, 0.66]) line(g, [x + 0.06, y + h * k, x + w - 0.06, y + h * k], '#9a6a34', 0.035)
    }
}
function rocks(g: G, b: Block) {
  oval(g, b.x + b.w / 2, b.y + b.h, b.w / 2 + 0.1, 0.16, 'rgba(110,80,40,.3)')
  const long = Math.max(b.w, b.h)
  const n = Math.round(long / 0.5)
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n
    const x = b.w > b.h ? b.x + b.w * k : b.x + b.w / 2
    const y = b.w > b.h ? b.y + b.h / 2 : b.y + b.h * k
    const r = 0.33 + noise(i + b.look) * 0.06
    oval(g, x, y, r, r * 0.95, i % 2 ? '#a7a39d' : '#928d88', INK, 0.055)
    oval(g, x - 0.09, y - 0.12, 0.12, 0.06, 'rgba(255,255,255,.45)')
  }
}
/** Ao làng; ở trường là bồn hoa, ở chợ là vũng nước */
function pond(g: G, b: Block, scene: number) {
  const x = b.x + b.w / 2
  const y = b.y + b.h / 2
  if (scene === 2) {
    oval(g, x, y, b.w / 2 + 0.05, b.h / 2 + 0.05, '#f3ede2', INK, 0.05)
    oval(g, x, y, b.w / 2 - 0.14, b.h / 2 - 0.12, '#5aa04c', INK, 0.035)
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4
      const r = Math.sqrt(i / 26) * 0.8
      oval(g, x + Math.cos(a) * r * (b.w / 2 - 0.2), y + Math.sin(a) * r * (b.h / 2 - 0.2), 0.1, 0.09, ['#e2483d', '#ffd23f', '#fff', '#e86fb0'][i % 4], INK, 0.02)
    }
    return
  }
  oval(g, x, y, b.w / 2 + 0.12, b.h / 2 + 0.1, '#c49a63', INK, 0.05)
  oval(g, x, y + 0.04, b.w / 2 - 0.02, b.h / 2 - 0.06, ['#6cc0d8', '#9fb8bd', '', '#5cc4dc', '#3d6f94'][scene])
  oval(g, x - 0.3, y - 0.25, 0.6, 0.13, 'rgba(255,255,255,.4)')
  if (scene === 1) return
  if (scene === 3) {
    for (const a of [-0.6, 0.1, 0.6]) line(g, [x + a - 0.15, y + a * 0.3, x + a, y + a * 0.3 - 0.07, x + a + 0.15, y + a * 0.3], '#fff', 0.05)
    return
  }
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
export function tree(g: G, scene: number, t: number, fade: number) {
  const [leaf, light] = LOOKS[scene].crown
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
  for (const [x, y, r] of tufts) oval(g, x + sway, y, r, r * 0.8, leaf)
  for (const [x, y, r] of tufts) oval(g, x + sway - r * 0.2, y - r * 0.25, r * 0.5, r * 0.3, light)
  for (const x of [-1.1, -0.75, 0.8, 1.15]) line(g, [x, -1.65, x + sway * 2, -1.05], '#8a6a3c', 0.05)
  if (scene === 4)
    for (const [x, y] of [[-1.35, -1.5], [-0.6, -1.95], [0.55, -1.9], [1.35, -1.5]]) {
      oval(g, x + sway, y, 0.3, 0.3, 'rgba(255,200,90,.35)')
      oval(g, x + sway, y, 0.14, 0.17, '#e2483d', INK, 0.035)
      line(g, [x + sway, y + 0.17, x + sway, y + 0.3], '#ffd23f', 0.05)
    }
  g.restore()
}

/** Món đồ trong xóm, thật hay giả đều vẽ bằng hàm này nên giống hệt nhau. Gốc toạ độ = chân món đồ. */
export function thing(g: G, art: number, seed: number, wiggle = 0) {
  oval(g, 0, 0.03, art === 2 || art === 16 ? 0.52 : 0.38, 0.13, 'rgba(48,60,20,.28)')
  g.save()
  if (wiggle) g.transform(1, 0, wiggle, 1, 0, 0)
  if (seed % 2) g.scale(-1, 1)
  if (art === 0) {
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
  } else if (art === 1) {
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
  } else if (art === 2) {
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
  } else if (art === 3) {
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
  } else if (art === 4) {
    // chậu bông
    for (const [x, y] of [[-0.24, -0.55], [0.22, -0.58], [0, -0.75], [-0.05, -0.48]]) oval(g, x, y, 0.2, 0.17, '#4f9c48', INK, 0.04)
    for (const [x, y] of [[-0.28, -0.6], [0.25, -0.66], [0, -0.82], [-0.02, -0.52], [0.13, -0.45]]) {
      for (let k = 0; k < 5; k++) oval(g, x + Math.cos(k * 1.256) * 0.06, y + Math.sin(k * 1.256) * 0.06, 0.045, 0.045, '#ffd23f', '#a8720c', 0.012)
      oval(g, x, y, 0.035, 0.035, '#e2483d')
    }
    poly(g, [-0.3, -0.36, 0.3, -0.36, 0.22, 0.06, -0.22, 0.06], '#3f7fb5', INK, 0.05)
    box(g, -0.35, -0.44, 0.7, 0.15, 0.05, '#5b9bd0', INK, 0.045)
    line(g, [-0.16, -0.16, -0.05, -0.08, 0.06, -0.16, 0.16, -0.08], '#dff0fb', 0.045)
  } else if (art < 10) market(g, art)
  else if (art < 15) school(g, art)
  else if (art < 20) beach(g, art)
  else moon(g, art)
  g.restore()
}


function market(g: G, art: number) {
  if (art === 5) {
    // sọt dưa hấu
    for (const [x, y] of [[-0.2, -0.46], [0.2, -0.46], [0, -0.66]]) {
      oval(g, x, y, 0.24, 0.21, '#4d9d4f', INK, 0.045)
      for (const k of [-0.1, 0.03, 0.15]) line(g, [x + k, y - 0.14, x + k * 1.4, y, x + k, y + 0.13], '#256b34', 0.035)
    }
    poly(g, [-0.46, -0.4, 0.46, -0.4, 0.38, 0.05, -0.38, 0.05], '#d9a35c', INK, 0.055)
    for (const y of [-0.27, -0.12]) line(g, [-0.4, y, 0.4, y], '#a87434', 0.045)
  } else if (art === 6) {
    // gánh hàng rong
    line(g, [-0.42, -0.72, 0, -0.84, 0.42, -0.72], INK, 0.11)
    line(g, [-0.42, -0.72, 0, -0.84, 0.42, -0.72], '#c8963f', 0.055)
    for (const s of [-1, 1]) {
      const x = s * 0.29
      line(g, [x - 0.2, -0.24, s * 0.4, -0.72, x + 0.2, -0.24], INK, 0.03)
      for (const k of [-0.12, 0, 0.12]) oval(g, x + k, -0.27, 0.09, 0.09, s > 0 ? '#f0932b' : '#8fbf5a', INK, 0.03)
      g.beginPath()
      g.moveTo(x - 0.25, -0.22)
      g.quadraticCurveTo(x, 0.22, x + 0.25, -0.22)
      g.closePath()
      paint(g, '#e2bd72', INK, 0.045)
    }
  } else if (art === 7) {
    // dù che nắng
    line(g, [0, 0.02, 0, -0.8], INK, 0.1)
    line(g, [0, 0.02, 0, -0.8], '#fff', 0.045)
    for (let i = 0; i < 4; i++) {
      const [a, b] = [-0.56 + i * 0.28, -0.28 + i * 0.28]
      g.beginPath()
      g.moveTo(0, -1.02)
      g.quadraticCurveTo(a * 0.95, -0.92, a, -0.5)
      g.quadraticCurveTo((a + b) / 2, -0.6, b, -0.5)
      g.quadraticCurveTo(b * 0.95, -0.92, 0, -1.02)
      paint(g, i % 2 ? '#fff6e2' : '#e2483d', INK, 0.045)
    }
    box(g, -0.2, -0.06, 0.4, 0.12, 0.04, '#a7a39d', INK, 0.04)
  } else if (art === 8) {
    // xe kem
    box(g, -0.42, -0.56, 0.84, 0.46, 0.08, '#fff', INK, 0.055)
    box(g, -0.42, -0.26, 0.84, 0.16, 0.05, '#ff9ec4', INK, 0.045)
    poly(g, [-0.08, -0.34, 0.08, -0.34, 0, -0.14], '#e3a857', INK, 0.03)
    oval(g, 0, -0.4, 0.1, 0.09, '#ffb3d1', INK, 0.03)
    for (const x of [-0.24, 0.24]) {
      oval(g, x, -0.03, 0.12, 0.12, '#5a5048', INK, 0.045)
      oval(g, x, -0.03, 0.045, 0.045, '#fff')
    }
    for (const x of [-0.24, 0, 0.24]) oval(g, x, -0.6, 0.12, 0.07, ['#7fd0c0', '#ffe27a', '#ff9d8a'][Math.round(x * 4) + 1], INK, 0.035)
  } else {
    // bao gạo
    g.beginPath()
    g.moveTo(-0.34, 0.05)
    g.bezierCurveTo(-0.5, -0.2, -0.42, -0.55, -0.26, -0.68)
    g.lineTo(0.26, -0.68)
    g.bezierCurveTo(0.42, -0.55, 0.5, -0.2, 0.34, 0.05)
    g.closePath()
    paint(g, '#efe0bd', INK, 0.055)
    oval(g, 0, -0.69, 0.3, 0.12, '#d9c493', INK, 0.045)
    oval(g, 0, -0.72, 0.22, 0.09, '#fff', INK, 0.025)
    oval(g, 0, -0.3, 0.19, 0.17, '#e2483d')
    line(g, [0, -0.18, 0, -0.42], '#fff', 0.04)
    for (const y of [-0.26, -0.33, -0.4]) line(g, [-0.08, y - 0.05, 0, y, 0.08, y - 0.05], '#fff', 0.035)
  }
}
function school(g: G, art: number) {
  if (art === 10) {
    // bàn học
    for (const x of [-0.36, 0.36]) {
      line(g, [x, -0.42, x, 0.02], INK, 0.12)
      line(g, [x, -0.42, x, 0.02], '#8a5a34', 0.06)
    }
    box(g, -0.36, -0.42, 0.72, 0.2, 0.03, '#b07a44', INK, 0.045)
    box(g, -0.48, -0.56, 0.96, 0.17, 0.05, '#d9a35c', INK, 0.055)
    box(g, -0.3, -0.68, 0.34, 0.12, 0.02, '#3f8fc4', INK, 0.035)
    box(g, -0.26, -0.77, 0.3, 0.1, 0.02, '#e2483d', INK, 0.035)
    oval(g, 0.26, -0.64, 0.09, 0.09, '#e2483d', INK, 0.035)
  } else if (art === 11) {
    // cặp sách
    line(g, [-0.13, -0.68, -0.1, -0.8, 0.1, -0.8, 0.13, -0.68], INK, 0.08)
    box(g, -0.37, -0.7, 0.74, 0.74, 0.17, '#3f8fc4', INK, 0.055)
    box(g, -0.37, -0.7, 0.74, 0.34, 0.15, '#5fb0e0', INK, 0.045)
    box(g, -0.25, -0.28, 0.5, 0.24, 0.06, '#ffd23f', INK, 0.045)
    for (const x of [-0.18, 0.18]) box(g, x - 0.045, -0.46, 0.09, 0.17, 0.03, '#fff1d6', INK, 0.03)
  } else if (art === 12) {
    // thùng rác chim cánh cụt
    g.beginPath()
    g.ellipse(0, -0.42, 0.36, 0.48, 0, 0, Math.PI * 2)
    paint(g, '#2f4a78', INK, 0.055)
    oval(g, 0, -0.3, 0.24, 0.32, '#fff')
    for (const s of [-1, 1]) {
      oval(g, s * 0.36, -0.36, 0.08, 0.2, '#2f4a78', INK, 0.045, s * -0.3)
      oval(g, s * 0.12, -0.66, 0.05, 0.06, '#fff')
      oval(g, s * 0.12, -0.65, 0.025, 0.035, INK)
      oval(g, s * 0.15, 0.04, 0.13, 0.06, '#f0932b', INK, 0.035)
    }
    oval(g, 0, -0.5, 0.15, 0.09, '#f0932b', INK, 0.035)
    oval(g, 0, -0.49, 0.1, 0.05, INK)
  } else if (art === 13) {
    // trống
    line(g, [-0.3, 0.04, 0.22, -0.3], INK, 0.12)
    line(g, [0.3, 0.04, -0.22, -0.3], INK, 0.12)
    g.beginPath()
    g.moveTo(-0.34, -0.72)
    g.quadraticCurveTo(-0.52, -0.42, -0.34, -0.14)
    g.quadraticCurveTo(0, 0, 0.34, -0.14)
    g.quadraticCurveTo(0.52, -0.42, 0.34, -0.72)
    g.closePath()
    paint(g, '#d63c2f', INK, 0.055)
    for (const x of [-0.28, -0.1, 0.1, 0.28]) oval(g, x, -0.2 + Math.abs(x) * -0.12, 0.035, 0.035, '#ffd23f', INK, 0.015)
    line(g, [-0.42, -0.42, 0, -0.34, 0.42, -0.42], '#ffd23f', 0.055)
    oval(g, 0, -0.72, 0.35, 0.13, '#f7e6c0', INK, 0.055)
  } else {
    // quả địa cầu
    box(g, -0.23, -0.06, 0.46, 0.12, 0.05, '#8a5a34', INK, 0.045)
    line(g, [0, -0.05, 0, -0.16], INK, 0.09)
    g.beginPath()
    g.arc(0, -0.5, 0.41, -1.1, 2)
    paint(g, undefined, INK, 0.1)
    g.beginPath()
    g.arc(0, -0.5, 0.41, -1.1, 2)
    paint(g, undefined, '#e3a857', 0.05)
    oval(g, 0, -0.5, 0.33, 0.33, '#58b4dc', INK, 0.05)
    oval(g, -0.12, -0.6, 0.12, 0.09, '#6fbd57', undefined, 0, 0.4)
    oval(g, 0.12, -0.42, 0.11, 0.14, '#6fbd57')
    oval(g, -0.14, -0.33, 0.07, 0.06, '#6fbd57')
  }
}
function beach(g: G, art: number) {
  if (art === 15) {
    // cây dừa
    line(g, [0.05, 0.02, -0.04, -0.4, 0.05, -0.78], INK, 0.2)
    line(g, [0.05, 0.02, -0.04, -0.4, 0.05, -0.78], '#b98048', 0.12)
    for (const [a, len] of [[2.75, 0.5], [0.4, 0.5], [-2.8, 0.55], [-0.35, 0.55], [-1.9, 0.45], [-1.2, 0.45]]) {
      g.save()
      g.translate(0.05, -0.8)
      g.rotate(a)
      g.beginPath()
      g.moveTo(0, 0)
      g.quadraticCurveTo(len * 0.5, -0.19, len, 0.07)
      g.quadraticCurveTo(len * 0.5, 0.1, 0, 0)
      paint(g, '#4fae5c', INK, 0.045)
      g.restore()
    }
    for (const x of [-0.05, 0.14]) oval(g, x, -0.73, 0.08, 0.08, '#8a5a34', INK, 0.03)
  } else if (art === 16) {
    // thuyền thúng
    line(g, [0.2, -0.3, 0.42, -0.82], INK, 0.1)
    line(g, [0.2, -0.3, 0.42, -0.82], '#d9a35c', 0.05)
    g.beginPath()
    g.moveTo(-0.52, -0.38)
    g.bezierCurveTo(-0.5, 0.18, 0.5, 0.18, 0.52, -0.38)
    g.closePath()
    paint(g, '#c98f4a', INK, 0.055)
    for (const x of [-0.3, -0.1, 0.1, 0.3]) line(g, [x, -0.3, x * 0.8, 0], '#99682c', 0.04)
    oval(g, 0, -0.38, 0.52, 0.17, '#e3bd72', INK, 0.055)
    oval(g, 0, -0.37, 0.4, 0.11, '#8a5a34', INK, 0.03)
  } else if (art === 17) {
    // lâu đài cát
    for (const x of [-0.3, 0.3]) box(g, x - 0.14, -0.6, 0.28, 0.62, 0.03, '#eac27a', INK, 0.05)
    box(g, -0.24, -0.48, 0.48, 0.52, 0.03, '#f2d08c', INK, 0.05)
    for (const [x, y] of [[-0.4, -0.67], [-0.21, -0.67], [0.21, -0.67], [0.4, -0.67], [-0.12, -0.54], [0.12, -0.54]]) box(g, x - 0.055, y, 0.11, 0.12, 0.02, '#eac27a', INK, 0.035)
    g.beginPath()
    g.arc(0, -0.12, 0.11, Math.PI, 0)
    g.lineTo(0.11, 0.03)
    g.lineTo(-0.11, 0.03)
    g.closePath()
    paint(g, '#a87434', INK, 0.035)
    line(g, [0, -0.5, 0, -0.95], INK, 0.045)
    poly(g, [0, -0.95, 0.24, -0.86, 0, -0.77], '#e2483d', INK, 0.035)
  } else if (art === 18) {
    // phao bơi dựng đứng
    g.beginPath()
    g.arc(0, -0.38, 0.3, 0, Math.PI * 2)
    paint(g, undefined, INK, 0.29)
    for (let i = 0; i < 8; i++) {
      g.beginPath()
      g.arc(0, -0.38, 0.3, (i * Math.PI) / 4, ((i + 1) * Math.PI) / 4 + 0.02)
      g.lineCap = 'butt'
      g.strokeStyle = i % 2 ? '#fff' : '#ff6f5c'
      g.lineWidth = 0.19
      g.stroke()
    }
    line(g, [-0.24, -0.58, -0.14, -0.65], '#fff', 0.045)
  } else {
    // ván lướt sóng cắm trên cát
    g.beginPath()
    g.moveTo(-0.17, 0.02)
    g.bezierCurveTo(-0.3, -0.4, -0.22, -0.85, 0, -1.08)
    g.bezierCurveTo(0.22, -0.85, 0.3, -0.4, 0.17, 0.02)
    g.closePath()
    paint(g, '#3fb8b0', INK, 0.055)
    line(g, [0, -0.95, 0, -0.02], '#fff', 0.055)
    line(g, [-0.2, -0.42, 0, -0.32, 0.2, -0.42], '#ffd23f', 0.09)
    line(g, [-0.18, -0.6, 0, -0.5, 0.18, -0.6], '#ff6f5c', 0.07)
    oval(g, 0, 0.02, 0.33, 0.1, '#e8c988', INK, 0.045)
  }
}
function moon(g: G, art: number) {
  const star = (r: number, fill: string, lw: number) => {
    g.beginPath()
    for (let k = 0; k < 10; k++) {
      const q = k % 2 ? r * 0.45 : r
      g.lineTo(Math.sin((k * Math.PI) / 5) * q, -0.62 - Math.cos((k * Math.PI) / 5) * q)
    }
    g.closePath()
    paint(g, fill, INK, lw)
  }
  if (art === 20) {
    // đèn ông sao
    line(g, [0, 0.03, 0, -0.5], INK, 0.09)
    line(g, [0, 0.03, 0, -0.5], '#d9a35c', 0.045)
    oval(g, 0, -0.62, 0.5, 0.46, 'rgba(255,214,110,.3)')
    g.beginPath()
    g.arc(0, -0.62, 0.36, 0, Math.PI * 2)
    paint(g, undefined, INK, 0.09)
    g.beginPath()
    g.arc(0, -0.62, 0.36, 0, Math.PI * 2)
    paint(g, undefined, '#ffd23f', 0.045)
    star(0.36, '#e2483d', 0.045)
    oval(g, 0, -0.62, 0.09, 0.09, '#ffe58a', INK, 0.025)
  } else if (art === 21) {
    // đầu lân
    for (const s of [-1, 1]) oval(g, s * 0.36, -0.62, 0.12, 0.09, '#ffd23f', INK, 0.045, s * -0.5)
    box(g, -0.4, -0.72, 0.8, 0.6, 0.25, '#e2483d', INK, 0.055)
    oval(g, 0, -0.76, 0.12, 0.13, '#4fae5c', INK, 0.045)
    for (const s of [-1, 1]) {
      oval(g, s * 0.18, -0.5, 0.12, 0.12, '#fff', INK, 0.045)
      oval(g, s * 0.16, -0.48, 0.05, 0.06, INK)
      line(g, [s * 0.06, -0.67, s * 0.3, -0.69], '#fff', 0.07)
    }
    oval(g, 0, -0.35, 0.09, 0.07, '#ffd23f', INK, 0.035)
    box(g, -0.3, -0.24, 0.6, 0.15, 0.07, '#fff', INK, 0.045)
    for (const x of [-0.27, -0.09, 0.09, 0.27]) line(g, [x, -0.08, x, 0.03], '#fff1d6', 0.12)
  } else if (art === 22) {
    // mâm cỗ: bưởi, bánh trung thu
    poly(g, [-0.18, -0.2, 0.18, -0.2, 0.27, 0.05, -0.27, 0.05], '#a8432f', INK, 0.05)
    oval(g, 0, -0.24, 0.48, 0.13, '#d9694f', INK, 0.055)
    oval(g, 0, -0.55, 0.24, 0.24, '#b9cf57', INK, 0.045)
    line(g, [0, -0.78, 0.09, -0.86], '#4d9d4f', 0.07)
    for (const s of [-1, 1]) {
      box(g, s * 0.29 - 0.14, -0.42, 0.28, 0.17, 0.05, '#c9803c', INK, 0.045)
      oval(g, s * 0.29, -0.42, 0.14, 0.06, '#e3a857', INK, 0.035)
    }
  } else if (art === 23) {
    // đèn lồng
    oval(g, 0, -0.45, 0.52, 0.48, 'rgba(255,190,90,.3)')
    line(g, [0, -0.8, 0, -0.95], INK, 0.05)
    oval(g, 0, -0.45, 0.38, 0.33, '#f0932b', INK, 0.055)
    for (const w of [0.24, 0.09]) oval(g, 0, -0.45, w, 0.32, undefined, '#b85c14', 0.03)
    for (const y of [-0.79, -0.15]) box(g, -0.17, y, 0.34, 0.09, 0.03, '#ffd23f', INK, 0.04)
    for (const x of [-0.08, 0, 0.08]) line(g, [x, -0.06, x, 0.05], '#e2483d', 0.045)
  } else {
    // ông tiến sĩ giấy
    poly(g, [-0.2, -0.45, 0.2, -0.45, 0.38, 0.04, -0.38, 0.04], '#e2483d', INK, 0.055)
    box(g, -0.13, -0.32, 0.26, 0.22, 0.03, '#ffd23f', INK, 0.035)
    for (const s of [-1, 1]) line(g, [s * 0.17, -0.38, s * 0.38, -0.2], '#ffd23f', 0.1)
    oval(g, 0, -0.6, 0.2, 0.19, '#ffe3c8', INK, 0.045)
    for (const s of [-1, 1]) oval(g, s * 0.07, -0.6, 0.022, 0.03, INK)
    line(g, [-0.05, -0.51, 0, -0.49, 0.05, -0.51], '#b8332e', 0.03)
    box(g, -0.18, -0.87, 0.36, 0.17, 0.05, '#2f4a78', INK, 0.045)
    line(g, [-0.38, -0.74, 0.38, -0.74], INK, 0.11)
    line(g, [-0.38, -0.74, 0.38, -0.74], '#2f4a78', 0.055)
  }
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
