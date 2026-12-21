import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { COLORS } from '../theme'

/** Hình học dùng chung cho mọi quân ngựa (tạo một lần cho mỗi cảnh). */
export interface HorseGeoms {
  base: THREE.BufferGeometry
  trim: THREE.BufferGeometry
  head: THREE.BufferGeometry
  mane: THREE.BufferGeometry
  eyes: THREE.BufferGeometry
  blaze: THREE.BufferGeometry
}

/** Chiều cao đỉnh đế (nơi gắn đầu ngựa) */
export const BASE_TOP = 0.3
const HEAD_SCALE = 1.12

function baseProfile(): THREE.Vector2[] {
  const p = new THREE.Path()
  p.moveTo(0, 0)
  p.lineTo(0.355, 0)
  p.quadraticCurveTo(0.385, 0, 0.385, 0.03)
  p.lineTo(0.385, 0.06)
  p.quadraticCurveTo(0.385, 0.095, 0.33, 0.1)
  p.lineTo(0.305, 0.108)
  p.quadraticCurveTo(0.345, 0.125, 0.305, 0.145)
  p.bezierCurveTo(0.24, 0.17, 0.2, 0.2, 0.2, 0.245)
  p.quadraticCurveTo(0.2, 0.262, 0.235, 0.268)
  p.quadraticCurveTo(0.255, 0.28, 0.235, 0.295)
  p.lineTo(0.2, BASE_TOP)
  p.lineTo(0, BASE_TOP)
  return p.getPoints(10)
}

// Đường lưng cổ (dùng chung cho đầu và bờm)
const backNeck = [
  new THREE.CubicBezierCurve(new THREE.Vector2(-0.17, 0), new THREE.Vector2(-0.215, 0.16), new THREE.Vector2(-0.2, 0.31), new THREE.Vector2(-0.12, 0.44)),
  new THREE.QuadraticBezierCurve(new THREE.Vector2(-0.12, 0.44), new THREE.Vector2(-0.08, 0.5), new THREE.Vector2(-0.07, 0.58)),
]

function headShape(): THREE.Shape {
  const s = new THREE.Shape()
  s.moveTo(-0.17, 0)
  s.bezierCurveTo(-0.215, 0.16, -0.2, 0.31, -0.12, 0.44)
  s.quadraticCurveTo(-0.08, 0.5, -0.07, 0.58)
  s.lineTo(-0.045, 0.69) // tai
  s.quadraticCurveTo(-0.005, 0.62, 0.01, 0.565)
  s.quadraticCurveTo(0.12, 0.56, 0.2, 0.47) // trán
  s.lineTo(0.305, 0.335) // sống mũi
  s.quadraticCurveTo(0.345, 0.275, 0.3, 0.245) // mõm
  s.quadraticCurveTo(0.255, 0.225, 0.215, 0.245)
  s.quadraticCurveTo(0.14, 0.28, 0.085, 0.265) // hàm dưới
  s.quadraticCurveTo(0.03, 0.22, 0.075, 0.13) // cổ họng
  s.quadraticCurveTo(0.17, 0.06, 0.16, 0) // ngực
  s.lineTo(-0.17, 0)
  return s
}

function maneShape(): THREE.Shape {
  // lấy mẫu đường lưng cổ, đẩy ra ngoài thành gờ bờm gợn sóng mềm
  const outer: THREE.Vector2[] = []
  const inner: THREE.Vector2[] = []
  const N = 48
  const t0 = 0.1
  for (let i = 0; i <= N; i++) {
    const t = t0 + (i / N) * (1 - t0)
    const seg = t < 0.78 ? 0 : 1
    const lt = seg === 0 ? t / 0.78 : (t - 0.78) / 0.22
    const curve = backNeck[seg]
    const p = curve.getPoint(lt)
    const tan = curve.getTangent(lt)
    const nrm = new THREE.Vector2(tan.y, -tan.x)
    if (nrm.x > 0) nrm.multiplyScalar(-1)
    const u = i / N
    const taper = Math.sin(Math.min(1, u * 1.05) * Math.PI) ** 0.6
    const wave = 0.5 + 0.5 * Math.cos(u * Math.PI * 2 * 4)
    const out = (0.05 + 0.012 * wave) * taper + 0.006
    outer.push(p.clone().addScaledVector(nrm, out))
    inner.push(p.clone().addScaledVector(nrm, -0.035))
  }
  const s = new THREE.Shape()
  s.moveTo(inner[0].x, inner[0].y)
  for (const q of outer) s.lineTo(q.x, q.y)
  for (let i = inner.length - 1; i >= 0; i--) s.lineTo(inner[i].x, inner[i].y)
  s.closePath()
  return s
}

