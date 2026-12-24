// Bàn cờ Tỉ Phú 3D. Chỉ vẽ: nhận trạng thái đang hiển thị, đặt nhà, quân và hiệu ứng, trả lại ô được bấm.
// Trục x sang phải, y lên trên, z về phía người xem; một ô dài 1. Chỉ vẽ lại khi có gì đổi để máy đỡ nóng.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { lookOf } from '../../look/look'
import { SEAT_COLORS } from './Art'
import type { BoardCam } from './camera'
import { COLS, ROWS, cell, inTile } from './geo'
import { EMOTES, fullGroup, rentOf } from './logic'
import { N, groupTiles, worldOf } from './map'
import { coin, diorama, house, landmark, token } from './models3d'
import { placeTokens, type Fx, type MapProps, type Spot3 } from './motion'

const FOV = 20
const PITCH = { full: 1.1, near: 0.9, street: 0.52, far: 0.84 } // góc nhìn xuống, tính bằng radian
const TOP = 0.16 // mặt ô cao hơn mặt bàn chừng này
const LEAN = 0.5 // nhà cửa ngả về sau chừng này để mặt trước quay về phía người xem
const PX = 256 // cỡ một ô trên tấm ảnh chữ
const GROUND = ['#a9d977', '#dcd8c6', '#3b3a6b']
const BIG = 1.35 // nhà và địa danh trên ô phóng to chừng này
const MAX_COINS = 40
const vec = ([x, y, z]: Spot3) => new THREE.Vector3(x - COLS / 2, TOP + z / 94, y - 0.15 - ROWS / 2)
const mix = (c: string, to: string, k: number) => '#' + new THREE.Color(c).lerp(new THREE.Color(to), k).getHexString()

interface Opts {
  phone: boolean
  onSlow: () => void // máy không theo kịp
  onLost: () => void // card hình bỏ cuộc
}
interface Anim {
  from: number
  ms: number
  step: (k: number) => void
  end: () => void
}
interface Pawn {
  body: THREE.Mesh
  ring: THREE.Mesh
  look: string
  turn: number
  mood: { k: 'joy' | 'sad'; at: number } | null
  said: number
}

export class Board3D {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(FOV, 1.5, 0.5, 80)
  private sun = new THREE.DirectionalLight('#fff0d6', 1.85)
  private toon: THREE.MeshToonMaterial
  private bodies: THREE.InstancedMesh
  private face = document.createElement('canvas')
  private faceMap: THREE.CanvasTexture
  private glow: THREE.InstancedMesh
  private marks: (THREE.Mesh | null)[] = Array(N).fill(null)
  private markKey: string[] = Array(N).fill('')
  private table: THREE.MeshLambertMaterial
  private middle: THREE.Mesh[] = []
  private pawns = new Map<number, Pawn>()
  private anims: Anim[] = []
  private coinGeo = coin()
  private coins: THREE.Mesh[] = []
  private ringGeo = new THREE.RingGeometry(0.175, 0.215, 32).rotateX(-Math.PI / 2)
  private paperGeo = new THREE.BoxGeometry(0.09, 0.09, 0.015)
  private paper = new THREE.MeshBasicMaterial()
  private puffGeo = new THREE.SphereGeometry(0.07, 10, 8)
  private resize: ResizeObserver
  private p: MapProps
  private cam: BoardCam
  private opts: Opts
  private raf = 0
  private far = 18
  private seen = { x: COLS / 2, y: ROWS / 2, k: 1, pitch: PITCH.full }
  private drawn = { map: -1, face: '' }
  private dirty = true
  private lost = false
  private level: number
  private pace = { at: 0, sum: 0, n: 0, last: 0 }
  private calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  private host: HTMLElement

