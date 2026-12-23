// Khối dựng bàn cờ Tỉ Phú 3D: địa danh, nhà, quân cờ. Mỗi hình gộp thành một lưới tô màu theo đỉnh, không phải tải ảnh nào.
// Mỗi hình vẽ trong khung ngang 1, cao tới khoảng 1; chỗ đặt lên bàn mới thu nhỏ.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { addFace, addHead } from '../../look/head3d'
import { Kit, type V3 } from '../../look/kit3d'
import { lookOf } from '../../look/look'
import { SEAT_COLORS, SEAT_DARK } from './Art'

const HALF = Math.PI / 2
type Opt = { rot?: V3; size?: V3 | number; ink?: number }

/** Bộ đồ xếp hình với viền mực mảnh cho hợp cỡ ô */
class Set3 {
  kit = new Kit()
  private ink: number
  constructor(scale: number, ink = 0.007) {
    this.kit.base = new THREE.Matrix4().makeScale(scale, scale, scale)
    this.ink = ink
  }
  put(g: THREE.BufferGeometry, c: string, at: V3, o: Opt = {}) {
    this.kit.add(g, c, { at, ink: this.ink, ...o })
    return this
  }
  box(c: string, at: V3, size: V3, o: Opt = {}) {
    return this.put(new THREE.BoxGeometry(...size), c, at, o)
  }
  ball(c: string, at: V3, size: V3 | number, o: Opt = {}) {
    return this.put(new THREE.SphereGeometry(1, 18, 12), c, at, { size, ...o })
  }
  cyl(c: string, at: V3, top: number, bottom: number, h: number, o: Opt = {}) {
    return this.put(new THREE.CylinderGeometry(top, bottom, h, 20), c, at, o)
  }
  cone(c: string, at: V3, r: number, h: number, sides = 20, o: Opt = {}) {
    return this.put(new THREE.ConeGeometry(r, h, sides), c, at, sides === 4 ? { rot: [0, Math.PI / 4, 0], ...o } : o)
  }
  ring(c: string, at: V3, r: number, w: number, o: Opt & { arc?: number } = {}) {
    const { arc = Math.PI * 2, ...rest } = o
    return this.put(new THREE.TorusGeometry(r, w, 8, 28, arc), c, at, rest)
  }
}
type Draw = (s: Set3) => void

// ---------------------------------------------------------------- hình ghép lại nhiều lần

