// Bàn 6 người: chơi trên một máy (2D, 3D, máy tính, điện thoại) và online nhiều trình duyệt
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
const BASE = process.env.BASE || 'http://127.0.0.1:4173/'
const ONLY = process.env.ONLY
mkdirSync('e2e/shots/hex', { recursive: true })
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--mute-audio', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const errors = []
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m) }
const PC = { width: 1366, height: 860 }
const PHONE = { width: 390, height: 844 }
const roomOf = (p) => p.evaluate(() => window.__ccnRoom)
async function open(name, viewport, view) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: view === '3d' ? 1 : 2 })
  const p = await ctx.newPage()
  await p.addInitScript((v) => localStorage.setItem('ccn_view', v), view)
  p.on('pageerror', (e) => errors.push(`[${name}] ${e.message}`))
  p.on('console', (m) => m.type() === 'error' && !/favicon|fonts|ERR_|net::/.test(m.text()) && errors.push(`[${name}] ${m.text()}`))
  return p
}
/** Tự gieo và chọn ngựa; trả về số lần bấm quân thành công */
async function play(p, ms, is3d) {
  const end = Date.now() + ms
  let moved = 0
  while (Date.now() < end && !(await p.locator('.winner-banner').count())) {
    const roll = p.locator('button.fab-roll:visible, button.roll:visible').first()
    if (await roll.count()) { await roll.click({ timeout: 1000 }).catch(() => {}); await sleep(500); continue }
    const before = (await roomOf(p)).game.seq
    if (is3d) {
      if (await p.locator('.hint.strong').count()) {
        const b = await p.locator('.board-wrap canvas').boundingBox()
        for (let i = 0; i < 40 && (await roomOf(p)).game.seq === before; i++) await p.mouse.click(b.x + b.width * (0.1 + 0.8 * Math.random()), b.y + b.height * (0.15 + 0.7 * Math.random()))
        if ((await roomOf(p)).game.seq !== before) moved++
      }
    } else {
      const can = p.locator('g.piece.can')
      if (await can.count()) {
        const b = await can.first().boundingBox().catch(() => null)
        if (b) await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
        await sleep(200)
        if ((await roomOf(p)).game.seq !== before) moved++
      }
    }
    await sleep(150)
  }
  return moved
}
async function local(name, vp, view) {
  const p = await open(name, vp, view)
  await p.goto(BASE)
  await p.fill('input[placeholder="Nhập tên hiển thị"]', 'Tú')
  await p.click('text=Chơi thử trên máy này')
  await p.click('.board-pick button:has-text("6 người")')
  await sleep(1200)
  const r0 = await roomOf(p)
  assert(r0.seats.length === 6 && r0.seats.every(Boolean) && r0.settings.winCount === 1 && r0.settings.turnSeconds === 20, name + ': 6 ghế, 1 ngựa, 20 giây')
  await p.screenshot({ path: `e2e/shots/hex/${name}-phong-cho.png`, fullPage: true })
  await p.click('text=Bắt đầu ván')
  if (view === '3d') await p.waitForSelector('.board-wrap canvas', { timeout: 30000 })
  // máy không có card đồ hoạ vẽ 3D rất chậm, nên chờ theo số nước chứ không chỉ theo giây
  let moved = 0
  for (let i = 0; i < 5 && (i === 0 || (await roomOf(p)).game.seq <= 15); i++) moved += await play(p, 28000, view === '3d')
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ': không tràn ngang')
  await p.evaluate(() => scrollTo(0, 0))
  await p.screenshot({ path: `e2e/shots/hex/${name}.png` })
  const r = await roomOf(p)
  console.log(name, 'seq', r.game.seq, '| nước tự bấm:', moved)
  assert(r.game.seq > 15, name + ': ván phải tiến triển')
  assert(new Set(r.game.log.map((l) => l.split(' ').slice(0, 2).join(' '))).size > 3, name + ': nhiều ghế cùng chơi')
  await p.context().close()
}
async function online() {
  const A = await open('A', PC, '2d')
  await A.goto(BASE)
  await A.fill('input[placeholder="Nhập tên hiển thị"]', 'An')
  await A.click('text=Tạo phòng mới')
  await A.waitForSelector('.code b')
  const code = (await A.textContent('.code b')).trim()
  await A.click('.board-pick button:has-text("6 người")')
  const guests = await Promise.all(['Bình', 'Chi', 'Dũng', 'Hoa'].map(async (n, i) => {
    await sleep(i * 700)
    const p = await open(n, i ? PC : PHONE, '2d')
    await p.goto(BASE + '?room=' + code)
    await p.fill('input[placeholder="Nhập tên hiển thị"]', n)
    await p.click('text=Vào phòng')
    await p.waitForSelector('.seat')
    return p
  }))
  await sleep(1500)
  let r = await roomOf(A)
  assert(r.settings.big && r.seats.filter(Boolean).length === 5 && r.seats[4], '5 người đã ngồi, có người ở ghế 5: ' + JSON.stringify(r.seats))
  assert(await A.locator('.board-pick button').first().isDisabled(), '5 người thì không về bàn 4 được')
  assert(await guests[0].locator('.board-pick button').first().isDisabled(), 'khách không đổi bàn được')
  await A.click('.seat >> nth=5 >> text=Thêm máy')
  await sleep(500)
  await A.locator('.setting.toggle', { hasText: 'Gieo 1' }).click()
  await A.click('text=Bắt đầu ván')
  await sleep(1200)
  const all = [A, ...guests]
  const shot = sleep(25000).then(() => Promise.all([A.screenshot({ path: 'e2e/shots/hex/online-may-tinh.png' }), guests[0].screenshot({ path: 'e2e/shots/hex/online-dien-thoai.png' })]))
  const moved = await Promise.all(all.map((p) => play(p, 280000, false)))
  await shot
  await sleep(1500)
  r = await roomOf(A)
  console.log('online: seq', r.game.seq, 'phase', r.game.phase, 'người thắng', r.game.winner, '| nước tự bấm mỗi người', moved)
  for (const p of guests) assert(JSON.stringify((await roomOf(p)).game.horses) === JSON.stringify(r.game.horses), 'mọi máy thấy cùng một bàn')
  assert(moved.every((m) => m > 0), 'ghế nào cũng đi được, kể cả ghế 5')
  assert(r.game.phase === 'over', 'ván online kết thúc')
  await A.screenshot({ path: 'e2e/shots/hex/online-het-van.png' })
}
try {
  const jobs = []
  if (ONLY !== 'online' && ONLY !== '3d') jobs.push(local('may-tinh-2d', PC, '2d'), local('dien-thoai-2d', PHONE, '2d'))
  if (ONLY !== 'online') jobs.push(local('may-tinh-3d', PC, '3d').then(() => local('dien-thoai-3d', PHONE, '3d')))
  const rs = await Promise.allSettled(jobs)
  const bad = rs.find((x) => x.status === 'rejected')
  if (bad) throw bad.reason
  if (ONLY !== 'local' && ONLY !== '3d') await online()
  if (errors.length) throw new Error('Lỗi console:\n' + errors.join('\n'))
  console.log('BÀN 6 NGƯỜI ĐẠT ✅')
} catch (e) {
  console.error('BÀN 6 NGƯỜI THẤT BẠI ❌', e)
  process.exitCode = 1
} finally {
  await browser.close()
}
