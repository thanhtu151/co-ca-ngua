// Chụp ảnh quảng bá khổ dọc 1080x1350 từ game thật (chế độ một máy + bot)
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
const BASE = process.env.BASE || 'http://127.0.0.1:4173/'
const OUT = process.env.OUT || '/tmp/promo'
mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--mute-audio', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const mk = async (view) => {
  const ctx = await b.newContext({ viewport: { width: 432, height: 540 }, deviceScaleFactor: 2.5, isMobile: true, hasTouch: true })
  const p = await ctx.newPage()
  await p.addInitScript((v) => localStorage.setItem('ccn_view', v), view)
  return p
}
async function step(p) {
  const roll = p.locator('button.fab-roll:visible, button.roll:visible').first()
  if (await roll.count()) { await roll.click({ timeout: 1000 }).catch(() => {}); return true }
  const can = p.locator('g.piece.can')
  const n = await can.count()
  if (n) { await can.nth(Math.floor(Math.random() * n)).click({ timeout: 1000, force: true }).catch(() => {}); return true }
  return false
}
const room = (p) => p.evaluate(() => window.__ccnRoom)
const start = async (p, win) => {
  await p.goto(BASE)
  await p.fill('input[placeholder="Nhập tên hiển thị"]', 'Bạn')
  if (!process.env.SKIP_HOME) await p.screenshot({ path: `${OUT}/01-trang-chu.png` })
  await p.click('text=Chơi thử trên máy này')
  if (win) await p.selectOption('.settings select >> nth=0', String(win))
  await p.click('text=Bắt đầu ván')
}

// 2D: chơi tới giữa ván, chụp lúc có thẻ trên tay; rồi chơi tới khi thắng
{
  const p = await mk('2d')
  await start(p, 2)
  let mid = false, card = false
  const end = Date.now() + 12 * 60000
  while (Date.now() < end) {
    const r = await room(p)
    if (r.game.phase === 'over') break
    const out = r.game.horses.flat().filter((x) => x >= 0).length
    if (!mid && out >= 7 && !p.locator('.moving').count?.()) { await sleep(900); await p.screenshot({ path: `${OUT}/02-ban-co-giua-van.png` }); mid = true }
    if (!card && r.game.hands[0]?.length >= 2 && r.game.turn === 0 && r.game.phase === 'roll') {
      await p.locator('.cards, .hand').first().scrollIntoViewIfNeeded().catch(() => {})
      await sleep(400)
      await p.screenshot({ path: `${OUT}/03-the-vat-pham.png` })
      await p.evaluate(() => window.scrollTo(0, 0))
      card = true
    }
    if (!(await step(p))) await sleep(200)
    await sleep(250)
  }
  await sleep(1200)
  await p.screenshot({ path: `${OUT}/05-chien-thang.png` })
  console.log('2D xong', (await room(p)).game.phase, { mid, card })
}
// 3D
{
  const p = await mk('3d')
  process.env.SKIP_HOME = '1'
  await start(p, 0)
  await p.waitForSelector('.board-wrap canvas', { timeout: 20000 })
  for (let i = 0; i < 400; i++) {
    const r = await room(p)
    if (r.game.horses.flat().filter((x) => x >= 0).length >= 6 && r.game.phase === 'roll' && r.game.turn === 0) break
    const roll = p.locator('button.fab-roll:visible, button.roll:visible').first()
    if (await roll.count()) await roll.click({ timeout: 1000 }).catch(() => {})
    else if (r.game.phase === 'move' && r.game.turn === 0) {
      const box = await p.locator('.board-wrap canvas').boundingBox()
      await p.mouse.click(box.x + box.width * (0.15 + 0.7 * Math.random()), box.y + box.height * (0.2 + 0.6 * Math.random()))
    }
    await sleep(200)
  }
  await sleep(1500)
  await p.screenshot({ path: `${OUT}/04-ban-co-3d.png` })
  console.log('3D xong')
}
await b.close()