const tree = (s: Set3, x: number, z: number, h: number, c = '#3f9a55') => s.cyl('#8a5a2b', [x, h * 0.15, z], 0.04, 0.05, h * 0.3).cone(c, [x, h * 0.5, z], 0.19 * h + 0.05, h * 0.5, 12).cone(c, [x, h * 0.78, z], 0.14 * h + 0.03, h * 0.44, 12)
const palm = (s: Set3, x: number, z: number, h: number) => {
  s.cyl('#a8743a', [x, h / 2, z], 0.03, 0.05, h, { rot: [0, 0, -0.08] })
  for (let i = 0; i < 6; i++) s.ball('#3fa35a', [x + Math.cos(i * 1.05) * 0.16, h, z + Math.sin(i * 1.05) * 0.16], [0.19, 0.03, 0.06], { rot: [0, -i * 1.05, -0.35] })
}
const water = (s: Set3) => s.cyl('#6ec6e8', [0, 0.02, 0], 0.5, 0.5, 0.04, { ink: 0 })
const boat = (s: Set3, c: string, y = 0.1) => s.ball(c, [0, y, 0], [0.42, 0.13, 0.17]).ball('#5a3a1f', [0, y + 0.07, 0], [0.34, 0.07, 0.12], { ink: 0 })
const bowl = (s: Set3, soup: string, tops: string[]) => {
  s.cyl('#f7f2e6', [0, 0.18, 0], 0.42, 0.22, 0.32).cyl('#3f7fc4', [0, 0.27, 0], 0.4, 0.37, 0.05, { ink: 0 }).cyl(soup, [0, 0.34, 0], 0.38, 0.38, 0.03, { ink: 0 })
  tops.forEach((c, i) => s.ball(c, [Math.cos(i * 2.1) * 0.18, 0.38, Math.sin(i * 2.1) * 0.18], [0.13, 0.05, 0.1]))
  s.box('#b9763a', [0.18, 0.55, -0.12], [0.03, 0.62, 0.03], { rot: [0.5, 0, -0.5] }).box('#b9763a', [0.26, 0.55, -0.08], [0.03, 0.62, 0.03], { rot: [0.5, 0, -0.5] })
}
const cup = (s: Set3, body: string, fill: string, straw: string) => s.cyl(body, [0, 0.34, 0], 0.27, 0.2, 0.6).cyl(fill, [0, 0.62, 0], 0.25, 0.25, 0.06, { ink: 0 }).cyl(straw, [0.08, 0.78, 0], 0.025, 0.025, 0.45, { rot: [0, 0, -0.25] })
const roof = (s: Set3, c: string, y: number, w: number, d: number, h: number) => s.put(new THREE.CylinderGeometry(0.3, 0.72, 1, 4), c, [0, y + h / 2, 0], { rot: [0, Math.PI / 4, 0], size: [w, h, d] })
const pagoda = (s: Set3, wall: string, tile: string, floors: number, post = '#b9372b') => {
  let y = 0.06
  s.box('#d9cbb0', [0, 0.03, 0], [0.86, 0.06, 0.7])
  for (let i = 0; i < floors; i++) {
    const w = 0.62 - i * 0.16
    s.box(wall, [0, y + 0.11, 0], [w, 0.22, w * 0.8])
    for (const x of [-1, 1]) s.box(post, [x * w * 0.42, y + 0.11, w * 0.42], [0.05, 0.22, 0.05], { ink: 0 })
    roof(s, tile, y + 0.22, w * 1.5, w * 1.25, 0.14)
    y += 0.34
  }
  s.ball('#ffd54a', [0, y + 0.03, 0], 0.05)
}
const tower = (s: Set3, x: number, z: number, w: number, h: number, c: string) => {
  s.box(c, [x, h / 2, z], [w, h, w])
  for (let r = 0; r < Math.floor(h / 0.17) - 1; r++) s.box('#fff1b8', [x, 0.16 + r * 0.17, z + w / 2 + 0.004], [w * 0.7, 0.07, 0.01], { ink: 0 })
}
const clock = (s: Set3, y: number, z: number, r: number) => s.cyl('#fffaf0', [0, y, z], r, r, 0.03, { rot: [HALF, 0, 0] }).box('#3a2412', [0, y + r * 0.3, z + 0.02], [0.02, r * 0.6, 0.01], { ink: 0 }).box('#3a2412', [r * 0.25, y, z + 0.02], [r * 0.5, 0.02, 0.01], { ink: 0 })
const planet = (c: string, spots: string, extra?: Draw): Draw => (s) => {
  s.ball(c, [0, 0.45, 0], 0.38)
  for (const [x, y, z, r] of [[0.16, 0.6, 0.28, 0.09], [-0.18, 0.42, 0.31, 0.11], [0.1, 0.27, 0.31, 0.07]]) s.ball(spots, [x, y, z], [r, r * 0.8, 0.05], { ink: 0 })
  extra?.(s)
}
const bands = (c: string, tones: string[], extra?: Draw): Draw => (s) => {
  s.ball(c, [0, 0.45, 0], 0.38)
  tones.forEach((t, i) => {
    const y = 0.18 - i * 0.17
    s.ring(t, [0, 0.45 + y, 0], Math.sqrt(0.385 ** 2 - y * y) - 0.02, 0.035, { rot: [HALF, 0, 0], ink: 0 })
  })
  extra?.(s)
}
const starShape = (r: number) => {
  const shape = new THREE.Shape()
  for (let i = 0; i < 10; i++) {
    const [a, q] = [HALF + (i * Math.PI) / 5, i % 2 ? r * 0.48 : r]
    if (i) shape.lineTo(Math.cos(a) * q, Math.sin(a) * q)
    else shape.moveTo(0, r)
  }
  return new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false })
}
const market: Draw = (s) => {
  s.box('#f2cf7c', [0, 0.17, 0], [0.92, 0.34, 0.5])
  roof(s, '#c9603f', 0.34, 1, 0.6, 0.12)
  s.box('#f7dd9b', [0, 0.42, 0.14], [0.26, 0.84, 0.26])
  roof(s, '#c9603f', 0.84, 0.34, 0.34, 0.14)
  clock(s, 0.66, 0.28, 0.09)
  s.box('#7a4a22', [0, 0.14, 0.275], [0.14, 0.24, 0.02], { ink: 0 })
}

// ---------------------------------------------------------------- hình trên từng ô, tra theo tên

