// Đàn tổng hợp bằng WebAudio: không tải file âm thanh nào.
import { isMuted } from '../../sound'
import type { Song } from './songs'

export const VOICES = [
  { id: 'dan', name: 'Đàn', emoji: '🎹' },
  { id: 'sao', name: 'Sáo', emoji: '🪈' },
  { id: 'ken', name: 'Kèn', emoji: '🎺' },
  { id: 'meo', name: 'Mèo', emoji: '🐱' },
] as const

/** Bộ trống để gõ nhịp nhạc trẻ: gửi chung đường với nốt nhạc, tiếng số DRUM, nốt = DRUM_BASE + thứ tự */
export const DRUM = 4
export const DRUM_BASE = 36
export const DRUMS = ['Bùm', 'Chát', 'Vỗ tay', 'Xì', 'Tùng', 'Cốc'] as const

let ctx: AudioContext | null = null
let master: GainNode | null = null

function audio(): { ctx: AudioContext; out: GainNode } | null {
  try {
    if (!ctx || !master) {
      ctx = new AudioContext()
      master = ctx.createGain()
      master.gain.value = 0.55
      // chặn vỡ tiếng khi gõ dồn dập
      master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination)
    }
    return { ctx, out: master }
  } catch {
    return null
  }
}

const WAKE_MS = 1000
let askedAt = -Infinity

/** Trình duyệt chỉ cho phát tiếng sau khi người dùng chạm vào trang */
export function wakeAudio(): void {
  const a = audio()
  if (!a || a.ctx.state === 'running') return
  askedAt = performance.now()
  a.ctx.resume().catch(() => {})
}

/**
 * iPhone mặc định cho WebAudio im theo nút gạt im lặng; kiểu 'playback' (iOS 17 trở lên) thì vẫn kêu.
 * `mix`: quản trò đang mở nhạc bằng app khác trên cùng máy, nên không giành loa của app đó.
 */
export function setAudioSession(mix: boolean | null): void {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
  try {
    if (session) session.type = mix === null ? 'auto' : mix ? 'ambient' : 'playback'
  } catch {
    /* trình duyệt không hỗ trợ */
  }
}

/** Chạm hay gõ phím ở bất cứ đâu cũng mở tiếng: người chỉ ngồi nghe không phải tìm nút. Trả về hàm gỡ. */
export function wakeOnTouch(): () => void {
  // iOS không tính pointerdown là thao tác mở tiếng nên phải nghe cả lúc nhấc tay
  const events = ['touchend', 'pointerup', 'click', 'keydown'] as const
  const shown = () => document.visibilityState === 'visible' && ctx && wakeAudio()
  for (const e of events) window.addEventListener(e, wakeAudio, { capture: true, passive: true })
  document.addEventListener('visibilitychange', shown)
  return () => {
    for (const e of events) window.removeEventListener(e, wakeAudio, { capture: true })
    document.removeEventListener('visibilitychange', shown)
  }
}
export function audioReady(): boolean {
  return audio()?.ctx.state === 'running'
}

