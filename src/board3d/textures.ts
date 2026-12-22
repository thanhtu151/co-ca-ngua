import { GIFTS, HORSES, SEATS, STABLE } from '../game/engine'
import { LOOP_CELLS, cellOf, gateOwner, ownerOfLoop, stableBox, stairCell, startOwner } from '../game/board'
import { COLORS } from '../theme'

/** Mặt bàn phủ toạ độ lưới từ FACE_MIN tới FACE_MIN + FACE_SIZE */
export const FACE_MIN = -0.5
export const FACE_SIZE = 18

export const FONT = '"Be Vietnam Pro", "Segoe UI", system-ui, sans-serif'

export interface FaceOpts {
  names: string[]
  gifts: boolean
  /** góc xoay chữ (radian), để chữ đứng thẳng theo hướng người xem */
  textAngle: number
}

export function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

export function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const q = i % 2 ? r * 0.45 : r
    ctx.lineTo(x + q * Math.cos(a), y + q * Math.sin(a))
  }
  ctx.closePath()
}

export function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}

/** Vẽ mặt bàn cờ (đơn vị: ô lưới). ctx đã được scale sao cho 1 đơn vị = 1 ô. */
export function drawBoardFace(canvas: HTMLCanvasElement, o: FaceOpts) {
  const ctx = canvas.getContext('2d')!
  const S = canvas.width / FACE_SIZE
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.setTransform(S, 0, 0, S, -FACE_MIN * S, -FACE_MIN * S)

  // nền giấy kem
  const bg = ctx.createRadialGradient(8.5, 8, 1, 8.5, 8.5, 13)
  bg.addColorStop(0, '#FFFBF1')
  bg.addColorStop(1, '#F3E3C2')
  ctx.fillStyle = bg
  ctx.fillRect(FACE_MIN, FACE_MIN, FACE_SIZE, FACE_SIZE)
  ctx.fillStyle = 'rgba(160,120,60,.10)'
  for (let y = 0; y < 17; y += 0.5) for (let x = 0; x < 17; x += 0.5) {
    ctx.beginPath()
    ctx.arc(x + 0.25, y + 0.25, 0.03, 0, Math.PI * 2)
    ctx.fill()
  }

  // tia sáng tâm bàn
  ctx.save()
  ctx.translate(8.5, 8.5)
  for (let i = 0; i < 12; i++) {
    ctx.rotate(Math.PI / 6)
    const g = ctx.createLinearGradient(0, 0, 0, -2.6)
    g.addColorStop(0.4, 'rgba(255,200,60,.55)')
    g.addColorStop(1, 'rgba(255,200,60,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(-0.22, -2.6)
    ctx.lineTo(0.22, -2.6)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()

  // chuồng
  for (let s = 0; s < SEATS; s++) {
    const b = stableBox(s)
    const c = COLORS[s]
    ctx.save()
    ctx.shadowColor = 'rgba(60,30,0,.35)'
    ctx.shadowBlur = 0.25 * S
    ctx.shadowOffsetY = 0.08 * S
    const g = ctx.createLinearGradient(b.c, b.r, b.c + 7, b.r + 7)
    g.addColorStop(0, c.main)
    g.addColorStop(1, c.dark)
    ctx.fillStyle = g
    rr(ctx, b.c + 0.25, b.r + 0.25, 6.5, 6.5, 0.6)
    ctx.fill()
    ctx.restore()
    // sọc chéo
    ctx.save()
    rr(ctx, b.c + 0.25, b.r + 0.25, 6.5, 6.5, 0.6)
    ctx.clip()
    ctx.strokeStyle = 'rgba(255,255,255,.09)'
    ctx.lineWidth = 0.3
    for (let k = -8; k < 8; k += 0.6) {
      ctx.beginPath()
      ctx.moveTo(b.c + k, b.r)
      ctx.lineTo(b.c + k + 7, b.r + 7)
      ctx.stroke()
    }
    ctx.restore()
    ctx.setLineDash([0.25, 0.12])
    ctx.strokeStyle = 'rgba(255,255,255,.55)'
    ctx.lineWidth = 0.05
    rr(ctx, b.c + 0.5, b.r + 0.5, 6, 6, 0.45)
    ctx.stroke()
    ctx.setLineDash([])
    // hố chuồng
    const pc = { x: b.c + 3.5, y: b.r + 3.5 }
    ctx.fillStyle = hexA(c.dark, 0.55)
    ctx.beginPath()
    ctx.arc(pc.x, pc.y + 0.1, 2.3, 0, Math.PI * 2)
    ctx.fill()
    const pg = ctx.createRadialGradient(pc.x, pc.y - 0.4, 0.3, pc.x, pc.y, 2.3)
    pg.addColorStop(0, '#fff')
    pg.addColorStop(0.55, c.soft)
    pg.addColorStop(1, c.light)
    ctx.fillStyle = pg
    ctx.beginPath()
    ctx.arc(pc.x, pc.y, 2.25, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 0.09
    ctx.stroke()
    // ô đứng trong chuồng
    for (let h = 0; h < HORSES; h++) {
      const sc = cellOf(s, h, STABLE)
      const x = sc.c + 0.5
      const y = sc.r + 0.5
      const hg = ctx.createRadialGradient(x, y - 0.12, 0.05, x, y, 0.5)
      hg.addColorStop(0, hexA(c.dark, 0.55))
      hg.addColorStop(0.8, hexA(c.main, 0.35))
      hg.addColorStop(1, hexA(c.light, 0.9))
      ctx.fillStyle = hg
      ctx.beginPath()
      ctx.arc(x, y, 0.47, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = c.main
      ctx.lineWidth = 0.05
      ctx.stroke()
    }
    // bảng tên: đặt ở cạnh chuồng gần người xem
    const name = o.names[s] || c.name
    const label = name.length > 16 ? name.slice(0, 15) + '…' : name
    ctx.save()
    ctx.translate(pc.x, pc.y)
    ctx.rotate(o.textAngle)
    ctx.translate(0, 2.64)
    ctx.fillStyle = 'rgba(0,0,0,.28)'
    rr(ctx, -2.3, -0.33, 4.6, 0.66, 0.33)
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.font = `800 0.44px ${FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, 0, 0.02, 4.3)
    ctx.restore()
  }

  // bóng dưới các ô tròn trên vòng ngoài, ô sao và ô quà
  LOOP_CELLS.forEach((cell, g) => {
    const x = cell.c + 0.5
    const y = cell.r + 0.5
    const go = gateOwner(g)
    if (go >= 0) {
      tile(ctx, cell.c, cell.r, go)
      ctx.fillStyle = COLORS[go].main
      star(ctx, x, y - 0.01, 0.34)
      ctx.fill()
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 0.035
      ctx.stroke()
      return
    }
    const so = startOwner(g)
    const own = so >= 0 ? so : ownerOfLoop(g)
    const gift = o.gifts && GIFTS.includes(g)
    ctx.fillStyle = gift ? 'rgba(150,100,10,.45)' : hexA(COLORS[own].dark, so >= 0 ? 0.55 : 0.3)
    ctx.beginPath()
    ctx.ellipse(x + 0.03, y + 0.07, 0.45, 0.44, 0, 0, Math.PI * 2)
    ctx.fill()
    if (so >= 0) {
      // vòng trắng + mũi tên hướng đi cho ô xuất phát
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 0.05
      ctx.beginPath()
      ctx.arc(x, y, 0.47, 0, Math.PI * 2)
      ctx.stroke()
    }
  })

  // bậc chuồng
  for (let s = 0; s < SEATS; s++) {
    for (let k = 1; k <= 6; k++) {
      const c = stairCell(s, k)
      tile(ctx, c.c, c.r, s)
      ctx.save()
      ctx.translate(c.c + 0.5, c.r + 0.5)
      ctx.rotate(o.textAngle)
      ctx.fillStyle = COLORS[s].dark
      ctx.font = `800 0.58px ${FONT}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(k), 0, 0.03)
      ctx.restore()
    }
  }
}

function tile(ctx: CanvasRenderingContext2D, x: number, y: number, seat: number) {
  const c = COLORS[seat]
  ctx.fillStyle = hexA(c.dark, 0.55)
  rr(ctx, x + 0.07, y + 0.13, 0.86, 0.84, 0.16)
  ctx.fill()
  const g = ctx.createLinearGradient(0, y, 0, y + 1)
  g.addColorStop(0, '#fff')
  g.addColorStop(1, c.soft)
  ctx.fillStyle = g
  rr(ctx, x + 0.07, y + 0.07, 0.86, 0.84, 0.16)
  ctx.fill()
  ctx.strokeStyle = c.main
  ctx.lineWidth = 0.06
  ctx.stroke()
}

/** Vân gỗ thủ tục */
export function drawWood(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!
  const W = canvas.width
  const H = canvas.height
  const g = ctx.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, '#B97A3E')
  g.addColorStop(0.5, '#9A5F2C')
  g.addColorStop(1, '#7A4520')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 140; i++) {
    const y0 = rnd() * H
    const amp = 3 + rnd() * 10
    const freq = 0.004 + rnd() * 0.01
    const ph = rnd() * 6
    ctx.strokeStyle = rnd() > 0.5 ? `rgba(60,28,8,${0.08 + rnd() * 0.18})` : `rgba(255,215,160,${0.05 + rnd() * 0.1})`
    ctx.lineWidth = 0.6 + rnd() * 2.2
    ctx.beginPath()
    for (let x = 0; x <= W; x += 8) {
      const y = y0 + Math.sin(x * freq + ph) * amp + Math.sin(x * freq * 3.1 + ph * 2) * amp * 0.25
      if (x === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
  // mắt gỗ
  for (let i = 0; i < 5; i++) {
    const x = rnd() * W
    const y = rnd() * H
    for (let k = 6; k > 0; k--) {
      ctx.strokeStyle = `rgba(70,32,10,${0.1 + 0.03 * k})`
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.ellipse(x, y, k * 5, k * 2, 0, 0, Math.PI * 2)
      ctx.stroke()
    }
  }
}

/** Chữ "CÁ NGỰA" trên tâm bát giác (nền trong suốt) */
export function drawCenterLabel(canvas: HTMLCanvasElement, angle: number) {
  const ctx = canvas.getContext('2d')!
  const W = canvas.width
  ctx.clearRect(0, 0, W, W)
  ctx.save()
  ctx.translate(W / 2, W / 2)
  ctx.rotate(angle)
  ctx.font = `900 ${W * 0.2}px ${FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = W * 0.03
  ctx.strokeStyle = 'rgba(110,20,10,.55)'
  ctx.fillStyle = '#FFF6DA'
  ctx.strokeText('CÁ', 0, -W * 0.11)
  ctx.fillText('CÁ', 0, -W * 0.11)
  ctx.strokeText('NGỰA', 0, W * 0.13)
  ctx.fillText('NGỰA', 0, W * 0.13)
  ctx.restore()
}

/** Tia nổ "ĐÁ!" khi đá ngựa */
export function drawBoom(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!
  const W = canvas.width
  ctx.clearRect(0, 0, W, W)
  ctx.translate(W / 2, W / 2)
  ctx.beginPath()
  const n = 12
  for (let i = 0; i < n * 2; i++) {
    const a = (i * Math.PI) / n
    const q = (i % 2 ? 0.3 : 0.48) * W
    ctx.lineTo(q * Math.cos(a), q * Math.sin(a))
  }
  ctx.closePath()
  ctx.fillStyle = '#FFD54A'
  ctx.fill()
  ctx.lineWidth = W * 0.025
  ctx.strokeStyle = '#3a2a14'
  ctx.stroke()
  ctx.font = `900 ${W * 0.2}px ${FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#C62E22'
  ctx.fillText('ĐÁ!', 0, W * 0.02)
}