const MODELS: Record<string, Draw> = {
  // ô đặc biệt, bản đồ nào cũng có
  'Xuất Phát': (s) => {
    for (const x of [-0.36, 0.36]) s.cyl('#d23a2e', [x, 0.33, 0], 0.06, 0.07, 0.66)
    s.box('#ffcf45', [0, 0.6, 0], [0.86, 0.16, 0.08])
    roof(s, '#d23a2e', 0.68, 1.05, 0.34, 0.16)
  },
  'Lật Thẻ': (s) => {
    s.box('#fffaf0', [-0.1, 0.36, -0.06], [0.42, 0.6, 0.05], { rot: [-0.25, 0, 0.18] }).box('#e2483d', [0.12, 0.36, 0.06], [0.42, 0.6, 0.05], { rot: [-0.25, 0, -0.16] })
    s.ring('#ffe08a', [0.13, 0.43, 0.1], 0.08, 0.026, { rot: [-0.25, 0, -1.1], arc: 4, ink: 0 }).ball('#ffe08a', [0.1, 0.22, 0.17], 0.03, { ink: 0 })
  },
  'Kẹt Xe': (s) => {
    s.cyl('#4b5058', [0, 0.2, 0], 0.045, 0.06, 0.4).box('#2f3339', [0, 0.65, 0], [0.26, 0.6, 0.18])
    for (const [i, c] of ['#ff5a4d', '#ffcb3d', '#4fd07a'].entries()) s.ball(c, [0, 0.84 - i * 0.18, 0.09], [0.075, 0.075, 0.04], { ink: 0 })
  },
  'Hũ Lì Xì': (s) => {
    s.ball('#d8372b', [0, 0.32, 0], [0.38, 0.32, 0.38]).cyl('#d8372b', [0, 0.62, 0], 0.24, 0.2, 0.1).ring('#ffcf45', [0, 0.66, 0], 0.23, 0.035, { rot: [HALF, 0, 0] })
    for (const [x, z] of [[-0.1, 0], [0.1, 0.04], [0, -0.09]]) s.ball('#ffd54a', [x, 0.7, z], [0.11, 0.08, 0.1])
    s.box('#ffcf45', [0, 0.34, 0.36], [0.17, 0.17, 0.05], { rot: [0, 0, Math.PI / 4] })
  },
  'Bến Xe': (s) => {
    s.box('#2fa05a', [0, 0.2, 0], [0.86, 0.22, 0.38]).box('#fffaf0', [0, 0.42, 0], [0.84, 0.24, 0.36]).box('#6cc3e6', [0, 0.43, 0], [0.76, 0.14, 0.375], { ink: 0 })
    for (const x of [-0.26, 0.26]) for (const z of [-0.17, 0.17]) s.cyl('#33302e', [x, 0.09, z], 0.09, 0.09, 0.08, { rot: [HALF, 0, 0] })
  },
  'Đóng Thuế': (s) => {
    s.ball('#c99a5b', [0, 0.28, 0], [0.34, 0.28, 0.3]).cone('#c99a5b', [0, 0.6, 0], 0.17, 0.24, 14, { rot: [Math.PI, 0, 0] }).ring('#7a4a22', [0, 0.53, 0], 0.12, 0.03, { rot: [HALF, 0, 0] })
    for (let i = 0; i < 3; i++) s.cyl('#ffd54a', [0.36, 0.04 + i * 0.07, 0.16], 0.13, 0.13, 0.06)
  },
  // Xuyên Việt
  'Cà Mau': (s) => {
    water(s)
    palm(s, -0.2, -0.1, 0.62)
    palm(s, 0.22, 0.05, 0.46)
  },
  'Cần Thơ': (s) => {
    water(s)
    boat(s, '#a8652e', 0.13)
    for (const [i, c] of ['#ffb52e', '#e2483d', '#6cc46e', '#ffd54a'].entries()) s.ball(c, [-0.18 + i * 0.12, 0.27, (i % 2) * 0.06], 0.08)
  },
  'Gánh Chè': (s) => {
    cup(s, '#f3d3e4', '#8a4b8f', '#3fa35a')
    s.cyl('#b7d76b', [0, 0.45, 0], 0.255, 0.24, 0.13, { ink: 0 }).cyl('#d8574a', [0, 0.26, 0], 0.235, 0.22, 0.13, { ink: 0 })
  },
  'Vũng Tàu': (s) => {
    s.cyl('#e9d9ae', [0, 0.04, 0], 0.36, 0.42, 0.08).cyl('#ffffff', [0, 0.38, 0], 0.13, 0.19, 0.62)
    for (const y of [0.22, 0.46]) s.cyl('#e2483d', [0, y, 0], 0.17 - y * 0.05, 0.18 - y * 0.05, 0.11, { ink: 0 })
    s.cyl('#ffe37a', [0, 0.75, 0], 0.1, 0.1, 0.13).cone('#e2483d', [0, 0.89, 0], 0.16, 0.15)
  },
  'Phan Thiết': (s) => s.ball('#f0c878', [-0.08, 0, 0], [0.42, 0.4, 0.3]).ball('#e0ae58', [0.24, 0, 0.08], [0.26, 0.22, 0.24]).ball('#ff9d3d', [0.22, 0.56, -0.12], 0.12),
  Pleiku: (s) => {
    for (const x of [-0.24, 0.24]) s.box('#6b4423', [x, 0.1, 0], [0.06, 0.2, 0.3])
    s.box('#a8743a', [0, 0.26, 0], [0.66, 0.16, 0.34])
    s.put(new THREE.CylinderGeometry(0.02, 0.5, 0.62, 4), '#d9a441', [0, 0.64, 0], { rot: [0, Math.PI / 4, 0], size: [1.05, 1, 0.55] })
  },
  'Đà Lạt': (s) => {
    tree(s, 0, -0.08, 0.95)
    tree(s, -0.27, 0.08, 0.66, '#4fae68')
    tree(s, 0.27, 0.1, 0.72, '#4fae68')
  },
  'Bánh Mì': (s) => {
    s.ball('#d9913f', [0, 0.2, 0], [0.48, 0.18, 0.22]).ball('#5fb35a', [0, 0.28, 0.02], [0.4, 0.07, 0.19]).ball('#e2574a', [0.1, 0.31, 0.04], [0.24, 0.06, 0.15]).ball('#e5a552', [0, 0.38, -0.03], [0.46, 0.13, 0.19])
  },
  'Quy Nhơn': (s) => {
    s.box('#a8552f', [0, 0.06, 0], [0.62, 0.12, 0.56]).box('#c56a3d', [0, 0.32, 0], [0.42, 0.42, 0.38]).box('#6b2f17', [0, 0.25, 0.195], [0.13, 0.28, 0.02], { ink: 0 })
    s.box('#b45d34', [0, 0.6, 0], [0.32, 0.18, 0.3]).box('#c56a3d', [0, 0.75, 0], [0.22, 0.14, 0.2]).cone('#a8552f', [0, 0.9, 0], 0.13, 0.18, 4)
  },
  'Nha Trang': (s) => {
    water(s)
    s.ball('#ff9a3d', [0, 0.38, 0], [0.32, 0.2, 0.12]).cone('#ff7d2e', [-0.38, 0.38, 0], 0.17, 0.2, 4, { rot: [0, 0, -HALF], size: [1, 1, 0.4] }).ring('#ffffff', [0.06, 0.38, 0], 0.16, 0.03, { rot: [0, HALF, 0], size: [0.72, 1.22, 1], ink: 0 })
    s.ball('#2a1a0e', [0.2, 0.42, 0.1], 0.03, { ink: 0 })
  },
  'Đà Nẵng': (s) => {
    s.box('#8d99a6', [0, 0.16, 0], [1, 0.07, 0.24])
    for (const x of [-0.3, 0.3]) s.box('#aab4bf', [x, 0.07, 0], [0.08, 0.14, 0.2])
    s.ring('#f5b82e', [-0.24, 0.2, 0], 0.2, 0.055, { arc: Math.PI }).ring('#f5b82e', [0.16, 0.2, 0], 0.2, 0.055, { arc: Math.PI }).ball('#f5b82e', [0.42, 0.34, 0], [0.13, 0.1, 0.1]).cone('#ff6a3d', [0.58, 0.34, 0], 0.06, 0.16, 8, { rot: [0, 0, -HALF] })
  },
  'Hội An': (s) => {
    for (const x of [-0.4, 0.4]) s.cyl('#7a4a22', [x, 0.42, 0], 0.03, 0.035, 0.84)
    s.box('#7a4a22', [0, 0.84, 0], [0.92, 0.05, 0.06])
    for (const [i, c] of ['#e2483d', '#ffb52e', '#8a5cd1'].entries()) s.ball(c, [-0.24 + i * 0.24, 0.6 - (i % 2) * 0.12, 0], [0.12, 0.13, 0.12]).box('#ffd54a', [-0.24 + i * 0.24, 0.42 - (i % 2) * 0.12, 0], [0.03, 0.1, 0.03], { ink: 0 })
  },
  'Gánh Phở': (s) => bowl(s, '#d9a35b', ['#fff6e0', '#a5522f', '#6cc46e']),
  'Phong Nha': (s) => s.ball('#8b9a8e', [0, 0.05, 0], [0.48, 0.6, 0.36]).ball('#6fae6a', [0.02, 0.44, -0.06], [0.34, 0.22, 0.26]).ball('#26323a', [0, 0.1, 0.27], [0.22, 0.27, 0.14], { ink: 0 }).box('#5cb8dc', [0, 0.02, 0.36], [0.3, 0.03, 0.28], { ink: 0 }),
  Huế: (s) => pagoda(s, '#e8c069', '#c2502f', 2),
  'Ninh Bình': (s) => {
    water(s)
    for (const [x, z, h, c] of [[-0.24, 0, 0.62, '#5f9e62'], [0.06, -0.12, 0.86, '#4d8c55'], [0.3, 0.06, 0.5, '#6cae6b']] as const) s.ball(c, [x, 0.02, z], [0.17, h, 0.17])
  },
  'Hạ Long': (s) => {
    water(s)
    boat(s, '#8a4b22', 0.13)
    s.cyl('#5a3a1f', [0, 0.5, 0], 0.02, 0.025, 0.66)
    for (const [x, h] of [[-0.16, 0.42], [0.14, 0.5]]) s.box('#e0803a', [x, 0.52, 0], [0.24, h, 0.025], { rot: [0, 0.35, 0] })
  },
  'Sa Pa': (s) => s.cone('#6b9c74', [-0.04, 0.42, 0], 0.46, 0.84, 7).cone('#ffffff', [-0.04, 0.72, 0], 0.175, 0.3, 7).cone('#84b683', [0.28, 0.2, 0.16], 0.24, 0.4, 7),
  'Hà Nội': (s) => pagoda(s, '#e4d6bd', '#a8432f', 3),
  // Sài Gòn
  'Bình Tây': market,
  'Bến Thành': market,
  'Chùa Bà': (s) => pagoda(s, '#e2574a', '#3f8f6b', 2, '#ffcf45'),
  'Thị Nghè': (s) => {
    water(s)
    boat(s, '#8f5a2c', 0.13)
    s.put(new THREE.CylinderGeometry(0.17, 0.17, 0.42, 16, 1, false, 0, Math.PI), '#d9b56b', [0, 0.2, 0], { rot: [0, 0, HALF] })
  },
  'Bình Quới': (s) => {
    palm(s, -0.18, 0, 0.8)
    s.box('#f0dcae', [0.2, 0.14, 0.06], [0.34, 0.28, 0.3]).cone('#cf9f45', [0.2, 0.42, 0.06], 0.32, 0.3, 4)
  },
  'Cơm Tấm': (s) => {
    s.cyl('#f7f2e6', [0, 0.05, 0], 0.48, 0.36, 0.08).ball('#ffffff', [-0.1, 0.1, 0], [0.24, 0.2, 0.22]).box('#a5522f', [0.2, 0.15, 0.04], [0.24, 0.09, 0.3], { rot: [0, 0.4, 0] }).ball('#fff8e6', [-0.06, 0.29, 0.1], [0.14, 0.03, 0.12]).ball('#ffb52e', [-0.06, 0.32, 0.1], 0.055, { ink: 0 })
  },
  'Bùi Viện': (s) => {
    s.ball('#e0803a', [0, 0.24, 0], [0.25, 0.23, 0.08]).ball('#e0803a', [0, 0.46, 0], [0.18, 0.16, 0.08]).ball('#3a2412', [0, 0.36, 0.07], [0.07, 0.07, 0.02], { ink: 0 }).box('#6b4423', [0, 0.76, 0], [0.07, 0.46, 0.05]).box('#3a2412', [0, 0.98, 0], [0.12, 0.12, 0.05])
  },
  'Hồ Con Rùa': (s) => {
    water(s)
    s.ball('#4f9a56', [0, 0.17, 0], [0.32, 0.24, 0.27]).ball('#8fc46f', [0.36, 0.2, 0.06], 0.11).ball('#2a1a0e', [0.42, 0.24, 0.13], 0.02, { ink: 0 })
    for (const x of [-0.2, 0.2]) for (const z of [-0.2, 0.2]) s.ball('#8fc46f', [x, 0.07, z], [0.1, 0.06, 0.08])
  },
  'Sở Thú': (s) => {
    s.ball('#9aa7b5', [-0.08, 0.38, 0], [0.32, 0.25, 0.23]).ball('#9aa7b5', [0.28, 0.5, 0], 0.18)
    for (const z of [-1, 1]) s.ball('#b8c3cf', [0.22, 0.52, z * 0.2], [0.13, 0.17, 0.03])
    for (const x of [-0.26, 0.08]) for (const z of [-0.12, 0.12]) s.cyl('#8794a3', [x, 0.12, z], 0.07, 0.07, 0.24)
    s.ring('#9aa7b5', [0.44, 0.38, 0], 0.13, 0.04, { rot: [0, 0, 2.2], arc: 2.6 }).ball('#2a1a0e', [0.38, 0.56, 0.12], 0.022, { ink: 0 })
  },
  'Đầm Sen': (s) => {
    for (const x of [-1, 1]) s.box('#7b8794', [x * 0.14, 0.26, 0], [0.05, 0.56, 0.05], { rot: [0, 0, x * 0.5] })
    s.ring('#e86fb0', [0, 0.52, 0], 0.36, 0.03)
    for (let i = 0; i < 8; i++) {
      const [x, y] = [Math.cos(i * 0.785) * 0.36, Math.sin(i * 0.785) * 0.36]
      if (i < 4) s.box('#f0a9cf', [0, 0.52, 0], [0.7, 0.02, 0.02], { rot: [0, 0, i * 0.785], ink: 0 })
      s.ball(['#ffcf45', '#5cb8dc', '#6cc46e', '#e2574a'][i % 4], [x, 0.52 + y, 0], 0.07)
    }
  },
  'Đường Sách': (s) => {
    for (const [i, c] of ['#e2574a', '#3f7fc4', '#ffcf45', '#4fae68'].entries()) s.box(c, [(i % 2) * 0.06 - 0.03, 0.09 + i * 0.16, 0], [0.62, 0.14, 0.44], { rot: [0, (i % 2) * 0.35 - 0.15, 0] }).box('#fffaf0', [(i % 2) * 0.06 - 0.03, 0.09 + i * 0.16, 0.012], [0.58, 0.09, 0.44], { rot: [0, (i % 2) * 0.35 - 0.15, 0], ink: 0 })
  },
  'Bưu Điện': (s) => {
    s.box('#f5cf73', [0, 0.24, 0], [0.92, 0.48, 0.42]).box('#fbe3a4', [0, 0.32, 0.05], [0.34, 0.64, 0.42])
    roof(s, '#5f8f84', 0.48, 0.98, 0.5, 0.1)
    s.box('#6b4423', [0, 0.14, 0.27], [0.15, 0.26, 0.02], { ink: 0 })
    clock(s, 0.5, 0.27, 0.09)
    for (const x of [-0.32, 0.32]) s.box('#6b8fa6', [x, 0.24, 0.215], [0.13, 0.22, 0.02], { ink: 0 })
  },
  'Nhà Hát': (s) => {
    s.box('#f3e3c4', [0, 0.05, 0], [0.92, 0.1, 0.6]).box('#f7ecd4', [0, 0.32, -0.05], [0.8, 0.46, 0.4])
    for (const x of [-0.27, -0.09, 0.09, 0.27]) s.cyl('#fffaf0', [x, 0.3, 0.2], 0.04, 0.045, 0.42)
    s.put(new THREE.CylinderGeometry(0.4, 0.4, 0.46, 20, 1, false, -HALF, Math.PI), '#d97b5a', [0, 0.53, -0.02], { rot: [-HALF, 0, 0], size: [1, 1, 0.6] })
  },
  'Cà Phê': (s) => {
    s.cyl('#fffaf0', [0, 0.05, 0], 0.42, 0.34, 0.06).cyl('#ffffff', [0, 0.27, 0], 0.27, 0.19, 0.38).cyl('#6b3f22', [0, 0.45, 0], 0.245, 0.245, 0.03, { ink: 0 }).ring('#ffffff', [0.29, 0.28, 0], 0.11, 0.035)
  },
  'Bạch Đằng': (s) => {
    water(s)
    s.ball('#ffffff', [0, 0.13, 0], [0.46, 0.14, 0.19]).box('#3f7fc4', [0, 0.14, 0], [0.7, 0.05, 0.39], { ink: 0 }).box('#6cc3e6', [-0.04, 0.32, 0], [0.42, 0.18, 0.26]).box('#ffffff', [-0.04, 0.44, 0], [0.52, 0.06, 0.34])
  },
  'Cầu Ba Son': (s) => {
    water(s)
    s.box('#aab4bf', [0, 0.18, 0], [1, 0.06, 0.24]).box('#ffffff', [-0.08, 0.5, 0], [0.08, 0.9, 0.08], { rot: [0, 0, -0.22] })
    for (let i = 1; i < 6; i++) {
      const [x, y] = [0.02 + i * 0.09, 0.9 - i * 0.02]
      s.box('#f2f5f8', [(0.02 + x) / 2, (0.21 + y) / 2, 0], [0.012, Math.hypot(x - 0.02, y - 0.21), 0.012], { rot: [0, 0, Math.atan2(x - 0.02, y - 0.21)], ink: 0 })
    }
  },
  'Thủ Thiêm': (s) => {
    tower(s, -0.26, 0, 0.26, 0.6, '#8fb7d9')
    tower(s, 0.04, -0.06, 0.28, 0.95, '#6f9fc8')
    tower(s, 0.33, 0.06, 0.24, 0.48, '#a9c8e2')
  },
  'Nam Sài Gòn': (s) => {
    tower(s, -0.18, 0, 0.3, 0.88, '#f0b078')
    tower(s, 0.2, 0, 0.3, 0.72, '#e69a86')
  },
  'Hủ Tiếu': (s) => bowl(s, '#efcf8f', ['#ff8f6b', '#fff6e0', '#6cc46e']),
  // Vũ Trụ
  'Sao Thủy': planet('#a7a4a0', '#85817c'),
  'Sao Kim': bands('#f0c263', ['#e0a848', '#f7d98f', '#e0a848']),
  'Mặt Trăng': planet('#e9e6da', '#c6c2b4'),
  'Trái Đất': planet('#3f93d9', '#5cb865'),
  'Sao Hỏa': planet('#d9623f', '#b04a2c'),
  'Đồi Cát': (s) => {
    s.ball('#d98a52', [0, 0, 0], [0.48, 0.24, 0.36]).cyl('#5fae62', [0, 0.5, 0], 0.08, 0.09, 0.56).ball('#5fae62', [0, 0.78, 0], 0.08)
    for (const x of [-1, 1]) s.box('#5fae62', [x * 0.14, 0.48 + x * 0.06, 0], [0.16, 0.08, 0.08]).cyl('#5fae62', [x * 0.22, 0.58 + x * 0.06, 0], 0.045, 0.045, 0.24)
  },
  'Sao Mộc': bands('#e5b483', ['#b97a4c', '#f3d7b0', '#b97a4c', '#c98f62']),
  'Sao Thổ': bands('#ecc98a', ['#d5a763', '#d5a763'], (s) => s.put(new THREE.RingGeometry(0.46, 0.62, 40).rotateX(-HALF), '#c9a36a', [0, 0.45, 0], { rot: [0.3, 0, 0.12], ink: 0 }).put(new THREE.RingGeometry(0.46, 0.62, 40).rotateX(HALF), '#c9a36a', [0, 0.45, 0], { rot: [0.3, 0, 0.12], ink: 0 })),
  'Thiên Vương': bands('#a5e0e6', ['#8cd0d9'], (s) => s.ring('#e6fbff', [0, 0.45, 0], 0.5, 0.018, { rot: [0.3, 0.9, 0], ink: 0 })),
  'Hải Vương': bands('#4a6fd9', ['#6f90ea', '#3a5bc0']),
  'Diêm Vương': planet('#d9c4a8', '#f7ecdc'),
  'Sao Chổi': (s) => {
    s.ball('#dff4ff', [0.22, 0.6, 0], 0.2).cone('#7fd0f5', [-0.12, 0.38, 0], 0.17, 0.62, 14, { rot: [0, 0, 2.16], ink: 0 })
  },
  'Bắc Đẩu': (s) => s.put(starShape(0.44), '#ffd54a', [0, 0.46, -0.06], { rot: [-0.25, 0, 0] }),
  'Thần Nông': (s) => {
    s.ball('#d9623f', [0.1, 0.16, 0], [0.24, 0.12, 0.15])
    for (const [x, y, r] of [[-0.18, 0.2, 0.1], [-0.32, 0.36, 0.085], [-0.32, 0.54, 0.075], [-0.2, 0.68, 0.065]]) s.ball('#d9623f', [x, y, 0], r)
    s.cone('#8a2f1c', [-0.08, 0.7, 0], 0.05, 0.16, 8, { rot: [0, 0, -2] })
    for (const z of [-1, 1]) s.ball('#d9623f', [0.4, 0.16, z * 0.16], [0.12, 0.06, 0.07])
  },
  'Ngân Hà': (s) => {
    for (let a = 0; a < 2; a++) for (let i = 0; i < 9; i++) s.ball(i % 2 ? '#b79bff' : '#7fb6ff', [Math.cos(a * Math.PI + i * 0.42) * (0.1 + i * 0.045), 0.42, Math.sin(a * Math.PI + i * 0.42) * (0.1 + i * 0.045)], 0.085 - i * 0.005, { ink: 0 })
    s.ball('#fff1b8', [0, 0.42, 0], [0.16, 0.12, 0.16], { ink: 0 })
  },
  'Lỗ Đen': (s) => s.ball('#15121f', [0, 0.45, 0], 0.26, { ink: 0 }).ring('#ff9d3d', [0, 0.45, 0], 0.4, 0.05, { rot: [HALF + 0.35, 0, 0], ink: 0 }).ring('#ffe08a', [0, 0.45, 0], 0.32, 0.03, { rot: [HALF + 0.35, 0, 0], ink: 0 }),
  'Trạm Xăng': (s) => s.box('#e2574a', [0, 0.38, 0], [0.42, 0.68, 0.3]).box('#dff0f7', [0, 0.54, 0.155], [0.28, 0.2, 0.02], { ink: 0 }).box('#8b95a1', [0, 0.03, 0], [0.56, 0.06, 0.42]).ring('#3a3f46', [0.24, 0.42, 0], 0.13, 0.025, { rot: [0, 0, -HALF], arc: Math.PI }),
  'Trạm Trà': (s) => {
    cup(s, '#d9a878', '#f3dcc0', '#e86fb0')
    for (let i = 0; i < 5; i++) s.ball('#3a2412', [-0.14 + i * 0.07, 0.12 + (i % 2) * 0.06, 0.2], 0.034, { ink: 0 })
  },
  'Trạm Mì': (s) => bowl(s, '#f0b45a', ['#ffe08a', '#e2574a', '#fff6e0']),
}

