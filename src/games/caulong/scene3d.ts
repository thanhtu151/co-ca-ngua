// Sân "Cầu Lông" 3D (three.js). Chỉ lo phần hình: nhận từng khung hình (Stage) rồi dựng lại, không động tới luật chơi.
// Luật chỉ có trái phải và cao thấp; bề sâu (z) ở đây là phần trang trí, tính trên từng máy nên không cần gửi qua mạng.
import * as THREE from 'three'
import { VIEW_H, VIEW_W, UP } from './art'
import { encode, lookOf } from '../../look/look'
import { ARM, COURT, HIP, NECK, courtTexture, makeBody, makeCrowd, makeFaces, makeFlower, makeShuttle, makeSplat, makeTomato, makeTown, netTexture, type Body } from './models3d'
import type { Actor, Spot, Stage } from './stage'
import { HALF, NET, WIDE } from './world'

/** Góc máy: az lệch về phía sân mình, pitch nhìn xuống, w nửa bề ngang nhìn thấy */
export const VIEWS = {
  vai: { az: 0.5, pitch: 0.25, w: 5, follow: 0.55 },
  rong: { az: 0.1, pitch: 0.3, w: 6.3, follow: 0.12 },
  /** Sau lưng mình và từ mắt mình: máy đi theo người, xem ride() */
  lung: { az: 0, pitch: 0.3, w: 6, follow: 0 },
  mat: { az: 0, pitch: 0.3, w: 6, follow: 0 },
} as const
export type View = keyof typeof VIEWS

const FOV = 34
const STAND_Z = -3.05
/** Bốn góc sân, lúc chơi luôn phải nằm trong khung hình */
const CORNERS = [-1, 1].flatMap((s) => [-1, 1].map((q) => [s * (HALF + 0.15), q * (WIDE + 0.1)] as const))
const TRAIL = 26
/** Cỡ quả cầu so với mẫu: bằng nửa mặt vợt, màn hình nhỏ thì nhỉnh hơn một chút */
const BIRDIE = { wide: 0.66, small: 0.88 }
const CONFETTI = 90
/** Mỗi nấc giảm bớt độ nét và bóng đổ cho máy yếu */
const LEVELS = [
  { px: 2, shadow: true },
  { px: 1.5, shadow: false },
  { px: 1, shadow: false },
]

/** Góc nhìn dọc sân, từ phía mình về phía lưới */
const ahead = (v: View) => v === 'lung' || v === 'mat'
const ease = (dt: number, rate: number) => 1 - Math.exp(-dt * rate)
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
/** Số 0..1 cố định theo tên cú đánh, để máy nào cũng thấy cầu rơi cùng một chỗ */
function chance(id: string) {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (h >>> 15), 2246822507)
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296
}

/** Một nhân vật: vài khớp xoay, hình khối dùng chung */
class Rig {
  root = new THREE.Group()
  body = new THREE.Group()
  head = new THREE.Group()
  face: THREE.Mesh
  legs: THREE.Mesh[]
  armL: THREE.Mesh
  armR: THREE.Mesh
  racket: THREE.Mesh
  splat: THREE.Mesh
  arc: THREE.Mesh
  shadow: THREE.Mesh
  hand = new THREE.Object3D()
  look: string
  shape: Body
  z: number
  yaw = NaN
  thin = false // đang mờ đi vì đứng chắn trước mắt
  scale = 1
  constructor(b: Body, look: string, s: Shared, z: number, casts: boolean) {
    this.look = look
    this.shape = b
    this.z = z
    const mesh = (g: THREE.BufferGeometry, cast = casts) => {
      const m = new THREE.Mesh(g, s.toon)
      m.castShadow = cast
      return m
    }
    this.face = mesh(s.faces.play, false)
    this.splat = mesh(s.splat, false)
    this.head.position.y = NECK
    this.head.add(mesh(b.head), this.face, this.splat)
    this.legs = [mesh(b.leg), mesh(b.leg)]
    this.armL = mesh(b.arm)
    this.armR = mesh(b.arm)
    this.racket = mesh(b.racket)
    this.racket.position.x = ARM + 0.02
    this.armR.add(this.racket)
    this.hand.position.x = ARM + 0.1
    this.armL.add(this.hand)
    this.arc = new THREE.Mesh(s.arc.clone(), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, side: THREE.DoubleSide, depthWrite: false }))
    this.arc.position.set(0.05, 0.76, 0)
    this.body.add(mesh(b.torso), this.head, this.armL, this.armR, this.arc)
    this.root.add(this.body, ...this.legs)
    this.shadow = new THREE.Mesh(s.disc, s.shade)
    this.shadow.position.y = 0.012
  }
}

interface Shared {
  toon: THREE.MeshToonMaterial
  shade: THREE.MeshBasicMaterial
  faces: ReturnType<typeof makeFaces>
  splat: THREE.BufferGeometry
  arc: THREE.BufferGeometry
  disc: THREE.BufferGeometry
}

