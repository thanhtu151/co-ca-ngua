// Khối dựng "Cầu Lông" 3D: người, vợt, cầu, xóm nhà. Mỗi khối gộp sẵn thành một lưới tô màu theo đỉnh, kèm viền mực,
// nên cả sân chỉ tốn vài chục lần vẽ và không phải tải ảnh nào.
import * as THREE from 'three'
import { TEAM_COLORS, TEAM_DEEP } from './look'
import { HALF, LONG2, NET, SHORT, WIDE, WIDE1 } from './world'

const INK = new THREE.Color('#3a2412')
const SKIN = '#ffd9b3'
const HAIR = ['#40291a', '#2c1c12', '#6b4226', '#2c1c12']

type V3 = [number, number, number]
interface Put {
  at?: V3
  rot?: V3
  size?: V3 | number
  ink?: number // bề dày viền, 0 = không viền
}

/** Gom nhiều khối thành một lưới. Viền mực là vỏ phồng ra, lật mặt, nằm chung lưới nên không tốn thêm lần vẽ. */
export class Kit {
  private base = new THREE.Matrix4()
  private pos: number[] = []
  private nor: number[] = []
  private col: number[] = []
  private idx: number[] = []

  /** Mọi khối thêm trong build() được đặt theo chỗ này */
  at(place: THREE.Matrix4, build: () => void) {
    const old = this.base
    this.base = place
    build()
    this.base = old
  }

