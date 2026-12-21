// Bàn 3D: chơi một lúc với máy, bấm quân 3D bằng chuột, không được có lỗi console
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
const BASE = process.env.BASE || 'http://127.0.0.1:4173/'
mkdirSync('e2e/shots/3d', { recursive: true })
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--mute-audio', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const errors = []
let ok = true
for (const [name, vp] of [['desktop', { width: 1366, height: 860 }], ['phone', { width: 390, height: 844 }]]) {
  const ctx = await browser.newContext({ viewport: vp })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(`[${name}] ${e.message}`))
  p.on('console', (m) => m.type() === 'error' && !/favicon|fonts/.test(m.text()) && errors.push(`[${name}] ${m.text()}`))
  await p.goto(BASE)
  await p.fill('input[placeholder="Nhập tên hiển thị"]', 'Tú')
  await p.click('text=Chơi thử trên máy này')
  await p.click('text=Bắt đầu ván')
  await p.waitForSelector('.board-wrap canvas', { timeout: 20000 })
  const startSeq = await p.evaluate(() => window.__ccnRoom.game.seq)
  let clicked = 0
  for (let i = 0; i < 120; i++) {
    const r = p.locator('button.fab-roll:visible, button.roll:visible').first()
    if (await r.count()) { await r.click().catch(() => {}); await p.waitForTimeout(1000); continue }
    // bấm thử các điểm trên canvas để chọn quân (raycast)
    const room = await p.evaluate(() => window.__ccnRoom)
    if (room.game.phase === 'move' && room.seats[room.game.turn]?.id && !room.seats[room.game.turn].bot) {
      const box = await p.locator('.board-wrap canvas').boundingBox()
      const before = room.game.seq
      for (let k = 0; k < 60 && (await p.evaluate(() => window.__ccnRoom.game.seq)) === before; k++) {
        await p.mouse.click(box.x + box.width * (0.15 + 0.7 * Math.random()), box.y + box.height * (0.2 + 0.6 * Math.random()))
        await p.waitForTimeout(60)
      }
      if ((await p.evaluate(() => window.__ccnRoom.game.seq)) !== before) clicked++
    }
    await p.waitForTimeout(250)
    if (i === 40) await p.screenshot({ path: `e2e/shots/3d/${name}.png` })
  }
  const endSeq = await p.evaluate(() => window.__ccnRoom.game.seq)
  console.log(name, 'seq', startSeq, '→', endSeq, 'nước đi bằng bấm 3D:', clicked)
  if (endSeq - startSeq < 20) { ok = false; console.log('VÁN KHÔNG TIẾN TRIỂN ở', name) }
  await ctx.close()
}
await browser.close()
if (errors.length) { ok = false; console.log('LỖI:\n' + errors.join('\n')) }
console.log(ok ? '3D ĐẠT ✅' : '3D THẤT BẠI ❌')
process.exitCode = ok ? 0 : 1
