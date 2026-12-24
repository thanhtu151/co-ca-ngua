// Sân Bắn Bi 3D: máy quay đặt sát đất sau viên bi. Chỉ dùng để nhìn, mọi va chạm vẫn tính ở sim.ts. Tải riêng khi vào ván.
import * as THREE from 'three'
import { MACRO, SPAN, TILE, dirtField, dirtTile } from './dirt'
import { GLASS } from './art'
import { COLORS } from './look'
import { HOLE_MODE } from './logic'
import { CAT, H, HOLES, HOLE_R, SHOOTER_R, STEEL, W, isBoss, isRock, type Ball } from './sim'
import { groundFrag, groundVert, marbleFrag, marbleVert, shadowFrag, shadowVert } from './shaders'
import type { Frame, View } from './view'

const SUN = new THREE.Vector3(-0.5916, 0.6669, -0.453)
/** Hướng bóng đổ trên mặt đất và độ dài bóng khi cao 1 đơn vị */
const SHADE = new THREE.Vector2(-SUN.x, -SUN.z).normalize()
const REACH = Math.hypot(SUN.x, SUN.z) / SUN.y
const FOV = 40
const PIT = 4.4
const DOTS = 40
const PUFFS = 26
/** Màu trong shader là màu tuyến tính */
const lin = (c: string) => new THREE.Color(c)

interface Marble {
  key: string
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  shade: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  turn: THREE.Quaternion
  x: number
  y: number
  drop: number
}
interface Puff {
  sprite: THREE.Sprite
  life: number
  vx: number
  vy: number
  vz: number
}

/** Đầu xóm nhoè sau lưng sân: tường vàng, mái ngói, cửa xanh, bụi chuối */
function backdrop(): THREE.CanvasTexture {
  const w = 1536
  const h = 256
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  let s = 7
  const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
  const air = g.createLinearGradient(0, 0, 0, h)
  air.addColorStop(0, '#9cc8e6')
  air.addColorStop(0.55, '#f6e6bf')
  air.addColorStop(1, '#d9c284')
  g.fillStyle = air
  g.fillRect(0, 0, w, h)
  const blob = (x: number, y: number, r: number, col: string) => {
    g.fillStyle = col
    for (const dx of [0, -w, w]) {
      g.beginPath()
      g.arc(x + dx, y, r, 0, Math.PI * 2)
      g.fill()
    }
  }
  for (let i = 0; i < 60; i++) blob(rnd() * w, 100 + rnd() * 50, 14 + rnd() * 26, ['#4f7a35', '#658f3e', '#3d6330', '#86a84c'][i % 4])
  for (let x = 0, i = 0; x < w; i++) {
    const bw = 90 + Math.floor(rnd() * 90)
    const top = 74 + rnd() * 50
    if (i % 3 !== 2) {
      g.fillStyle = ['#e9bd57', '#f0d9a4', '#dba04a', '#e7cfae'][i % 4]
      g.fillRect(x, top, bw - 8, h)
      g.fillStyle = '#a8472d'
      g.beginPath()
      g.moveTo(x - 8, top + 4)
      g.lineTo(x + 12, top - 22)
      g.lineTo(x + bw - 26, top - 22)
      g.lineTo(x + bw, top + 4)
      g.fill()
      for (let q = x + 14; q < x + bw - 34; q += 36) {
        g.fillStyle = i % 2 ? '#2f7f78' : '#3f6fa0'
        g.fillRect(q, top + 24, 20, 34)
        g.fillStyle = 'rgba(40,24,12,.55)'
        g.fillRect(q + 4, top + 74, 15, h)
      }
    }
    x += bw
  }
  for (let i = 0; i < 46; i++) blob(rnd() * w, 214 + rnd() * 34, 10 + rnd() * 16, ['#3f6b2c', '#5c8a38', '#2f5426', '#7ba144'][i % 4])
  // nhoè như ống kính lấy nét gần: chồng nhiều bản lệch nhau trong một hình tròn
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const o = out.getContext('2d')!
  const n = 48
  for (let i = 0; i < n; i++) {
    const r = Math.sqrt((i + 0.5) / n) * 8
    const a = i * 2.39996
    o.globalAlpha = 1 / (i + 1)
    for (const dx of [0, -w, w]) o.drawImage(c, dx + Math.cos(a) * r, Math.sin(a) * r)
  }
  o.globalAlpha = 0.16
  o.fillStyle = '#fff3c4'
  for (let i = 0; i < 26; i++) {
    o.beginPath()
    o.arc(rnd() * w, 70 + rnd() * 90, 6 + rnd() * 11, 0, Math.PI * 2)
    o.fill()
  }
  const t = new THREE.CanvasTexture(out)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = THREE.RepeatWrapping
  return t
}
function cloud(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(32, 32, 2, 32, 32, 31)
  r.addColorStop(0, 'rgba(255,255,255,.95)')
  r.addColorStop(0.5, 'rgba(255,255,255,.5)')
  r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}