  add(geo: THREE.BufferGeometry, color: string, { at = [0, 0, 0], rot = [0, 0, 0], size = 1, ink = 0.022 }: Put = {}) {
    const s: V3 = typeof size === 'number' ? [size, size, size] : size
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...s))
    geo.applyMatrix4(m.premultiply(this.base))
    const p = geo.attributes.position
    const n = geo.attributes.normal
    const index = geo.index ? Array.from(geo.index.array) : Array.from({ length: p.count }, (_, i) => i)
    const c = new THREE.Color(color)
    const from = this.pos.length / 3
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i))
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i))
      this.col.push(c.r, c.g, c.b)
    }
    for (const i of index) this.idx.push(from + i)
    if (ink) {
      // hướng phồng: trung bình các mặt gặp nhau ở đỉnh, để góc hộp không bị hở viền
      const sum = new Map<string, THREE.Vector3>()
      const key = (i: number) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`
      for (let i = 0; i < p.count; i++) {
        const k = key(i)
        const v = sum.get(k) ?? new THREE.Vector3()
        sum.set(k, v.add(new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i))))
      }
      sum.forEach((v) => v.normalize().multiplyScalar(ink))
      const hull = this.pos.length / 3
      for (let i = 0; i < p.count; i++) {
        const v = sum.get(key(i))!
        this.pos.push(p.getX(i) + v.x, p.getY(i) + v.y, p.getZ(i) + v.z)
        this.nor.push(-n.getX(i), -n.getY(i), -n.getZ(i))
        this.col.push(INK.r, INK.g, INK.b)
      }
      for (let i = 0; i < index.length; i += 3) this.idx.push(hull + index[i], hull + index[i + 2], hull + index[i + 1])
    }
    geo.dispose()
    return this
  }
  ball(color: string, at: V3, r: V3 | number, o: Put = {}) {
    const big = Math.max(...[r].flat())
    // khối nhỏ xíu thì ít mặt thôi cho nhẹ
    return this.add(new THREE.SphereGeometry(1, big > 0.2 ? 16 : 10, big > 0.2 ? 12 : 7), color, { at, size: r, ...o })
  }
  box(color: string, at: V3, size: V3, o: Put = {}) {
    return this.add(new THREE.BoxGeometry(1, 1, 1), color, { at, size, ...o })
  }
  build() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    g.setIndex(this.idx)
    return g
  }
}

// ---------------------------------------------------------------- người. Mặt nhìn về +x, tay phải ở +z

export interface Body {
  torso: THREE.BufferGeometry
  head: THREE.BufferGeometry // gốc ở cổ
  leg: THREE.BufferGeometry // gốc ở hông
  arm: THREE.BufferGeometry // gốc ở vai, duỗi theo +x
  racket: THREE.BufferGeometry // gốc ở tay cầm, duỗi theo +x
}
export const NECK = 0.84
export const HIP = 0.37
export const ARM = 0.33

export function makeBody(seat: number, team: number): Body {
  const color = TEAM_COLORS[team]
  const deep = TEAM_DEEP[team]
  const hair = HAIR[(seat + (seat >> 2)) % 4]
  const kind = seat % 4
  const torso = new Kit()
    .add(new THREE.CylinderGeometry(0.19, 0.22, 0.2, 16), deep, { at: [0, 0.4, 0] })
    .add(new THREE.CapsuleGeometry(0.19, 0.17, 6, 16), color, { at: [0, 0.64, 0], size: [0.92, 1, 1.08] })
    .add(new THREE.TorusGeometry(0.197, 0.022, 6, 20), '#ffffff', { at: [0, 0.57, 0], rot: [Math.PI / 2, 0, 0], size: [0.93, 1.09, 1], ink: 0 })

  const y = 0.29
  const head = new Kit().ball(SKIN, [0, y, 0], [0.33, 0.32, 0.33])
  for (const z of [-1, 1]) head.ball(SKIN, [0, y - 0.02, z * 0.33], 0.06)
  const cap = (r: number, theta: number, tilt: number, c: string) => head.add(new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, theta), c, { at: [0, y, 0], rot: [0, 0, tilt] })
  cap(0.36, 1.62, 0.62, hair)
  if (kind === 0) {
    head.add(new THREE.TorusGeometry(0.352, 0.036, 6, 24), '#ffffff', { at: [0, y + 0.08, 0], rot: [Math.PI / 2, 0.22, 0] })
    head.box('#ffffff', [-0.4, y + 0.1, 0.05], [0.16, 0.05, 0.05], { rot: [0, 0, 0.5] })
  } else if (kind === 1) {
    head.ball('#ffd23f', [-0.33, y + 0.17, 0], 0.07)
    head.ball(hair, [-0.47, y + 0.02, 0], [0.13, 0.24, 0.12], { rot: [0, 0, -0.45] })
  } else if (kind === 2) {
    head.add(new THREE.ConeGeometry(0.54, 0.36, 24), '#f3dfa2', { at: [0, y + 0.31, 0] })
    head.add(new THREE.TorusGeometry(0.36, 0.012, 4, 24), '#c9a95c', { at: [0, y + 0.27, 0], rot: [Math.PI / 2, 0, 0], ink: 0 })
  } else {
    cap(0.375, 1.38, 0.16, deep)
    head.add(new THREE.CylinderGeometry(0.24, 0.24, 0.035, 18), deep, { at: [0.3, y + 0.1, 0], size: [1, 1, 0.95] })
    head.ball('#ffffff', [0.0, y + 0.38, 0], 0.035, { ink: 0 })
  }

  const leg = new Kit()
    .add(new THREE.CapsuleGeometry(0.058, 0.2, 4, 10), SKIN, { at: [0, -0.15, 0] })
    .add(new THREE.CylinderGeometry(0.066, 0.062, 0.08, 10), '#ffffff', { at: [0, -0.25, 0], ink: 0.014 })
    .ball('#ffffff', [0.045, -0.315, 0], [0.135, 0.062, 0.078])
    .box(deep, [0.045, -0.35, 0], [0.2, 0.022, 0.11], { ink: 0 })

  const arm = new Kit()
    .add(new THREE.CapsuleGeometry(0.046, 0.24, 4, 10), SKIN, { at: [0.17, 0, 0], rot: [0, 0, Math.PI / 2] })
    .add(new THREE.CapsuleGeometry(0.076, 0.07, 4, 10), color, { at: [0.05, 0, 0], rot: [0, 0, Math.PI / 2] })
    .ball(SKIN, [ARM, 0, 0], 0.062)

  const racket = new Kit()
    .add(new THREE.CylinderGeometry(0.027, 0.027, 0.2, 8), deep, { at: [0.04, 0, 0], rot: [0, 0, Math.PI / 2], ink: 0.014 })
    .add(new THREE.CylinderGeometry(0.013, 0.013, 0.24, 6), '#f4efe2', { at: [0.25, 0, 0], rot: [0, 0, Math.PI / 2], ink: 0.01 })
    .add(new THREE.TorusGeometry(0.19, 0.02, 6, 24), color, { at: [0.56, 0, 0], size: [1.1, 0.88, 1], ink: 0.014 })
  for (const d of [-0.12, -0.06, 0, 0.06, 0.12]) {
    racket.box('#ffffff', [0.56 + d, 0, 0], [0.008, 0.28, 0.008], { ink: 0 })
    racket.box('#ffffff', [0.56, d, 0], [0.36, 0.008, 0.008], { ink: 0 })
  }
  return { torso: torso.build(), head: head.build(), leg: leg.build(), arm: arm.build(), racket: racket.build() }
}

/** Bốn khuôn mặt dùng chung cho mọi người: chơi, nhắm mắt, mừng, buồn */
export function makeFaces() {
  const face = (eyes: 'open' | 'shut' | 'joy' | 'sad', mouth: 'smile' | 'open' | 'sad') => {
    const k = new Kit()
    const y = 0.29
    for (const s of [-1, 1]) {
      const z = s * 0.125
      if (eyes === 'open') {
        k.ball('#2a1a0e', [0.302, y + 0.03, z], [0.025, 0.058, 0.04], { ink: 0 })
        k.ball('#ffffff', [0.324, y + 0.052, z + 0.012], [0.01, 0.017, 0.014], { ink: 0 })
      } else if (eyes === 'shut') k.box('#2a1a0e', [0.312, y + 0.02, z], [0.02, 0.014, 0.08], { ink: 0 })
      else {
        // mắt cười cong lên, mắt buồn xuôi xuống
        k.add(new THREE.TorusGeometry(0.036, 0.011, 5, 10, Math.PI), '#2a1a0e', { at: [0.312, y + 0.015, z], rot: [0, Math.PI / 2, 0], ink: 0, size: eyes === 'joy' ? 1 : [1, -0.6, 1] })
        if (eyes === 'sad') k.box('#2a1a0e', [0.3, y + 0.12, z], [0.02, 0.016, 0.085], { rot: [s * 0.45, 0, 0], ink: 0 })
      }
      k.ball('#f58f7c', [0.272, y - 0.07, s * 0.185], [0.012, 0.03, 0.045], { ink: 0 })
    }
    if (mouth === 'open') k.ball('#a8322a', [0.305, y - 0.09, 0], [0.018, 0.055, 0.055], { ink: 0.008 })
    else k.add(new THREE.TorusGeometry(0.045, 0.011, 5, 10, Math.PI), '#2a1a0e', { at: [0.312, y - (mouth === 'smile' ? 0.075 : 0.13), 0], rot: [mouth === 'smile' ? Math.PI : 0, Math.PI / 2, 0], ink: 0 })
    return k.build()
  }
  return { play: face('open', 'smile'), blink: face('shut', 'smile'), swing: face('open', 'open'), win: face('joy', 'open'), sad: face('sad', 'sad') }
}

/** Quả cầu lông, đầu cầu ở gốc, bay về +x */
export const makeShuttle = () =>
  new Kit()
    .add(new THREE.CylinderGeometry(0.17, 0.05, 0.3, 12, 1), '#ffffff', { at: [-0.18, 0, 0], rot: [0, 0, Math.PI / 2], ink: 0.02 })
    .add(new THREE.CylinderGeometry(0.118, 0.104, 0.03, 12, 1), '#3fae5f', { at: [-0.18, 0, 0], rot: [0, 0, Math.PI / 2], ink: 0 })
    .ball('#f4d9a0', [0, 0, 0], [0.085, 0.078, 0.078])
    .build()

export const makeTomato = () =>
  new Kit()
    .ball('#e23b2e', [0, 0, 0], [0.15, 0.13, 0.15])
    .add(new THREE.ConeGeometry(0.08, 0.05, 5), '#4f9e45', { at: [0, 0.13, 0], ink: 0.01 })
    .build()

export function makeFlower() {
  const k = new Kit().add(new THREE.CylinderGeometry(0.016, 0.016, 0.34, 5), '#3f8f3f', { at: [0, -0.18, 0], ink: 0.01 })
  for (let i = 0; i < 5; i++) k.ball('#f2647f', [Math.cos(i * 1.257) * 0.08, 0.02, Math.sin(i * 1.257) * 0.08], [0.07, 0.055, 0.07], { ink: 0.012 })
  return k.ball('#ffd23f', [0, 0.05, 0], 0.045, { ink: 0 }).build()
}

/** Cà chua dập trên mặt, cùng gốc với đầu */
export const makeSplat = () => {
  const k = new Kit()
  for (const [y, z, r] of [[0.32, 0.02, 0.15], [0.42, -0.1, 0.07], [0.22, 0.14, 0.075], [0.45, 0.12, 0.055], [0.18, -0.1, 0.06]]) {
    const x = Math.sqrt(Math.max(0, 0.34 ** 2 - (y - 0.29) ** 2 - z * z))
    k.ball('#e23b2e', [x, y, z], [0.05, r, r], { rot: [0, -Math.atan2(z, x), 0], ink: 0.01 })
  }
  return k.box('#e23b2e', [0.32, 0.14, 0.03], [0.04, 0.18, 0.05], { ink: 0.008 }).build()
}

// ---------------------------------------------------------------- xóm nhỏ lúc chập tối

/** Khối sân bãi đứng yên. glow là phần tự sáng: cửa sổ, bóng đèn. */
export function makeTown() {
  const town = new Kit()
  const lights = new Kit()
  let glow = lights

  let k = town
  /** Xây một món quay mặt theo turn, chân đặt ở (x, z) */
  const place = (turn: number, x: number, z: number, build: () => void) => {
    const m = new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z)
    k.at(m, () => glow.at(m, build))
  }
  const house = (x: number, z: number, turn: number, w: number, h: number, wall: string, trim: string, kind: number) => place(turn, x, z, () => {
    const d = 2.4
    k.box(wall, [0, h / 2, -d / 2], [w, h, d], { ink: 0.045 })
    if (kind % 2) k.add(new THREE.CylinderGeometry(0.2, 1, 0.55, 4, 1), '#c9553d', { at: [0, h + 0.27, -d / 2], rot: [0, Math.PI / 4, 0], size: [w * 0.78, 1, d * 0.74], ink: 0.045 })
    else {
      k.box(trim, [0, h + 0.09, -d / 2], [w + 0.14, 0.2, d + 0.14], { ink: 0.035 })
      k.box(trim, [w * 0.2, h + 0.5, -d / 2], [w * 0.4, 0.7, d * 0.5], { ink: 0.035 })
    }
    const n = Math.max(1, Math.floor((h - 0.5) / 1.15))
    for (let i = 0; i < n; i++) {
      const y = h - 0.68 - i * 1.15
      for (const s of [-1, 1]) {
        const lit = (i * 2 + kind + (s > 0 ? 1 : 0)) % 3 !== 0
        k.box(trim, [s * w * 0.24, y, 0.01], [w * 0.29, 0.66, 0.06], { ink: 0.02 })
        ;(lit ? glow : k).box(lit ? '#ffd98a' : '#53648c', [s * w * 0.24, y, 0.045], [w * 0.23, 0.55, 0.03], { ink: 0 })
        k.box(trim, [s * w * 0.24, y, 0.065], [0.035, 0.55, 0.02], { ink: 0 })
      }
      if ((i + kind) % 2 === 0) {
        k.box(trim, [0, y - 0.44, 0.16], [w * 0.88, 0.16, 0.34], { ink: 0.025 })
        for (const s of [-0.28, 0, 0.28]) k.ball('#5fae4a', [w * s, y - 0.3, 0.2], [0.17, 0.13, 0.13], { ink: 0.018 })
      }
    }
  })
  const walls: [string, string][] = [['#f6d9a0', '#e8b765'], ['#f3b8a6', '#d98873'], ['#bfe0c5', '#84b893'], ['#fbe8b5', '#e0bd6b'], ['#c9dcf2', '#8daed3'], ['#f8cfb2', '#dd9c6e'], ['#d9e7b4', '#a5bf70'], ['#f0c4d2', '#c98aa0']]
  const hs = [3.3, 2.5, 3.9, 2.8, 3.4, 2.4, 3.7, 2.7]
  let x = -13.6
  for (let i = 0; x < 13.4; i++) {
    const w = 1.9 + ((i * 7) % 5) * 0.16
    if (i !== 5) house(x + w / 2, -6.6 - (i % 3) * 0.25, 0, w, hs[i % 8], ...walls[i % 8], i)
    x += w + 0.12
  }
  for (const s of [-1, 1])
    for (let i = 0; i < 4; i++) house(s * 11.6, -4.6 + i * 2.55, -s * (Math.PI / 2), 2.4, hs[(i * 3 + (s > 0 ? 1 : 4)) % 8], ...walls[(i * 3 + (s > 0 ? 2 : 5)) % 8], i + (s > 0 ? 1 : 0))

  const banana = (bx: number, bz: number, s: number) => {
    k.add(new THREE.CylinderGeometry(0.07, 0.12, 2.1, 8), '#a9c763', { at: [bx, 1.05 * s, bz], size: s, ink: 0.03 })
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + bx
      k.ball(i % 2 ? '#5fb84f' : '#7acb5f', [bx + Math.cos(a) * 0.62 * s, 2.25 * s, bz + Math.sin(a) * 0.62 * s], [0.72 * s, 0.05, 0.2 * s], { rot: [0, -a, -0.35 + (i % 3) * 0.3], ink: 0.022 })
    }
  }
  banana(-0.9, -6.2, 1.15)
  banana(0.2, -6.9, 1.35)
  banana(-8.7, -5.6, 1.05)
  banana(8.8, -5.6, 1.1)
  // dãy nhà cao mờ phía xa che đường chân trời
  for (let i = 0; i < 13; i++) k.box(i % 2 ? '#8d6f9e' : '#a37fa6', [-21 + i * 3.5, 1.6 + ((i * 5) % 4) * 0.3, -13], [3.4, 3.2 + ((i * 5) % 4) * 0.6, 1], { ink: 0 })

  // tường gạch thấp quanh sân
  const wall = (cx: number, cz: number, w: number, turn: number) => place(turn, cx, cz, () => {
    k.box('#e9c98f', [0, 0.4, 0], [w, 0.8, 0.2], { ink: 0.03 })
    k.box('#c9553d', [0, 0.85, 0], [w + 0.1, 0.12, 0.32], { ink: 0.03 })
    for (let q = -w / 2 + 0.5; q < w / 2 - 0.4; q += 1.1) k.box('#d3ac6c', [q, 0.28 + (Math.round(q * 3) % 2) * 0.2, 0.11], [0.5, 0.05, 0.02], { ink: 0 })
  })
  wall(0, -4.75, 18.4, 0)
  wall(-9.2, 0.2, 10, Math.PI / 2)
  wall(9.2, 0.2, 10, -Math.PI / 2)

  // khán đài gỗ hai bậc
  for (const s of [-1, 1]) {
    k.box('#b98550', [s * 4.3, 0.22, -3.75], [6.6, 0.1, 0.55], { ink: 0.025 })
    k.box('#c99560', [s * 4.3, 0.55, -4.3], [6.6, 0.1, 0.5], { ink: 0.025 })
    for (let i = -3; i <= 3; i++) {
      k.box('#8f6236', [s * 4.3 + i, 0.1, -3.75], [0.1, 0.2, 0.42], { ink: 0.015 })
      k.box('#8f6236', [s * 4.3 + i, 0.26, -4.3], [0.1, 0.52, 0.36], { ink: 0.015 })
    }
  }

  // mèo nằm trên tường
  k.ball('#a8a29a', [6.9, 1.06, -4.75], [0.32, 0.15, 0.16])
  k.ball('#a8a29a', [6.62, 1.2, -4.7], 0.14)
  for (const s of [-1, 1]) {
    k.add(new THREE.ConeGeometry(0.05, 0.1, 4), '#a8a29a', { at: [6.62 + s * 0.075, 1.34, -4.7], ink: 0.012 })
    k.ball('#2a1a0e', [6.62 + s * 0.05, 1.22, -4.56], 0.018, { ink: 0 })
  }

  // cột đèn và dây bóng màu
  for (const s of [-1, 1]) {
    k.add(new THREE.CylinderGeometry(0.06, 0.08, 4.9, 8), '#6b7487', { at: [s * 7.6, 2.45, -4.4], ink: 0.022 })
    k.box('#59617a', [s * 7.35, 4.9, -4.25], [0.8, 0.16, 0.32], { rot: [0.4, 0, 0], ink: 0.025 })
    glow.box('#fff4cf', [s * 7.35, 4.82, -4.17], [0.7, 0.05, 0.26], { rot: [0.4, 0, 0], ink: 0 })
  }
  {
    let last: THREE.Vector3 | null = null
    for (let i = 0; i <= 24; i++) {
      const f = i / 24
      const v = new THREE.Vector3(-7.6 + 15.2 * f, 4.75 - Math.sin(f * Math.PI) * 1.05, -4.45)
      if (last) {
        const d = v.clone().sub(last)
        k.box('#3a2412', [(v.x + last.x) / 2, (v.y + last.y) / 2, -4.45], [d.length(), 0.025, 0.025], { rot: [0, 0, Math.atan2(d.y, d.x)], ink: 0 })
      }
      if (i % 24) glow.ball(['#ffd23f', '#ff7a6e', '#7fe082', '#74c4ff'][i % 4], [v.x, v.y - 0.12, v.z], [0.075, 0.1, 0.075], { ink: 0 })
      last = v
    }
  }

  // cột lưới
  for (const s of [-1, 1]) {
    k.add(new THREE.CylinderGeometry(0.035, 0.035, NET + 0.05, 8), '#f4efe2', { at: [0, NET / 2, s * (WIDE + 0.1)], ink: 0.02 })
    k.box('#59617a', [0, 0.05, s * (WIDE + 0.16)], [0.42, 0.1, 0.24], { ink: 0.02 })
  }
  // dãy nhà và tường phía bên kia sân, chỉ thấy khi đứng trong sân nhìn ra
  k = new Kit()
  glow = new Kit()
  x = -13
  for (let i = 0; x < 12.6; i++) {
    const w = 2 + ((i * 3) % 5) * 0.15
    house(x + w / 2, 7.2, Math.PI, w, hs[(i + 3) % 8], ...walls[(i + 4) % 8], i)
    x += w + 0.12
  }
  for (const s of [-1, 1]) house(s * 11.6, 5.6, -s * (Math.PI / 2), 2.4, 3.1, ...walls[s > 0 ? 6 : 3], 1)
  wall(0, 5.3, 18.4, Math.PI)
  return { town: town.build(), front: k.build(), glow: lights.build(), frontGlow: glow.build() }
}

/** Khán giả xóm, chia hai nhóm để nhún xen kẽ */
export function makeCrowd() {
  const kits = [new Kit(), new Kit()]
  const shirts = ['#f59e2b', '#8a5cd1', '#e86fb0', '#f4f4f4', '#2fa05a', '#ffd23f', '#e2483d', '#6bbf59', '#4bb3c9', '#ff8f6b']
  const skins = [SKIN, '#f3c79a', '#f0c190']
  const hairs = ['#40291a', '#2c1c12', '#5a3a22', '#dcdcdc']
  let i = 0
  for (const s of [-1, 1])
    for (let row = 0; row < 2; row++)
      for (let c = 0; c < 5; c++, i++) {
        if ((i * 7) % 11 === 3) continue // vài chỗ trống cho tự nhiên
        const x = s * (1.75 + c * 1.18 + row * 0.42 + ((i * 5) % 7) * 0.03)
        const y = row ? 0.6 : 0.27
        const z = row ? -4.3 : -3.78
        const k = kits[i % 2]
        const shirt = shirts[(i * 3) % 10]
        k.add(new THREE.CapsuleGeometry(0.17, 0.16, 3, 8), shirt, { at: [x, y + 0.24, z] })
        for (const q of [-1, 1]) {
          k.add(new THREE.CapsuleGeometry(0.06, 0.22, 2, 6), '#5b6b94', { at: [x + q * 0.09, y + 0.04, z + 0.18], rot: [Math.PI / 2, 0, 0], ink: 0.016 })
          k.add(new THREE.CapsuleGeometry(0.045, 0.17, 2, 6), shirt, { at: [x + q * 0.2, y + 0.27, z + 0.07], rot: [-0.7, 0, q * 0.35], ink: 0.014 })
        }
        k.add(new THREE.SphereGeometry(0.21, 11, 8), skins[i % 3], { at: [x, y + 0.68, z] })
        k.add(new THREE.SphereGeometry(0.228, 11, 5, 0, Math.PI * 2, 0, 1.6), hairs[(i * 3) % 4], { at: [x, y + 0.69, z], rot: [-0.5, 0, 0] })
        for (const q of [-1, 1]) k.ball('#2a1a0e', [x + q * 0.075, y + 0.68, z + 0.195], [0.018, 0.03, 0.014], { ink: 0 })
        k.add(new THREE.TorusGeometry(0.035, 0.01, 4, 8, Math.PI), '#7c2a20', { at: [x, y + 0.625, z + 0.2], rot: [0, 0, Math.PI], ink: 0 })
      }
  return kits.map((k) => k.build())
}

/** Mặt sân có vạch, vẽ sẵn thành ảnh. Phủ đúng SIZE mét, tâm ở chân lưới. */
export const COURT = { w: 13, d: 6 }
export function courtTexture(scale: number) {
  const c = document.createElement('canvas')
  c.width = COURT.w * scale
  c.height = COURT.d * scale
  const g = c.getContext('2d')!
  g.setTransform(scale, 0, 0, scale, c.width / 2, c.height / 2)
  g.fillStyle = '#2f8a58'
  g.fillRect(-COURT.w / 2, -COURT.d / 2, COURT.w, COURT.d)
  g.fillStyle = '#43a86c'
  g.fillRect(-HALF, -WIDE, HALF * 2, WIDE * 2)
  g.fillStyle = 'rgba(255,255,255,.07)'
  for (let x = -5; x < HALF; x += 2) g.fillRect(x * 1.04, -WIDE, 1.04, WIDE * 2)
  g.strokeStyle = '#fff'
  g.lineWidth = 0.07
  const line = (...p: number[]) => {
    g.beginPath()
    g.moveTo(p[0], p[1])
    g.lineTo(p[2], p[3])
    g.stroke()
  }
  g.strokeRect(-HALF, -WIDE, HALF * 2, WIDE * 2)
  for (const s of [-1, 1]) {
    line(-HALF, s * WIDE1, HALF, s * WIDE1)
    line(s * SHORT, -WIDE, s * SHORT, WIDE)
    line(s * LONG2, -WIDE, s * LONG2, WIDE)
    line(s * SHORT, 0, s * HALF, 0)
  }
  g.strokeStyle = '#3a2412'
  g.lineWidth = 0.08
  g.strokeRect(-COURT.w / 2 + 0.04, -COURT.d / 2 + 0.04, COURT.w - 0.08, COURT.d - 0.08)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

export function netTexture() {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 96
  const g = c.getContext('2d')!
  g.fillStyle = 'rgba(255,255,255,.16)'
  g.fillRect(0, 0, 512, 96)
  g.strokeStyle = 'rgba(255,248,232,.9)'
  g.lineWidth = 2
  g.beginPath()
  for (let x = 0; x <= 512; x += 12.8) {
    g.moveTo(x, 0)
    g.lineTo(x, 96)
  }
  for (let y = 16; y <= 96; y += 13) {
    g.moveTo(0, y)
    g.lineTo(512, y)
  }
  g.stroke()
  g.fillStyle = '#fff'
  g.fillRect(0, 0, 512, 13)
  g.fillStyle = '#3a2412'
  g.fillRect(0, 13, 512, 2)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}
