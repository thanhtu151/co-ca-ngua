// Dựng mặt đất cho sân 3D: một tấm hạt đất nhỏ lát lặp lại và một tấm lớn có vòng, vạch, gờ lỗ. Tự tính hết, không dùng ảnh.
import { HOLES, HOLE_R, LINE, LINE_MAX, LINE_MIN, RING } from './sim'
import { CHASE_MODE, HOLE_MODE, RING_MODE } from './logic'

export const TILE = 512
export const MACRO = 1024
/** Tấm lớn phủ ô vuông cạnh SPAN, tâm ở giữa sân */
export const SPAN = 112

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const ease = (t: number) => t * t * (3 - 2 * t)

/** Nhiễu lặp lại liền mép: cộng nhiều lớp to nhỏ */
function noiseTile(size: number, cells: number[], amps: number[], rnd: () => number): Float32Array {
  const out = new Float32Array(size * size)
  cells.forEach((n, o) => {
    const grid = Float32Array.from({ length: n * n }, () => rnd() * 2 - 1)
    const step = n / size
    for (let y = 0; y < size; y++) {
      const gy = y * step
      const y0 = Math.floor(gy)
      const fy = ease(gy - y0)
      const ra = (y0 % n) * n
      const rb = ((y0 + 1) % n) * n
      for (let x = 0; x < size; x++) {
        const gx = x * step
        const x0 = Math.floor(gx)
        const fx = ease(gx - x0)
        const xa = x0 % n
        const xb = (x0 + 1) % n
        const top = grid[ra + xa] + (grid[ra + xb] - grid[ra + xa]) * fx
        const low = grid[rb + xa] + (grid[rb + xb] - grid[rb + xa]) * fx
        out[y * size + x] += amps[o] * (top + (low - top) * fy)
      }
    }
  })
  return out
}
/** Gói thành RGBA: rg là độ nghiêng, b là độ cao, a là độ sáng của màu đất */
function pack(h: Float32Array, tint: Float32Array, size: number, bump: number, wrap: boolean): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(size * size * 4)
  const at = (x: number, y: number) => h[(wrap ? (y + size) % size : Math.min(size - 1, Math.max(0, y))) * size + (wrap ? (x + size) % size : Math.min(size - 1, Math.max(0, x)))]
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      out[i] = Math.max(0, Math.min(255, 128 + (at(x + 1, y) - at(x - 1, y)) * bump))
      out[i + 1] = Math.max(0, Math.min(255, 128 + (at(x, y + 1) - at(x, y - 1)) * bump))
      out[i + 2] = Math.max(0, Math.min(255, 128 + h[y * size + x] * 110))
      out[i + 3] = Math.max(0, Math.min(255, tint[y * size + x] * 255))
    }
  return out
}

let tile: { data: Uint8Array<ArrayBuffer>; h: Float32Array } | null = null
/** Hạt đất: lợn cợn, sỏi vụn, vài vết xước */
export function dirtTile() {
  if (tile) return tile
  const rnd = rng(20)
  const h = noiseTile(TILE, [6, 13, 29, 61, 128, 256], [0.34, 0.26, 0.2, 0.17, 0.15, 0.13], rnd)
  const tint = noiseTile(TILE, [4, 9, 32, 128], [0.1, 0.09, 0.06, 0.07], rnd)
  for (let i = 0; i < tint.length; i++) tint[i] = 0.52 + tint[i] + h[i] * 0.13
  const dab = (cx: number, cy: number, r: number, up: number, light: number, flat = 1) => {
    const R = Math.ceil(r)
    const turn = rnd() * 3.2
    const c = Math.cos(turn)
    const s = Math.sin(turn)
    for (let y = -R; y <= R; y++)
      for (let x = -R; x <= R; x++) {
        const u = (x * c + y * s) / r
        const v = ((y * c - x * s) / r) * flat
        const q = 1 - u * u - v * v
        if (q <= 0) continue
        const i = ((Math.floor(cy) + y + TILE) % TILE) * TILE + ((Math.floor(cx) + x + TILE) % TILE)
        h[i] += Math.sqrt(q) * up
        tint[i] += (light - tint[i]) * Math.min(1, q * 3) * 0.8
      }
  }
  for (let i = 0; i < 620; i++) dab(rnd() * TILE, rnd() * TILE, 1.2 + rnd() ** 3 * 5.5, 0.35 + rnd() * 0.5, 0.25 + rnd() * 0.75, 1 + rnd() * 0.6)
  for (let i = 0; i < 90; i++) dab(rnd() * TILE, rnd() * TILE, 3 + rnd() * 7, -0.35, 0.36, 1 + rnd() * 0.5)
  for (let i = 0; i < 26; i++) dab(rnd() * TILE, rnd() * TILE, 10 + rnd() * 22, 0.16, 0.2 + rnd() * 0.3, 7 + rnd() * 9)
  tile = { data: pack(h, tint, TILE, 95, true), h }
  return tile
}

/** Cả sân: mấp mô lớn, vòng và vạch rạch trên đất, đất đùn quanh miệng lỗ */
export function dirtField(mode: number): Uint8Array<ArrayBuffer> {
  const { h: grain } = dirtTile()
  const h = new Float32Array(MACRO * MACRO)
  const tint = new Float32Array(MACRO * MACRO)
  const u = SPAN / MACRO
  const pick = (x: number, y: number) => grain[(((Math.floor(y) % TILE) + TILE) % TILE) * TILE + (((Math.floor(x) % TILE) + TILE) % TILE)]
  /** Rãnh que vạch: lõm giữa, đất đùn hai bên */
  const groove = (d: number, deep: number) => {
    const q = Math.abs(d)
    if (q > 3) return 0
    return -deep * Math.exp(-(q * q) / 0.36) + deep * 0.42 * Math.exp(-((q - 1.15) ** 2) / 0.22)
  }
  for (let j = 0; j < MACRO; j++)
    for (let i = 0; i < MACRO; i++) {
      const x = 50 - SPAN / 2 + (i + 0.5) * u
      const y = 54 - SPAN / 2 + (j + 0.5) * u
      const n = pick(i * 0.21, j * 0.21)
      const wob = pick(i * 0.55 + 90, j * 0.55 + 40)
      let v = n * 0.5
      let c = 0.5 + n * 0.16 + pick(i * 0.09 + 200, j * 0.09) * 0.12
      let cut = 0
      if (mode === RING_MODE) {
        const dx = x - RING.x
        const dy = y - RING.y
        const d = Math.sqrt(dx * dx + dy * dy)
        cut += groove(d - RING.r + wob * 0.35, 1.5 + wob * 0.5)
        // trong vòng bị quét nhẵn hơn
        if (d < RING.r) c += 0.05
      }
      if (mode !== CHASE_MODE && x > LINE_MIN - 6 && x < LINE_MAX + 6) cut += groove(y - LINE + wob * 0.4, 1.4 + wob * 0.6)
      if (mode === HOLE_MODE)
        for (let k = 0; k < HOLES.length; k += 2) {
          const d = Math.sqrt((x - HOLES[k]) ** 2 + (y - HOLES[k + 1]) ** 2) + wob * 0.5
          if (d < HOLE_R + 5) {
            v += 1.5 * Math.exp(-((d - HOLE_R - 0.9) ** 2) / 1.3)
            c -= 0.12 * Math.exp(-((d - HOLE_R) ** 2) / 5)
          }
        }
      v += cut
      c += cut * 0.17
      h[j * MACRO + i] = v
      tint[j * MACRO + i] = c
    }
  return pack(h, tint, MACRO, 120, false)
}
