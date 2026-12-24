import { useSyncExternalStore } from 'react'
import { getItem, setItem } from './storage'
let ctx: AudioContext | null = null
let muted = getItem('ccn_muted') === '1'

export function isMuted() {
  return muted
}
const subs = new Set<() => void>()
export function setMuted(m: boolean) {
  muted = m
  setItem('ccn_muted', m ? '1' : '0')
  subs.forEach((f) => f())
}
/** Báo khi bật tắt tiếng. Trả về hàm gỡ */
export function onMuted(f: () => void): () => void {
  subs.add(f)
  return () => void subs.delete(f)
}
export const useMuted = () => useSyncExternalStore(onMuted, isMuted)

function tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.12, delay = 0) {
  if (muted) return
  try {
    ctx = ctx || new AudioContext()
    const t = ctx.currentTime + delay
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(ctx.destination)
    o.start(t)
    o.stop(t + dur)
  } catch {
    /* ignore */
  }
}

/** Tiếng rào ngắn (xèo, rộp) lọc quanh `freq` */
function noise(freq: number, dur: number, vol: number, delay = 0) {
  if (muted) return
  try {
    ctx = ctx || new AudioContext()
    const t = ctx.currentTime + delay
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    const src = ctx.createBufferSource()
    src.buffer = buf
    const f = ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.value = freq
    const g = ctx.createGain()
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f).connect(g).connect(ctx.destination)
    src.start(t)
  } catch {
    /* ignore */
  }
}

export const sfx = {
  sizzle() {
    noise(5200, 0.7, 0.12)
  },
  crunch() {
    for (let i = 0; i < 4; i++) noise(1800 + Math.random() * 1500, 0.05, 0.25, i * 0.045)
  },
  coins() {
    for (let i = 0; i < 4; i++) tone(2100 + Math.random() * 900, 0.08, 'triangle', 0.06, i * 0.06)
  },
  ting() {
    tone(1318, 0.18, 'sine', 0.12)
    tone(1760, 0.35, 'sine', 0.12, 0.13)
  },
  wrong() {
    tone(220, 0.14, 'square', 0.05)
    tone(165, 0.22, 'square', 0.05, 0.12)
  },
  roll() {
    for (let i = 0; i < 6; i++) tone(300 + Math.random() * 500, 0.05, 'square', 0.04, i * 0.07)
  },
  step() {
    tone(660, 0.06, 'triangle', 0.08)
  },
  kick() {
    tone(180, 0.25, 'sawtooth', 0.12)
    tone(90, 0.35, 'square', 0.08, 0.05)
  },
  home() {
    tone(784, 0.12, 'triangle', 0.1)
    tone(1046, 0.18, 'triangle', 0.1, 0.1)
  },
  turn() {
    tone(880, 0.09, 'sine', 0.08)
    tone(1320, 0.12, 'sine', 0.06, 0.08)
  },
  plop() {
    tone(240, 0.08, 'sine', 0.12)
    tone(150, 0.12, 'sine', 0.1, 0.05)
  },
  splash() {
    tone(120, 0.28, 'sawtooth', 0.1)
    tone(70, 0.4, 'square', 0.08, 0.03)
    for (let i = 0; i < 4; i++) tone(500 + Math.random() * 700, 0.05, 'triangle', 0.04, 0.06 + i * 0.05)
  },
  clank(vol = 1) {
    for (const [f, d] of [[1870, 0.35], [2630, 0.22], [1240, 0.28]]) tone(f, d, 'triangle', 0.09 * vol)
    tone(1540, 0.2, 'square', 0.025 * vol, 0.09)
    tone(1960, 0.16, 'triangle', 0.05 * vol, 0.17)
  },
  /** Hai viên bi thuỷ tinh chạm nhau */
  marble(vol = 1) {
    tone(2350 + Math.random() * 500, 0.07, 'triangle', 0.12 * vol)
    tone(4100, 0.04, 'sine', 0.05 * vol)
  },
  /** Cười khúc khích */
  giggle(vol = 1) {
    for (let i = 0; i < 4; i++) tone(i % 2 ? 980 : 1180, 0.07, 'triangle', 0.07 * vol, i * 0.1)
  },
  whoosh() {
    for (let i = 0; i < 4; i++) tone(520 - i * 70, 0.06, 'sine', 0.05, i * 0.035)
  },
  /** Tiếng vợt chạm cầu, hard từ 0 tới 1 */
  pock(hard = 0.4) {
    tone(520 + hard * 260, 0.05, 'triangle', 0.1 + hard * 0.08)
    tone(1500 + hard * 700, 0.03, 'square', 0.02 + hard * 0.03)
    if (hard > 0.8) tone(140, 0.16, 'sawtooth', 0.09, 0.01)
  },
  /** Súng nước xịt */
  spray() {
    tone(1500 + Math.random() * 900, 0.07, 'sine', 0.022)
    tone(700 + Math.random() * 300, 0.05, 'triangle', 0.016, 0.02)
  },
  /** Bóng nước vỡ */
  gush() {
    tone(170, 0.16, 'sine', 0.13)
    for (let i = 0; i < 6; i++) tone(600 + Math.random() * 900, 0.06, 'sine', 0.04, 0.03 + i * 0.035)
  },
  win() {
    ;[523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.1, i * 0.13))
  },
}