export function createHorseGeoms(): HorseGeoms {
  const base = new THREE.LatheGeometry(baseProfile(), 48)
  base.computeVertexNormals()

  const trim = new THREE.TorusGeometry(0.312, 0.016, 10, 48)
  trim.rotateX(Math.PI / 2)
  trim.translate(0, 0.125, 0)

  const HD = 0.19
  const head = new THREE.ExtrudeGeometry(headShape(), {
    depth: HD,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.03,
    bevelSegments: 5,
    curveSegments: 18,
  })
  head.translate(0, 0, -HD / 2)
  head.scale(HEAD_SCALE, HEAD_SCALE, HEAD_SCALE)
  head.translate(0, BASE_TOP - 0.01, 0)
  head.computeVertexNormals()

  const MD = 0.07
  const mane = new THREE.ExtrudeGeometry(maneShape(), {
    depth: MD,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.014,
    bevelSegments: 4,
    curveSegments: 4,
  })
  mane.translate(0, 0, -MD / 2)
  mane.scale(HEAD_SCALE, HEAD_SCALE, HEAD_SCALE)
  mane.translate(0, BASE_TOP - 0.01, 0)

  const zEye = (HD / 2 + 0.042) * HEAD_SCALE
  const e1 = new THREE.SphereGeometry(0.03, 14, 10)
  e1.translate(0.085 * HEAD_SCALE, BASE_TOP + 0.455 * HEAD_SCALE, zEye)
  const e2 = new THREE.SphereGeometry(0.03, 14, 10)
  e2.translate(0.085 * HEAD_SCALE, BASE_TOP + 0.455 * HEAD_SCALE, -zEye)
  const n1 = new THREE.SphereGeometry(0.016, 10, 8)
  n1.translate(0.29 * HEAD_SCALE, BASE_TOP + 0.3 * HEAD_SCALE, zEye * 0.72)
  const n2 = new THREE.SphereGeometry(0.016, 10, 8)
  n2.translate(0.29 * HEAD_SCALE, BASE_TOP + 0.3 * HEAD_SCALE, -zEye * 0.72)
  const eyes = mergeGeometries([e1, e2, n1, n2])!
  ;[e1, e2, n1, n2].forEach((g) => g.dispose())

  // vệt trắng trên trán (đốm sao)
  const blazeShape = new THREE.Shape()
  blazeShape.moveTo(0, 0.035)
  blazeShape.quadraticCurveTo(0.03, 0, 0, -0.06)
  blazeShape.quadraticCurveTo(-0.03, 0, 0, 0.035)
  const b1 = new THREE.ShapeGeometry(blazeShape, 6)
  b1.rotateZ(-0.75)
  b1.translate(0.14 * HEAD_SCALE, BASE_TOP + 0.5 * HEAD_SCALE, zEye + 0.004)
  const b2 = b1.clone()
  b2.scale(1, 1, -1)
  const blaze = mergeGeometries([b1, b2])!
  b1.dispose()
  b2.dispose()

  return { base, trim, head, mane, eyes, blaze }
}

export function disposeHorseGeoms(g: HorseGeoms) {
  Object.values(g).forEach((x) => x.dispose())
}

export interface HorseMats {
  body: THREE.MeshPhysicalMaterial // riêng mỗi quân (để phát sáng)
}

/** Vật liệu dùng chung theo màu */
export function createSeatMats() {
  return COLORS.map((c) => ({
    mane: new THREE.MeshPhysicalMaterial({ color: c.dark, roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.3 }),
  }))
}

export function createBodyMat(seat: number) {
  const c = COLORS[seat]
  return new THREE.MeshPhysicalMaterial({
    color: c.main,
    roughness: 0.28,
    metalness: 0.0,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    emissive: new THREE.Color(c.main),
    emissiveIntensity: 0,
  })
}
