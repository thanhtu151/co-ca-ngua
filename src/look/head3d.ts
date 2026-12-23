// Đầu nhân vật dạng khối 3D. Gốc ở cổ, tâm đầu cao 0.29, bán kính 0.33, mặt nhìn về +x
import * as THREE from 'three'
import type { Kit, V3 } from './kit3d'
import { FROG, type Look } from './look'
import { paintOf } from './shapes'

export const HEAD_Y = 0.29
const Y = HEAD_Y
const DARK = '#2a1a0e'
const HALF = Math.PI / 2
const SIDES = [-1, 1]

function ears(k: Kit, char: number, body: string, second: string) {
  for (const s of SIDES) {
    if (char === 0 || char === 11) {
      k.add(new THREE.ConeGeometry(0.12, char ? 0.27 : 0.22, 4), body, { at: [-0.02, Y + 0.33, s * 0.2], rot: [s * 0.35, 0, 0], size: [0.6, 1, 1] })
      k.add(new THREE.ConeGeometry(0.07, 0.15, 4), char ? '#5a2f1a' : second, { at: [0.035, Y + 0.31, s * 0.2], rot: [s * 0.35, 0, 0], size: [0.5, 1, 1], ink: 0 })
    } else if (char === 1) {
      k.ball(body, [-0.02, Y + 0.46, s * 0.13], [0.055, 0.24, 0.085], { rot: [s * 0.16, 0, 0] })
      k.ball(second, [0.035, Y + 0.46, s * 0.13], [0.015, 0.17, 0.045], { rot: [s * 0.16, 0, 0], ink: 0 })
    } else if (char === 2 || char === 7 || char === 8) {
      k.ball(char === 7 ? second : body, [-0.02, Y + 0.27, s * 0.23], [0.07, 0.11, 0.11])
      if (char !== 7) k.ball(char === 8 ? '#5a2f1a' : second, [0.04, Y + 0.27, s * 0.23], [0.025, 0.055, 0.055], { ink: 0 })
    } else if (char === FROG) k.ball(body, [0.08, Y + 0.27, s * 0.16], 0.12)
    else if (char === 4) k.ball(second, [-0.02, Y + 0.05, s * 0.35], [0.1, 0.2, 0.05], { rot: [s * -0.3, 0, 0] })
    else if (char === 5) k.add(new THREE.ConeGeometry(0.1, 0.17, 4), second, { at: [0.02, Y + 0.3, s * 0.2], rot: [s * 0.5, 0, -0.2], size: [0.6, 1, 1] })
    else if (char === 9) {
      k.add(new THREE.TorusGeometry(0.15, 0.035, 6, 12, 2.2), '#f1e2c4', { at: [-0.02, Y + 0.33, s * 0.24], rot: [0, s * -HALF, -0.75] })
      k.ball(body, [-0.02, Y + 0.12, s * 0.38], [0.05, 0.06, 0.12])
    } else if (char === 10) {
      k.ball(body, [0, Y, s * 0.35], [0.05, 0.11, 0.09])
      k.ball(second, [0.04, Y, s * 0.36], [0.03, 0.065, 0.055], { ink: 0 })
    } else if (char >= 12) k.ball(body, [0, Y - 0.02, s * 0.33], 0.06)
    if (char === 13) k.ball(second, [-0.05, Y - 0.05, s * 0.43], [0.1, 0.17, 0.1])
  }
  if (char === 6) k.ball(second, [0, Y + 0.36, 0], [0.09, 0.08, 0.035]).ball(second, [-0.07, Y + 0.33, 0], [0.07, 0.07, 0.03])
  if (char >= 12) k.add(new THREE.SphereGeometry(0.36, 20, 10, 0, Math.PI * 2, 0, 1.62), second, { at: [0, Y, 0], rot: [0, 0, 0.62] })
}