let hiss: AudioBuffer | null = null
function drum(a: { ctx: AudioContext; out: GainNode }, i: number, t: number): () => void {
  const env = a.ctx.createGain()
  env.connect(a.out)
  const len = [0.28, 0.2, 0.16, 0.07, 0.35, 0.09][i] ?? 0.2
  env.gain.setValueAtTime(i === 3 ? 0.4 : 1, t)
  env.gain.exponentialRampToValueAtTime(0.0001, t + len)
  const parts: AudioScheduledSourceNode[] = []
  if (i !== 2 && i !== 3) {
    const o = a.ctx.createOscillator()
    const f = [150, 190, 0, 0, 210, 820][i] ?? 200
    o.type = i === 5 ? 'square' : 'sine'
    o.frequency.setValueAtTime(f, t)
    if (i !== 5) o.frequency.exponentialRampToValueAtTime(f * (i === 0 ? 0.3 : 0.6), t + len * 0.7)
    o.connect(env)
    parts.push(o)
  }
  if (i >= 1 && i <= 3) {
    if (!hiss) {
      hiss = a.ctx.createBuffer(1, a.ctx.sampleRate / 4, a.ctx.sampleRate)
      const d = hiss.getChannelData(0)
      for (let k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1
    }
    const n = a.ctx.createBufferSource()
    const flt = a.ctx.createBiquadFilter()
    n.buffer = hiss
    flt.type = i === 2 ? 'bandpass' : 'highpass'
    flt.frequency.value = [0, 1500, 1300, 7000][i]
    n.connect(flt).connect(env)
    parts.push(n)
  }
  for (const p of parts) {
    p.start(t)
    p.stop(t + len + 0.02)
  }
  parts[0].onended = () => env.disconnect()
  return () => parts.forEach((p) => p.stop())
}

/** Phát một nốt sau `delay` giây. Trả về hàm dừng. */
export function playNote(midi: number, voice: number, dur = 0.5, delay = 0): () => void {
  const a = isMuted() ? null : audio()
  if (!a) return () => {}
  // vừa chạm xong thì loa còn đang mở: cứ xếp nốt vào hàng, loa mở là kêu. Để lâu thì bỏ, kẻo dồn tiếng.
  if (a.ctx.state !== 'running' && performance.now() - askedAt > WAKE_MS) return () => {}
  const t = a.ctx.currentTime + Math.max(0, delay)
  if (voice === DRUM) return drum(a, midi - DRUM_BASE, t)
  const f = 440 * 2 ** ((midi - 69) / 12)
  const env = a.ctx.createGain()
  env.connect(a.out)
  const oscs: OscillatorNode[] = []
  const osc = (type: OscillatorType, freq: number, vol: number, to: AudioNode = env) => {
    const o = a.ctx.createOscillator()
    const g = a.ctx.createGain()
    o.type = type
    o.frequency.value = freq
    g.gain.value = vol
    o.connect(g).connect(to)
    oscs.push(o)
    return o
  }
  const id = VOICES[voice]?.id ?? 'dan'
  let end = t + Math.max(0.18, dur)
  env.gain.setValueAtTime(0.0001, t)
  if (id === 'dan') {
    end = t + Math.max(0.5, dur * 1.3)
    osc('triangle', f, 0.6)
    osc('sine', f * 2, 0.18)
    osc('sine', f * 3, 0.06)
    env.gain.exponentialRampToValueAtTime(0.9, t + 0.008)
    env.gain.exponentialRampToValueAtTime(0.0001, end)
  } else if (id === 'sao') {
    const o = osc('sine', f * 2, 0.5)
    osc('triangle', f, 0.12)
    const lfo = a.ctx.createOscillator()
    const depth = a.ctx.createGain()
    lfo.frequency.value = 5.5
    depth.gain.value = f * 0.016
    lfo.connect(depth).connect(o.frequency)
    oscs.push(lfo)
    env.gain.exponentialRampToValueAtTime(0.7, t + 0.05)
    env.gain.setValueAtTime(0.7, end - 0.08)
    env.gain.exponentialRampToValueAtTime(0.0001, end)
  } else {
    const filter = a.ctx.createBiquadFilter()
    filter.connect(env)
    const o = osc('sawtooth', f, 0.5, filter)
    if (id === 'ken') {
      filter.type = 'lowpass'
      filter.frequency.setValueAtTime(f * 2, t)
      filter.frequency.linearRampToValueAtTime(f * 5, t + 0.06)
      env.gain.exponentialRampToValueAtTime(0.5, t + 0.03)
      env.gain.setValueAtTime(0.5, end - 0.06)
    } else {
      // "meo": miệng mở ra rồi khép lại, cuối nốt hơi chùng xuống
      end = t + Math.max(0.32, dur)
      const L = end - t
      filter.type = 'bandpass'
      filter.Q.value = 3
      filter.frequency.setValueAtTime(600, t)
      filter.frequency.linearRampToValueAtTime(2000, t + L * 0.35)
      filter.frequency.linearRampToValueAtTime(700, end)
      o.frequency.setValueAtTime(f * 0.93, t)
      o.frequency.linearRampToValueAtTime(f, t + 0.06)
      o.frequency.setValueAtTime(f, t + L * 0.7)
      o.frequency.linearRampToValueAtTime(f * 0.94, end)
      env.gain.exponentialRampToValueAtTime(1, t + 0.05)
      env.gain.setValueAtTime(1, t + L * 0.6)
    }
    env.gain.exponentialRampToValueAtTime(0.0001, end)
  }
  for (const o of oscs) {
    o.start(t)
    o.stop(end + 0.02)
  }
  oscs[0].onended = () => env.disconnect()
  return () => {
    for (const o of oscs) {
      try {
        o.stop()
      } catch {
        /* đã dừng */
      }
    }
  }
}

export const beatSec = (song: Song) => 60 / (song.bpm || 120)

/** Hát mẫu cả bài đúng nhịp (chỉ trên máy này). Trả về hàm dừng. */
export function playSong(song: Song, voice = 0, maxSec = 60): () => void {
  const stops: (() => void)[] = []
  let at = 0.05
  for (const n of song.notes) {
    const len = n.d * beatSec(song)
    if (at + len > maxSec) break
    stops.push(playNote(n.m, voice, len * 0.95, at))
    at += len
  }
  return () => stops.forEach((f) => f())
}

/** Thời điểm (ms) từng nốt khi đàn đúng nhịp, và tổng độ dài một lượt */
export function songTimes(song: Song): { at: number[]; total: number } {
  let t = 0
  const at = song.notes.map((n) => {
    const x = t
    t += n.d * beatSec(song) * 1000
    return x
  })
  return { at, total: t }
}
