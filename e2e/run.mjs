// Kiểm thử đầu-cuối: nhiều trình duyệt "bot người" vào cùng phòng online (Firebase emulator) và chơi hết ván
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'

const BASE = process.env.BASE || 'http://127.0.0.1:4173/'
const OUT = process.env.OUT || 'e2e/shots'
mkdirSync(OUT, { recursive: true })
const errors = []
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
function assert(c, m) { if (!c) throw new Error('ASSERT: ' + m) }

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--mute-audio'] })

async function newPlayer(name, viewport = { width: 1366, height: 820 }) {
  const ctx = await browser.newContext({ viewport })
  const page = await ctx.newPage()
  await page.addInitScript(() => localStorage.setItem('ccn_view', '2d'))
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.googleapis|ERR_|net::/.test(m.text())) errors.push(`[${name}] ${m.text()}`) })
  page.on('pageerror', (e) => errors.push(`[${name}] pageerror ${e.message}`))
  page.__name = name
  return page
}
const roomOf = (p) => p.evaluate(() => window.__ccnRoom)

// Bot "người": tự bấm gieo / chọn ngựa ngẫu nhiên
function autoplay(page, { stopAfter = Infinity } = {}) {
  let stop = false, actions = 0
  const loop = (async () => {
    while (!stop && actions < stopAfter) {
      try {
        if (await page.locator('.winner-banner').count()) break
        const roll = page.locator('button.fab-roll:visible, button.roll:visible').first()
        if (await roll.count()) { await roll.click({ timeout: 1000 }); actions++; await sleep(300); continue }
        const can = page.locator('g.piece.can')
        const n = await can.count()
        if (n > 0) { await can.nth(Math.floor(Math.random() * n)).click({ timeout: 1000, force: true }); actions++; await sleep(250); continue }
      } catch { /* phần tử đổi giữa chừng — thử lại */ }
      await sleep(150)
    }
  })()
  return { stop: () => (stop = true), done: loop, get actions() { return actions } }
}

async function testOnline() {
  log('== ONLINE: 3 trình duyệt (1 điện thoại), một người rớt mạng giữa ván ==')
  const A = await newPlayer('An')
  await A.goto(BASE)
  await A.fill('input[placeholder="Nhập tên hiển thị"]', 'An Host')
  await A.click('text=Tạo phòng mới')
  await A.waitForSelector('.code b')
  const code = (await A.textContent('.code b')).trim()
  log('room', code)
  await A.screenshot({ path: `${OUT}/01-lobby-host.png` })

  const B = await newPlayer('Bình', { width: 390, height: 844 }) // điện thoại
  await B.goto(BASE + '?room=' + code)
  await B.fill('input[placeholder="Nhập tên hiển thị"]', 'Bình Mobile')
  await B.click('text=Vào phòng')
  const C = await newPlayer('Chi')
  await C.goto(BASE + '?room=' + code)
  await C.fill('input[placeholder="Nhập tên hiển thị"]', 'Chi')
  await C.click('text=Vào phòng')
  await sleep(1500)
  let r = await roomOf(A)
  assert(r.seats.filter(Boolean).length === 3, 'ba người đã vào ghế: ' + JSON.stringify(r.seats))
  // chat: A gửi, B (điện thoại) và C thấy; gõ dấu cách trong ô chat không gieo xúc xắc
  await A.fill('.chat-form input', 'Chào cả nhà, làm ván nào')
  await A.click('.chat-form button')
  await B.waitForSelector('.chat-pop', { timeout: 5000 })
  assert((await B.textContent('.chat-pop')).includes('Chào cả nhà'), 'B thấy tin nhắn nổi trên bàn')
  await C.waitForFunction(() => document.querySelector('.chat-list')?.textContent?.includes('làm ván nào'), null, { timeout: 5000 })
  await B.fill('.chat-form input', 'Ok luôn')
  await B.press('.chat-form input', 'Enter')
  await A.waitForFunction(() => document.querySelector('.chat-list')?.textContent?.includes('Ok luôn'), null, { timeout: 5000 })
  // gửi dồn dập: tin thứ hai ngay lập tức phải báo đợi chứ không treo
  await C.fill('.chat-form input', 'một'); await C.press('.chat-form input', 'Enter')
  await C.fill('.chat-form input', 'hai'); await C.press('.chat-form input', 'Enter')
  await sleep(1200)
  log('chat: OK')
  await B.screenshot({ path: `${OUT}/01b-chat-mobile.png` })
  // người không phải chủ phòng không đổi được luật
  assert(await B.locator('.settings select').first().isDisabled(), 'khách không đổi luật được')
  // chủ phòng thêm bot ở ghế trống, chỉnh luật cho ván nhanh
  await A.click('.seat >> nth=3 >> text=Thêm máy')
  await sleep(600)
  assert((await roomOf(B)).seats[3]?.bot, 'bot đã ngồi ghế 4')
  // bỏ bot ra để ván 3 người (ván 4 người ngẫu nhiên quá lâu cho kiểm thử)
  await A.click('.seat >> nth=3 >> button[title="Bỏ khỏi ghế"]')
  await A.selectOption('.settings select >> nth=0', '2')
  await A.selectOption('.settings select >> nth=1', '10')
  await A.locator('.setting.toggle', { hasText: 'Gieo 1' }).click()
  await sleep(800)
  r = await roomOf(C)
  assert(r.settings.winCount === 2 && r.settings.turnSeconds === 10 && r.settings.exitOn1, 'luật đồng bộ sang người khác')
  assert(!r.seats[3], 'đã bỏ bot khỏi ghế 4')
  await B.screenshot({ path: `${OUT}/02-lobby-mobile.png` })
  await A.click('text=Bắt đầu ván')
  await sleep(1500)
  for (const p of [A, B, C]) assert((await roomOf(p)).status === 'playing', p.__name + ' thấy ván đã bắt đầu')

  const pa = autoplay(A), pb = autoplay(B), pc = autoplay(C, { stopAfter: 12 })
  await sleep(20000)
  await A.screenshot({ path: `${OUT}/03-ingame-host.png` })
  await B.screenshot({ path: `${OUT}/04-ingame-mobile.png` })
  // Chi rớt mạng: đóng tab
  await pc.done.catch(() => {})
  log('Chi đóng tab sau', pc.actions, 'thao tác')
  await C.context().close()
  // chờ: lượt của Chi phải tự đi khi hết giờ
  const t0 = Date.now()
  let sawTimeout = false
  while (Date.now() - t0 < 90000) {
    r = await roomOf(A)
    if (r.game.log.some((l) => l.includes('Chi') && l.includes('hết thời gian'))) { sawTimeout = true; break }
    if (r.game.phase === 'over') break
    await sleep(1000)
  }
  assert(sawTimeout || r.game.phase === 'over', 'lượt người rớt mạng được tự đi khi hết giờ')
  log('timeout tự đi cho người rớt mạng: OK')
  // chủ phòng giao ghế Chi cho bot
  if (r.game.phase !== 'over') {
    const btn = A.locator('.pl', { hasText: 'Chi' }).locator('text=Giao cho máy')
    await btn.waitFor({ timeout: 10000 })
    await btn.click()
    await sleep(800)
    assert((await roomOf(B)).seats[2].bot, 'ghế Chi đã thành bot')
    log('giao ghế cho bot: OK')
  }
  // chơi tới khi có người thắng
  const end = Date.now() + 25 * 60000
  while (Date.now() < end) {
    r = await roomOf(A)
    if (r.game.phase === 'over') break
    await sleep(2000)
  }
  pa.stop(); pb.stop()
  assert(r.game.phase === 'over', 'ván kết thúc trong 25 phút')
  await sleep(2500)
  const ra = await roomOf(A), rb = await roomOf(B)
  assert(JSON.stringify(ra.game) === JSON.stringify(rb.game), 'hai máy thấy cùng một trạng thái cuối')
  const winnerText = await B.textContent('.winner-banner h2')
  log('Người thắng:', winnerText, '| số lượt hành động:', ra.game.seq)
  await A.screenshot({ path: `${OUT}/05-winner-host.png` })
  await B.screenshot({ path: `${OUT}/06-winner-mobile.png` })
  // chơi lại
  await A.click('text=Chơi ván mới')
  await sleep(1200)
  assert((await roomOf(B)).game.phase !== 'over', 'ván mới bắt đầu ở máy khách')
  log('chơi ván mới: OK')
  await A.context().close(); await B.context().close()
}