function muzzle(k: Kit, char: number, second: string) {
  if (char === 2 || char === 4 || char === 8 || char === 11 || char === 9) k.ball(char === 4 ? '#fff6e6' : second, [0.2, Y - 0.1, 0], [0.112, 0.1, 0.16], { ink: 0 })
  else if (char === FROG) k.ball(second, [0.19, Y - 0.14, 0], [0.115, 0.1, 0.2], { ink: 0 })
  else if (char === 10) for (const s of SIDES) k.ball(second, [0.19, Y + 0.02, s * 0.1], [0.115, 0.17, 0.14], { ink: 0 })
  if (char === 10) k.ball(second, [0.19, Y - 0.1, 0], [0.12, 0.11, 0.19], { ink: 0 })
  if (char === 7) for (const s of SIDES) k.ball('#6b625e', [0.285, Y + 0.03, s * 0.125], [0.03, 0.09, 0.07], { ink: 0 })
  if (char === 8) for (const z of [-0.09, 0, 0.09]) k.box('#5a2f1a', [0.22 - Math.abs(z) * 0.3, Y + 0.24, z], [0.02, 0.09, 0.028], { rot: [0, 0, 0.75], ink: 0 })
  if (char === 6) k.ball(second, [0.34, Y - 0.05, 0], [0.09, 0.04, 0.075], { ink: 0.014 })
  else if (char === 5) {
    k.add(new THREE.CylinderGeometry(0.08, 0.085, 0.07, 14), second, { at: [0.34, Y - 0.04, 0], rot: [0, 0, HALF], ink: 0.014 })
    for (const s of SIDES) k.ball(DARK, [0.378, Y - 0.04, s * 0.028], [0.006, 0.02, 0.014], { ink: 0 })
  } else if (char === 9) for (const s of SIDES) k.ball(DARK, [0.315, Y - 0.05, s * 0.05], [0.01, 0.022, 0.018], { ink: 0 })
  else if (char !== FROG && char < 12) k.ball(char < 2 ? '#e0607a' : DARK, [0.325, Y - 0.03, 0], [0.022, 0.022, 0.034], { ink: 0 })
}

function worn(k: Kit, face: number) {
  for (const s of SIDES) {
    if (face === 1) k.add(new THREE.TorusGeometry(0.085, 0.013, 6, 18), DARK, { at: [0.335, Y + 0.03, s * 0.12], rot: [0, HALF - s * 0.25, 0], ink: 0 })
    else if (face === 2) k.box('#22223b', [0.33, Y + 0.03, s * 0.13], [0.03, 0.12, 0.2], { rot: [0, s * -0.3, 0], ink: 0.01 })
    else if (face === 3) k.ball('#4a2f1b', [0.33, Y - 0.075, s * 0.07], [0.03, 0.035, 0.085], { rot: [s * 0.25, 0, 0], ink: 0.008 })
  }
  if (face === 1 || face === 2) k.box(DARK, [0.35, Y + 0.05, 0], [0.02, 0.02, 0.09], { ink: 0 })
}