export const landmark = (name: string) => {
  const s = new Set3(0.42)
  ;(MODELS[name] ?? MODELS['Lật Thẻ'])(s)
  return s.kit.build()
}

// ---------------------------------------------------------------- nhà

/** Nhà theo cấp, mái mang màu chủ đất */
export function house(lvl: number, seat: number) {
  const s = new Set3(0.46)
  const c = SEAT_COLORS[seat]
  const d = SEAT_DARK[seat]
  const flag = (y: number) => s.cyl('#5a3a1f', [0, y + 0.13, 0], 0.018, 0.018, 0.26).box(c, [0.12, y + 0.2, 0], [0.22, 0.13, 0.02])
  if (lvl <= 0) {
    s.cyl(d, [0, 0.03, 0], 0.16, 0.19, 0.06).cyl('#5a3a1f', [0, 0.42, 0], 0.025, 0.025, 0.8).box(c, [0.21, 0.66, 0], [0.4, 0.28, 0.03])
  } else if (lvl === 1) {
    s.box('#f4dfb0', [0, 0.17, 0], [0.56, 0.34, 0.46]).cone('#dcae52', [0, 0.52, 0], 0.55, 0.4, 4).box('#7a5430', [0, 0.13, 0.235], [0.14, 0.26, 0.02], { ink: 0 })
    flag(0.68)
  } else if (lvl === 2) {
    s.box('#fff6df', [0, 0.22, 0], [0.64, 0.44, 0.52]).cone(c, [0, 0.62, 0], 0.62, 0.38, 4).box('#7a5430', [0, 0.14, 0.265], [0.14, 0.28, 0.02], { ink: 0 })
    for (const x of [-0.21, 0.21]) s.box('#7cc7e8', [x, 0.25, 0.265], [0.12, 0.13, 0.02], { ink: 0 })
  } else {
    s.box('#fffaf0', [0, 0.45, 0], [0.56, 0.9, 0.5])
    for (let r = 0; r < 3; r++) for (const x of [-0.17, 0, 0.17]) if (r || x) s.box('#7cc7e8', [x, 0.18 + r * 0.26, 0.255], [0.1, 0.13, 0.02], { ink: 0 })
    s.box('#7a5430', [0, 0.13, 0.255], [0.14, 0.26, 0.02], { ink: 0 }).box(d, [0, 0.93, 0], [0.64, 0.07, 0.58]).cone(c, [0, 1.1, 0], 0.42, 0.28, 4)
    flag(1.2)
  }
  return s.kit.build()
}

