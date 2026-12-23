// Nhạc nền Tết: một bài tự soạn (scripts/nhac_tet.py) lặp vòng, nhỏ hơn tiếng trong game.
// Trình duyệt chỉ cho phát sau khi người dùng chạm vào trang, nên file cũng chỉ được tải lúc đó. Nhớ bật tắt theo máy.
import { useSyncExternalStore } from 'react'
import url from './assets/nhac-tet.mp3'
import { isMuted, onMuted, setMuted } from './sound'
import { getItem, setItem } from './storage'

const KEY = 'ccn_music'
const POS_KEY = 'ccn_music_pos'
/** Khớp với PAD và LOOP trong scripts/nhac_tet.py */
const PAD = 0.25
const LOOP = (40 * 4 * 60) / 112
/** Giải mã ở 32 kHz cho đỡ tốn bộ nhớ điện thoại (khoảng 22 MB) */
const RATE = 32000

/** Độ lớn ở từng chỗ. `soft`: game có lúc phải lắng nghe; `off`: game tự phát nhạc */
export const LEVELS = { lobby: 0.3, play: 0.17, soft: 0.09, off: 0 } as const
export type MusicPlace = keyof typeof LEVELS

let want = getItem(KEY) !== '0'
let place: MusicPlace = 'lobby'
let touched = false
let ctx: AudioContext | null = null
let gain: GainNode | null = null
let song: Promise<AudioBuffer> | null = null
let node: AudioBufferSourceNode | null = null
let startedAt = 0
const subs = new Set<() => void>()

export const musicOn = () => want && !isMuted()
const audible = () => touched && musicOn() && LEVELS[place] > 0 && document.visibilityState === 'visible'

async function load(): Promise<AudioBuffer> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`nhạc nền: ${res.status}`)
  const bytes = await res.arrayBuffer()
  return new OfflineAudioContext(2, 1, RATE).decodeAudioData(bytes)
}

function lastPos(): number {
  try {
    const x = Number(sessionStorage.getItem(POS_KEY))
    return x > 0 && x < LOOP ? x : 0
  } catch {
    return 0
  }
}

/** Sang trang khác (sảnh → game) thì nhạc đi tiếp từ chỗ đang nghe */
function savePos() {
  if (!ctx || !node) return
  try {
    sessionStorage.setItem(POS_KEY, String((ctx.currentTime - startedAt) % LOOP))
  } catch {
    /* trình duyệt chặn bộ nhớ: bài phát lại từ đầu */
  }
}

async function start() {
  if (!ctx || !gain) {
    ctx = new AudioContext()
    gain = ctx.createGain()
    gain.gain.value = 0
    gain.connect(ctx.destination)
  }
  // gọi ngay trong lúc chạm, trước mọi await, thì iPhone mới cho phát
  if (ctx.state !== 'running') ctx.resume().catch(() => {})
  if (!node) {
    const buffer = await (song ??= load())
    if (node || !ctx || !gain) return
    node = ctx.createBufferSource()
    node.buffer = buffer
    node.loop = true
    node.loopStart = PAD
    node.loopEnd = PAD + LOOP
    node.connect(gain)
    const from = lastPos()
    startedAt = ctx.currentTime - from
    node.start(0, PAD + from)
    if (!audible()) return sync()
  }
  gain.gain.cancelScheduledValues(ctx.currentTime)
  gain.gain.setTargetAtTime(LEVELS[place], ctx.currentTime, 0.4)
}

function sync() {
  if (audible()) {
    start().catch(() => {
      song = null // mất mạng: lần chạm sau thử lại
    })
  } else if (ctx && gain) {
    gain.gain.cancelScheduledValues(ctx.currentTime)
    gain.gain.setValueAtTime(0, ctx.currentTime)
    ctx.suspend().catch(() => {})
  }
}

const changed = () => {
  sync()
  subs.forEach((f) => f())
}

export function setMusic(on: boolean) {
  want = on
  setItem(KEY, on ? '1' : '0')
  if (on && isMuted()) setMuted(false) // changed() chạy qua onMuted
  else changed()
}

export function setMusicPlace(p: MusicPlace) {
  if (p === place) return
  place = p
  sync()
}

/** Gọi một lần lúc mở web */
export function initMusic() {
  const touch = () => {
    touched = true
    if (audible() && (!node || ctx?.state !== 'running')) sync()
  }
  // iOS không tính pointerdown là thao tác mở tiếng nên nghe lúc nhấc tay
  for (const e of ['touchend', 'pointerup', 'click', 'keydown'] as const) window.addEventListener(e, touch, { capture: true, passive: true })
  // Tab cũ còn mở mà ẩn đi thì im
  document.addEventListener('visibilitychange', sync)
  window.addEventListener('pagehide', savePos)
  onMuted(changed)
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return
    want = e.newValue !== '0'
    changed()
  })
}

const subscribe = (f: () => void) => {
  subs.add(f)
  return () => void subs.delete(f)
}
export const useMusicOn = () => useSyncExternalStore(subscribe, musicOn)
