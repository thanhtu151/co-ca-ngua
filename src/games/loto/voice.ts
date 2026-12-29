// Đọc số bằng giọng Việt có sẵn trên máy; máy không có giọng Việt thì thôi, đã có chữ và tiếng cầu
import { isMuted } from '../../sound'

export function say(text: string, rate: number) {
  if (isMuted() || typeof speechSynthesis === 'undefined') return
  try {
    const voice = speechSynthesis.getVoices().find((v) => /^vi/i.test(v.lang))
    if (!voice) return
    const u = new SpeechSynthesisUtterance(text)
    u.voice = voice
    u.lang = voice.lang
    u.rate = rate
    speechSynthesis.cancel()
    speechSynthesis.speak(u)
  } catch {
    /* máy không đọc được thì thôi */
  }
}

export function hush() {
  try {
    speechSynthesis.cancel()
  } catch {
    /* máy không có giọng đọc */
  }
}
