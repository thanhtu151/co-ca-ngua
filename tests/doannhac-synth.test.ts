// Mở tiếng trên iPhone: loa mở chậm sau cú chạm, và chỉ mở khi có chạm
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

let started = 0
class FakeCtx {
  state = 'suspended'
  currentTime = 0
  destination = {}
  resume = () => Promise.resolve() // như iPhone: chưa chạy ngay
  createGain = () => node()
  createDynamicsCompressor = () => node()
  createOscillator = () => ({ ...node(), start: () => void started++, stop() {} })
}
const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} })
const node = () => ({ gain: param(), frequency: param(), connect: (x: unknown) => x, disconnect() {} })

beforeEach(() => {
  started = 0
  vi.resetModules()
  vi.stubGlobal('AudioContext', FakeCtx)
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {} })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('nốt gõ ngay sau cú chạm đầu tiên không bị mất dù loa chưa kịp mở', async () => {
  const { playNote, wakeAudio } = await import('../src/games/doannhac/synth')
  playNote(60, 0)
  expect(started).toBe(0) // chưa chạm: bỏ, không dồn tiếng
  wakeAudio()
  playNote(60, 0)
  expect(started).toBeGreaterThan(0)
})
it('loa mãi không mở thì không dồn nốt lại', async () => {
  vi.useFakeTimers({ toFake: ['performance'] })
  const { playNote, wakeAudio } = await import('../src/games/doannhac/synth')
  wakeAudio()
  vi.advanceTimersByTime(1500)
  playNote(60, 0)
  expect(started).toBe(0)
})
it('nút gạt im lặng: chơi đàn thì vẫn kêu, quản trò mở nhạc ngoài thì không giành loa', async () => {
  const audioSession = { type: 'auto' }
  vi.stubGlobal('navigator', { audioSession })
  const { setAudioSession } = await import('../src/games/doannhac/synth')
  setAudioSession(false)
  expect(audioSession.type).toBe('playback')
  setAudioSession(true)
  expect(audioSession.type).toBe('ambient')
  setAudioSession(null)
  expect(audioSession.type).toBe('auto')
})