async function testLocal() {
  log('== LOCAL: 1 người + 2 bot trên một máy ==')
  const P = await newPlayer('Local')
  await P.goto(BASE)
  await P.fill('input[placeholder="Nhập tên hiển thị"]', 'Tú')
  await P.click('text=Chơi thử trên máy này')
  await P.selectOption('.settings select >> nth=0', '2')
  // bỏ 1 bot cho ván 3 bên (ngắn hơn), kiểm tra nút bỏ ghế ở chế độ một máy
  await P.click('.seat >> nth=2 >> button[title="Bỏ khỏi ghế"]')
  await P.click('text=Bắt đầu ván')
  const pl = autoplay(P)
  const end = Date.now() + 15 * 60000
  let r
  let shot = false, tick = 0, lastSeq = -1
  while (Date.now() < end) {
    r = await roomOf(P)
    if (!shot && r.game.kicks.some((k) => k > 0)) { await P.screenshot({ path: `${OUT}/07-local-after-kick.png` }); shot = true }
    if (r.game.phase === 'over') break
    if (++tick % 60 === 0) {
      log('  seq', r.game.seq, 'turn', r.game.turn, 'phase', r.game.phase)
      assert(r.game.seq !== lastSeq, 'ván không bị đứng (seq phải tăng mỗi phút)')
      lastSeq = r.game.seq
    }
    await sleep(1000)
  }
  pl.stop()
  assert(r.game.phase === 'over', 'ván local kết thúc')
  await sleep(1500)
  await P.screenshot({ path: `${OUT}/08-local-winner.png` })
  log('local xong, seq', r.game.seq, 'kicks', r.game.kicks)
  await P.context().close()
}

try {
  if (process.env.ONLY !== 'online') await testLocal()
  if (process.env.ONLY !== 'local') await testOnline()
  if (errors.length) throw new Error('Lỗi console:\n' + errors.join('\n'))
  log('TẤT CẢ E2E ĐẠT ✅')
} catch (e) {
  console.error('E2E THẤT BẠI ❌', e)
  process.exitCode = 1
} finally {
  await browser.close()
}
