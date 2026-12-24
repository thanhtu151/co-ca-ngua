import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { STABLE, STAIR, globalIndex, inStairs, onPath, type LegalMove, type MoveInfo, type Room } from '../game/engine'
import { stableBox, stepsBetween } from '../game/board'
import { hexPoints, stablePoly, type Pt } from '../game/board6'
import { GEO4, GEO6, HEX_ROT, type Geo } from './geo'
import { HEX_FACE, HEX_RIM, drawHexFace } from './hexFace'
import { COLORS } from '../theme'
import { sfx } from '../sound'
import { HEAD_Y, addFace, addHead } from '../look/head3d'
import { Kit } from '../look/kit3d'
import { encode, lookOf } from '../look/look'
import { BASE_TOP, createBodyMat, createHorseGeoms, createSeatMats, type HorseGeoms } from './horse'
import { FACE_SIZE, drawBoardFace, drawBoom, drawCenterLabel, drawWood } from './textures'

export interface ViewPreset {
  name: string
  phi: number
  dist: number
}

export const PRESETS: ViewPreset[] = [
  { name: 'Góc người chơi', phi: 0.82, dist: 40 },
  { name: 'Nhìn từ trên', phi: 0.0001, dist: 27 },
]

export interface SceneProps {
  room: Room
  movable: LegalMove[]
  shields?: boolean[]
  gifts?: boolean
  viewSeat: number
}

export interface SceneCallbacks {
  onPick?: (horse: number) => void
  onKick?: () => void
}

const STEP_MS = 150
const FLY_MS = 760
const DOME_H = 0.068
const PIECE_SCALE = 1.1

const tmpV = new THREE.Vector3()
const tmpC = new THREE.Color()

function world(p: Pt, y = 0, out = new THREE.Vector3()) {
  return out.set(p.x, y, p.y)
}

function restY(pos: number) {
  if (onPath(pos)) return DOME_H
  if (inStairs(pos)) return 0.012
  return 0.004
}

function nextPos(pos: number, GATE: number): number | null {
  if (pos === STABLE) return 0
  if (pos < GATE) return pos + 1
  if (pos === GATE) return STAIR + 1
  if (pos < STAIR + 6) return pos + 1
  return null
}

/** Góc quay quanh trục y để mõm ngựa (trục +x cục bộ) hướng theo (dx, dz) */
function headingOf(dx: number, dz: number) {
  return Math.atan2(-dz, dx)
}

function restHeading(geo: Geo, seat: number, horse: number, pos: number) {
  const here = world(geo.at(seat, horse, pos))
  const np = nextPos(pos, geo.spec.gate)
  if (np === null || pos === STABLE) return headingOf(-here.x, -here.z)
  const there = world(geo.at(seat, horse, np))
  return headingOf(there.x - here.x, there.z - here.z)
}

function lerpAngle(a: number, b: number, t: number) {
  let d = (b - a) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return a + d * t
}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)

function roundedRectShape<T extends THREE.Path = THREE.Shape>(hw: number, hh: number, r: number, shape: T = new THREE.Shape() as unknown as T): T {
  shape.moveTo(-hw + r, -hh)
  shape.lineTo(hw - r, -hh)
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r)
  shape.lineTo(hw, hh - r)
  shape.quadraticCurveTo(hw, hh, hw - r, hh)
  shape.lineTo(-hw + r, hh)
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r)
  shape.lineTo(-hw, -hh + r)
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh)
  return shape
}

/** Đa giác bo góc nằm trên mặt bàn (y của mặt bàn thành -y của Shape vì flatExtrude lật trục) */
function polyShape<T extends THREE.Path = THREE.Shape>(pts: Pt[], r: number[], shape: T = new THREE.Shape() as unknown as T): T {
  const n = pts.length
  pts.forEach((p, i) => {
    const a = pts[(i + n - 1) % n]
    const b = pts[(i + 1) % n]
    const la = Math.hypot(a.x - p.x, a.y - p.y)
    const lb = Math.hypot(b.x - p.x, b.y - p.y)
    const x0 = p.x + ((a.x - p.x) / la) * r[i]
    const y0 = p.y + ((a.y - p.y) / la) * r[i]
    if (i) shape.lineTo(x0, -y0)
    else shape.moveTo(x0, -y0)
    shape.quadraticCurveTo(p.x, -p.y, p.x + ((b.x - p.x) / lb) * r[i], -(p.y + ((b.y - p.y) / lb) * r[i]))
  })
  shape.closePath()
  return shape
}
const hexShape = <T extends THREE.Path = THREE.Shape>(apothem: number, r: number, shape?: T) => polyShape(hexPoints(apothem, HEX_ROT), Array(6).fill(r), shape)

/** Extruded theo trục y (nằm phẳng trên mặt bàn), đáy tại y = y0 */
function flatExtrude(shape: THREE.Shape, depth: number, bevel: number, y0: number, curveSegments = 12) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments,
  })
  g.rotateX(-Math.PI / 2)
  g.computeBoundingBox()
  g.translate(0, y0 - g.boundingBox!.min.y, 0)
  return g
}

interface Piece {
  seat: number
  horse: number
  anchor: THREE.Group
  body: THREE.Group
  mat: THREE.MeshPhysicalMaterial
  ring: THREE.Mesh
  shield: THREE.Group
  heading: number
  hitMeshes: THREE.Mesh[]
  horseHead: THREE.Mesh[] // ẩn khi người chơi chọn nhân vật khác
  hero: THREE.Mesh | null
}

interface MoveAnim {
  mv: MoveInfo
  path: THREE.Vector3[]
  t0: number
  lastIdx: number
  landed: boolean
  fly?: { t0: number; from: THREE.Vector3; to: THREE.Vector3; heading: number }
}

interface Effect {
  obj: THREE.Object3D
  mat: THREE.Material & { opacity: number }
  t0: number
  dur: number
  update: (k: number) => void
}

export class BoardScene {
  private wrap: HTMLElement
  private geo: Geo
  readonly canvas: HTMLCanvasElement
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(36, 1, 0.5, 300)
  private controls: OrbitControls
  private ro: ResizeObserver
  private raf = 0
  private disposed = false
  private lastRender = 0
  private lastTick = 0
  private dirty = true
  private disposables: { dispose: () => void }[] = []