export class Court3D {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(FOV, VIEW_W / VIEW_H, 0.15, 60)
  private sun = new THREE.DirectionalLight('#ffe9c4', 2.3)
  private shared: Shared
  private blaze: THREE.MeshToonMaterial // vợt và cầu đang có lửa
  private veil: THREE.MeshToonMaterial // đồng đội đứng chắn trước mắt
  private rigs = new Map<number, Rig>()
  private bodies = new Map<string, Body>()
  private crowd: THREE.Mesh[]
  private net: THREE.Mesh
  private netRest: Float32Array
  private shuttle: THREE.Mesh
  private ghost: THREE.Mesh // bóng của cầu, hiện xuyên qua người và vợt đứng chắn
  private spare: THREE.Mesh // cầu đang cầm chờ giao
  private ballShade: THREE.Mesh
  private mark: THREE.Group
  private markMat: THREE.MeshBasicMaterial
  private mine: THREE.Mesh
  private ring: THREE.Mesh
  private box: THREE.Mesh // ô phải giao cầu vào
  private front: THREE.Mesh
  /** Tay và vợt của mình khi nhìn từ mắt mình */
  private hand = new THREE.Group()
  private handLook = ''
  private eye: { x: number; z: number; pitch: number; yaw: number; fov: number } | null = null
  private name: View = 'vai'
  private trail: THREE.Mesh
  private path: { x: number; y: number; z: number; t: number }[] = [] // vệt cầu
  private confetti: THREE.InstancedMesh
  private tossed = new Map<string, THREE.Mesh>()
  private tomato = makeTomato()
  private flower = makeFlower()

  private flying = ''
  private z0 = 0
  private z1 = 0
  private ballZ = 0
  private thump = -1 // lúc cầu chạm sân
  private view: { x: number; y: number; w: number; az: number; pitch: number } | null = null
  private level: number
  private size = ''
  private times: number[] = []
  private lost = false
  private onSlow: () => void

