// Sân phẳng nhìn từ trên xuống: dùng khi máy không chạy được 3D và trong lúc chờ tải sân 3D.
import { EDGE, VIEW_H, VIEW_W, bossMarble, dust, ground, rock, smallMarble } from './art'
import { HOLES, HOLE_R, ROCK_R, SHOOTER_R, isRock } from './sim'
import { HOLE_MODE } from './logic'
import type { Frame, Guide, View } from './view'

export class FlatView implements View {
  flat = true
  private cv = document.createElement('canvas')
  private base: { px: number; mode: number; c: HTMLCanvasElement } | null = null
  private host: HTMLElement
  private box = { k: 1, x: 0, y: 0 }

  constructor(host: HTMLElement) {
    this.host = host
    host.replaceChildren(this.cv)
  }
  draw(f: Frame) {
    const { cv, host } = this
    const g = cv.getContext('2d')
    const w = host.clientWidth
    const h = host.clientHeight
    if (!g || !w || !h) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    // chỉ gán cỡ khi đổi thật, gán lại là canvas bị xoá trắng
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr)
      cv.height = Math.round(h * dpr)
    }
    const k = Math.min(w / VIEW_W, (h - f.pad) / VIEW_H)
    this.box = { k, x: (w - VIEW_W * k) / 2 + EDGE * k, y: (h - f.pad - VIEW_H * k) / 2 + EDGE * k }
    const px = Math.round(VIEW_W * k * dpr)
    if (!this.base || this.base.px !== px || this.base.mode !== f.mode) {
      const c = document.createElement('canvas')
      c.width = px
      c.height = Math.round(VIEW_H * k * dpr)
      const b = c.getContext('2d')!
      b.scale(k * dpr, k * dpr)
      ground(b, f.mode)
      this.base = { px, mode: f.mode, c }
    }
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.fillStyle = '#7fae4e'
    g.fillRect(0, 0, cv.width, cv.height)
    g.drawImage(this.base.c, (this.box.x - EDGE * k) * dpr, (this.box.y - EDGE * k) * dpr)
    g.setTransform(k * dpr, 0, 0, k * dpr, this.box.x * dpr, this.box.y * dpr)
    if (f.mode === HOLE_MODE)
      for (let i = 0; i < HOLES.length; i += 2) {
        g.beginPath()
        g.arc(HOLES[i], HOLES[i + 1], HOLE_R, 0, Math.PI * 2)
        g.fillStyle = '#4a2b14'
        g.fill()
        g.strokeStyle = '#a56f3d'
        g.lineWidth = 0.9
        g.stroke()
      }

    for (const b of f.balls) {
      if (b.hole >= 0) continue
      // càng bay cao bóng càng trôi xa và nhạt
      g.beginPath()
      g.ellipse(b.x + 0.9 + b.z * 0.5, b.y + 1.2 + b.z * 0.6, b.r * 1.02, b.r * 0.9, 0, 0, Math.PI * 2)
      g.fillStyle = `rgba(70,38,14,${0.32 / (1 + b.z / 14)})`
      g.fill()
    }
    if (f.boss) {
      const beat = 1 + Math.sin(f.t / 220) * 0.12
      g.beginPath()
      g.arc(f.boss.x, f.boss.y, f.boss.r * 1.75 * beat, 0, Math.PI * 2)
      g.strokeStyle = '#fff'
      g.lineWidth = 0.7
      g.stroke()
      if (f.guide) this.guide(g, f.boss, f.guide)
    }
    for (const b of [...f.balls].sort((a, b) => a.z - b.z)) {
      if (isRock(b.id)) {
        rock(g, b.x, b.y, ROCK_R)
        continue
      }
      g.save()
      g.translate(b.x, b.y)
      const z = f.size(b) * b.r * (b.hole >= 0 ? 0.8 : 1 + b.z / 45)
      g.scale(z, z)
      if (b.id >= 100) bossMarble(g, b.id - 100, b.roll / b.r)
      else smallMarble(g, f.kinds[b.id * 3 + 2], b.roll / b.r + b.id)
      g.restore()
    }
    if (f.dust && f.boss) dust(g, f.boss.x, f.boss.y, f.t)
  }
  private guide(g: CanvasRenderingContext2D, boss: { x: number; y: number; r: number }, u: Guide) {
    const dx = Math.cos(u.a)
    const dy = Math.sin(u.a)
    const back = boss.r + 2 + u.pow * 13
    g.lineCap = 'round'
    for (const [c, lw] of [['#3a2412', 3], [u.color, 1.8]] as const) {
      g.beginPath()
      g.moveTo(boss.x - dx * boss.r, boss.y - dy * boss.r)
      g.lineTo(boss.x - dx * back, boss.y - dy * back)
      g.strokeStyle = c
      g.lineWidth = lw
      g.stroke()
    }
    if (!u.path) return
    g.fillStyle = '#fff'
    g.strokeStyle = 'rgba(58,36,18,.7)'
    g.lineWidth = 0.3
    for (const [x, y, z] of u.path.dots) {
      g.beginPath()
      g.arc(x, y, 0.72 * (1 + z / 16), 0, Math.PI * 2)
      g.fill()
      g.stroke()
    }
    if (!u.path.ball) return
    const [hx, hy] = u.path.end
    g.beginPath()
    g.arc(hx, hy, SHOOTER_R, 0, Math.PI * 2)
    g.setLineDash([1.3, 1])
    g.strokeStyle = '#fff'
    g.lineWidth = 0.6
    g.stroke()
    g.setLineDash([])
  }
  at(x: number, y: number, z: number) {
    const { box } = this
    return { x: box.x + x * box.k, y: box.y + (y - z) * box.k, k: box.k }
  }
  ground(px: number, py: number) {
    const { box } = this
    return { x: (px - box.x) / box.k, y: (py - box.y) / box.k }
  }
  puff() {}
  dispose() {
    this.cv.remove()
  }
}
