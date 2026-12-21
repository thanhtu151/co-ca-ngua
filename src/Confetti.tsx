import { useEffect, useRef } from 'react'
import { COLORS } from './theme'

export function Confetti({ colors }: { colors?: string[] }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current!
    const ctx = cv.getContext('2d')!
    const dpr = window.devicePixelRatio || 1
    const resize = () => {
      cv.width = innerWidth * dpr
      cv.height = innerHeight * dpr
    }
    resize()
    window.addEventListener('resize', resize)
    const pal = colors?.length ? colors : COLORS.map((c) => c.main).concat(['#FFD54A', '#ffffff'])
    const parts = Array.from({ length: 220 }, (_, i) => ({
      x: (i % 2 ? 0.1 : 0.9) * innerWidth,
      y: innerHeight * 0.75,
      vx: (i % 2 ? 1 : -1) * (2 + Math.random() * 9),
      vy: -(9 + Math.random() * 12),
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.4,
      w: 6 + Math.random() * 8,
      h: 4 + Math.random() * 6,
      c: pal[i % pal.length],
      shape: i % 5,
    }))
    let raf = 0
    const start = performance.now()
    const tick = (t: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, innerWidth, innerHeight)
      for (const p of parts) {
        p.vy += 0.32
        p.vx *= 0.99
        p.x += p.vx
        p.y += p.vy
        p.r += p.vr
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.r)
        ctx.fillStyle = p.c
        if (p.shape === 0) {
          ctx.beginPath()
          ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2)
          ctx.fill()
        } else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)) + 1)
        ctx.restore()
      }
      if (t - start < 5000) raf = requestAnimationFrame(tick)
      else ctx.clearRect(0, 0, innerWidth, innerHeight)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
    }
  }, [colors])
  return <canvas ref={ref} className="confetti" />
}
