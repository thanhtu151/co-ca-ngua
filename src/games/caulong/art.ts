// Vẽ "Cầu Lông" trên canvas, nhìn ngang sân. Đơn vị là mét: gốc ở chân lưới, y hướng xuống.
import { drawHead } from '../../look/draw'
import { lookOf } from '../../look/look'
import { skinOf } from '../../look/shapes'
import { TEAM_COLORS, TEAM_DEEP } from './look'
import { HALF, NET } from './world'

type G = CanvasRenderingContext2D
const INK = '#3a2412'
const SKIN = '#ffd9b3'
const FONT = '"Be Vietnam Pro", system-ui, sans-serif'
export const VIEW_W = 12.8
/** Từ mặt sân lên tới mép trên và xuống mép dưới */
export const UP = 5.5
export const DOWN = 0.95
export const VIEW_H = UP + DOWN
/** Mép sau và mép trước của mặt sân */
const BACK = -0.42
const FRONT = 0.5

function paint(g: G, fill?: string, stroke?: string, lw = 0.045) {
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
function oval(g: G, x: number, y: number, rx: number, ry: number, fill?: string, stroke?: string, lw?: number, rot = 0) {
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

// ---------------------------------------------------------------- nền

function house(g: G, x: number, w: number, h: number, wall: string, trim: string, kind: number) {
  const top = BACK - h
  box(g, x, top, w, h, 0, wall, INK, 0.04)
  // mái tôn hoặc sân thượng
  if (kind % 2) poly(g, [x - 0.1, top, x + w + 0.1, top, x + w - 0.08, top - 0.34, x + 0.08, top - 0.34], '#c9553d', INK, 0.04)
  else {
    box(g, x - 0.05, top - 0.2, w + 0.1, 0.2, 0.03, trim, INK, 0.04)
    for (let i = 0.14; i < w; i += 0.24) line(g, [x + i, top - 0.2, x + i, top - 0.38], INK, 0.03)
    line(g, [x, top - 0.38, x + w, top - 0.38], INK, 0.045)
  }
  const n = Math.max(1, Math.round((h - 1) / 1.05))
  for (let i = 0; i < n; i++) {
    const y = top + 0.22 + i * 1.02
    const ww = Math.min(0.42, w / 3.4)
    for (const cx of [x + w * 0.28, x + w * 0.72]) {
      box(g, cx - ww / 2, y, ww, 0.5, 0.03, (i + kind) % 3 === 1 ? '#ffe49a' : '#a9d8e6', INK, 0.035)
      line(g, [cx, y, cx, y + 0.5], INK, 0.025)
    }
    // ban công có cây
    if ((i + kind) % 2 === 0) {
      box(g, x + 0.1, y + 0.56, w - 0.2, 0.14, 0.02, trim, INK, 0.03)
      for (let k = 0; k < 3; k++) oval(g, x + w * (0.25 + k * 0.25), y + 0.52, 0.13, 0.09, '#5fae4a', INK, 0.025)
    }
  }
}

function banana(g: G, x: number, y: number, s: number) {
  g.save()
  g.translate(x, y)
  g.scale(s, s)
  line(g, [0, 0, 0.05, -1.3], '#8fae52', 0.2)
  for (const [a, l] of [[-2.7, 1], [-2.2, 1.15], [-1.7, 1.1], [-1.2, 1.15], [-0.6, 1.05]]) {
    g.save()
    g.translate(0.05, -1.25)
    g.rotate(a)
    g.beginPath()
    g.moveTo(0, 0)
    g.quadraticCurveTo(l * 0.5, -0.3, l, 0.08)
    g.quadraticCurveTo(l * 0.5, 0.18, 0, 0)
    paint(g, '#4f9e45', INK, 0.035)
    g.restore()
  }
  g.restore()
}

/** Khán giả ngồi ghế nhựa sau sân */
function fan(g: G, x: number, skin: string, shirt: string, hair: string, stool: string) {
  poly(g, [x - 0.17, BACK - 0.02, x - 0.12, BACK - 0.24, x + 0.12, BACK - 0.24, x + 0.17, BACK - 0.02], stool, INK, 0.03)
  box(g, x - 0.17, BACK - 0.56, 0.34, 0.36, 0.1, shirt, INK, 0.035)
  oval(g, x, BACK - 0.72, 0.19, 0.18, skin, INK, 0.035)
  g.beginPath()
  g.ellipse(x, BACK - 0.77, 0.195, 0.15, 0, Math.PI, 0)
  paint(g, hair, INK, 0.03)
  oval(g, x - 0.07, BACK - 0.7, 0.02, 0.028, INK)
  oval(g, x + 0.07, BACK - 0.7, 0.02, 0.028, INK)
}

/** Sân cầu lông giữa xóm nhà ống. Vẽ một lần rồi giữ lại. Gốc toạ độ ở chân lưới. */
export function scenery(g: G) {
  const L = -VIEW_W / 2
  const R = VIEW_W / 2
  const sky = g.createLinearGradient(0, -UP, 0, 0)
  sky.addColorStop(0, '#8fd3ee')
  sky.addColorStop(1, '#e6f6ee')
  g.fillStyle = sky
  g.fillRect(L, -UP, VIEW_W, VIEW_H)
  oval(g, 4.3, -4.7, 0.42, 0.42, '#ffd95e')
  g.globalAlpha = 0.85
  for (const [x, y, s] of [[-4.6, -4.75, 1], [-0.9, -4.9, 0.8], [2.4, -4.45, 0.9]]) {
    oval(g, x, y, 0.55 * s, 0.17 * s, '#fff')
    oval(g, x - 0.18 * s, y - 0.13 * s, 0.24 * s, 0.2 * s, '#fff')
    oval(g, x + 0.17 * s, y - 0.1 * s, 0.2 * s, 0.17 * s, '#fff')
  }
  g.globalAlpha = 1
  // dãy nhà
  const rows: [number, number, number, string, string][] = [
    [-6.5, 1.5, 3.1, '#f6d9a0', '#e8b765'], [-5, 1.2, 2.5, '#f3b8a6', '#d98873'], [-3.8, 1.55, 3.4, '#bfe0c5', '#84b893'], [-2.25, 1.25, 2.3, '#fbe8b5', '#e0bd6b'],
    [1.05, 1.3, 2.6, '#c9dcf2', '#8daed3'], [2.35, 1.5, 3.3, '#f8cfb2', '#dd9c6e'], [3.85, 1.25, 2.4, '#d9e7b4', '#a5bf70'], [5.1, 1.5, 3, '#f0c4d2', '#c98aa0'],
  ]
  rows.forEach(([x, w, h, a, b], i) => house(g, x, w, h, a, b, i))
  banana(g, -0.55, BACK, 1.25)
  banana(g, 0.45, BACK, 1.05)
  // làm nhạt phông để cầu trắng và người nổi lên
  g.fillStyle = 'rgba(226,244,246,.5)'
  g.fillRect(L, -UP, VIEW_W, UP)
  // dây đèn và tường thấp
  g.beginPath()
  g.moveTo(L, -4.15)
  g.quadraticCurveTo(-3.2, -3.55, 0, -4.05)
  g.quadraticCurveTo(3.2, -3.55, R, -4.15)
  paint(g, undefined, INK, 0.03)
  for (let i = 0; i < 16; i++) {
    const x = L + 0.4 + (i * (VIEW_W - 0.8)) / 15
    const f = (Math.abs(x) - 3.2) / 3.2
    oval(g, x, -3.74 - f * f * 0.33, 0.08, 0.1, ['#ffd23f', '#f2645a', '#6cc46e', '#5bb0ea'][i % 4], INK, 0.025)
  }
  box(g, L - 0.1, BACK - 0.5, VIEW_W + 0.2, 0.55, 0, '#e9c98f', INK, 0.04)
  for (let x = L + 0.2; x < R; x += 0.9) line(g, [x, BACK - 0.3, x + 0.45, BACK - 0.3], '#d3ac6c', 0.03)
  box(g, L - 0.1, BACK - 0.6, VIEW_W + 0.2, 0.13, 0.02, '#c9553d', INK, 0.035)
  // mặt sân
  g.fillStyle = '#d9a673'
  g.fillRect(L, BACK, VIEW_W, DOWN - BACK)
  line(g, [L, BACK, R, BACK], INK, 0.05)
  for (let i = 0; i < 22; i++) oval(g, L + ((i * 2.713) % VIEW_W), FRONT + 0.16 + ((i * 0.377) % 0.26), 0.05, 0.02, '#c08d5b')
  const skew = 0.16
  poly(g, [-HALF - 0.55 + skew, BACK + 0.04, HALF + 0.55 - skew, BACK + 0.04, HALF + 0.62 + skew, FRONT + 0.1, -HALF - 0.62 - skew, FRONT + 0.1], '#3f9a62', INK, 0.04)
  poly(g, [-HALF + skew * 0.4, BACK + 0.13, HALF - skew * 0.4, BACK + 0.13, HALF + skew * 0.6, FRONT, -HALF - skew * 0.6, FRONT], '#4fb073')
  const w = '#fff'
  line(g, [-HALF + 0.06, BACK + 0.13, HALF - 0.06, BACK + 0.13], w, 0.035)
  line(g, [-HALF - 0.1, FRONT, HALF + 0.1, FRONT], w, 0.055)
  for (const s of [-1, 1]) {
    line(g, [s * (HALF - 0.06), BACK + 0.13, s * (HALF + 0.1), FRONT], w, 0.055)
    line(g, [s * 1.55, BACK + 0.13, s * 1.6, FRONT], w, 0.04)
    line(g, [s * 1.57, 0.02, s * (HALF + 0.02), 0.02], 'rgba(255,255,255,.75)', 0.03)
  }
  // khán giả và mèo
  const people: [number, string, string, string, string][] = [
    [-5.9, SKIN, '#f59e2b', '#40291a', '#e2483d'], [-5.35, '#f3c79a', '#8a5cd1', '#2c1c12', '#2d9cdb'], [-3.3, SKIN, '#e86fb0', '#5a3a22', '#2fa05a'], [-1.75, '#f0c190', '#fff', '#dcdcdc', '#e2483d'],
    [1.7, SKIN, '#2fa05a', '#2c1c12', '#f59e2b'], [2.9, '#f3c79a', '#ffd23f', '#40291a', '#2d9cdb'], [3.45, SKIN, '#e2483d', '#2c1c12', '#e86fb0'], [5.95, '#f0c190', '#6bbf59', '#5a3a22', '#e2483d'],
  ]
  for (const p of people) fan(g, ...p)
  // mèo nằm trên tường
  oval(g, 4.75, BACK - 0.72, 0.3, 0.13, '#8d8a86', INK, 0.03)
  oval(g, 4.5, BACK - 0.82, 0.13, 0.12, '#8d8a86', INK, 0.03)
  poly(g, [4.4, BACK - 0.89, 4.39, BACK - 1.03, 4.49, BACK - 0.93], '#8d8a86', INK, 0.025)
  poly(g, [4.52, BACK - 0.93, 4.61, BACK - 1.03, 4.61, BACK - 0.88], '#8d8a86', INK, 0.025)
  line(g, [4.43, BACK - 0.82, 4.47, BACK - 0.81], INK, 0.02)
  line(g, [4.52, BACK - 0.81, 4.56, BACK - 0.82], INK, 0.02)
}

/** Lưới nhìn chếch: cột sau bên phải, cột trước bên trái. shake: lưới rung khi cầu mắc */
export function net(g: G, shake: number) {
  const bx = 0.1
  const by = BACK + 0.13
  const fx = -0.12
  const fy = FRONT
  const at = (u: number, h: number): [number, number] => {
    const sag = Math.sin(u * Math.PI) * 0.03
    return [bx + (fx - bx) * u + Math.sin(u * Math.PI) * shake * (1 - Math.abs(h - 1.1)), by + (fy - by) * u - (h - sag)]
  }
  line(g, [bx, by, bx, by - NET - 0.04], INK, 0.1)
  line(g, [bx, by, bx, by - NET - 0.04], '#e8e2d4', 0.05)
  const mesh = [...at(0, NET), ...at(0.5, NET), ...at(1, NET), ...at(1, 0.75), ...at(0.5, 0.75), ...at(0, 0.75)]
  poly(g, mesh, 'rgba(255,255,255,.38)')
  g.globalAlpha = 0.75
  for (let i = 0; i <= 5; i++) line(g, [...at(i / 5, NET), ...at(i / 5, 0.75)], '#5a4632', 0.016)
  for (let h = 0.75; h < NET; h += 0.13) line(g, [...at(0, h), ...at(0.5, h), ...at(1, h)], '#5a4632', 0.016)
  g.globalAlpha = 1
  line(g, [...at(0, NET), ...at(0.5, NET), ...at(1, NET)], INK, 0.1)
  line(g, [...at(0, NET), ...at(0.5, NET), ...at(1, NET)], '#fff', 0.06)
  line(g, [fx, fy, fx, fy - NET - 0.05], INK, 0.12)
  line(g, [fx, fy, fx, fy - NET - 0.05], '#fff8e8', 0.065)
}

// ---------------------------------------------------------------- người

export interface Pose {
  face: number // 1 nhìn sang phải, -1 sang trái
  run: number // pha chân, 0 = đứng
  air: boolean
  /** Vung vợt: 0..1, -1 = không vung */
  swing: number
  /** Vung trên đầu hay hất từ dưới lên */
  high: boolean
  hold: boolean // cầm cầu chờ giao
  mood: 'play' | 'win' | 'sad'
  fire: boolean // đầy lực
}

const HAIR = ['#40291a', '#2c1c12', '#6b4226', '#2c1c12']

function racket(g: G, x: number, y: number, ang: number, deep: string, fire: boolean) {
  g.save()
  g.translate(x, y)
  g.rotate(ang)
  line(g, [-0.04, 0, 0.13, 0], INK, 0.095)
  line(g, [-0.04, 0, 0.13, 0], deep, 0.05)
  line(g, [0.13, 0, 0.36, 0], INK, 0.045)
  oval(g, 0.55, 0, 0.21, 0.16, fire ? 'rgba(255,190,60,.6)' : 'rgba(255,255,255,.6)', INK, 0.075)
  for (const d of [-0.1, 0, 0.1]) {
    line(g, [0.55 + d, -0.12, 0.55 + d, 0.12], 'rgba(90,70,50,.55)', 0.012)
    line(g, [0.38, d * 0.8, 0.72, d * 0.8], 'rgba(90,70,50,.55)', 0.012)
  }
  oval(g, 0.55, 0, 0.21, 0.16, undefined, fire ? '#ff8a1f' : deep, 0.035)
  g.restore()
}

const HEAD_Y = -1.13
/** Đầu đứa trẻ có sẵn của từng ghế */
function child(g: G, seat: number, deep: string, p: Pose, pt: number) {
  const hair = HAIR[(seat + (seat >> 2)) % 4]
  const hy = HEAD_Y
  seat %= 4
  if (seat === 1) {
    // đuôi gà
    g.save()
    g.translate(-0.28, hy - 0.12)
    g.rotate(Math.sin(pt / 170 + p.run) * 0.16 + (p.run ? 0.35 : 0))
    oval(g, -0.15, 0.1, 0.12, 0.2, hair, INK, 0.04, 0.5)
    oval(g, 0, 0, 0.06, 0.06, '#ffd23f', INK, 0.03)
    g.restore()
  }
  oval(g, 0, hy, 0.34, 0.33, SKIN, INK, 0.045)
  g.beginPath()
  g.moveTo(0.3, hy - 0.13)
  g.bezierCurveTo(0.24, hy - 0.42, -0.36, hy - 0.46, -0.35, hy + 0.02)
  g.bezierCurveTo(-0.34, hy + 0.17, -0.27, hy + 0.2, -0.22, hy + 0.18)
  g.bezierCurveTo(-0.2, hy + 0.02, -0.14, hy - 0.1, 0.3, hy - 0.13)
  paint(g, hair, INK, 0.04)
  if (seat === 0) {
    // băng đô
    g.beginPath()
    g.moveTo(-0.335, hy - 0.02)
    g.quadraticCurveTo(-0.05, hy - 0.2, 0.315, hy - 0.12)
    paint(g, undefined, INK, 0.115)
    paint(g, undefined, '#fff', 0.065)
  } else if (seat === 2) {
    // nón lá
    poly(g, [-0.46, hy - 0.13, 0.46, hy - 0.13, 0.02, hy - 0.5], '#f3dfa2', INK, 0.04)
    line(g, [-0.24, hy - 0.26, 0.26, hy - 0.26], '#d8bd74', 0.025)
  } else if (seat === 3) {
    // mũ lưỡi trai
    g.beginPath()
    g.ellipse(0, hy - 0.1, 0.35, 0.27, 0, Math.PI, 0)
    g.closePath()
    paint(g, deep, INK, 0.04)
    box(g, 0.2, hy - 0.15, 0.32, 0.085, 0.04, deep, INK, 0.035)
  }
  // mặt
  if (p.mood === 'sad') {
    line(g, [0.03, hy + 0.01, 0.1, hy + 0.04], INK, 0.035)
    line(g, [0.2, hy + 0.04, 0.27, hy + 0.01], INK, 0.035)
  } else {
    const blink = pt % 3400 < 110
    oval(g, 0.06, hy + 0.03, 0.036, blink ? 0.008 : 0.055, INK)
    oval(g, 0.24, hy + 0.03, 0.036, blink ? 0.008 : 0.055, INK)
    if (!blink) {
      oval(g, 0.07, hy + 0.01, 0.013, 0.016, '#fff')
      oval(g, 0.25, hy + 0.01, 0.013, 0.016, '#fff')
    }
  }
  oval(g, -0.03, hy + 0.13, 0.05, 0.032, 'rgba(240,110,90,.5)')
  oval(g, 0.29, hy + 0.12, 0.035, 0.03, 'rgba(240,110,90,.5)')
  g.beginPath()
  if (p.mood === 'sad') g.arc(0.15, hy + 0.21, 0.05, Math.PI * 1.15, Math.PI * 1.85)
  else if (p.mood === 'win' || p.swing >= 0) g.ellipse(0.15, hy + 0.13, 0.055, 0.06, 0, 0, Math.PI * 2)
  else g.arc(0.15, hy + 0.1, 0.055, 0.15 * Math.PI, 0.85 * Math.PI)
  paint(g, p.mood !== 'sad' && (p.mood === 'win' || p.swing >= 0) ? '#a8322a' : undefined, INK, 0.028)
}

/** Một người chơi, gốc ở giữa hai chân */
export function player(g: G, seat: number, team: number, p: Pose, pt: number) {
  const color = TEAM_COLORS[team]
  const deep = TEAM_DEEP[team]
  const look = lookOf(seat)
  const skin = look ? skinOf(look) : SKIN
  g.save()
  g.scale(p.face, 1)
  const step = Math.sin(p.run)
  const bob = p.run ? Math.abs(Math.cos(p.run)) * 0.045 : p.mood === 'win' ? Math.abs(Math.sin(pt / 130)) * 0.16 : Math.sin(pt / 260) * 0.012
  // chân
  const legs: [number, number, number][] = p.air
    ? [[-0.09, -0.3, -0.14], [0.1, 0.1, -0.02]]
    : [[-0.1, -0.1 - step * 0.2, p.run ? -Math.max(0, step) * 0.12 : 0], [0.1, 0.12 + step * 0.2, p.run ? -Math.max(0, -step) * 0.12 : 0]]
  for (const [hx, fx, fy] of legs) {
    line(g, [hx, -0.38, fx, fy - 0.07], INK, 0.17)
    line(g, [hx, -0.38, fx, fy - 0.07], skin, 0.095)
    oval(g, fx + 0.05, fy - 0.05, 0.13, 0.065, '#fff', INK, 0.035)
  }
  g.translate(0, -bob)
  // tay sau
  const back = p.mood === 'win' ? [-0.18, -0.68, -0.34, -1.02] : p.hold ? [0.16, -0.64, 0.36, -0.62] : [-0.16, -0.68, -0.33, -0.52]
  if (!p.hold) {
    line(g, back, INK, 0.14)
    line(g, back, skin, 0.075)
  }
  // quần, áo
  box(g, -0.2, -0.5, 0.4, 0.2, 0.06, deep, INK, 0.04)
  box(g, -0.22, -0.82, 0.44, 0.4, 0.13, color, INK, 0.04)
  line(g, [-0.17, -0.56, 0.17, -0.56], '#fff', 0.045)
  // đầu
  if (look) drawHead(g, look, { x: 0, y: HEAD_Y, r: 0.34, accent: deep, mood: p.mood === 'sad' ? 'sad' : p.mood === 'win' ? 'happy' : p.swing >= 0 ? 'open' : pt % 3400 < 110 ? 'blink' : 'ok', turn: 0.2 })
  else child(g, seat, deep, p, pt)
  if (p.hold) {
    line(g, back, INK, 0.14)
    line(g, back, skin, 0.075)
  }
  // tay cầm vợt: góc tính từ hướng trước mặt, âm là lên trên
  let ang = -0.95 + Math.sin(pt / 260) * 0.05
  let wrist = 0.35
  if (p.mood === 'win') {
    ang = -0.95 + Math.sin(pt / 110) * 0.3
    wrist = 0
  } else if (p.hold) {
    ang = 1.9
    wrist = 0.3
  } else if (p.swing >= 0) {
    const s = p.swing < 0.4 ? 1 - (1 - p.swing / 0.4) ** 2 : 1
    const rest = p.swing > 0.6 ? (p.swing - 0.6) / 0.4 : 0
    ang = p.high ? -2.7 + s * 2.9 : 2.3 - s * 3.2
    wrist = p.high ? -0.5 + s : 0.5 - s
    ang += (-0.95 - ang) * rest
    wrist += (0.35 - wrist) * rest
    if (p.swing < 0.55) {
      // vệt vung vợt
      g.beginPath()
      if (p.high) g.arc(0.08, -0.74, 0.88, -2.5, ang, false)
      else g.arc(0.08, -0.74, 0.88, 2.1, ang, true)
      g.globalAlpha = 0.65 * (1 - p.swing / 0.55)
      g.strokeStyle = p.fire ? '#ffb02e' : '#fff'
      g.lineWidth = 0.24
      g.stroke()
      g.globalAlpha = 1
    }
  }
  const hx = 0.08 + Math.cos(ang) * 0.34
  const hyy = -0.74 + Math.sin(ang) * 0.34
  racket(g, hx, hyy, ang + wrist * 0.6, deep, p.fire)
  line(g, [0.1, -0.74, hx, hyy], INK, 0.15)
  line(g, [0.1, -0.74, hx, hyy], skin, 0.08)
  g.restore()
}

/** Quả cầu lông, gốc ở đầu cầu, ang là hướng bay */
export function shuttle(g: G, ang: number, hot: boolean) {
  g.save()
  g.rotate(ang)
  poly(g, [-0.03, -0.065, -0.3, -0.16, -0.34, -0.06, -0.3, 0, -0.34, 0.06, -0.3, 0.16, -0.03, 0.065], '#fff', INK, 0.035)
  for (const y of [-0.08, 0, 0.08]) line(g, [-0.05, y * 0.5, -0.27, y], '#b9ad98', 0.014)
  line(g, [-0.16, -0.1, -0.16, 0.1], hot ? '#ff7a1a' : '#3fae5f', 0.03)
  oval(g, 0, 0, 0.075, 0.08, hot ? '#ff9a2e' : '#f4e3bd', INK, 0.035)
  g.restore()
}

export function shade(g: G, x: number, r: number) {
  oval(g, x, 0.03, r, r * 0.28, 'rgba(30,50,30,.28)')
}

/** Vòng báo chỗ cầu sẽ rơi */
export function mark(g: G, x: number, color: string, pt: number) {
  const s = 1 + Math.sin(pt / 120) * 0.1
  oval(g, x, 0.03, 0.25 * s, 0.085 * s, 'rgba(255,255,255,.35)', '#fff', 0.07)
  oval(g, x, 0.03, 0.25 * s, 0.085 * s, undefined, color, 0.035)
}

/** Mũi tên chỉ cầu đang bay cao khỏi khung */
export function skyArrow(g: G, x: number) {
  poly(g, [x - 0.17, -UP + 0.62, x + 0.17, -UP + 0.62, x, -UP + 0.36], '#fff', INK, 0.04)
}

export function tag(g: G, text: string, color: string, y: number) {
  g.font = '800 0.24px ' + FONT
  const w = g.measureText(text).width + 0.26
  box(g, -w / 2, y - 0.17, w, 0.34, 0.17, color, INK, 0.04)
  g.fillStyle = '#fff'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, 0, y + 0.012)
}

/** Bong bóng cảm xúc trên đầu */
export function bubble(g: G, text: string, y: number, p: number) {
  const s = p < 0.12 ? p / 0.12 : p > 0.85 ? (1 - p) / 0.15 : 1
  g.save()
  g.translate(0, y)
  g.scale(s, s)
  poly(g, [-0.09, 0.24, 0.09, 0.24, 0, 0.4], '#fff', INK, 0.035)
  oval(g, 0, 0, 0.3, 0.27, '#fff', INK, 0.04)
  g.font = '0.34px ' + FONT
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = INK
  g.fillText(text, 0, 0.025)
  g.restore()
}
export function thrown(g: G, flower: boolean, spin: number) {
  g.save()
  g.rotate(spin)
  if (flower) {
    line(g, [0, 0.05, 0.05, 0.28], '#3f8f3f', 0.05)
    for (let i = 0; i < 5; i++) oval(g, Math.cos(i * 1.257) * 0.08, Math.sin(i * 1.257) * 0.08, 0.075, 0.075, '#f2647f', INK, 0.02)
    oval(g, 0, 0, 0.05, 0.05, '#ffd23f')
  } else {
    oval(g, 0, 0, 0.15, 0.135, '#e23b2e', INK, 0.035)
    poly(g, [-0.07, -0.12, 0.07, -0.12, 0, -0.05], '#4f9e45', INK, 0.02)
  }
  g.restore()
}
/** Cà chua dính trên người, p từ 0 tới 1 thì trôi hết */
export function splat(g: G, p: number) {
  g.globalAlpha = Math.min(1, (1 - p) * 3)
  for (const [x, y, r] of [[0.03, -1.1, 0.19], [-0.15, -1.0, 0.09], [0.2, -0.98, 0.08], [0.12, -1.28, 0.08], [-0.1, -1.24, 0.06]]) oval(g, x, y + p * 0.2, r, r * 0.9, '#e23b2e', '#9c2018', 0.02)
  line(g, [0.05, -1.0, 0.05, -0.86 + p * 0.3], '#e23b2e', 0.07)
  g.globalAlpha = 1
}

/** Tia bắn ra chỗ vợt chạm cầu */
export function spark(g: G, p: number, hot: boolean) {
  g.globalAlpha = 1 - p
  const n = hot ? 10 : 7
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.4
    const r = 0.16 + p * (hot ? 0.6 : 0.34)
    line(g, [Math.cos(a) * r, Math.sin(a) * r, Math.cos(a) * (r + 0.14 * (1 - p)), Math.sin(a) * (r + 0.14 * (1 - p))], hot ? '#ff8a1f' : '#fff', 0.07)
  }
  g.globalAlpha = 1
}

export function floatText(g: G, text: string, color: string, p: number) {
  g.globalAlpha = Math.min(1, (1 - p) * 2.5)
  g.font = '800 0.4px ' + FONT
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineJoin = 'round'
  g.strokeStyle = '#fff'
  g.lineWidth = 0.13
  g.strokeText(text, 0, -0.35 - p * 0.5)
  g.fillStyle = color
  g.fillText(text, 0, -0.35 - p * 0.5)
  g.globalAlpha = 1
}