// ---------------------------------------------------------------- quân cờ. Mặt nhìn về +x

function animal(k: Kit, seat: number) {
  const c = SEAT_COLORS[seat]
  k.ball(c, [0, 0.29, 0], [0.33, 0.32, 0.33]).ball('#fff6e2', [0.06, 0.27, 0], [0.285, 0.26, 0.28], { ink: 0 })
  for (const z of [-1, 1]) {
    if (seat === 0) k.add(new THREE.ConeGeometry(0.075, 0.3, 10), '#6b5233', { at: [0, 0.56, z * 0.3], rot: [z * 0.7, 0, 0] })
    else if (seat === 2) k.ball('#ffffff', [-0.02, 0.76, z * 0.13], [0.06, 0.25, 0.09], { rot: [z * 0.15, 0, 0] })
    else if (seat === 3) k.add(new THREE.ConeGeometry(0.13, 0.24, 4), c, { at: [-0.02, 0.62, z * 0.2], rot: [z * 0.35, 0, 0], size: [0.6, 1, 1] })
    else if (seat === 5) k.add(new THREE.ConeGeometry(0.12, 0.2, 4), '#ffc4da', { at: [0.02, 0.6, z * 0.21], rot: [z * 0.5, 0, -0.2], size: [0.6, 1, 1] })
  }
  if (seat === 1) for (const x of [-0.1, 0, 0.1]) k.ball('#ffffff', [x, 0.64 - Math.abs(x) * 0.4, 0], [0.075, 0.1, 0.04])
  if (seat === 4) k.ball('#ffd54a', [-0.03, 0.66, 0], [0.09, 0.1, 0.04])
  if (seat === 0 || seat === 5) k.ball(seat ? '#ffc4da' : '#ffd9c0', [0.33, 0.22, 0], [0.06, 0.07, 0.11], { ink: 0.014 })
  if (seat === 1) k.add(new THREE.ConeGeometry(0.06, 0.13, 4), '#ffb52e', { at: [0.38, 0.24, 0], rot: [0, 0, -HALF], ink: 0.014 })
  if (seat === 4) k.ball('#ffa23a', [0.36, 0.22, 0], [0.1, 0.035, 0.1], { ink: 0.014 })
}

