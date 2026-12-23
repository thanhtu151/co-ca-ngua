// Gom khối 3D có viền mực, dùng cho sân Cầu Lông và nhân vật tự chọn
import * as THREE from 'three'

const INK = new THREE.Color('#3a2412')

export type V3 = [number, number, number]
interface Put {
  at?: V3
  rot?: V3
  size?: V3 | number
  ink?: number // bề dày viền, 0 = không viền
}

/** Gom nhiều khối thành một lưới. Viền mực là vỏ phồng ra, lật mặt, nằm chung lưới nên không tốn thêm lần vẽ. */
export class Kit {
  base = new THREE.Matrix4()
  private pos: number[] = []
  private nor: number[] = []
  private col: number[] = []
  private idx: number[] = []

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
