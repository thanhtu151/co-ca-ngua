import { useEffect, useRef } from 'react'

/** Bao lâu không chạm, không gõ, không rê chuột thì tự rời phòng */
export const IDLE_MS = 15 * 60_000

const SIGNS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const

/** Gọi `onIdle` khi người chơi bỏ quên trang quá lâu */
export function useIdle(enabled: boolean, onIdle: () => void) {
  const idle = useRef(onIdle)
  useEffect(() => {
    idle.current = onIdle
  })
  useEffect(() => {
    if (!enabled) return
    // bản kiểm thử rút ngắn được thời gian chờ
    const limit = (import.meta.env.VITE_FIREBASE_EMULATOR && Number(localStorage.getItem('ccn_idle_ms'))) || IDLE_MS
    let last = Date.now()
    let fired = false
    const check = () => {
      if (fired || Date.now() - last < limit) return
      fired = true
      idle.current()
    }
    const touch = () => {
      check() // máy vừa ngủ dậy sau giờ hạn thì vẫn tính là đã bỏ quên
      last = Date.now()
    }
    const shown = () => document.visibilityState === 'visible' && touch()
    for (const e of SIGNS) addEventListener(e, touch, { capture: true, passive: true })
    document.addEventListener('visibilitychange', shown)
    const iv = setInterval(check, Math.min(15_000, limit / 4))
    return () => {
      clearInterval(iv)
      for (const e of SIGNS) removeEventListener(e, touch, { capture: true })
      document.removeEventListener('visibilitychange', shown)
    }
  }, [enabled])
}