function hat(k: Kit, l: Look, accent: string) {
  const up = l.char === FROG && l.hat !== 9 ? Y + 0.09 : Y
  const dome = (r: number, theta: number, tilt: number, c: string) => k.add(new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, theta), c, { at: [0, up, 0], rot: [0, 0, tilt] })
  const band = (r: number, w: number, c: string, y: number) => k.add(new THREE.TorusGeometry(r, w, 6, 24), c, { at: [0, up + y, 0], rot: [HALF, 0, 0] })
  if (l.hat === 1) {
    k.add(new THREE.ConeGeometry(0.45, 0.32, 24), '#f3dfa2', { at: [-0.05, up + 0.3, 0], rot: [0, 0, 0.2] })
    k.add(new THREE.TorusGeometry(0.3, 0.012, 4, 24), '#c9a95c', { at: [-0.045, up + 0.27, 0], rot: [HALF, 0.2, 0], ink: 0 })
  } else if (l.hat === 2) {
    dome(0.375, 1.38, 0.16, accent)
    k.add(new THREE.CylinderGeometry(0.24, 0.24, 0.035, 18), accent, { at: [0.3, up + 0.1, 0], size: [1, 1, 0.95] })
    k.ball('#ffffff', [0, up + 0.38, 0], 0.035, { ink: 0 })
  } else if (l.hat === 3) {
    band(0.24, 0.045, '#ffcf33', 0.27)
    for (let i = 0; i < 6; i++) {
      const at: V3 = [Math.cos(i * 1.0472) * 0.24, up + 0.37, Math.sin(i * 1.0472) * 0.24]
      k.add(new THREE.ConeGeometry(0.07, 0.17, 6), '#ffcf33', { at, ink: 0.016 })
    }
    k.ball('#e2483d', [0.285, up + 0.27, 0], 0.032, { ink: 0 })
  } else if (l.hat === 4) {
    for (const s of SIDES) k.add(new THREE.ConeGeometry(0.1, 0.17, 10), accent, { at: [0.1, up + 0.34, 0.12 + s * 0.1], rot: [s * -HALF, 0, 0], size: [0.6, 1, 1] })
    k.ball('#ffffff', [0.12, up + 0.34, 0.12], 0.045)
  } else if (l.hat === 5) {
    dome(0.375, 1.3, 0.2, accent)
    k.add(new THREE.TorusGeometry(0.352, 0.05, 6, 24), '#fff3dc', { at: [0.02, up + 0.12, 0], rot: [HALF, 0.2, 0] })
    k.ball('#fff3dc', [-0.06, up + 0.42, 0], 0.09)
  } else if (l.hat === 6) {
    k.add(new THREE.ConeGeometry(0.19, 0.42, 18), accent, { at: [0, up + 0.46, 0] })
    k.ball('#ffd84d', [0, up + 0.68, 0], 0.055)
  } else if (l.hat === 7) {
    for (let i = 0; i < 5; i++) k.ball('#ffd23f', [0.14, up + 0.3 + Math.sin(i * 1.257) * 0.07, 0.18 + Math.cos(i * 1.257) * 0.07], [0.03, 0.055, 0.055], { ink: 0.012 })
    k.ball('#e8792b', [0.17, up + 0.3, 0.18], 0.035, { ink: 0 })
  } else if (l.hat === 8) {
    dome(0.37, 1.15, 0.2, '#d9342b')
    k.add(new THREE.ConeGeometry(0.24, 0.42, 16), '#d9342b', { at: [-0.12, up + 0.42, 0], rot: [0, 0, 0.55] })
    k.add(new THREE.TorusGeometry(0.34, 0.055, 6, 24), '#ffffff', { at: [0.02, up + 0.15, 0], rot: [HALF, 0.2, 0] })
    k.ball('#ffffff', [-0.25, up + 0.6, 0], 0.075)
  } else if (l.hat === 9) {
    k.add(new THREE.TorusGeometry(0.385, 0.03, 6, 20, Math.PI), accent, { at: [0, up, 0], rot: [0, HALF, 0] })
    for (const s of SIDES) k.ball(accent, [0, up, s * 0.36], [0.11, 0.11, 0.06])
  }
}

/** Đầu, tai, mõm và đồ đội, chưa có mắt miệng (Cầu Lông đổi nét mặt riêng) */
export function addHead(k: Kit, l: Look, accent: string): Kit {
  const { body, second } = paintOf(l)
  k.ball(body, [0, Y, 0], [0.33, 0.32, 0.33])
  ears(k, l.char, body, second)
  muzzle(k, l.char, second)
  worn(k, l.face)
  hat(k, l, accent)
  return k
}

/** Mắt, má, miệng cố định */
export function addFace(k: Kit): Kit {
  for (const s of SIDES) {
    k.ball(DARK, [0.302, Y + 0.03, s * 0.125], [0.025, 0.058, 0.04], { ink: 0 })
    k.ball('#ffffff', [0.324, Y + 0.052, s * 0.125 + 0.012], [0.01, 0.017, 0.014], { ink: 0 })
    k.ball('#f58f7c', [0.272, Y - 0.07, s * 0.185], [0.012, 0.03, 0.045], { ink: 0 })
  }
  return k.add(new THREE.TorusGeometry(0.045, 0.011, 5, 10, Math.PI), DARK, { at: [0.312, Y - 0.085, 0], rot: [Math.PI, HALF, 0], ink: 0 })
}