  /** onSlow: máy không kham nổi dù đã giảm hết cỡ; onLost: máy thu hồi phần vẽ 3D */
  constructor(host: HTMLElement, weak: boolean, onSlow: () => void, onLost: () => void) {
    this.onSlow = onSlow
    this.level = weak ? 1 : 0
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true }))
    r.shadowMap.enabled = LEVELS[this.level].shadow
    r.shadowMap.type = THREE.PCFShadowMap
    host.appendChild(r.domElement)
    r.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      if (!this.lost) onLost()
      this.lost = true
    })

    const steps = new THREE.DataTexture(new Uint8Array([120, 190, 255]), 3, 1, THREE.RedFormat)
    steps.needsUpdate = true
    const toon = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: steps })
    this.blaze = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: steps, emissive: '#ff7a10' })
    this.veil = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: steps, transparent: true, opacity: 0.22 })
    const arc = new THREE.RingGeometry(0.5, 1.02, 20, 1, 0, 2.7)
    this.shared = { toon, shade: new THREE.MeshBasicMaterial({ color: '#0c2a22', transparent: true, opacity: 0.35, depthWrite: false }), faces: makeFaces(), splat: makeSplat(), arc, disc: new THREE.CircleGeometry(0.34, 20).rotateX(-Math.PI / 2) }

    const s = this.scene
    s.add(new THREE.HemisphereLight('#c9d4ff', '#7d6a58', 1.75), this.sun, this.sun.target)
    this.sun.position.set(-3.5, 9, 6)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(1536, 768)
    Object.assign(this.sun.shadow.camera, { left: -7.5, right: 7.5, top: 4.5, bottom: -4.5, near: 2, far: 18 })
    this.sun.shadow.bias = -0.002
    this.sun.shadow.radius = 2

    this.sky()
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 40).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#a9805c' }))
    ground.position.y = -0.03
    const court = new THREE.Mesh(new THREE.PlaneGeometry(COURT.w, COURT.d).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: courtTexture(weak ? 100 : 150) }))
    court.receiveShadow = true
    s.add(ground, court)

    const { town, front, glow, frontGlow } = makeTown()
    const walls = new THREE.MeshLambertMaterial({ vertexColors: true, color: '#d4cbee' })
    this.front = new THREE.Mesh(front, walls)
    s.add(new THREE.Mesh(town, walls), this.front, this.camera)
    this.camera.add(this.hand)
    const lit = new THREE.MeshBasicMaterial({ vertexColors: true })
    this.front.add(new THREE.Mesh(frontGlow, lit))
    s.add(new THREE.Mesh(glow, lit))
    this.crowd = makeCrowd().map((g) => new THREE.Mesh(g, new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: steps, color: '#f4eefc' })))
    s.add(...this.crowd)

    const mesh = new THREE.PlaneGeometry(WIDE * 2 + 0.2, NET - 0.75, 14, 4).rotateY(Math.PI / 2)
    const p = mesh.attributes.position
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + (NET + 0.75) / 2 - Math.cos((p.getZ(i) / (WIDE * 2 + 0.2)) * Math.PI) * 0.035)
    this.netRest = Float32Array.from(p.array)
    this.net = new THREE.Mesh(mesh, new THREE.MeshBasicMaterial({ map: netTexture(), transparent: true, side: THREE.DoubleSide, depthWrite: false }))
    this.net.renderOrder = 1
    s.add(this.net)

    const birdie = makeShuttle()
    this.shuttle = new THREE.Mesh(birdie, toon)
    this.ghost = new THREE.Mesh(birdie, new THREE.MeshBasicMaterial({ color: '#fff3b0', transparent: true, opacity: 0.8, depthFunc: THREE.GreaterDepth, depthWrite: false }))
    this.ghost.renderOrder = 3
    this.shuttle.add(this.ghost)
    this.spare = new THREE.Mesh(birdie, toon)
    this.shuttle.castShadow = this.spare.castShadow = true
    this.ballShade = new THREE.Mesh(this.shared.disc, new THREE.MeshBasicMaterial({ color: '#0c2a22', transparent: true, opacity: 0.55, depthWrite: false }))
    this.ballShade.position.y = 0.014

    const flatRing = (a: number, b: number) => new THREE.RingGeometry(a, b, 32).rotateX(-Math.PI / 2)
    const basic = (color: string, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
    this.markMat = basic('#fff')
    this.mark = new THREE.Group()
    this.mark.add(new THREE.Mesh(flatRing(0.0, 0.36), basic('#fff', 0.3)), new THREE.Mesh(flatRing(0.25, 0.36), this.markMat), new THREE.Mesh(flatRing(0.36, 0.42), basic('#fff')))
    this.mark.position.y = 0.02
    this.mine = new THREE.Mesh(flatRing(0.36, 0.44), basic('#ffe45c', 0.9))
    this.ring = new THREE.Mesh(flatRing(0.8, 1), basic('#fff'))
    this.box = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), basic('#ffe45c', 0.4))
    this.box.position.y = 0.012
    s.add(this.box)
    for (const o of [this.mine, this.ring]) o.position.y = 0.017

    const tg = new THREE.BufferGeometry()
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3))
    tg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TRAIL * 8), 4))
    tg.setIndex(Array.from({ length: TRAIL - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat())
    this.trail = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false }))
    this.trail.frustumCulled = false
    this.trail.renderOrder = 2

    this.confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.13, 0.08), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), CONFETTI)
    const c = new THREE.Color()
    for (let i = 0; i < CONFETTI; i++) this.confetti.setColorAt(i, c.set(['#ffd23f', '#e2483d', '#2d8fd5', '#6cc46e', '#ff8ab5', '#ffffff'][i % 6]))
    this.confetti.frustumCulled = false
    s.add(this.shuttle, this.spare, this.ballShade, this.mark, this.mine, this.ring, this.trail, this.confetti)
  }
  /** Trời chập tối: vòm tô màu theo đỉnh, thêm trăng và vài đám mây */
  private sky() {
    const g = new THREE.SphereGeometry(40, 16, 16)
    const p = g.attributes.position
    const col = new Float32Array(p.count * 3)
    const stops: [number, string][] = [[-1, '#c98a72'], [0.0, '#ffc08a'], [0.1, '#ef9a8d'], [0.24, '#9a76ac'], [0.5, '#4a5296'], [1, '#2c356f']]
    const c = new THREE.Color()
    for (let i = 0; i < p.count; i++) {
      const h = p.getY(i) / 40
      const k = Math.max(1, stops.findIndex((q) => q[0] >= h))
      const [a, b] = [stops[k - 1], stops[k]]
      c.set(a[1]).lerp(new THREE.Color(b[1]), clamp((h - a[0]) / (b[0] - a[0]), 0, 1))
      col.set([c.r, c.g, c.b], i * 3)
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    const dome = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false }))
    dome.renderOrder = -1
    const moon = new THREE.Mesh(new THREE.CircleGeometry(1.1, 28), new THREE.MeshBasicMaterial({ color: '#fff3c9' }))
    moon.position.set(7, 11.5, -34)
    this.scene.add(dome, moon)
  }

  private rig(a: Actor, stand: boolean): Rig {
    const mine = lookOf(a.p)
    const code = mine ? encode(mine) : 0
    const look = `${a.p}:${a.team}:${stand}:${code}`
    const old = this.rigs.get(a.p)
    if (old?.look === look) return old
    if (old) this.drop(a.p, old)
    const key = `${a.p}:${a.team}:${code}`
    let b = this.bodies.get(key)
    if (!b) this.bodies.set(key, (b = makeBody(a.p, a.team, code)))
    const r = new Rig(b, look, this.shared, stand ? STAND_Z : 0, !stand)
    this.rigs.set(a.p, r)
    this.scene.add(r.root, r.shadow)
    return r
  }
  private drop(p: number, r: Rig) {
    this.scene.remove(r.root, r.shadow)
    r.arc.geometry.dispose()
    ;(r.arc.material as THREE.Material).dispose()
    this.rigs.delete(p)
  }

  /** Dáng người theo khung hình này */
  private pose(r: Rig, a: Actor, st: Stage, stand: boolean) {
    const s = this.shared
    const t = st.pt + a.p * 370
    r.scale = (stand ? 0.92 : 1) * (st.small ? 1.2 : 1.06)
    r.root.scale.setScalar(r.scale)
    r.root.position.set(a.x, a.up, r.z)
    // nghiêng mặt về phía người xem một chút; ăn mừng thì quay hẳn ra
    const along = ahead(this.name) && !stand
    const turn = along ? 0.12 : a.mood === 'win' && !a.run ? 1.25 : a.hold ? 0.75 : a.run ? 0.35 : 0.6
    const yaw = a.face > 0 ? -turn : Math.PI + turn
    if (Number.isNaN(r.yaw)) r.yaw = yaw
    r.yaw += (yaw - r.yaw) * ease(st.dt, 9)
    r.root.rotation.y = r.yaw
    const air = a.up > 0.05
    const step = Math.sin(a.run)
    const joy = a.mood === 'win'
    r.body.position.y = a.run ? Math.abs(Math.cos(a.run)) * 0.05 : joy && !air ? Math.abs(Math.sin(t / 130)) * 0.2 : Math.sin(t / 260) * 0.014 - 0.012
    // chân
    const near = along ? 1 : a.face // tay phải và chân phải nằm phía người xem
    r.legs.forEach((l, i) => {
      const q = i ? 1 : -1
      const lift = joy && !a.run && !air ? r.body.position.y : 0
      l.position.set(0, HIP + lift, q * 0.1)
      l.rotation.z = air ? (i ? 0.75 : -0.95) : a.run ? step * q * 0.85 : i ? 0.16 : -0.16
    })
    // tay vợt: góc như bản vẽ phẳng, số âm là đưa lên
    let ang = -0.75 + Math.sin(t / 260) * 0.05
    let wrist = 0.35
    let lean = a.run ? -0.12 : 0.02
    let free = a.run ? 2.2 + step * 0.5 : 1.9
    // mặt vợt xoay về phía người xem, đứng góc nào cũng thấy
    const facing = Math.cos(r.yaw) * Math.sin(this.view?.az ?? 0) - Math.sin(r.yaw) * Math.cos(this.view?.az ?? 0)
    let roll = near * (0.2 + Math.max(0, facing) * 1.15)
    let arc = 0
    if (joy) {
      ang = -1.25 + Math.sin(t / 110) * 0.35
      wrist = 0
      free = -1.3 - Math.sin(t / 110) * 0.35
    } else if (a.hold) {
      ang = 2.1
      free = 0.1
    } else if (a.mood === 'sad') {
      ang = 1.5
      wrist = 0.1
      free = 1.6
      lean = -0.14
    } else if (a.swing >= 0) {
      const k = a.swing < 0.4 ? 1 - (1 - a.swing / 0.4) ** 2 : 1
      const back = a.swing > 0.6 ? (a.swing - 0.6) / 0.4 : 0
      ang = a.high ? -2.7 + k * 2.9 : 2.3 - k * 3.2
      wrist = a.high ? -0.5 + k : 0.5 - k
      ang += (-0.75 - ang) * back
      wrist += (0.35 - wrist) * back
      lean = (a.high ? 0.28 - k * 0.55 : -0.2 + k * 0.25) * (1 - back)
      free = a.high ? -0.9 + k * 2.8 : 1.9
      roll = near * 0.8
      arc = Math.max(0, 1 - a.swing / 0.55)
    }
    r.body.rotation.z = lean
    r.armR.position.set(0.05, 0.75, near * 0.24)
    r.armR.rotation.set(0, -near * (joy ? 0.5 : a.swing >= 0 ? 0.1 : 0.42), -ang, 'YXZ')
    r.racket.rotation.set(roll, 0, -wrist * 0.6)
    r.racket.material = a.fire ? this.blaze : s.toon
    r.armL.position.set(0.02, 0.73, -near * 0.24)
    r.armL.rotation.set(0, near * (joy ? 0.5 : 0.25), -free, 'YXZ')
    r.arc.visible = arc > 0
    if (arc) {
      const m = r.arc.material as THREE.MeshBasicMaterial
      m.opacity = arc * 0.55
      m.color.set(a.fire ? '#ffb02e' : '#ffffff')
      // vệt quét theo sau vợt
      r.arc.position.z = near * 0.24
      r.arc.rotation.z = a.high ? -ang : -ang - 2.7
      const n = Math.max(1, Math.round(20 * clamp(a.swing / 0.4, 0, 1)))
      r.arc.geometry.setDrawRange(a.high ? 0 : (20 - n) * 6, n * 6)
    }
    // đầu nhìn theo cầu
    const b = st.ball
    const up = b && !joy && a.mood !== 'sad' ? clamp(Math.atan2(b.y - 1.1, Math.max(1, Math.abs(b.x - a.x))), -0.35, 0.6) : joy ? 0.1 : a.mood === 'sad' ? -0.3 : 0
    r.head.rotation.z += (up - lean * 0.6 - r.head.rotation.z) * ease(st.dt, 10)
    r.face.geometry = a.mood === 'sad' ? s.faces.sad : joy ? s.faces.win : a.swing >= 0 ? s.faces.swing : t % 3400 < 110 ? s.faces.blink : s.faces.play
    r.splat.visible = a.splat >= 0
    if (r.splat.visible) {
      r.splat.position.y = -a.splat * 0.12
      const k = Math.min(1, (1 - a.splat) * 4)
      r.splat.scale.set(1, k, k)
    }
    r.shadow.visible = stand || !this.renderer.shadowMap.enabled
    r.shadow.position.set(a.x, 0.012, r.z)
    r.shadow.scale.setScalar(r.scale * Math.max(0.4, 1 - a.up * 0.35))
  }

  /** Ai chạy vào đón cầu, ai lùi ra: chỉ là bề sâu cho đẹp mắt */
  private lanes(st: Stage) {
    const b = st.ball
    for (const team of [0, 1]) {
      const mates = st.actors.filter((a) => a.team === team)
      const side = team ? 1 : -1
      const catching = !!b && b.moving && Math.sign(b.land) === side && !mates.some((a) => a.p === b.by)
      const near = catching ? mates.reduce((m, a) => (Math.abs(a.x - b.land) < Math.abs(m.x - b.land) ? a : m), mates[0]) : null
      const meet = this.z0 + (this.z1 - this.z0) * 0.84
      mates.forEach((a, i) => {
        const r = this.rigs.get(a.p)
        if (!r) return
        let to = mates.length > 1 ? (i ? 0.8 : -0.9) : 0
        if (near === a) to = meet - 0.3
        else if (near) to = meet > 0 ? -1.05 : 1.05
        else if (b?.by === a.p && b.age < 350) to = r.z
        const max = st.dt * 3
        r.z += clamp((to - r.z) * ease(st.dt, 7), -max, max)
      })
    }
  }

  render(st: Stage, view: View, cssWidth: number, cssHeight: number) {
    if (this.lost) return
    this.name = view === 'mat' && st.winner >= 0 ? 'lung' : view
    this.fit(cssWidth, cssHeight)
    this.measure(st.dt)

    // người
    const here = new Set<number>()
    for (const [list, stand] of [[st.fans, true], [st.actors, false]] as const)
      for (const a of list) {
        here.add(a.p)
        this.rig(a, stand)
      }
    for (const [p, r] of this.rigs) if (!here.has(p)) this.drop(p, r)

    // cầu: đổi người đánh thì bay tiếp từ đúng bề sâu đang có
    const b = st.ball
    if (b && b.id !== this.flying) {
      const by = this.rigs.get(b.by)
      this.z0 = this.flying && Math.abs(this.ballZ - (by?.z ?? 0)) < 0.9 ? this.ballZ : (by?.z ?? 0) + 0.3
      this.z1 = (chance(b.id) * 2 - 1) * 1.35
      if (st.real) [this.z0, this.z1] = [b.z0, b.side]
      this.flying = b.id
      this.path = []
      this.thump = -1
    }
    if (!b) this.flying = ''
    if (st.real) for (const a of st.actors) this.rigs.get(a.p)!.z = a.z
    else this.lanes(st)
    for (const a of st.fans) this.pose(this.rigs.get(a.p)!, a, st, true)
    for (const a of st.actors) this.pose(this.rigs.get(a.p)!, a, st, false)

    this.shuttle.visible = this.ballShade.visible = !!b
    if (b) {
      this.ballZ = st.real ? b.z : this.z0 + (this.z1 - this.z0) * b.q
      const y = Math.max(0.07, b.y)
      this.shuttle.position.set(b.x, y, this.ballZ)
      const lie = b.moving ? Math.atan2((this.z1 - this.z0) * 0.5, Math.abs(b.land - b.x0) || 1) : 0.4
      this.shuttle.rotation.set(0, -Math.sign(Math.cos(b.ang)) * lie, b.ang, 'YZX')
      const away = Math.hypot(b.x - this.camera.position.x, this.ballZ - this.camera.position.z)
      // nhìn dọc sân thì cầu ở xa bé tí: nhỉnh lên một chút theo khoảng cách, còn lại nhờ vệt bay
      this.shuttle.scale.setScalar((st.small ? BIRDIE.small : BIRDIE.wide) * (ahead(this.name) ? clamp(away / 9, 0.8, 1.6) : 1))
      this.shuttle.material = b.hot ? this.blaze : this.shared.toon
      this.ballShade.position.set(b.x, 0.014, this.ballZ)
      this.ballShade.scale.setScalar(clamp(0.55 - b.y * 0.05, 0.28, 0.55))
      if (b.moving) this.path.push({ x: b.x, y, z: this.ballZ, t: st.pt })
      else if (this.thump < 0) this.thump = b.y < 0.1 ? st.pt : 0
    }
    this.path = this.path.filter((q) => st.pt - q.t < (b?.smash ? 360 : 300)).slice(-TRAIL)
    this.ribbon(b?.hot ?? false, b?.smash ?? false, st.small)

    const holder = st.actors.find((a) => a.hold)
    this.spare.visible = !!holder
    if (holder) {
      const r = this.rigs.get(holder.p)!
      r.root.updateMatrixWorld(true)
      r.hand.getWorldPosition(this.spare.position)
      this.spare.position.y -= 0.04
      this.spare.rotation.z = -Math.PI / 2
      this.spare.scale.setScalar(st.small ? BIRDIE.small : BIRDIE.wide)
    }

    this.mark.visible = !!st.mark
    if (st.mark) {
      this.mark.position.x = st.mark.x
      this.mark.position.z = st.real ? st.mark.z : this.z1
      this.mark.scale.setScalar(1 + Math.sin(st.pt / 120) * 0.1)
      this.markMat.color.set(st.mark.color)
    }
    const me = st.actors.find((a) => a.me)
    this.mine.visible = !!me
    if (me) {
      this.mine.position.x = me.x
      this.mine.position.z = this.rigs.get(me.p)!.z
    }
    this.box.visible = !!st.box
    if (st.box) {
      const { x, z } = st.box
      this.box.position.set((x[0] + x[1]) / 2, 0.012, (z[0] + z[1]) / 2)
      this.box.scale.set(x[1] - x[0], 1, z[1] - z[0])
      ;(this.box.material as THREE.MeshBasicMaterial).opacity = 0.35 + Math.sin(st.pt / 200) * 0.12
    }
    // vòng bụi chỗ cầu chạm sân
    const hit = this.thump > 0 ? (st.pt - this.thump) / 420 : 2
    this.ring.visible = hit < 1 && !!b
    if (this.ring.visible && b) {
      this.ring.position.set(b.x, 0.017, this.ballZ)
      this.ring.scale.setScalar(0.2 + hit * (b.smash ? 1.5 : 0.7))
      ;(this.ring.material as THREE.MeshBasicMaterial).opacity = 1 - hit
    }
    this.sway(st.net)
    this.toss(st)
    this.crowd.forEach((m, i) => (m.position.y = st.calm ? 0 : Math.abs(Math.sin(st.pt / 140 + i * 1.57)) * (st.winner >= 0 ? 0.16 : st.joy * 0.2)))
    this.party(st)
    this.aim(st, view)
    this.clear(st)
    ;(this.net.material as THREE.Material).opacity = ahead(this.name) ? 0.6 : 1 // nhìn qua lưới vẫn rõ sân bên kia
    this.front.visible = this.camera.position.z < 5
    this.renderer.render(this.scene, this.camera)
  }

  /** Nhìn từ mắt mình: đồng đội đứng ngay phía trước thì mờ đi cho khỏi che sân */
  private clear(st: Stage) {
    const eye = this.camera.position
    for (const a of st.actors) {
      const r = this.rigs.get(a.p)!
      const thin = this.hand.visible && !a.me && a.team === (st.mySide > 0 ? 1 : 0) && Math.hypot(a.x - eye.x, r.z - eye.z) < 3.2
      if (thin !== r.thin)
        r.root.traverse((o) => {
          const m = o as THREE.Mesh
          if (m.isMesh && m !== r.arc) m.material = thin ? this.veil : this.shared.toon
        })
      if (thin) r.racket.material = this.veil // pose() gán lại chất liệu vợt mỗi khung hình
      r.thin = thin
    }
  }

  private fit(w: number, h: number) {
    const px = Math.min(window.devicePixelRatio || 1, LEVELS[this.level].px)
    const key = `${w}x${h}@${px}`
    if (key === this.size || !w || !h) return
    this.size = key
    this.renderer.setPixelRatio(px)
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h
  }

  /** Đo nhịp khung hình: chậm lâu thì bớt nét, hết cỡ vẫn chậm thì xin về sân phẳng */
  private measure(dt: number) {
    this.times.push(dt)
    if (this.times.length < 40) return
    const mid = [...this.times].sort((a, b) => a - b)[20]
    this.times = []
    if (this.level < LEVELS.length - 1) {
      if (mid < 0.022) return
      this.level = mid > 0.05 ? LEVELS.length - 1 : this.level + 1
      const on = LEVELS[this.level].shadow
      if (this.renderer.shadowMap.enabled !== on) {
        this.renderer.shadowMap.enabled = on
        this.sun.castShadow = on
        this.scene.traverse((o) => {
          const m = (o as THREE.Mesh).material as THREE.Material | undefined
          if (m) m.needsUpdate = true
        })
      }
    } else if (mid > 0.05) this.onSlow()
  }

  /** Góc sau lưng hoặc từ mắt mình: lưới ở phía trước, phím lên là chạy tới, trái phải đúng tay */
  private ride(st: Stage, me: Actor) {
    const own = this.name === 'mat'
    const f = -(st.mySide || -1)
    const e = (this.eye ??= { x: me.x, z: me.z, pitch: 0, yaw: 0, fov: 0 })
    const k = own ? 1 : ease(st.dt, 5)
    e.x += (me.x - e.x) * k
    e.z += (me.z - e.z) * k
    const see = own ? this.fromEyes(st, me, f) : this.fromBehind(st, me, f)
    if (!e.fov) Object.assign(e, see)
    e.pitch += (see.pitch - e.pitch) * ease(st.dt, 6)
    e.yaw += (see.yaw - e.yaw) * ease(st.dt, 5)
    e.fov += (see.fov - e.fov) * ease(st.dt, see.fov > e.fov ? 9 : 1.5) // mở rộng nhanh, thu lại từ từ
    const sh = st.calm ? 0 : st.shake * 0.04
    const cam = this.camera
    cam.fov = e.fov
    cam.position.set(see.x + Math.sin(st.pt / 17) * sh, see.y + Math.cos(st.pt / 13) * sh, see.z)
    // f = 1: nhìn về +x; yaw dương là quay sang trái
    cam.rotation.set(e.pitch, (f > 0 ? -Math.PI / 2 : Math.PI / 2) + e.yaw, 0, 'YXZ')
    this.view = null
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    if (own) this.myHand(st, me)
  }

  /** Máy đứng cao sau vạch cuối sân: thấy trọn hai bên, người mình không che được đối thủ */
  private fromBehind(st: Stage, me: Actor, f: number) {
    const [back, y] = [10.5, 6.4]
    const angle = (x: number, h: number) => Math.atan2(h - y, Math.max(1, x * f + back))
    const b = st.ball
    let top = -0.2
    if (b) top = clamp(angle(b.x, b.y) + 0.05, top, 0.25)
    const low = Math.min(angle(-f * (HALF + 0.35), 0), angle(me.x, 0) - 0.03)
    return { x: -f * back, y, z: this.eye!.z * 0.3, pitch: (top + low) / 2, yaw: 0, fov: ((top - low) * 180) / Math.PI + 1 }
  }

  private fromEyes(st: Stage, me: Actor, f: number) {
    const b = st.ball
    // sát lưới thì lùi mắt lại một chút, không thì mép lưới che hết khung hình
    const [x, y, z] = [-f * Math.max(1.6, Math.abs(me.x)), 1.95 + me.up, me.z]
    let pitch = -0.16
    let yaw = clamp((z * f) / 9, -0.3, 0.3)
    if (b && b.moving) {
      const [ax, az] = [(b.x - x) * f, (this.ballZ - z) * f]
      const rise = Math.atan2(b.y - y, Math.max(1.2, Math.hypot(ax, az)))
      // giữ cầu trong khung mà không rời mắt khỏi sân quá nhiều
      if (rise > pitch + 0.3) pitch = Math.min(0.14, rise - 0.3)
      if (ax > 0.5) yaw += clamp((-Math.atan2(az, ax) - yaw) * 0.45, -0.4, 0.4)
    }
    return { x, y, z, pitch, yaw, fov: 68 }
  }

  private myHand(st: Stage, me: Actor) {
    const { look, shape: g } = this.rigs.get(me.p)!
    if (this.handLook !== look) {
      this.handLook = look
      const arm = new THREE.Mesh(g.arm, this.shared.toon)
      const racket = new THREE.Mesh(g.racket, this.shared.toon)
      racket.position.x = ARM + 0.02
      this.hand.clear()
      this.hand.add(arm, racket)
    }
    const h = this.hand
    ;(h.children[1] as THREE.Mesh).material = me.fire ? this.blaze : this.shared.toon
    // lúc nghỉ vợt ngả ra mép phải để không che cầu và đối thủ
    const REST = -0.85
    // 0 = vợt dựng đứng, âm là ngả về phía trước
    let tip = -0.35 + Math.sin(st.pt / 300) * 0.03
    let side = REST
    if (me.swing >= 0) {
      const k = me.swing < 0.4 ? 1 - (1 - me.swing / 0.4) ** 2 : 1
      const back = me.swing > 0.6 ? (me.swing - 0.6) / 0.4 : 0
      tip = me.high ? 0.5 - k * 2 : -2.7 + k * 2.2
      tip += (-0.35 - tip) * back
      side = REST + Math.sin(Math.min(1, me.swing / 0.6) * Math.PI) * 1.05
    } else if (me.hold) tip = -2.3
    else if (me.run) tip += Math.sin(me.run) * 0.06
    h.position.set(0.62, -0.7 + (me.run ? Math.abs(Math.cos(me.run)) * 0.03 : 0), -0.95)
    h.rotation.set(tip, 0, Math.PI / 2 + side, 'XYZ')
    if (me.hold) {
      this.spare.position.set(-0.28, -0.34, -1)
      this.camera.localToWorld(this.spare.position)
    }
  }

  private aim(st: Stage, name: View) {
    const v = VIEWS[name]
    const b = st.ball
    const me = st.actors.find((a) => a.me)
    const riding = ahead(name) && !!me && st.winner < 0
    this.hand.visible = riding && name === 'mat'
    for (const a of st.actors) this.rigs.get(a.p)!.root.visible = !(a.me && this.hand.visible)
    if (this.hand.visible) this.mine.visible = false
    if (riding) return this.ride(st, me!)
    this.eye = null
    this.camera.fov = FOV
    const side = st.mySide || -1
    let x = 0
    let y = 1.62
    let w: number = v.w
    let az = -v.az * -side
    let pitch: number = v.pitch
    const stars = st.winner >= 0 ? st.actors.filter((a) => a.team === st.winner) : []
    if (stars.length) {
      // hết trận: lại gần người thắng, lượn nhẹ
      x = (stars.reduce((q, a) => q + a.x, 0) / stars.length) * 0.8
      w = 3.7
      y = 1.25
      az = st.calm ? 0 : Math.sin(st.pt / 2600) * 0.5
      pitch = 0.17
    } else {
      const xs = [me ? me.x : 0]
      if (b) xs.push(b.x, clamp(b.land, -HALF - 0.6, HALF + 0.6))
      const mid = (Math.min(...xs) + Math.max(...xs)) / 2
      x = mid * v.follow
      if (b && b.y > 3.4) {
        w += Math.min(1.3, (b.y - 3.4) * 0.65)
        y += Math.min(0.55, (b.y - 3.4) * 0.3)
      }
      // lùi máy vừa đủ để luôn thấy trọn mọi người, cầu và chỗ cầu rơi
      const tall = Math.tan((FOV * Math.PI) / 360)
      const half = tall * this.camera.aspect
      const see = (px: number, py: number, pz: number) => {
        const [dx, dy] = [px - x, py - y]
        const across = Math.abs(dx * Math.cos(az) - pz * Math.sin(az))
        const ahead = -dx * Math.sin(az) * Math.cos(pitch) - dy * Math.sin(pitch) - pz * Math.cos(az) * Math.cos(pitch)
        const rise = Math.abs(dy * Math.cos(pitch) - (dx * Math.sin(az) + pz * Math.cos(az)) * Math.sin(pitch))
        w = Math.max(w, Math.min(10, Math.max(across / 0.86, (rise / 0.94) * this.camera.aspect) - ahead * half))
      }
      for (const [cx, cz] of CORNERS) see(cx, 0, cz)
      for (const a of st.actors) see(a.x, 0, this.rigs.get(a.p)?.z ?? 0)
      if (b) {
        see(b.x, Math.min(b.y, 4.3), this.ballZ)
        if (st.mark) see(b.land, 0, this.z1)
      }
    }
    const c = (this.view ??= { x, y, w, az, pitch })
    const slow = ease(st.dt, st.calm ? 1.2 : 2.4)
    c.x += (x - c.x) * slow
    c.y += (y - c.y) * slow
    c.w += (w - c.w) * (w > c.w ? ease(st.dt, 5) : slow) // lùi ra nhanh, tiến vào từ từ
    c.az += (az - c.az) * ease(st.dt, 1.8)
    c.pitch += (pitch - c.pitch) * slow
    const d = c.w / (Math.tan((FOV * Math.PI) / 360) * this.camera.aspect)
    const sh = st.calm ? 0 : st.shake * 0.07
    this.camera.position.set(c.x + Math.sin(c.az) * Math.cos(c.pitch) * d + Math.sin(st.pt / 17) * sh, c.y + Math.sin(c.pitch) * d + Math.cos(st.pt / 13) * sh, Math.cos(c.az) * Math.cos(c.pitch) * d)
    this.camera.lookAt(c.x, c.y, 0)
    this.camera.updateProjectionMatrix()
    this.camera.updateMatrixWorld()
  }

  private ribbon(hot: boolean, smash: boolean, small: boolean) {
    const n = this.path.length
    this.trail.visible = n > 1
    if (n < 2) return
    const eye = this.camera.position
    const pos = this.trail.geometry.attributes.position as THREE.BufferAttribute
    const col = this.trail.geometry.attributes.color as THREE.BufferAttribute
    const c = new THREE.Color()
    this.path.forEach((q, i) => {
      const a = this.path[Math.max(0, i - 1)]
      const e = this.path[Math.min(n - 1, i + 1)]
      // bề rộng của vệt luôn nằm ngang với mắt nhìn
      const d = new THREE.Vector3(e.x - a.x, e.y - a.y, e.z - a.z).cross(new THREE.Vector3(eye.x - q.x, eye.y - q.y, eye.z - q.z)).normalize()
      const k = i / (n - 1)
      // càng xa mắt vệt càng rộng ra để trên màn hình vẫn đủ nhìn
      const far = clamp(Math.hypot(eye.x - q.x, eye.y - q.y, eye.z - q.z) / 10, 0.5, 1.5)
      const half = (smash ? 0.11 : 0.075) * k * far * (small ? 1.3 : 1)
      d.multiplyScalar(half)
      pos.setXYZ(i * 2, q.x + d.x, q.y + d.y, q.z + d.z)
      pos.setXYZ(i * 2 + 1, q.x - d.x, q.y - d.y, q.z - d.z)
      if (hot) c.setRGB(1, 0.12 + k * 0.45, 0.02)
      else c.set('#fff0a0')
      for (const o of [0, 1]) col.setXYZW(i * 2 + o, c.r, c.g, c.b, k * (smash ? 0.95 : 0.8))
    })
    pos.needsUpdate = col.needsUpdate = true
    this.trail.geometry.setDrawRange(0, (n - 1) * 6)
  }

  private swayed = false
  private sway(v: number) {
    if (!v && !this.swayed) return
    this.swayed = !!v
    const p = this.net.geometry.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) p.setX(i, this.netRest[i * 3] + v * 1.6 * Math.cos((this.netRest[i * 3 + 2] / (WIDE * 2 + 0.2)) * Math.PI))
    p.needsUpdate = true
  }

  private toss(st: Stage) {
    const live = new Set<string>()
    for (const f of st.funs) {
      const [a, b] = [this.rigs.get(f.from), this.rigs.get(f.to)]
      if (f.kind !== 'throw' || !a || !b) continue
      live.add(f.id)
      let m = this.tossed.get(f.id)
      if (!m) {
        m = new THREE.Mesh(f.flower ? this.flower : this.tomato, this.shared.toon)
        this.tossed.set(f.id, m)
        this.scene.add(m)
      }
      m.position.lerpVectors(a.root.position, b.root.position, f.p)
      m.position.y += 0.9 + 0.25 * f.p + Math.sin(f.p * Math.PI) * 1.3
      m.rotation.set(f.p * 7, 0, f.p * 9)
      m.scale.setScalar(1.2)
    }
    for (const [id, m] of this.tossed)
      if (!live.has(id)) {
        this.scene.remove(m)
        this.tossed.delete(id)
      }
  }

  /** Pháo giấy mừng đội thắng */
  private party(st: Stage) {
    this.confetti.visible = st.winner >= 0 && !st.calm
    if (!this.confetti.visible) return
    const o = new THREE.Object3D()
    const cx = this.view?.x ?? 0
    for (let i = 0; i < CONFETTI; i++) {
      const r = (i * 0.61803) % 1
      const q = (i * 0.7549) % 1
      const f = (st.pt / (2600 + r * 1800) + q) % 1
      o.position.set(cx + (r - 0.5) * 9 + Math.sin(st.pt / 500 + i) * 0.25, 4.6 * (1 - f), (q - 0.5) * 5)
      o.rotation.set(st.pt / 190 + i, st.pt / 270 + i * 2, 0)
      o.updateMatrix()
      this.confetti.setMatrixAt(i, o.matrix)
    }
    this.confetti.instanceMatrix.needsUpdate = true
  }

  /** Đổi chỗ trong sân sang chỗ trên khung vẽ chữ */
  private project(x: number, y: number, z: number, small: boolean): Spot | null {
    const v = new THREE.Vector3(x, y, z).applyMatrix4(this.camera.matrixWorldInverse)
    const depth = -v.z
    if (depth < 0.6) return null
    v.applyMatrix4(this.camera.projectionMatrix)
    const s = VIEW_H / (2 * Math.tan((this.camera.fov * Math.PI) / 360) * depth)
    return { x: (v.x * VIEW_W) / 2, y: ((1 - v.y) * VIEW_H) / 2 - UP, s: clamp(s, 0.75, 1.15) * (small ? 1.45 : 1) }
  }
  place(st: Stage) {
    return (seat: number, h: number): Spot | null => {
      const r = this.rigs.get(seat)
      if (!r) return null
      const p = r.root.position
      // nhìn từ mắt mình thì chữ của mình hiện ở mép dưới, không cần tên
      const tag = h > 1.7 && h < 2
      if (!r.root.visible) return tag ? null : { x: -2.2, y: 0.2, s: 1 }
      // nhìn dọc sân thì tên nằm dưới chân, chừa chỗ trên đầu cho cầu
      if (tag && ahead(this.name)) {
        const foot = this.project(p.x, 0, p.z, st.small)
        return foot && { ...foot, y: foot.y + 0.24 * foot.s }
      }
      const at = this.project(p.x, p.y + Math.min(h, 1.5) * r.scale, p.z, st.small)
      if (!at) return null
      // phần trên đầu tính theo cỡ chữ để không đè lên mặt
      if (h > 1.5) at.y -= (h - 1.5) * at.s
      return at
    }
  }
  hit(st: Stage) {
    return (x: number, y: number, z: number): Spot => this.project(x, y, st.real ? z : this.z0, st.small) ?? { x: 0, y: y > this.camera.position.y ? -99 : 99, s: 1 }
  }

  /** Số đo cho kiểm thử */
  info() {
    const { calls, triangles } = this.renderer.info.render
    // góc sân nào đang lọt ra ngoài khung
    const cut = CORNERS.filter(([x, z]) => new THREE.Vector3(x, 0, z).project(this.camera).toArray().some((v) => Math.abs(v) > 1)).length
    return { calls, triangles, level: this.level, cut }
  }

  dispose() {
    this.lost = true
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh
      m.geometry?.dispose()
      for (const q of m.material ? [m.material].flat() : []) {
        ;(q as THREE.MeshBasicMaterial).map?.dispose()
        q.dispose()
      }
      if (o instanceof THREE.InstancedMesh) o.dispose()
    })
    for (const b of this.bodies.values()) Object.values(b).forEach((g: THREE.BufferGeometry) => g.dispose())
    for (const g of [...Object.values(this.shared.faces), this.shared.splat, this.shared.arc, this.shared.disc, this.tomato, this.flower]) g.dispose()
    this.shared.toon.gradientMap?.dispose()
    this.shared.toon.dispose()
    this.blaze.dispose()
    this.veil.dispose()
    this.sun.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
  }
}