/** Quân cờ mặc áo màu ghế, đầu là nhân vật người chơi đã chọn hoặc con vật của ghế */
export function token(seat: number) {
  const c = SEAT_COLORS[seat] ?? '#999999'
  const k = new Kit()
  k.add(new THREE.CylinderGeometry(0.34, 0.38, 0.1, 24), SEAT_DARK[seat] ?? '#555555', { at: [0, 0.05, 0] })
  k.add(new THREE.CapsuleGeometry(0.22, 0.26, 6, 18), c, { at: [0, 0.38, 0] })
  for (const z of [-1, 1]) k.add(new THREE.CapsuleGeometry(0.065, 0.16, 4, 10), c, { at: [0.03, 0.46, z * 0.25], rot: [z * -0.5, 0, 0] })
  k.base = new THREE.Matrix4().makeTranslation(0, 0.66, 0)
  const look = lookOf(seat)
  if (look) addHead(k, look, SEAT_DARK[seat])
  else animal(k, seat)
  const g = addFace(k).build()
  return g.scale(0.4, 0.4, 0.4) // thu nhỏ sau cùng để viền mực mảnh theo
}

export const coin = () => new Kit().add(new THREE.CylinderGeometry(0.1, 0.1, 0.035, 18), '#ffd54a', { ink: 0.01 }).build()