  constructor(host: HTMLElement, cam: BoardCam, p: MapProps, opts: Opts) {
    this.host = host
    this.cam = cam
    this.p = p
    this.opts = opts
    this.level = opts.phone ? 1 : 0
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }))
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFShadowMap
    r.shadowMap.autoUpdate = false
    host.appendChild(r.domElement)
    r.domElement.addEventListener('webglcontextlost', this.onLost)
    r.domElement.addEventListener('click', this.onClick)

    const steps = new THREE.DataTexture(new Uint8Array([135, 200, 255]), 3, 1, THREE.RedFormat)
    steps.needsUpdate = true
    this.toon = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: steps })
    this.sun.position.set(-4, 10, 5)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 1536)
    Object.assign(this.sun.shadow.camera, { left: -6.5, right: 6.5, top: 5, bottom: -5, near: 2, far: 20 })
    this.sun.shadow.bias = -0.002
    this.sun.shadow.normalBias = 0.02
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#cdb99a', 1.75), this.sun)

    // mặt bàn gỗ và nền giữa
    const wood = new THREE.Mesh(new RoundedBoxGeometry(COLS + 0.24, 0.34, ROWS + 0.24, 3, 0.12), new THREE.MeshLambertMaterial({ color: '#f0d9a0' }))
    wood.position.y = -0.17
    this.table = new THREE.MeshLambertMaterial()
    const mid = new THREE.Mesh(new RoundedBoxGeometry(COLS - 2.08, 0.1, ROWS - 2.08, 3, 0.05), this.table)
    mid.position.y = 0.03
    wood.receiveShadow = mid.receiveShadow = true

    // 28 ô: thân ô tô màu chủ, mặt ô là một tấm ảnh chung có tên và giá
    this.bodies = new THREE.InstancedMesh(new RoundedBoxGeometry(0.95, TOP, 0.95, 3, 0.05), new THREE.MeshLambertMaterial(), N)
    this.bodies.castShadow = this.bodies.receiveShadow = true
    const at = new THREE.Matrix4()
    const tops: number[] = []
    const uv: number[] = []
    const idx: number[] = []
    for (let i = 0; i < N; i++) {
      const [cx, cy] = inTile(i, 0.5, 0.5)
      const [x, z] = [cx - COLS / 2, cy - ROWS / 2]
      this.bodies.setMatrixAt(i, at.makeTranslation(x, TOP / 2, z))
      const [u, v] = [(i % 7) / 7, 1 - Math.floor(i / 7) / 4]
      const h = 0.465
      tops.push(x - h, TOP + 0.004, z - h, x + h, TOP + 0.004, z - h, x - h, TOP + 0.004, z + h, x + h, TOP + 0.004, z + h)
      uv.push(u, v, u + 1 / 7, v, u, v - 1 / 4, u + 1 / 7, v - 1 / 4)
      idx.push(i * 4, i * 4 + 2, i * 4 + 1, i * 4 + 1, i * 4 + 2, i * 4 + 3)
    }
    this.face.width = PX * 7
    this.face.height = PX * 4
    this.faceMap = new THREE.CanvasTexture(this.face)
    this.faceMap.colorSpace = THREE.SRGBColorSpace
    this.faceMap.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy())
    const topGeo = new THREE.BufferGeometry()
    topGeo.setAttribute('position', new THREE.Float32BufferAttribute(tops, 3))
    topGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    topGeo.setIndex(idx)
    topGeo.computeVertexNormals()
    const top = new THREE.Mesh(topGeo, new THREE.MeshLambertMaterial({ map: this.faceMap, transparent: true }))
    top.receiveShadow = true

    // lớp sáng trên những ô đang chọn được
    this.glow = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.93, 0.93).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffc928', transparent: true, depthWrite: false }), N)
    this.glow.count = 0
    this.glow.frustumCulled = false
    this.scene.add(wood, mid, this.bodies, top, this.glow)

    this.resize = new ResizeObserver(() => this.fit())
    this.resize.observe(host)
    this.fit()
    this.update(p)
    // phông chữ tải xong sau thì viết lại mặt ô
    void document.fonts?.ready.then(() => {
      this.drawn.face = ''
      if (!this.lost) this.update(this.p)
    })
    this.raf = requestAnimationFrame(this.frame)
  }

  // ---------------------------------------------------------------- nhận trạng thái

  update(p: MapProps) {
    this.p = p
    const { s } = p
    this.dirty = true
    const tiles = worldOf(s.map).tiles
    const fresh = this.drawn.map !== s.map
    if (fresh) {
      this.drawn.map = s.map
      this.table.color.set(GROUND[s.map])
      for (const m of this.middle) {
        this.scene.remove(m)
        m.geometry.dispose()
        if (m.material !== this.toon) (m.material as THREE.Material).dispose()
      }
      const view = diorama(s.map)
      this.middle = view.plates.map(({ color, geo }) => {
        const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color }))
        m.receiveShadow = true
        this.scene.add(m)
        return m
      })
      this.middle.push(this.solid(view.models))
    }
    this.paint()

    const busy = new Set(s.order.filter((q) => !s.out[q]).map((q) => s.pos[q]))
    for (let i = 0; i < N; i++) {
      const mine = s.own[i] >= 0
      const key = mine ? `${s.own[i]}:${tiles[i].k === 'land' ? s.lvl[i] : 0}` : s.map + tiles[i].name
      let m = this.marks[i]
      if (key !== this.markKey[i]) {
        const first = this.markKey[i] === '' || fresh
        this.markKey[i] = key
        if (m) {
          this.scene.remove(m)
          m.geometry.dispose()
        }
        m = this.marks[i] = this.solid(mine ? house(tiles[i].k === 'land' ? s.lvl[i] : 0, s.own[i]) : landmark(tiles[i].name))
        const [x, y] = inTile(i, 0.5, 0.34)
        m.position.set(x - COLS / 2, TOP, y - ROWS / 2)
        m.rotation.x = -LEAN
        m.scale.setScalar(BIG)
        const grown = m
        if (mine && !first && !this.calm)
          this.run(600, (k) => {
            const e = 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2
            grown.scale.set(0.4 + 0.6 * e, Math.max(0.02, e), 0.4 + 0.6 * e).multiplyScalar(BIG)
          })
        this.renderer.shadowMap.needsUpdate = true
      }
      // có quân đứng thì cất hình địa danh cho đỡ chồng nhau
      const show = mine || !busy.has(i)
      if (m && m.visible !== show) {
        m.visible = show
        this.renderer.shadowMap.needsUpdate = true
      }
    }

    let n = 0
    const at = new THREE.Matrix4()
    for (const i of p.picks) {
      const [x, y] = inTile(i, 0.5, 0.5)
      this.glow.setMatrixAt(n++, at.makeTranslation(x - COLS / 2, TOP + 0.008, y - ROWS / 2))
    }
    this.glow.count = n
    this.glow.instanceMatrix.needsUpdate = true

    for (const q of s.order) {
      const look = JSON.stringify(lookOf(q))
      let w = this.pawns.get(q)
      if (w && w.look !== look) {
        this.scene.remove(w.body, w.ring)
        w.body.geometry.dispose()
        ;(w.ring.material as THREE.Material).dispose()
        w = undefined
      }
      if (!w) {
        const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: SEAT_COLORS[q], transparent: true, depthWrite: false }))
        ring.renderOrder = 1
        this.scene.add(ring)
        w = { body: this.solid(token(q)), ring, look, turn: -Math.PI / 2, mood: null, said: 0 }
        this.pawns.set(q, w)
      }
      w.body.visible = !s.out[q]
      if (p.emo[q] >= 0 && p.emoAt[q] !== w.said) {
        w.said = p.emoAt[q]
        if (p.getNow() < p.emoAt[q] + 2500) this.say(w.body, EMOTES[p.emo[q]])
      }
    }
  }

  private solid(g: THREE.BufferGeometry) {
    const m = new THREE.Mesh(g, this.toon)
    m.castShadow = true
    m.rotation.order = 'XYZ' // ngả ra sau rồi mới quay mặt
    this.scene.add(m)
    return m
  }

  /** Viết tên và giá lên mặt các ô, chỉ khi có gì đổi */
  private paint() {
    const { s, focus, goal, look } = this.p
    const tiles = worldOf(s.map).tiles
    const mates = look >= 0 ? groupTiles(s.map, tiles[look].g).filter((i) => i !== look) : []
    const rents = tiles.map((_, i) => rentOf(s, i))
    const key = [s.map, s.own, rents, focus, goal, mates].join('|')
    if (key === this.drawn.face) return
    this.drawn.face = key
    const g = this.face.getContext('2d')!
    const font = getComputedStyle(this.host).fontFamily
    g.clearRect(0, 0, this.face.width, this.face.height)
    g.textAlign = 'center'
    const c = new THREE.Color()
    tiles.forEach((t, i) => {
      const [x, y] = [(i % 7) * PX, Math.floor(i / 7) * PX]
      const o = s.own[i]
      const base = o >= 0 ? SEAT_COLORS[o] : t.price ? '#d9be8c' : '#a9b4c0'
      this.bodies.setColorAt(i, c.set(o >= 0 ? mix(base, '#3a2412', 0.25) : base))
      const on = focus === i || goal === i
      g.beginPath()
      g.roundRect(x + 7, y + 7, PX - 14, PX - 14, 24)
      g.fillStyle = o >= 0 ? mix(base, '#fffaf0', 0.45) : t.price ? '#fff6e0' : '#dde3ea'
      g.fill()
      g.lineWidth = on ? 13 : mates.includes(i) ? 9 : 5
      g.strokeStyle = on || mates.includes(i) ? '#2b1a0b' : o >= 0 ? mix(base, '#3a2412', 0.35) : base
      g.setLineDash(!on && mates.includes(i) ? [22, 16] : [])
      g.stroke()
      g.fillStyle = '#2b1a0b'
      let size = 47
      g.font = `900 ${size}px ${font}`
      size = Math.min(size, (size * (PX - 30)) / g.measureText(t.name).width)
      g.font = `900 ${size}px ${font}`
      g.fillText(t.name, x + PX / 2, y + (t.price ? 188 : 206))
      if (t.price) {
        g.font = `800 41px ${font}`
        g.fillText(o >= 0 ? `Thuê ${rents[i]}` : String(t.price), x + PX / 2, y + 233)
      }
      if (o >= 0 && fullGroup(s, o, t.g)) {
        g.font = `900 46px ${font}`
        g.fillText('★', x + 36, y + 54)
      }
    })
    this.faceMap.needsUpdate = true
    if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true
  }

  // ---------------------------------------------------------------- hiệu ứng

  private run(ms: number, step: (k: number) => void, end = () => {}) {
    step(0)
    this.anims.push({ from: performance.now(), ms, step, end })
  }
  feel(m: Record<number, 'joy' | 'sad'>) {
    for (const [q, k] of Object.entries(m)) {
      const w = this.pawns.get(Number(q))
      if (w) w.mood = { k, at: performance.now() }
    }
  }
  play(list: Fx[]) {
    for (const f of list) {
      const at = vec(f.at)
      if (f.k === 'text') this.label(f.text ?? '', f.c ?? '#2b1a0b', at, 1800)
      else if (f.k === 'coins' && f.to) this.toss(at, vec(f.to), f.n ?? 4)
      else if (f.k === 'land') {
        const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: f.c, transparent: true, depthWrite: false }))
        m.position.copy(at).setY(TOP + 0.02)
        this.scene.add(m)
        this.run(650, (k) => {
          m.scale.setScalar(0.5 + k * 1.5)
          m.material.opacity = 1 - k
        }, () => {
          this.scene.remove(m)
          m.material.dispose()
        })
      } else if (f.k === 'burst' || f.k === 'build') this.party(at, f.c ?? '#ffd54a', f.k === 'burst' ? 80 : 50)
      else this.puff(at, ['#efe3cb', '#cfc3ad'], 12)
    }
  }
  private toss(a: THREE.Vector3, b: THREE.Vector3, n: number) {
    for (let i = 0; i < n && this.coins.length < MAX_COINS; i++) {
      const m = new THREE.Mesh(this.coinGeo, this.toon)
      m.visible = false
      this.coins.push(m)
      this.scene.add(m)
      const lag = (i * 70) / (950 + i * 70)
      this.run(950 + i * 70, (k) => {
        const e = Math.max(0, (k - lag) / (1 - lag))
        m.visible = k >= lag
        m.position.lerpVectors(a, b, e)
        m.position.y += Math.sin(Math.PI * e) * 0.9 + 0.12
        m.position.x += (((i * 7) % 13) - 6) * 0.012
        m.rotation.set(e * 9 + i, 0, e * 5)
      }, () => {
        this.scene.remove(m)
        this.coins.splice(this.coins.indexOf(m), 1)
      })
    }
  }
  /** Mua đất hoặc xây nhà: cột sáng màu chủ và pháo giấy tung lên */
  private party(at: THREE.Vector3, color: string, n: number) {
    if (this.level === 2) n = 24 // máy yếu thì ít giấy thôi
    const tube = new THREE.CylinderGeometry(0.5, 0.42, 2.8, 28, 1, true)
    const p = tube.attributes.position
    tube.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: p.count }, (_, i) => [1, 1, 1, p.getY(i) > 0 ? 0 : 1]).flat(), 4))
    const light = new THREE.MeshBasicMaterial({ color, vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false })
    const beam = new THREE.Mesh(tube, light)
    beam.position.set(at.x, 1.5, at.z)
    const bits = new THREE.InstancedMesh(this.paperGeo, this.paper, n)
    bits.frustumCulled = false
    const tint = new THREE.Color()
    const colors = [color, '#ffd54a', '#ffffff', '#ff7fb0', '#6fd3ff']
    const fly = Array.from({ length: n }, (_, i) => {
      bits.setColorAt(i, tint.set(colors[i % 5]))
      const [a, v] = [Math.random() * Math.PI * 2, 0.4 + Math.random() * 1.6]
      return { x: Math.cos(a) * v, z: Math.sin(a) * v * 0.8, y: 2.6 + Math.random() * 2.2, r: Math.random() * 6 }
    })
    this.scene.add(beam, bits)
    const m = new THREE.Object3D()
    this.run(2400, (k) => {
      light.opacity = 0.8 * (1 - k) ** 2
      beam.scale.set(1 + k * 0.4, 1, 1 + k * 0.4)
      const t = k * 1.9
      fly.forEach((f, i) => {
        m.position.set(at.x + f.x * t, Math.max(0.12, at.y + 0.3 + f.y * t - 2.1 * t * t), at.z + f.z * t)
        m.rotation.set(f.r + t * 7, f.r + t * 5, 0)
        m.scale.setScalar(k > 0.8 ? (1 - k) * 5 : 1)
        m.updateMatrix()
        bits.setMatrixAt(i, m.matrix)
      })
      bits.instanceMatrix.needsUpdate = true
    }, () => {
      this.scene.remove(beam, bits)
      tube.dispose()
      light.dispose()
      bits.dispose()
    })
  }
  private puff(at: THREE.Vector3, colors: string[], n: number) {
    const mats = colors.map((color) => new THREE.MeshBasicMaterial({ color, transparent: true }))
    const list = Array.from({ length: n }, (_, i) => new THREE.Mesh(this.puffGeo, mats[i % mats.length]))
    this.scene.add(...list)
    this.run(850, (k) => {
      const e = 1 - (1 - k) ** 2
      list.forEach((m, i) => {
        const a = (i / n) * Math.PI * 2
        m.position.set(at.x + Math.cos(a) * e * 0.6, at.y + 0.15 + Math.sin(k * Math.PI) * 0.45, at.z + Math.sin(a) * e * 0.6)
        m.scale.setScalar(1.2 - k * 0.8)
      })
      for (const m of mats) m.opacity = Math.min(1, 2 - 2 * k)
    }, () => {
      this.scene.remove(...list)
      mats.forEach((m) => m.dispose())
    })
  }
  private sprite(text: string, color: string, size: number, wide: number) {
    const cv = document.createElement('canvas')
    cv.width = 128 * wide
    cv.height = 128
    const g = cv.getContext('2d')!
    g.font = `900 ${size}px ${getComputedStyle(this.host).fontFamily}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.lineJoin = 'round'
    g.lineWidth = 18
    g.strokeStyle = '#ffffff'
    if (wide > 1) g.strokeText(text, cv.width / 2, 68)
    g.fillStyle = color
    g.fillText(text, cv.width / 2, 68)
    const map = new THREE.CanvasTexture(cv)
    map.colorSpace = THREE.SRGBColorSpace
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false }))
    m.renderOrder = 5
    this.scene.add(m)
    return m
  }
  private drop(m: THREE.Sprite) {
    this.scene.remove(m)
    m.material.map?.dispose()
    m.material.dispose()
  }
  private label(text: string, color: string, at: THREE.Vector3, ms: number) {
    const m = this.sprite(text, color, 78, 3)
    this.run(ms, (k) => {
      const pop = k < 0.15 ? k / 0.15 : 1
      m.scale.set(1.26 * pop, 0.42 * pop, 1)
      m.position.set(at.x, at.y + 0.2 + k * 0.3, at.z)
      m.material.opacity = k > 0.75 ? (1 - k) * 4 : 1
    }, () => this.drop(m))
  }
  private say(who: THREE.Object3D, text: string) {
    const m = this.sprite(text, '#2b1a0b', 96, 1)
    this.run(2800, (k) => {
      m.scale.setScalar(0.55 * (k < 0.08 ? k / 0.08 : 1))
      m.position.copy(who.position)
      m.position.y += 0.95
      m.material.opacity = k > 0.85 ? (1 - k) / 0.15 : 1
    }, () => this.drop(m))
  }

  // ---------------------------------------------------------------- khung hình

  /** Khoảng cách để thấy trọn bàn, tính lại khi khung đổi cỡ */
  private fit() {
    const [w, h] = [this.host.clientWidth, this.host.clientHeight]
    if (!w || !h) return
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, [2, 1.75, 1][this.level]))
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    let [near, far] = [6, 60]
    const v = new THREE.Vector3()
    for (let n = 0; n < 18; n++) {
      const d = (near + far) / 2
      this.aim(COLS / 2, ROWS / 2, d, PITCH.full)
      const seen = [[-5.15, 0, -3.15], [5.15, 0, -3.15], [-5.15, -0.3, 3.15], [5.15, -0.3, 3.15], [0, 0.75, -2.7]].every(([x, y, z]) => {
        v.set(x, y, z).project(this.camera)
        return Math.abs(v.x) < 0.985 && Math.abs(v.y) < 0.985
      })
      if (seen) far = d
      else near = d
    }
    this.far = far
    this.dirty = true
  }
  private aim(x: number, y: number, d: number, pitch: number) {
    const [tx, tz] = [x - COLS / 2, y - ROWS / 2]
    this.camera.position.set(tx, Math.sin(pitch) * d, tz + Math.cos(pitch) * d)
    this.camera.lookAt(tx, 0, tz)
    this.camera.updateMatrixWorld()
  }
  private onLost = (e: Event) => {
    e.preventDefault()
    if (!this.lost) this.opts.onLost()
    this.lost = true
  }
  private onClick = (e: MouseEvent) => {
    const r = this.renderer.domElement.getBoundingClientRect()
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.camera)
    // bấm trúng căn nhà hoặc quân cờ cao thì tính cho ô nó đứng
    const mark = ray.intersectObjects(this.marks.filter((m): m is THREE.Mesh => !!m?.visible), false)[0]
    const hit = mark?.point ?? ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -TOP), new THREE.Vector3())
    if (!hit) return
    const [x, y] = mark ? [mark.object.position.x + COLS / 2, mark.object.position.z + ROWS / 2] : [hit.x + COLS / 2, hit.z + ROWS / 2]
    for (let i = 0; i < N; i++) {
      const [cx, cy] = cell(i)
      if (x >= cx && x < cx + 1 && y >= cy && y < cy + 1) return this.p.onTap(i)
    }
  }

  private frame = (t: number) => {
    this.raf = requestAnimationFrame(this.frame)
    if (this.lost) return
    this.measure(t)
    const { s, mv, active, getNow } = this.p
    const where = placeTokens(s, mv, getNow())
    const pc = performance.now()
    let busy = this.anims.length > 0

    // máy quay trôi êm tới chỗ muốn nhìn
    const v = this.cam.mode === 'follow' ? this.street(where[active]) : { ...this.cam.aim(), pitch: 0 }
    v.pitch ||= PITCH.full + (PITCH.near - PITCH.full) * Math.min(1, (v.k - 1) / 1.5)
    const c = this.seen
    const soft = this.cam.held ? 0.6 : this.cam.mode === 'follow' ? 0.075 : 0.12
    const move = Math.abs(v.x - c.x) + Math.abs(v.y - c.y) + Math.abs(v.k - c.k) + Math.abs(v.pitch - c.pitch)
    if (move > 0.002) {
      busy = true
      c.x += (v.x - c.x) * soft
      c.y += (v.y - c.y) * soft
      c.k += (v.k - c.k) * soft
      c.pitch += (v.pitch - c.pitch) * soft
    }
    for (const q of s.order) {
      const w = where[q]
      const pawn = this.pawns.get(q)
      if (!pawn || !w) {
        if (pawn) pawn.ring.visible = false
        continue
      }
      if (this.pose(pawn, vec(w), w[2], q === active, pc)) busy = true
    }
    // đứng yên thì chỉ cần nhún nhẹ, khoảng 25 khung mỗi giây là đủ
    if (!busy && !this.dirty && (this.calm || t - this.pace.last < 38)) return
    this.pace.last = t
    this.dirty = false

    for (const a of [...this.anims]) {
      const k = Math.min(1, (pc - a.from) / a.ms)
      a.step(k)
      if (k < 1) continue
      this.anims.splice(this.anims.indexOf(a), 1)
      a.end()
      this.renderer.shadowMap.needsUpdate = true
    }
    if (busy) this.renderer.shadowMap.needsUpdate = true
    ;(this.glow.material as THREE.MeshBasicMaterial).opacity = this.calm ? 0.45 : 0.35 + 0.2 * Math.sin(pc / 160)

    const d = this.far / c.k
    const pitch = c.pitch
    this.aim(c.x, c.y, d, pitch)
    const unit = (2 * d * Math.tan((FOV * Math.PI) / 360)) / (this.host.clientHeight || 1)
    this.cam.sees(unit, unit / Math.sin(pitch), c.k, this.host.clientWidth, this.host.clientHeight)
    this.renderer.render(this.scene, this.camera)
  }

  /** Nhìn gần, thấp như đứng trên phố. Quân ở dãy trên thì nâng máy quay để cảnh giữa bàn không che ô */
  private street(token?: Spot3) {
    const [x, y] = token ?? [this.cam.x, this.cam.y]
    const up = Math.min(1, Math.max(0, 1 - y / (ROWS - 0.5)))
    const wide = this.camera.aspect > 1.3
    const k = wide ? 2.1 : 1.9
    const side = COLS / 2 / k - 0.35
    this.cam.x = Math.min(COLS - side, Math.max(side, x))
    this.cam.y = y - 1.45 + up * 1.2
    this.cam.k = k
    return { x: this.cam.x, y: this.cam.y, k, pitch: PITCH.street + (PITCH.far - PITCH.street) * up }
  }

  /** Đặt quân vào chỗ, quay mặt theo hướng đi. Trả về true khi quân đang chuyển động */
  private pose(w: Pawn, at: THREE.Vector3, lift: number, on: boolean, pc: number) {
    const b = w.body
    const [dx, dz] = [at.x - b.position.x, at.z - b.position.z]
    const step = Math.hypot(dx, dz)
    const going = lift > 0.5 || step > 0.004
    const want = going && step > 0.002 && step < 1 ? -Math.atan2(dz, dx) : going ? w.turn : -Math.PI / 2 + 0.2
    const turn = Math.atan2(Math.sin(want - w.turn), Math.cos(want - w.turn))
    w.turn += turn * 0.2
    b.position.copy(at)
    let [y, tilt, tall] = [0, 0, 1]
    const m = w.mood
    if (m) {
      const k = (pc - m.at) / 1500
      if (k >= 1) w.mood = null
      else if (m.k === 'joy') y = Math.abs(Math.sin(k * Math.PI * 3)) * 0.28
      else tilt = Math.sin(k * 40) * 0.14 * (1 - k)
    } else if (on && !going && !this.calm) tall = 1 + Math.sin(pc / 190) * 0.025
    b.position.y += y
    b.rotation.set(going ? 0 : -LEAN * 0.7, w.turn, tilt)
    const big = on ? 1.12 : 0.92
    b.scale.set(big, big * tall, big)
    w.ring.visible = on
    w.ring.position.set(at.x, TOP + 0.012, at.z)
    return going || !!m || Math.abs(turn) > 0.02
  }

  /** Máy không theo kịp thì bớt nét, bỏ bóng, cuối cùng báo ra ngoài để về bàn phẳng */
  private measure(t: number) {
    const m = this.pace
    const dt = t - m.at
    m.at = t
    if (dt > 400 || document.hidden) return
    m.sum += dt
    if (++m.n < 75) return
    const avg = m.sum / m.n
    m.sum = m.n = 0
    if (avg < 42) return
    if (this.level < 2) {
      this.level++
      if (this.level === 2) {
        this.renderer.shadowMap.enabled = false
        this.scene.traverse((o) => {
          const mat = (o as THREE.Mesh).material as THREE.Material | undefined
          if (mat) mat.needsUpdate = true
        })
      }
      this.fit()
    } else this.opts.onSlow()
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.resize.disconnect()
    for (const a of this.anims) a.end()
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh
      m.geometry?.dispose()
      if (m.material) (m.material as THREE.Material).dispose()
      if (o instanceof THREE.InstancedMesh) o.dispose()
    })
    for (const g of [this.coinGeo, this.ringGeo, this.puffGeo, this.paperGeo]) g.dispose()
    this.paper.dispose()
    this.toon.gradientMap?.dispose()
    this.faceMap.dispose()
    this.sun.dispose()
    const el = this.renderer.domElement
    el.removeEventListener('webglcontextlost', this.onLost)
    el.removeEventListener('click', this.onClick)
    this.renderer.dispose()
    el.remove()
  }
}
