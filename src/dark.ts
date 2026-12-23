// Chế độ tối: nhớ lựa chọn trên máy này. Chưa bấm nút lần nào thì web giữ màu sáng như cũ.
// index.html đặt sẵn data-theme trước khi vẽ để trang không loé sáng; ở đây chỉ lo lúc bấm nút.
import { useSyncExternalStore } from 'react'
import { getItem, setItem } from './storage'

export const THEME_KEY = 'ccn_theme'
const subs = new Set<() => void>()
let dark = getItem(THEME_KEY) === 'dark'

function apply() {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#1b1612' : '#e9dcc0')
  subs.forEach((f) => f())
}

export function setDark(on: boolean) {
  dark = on
  setItem(THEME_KEY, on ? 'dark' : 'light')
  apply()
}

// đổi ở một tab thì các tab khác đổi theo
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key !== THEME_KEY) return
    dark = e.newValue === 'dark'
    apply()
  })

const subscribe = (f: () => void) => {
  subs.add(f)
  return () => void subs.delete(f)
}
export const useDark = () => useSyncExternalStore(subscribe, () => dark)
