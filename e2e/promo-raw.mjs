// Ảnh thô độ phân giải cao cho poster: bàn 2D giữa ván, tay thẻ, bàn thắng (người chơi thắng)
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
const BASE = process.env.BASE || 'http://127.0.0.1:4173/'
const OUT = '/tmp/promo/raw'
mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--mute-audio'] })
const room = (p) => p.evaluate(() => window.__ccnRoom)
for (let attempt = 0; attempt < 4; attempt++) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })
  const p = await ctx.newPage()
  await p.addInitScript(() => localStorage.setItem('ccn_view', '2d'))
  await p.goto(BASE)
  await p.fill('input[placeholder="Nhập tên hiển thị"]', 'Bạn')
  await p.click('text=Chơi thử trên máy này')
  await p.selectOption('.settings select >> nth=0', '2')
  await p.click('.seat >> nth=2 >> button[title="Bỏ khỏi ghế"]')
  await p.click('text=Bắt đầu ván')
  let mid = false, card = false
  const end = Date.now() + 10 * 60000
  while (Date.now() < end) {
    const r = await room(p)
    const g = r.game
    if (g.phase === 'over') break
    const out = g.horses.flat().filter((x) => x >= 0).length
    const mine = g.turn === 0
    if (!mid && out >= 6 && mine && g.phase === 'move' && (await p.locator('g.piece.can').count()) >= 2) {
      await sleep(700); await p.locator('.board-wrap').screenshot({ path: `${OUT}/board2d.png` }); mid = true
    }
    if (!card && mine && g.phase === 'move' && new Set(g.hands[0]).size >= 2) {
      await sleep(400); await p.locator('.panel').screenshot({ path: `${OUT}/panel-cards.png` }); card = true
    }
    // người chơi luôn chọn nước tiến xa nhất để dễ thắng
    const roll = p.locator('button.fab-roll:visible, button.roll:visible').first()
    if (await roll.count()) await roll.click({ timeout: 1000 }).catch(() => {})
    else {
      const can = p.locator('g.piece.can')
      const n = await can.count()
      if (n) await can.nth(n - 1).click({ timeout: 1000, force: true }).catch(() => {})
    }
    await sleep(220)
  }
  const r = await room(p)
  console.log('attempt', attempt, 'winner', r.game.winner, { mid, card })
  if (r.game.winner === 0) {
    await sleep(2600) // confetti bay bớt
    await p.screenshot({ path: `${OUT}/win.png` })
    await ctx.close()
    break
  }
  await ctx.close()
}
await b.close()
