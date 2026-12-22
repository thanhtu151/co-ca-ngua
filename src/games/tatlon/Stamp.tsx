// Hình nhỏ dùng ngoài sân: mặt người chơi, chiếc dép (dùng chung cho Tạt Lon và Năm Mười)
import { useEffect, useRef } from 'react'
import { kid } from './art'

/** Hình nhỏ vẽ bằng đúng nét vẽ trên sân */
export function Stamp({ w, h, draw, id }: { w: number; h: number; draw: (g: CanvasRenderingContext2D) => void; id: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const g = ref.current?.getContext('2d')
    if (!g) return
    g.setTransform(2, 0, 0, 2, 0, 0)
    g.clearRect(0, 0, w, h)
    draw(g)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, h, id])
  return <canvas ref={ref} width={w * 2} height={h * 2} style={{ width: w, height: h }} aria-hidden />
}
export function Face({ seat }: { seat: number }) {
  return (
    <Stamp
      w={38}
      h={42}
      id={'f' + seat}
      draw={(g) => {
        g.translate(19, 38)
        g.scale(32, 32)
        kid(g, seat, { dir: Math.PI / 2, walk: 0, shoes: 2, aim: false, tin: false, bend: false, keeper: false }, 700)
      }}
    />
  )
}
