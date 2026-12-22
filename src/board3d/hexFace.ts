// Vẽ mặt bàn lục giác lên canvas cho bản 3D (đơn vị: ô, gốc ở tâm)
import { SPEC6, STABLE } from '../game/engine'
import { APOTHEM, armAngle, gateOwner6, loopPoint, ownerOfLoop6, pitCenter, pointOf6, roundPoly, stablePoly, stairPoint, startOwner6 } from '../game/board6'
import { COLORS } from '../theme'
import { HEX_ROT as ROT } from './geo'
import { FONT, hexA, rr, star, type FaceOpts } from './textures'

export const HEX_FACE = 23

export function drawHexFace(canvas: HTMLCanvasElement, o: FaceOpts) {
  const ctx = canvas.getContext('2d')!
  const S = canvas.width / HEX_FACE
  const H = HEX_FACE / 2
  ctx.setTransform(S, 0, 0, S, canvas.width / 2, canvas.height / 2)
  const bg = ctx.createRadialGradient(0, -0.5, 1, 0, 0, 14)
  bg.addColorStop(0, '#FFFBF1')
  bg.addColorStop(1, '#F3E3C2')
  ctx.fillStyle = bg
  ctx.fillRect(-H, -H, HEX_FACE, HEX_FACE)
  ctx.fillStyle = 'rgba(160,120,60,.10)'
  for (let y = -H; y < H; y += 0.5)
    for (let x = -H; x < H; x += 0.5) {
      ctx.beginPath()
      ctx.arc(x, y, 0.03, 0, Math.PI * 2)
      ctx.fill()
    }

  for (let s = 0; s < SPEC6.seats; s++) {
    const c = COLORS[s]
    const p = pitCenter(s, ROT)
    const a = ((armAngle(s, ROT) + 30) * Math.PI) / 180
    const shape = new Path2D(roundPoly(stablePoly(s, ROT, 0.2), [0.7, 0.6, 1.1, 0.6]))
    ctx.save()
    ctx.shadowColor = 'rgba(60,30,0,.35)'
    ctx.shadowBlur = 0.25 * S
    ctx.shadowOffsetY = 0.08 * S
    const g = ctx.createLinearGradient(p.x - 3, p.y - 3, p.x + 3, p.y + 3)
    g.addColorStop(0, c.main)
    g.addColorStop(1, c.dark)
    ctx.fillStyle = g
    ctx.fill(shape)
    ctx.restore()
    ctx.save()
    ctx.clip(shape)
    ctx.strokeStyle = 'rgba(255,255,255,.09)'
    ctx.lineWidth = 0.3
    for (let k = -12; k < 12; k += 0.6) {
      ctx.beginPath()
      ctx.moveTo(p.x + k - 6, p.y - 6)
      ctx.lineTo(p.x + k + 6, p.y + 6)
      ctx.stroke()
    }
    ctx.restore()
    ctx.setLineDash([0.25, 0.12])
    ctx.strokeStyle = 'rgba(255,255,255,.55)'
    ctx.lineWidth = 0.05
    ctx.stroke(new Path2D(roundPoly(stablePoly(s, ROT, 0.48), [0.6, 0.45, 0.95, 0.45])))
    ctx.setLineDash([])
    // móng ngựa ở mũi chuồng
    ctx.save()
    ctx.translate(Math.cos(a) * 4.95, Math.sin(a) * 4.95)
    ctx.rotate(a + Math.PI / 2)
    ctx.scale(0.8, 0.8)
    ctx.strokeStyle = 'rgba(255,255,255,.5)'
    ctx.lineWidth = 0.2
    ctx.lineCap = 'round'
    ctx.stroke(new Path2D('M-0.34,0.34 Q-0.62,-0.5 0,-0.52 Q0.62,-0.5 0.34,0.34'))
    ctx.restore()
    // hố chuồng
    ctx.fillStyle = hexA(c.dark, 0.55)
    ctx.beginPath()
    ctx.arc(p.x, p.y + 0.1, 2.05, 0, Math.PI * 2)
    ctx.fill()
    const pg = ctx.createRadialGradient(p.x, p.y - 0.3, 0.3, p.x, p.y, 2)
    pg.addColorStop(0, '#fff')
    pg.addColorStop(0.55, c.soft)
    pg.addColorStop(1, c.light)
    ctx.fillStyle = pg
    ctx.beginPath()
    ctx.arc(p.x, p.y, 2, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 0.09
    ctx.stroke()
    for (let h = 0; h < SPEC6.horses; h++) {
      const { x, y } = pointOf6(s, h, STABLE, ROT, false)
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
    // bảng tên ở phía gần người xem
    const name = o.names[s] || c.name
    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.rotate(o.textAngle)
    ctx.translate(0, 1.72)
    ctx.fillStyle = c.dark
    rr(ctx, -1.75, -0.34, 3.5, 0.68, 0.34)
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.font = `800 0.48px ${FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(name.length > 12 ? name.slice(0, 11) + '…' : name, 0, 0.02, 3.2)
    ctx.restore()
  }

  const tile = (x: number, y: number, seat: number) => {
    const c = COLORS[seat]
    ctx.save()
    ctx.translate(x, y + 0.07)
    ctx.rotate((armAngle(seat, ROT) * Math.PI) / 180)
    ctx.fillStyle = hexA(c.dark, 0.55)
    rr(ctx, -0.43, -0.43, 0.86, 0.86, 0.16)
    ctx.fill()
    ctx.restore()
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate((armAngle(seat, ROT) * Math.PI) / 180)
    ctx.fillStyle = c.soft
    rr(ctx, -0.43, -0.43, 0.86, 0.86, 0.16)
    ctx.fill()
    ctx.strokeStyle = c.main
    ctx.lineWidth = 0.06
    ctx.stroke()
    ctx.restore()
  }
  const upright = (x: number, y: number, f: () => void) => {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(o.textAngle)
    f()
    ctx.restore()
  }
  for (let g = 0; g < SPEC6.loop; g++) {
    const { x, y } = loopPoint(g, ROT)
    const go = gateOwner6(g)
    if (go >= 0) {
      tile(x, y, go)
      upright(x, y, () => {
        ctx.fillStyle = COLORS[go].main
        star(ctx, 0, 0, 0.34)
        ctx.fill()
      })
      continue
    }
    const so = startOwner6(g)
    ctx.fillStyle = o.gifts && SPEC6.gifts.includes(g) ? 'rgba(150,100,10,.45)' : hexA(COLORS[so >= 0 ? so : ownerOfLoop6(g)].dark, so >= 0 ? 0.55 : 0.3)
    ctx.beginPath()
    ctx.ellipse(x + 0.03, y + 0.07, 0.45, 0.44, 0, 0, Math.PI * 2)
    ctx.fill()
    if (so >= 0) {
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 0.05
      ctx.beginPath()
      ctx.arc(x, y, 0.47, 0, Math.PI * 2)
      ctx.stroke()
    }
  }
  for (let s = 0; s < SPEC6.seats; s++)
    for (let k = 1; k <= 6; k++) {
      const { x, y } = stairPoint(s, k, ROT)
      tile(x, y, s)
      upright(x, y, () => {
        ctx.fillStyle = COLORS[s].dark
        ctx.font = `800 0.58px ${FONT}`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(String(k), 0, 0.03)
      })
    }
}

/** Bán kính trong của khung gỗ quanh mặt bàn */
export const HEX_RIM = APOTHEM + 0.02
