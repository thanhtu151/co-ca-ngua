// Nút thử tiếng ở phòng chờ: mỗi người tự kiểm tra loa trước khi vào ván
import { useState } from 'react'
import { isMuted, setMuted } from '../../sound'
import { playNote, wakeAudio } from './synth'

export function SoundCheck() {
  const [tried, setTried] = useState(false)
  return (
    <div className="dn-check">
      <button
        type="button"
        className="btn"
        onClick={() => {
          if (isMuted()) setMuted(false)
          wakeAudio()
          ;[60, 64, 67, 72].forEach((m, i) => playNote(m, 0, 0.5, 0.05 + i * 0.22))
          setTried(true)
        }}
      >
        🔊 Thử tiếng
      </button>
      {tried && <small>Không nghe thấy gì? Tăng âm lượng, xem lại tai nghe hoặc loa Bluetooth. iPhone thì tắt chế độ im lặng.</small>}
    </div>
  )
}
