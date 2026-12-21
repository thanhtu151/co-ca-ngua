// Vẽ nét lên canvas 2D (dùng chung cho khung vẽ)
import { PAPER, type Stroke } from './strokes'

function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Đổ màu theo vùng (scanline) có dung sai + nới 1px để lấp viền khử răng cưa */
export function floodFill(ctx: CanvasRenderingContext2D, fx: number, fy: number, hex: string) {
  const w = ctx.canvas.width
  const h = ctx.canvas.height
  const x0 = Math.floor(fx)
  const y0 = Math.floor(fy)
  if (x0 < 0 || y0 < 0 || x0 >= w || y0 >= h) return
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  const [fr, fg, fb] = hexRgb(hex)
  const p0 = (y0 * w + x0) * 4
  const tr = d[p0]
  const tg = d[p0 + 1]
  const tb = d[p0 + 2]
  if (Math.abs(tr - fr) < 8 && Math.abs(tg - fg) < 8 && Math.abs(tb - fb) < 8) return
  const tol = 56
  const mask = new Uint8Array(w * h)
  const ok = (i: number) => {
    if (mask[i]) return false
    const p = i * 4
    return Math.abs(d[p] - tr) <= tol && Math.abs(d[p + 1] - tg) <= tol && Math.abs(d[p + 2] - tb) <= tol
  }
  const stack = [x0, y0]
  while (stack.length) {
    const y = stack.pop()!
    let x = stack.pop()!
    let i = y * w + x
    while (x > 0 && ok(i - 1)) {
      x--
      i--
    }
    let up = false
    let dn = false
    while (x < w && ok(i)) {
      mask[i] = 1
      if (y > 0) {
        const u = ok(i - w)
        if (u && !up) stack.push(x, y - 1)
        up = u
      }
      if (y < h - 1) {
        const v = ok(i + w)
        if (v && !dn) stack.push(x, y + 1)
        dn = v
      }
      x++
      i++
    }
  }
  // nới 1px
  for (let i = 0; i < w * h; i++) {
    if (mask[i] !== 1) continue
    const x = i % w
    if (x > 0 && !mask[i - 1]) mask[i - 1] = 2
    if (x < w - 1 && !mask[i + 1]) mask[i + 1] = 2
    if (i >= w && !mask[i - w]) mask[i - w] = 2
    if (i < w * (h - 1) && !mask[i + w]) mask[i + w] = 2
  }
  for (let i = 0; i < w * h; i++) {
    if (!mask[i]) continue
    const p = i * 4
    d[p] = fr
    d[p + 1] = fg
    d[p + 2] = fb
    d[p + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
}

export function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke, k: number) {
  const p = s.pts
  if (p.length < 2) return
  if (s.tool === 'fill') {
    floodFill(ctx, p[0] * k, p[1] * k, s.color)
    return
  }
  const color = s.tool === 'eraser' ? PAPER : s.color
  const lw = Math.max(1, s.size * k)
  const n = p.length >> 1
  ctx.fillStyle = color
  ctx.strokeStyle = color
  ctx.lineWidth = lw
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (n === 1) {
    ctx.beginPath()
    ctx.arc(p[0] * k, p[1] * k, lw / 2, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  ctx.beginPath()
  ctx.moveTo(p[0] * k, p[1] * k)
  if (n === 2) {
    ctx.lineTo(p[2] * k, p[3] * k)
  } else {
    for (let i = 1; i < n - 1; i++) {
      const mx = ((p[2 * i] + p[2 * i + 2]) / 2) * k
      const my = ((p[2 * i + 1] + p[2 * i + 3]) / 2) * k
      ctx.quadraticCurveTo(p[2 * i] * k, p[2 * i + 1] * k, mx, my)
    }
    ctx.lineTo(p[2 * n - 2] * k, p[2 * n - 1] * k)
  }
  ctx.stroke()
}

