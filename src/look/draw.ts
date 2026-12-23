// Vẽ đầu nhân vật lên canvas
import type { Look } from './look'
import { INK, hatLift, headLayers, markTurn, type Mood, type Part } from './shapes'

const paths = new Map<string, Path2D>()
function parts(g: CanvasRenderingContext2D, list: Part[]) {
  for (const p of list) {
    let path = paths.get(p.d)
    if (!path) paths.set(p.d, (path = new Path2D(p.d)))
    const alpha = g.globalAlpha
    if (p.o) g.globalAlpha = alpha * p.o
    if (p.f) {
      g.fillStyle = p.f
      g.fill(path)
    }
    if (p.s !== null) {
      g.strokeStyle = p.s ?? INK
      g.lineWidth = p.w ?? 3.6
      g.stroke(path)
    }
    g.globalAlpha = alpha
  }
}

export interface HeadPose {
  x: number // tâm đầu
  y: number
  r: number // nửa bề ngang đầu
  accent: string
  mood?: Mood
  turn?: number // mặt lệch sang phải bao nhiêu phần của r (âm = trái)
  back?: boolean // nhìn từ sau lưng
  bare?: boolean // không vẽ mũ (đang đội đồ của game)
}

export function drawHead(g: CanvasRenderingContext2D, l: Look, p: HeadPose) {
  const h = headLayers(l, p.accent, p.mood, p.back)
  const k = p.r / 29
  g.save()
  g.lineJoin = g.lineCap = 'round'
  g.translate(p.x, p.y)
  g.scale(k, k)
  g.translate(0, 2)
  parts(g, h.base)
  if (!p.back) {
    g.save()
    const turn = (p.turn ?? 0) * 29
    const mark = markTurn(l, turn)
    g.translate(mark, 0)
    parts(g, h.mark)
    g.translate(turn - mark, 0)
    parts(g, h.eyes)
    parts(g, h.mouth)
    parts(g, h.worn)
    g.restore()
  }
  if (!p.bare) {
    g.translate(0, hatLift(l))
    parts(g, h.hat)
  }
  g.restore()
}