  private geoms: HorseGeoms
  private pieces: Piece[] = []
  private dressed: number[] = [] // nhân vật đang hiện ở từng ghế
  private heroMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.3 })
  private disp: number[][] = []
  private animSeq = -1
  private anim: MoveAnim | null = null
  private effects: Effect[] = []
  private settling = false

  private faceCanvas = document.createElement('canvas')
  private faceTex: THREE.CanvasTexture
  private faceKey = ''
  private labelCanvas = document.createElement('canvas')
  private labelTex: THREE.CanvasTexture
  private boomTex: THREE.CanvasTexture
  private domes!: THREE.InstancedMesh
  private domeCells: number[] = []
  private giftBoxes!: THREE.InstancedMesh
  private giftRibbons!: THREE.InstancedMesh
  private stableGlow: THREE.Mesh[] = []
  private keyLight: THREE.DirectionalLight
  private target: THREE.Group
  private targetMat: THREE.MeshBasicMaterial
  private targetRingMat: THREE.MeshBasicMaterial
  private ringGeo = new THREE.RingGeometry(0.43, 0.53, 48)
  private dustGeo = new THREE.RingGeometry(0.32, 0.44, 40)

  private props: SceneProps | null = null
  private cb: SceneCallbacks = {}
  private movableMap = new Map<number, LegalMove>()
  private hover: number | null = null
  private pointer = new THREE.Vector2()
  private raycaster = new THREE.Raycaster()
  private downAt: { x: number; y: number } | null = null

  private viewSeat = -1
  private preset = 0
  private fitAspect = 0
  private theta = 0
  private camTween: { t0: number; dur: number; from: THREE.Spherical; to: THREE.Spherical; fromT: THREE.Vector3; toT: THREE.Vector3 } | null = null

  constructor(wrap: HTMLElement, big = false) {
    this.wrap = wrap
    this.geo = big ? GEO6 : GEO4
    this.canvas = document.createElement('canvas')
    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:none'
    this.canvas.setAttribute('aria-label', 'Bàn cờ cá ngựa 3D')
    this.canvas.setAttribute('role', 'img')
    wrap.prepend(this.canvas)

    const r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    r.outputColorSpace = THREE.SRGBColorSpace
    r.toneMapping = THREE.ACESFilmicToneMapping
    r.toneMappingExposure = 0.9
    r.shadowMap.enabled = true
    // PCFSoftShadowMap đã bị bỏ trong three r18x: PCFShadowMap + radius cho bóng mềm
    r.shadowMap.type = THREE.PCFShadowMap
    r.setClearColor(0x000000, 0)
    this.renderer = r

    const pmrem = new THREE.PMREMGenerator(r)
    const room = new RoomEnvironment()
    const env = pmrem.fromScene(room, 0.04).texture
    room.dispose()
    pmrem.dispose()
    this.scene.environment = env
    this.scene.environmentIntensity = 0.38
    this.disposables.push(env)

    // ánh sáng
    const hemi = new THREE.HemisphereLight(0xfff3df, 0x6b4a2a, 0.35)
    this.scene.add(hemi)
    const key = new THREE.DirectionalLight(0xfff1dc, 2.0)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    const sc = key.shadow.camera
    sc.left = -15
    sc.right = 15
    sc.top = 15
    sc.bottom = -15
    sc.near = 1
    sc.far = 60
    key.shadow.bias = -0.0004
    key.shadow.normalBias = 0.025
    key.shadow.radius = 3
    this.scene.add(key, key.target)
    this.keyLight = key
    const rim = new THREE.DirectionalLight(0xcfe3ff, 0.5)
    rim.position.set(10, 8, -12)
    this.scene.add(rim)

    this.controls = new OrbitControls(this.camera, this.canvas)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.enablePan = false
    this.controls.minDistance = 14
    this.controls.maxDistance = 36
    this.controls.minPolarAngle = 0
    this.controls.maxPolarAngle = 1.2
    this.controls.rotateSpeed = 0.6
    this.controls.zoomSpeed = 0.8
    this.controls.addEventListener('start', () => (this.camTween = null))

    // mặt bàn & khung
    const wood = document.createElement('canvas')
    wood.width = wood.height = 512
    drawWood(wood)
    const woodTex = new THREE.CanvasTexture(wood)
    woodTex.colorSpace = THREE.SRGBColorSpace
    woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping
    woodTex.repeat.set(0.045, 0.045)
    woodTex.offset.set(0.5, 0.5)
    woodTex.anisotropy = 4
    this.disposables.push(woodTex)
    const woodMat = new THREE.MeshPhysicalMaterial({ map: woodTex, roughness: 0.5, clearcoat: 0.55, clearcoatRoughness: 0.25 })
    const woodDark = new THREE.MeshPhysicalMaterial({ map: woodTex, color: 0x8a5a36, roughness: 0.55, clearcoat: 0.4 })

    const slab = new THREE.Mesh(flatExtrude(big ? hexShape(HEX_RIM + 0.72, 1.9) : roundedRectShape(9.75, 9.75, 1.0), 0.55, 0.12, -0.82, 10), woodDark)
    slab.receiveShadow = true
    slab.castShadow = true
    const rimShape = big ? hexShape(HEX_RIM + 0.72, 1.9) : roundedRectShape(9.75, 9.75, 1.0)
    rimShape.holes.push(big ? hexShape(HEX_RIM + 0.05, 1.35, new THREE.Path()) : roundedRectShape(9.05, 9.05, 0.55, new THREE.Path()))
    const frame = new THREE.Mesh(flatExtrude(rimShape, 0.16, 0.08, -0.02, 10), woodMat)
    frame.castShadow = true
    frame.receiveShadow = true
    this.scene.add(slab, frame)

    // bóng đổ xuống "bàn" vô hình
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.28 }))
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.82
    ground.receiveShadow = true
    this.scene.add(ground)

    this.faceCanvas.width = this.faceCanvas.height = big ? 2560 : 2048
    this.faceTex = new THREE.CanvasTexture(this.faceCanvas)
    this.faceTex.colorSpace = THREE.SRGBColorSpace
    this.faceTex.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy())
    this.disposables.push(this.faceTex)
    let faceGeo: THREE.BufferGeometry = new THREE.PlaneGeometry(FACE_SIZE, FACE_SIZE)
    if (big) {
      faceGeo = new THREE.ShapeGeometry(hexShape(HEX_RIM + 0.2, 1.4), 12)
      const uv = faceGeo.getAttribute('uv') as THREE.BufferAttribute
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / HEX_FACE + 0.5, uv.getY(i) / HEX_FACE + 0.5)
    }
    const face = new THREE.Mesh(faceGeo, new THREE.MeshStandardMaterial({ map: this.faceTex, roughness: 0.82 }))
    face.rotation.x = -Math.PI / 2
    face.receiveShadow = true
    this.scene.add(face)

    this.buildCells()
    this.buildCenter()
    this.buildStables()

    this.labelCanvas.width = this.labelCanvas.height = 512
    this.labelTex = new THREE.CanvasTexture(this.labelCanvas)
    this.labelTex.colorSpace = THREE.SRGBColorSpace
    this.disposables.push(this.labelTex)
    const label = new THREE.Mesh(new THREE.PlaneGeometry(big ? 3.3 : 2.7, big ? 3.3 : 2.7), new THREE.MeshBasicMaterial({ map: this.labelTex, transparent: true, depthWrite: false, toneMapped: false }))
    label.rotation.x = -Math.PI / 2
    label.position.y = 0.42
    label.renderOrder = 2
    this.scene.add(label)

    const boom = document.createElement('canvas')
    boom.width = boom.height = 256
    drawBoom(boom)
    this.boomTex = new THREE.CanvasTexture(boom)
    this.boomTex.colorSpace = THREE.SRGBColorSpace
    this.disposables.push(this.boomTex)

    // điểm đến khi rê chuột
    this.target = new THREE.Group()
    this.targetMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.4, depthWrite: false })
    this.targetRingMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false })
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.44, 40), this.targetMat)
    const ring = new THREE.Mesh(this.ringGeo, this.targetRingMat)
    disc.rotation.x = ring.rotation.x = -Math.PI / 2
    disc.renderOrder = ring.renderOrder = 3
    this.target.add(disc, ring)
    this.target.visible = false
    this.scene.add(this.target)

    // quân cờ
    this.geoms = createHorseGeoms()
    this.buildPieces()

    // tương tác
    this.canvas.addEventListener('pointermove', this.onPointerMove)
    this.canvas.addEventListener('pointerdown', this.onPointerDown)
    this.canvas.addEventListener('pointerup', this.onPointerUp)
    this.canvas.addEventListener('pointerleave', this.onPointerLeave)
    this.controls.addEventListener('change', this.markDirty)

    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(wrap)
    this.resize()
    this.raf = requestAnimationFrame(this.loop)
    // vẽ lại chữ khi phông web đã tải xong
    document.fonts?.ready.then(() => {
      if (this.disposed || !this.props) return
      this.faceKey = ''
      this.update(this.props)
    })
  }

  // ---------- dựng cảnh ----------

  private buildCells() {
    const prof = [
      new THREE.Vector2(0.42, 0),
      new THREE.Vector2(0.415, 0.025),
      new THREE.Vector2(0.38, 0.048),
      new THREE.Vector2(0.3, 0.062),
      new THREE.Vector2(0.15, 0.067),
      new THREE.Vector2(0, DOME_H),
    ]
    const geo = new THREE.LatheGeometry(prof, 40)
    const mat = new THREE.MeshPhysicalMaterial({ roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.15 })
    const cells: number[] = []
    for (let g = 0; g < this.geo.spec.loop; g++) if (this.geo.gate(g) < 0) cells.push(g)
    this.domeCells = cells
    const inst = new THREE.InstancedMesh(geo, mat, cells.length)
    const m = new THREE.Matrix4()
    cells.forEach((g, i) => {
      m.makeTranslation(world(this.geo.loop(g)))
      inst.setMatrixAt(i, m)
    })
    inst.receiveShadow = true
    inst.castShadow = true
    this.domes = inst
    this.scene.add(inst)

    // hộp quà
    const box = new RoundedBoxGeometry(0.34, 0.26, 0.34, 2, 0.05)
    box.translate(0, DOME_H + 0.13, 0)
    const lid = new RoundedBoxGeometry(0.4, 0.08, 0.4, 2, 0.03)
    lid.translate(0, DOME_H + 0.29, 0)
    const boxGeo = mergeGeometries([box, lid])!
    box.dispose()
    lid.dispose()
    const r1 = new THREE.BoxGeometry(0.075, 0.355, 0.42)
    r1.translate(0, DOME_H + 0.165, 0)
    const r2 = new THREE.BoxGeometry(0.42, 0.355, 0.075)
    r2.translate(0, DOME_H + 0.165, 0)
    const bow1 = new THREE.TorusGeometry(0.07, 0.022, 8, 20)
    bow1.rotateY(Math.PI / 4)
    bow1.translate(0.06, DOME_H + 0.39, 0.06)
    const bow2 = bow1.clone()
    bow2.translate(-0.12, 0, -0.12)
    const ribGeo = mergeGeometries([r1, r2, bow1, bow2])!
    ;[r1, r2, bow1, bow2].forEach((g) => g.dispose())
    this.giftBoxes = new THREE.InstancedMesh(boxGeo, new THREE.MeshPhysicalMaterial({ color: 0xe2483d, roughness: 0.35, clearcoat: 0.7 }), this.geo.spec.gifts.length)
    this.giftRibbons = new THREE.InstancedMesh(ribGeo, new THREE.MeshPhysicalMaterial({ color: 0xffd760, roughness: 0.3, metalness: 0.6 }), this.geo.spec.gifts.length)
    this.giftBoxes.castShadow = this.giftRibbons.castShadow = true
    this.scene.add(this.giftBoxes, this.giftRibbons)
  }

  private paintCells(gifts: boolean, occupied: Set<number>) {
    this.domeCells.forEach((g, i) => {
      const so = this.geo.start(g)
      if (gifts && this.geo.spec.gifts.includes(g)) tmpC.set('#F2B93B')
      else if (so >= 0) tmpC.set(COLORS[so].main)
      else tmpC.set(COLORS[this.geo.owner(g)].light).lerp(new THREE.Color(COLORS[this.geo.owner(g)].main), 0.38)
      this.domes.setColorAt(i, tmpC)
    })
    this.domes.instanceColor!.needsUpdate = true
    const m = new THREE.Matrix4()
    this.geo.spec.gifts.forEach((g, i) => {
      const show = gifts && !occupied.has(g)
      const p = world(this.geo.loop(g))
      m.makeRotationY(0.35 + i * 0.7).setPosition(p)
      if (!show) m.scale(new THREE.Vector3(0, 0, 0))
      this.giftBoxes.setMatrixAt(i, m)
      this.giftRibbons.setMatrixAt(i, m)
    })
    this.giftBoxes.instanceMatrix.needsUpdate = true
    this.giftRibbons.instanceMatrix.needsUpdate = true
    this.giftBoxes.computeBoundingSphere()
    this.giftRibbons.computeBoundingSphere()
  }

  private buildCenter() {
    const oct = (R: number) => {
      if (this.geo.big) return hexShape(R * 1.16, 0.25)
      const s = new THREE.Shape()
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i * Math.PI) / 4
        if (i === 0) s.moveTo(R * Math.cos(a), R * Math.sin(a))
        else s.lineTo(R * Math.cos(a), R * Math.sin(a))
      }
      s.closePath()
      return s
    }
    const gold = new THREE.MeshPhysicalMaterial({ color: 0xf0c04a, metalness: 0.85, roughness: 0.28, clearcoat: 0.5 })
    const red = new THREE.MeshPhysicalMaterial({ color: 0xb8201a, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3 })
    const baseO = new THREE.Mesh(flatExtrude(oct(1.72), 0.12, 0.05, 0, this.geo.big ? 6 : 1), gold)
    const top = new THREE.Mesh(flatExtrude(oct(1.5), 0.14, 0.07, 0.12, this.geo.big ? 6 : 1), red)
    baseO.castShadow = top.castShadow = true
    baseO.receiveShadow = top.receiveShadow = true
    this.scene.add(baseO, top)
  }

  private buildStables() {
    const glowCanvas = document.createElement('canvas')
    glowCanvas.width = glowCanvas.height = 256
    const ctx = glowCanvas.getContext('2d')!
    const U = 256 / 8
    ctx.shadowColor = 'rgba(255,184,30,1)'
    ctx.shadowBlur = U * 0.45
    ctx.strokeStyle = 'rgba(255,205,70,1)'
    ctx.lineWidth = U * 0.16
    for (let k = 0; k < 3; k++) {
      ctx.beginPath()
      ctx.roundRect(U * 0.62, U * 0.62, U * 6.76, U * 6.76, U * 0.75)
      ctx.stroke()
    }
    const glowTex = new THREE.CanvasTexture(glowCanvas)
    glowTex.colorSpace = THREE.SRGBColorSpace
    this.disposables.push(glowTex)
    const rimShape = roundedRectShape(3.25, 3.25, 0.6)
    rimShape.holes.push(roundedRectShape(3.08, 3.08, 0.48, new THREE.Path()))
    const rimGeo = flatExtrude(rimShape, 0.06, 0.03, 0, 8)
    if (this.geo.big) {
      for (let s = 0; s < this.geo.spec.seats; s++) {
        const rim = polyShape(stablePoly(s, HEX_ROT, 0.2), [0.7, 0.6, 1.1, 0.6])
        rim.holes.push(polyShape(stablePoly(s, HEX_ROT, 0.34), [0.65, 0.52, 1.0, 0.52], new THREE.Path()))
        const rimMesh = new THREE.Mesh(flatExtrude(rim, 0.06, 0.03, 0, 8), new THREE.MeshPhysicalMaterial({ color: COLORS[s].dark, roughness: 0.35, clearcoat: 0.8 }))
        rimMesh.castShadow = rimMesh.receiveShadow = true
        const halo = polyShape(stablePoly(s, HEX_ROT, 0.02), [0.75, 0.65, 1.15, 0.65])
        halo.holes.push(polyShape(stablePoly(s, HEX_ROT, 0.42), [0.6, 0.48, 0.95, 0.48], new THREE.Path()))
        const glow = new THREE.Mesh(new THREE.ShapeGeometry(halo, 8), new THREE.MeshBasicMaterial({ color: 0xffd54a, transparent: true, depthWrite: false, toneMapped: false, opacity: 0 }))
        glow.rotation.x = -Math.PI / 2
        glow.position.y = 0.13
        glow.renderOrder = 1
        glow.visible = false
        this.stableGlow.push(glow)
        this.scene.add(rimMesh, glow)
      }
      return
    }
    for (let s = 0; s < this.geo.spec.seats; s++) {
      const b = stableBox(s)
      const cx = b.c + 3.5 - 8.5
      const cz = b.r + 3.5 - 8.5
      const rimMesh = new THREE.Mesh(rimGeo, new THREE.MeshPhysicalMaterial({ color: COLORS[s].dark, roughness: 0.35, clearcoat: 0.8 }))
      rimMesh.position.set(cx, 0, cz)
      rimMesh.castShadow = rimMesh.receiveShadow = true
      const glow = new THREE.Mesh(
        new THREE.PlaneGeometry(8, 8),
        new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0 }),
      )
      glow.rotation.x = -Math.PI / 2
      glow.position.set(cx, 0.03, cz)
      glow.renderOrder = 1
      glow.visible = false
      this.stableGlow.push(glow)
      this.scene.add(rimMesh, glow)
    }
  }

  private buildPieces() {
    const seatMats = createSeatMats()
    const eyeMat = new THREE.MeshPhysicalMaterial({ color: 0x1d130a, roughness: 0.12, clearcoat: 1 })
    const blazeMat = new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.5, side: THREE.DoubleSide })
    const goldMat = new THREE.MeshPhysicalMaterial({ color: 0xf3c64f, metalness: 0.9, roughness: 0.25 })
    const shieldGeo = new THREE.SphereGeometry(0.6, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2)
    shieldGeo.scale(1, 1.85, 1)
    const shieldRingGeo = new THREE.TorusGeometry(0.6, 0.03, 8, 48)
    shieldRingGeo.rotateX(Math.PI / 2)
    const shieldMat = new THREE.MeshPhysicalMaterial({
      color: 0x7cc0ff,
      emissive: 0x2f7fd8,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.22,
      roughness: 0.05,
      clearcoat: 1,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const shieldRingMat = new THREE.MeshBasicMaterial({ color: 0x4aa3ff, transparent: true, opacity: 0.85, toneMapped: false })
    const G = this.geoms
    for (let s = 0; s < this.geo.spec.seats; s++) {
      for (let h = 0; h < this.geo.spec.horses; h++) {
        const anchor = new THREE.Group()
        const body = new THREE.Group()
        const mat = createBodyMat(s)
        const mk = (g: THREE.BufferGeometry, m: THREE.Material, cast = true) => {
          const mesh = new THREE.Mesh(g, m)
          mesh.castShadow = cast
          mesh.receiveShadow = true
          body.add(mesh)
          return mesh
        }
        const meshes = [mk(G.base, mat), mk(G.head, mat), mk(G.mane, seatMats[s].mane), mk(G.trim, goldMat, false)]
        const eyes = mk(G.eyes, eyeMat, false)
        const blaze = mk(G.blaze, blazeMat, false)
        const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: COLORS[s].main, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }))
        ring.rotation.x = -Math.PI / 2
        ring.position.y = 0.02
        ring.visible = false
        const shield = new THREE.Group()
        const dome = new THREE.Mesh(shieldGeo, shieldMat)
        dome.renderOrder = 4
        const sring = new THREE.Mesh(shieldRingGeo, shieldRingMat)
        sring.position.y = 0.03
        shield.add(dome, sring)
        shield.visible = false
        anchor.add(body, ring, shield)
        anchor.userData = { seat: s, horse: h }
        meshes.forEach((m) => (m.userData = { seat: s, horse: h }))
        const pos = world(this.geo.at(s, h, STABLE))
        anchor.position.copy(pos)
        const heading = restHeading(this.geo, s, h, STABLE)
        body.rotation.y = heading
        body.scale.setScalar(PIECE_SCALE)
        anchor.visible = false
        this.scene.add(anchor)
        this.pieces.push({ seat: s, horse: h, anchor, body, mat, ring, shield, heading, hitMeshes: meshes, horseHead: [meshes[1], meshes[2], eyes, blaze], hero: null })
      }
    }
  }

  // ---------- cập nhật từ React ----------

  setCallbacks(cb: SceneCallbacks) {
    this.cb = cb
  }

  /** Người đã chọn nhân vật thì đầu nhân vật thay cho đầu ngựa trên đế màu ghế */
  private dressPieces() {
    for (let s = 0; s < this.geo.spec.seats; s++) {
      const look = lookOf(s)
      const code = look ? encode(look) : 0
      if (this.dressed[s] === code || (!code && !this.dressed[s])) continue
      this.dressed[s] = code
      const mine = this.pieces.filter((p) => p.seat === s)
      mine[0].hero?.geometry.dispose()
      const geo = look && addFace(addHead(new Kit(), look, COLORS[s].main)).build().translate(0, -HEAD_Y, 0)
      for (const p of mine) {
        if (p.hero) {
          p.body.remove(p.hero)
          p.hitMeshes = p.hitMeshes.filter((m) => m !== p.hero)
          p.hero = null
        }
        for (const m of p.horseHead) m.visible = !geo
        if (!geo) continue
        p.hero = new THREE.Mesh(geo, this.heroMat)
        p.hero.position.y = BASE_TOP - 0.01 + HEAD_Y
        p.hero.rotation.order = 'YZX'
        p.hero.castShadow = p.hero.receiveShadow = true
        p.hero.userData = { seat: s, horse: p.horse }
        p.body.add(p.hero)
        p.hitMeshes = [...p.hitMeshes, p.hero]
      }
    }
  }

  update(p: SceneProps) {
    const prev = this.props
    this.props = p
    const room = p.room
    const game = room.game
    const gifts = !!p.gifts

    if (p.viewSeat !== this.viewSeat) {
      const first = this.viewSeat < 0
      this.viewSeat = p.viewSeat
      this.theta = this.viewTheta()
      this.fitAspect = this.camera.aspect
      this.applyPreset(!first)
    }

    // texture mặt bàn
    const names = room.seats.map((_, s) => room.seats[s]?.name || COLORS[s].name)
    const key = names.join('|') + gifts + this.theta
    if (key !== this.faceKey) {
      this.faceKey = key
      ;(this.geo.big ? drawHexFace : drawBoardFace)(this.faceCanvas, { names, gifts, textAngle: -this.theta })
      this.faceTex.needsUpdate = true
      drawCenterLabel(this.labelCanvas, -this.theta)
      this.labelTex.needsUpdate = true
    }

    for (const pc of this.pieces) pc.anchor.visible = !!room.seats[pc.seat]
    this.dressPieces()

    // đồng bộ vị trí / hoạt ảnh
    if (!game) {
      this.disp = Array.from({ length: this.geo.spec.seats }, () => Array(this.geo.spec.horses).fill(STABLE))
      this.anim = null
    } else {
      const mv = game.lastMove
      if (this.animSeq < 0) this.animSeq = mv?.seq ?? 0
      if (mv && mv.seq > this.animSeq) {
        this.animSeq = mv.seq
        this.startMove(mv, game.horses)
      } else if (!this.anim) {
        this.disp = game.horses.map((r) => [...r])
      }
    }

    const turn = game && game.phase !== 'over' ? game.turn : -1
    this.stableGlow.forEach((g, s) => (g.visible = s === turn))
    this.movableMap = new Map(turn >= 0 ? p.movable.map((m) => [m.horse, m]) : [])
    if (this.hover !== null && !this.movableMap.has(this.hover)) this.setHover(null)

    const occupied = new Set<number>()
    if (game) for (let s = 0; s < this.geo.spec.seats; s++) for (let h = 0; h < this.geo.spec.horses; h++) if (room.seats[s] && onPath(this.disp[s]?.[h])) occupied.add(globalIndex(s, this.disp[s][h], this.geo.spec.loop))
    if (!prev || prev.gifts !== p.gifts || !this.anim) this.paintCells(gifts, occupied)

    this.settling = true
    this.markDirty()
  }

  /** Hướng máy ảnh: chuồng của người xem ở gần nhất. Bàn 6 người đứng góc trên màn hình dọc, nằm ngang trên màn hình rộng */
  private viewTheta() {
    if (!this.geo.big) return ((3 - this.viewSeat) * Math.PI) / 2
    const deg = HEX_ROT + this.viewSeat * 60 + (this.camera.aspect < 1 ? 30 : 0)
    return Math.PI / 2 - (deg * Math.PI) / 180
  }

  setPreset(i: number) {
    this.preset = i
    this.applyPreset(true)
  }

  private presetPose() {
    const p0 = PRESETS[this.preset]
    // bàn lục giác rộng hơn: nhìn cao hơn một chút để ô và ngựa to rõ
    const pr = this.geo.big && p0.phi > 0.1 ? { ...p0, phi: this.camera.aspect < 1 ? 0.5 : 0.62 } : p0
    // tìm khoảng cách nhỏ nhất (và độ dịch tâm nhìn) để cả bàn nằm gọn trong khung hình
    const cam = new THREE.PerspectiveCamera(this.camera.fov, this.camera.aspect, 0.5, 200)
    const corners: THREE.Vector3[] = []
    if (this.geo.big) for (const h of hexPoints(HEX_RIM + 0.6, HEX_ROT)) for (const y of [-0.82, 0.9]) corners.push(new THREE.Vector3(h.x, y, h.y))
    else for (const x of [-9.95, 9.95]) for (const z of [-9.95, 9.95]) for (const y of [-0.82, 0.9]) corners.push(new THREE.Vector3(x, y, z))
    const p = new THREE.Vector3()
    // trả về chiều cao bàn trên màn hình (NDC) nếu vừa khung, ngược lại -1
    const fits = (sph: THREE.Spherical, t: THREE.Vector3) => {
      cam.position.setFromSpherical(sph).add(t)
      cam.lookAt(t)
      cam.updateMatrixWorld()
      let lo = Infinity
      let hi = -Infinity
      for (const c of corners) {
        p.copy(c).project(cam)
        if (Math.abs(p.x) > 0.93) return -1
        lo = Math.min(lo, p.y)
        hi = Math.max(hi, p.y)
      }
      if (hi > 0.86 || lo < -0.96 || Math.abs(lo + hi) > 0.1) return -1
      return hi - lo
    }
    const leans = pr.phi < 0.1 ? [0] : Array.from({ length: 45 }, (_, i) => -4 + i * 0.25)
    let best: { sph: THREE.Spherical; t: THREE.Vector3; span: number } | null = null
    for (const lean of leans) {
      const t = new THREE.Vector3(Math.sin(this.theta) * lean, 0, Math.cos(this.theta) * lean)
      for (let d = 12; d < 90; d += 0.25) {
        const sph = new THREE.Spherical(d, pr.phi, this.theta)
        const span = fits(sph, t)
        if (span > 0) {
          if (!best || span > best.span) best = { sph, t, span }
          break
        }
      }
    }
    return best ?? { sph: new THREE.Spherical(pr.dist, pr.phi, this.theta), t: new THREE.Vector3() }
  }

  private applyPreset(animate: boolean) {
    const { sph, t } = this.presetPose()
    this.controls.maxDistance = Math.max(30, sph.radius * 1.4)
    // đèn chính đi theo góc nhìn: từ sau-trái người xem
    const lp = new THREE.Vector3(-7, 16, 9).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.theta)
    this.keyLight.position.copy(lp)
    this.keyLight.target.position.set(0, 0, 0)
    if (!animate) {
      this.controls.target.copy(t)
      this.camera.position.setFromSpherical(sph).add(t)
      this.camera.lookAt(t)
      this.controls.update()
      this.markDirty()
      return
    }
    const from = new THREE.Spherical().setFromVector3(tmpV.copy(this.camera.position).sub(this.controls.target))
    this.camTween = { t0: performance.now(), dur: 850, from, to: sph, fromT: this.controls.target.clone(), toT: t }
    this.markDirty()
  }

  private startMove(mv: MoveInfo, horses: number[][]) {
    if (!this.disp.length) this.disp = horses.map((r) => [...r])
    const base = this.disp.map((r) => [...r])
    base[mv.seat][mv.horse] = mv.from
    if (mv.kicked) base[mv.kicked.seat][mv.kicked.horse] = mv.kicked.from
    this.disp = base
    // ngựa bị đá trước đó (nếu còn bay) về ngay vị trí
    const steps = stepsBetween(mv.from, mv.to, this.geo.spec.gate)
    const path = [world(this.geo.at(mv.seat, mv.horse, mv.from), restY(mv.from))]
    for (const p of steps) path.push(world(this.geo.at(mv.seat, mv.horse, p), restY(p)))
    this.anim = { mv, path, t0: performance.now(), lastIdx: -1, landed: false }
    this.setHover(null)
  }

  private finishAnim() {
    this.anim = null
    const g = this.props?.room.game
    if (g) this.disp = g.horses.map((r) => [...r])
    if (this.props) {
      const occupied = new Set<number>()
      for (let s = 0; s < this.geo.spec.seats; s++) for (let h = 0; h < this.geo.spec.horses; h++) if (this.props.room.seats[s] && onPath(this.disp[s][h])) occupied.add(globalIndex(s, this.disp[s][h], this.geo.spec.loop))
      this.paintCells(!!this.props.gifts, occupied)
    }
    this.settling = true
  }

  /** Tránh để ngựa quay thẳng vào / quay lưng về phía người xem: xoay chéo để thấy rõ dáng đầu ngựa */
  private viewHeading(h: number) {
    // hướng mõm (cos h, -sin h); hướng nhìn của máy ảnh trên mặt bàn = -(sin θ, cos θ)
    const dot = (x: number) => Math.abs(Math.cos(x) * Math.sin(this.theta) - Math.sin(x) * Math.cos(this.theta))
    if (dot(h) <= 0.6) return h
    for (const o of [0.35, 0.7, 1.05, 1.4]) {
      if (dot(h + o) <= 0.6) return h + o
      if (dot(h - o) <= 0.6) return h - o
    }
    return h
  }

  // ---------- hiệu ứng ----------

  private addDust(at: THREE.Vector3, seat: number) {
    const mat = new THREE.MeshBasicMaterial({ color: COLORS[seat].light, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false })
    const m = new THREE.Mesh(this.dustGeo, mat)
    m.rotation.x = -Math.PI / 2
    m.position.copy(at).setY(at.y + 0.02)
    this.scene.add(m)
    this.effects.push({
      obj: m,
      mat,
      t0: performance.now(),
      dur: 480,
      update: (k) => {
        m.scale.setScalar(1 + k * 1.4)
        mat.opacity = 0.9 * (1 - k)
      },
    })
  }

  private addBoom(at: THREE.Vector3) {
    const mat = new THREE.SpriteMaterial({ map: this.boomTex, transparent: true, depthTest: false, toneMapped: false })
    const sp = new THREE.Sprite(mat)
    sp.position.copy(at).setY(1.6)
    sp.renderOrder = 10
    this.scene.add(sp)
    this.effects.push({
      obj: sp,
      mat,
      t0: performance.now(),
      dur: 900,
      update: (k) => {
        const pop = k < 0.25 ? easeInOut(k / 0.25) * 1.15 : 1.15 - (k - 0.25) * 0.2
        sp.scale.setScalar(2.1 * pop)
        mat.rotation = Math.sin(k * 10) * 0.08
        mat.opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3
      },
    })
  }

  // ---------- tương tác ----------

  private markDirty = () => {
    this.dirty = true
  }

  private pickAt(clientX: number, clientY: number): number | null {
    if (!this.movableMap.size || this.anim) return null
    const turn = this.props?.room.game?.turn ?? -1
    const rect = this.canvas.getBoundingClientRect()
    this.pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
    this.raycaster.setFromCamera(this.pointer, this.camera)
    const objs: THREE.Object3D[] = []
    for (const p of this.pieces) if (p.seat === turn && this.movableMap.has(p.horse) && p.anchor.visible) objs.push(...p.hitMeshes)
    const hit = this.raycaster.intersectObjects(objs, false)[0]
    if (hit) return hit.object.userData.horse as number
    // chạm gần quân (dễ bấm trên điện thoại): so khoảng cách trên mặt bàn
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.3)
    const pt = this.raycaster.ray.intersectPlane(plane, tmpV)
    if (!pt) return null
    let best: number | null = null
    let bd = 0.55
    for (const p of this.pieces) {
      if (p.seat !== turn || !this.movableMap.has(p.horse)) continue
      const d = Math.hypot(p.anchor.position.x - pt.x, p.anchor.position.z - pt.z)
      if (d < bd) {
        bd = d
        best = p.horse
      }
    }
    return best
  }

  private setHover(h: number | null) {
    if (this.hover === h) return
    this.hover = h
    this.canvas.style.cursor = h !== null ? 'pointer' : ''
    const turn = this.props?.room.game?.turn ?? -1
    const mv = h !== null ? this.movableMap.get(h) : undefined
    if (mv && turn >= 0) {
      const c = this.geo.at(turn, mv.horse, mv.to)
      world(c, restY(mv.to) + 0.012, this.target.position)
      this.targetMat.color.set(COLORS[turn].main)
      this.targetRingMat.color.set(COLORS[turn].dark)
      this.target.visible = true
    } else this.target.visible = false
    this.markDirty()
  }

  private onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.buttons) return
    this.setHover(this.pickAt(e.clientX, e.clientY))
  }

  private onPointerLeave = () => this.setHover(null)

  private onPointerDown = (e: PointerEvent) => {
    this.downAt = { x: e.clientX, y: e.clientY }
  }

  private onPointerUp = (e: PointerEvent) => {
    const d = this.downAt
    this.downAt = null
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) return
    const h = this.pickAt(e.clientX, e.clientY) ?? (e.pointerType === 'mouse' ? this.hover : null)
    if (h !== null) {
      this.setHover(null)
      this.cb.onPick?.(h)
    }
  }

  private resize() {
    const w = Math.max(1, this.wrap.clientWidth)
    const h = Math.max(1, this.wrap.clientHeight)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    // màn hình dọc: kéo lùi máy ảnh để bàn vẫn vừa khung
    this.camera.fov = w / h < 1 ? Math.min(65, 36 / Math.max(0.55, w / h)) : 36
    this.camera.updateProjectionMatrix()
    if (this.viewSeat >= 0 && Math.abs(w / h - this.fitAspect) > 0.02) {
      this.fitAspect = w / h
      this.theta = this.viewTheta()
      this.applyPreset(false)
      if (this.geo.big && this.props) this.update(this.props) // chữ trên bàn xoay theo hướng nhìn mới
    }
    this.markDirty()
    this.render()
  }

  // ---------- vòng lặp ----------

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop)
    const now = performance.now()
    const ctrlChanged = this.controls.update()
    const active = this.dirty || ctrlChanged || !!this.anim || this.effects.length > 0 || !!this.camTween || this.settling || this.hover !== null
    const pulse = this.movableMap.size > 0 || this.stableGlow.some((g) => g.visible)
    const interval = active ? 0 : pulse ? 1000 / 30 : 1000 / 4
    if (now - this.lastRender < interval - 1) return
    this.tick(now)
    this.render()
    this.lastRender = now
  }

  /** Đầu nhân vật luôn quay mặt, hơi ngửa về phía người xem để nhìn từ trên xuống vẫn nhận ra */
  private faceViewer() {
    for (const p of this.pieces) {
      if (!p.hero) continue
      p.hero.getWorldPosition(tmpV).sub(this.camera.position).negate()
      const up = Math.atan2(tmpV.y, Math.hypot(tmpV.x, tmpV.z))
      p.hero.rotation.y = Math.atan2(-tmpV.z, tmpV.x) - p.body.rotation.y
      p.hero.rotation.z = Math.min(0.75, Math.max(0, up * 0.7))
    }
  }

  private render() {
    this.dirty = false
    this.faceViewer()
    this.renderer.render(this.scene, this.camera)
  }

  private tick(now: number) {
    const dt = Math.min(0.1, this.lastTick ? (now - this.lastTick) / 1000 : 0.016)
    this.lastTick = now
    const t = now / 1000

    // camera tween
    if (this.camTween) {
      const ct = this.camTween
      const k = Math.min(1, (now - ct.t0) / ct.dur)
      const e = easeInOut(k)
      const s = new THREE.Spherical(
        ct.from.radius + (ct.to.radius - ct.from.radius) * e,
        ct.from.phi + (ct.to.phi - ct.from.phi) * e,
        lerpAngle(ct.from.theta, ct.to.theta, e),
      )
      this.controls.target.lerpVectors(ct.fromT, ct.toT, e)
      this.camera.position.setFromSpherical(s).add(this.controls.target)
      this.camera.lookAt(this.controls.target)
      if (k >= 1) {
        this.camTween = null
        this.controls.update()
      }
    }

    // hoạt ảnh nước đi
    const a = this.anim
    let movingKey = -1
    let flyingKey = -1
    if (a) {
      const mv = a.mv
      movingKey = mv.seat * this.geo.spec.horses + mv.horse
      const n = a.path.length - 1
      const e = now - a.t0 - 60
      const mp = this.pieces[movingKey]
      if (!a.landed) {
        if (e < 0) {
          mp.anchor.position.copy(a.path[0])
        } else {
          const idx = Math.min(n - 1, Math.floor(e / STEP_MS))
          const frac = Math.min(1, (e - idx * STEP_MS) / STEP_MS)
          if (idx > a.lastIdx) {
            if (a.lastIdx >= 0 || idx > 0) sfx.step()
            a.lastIdx = idx
          }
          const p0 = a.path[idx]
          const p1 = a.path[idx + 1]
          const dist = Math.hypot(p1.x - p0.x, p1.z - p0.z)
          mp.anchor.position.lerpVectors(p0, p1, easeInOut(frac))
          mp.anchor.position.y += Math.sin(Math.PI * frac) * (0.42 + 0.1 * dist)
          const target = headingOf(p1.x - p0.x, p1.z - p0.z)
          mp.heading = lerpAngle(mp.heading, target, Math.min(1, dt * 18))
          mp.body.rotation.y = mp.heading
          mp.body.rotation.z = Math.sin(Math.PI * frac) * 0.18
          const sq = frac > 0.85 ? 1 - (frac - 0.85) * 0.6 : 1
          mp.body.scale.set(PIECE_SCALE, PIECE_SCALE * sq, PIECE_SCALE)
          if (e >= n * STEP_MS) {
            a.landed = true
            sfx.step()
            mp.anchor.position.copy(a.path[n])
            mp.body.rotation.z = 0
            mp.body.scale.setScalar(PIECE_SCALE)
            this.disp[mv.seat][mv.horse] = mv.to
            this.addDust(a.path[n], mv.seat)
            if (mv.kicked) {
              sfx.kick()
              this.addBoom(a.path[n])
              this.cb.onKick?.()
              const kp = this.pieces[mv.kicked.seat * this.geo.spec.horses + mv.kicked.horse]
              a.fly = {
                t0: now,
                from: kp.anchor.position.clone(),
                to: world(this.geo.at(mv.kicked.seat, mv.kicked.horse, STABLE), restY(STABLE)),
                heading: kp.heading,
              }
              this.disp[mv.kicked.seat][mv.kicked.horse] = STABLE
            } else {
              if (inStairs(mv.to)) sfx.home()
              this.finishAnim()
            }
          }
        }
      }
      if (a.fly && this.anim) {
        const kv = a.mv.kicked!
        flyingKey = kv.seat * this.geo.spec.horses + kv.horse
        const kp = this.pieces[flyingKey]
        const k = Math.min(1, (now - a.fly.t0) / FLY_MS)
        const ek = easeInOut(k)
        kp.anchor.position.lerpVectors(a.fly.from, a.fly.to, ek)
        kp.anchor.position.y += Math.sin(Math.PI * k) * 2.6
        kp.heading = a.fly.heading + ek * Math.PI * 4
        kp.body.rotation.y = kp.heading
        kp.body.rotation.x = Math.sin(Math.PI * k) * 0.9
        if (k >= 1) {
          kp.body.rotation.x = 0
          kp.heading = restHeading(this.geo, kv.seat, kv.horse, STABLE) + Math.PI * 4
          this.addDust(a.fly.to, kv.seat)
          this.finishAnim()
        }
      }
    }

    // các quân còn lại: trượt mượt về chỗ
    let settling = false
    const turn = this.props?.room.game && this.props.room.game.phase !== 'over' ? this.props.room.game.turn : -1
    const shields = this.props?.shields
    const pulse = 0.5 + 0.5 * Math.sin(t * 5)
    for (let i = 0; i < this.pieces.length; i++) {
      const p = this.pieces[i]
      const pos = this.disp[p.seat]?.[p.horse] ?? STABLE
      const can = !this.anim && p.seat === turn && this.movableMap.has(p.horse)
      if (i !== movingKey && i !== flyingKey) {
        const tgt = world(this.geo.at(p.seat, p.horse, pos), restY(pos), tmpV)
        const k = 1 - Math.exp(-dt * 14)
        const d = p.anchor.position.distanceTo(tgt)
        if (d > 0.002) {
          p.anchor.position.lerp(tgt, k)
          settling = true
        } else p.anchor.position.copy(tgt)
        const hh = this.viewHeading(restHeading(this.geo, p.seat, p.horse, pos))
        const nh = lerpAngle(p.heading, hh, Math.min(1, dt * 8))
        if (Math.abs(nh - p.heading) > 0.001) settling = true
        p.heading = nh
        p.body.rotation.y = nh
        // nếu hoạt ảnh trước bị cắt ngang (nước đi mới tới quá nhanh) thì dựng ngựa đứng lại
        const kr = 1 - Math.exp(-dt * 16)
        for (const ax of ['x', 'z'] as const) {
          const r = p.body.rotation[ax]
          if (Math.abs(r) > 0.001) {
            p.body.rotation[ax] = r * (1 - kr)
            settling = true
          } else p.body.rotation[ax] = 0
        }
        // nhún khi có thể đi
        const hovered = can && this.hover === p.horse
        const bob = can ? Math.abs(Math.sin(t * 4.2 + p.horse * 0.6)) * (hovered ? 0.22 : 0.12) : 0
        p.body.position.y = bob
        const sc = PIECE_SCALE * (hovered ? 1.1 : 1)
        p.body.scale.set(sc, sc, sc)
      }
      p.mat.emissiveIntensity = can ? 0.12 + 0.28 * pulse : 0
      p.ring.visible = can
      if (can) {
        p.ring.scale.setScalar(1 + 0.12 * pulse)
        ;(p.ring.material as THREE.MeshBasicMaterial).opacity = 0.55 + 0.4 * pulse
      }
      p.shield.visible = !!shields?.[p.seat] && onPath(pos)
    }
    this.settling = settling

    // vòng sáng chuồng đang tới lượt
    for (const g of this.stableGlow) if (g.visible) (g.material as THREE.MeshBasicMaterial).opacity = 0.5 + 0.3 * Math.sin(t * 2.4)

    if (this.target.visible) {
      this.target.scale.setScalar(1 + 0.08 * pulse)
      this.targetMat.opacity = 0.3 + 0.25 * pulse
    }

    // hiệu ứng
    this.effects = this.effects.filter((ef) => {
      const k = (now - ef.t0) / ef.dur
      if (k >= 1) {
        this.scene.remove(ef.obj)
        ef.mat.dispose()
        return false
      }
      ef.update(k)
      return true
    })
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.ro.disconnect()
    this.canvas.removeEventListener('pointermove', this.onPointerMove)
    this.canvas.removeEventListener('pointerdown', this.onPointerDown)
    this.canvas.removeEventListener('pointerup', this.onPointerUp)
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave)
    this.controls.removeEventListener('change', this.markDirty)
    this.controls.dispose()
    const geos = new Set<THREE.BufferGeometry>()
    const mats = new Set<THREE.Material>()
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.geometry) geos.add(m.geometry)
      if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => mats.add(x))
      if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose()
    })
    geos.forEach((g) => g.dispose())
    mats.forEach((m) => m.dispose())
    this.ringGeo.dispose()
    this.dustGeo.dispose()
    this.disposables.forEach((d) => d.dispose())
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.canvas.remove()
  }
}
