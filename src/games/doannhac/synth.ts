// Đàn tổng hợp bằng WebAudio: không tải file âm thanh nào.
import { isMuted } from '../../sound'
import type { Song } from './songs'

export const VOICES = [
  { id: 'dan', name: 'Đàn', emoji: '🎹' },
  { id: 'sao', name: 'Sáo', emoji: '🪈' },
  { id: 'ken', name: 'Kèn', emoji: '🎺' },
  { id: 'meo', name: 'Mèo', emoji: '🐱' },
] as const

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

/** Trình duyệt chỉ cho phát tiếng sau khi người dùng chạm vào trang */
export function wakeAudio(): void {
  const a = audio()
  if (a && a.ctx.state !== 'running') a.ctx.resume().catch(() => {})
}
export function audioReady(): boolean {
  return audio()?.ctx.state === 'running'
}

/** Phát một nốt sau `delay` giây. Trả về hàm dừng. */
export function playNote(midi: number, voice: number, dur = 0.5, delay = 0): () => void {
  const a = isMuted() ? null : audio()
  if (!a || a.ctx.state !== 'running') return () => {}
  const t = a.ctx.currentTime + Math.max(0, delay)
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