type Plate = [color: string, points: [number, number][]]
/** Cảnh giữa bàn của từng bản đồ: vài mảng nền và vài địa danh phóng to. Chừa nửa dưới cho xúc xắc và thông báo */
const DIORAMA: { plates: Plate[]; marks: [name: string, x: number, z: number, size: number][] }[] = [
  {
    plates: [
      ['#8fc75f', [[-3.85, -1.85], [-1.6, -1.85], [-1.4, -1.1], [-2.6, -0.7], [-3.85, -0.95]]],
      ['#5cc3ea', [[-3.95, 0.2], [-2.6, 0.55], [-1.2, 0.1], [0.3, 0.55], [2, 0.2], [3.95, 0.7], [3.95, 0.1], [2.1, -0.35], [0.4, 0], [-1.2, -0.45], [-2.6, -0.1], [-3.95, -0.5]]],
      ['#f4e2a8', [[2.4, 0.95], [3.85, 1], [3.85, 1.85], [1.9, 1.85]]],
    ],
    marks: [['Sa Pa', -3.15, -0.95, 2.3], ['Ninh Bình', -1.75, -1.05, 1.8], ['Huế', 0, -0.95, 2.3], ['Hà Nội', 1.65, -0.95, 1.9], ['Đà Lạt', 3.2, -0.95, 2], ['Đà Nẵng', 1.2, 0.3, 3], ['Hạ Long', -2.7, 0.35, 1.9], ['Vũng Tàu', 3.3, 1.35, 1.8], ['Hội An', -3.2, 1.45, 2]],
  },
  {
    plates: [
      ['#b9d98a', [[-3.8, 0.75], [-2.2, 0.7], [-2, 1.8], [-3.8, 1.85]]],
      ['#5cb8dc', [[-3.95, 0.35], [-1.8, 0.15], [0.4, 0.5], [2.2, 0.1], [3.95, 0.4], [3.95, -0.25], [2.1, -0.45], [0.4, -0.1], [-1.8, -0.45], [-3.95, -0.2]]],
    ],
    marks: [['Nhà Hát', -3.05, -0.95, 2.1], ['Bưu Điện', -1.35, -0.95, 2.1], ['Bến Thành', 0.45, -0.95, 2.1], ['Nam Sài Gòn', 1.95, -1, 1.9], ['Thủ Thiêm', 3.2, -0.95, 2.1], ['Cầu Ba Son', 1.3, 0.2, 2.9], ['Bạch Đằng', -2.3, 0.2, 2], ['Đầm Sen', -3.05, 1.45, 2], ['Bình Quới', 3.3, 1.45, 1.8]],
  },
  {
    plates: [
      ['#4b4a86', [[-2.6, -0.1], [-1.2, -1.2], [1.2, -1.2], [2.6, -0.1], [1.2, 0.9], [-1.2, 0.9]]],
      ['#5e5ca3', [[-1.7, -0.1], [-0.8, -0.8], [0.8, -0.8], [1.7, -0.1], [0.8, 0.55], [-0.8, 0.55]]],
    ],
    marks: [['Sao Thổ', 0, -0.45, 2.6], ['Trái Đất', -2.6, -0.95, 1.9], ['Sao Hỏa', 2.35, -1.05, 1.5], ['Mặt Trăng', -3.5, -0.2, 1.1], ['Ngân Hà', 3.2, 0.1, 2], ['Sao Chổi', -3.1, 1.4, 1.9], ['Bắc Đẩu', 3.3, 1.45, 1.6]],
  },
]
export function diorama(map: number) {
  const { plates, marks } = DIORAMA[map]
  const parts = marks.map(([name, x, z, size]) => landmark(name).scale(size, size, size).rotateX(-0.45).translate(x, 0.08, z))
  return {
    models: mergeGeometries(parts),
    plates: plates.map(([color, points], i) => {
      const line = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, z, 0)), true).getPoints(points.length * 9)
      const shape = new THREE.Shape(line.map((p) => new THREE.Vector2(THREE.MathUtils.clamp(p.x, -3.96, 3.96), -THREE.MathUtils.clamp(p.y, -1.96, 1.96))))
      return { color, geo: new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, 0.084 + i * 0.003, 0) }
    }),
  }
}
