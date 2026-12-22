// Tiếng quản trò: đọc số bằng giọng Việt có sẵn trên máy; máy không có giọng Việt thì thôi, đã có chữ và tiếng còi
import { isMuted } from '../../sound'

const WORDS = ['không', 'một', 'hai', 'ba', 'bốn']

export function shout(nums: number[], extra: boolean) {
  if (isMuted() || typeof speechSynthesis === 'undefined') return
  try {
    const voice = speechSynthesis.getVoices().find((v) => /^vi/i.test(v.lang))
    if (!voice) return
    const u = new SpeechSynthesisUtterance((extra ? 'Thêm số ' : 'Số ') + nums.map((n) => WORDS[n] ?? n).join(' và ') + '!')
    u.voice = voice
    u.lang = voice.lang
    u.rate = 1.25
    speechSynthesis.cancel()
    speechSynthesis.speak(u)
  } catch {
    /* máy không đọc được thì thôi */
  }
}
