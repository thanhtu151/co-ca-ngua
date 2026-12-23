// Máy quay của bàn cờ, dùng chung cho bàn phẳng và bàn 3D: tự bám theo quân, nhìn cả bàn, hoặc để người chơi tự kéo và phóng.
import { COLS, ROWS } from './geo'

export type CamMode = 'full' | 'follow' | 'free'
export const MAX_ZOOM = 3.2
const FOLLOW_ZOOM = 1.75
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const TAP = 9 // xê dịch dưới chừng này điểm ảnh vẫn là chạm

export class BoardCam {
  mode: CamMode = 'full'
  k = 1
  x = COLS / 2
  y = ROWS / 2
  /** Một điểm ảnh bằng bao nhiêu ô, bàn đang vẽ ghi vào đây */
  scale = { x: 0.01, y: 0.01 }
  /** Nửa khung nhìn khi thấy cả bàn, tính bằng ô */
  half = { x: COLS / 2, y: ROWS / 2 }
  held = false
  /** Vừa kéo hoặc chụm thì cú chạm kế tiếp không tính là bấm ô */
  dragged = false
  private fingers = new Map<number, { x: number; y: number }>()
  private from = { x: 0, y: 0 }
  onMode: (m: CamMode) => void = () => {}

  set(mode: CamMode) {
    if (mode === 'full') [this.k, this.x, this.y] = [1, COLS / 2, ROWS / 2]
    if (this.mode === mode) return
    this.mode = mode
    this.onMode(mode)
  }
  /** Tâm nhìn và độ phóng muốn tới */
  aim(token?: readonly number[]) {
    if (this.mode === 'full') return { x: COLS / 2, y: ROWS / 2, k: 1 }
    if (this.mode === 'follow') {
      this.k = FOLLOW_ZOOM
      if (token) [this.x, this.y] = [token[0], token[1] - 0.4]
      this.fit()
    }
    return { x: this.x, y: this.y, k: this.k }
  }
  private fit() {
    const inside = (v: number, half: number, size: number, spare: number) => (half - spare > size / 2 ? size / 2 : clamp(v, half - spare, size - half + spare))
    this.x = inside(this.x, this.half.x / this.k, COLS, 0.2)
    this.y = inside(this.y, this.half.y / this.k, ROWS, 0.7)
  }
  /** Phóng quanh một điểm, tính bằng điểm ảnh lệch khỏi giữa khung */
  zoom(by: number, dx = 0, dy = 0) {
    const k = clamp(this.k * by, 1, MAX_ZOOM)
    if (k <= 1.02) return this.set('full')
    const keep = 1 - this.k / k
    this.x += dx * this.scale.x * keep
    this.y += dy * this.scale.y * keep
    this.scale = { x: (this.scale.x * this.k) / k, y: (this.scale.y * this.k) / k }
    this.k = k
    this.set('free')
    this.fit()
  }
  /** Bàn đang vẽ báo một điểm ảnh bằng bao nhiêu ô và khung rộng cao bao nhiêu điểm ảnh */
  sees(x: number, y: number, k: number, w: number, h: number) {
    this.scale = { x, y }
    this.half = { x: (x * w * k) / 2, y: (y * h * k) / 2 }
  }
  private pan(dx: number, dy: number) {
    this.x -= dx * this.scale.x
    this.y -= dy * this.scale.y
    this.set('free')
    this.fit()
  }

  /** Gắn chuột, cuộn và ngón tay vào khung bàn cờ */
  attach(el: HTMLElement) {
    const mid = () => {
      const r = el.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    }
    const wheel = (e: WheelEvent) => {
      // đang nhìn cả bàn mà cuộn ra thì để trang cuộn như thường
      if (e.deltaY > 0 && this.k <= 1) return
      e.preventDefault()
      const m = mid()
      this.zoom(Math.exp(-clamp(e.deltaY * (e.deltaMode ? 30 : 1), -120, 120) * (e.ctrlKey ? 0.01 : 0.0022)), e.clientX - m.x, e.clientY - m.y)
    }
    const down = (e: PointerEvent) => {
      if ((e.target as Element).closest('button')) return
      if (!this.fingers.size) {
        this.dragged = false
        this.from = { x: e.clientX, y: e.clientY }
      }
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      this.held = true
    }
    const move = (e: PointerEvent) => {
      const p = this.fingers.get(e.pointerId)
      if (!p) return
      const other = [...this.fingers].find(([id]) => id !== e.pointerId)?.[1]
      const next = { x: e.clientX, y: e.clientY }
      if (other) {
        const m = mid()
        const a = Math.hypot(p.x - other.x, p.y - other.y)
        const b = Math.hypot(next.x - other.x, next.y - other.y)
        this.dragged = true
        if (this.k > 1) this.pan((next.x - p.x) / 2, (next.y - p.y) / 2)
        this.zoom(b / Math.max(a, 10), (next.x + other.x) / 2 - m.x, (next.y + other.y) / 2 - m.y)
      } else {
        if (!this.dragged && Math.hypot(next.x - this.from.x, next.y - this.from.y) < TAP) return
        this.dragged = true
        // đang tự bám theo quân thì ngón tay vẫn cuộn trang như thường
        if (this.mode === 'free' || (this.mode === 'follow' && e.pointerType === 'mouse')) this.pan(next.x - p.x, next.y - p.y)
      }
      this.fingers.set(e.pointerId, next)
    }
    const up = (e: PointerEvent) => {
      this.fingers.delete(e.pointerId)
      this.held = this.fingers.size > 0
    }
    // hai ngón tay luôn là phóng bàn cờ; một ngón chỉ kéo bàn khi người chơi đã tự phóng, còn không thì cuộn trang
    const touch = (e: TouchEvent) => {
      if (e.cancelable && (e.touches.length > 1 || this.mode === 'free')) e.preventDefault()
    }
    const click = (e: MouseEvent) => {
      if (!this.dragged || (e.target as Element).closest('button')) return
      e.stopPropagation()
      this.dragged = false
    }
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    el.addEventListener('touchmove', touch, { passive: false })
    el.addEventListener('click', click, true)
    return () => {
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      el.removeEventListener('touchmove', touch)
      el.removeEventListener('click', click, true)
    }
  }
}