export class MarbleScene implements View {
  flat = false
  private gl: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private cam = new THREE.PerspectiveCamera(FOV, 1, 0.5, 700)
  private host: HTMLElement
  private marbles = new Map<number, Marble>()
  private stones = new Map<number, THREE.Mesh>()
  private ball = new THREE.SphereGeometry(1, 40, 28)
  private quad = new THREE.PlaneGeometry(2.8, 2.8)
  private stone: THREE.BufferGeometry
  private field: THREE.DataTexture | null = null
  private soil: { uTile: { value: THREE.Texture }; uField: { value: THREE.Texture | null }; uSpan: { value: number }; uHoles: { value: THREE.Vector3[] }; uHoleR: { value: number } }
  private pits = new THREE.Group()
  private mode = -1
  private halo: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private aimAt: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private band: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private dots: THREE.InstancedMesh
  private fog: THREE.Sprite[] = []
  private puffs: Puff[] = []
  private nextPuff = 0
  private eye = new THREE.Vector3(0, 60, 90)
  private look = new THREE.Vector3()
  private kind = ''
  private size = { w: 0, h: 0, r: 0 }
  private ratio: number
  private since = performance.now()
  private warm = false
  private tired: () => void
  private seen = 0
  private calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  /** broken: máy mất card đồ hoạ giữa chừng. tired: giảm nét hết cỡ rồi mà vẫn giật */
  constructor(host: HTMLElement, broken: () => void, tired: () => void) {
    this.tired = tired
    this.host = host
    this.gl = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.ratio = Math.min(1.75, window.devicePixelRatio || 1)
    this.gl.toneMapping = THREE.ACESFilmicToneMapping
    this.gl.toneMappingExposure = 0.86
    this.gl.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      broken()
    })
    const aniso = Math.min(8, this.gl.capabilities.getMaxAnisotropy())
    const tile = this.data(dirtTile().data, TILE, true, aniso)
    this.soil = { uTile: { value: tile }, uField: { value: null }, uSpan: { value: SPAN }, uHoles: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] }, uHoleR: { value: HOLE_R } }

    const land = new THREE.Mesh(new THREE.PlaneGeometry(620, 620).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ vertexShader: groundVert, fragmentShader: groundFrag, uniforms: { ...this.soil, uPit: { value: 0 } } }))
    this.scene.add(land)
    const pit = new THREE.ShaderMaterial({ vertexShader: groundVert, fragmentShader: groundFrag, uniforms: { ...this.soil, uPit: { value: 1 } }, side: THREE.BackSide })
    const bowl = new THREE.SphereGeometry(1, 32, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)
    for (let i = 0; i < HOLES.length; i += 2) {
      const m = new THREE.Mesh(bowl, pit)
      m.scale.set(HOLE_R + 0.05, PIT, HOLE_R + 0.05)
      m.position.set(HOLES[i] - W / 2, 0, HOLES[i + 1] - H / 2)
      this.pits.add(m)
    }
    this.scene.add(this.pits)

    const back = new THREE.Mesh(new THREE.CylinderGeometry(270, 270, 130, 48, 1, true), new THREE.MeshBasicMaterial({ map: backdrop(), side: THREE.BackSide, toneMapped: false }))
    back.position.y = 52
    this.scene.add(back)
    this.scene.background = new THREE.Color('#9cc8e6')

    const sun = new THREE.DirectionalLight('#ffe2b0', 3.4)
    sun.position.copy(SUN)
    this.scene.add(sun, new THREE.HemisphereLight('#b9d2f0', '#c08a55', 2.4))
    this.bricks()
    this.stone = new THREE.IcosahedronGeometry(1, 1)
    const p = this.stone.attributes.position
    for (let i = 0; i < p.count; i++) {
      const k = 0.94 + 0.13 * Math.sin(p.getX(i) * 9.1 + p.getY(i) * 5.3 + p.getZ(i) * 7.7)
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.86, p.getZ(i) * k)
    }
    this.stone.computeVertexNormals()

    const over = { transparent: true, depthWrite: false, toneMapped: false }
    this.halo = new THREE.Mesh(new THREE.RingGeometry(1.42, 1.66, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff6de', opacity: 0.92, ...over }))
    this.aimAt = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff', opacity: 0.8, ...over }))
    const strip = new THREE.BufferGeometry()
    // dây thun: rộng ở viên bi, hẹp dần về phía tay kéo, dài 1 theo -x
    strip.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -1, 0, 0, 1, -1, 0, -0.35, -1, 0, 0.35], 3))
    strip.setIndex([0, 2, 1, 1, 2, 3])
    this.band = new THREE.Mesh(strip, new THREE.MeshBasicMaterial({ color: '#d92f45', opacity: 0.9, side: THREE.DoubleSide, ...over }))
    this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 10, 8), new THREE.MeshBasicMaterial({ color: '#fff', toneMapped: false }), DOTS)
    this.dots.frustumCulled = false
    this.scene.add(this.halo, this.aimAt, this.band, this.dots)
    const smoke = cloud()
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: smoke, color: i % 2 ? '#dcbb8c' : '#c29a66', opacity: 0.5, depthTest: false, ...over }))
      this.fog.push(m)
      this.scene.add(m)
    }
    for (let i = 0; i < PUFFS; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: smoke, color: '#d8b582', opacity: 0, ...over }))
      sprite.visible = false
      this.puffs.push({ sprite, life: 0, vx: 0, vy: 0, vz: 0 })
      this.scene.add(sprite)
    }
    host.replaceChildren(this.gl.domElement)
  }
  private data(px: Uint8Array<ArrayBuffer>, n: number, wrap: boolean, aniso: number) {
    const t = new THREE.DataTexture(px, n, n, THREE.RGBAFormat)
    t.wrapS = t.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.anisotropy = aniso
    t.needsUpdate = true
    return t
  }
  /** Hàng gạch xếp quanh sân, viên nào cũng hơi lệch */
  private bricks() {
    const at: [number, number, boolean][] = []
    for (let i = 0; i < 13; i++) for (const z of [-H / 2 - 2, H / 2 + 2]) at.push([-W / 2 + (i + 0.5) * (W / 13), z, false])
    for (let i = 0; i < 14; i++) for (const x of [-W / 2 - 2, W / 2 + 2]) at.push([x, -H / 2 + (i + 0.5) * (H / 14), true])
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(7.3, 3.4, 3.8), new THREE.MeshLambertMaterial(), at.length)
    const one = new THREE.Object3D()
    at.forEach(([x, z, side], i) => {
      const n = Math.sin(i * 91.7) * 0.5
      one.position.set(x + (side ? n * 0.35 : 0), 1.35 + n * 0.3, z + (side ? 0 : n * 0.35))
      one.rotation.set(n * 0.05, (side ? Math.PI / 2 : 0) + n * 0.07, n * 0.06)
      one.updateMatrix()
      m.setMatrixAt(i, one.matrix)
      m.setColorAt(i, new THREE.Color(['#a5482f', '#b75a3c', '#94402c', '#c06f4c'][i % 4]))
    })
    this.scene.add(m)
  }
  private setMode(mode: number) {
    this.mode = mode
    this.field?.dispose()
    this.field = this.data(dirtField(mode), MACRO, false, Math.min(8, this.gl.capabilities.getMaxAnisotropy()))
    this.soil.uField.value = this.field
    const on = mode === HOLE_MODE
    this.pits.visible = on
    this.soil.uHoles.value.forEach((v, i) => v.set(HOLES[i * 2], HOLES[i * 2 + 1], on ? 1 : 0))
  }

  private marble(b: Ball, kind: number): Marble {
    const key = b.id + ':' + kind
    const old = this.marbles.get(b.id)
    if (old?.key === key) return old
    if (old) this.drop(b.id, old)
    const boss = isBoss(b.id)
    const look = boss ? 3 : kind === CAT ? 1 : kind === STEEL ? 2 : 0
    const a = lin(boss ? COLORS[b.id - 100] : kind === CAT ? '#f3b51c' : kind === STEEL ? '#cfd6de' : GLASS[kind])
    const c = lin(kind === CAT ? '#2a1404' : ['#fff4d8', '#ffd84d', '#eaf6ff', '#e4574b', '#7fd0c0', '#fff4d8'][kind] ?? '#fff4d8')
    const mesh = new THREE.Mesh(this.ball, new THREE.ShaderMaterial({
      vertexShader: marbleVert,
      fragmentShader: marbleFrag,
      uniforms: { uTile: this.soil.uTile, uField: this.soil.uField, uSpan: this.soil.uSpan, uAt: { value: new THREE.Vector3() }, uR: { value: b.r }, uTurn: { value: new THREE.Matrix3() }, uA: { value: a }, uB: { value: c }, uLook: { value: look }, uDeep: { value: 0 } },
    }))
    const shade = new THREE.Mesh(this.quad, new THREE.ShaderMaterial({
      vertexShader: shadowVert,
      fragmentShader: shadowFrag,
      uniforms: { uTint: { value: a }, uGlow: { value: look === 2 ? 0 : 1 }, uSoft: { value: 0 } },
      transparent: true, depthWrite: false, premultipliedAlpha: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }))
    shade.rotation.set(-Math.PI / 2, 0, -Math.atan2(SHADE.y, SHADE.x))
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5 + b.id * 1.7, b.id * 2.3, 0.9 + b.id))
    if (boss) turn.setFromEuler(new THREE.Euler(0.35, b.id * 0.9, 0.5))
    const m: Marble = { key, mesh, shade, turn, x: b.x, y: b.y, drop: 0 }
    this.marbles.set(b.id, m)
    this.scene.add(mesh, shade)
    return m
  }
  private drop(id: number, m: Marble) {
    this.scene.remove(m.mesh, m.shade)
    m.mesh.material.dispose()
    m.shade.material.dispose()
    this.marbles.delete(id)
  }

  puff(x: number, y: number, v: number) {
    const n = Math.min(7, 2 + Math.floor(v / 14))
    for (let i = 0; i < n; i++) {
      const p = this.puffs[this.nextPuff++ % PUFFS]
      const a = Math.random() * Math.PI * 2
      const s = (0.3 + Math.random()) * Math.min(14, 3 + v / 6)
      p.life = 1
      p.vx = Math.cos(a) * s
      p.vz = Math.sin(a) * s
      p.vy = 3 + Math.random() * v * 0.09
      p.sprite.position.set(x - W / 2, 0.6, y - H / 2)
      p.sprite.visible = true
    }
  }

  draw(f: Frame) {
    const w = this.host.clientWidth
    const h = this.host.clientHeight
    if (!w || !h) return
    if (w !== this.size.w || h !== this.size.h || this.ratio !== this.size.r) {
      this.size = { w, h, r: this.ratio }
      this.gl.setPixelRatio(this.ratio)
      this.gl.setSize(w, h)
      this.cam.aspect = w / h
      // màn hình dọc thì mở góc nhìn đứng cho đủ bề ngang
      this.cam.fov = Math.min(62, Math.max(FOV, (2 * Math.atan(Math.tan((FOV * Math.PI) / 360) / Math.min(1, w / h / 1.05)) * 180) / Math.PI))
      this.cam.updateProjectionMatrix()
    }
    // máy vẽ không kịp thì giảm độ nét dần
    const at = performance.now()
    this.seen++
    if (at - this.since > 1500) {
      const fps = (this.seen * 1000) / (at - this.since)
      // lượt đo đầu còn lẫn lúc dựng cảnh nên bỏ qua; tab bị ẩn thì không tính
      if (this.warm && at - this.since < 4000) {
        if (fps < 28 && this.ratio > 0.6) this.ratio = Math.max(0.6, this.ratio * (fps < 15 ? 0.55 : 0.78))
        else if (fps < 12) this.tired()
      }
      this.warm = true
      this.since = at
      this.seen = 0
    }
    if (f.mode !== this.mode) this.setMode(f.mode)

    const live = new Set<number>()
    for (const b of f.balls) {
      live.add(b.id)
      if (isRock(b.id)) {
        let m = this.stones.get(b.id)
        if (!m) {
          m = new THREE.Mesh(this.stone, new THREE.MeshLambertMaterial({ color: '#8f8a84', flatShading: true }))
          m.rotation.y = b.id * 1.3
          this.stones.set(b.id, m)
          this.scene.add(m)
        }
        m.position.set(b.x - W / 2, b.r * 0.62, b.y - H / 2)
        m.scale.setScalar(b.r)
        continue
      }
      const m = this.marble(b, b.id < 100 ? f.kinds[b.id * 3 + 2] : -1)
      const dx = b.x - m.x
      const dy = b.y - m.y
      const gone = Math.hypot(dx, dy)
      if (gone > 0.001 && gone < 12) m.turn.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(dy / gone, 0, -dx / gone), gone / b.r))
      m.x = b.x
      m.y = b.y
      m.drop = b.hole >= 0 ? Math.min(1, m.drop + f.dt * 7) : 0
      let x = b.x
      let y = b.y
      if (b.hole >= 0) {
        x += (HOLES[b.hole * 2] - x) * m.drop
        y += (HOLES[b.hole * 2 + 1] - y) * m.drop
      }
      const k = Math.max(0.001, f.size(b)) * b.r
      const up = (b.r + b.z) * (1 - m.drop) + (b.r - PIT) * m.drop + (k < b.r ? k - b.r : 0)
      m.mesh.position.set(x - W / 2, up, y - H / 2)
      m.mesh.scale.setScalar(k)
      const u = m.mesh.material.uniforms
      u.uAt.value.copy(m.mesh.position)
      u.uR.value = k
      u.uDeep.value = m.drop
      u.uTurn.value.setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(m.turn.clone().invert()))
      m.shade.visible = b.hole < 0
      const far = (b.z + b.r) * REACH
      m.shade.position.set(x - W / 2 + SHADE.x * far, 0.06, y - H / 2 + SHADE.y * far)
      m.shade.scale.set(k / SUN.y, k, 1)
      m.shade.material.uniforms.uSoft.value = Math.min(1.2, b.z / 16)
    }
    for (const [id, m] of this.marbles) if (!live.has(id)) this.drop(id, m)
    for (const [id, m] of this.stones)
      if (!live.has(id)) {
        this.scene.remove(m)
        this.stones.delete(id)
      }

    this.pointer(f)
    this.smoke(f)
    this.move(f)
    this.gl.render(this.scene, this.cam)
  }
  private pointer({ boss, guide, t }: Frame) {
    this.halo.visible = !!boss
    this.band.visible = this.aimAt.visible = this.dots.visible = false
    if (!boss) return
    const x = boss.x - W / 2
    const z = boss.y - H / 2
    this.halo.position.set(x, 0.12, z)
    this.halo.scale.setScalar(boss.r * (1 + Math.sin(t / 220) * 0.05))
    if (!guide) return
    this.band.visible = true
    this.band.position.set(x, 0.5, z)
    this.band.rotation.y = -guide.a
    this.band.scale.set(boss.r + 1 + guide.pow * 11, 1, 1.5 - guide.pow * 0.5)
    this.band.material.color.set(guide.color)
    if (!guide.path) return
    this.dots.visible = true
    const one = new THREE.Matrix4()
    const n = Math.min(DOTS, guide.path.dots.length)
    for (let i = 0; i < n; i++) {
      const [dx, dy, dz] = guide.path.dots[i]
      const s = 1 - (i / Math.max(8, n)) * 0.45
      this.dots.setMatrixAt(i, one.makeScale(s, s, s).setPosition(dx - W / 2, dz + SHOOTER_R * 0.6, dy - H / 2))
    }
    this.dots.count = n
    this.dots.instanceMatrix.needsUpdate = true
    if (guide.path.ball) {
      const [ex, ey] = guide.path.end
      this.aimAt.visible = true
      this.aimAt.position.set(ex - W / 2, 0.14, ey - H / 2)
      this.aimAt.scale.setScalar(SHOOTER_R)
    }
  }
  private smoke(f: Frame) {
    const on = f.dust && !!f.boss
    this.fog.forEach((m, i) => {
      m.visible = on
      if (!on) return
      const a = f.cam.a + Math.sin(i * 7.3) * 1.1
      const d = 11 + (i % 5) * 5 + Math.sin(f.t / 900 + i) * 1.6
      m.position.set(f.boss!.x - W / 2 + Math.cos(a) * d, 2.5 + (i % 3) * 3 + Math.sin(f.t / 700 + i * 2) * 0.8, f.boss!.y - H / 2 + Math.sin(a) * d)
      m.scale.setScalar(12 + (i % 4) * 3)
      m.material.rotation = f.t / 2600 + i
    })
    for (const p of this.puffs) {
      if (p.life <= 0) continue
      p.life -= f.dt * 1.7
      p.sprite.visible = p.life > 0
      p.vy -= 9 * f.dt
      p.sprite.position.addScaledVector(new THREE.Vector3(p.vx, p.vy, p.vz), f.dt)
      if (p.sprite.position.y < 0.4) p.sprite.position.y = 0.4
      p.vx *= 1 - f.dt * 2.5
      p.vz *= 1 - f.dt * 2.5
      p.sprite.scale.setScalar(2 + (1 - p.life) * 5)
      p.sprite.material.opacity = Math.max(0, p.life) * 0.55
    }
  }
  private move({ cam, dt, pad }: Frame) {
    const x = cam.x - W / 2
    const z = cam.y - H / 2
    const c = Math.cos(cam.a)
    const s = Math.sin(cam.a)
    const eye = new THREE.Vector3()
    const look = new THREE.Vector3()
    const tall = this.cam.aspect < 1
    if (cam.kind === 'top') {
      const half = Math.tan((this.cam.fov * Math.PI) / 360)
      const room = 1 - pad / this.size.h
      const up = Math.max((H / 2 + 5) / half / room, (W / 2 + 5) / half / this.cam.aspect)
      const down = up * half * (1 - room)
      eye.set(0, up, down)
      look.set(0, 0, down)
    } else if (cam.kind === 'aim') {
      const back = tall ? 27 : 24
      eye.set(x - c * back, tall ? 20 : 15.5, z - s * back)
      look.set(x + c * (tall ? 14 : 18), 0, z + s * (tall ? 14 : 18))
    } else {
      eye.set(x - c * 30, 21, z - s * 30)
      look.set(x + c * 5, 0, z + s * 5)
    }
    // nhìn thẳng xuống thì cắt cảnh luôn, lia máy qua đỉnh đầu sẽ bị xoay vòng
    const cut = !this.kind || (cam.kind === 'top') !== (this.kind === 'top')
    const k = !cut && !this.calm ? 1 - Math.exp(-dt * (cam.kind === 'roll' ? 3.2 : 4)) : 1
    this.eye.lerp(eye, k)
    this.look.lerp(look, k)
    this.kind = cam.kind
    this.cam.up.set(0, cam.kind === 'top' ? 0 : 1, cam.kind === 'top' ? -1 : 0)
    this.cam.position.copy(this.eye)
    this.cam.lookAt(this.look)
    this.cam.updateMatrixWorld()
  }

  at(x: number, y: number, z: number) {
    const p = new THREE.Vector3(x - W / 2, z, y - H / 2)
    const far = p.clone().applyMatrix4(this.cam.matrixWorldInverse).z
    if (far > -1) return null
    p.project(this.cam)
    const k = this.size.h / 2 / Math.tan((this.cam.fov * Math.PI) / 360) / -far
    return { x: ((p.x + 1) / 2) * this.size.w, y: ((1 - p.y) / 2) * this.size.h, k }
  }
  ground(px: number, py: number) {
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2((px / this.size.w) * 2 - 1, 1 - (py / this.size.h) * 2), this.cam)
    const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3())
    return hit && { x: hit.x + W / 2, y: hit.z + H / 2 }
  }
  dispose() {
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material & { map?: THREE.Texture | null }>
      m.geometry?.dispose()
      m.material?.map?.dispose()
      m.material?.dispose()
      if (m instanceof THREE.InstancedMesh) m.dispose()
    })
    this.soil.uTile.value.dispose()
    this.field?.dispose()
    this.gl.dispose()
    this.gl.domElement.remove()
  }
}
