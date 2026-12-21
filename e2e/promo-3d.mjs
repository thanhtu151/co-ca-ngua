import { chromium } from 'playwright-core'
const BASE = 'http://127.0.0.1:4173/'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--mute-audio', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const ctx = await b.newContext({ viewport: { width: 1100, height: 820 }, deviceScaleFactor: 2 })
const p = await ctx.newPage()
await p.addInitScript(() => localStorage.setItem('ccn_view', '3d'))
await p.goto(BASE)
await p.fill('input[placeholder="Nhập tên hiển thị"]', 'Bạn')
await p.click('text=Chơi thử trên máy này')
await p.click('text=Bắt đầu ván')
await p.waitForSelector('.board-wrap canvas', { timeout: 20000 })
const room = () => p.evaluate(() => window.__ccnRoom)
let shots = 0
for (let i = 0; i < 600 && shots < 2; i++) {
  const r = await room()
  const out = r.game.horses.flat().filter((x) => x >= 0).length
  if (r.game.turn === 0 && r.game.phase === 'roll' && out >= 5 + shots * 3) {
    await sleep(1500)
    await p.locator('.board-wrap').screenshot({ path: `/tmp/promo/raw/board3d-${shots}.png` })
    shots++
  }
  const roll = p.locator('button.fab-roll:visible, button.roll:visible').first()
  if (await roll.count()) await roll.click({ timeout: 1000 }).catch(() => {})
  else if (r.game.phase === 'move' && r.game.turn === 0) {
    const box = await p.locator('.board-wrap canvas').boundingBox()
    await p.mouse.click(box.x + box.width * (0.15 + 0.7 * Math.random()), box.y + box.height * (0.2 + 0.6 * Math.random()))
  }
  await sleep(150)
}
console.log('3d shots', shots)
await b.close()
