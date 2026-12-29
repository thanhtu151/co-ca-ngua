// Sảnh game: 3 game mới chơi online nhiều trình duyệt trên Firebase emulator
import { chromium } from 'playwright-core'
import { mkdirSync, readFileSync } from 'node:fs'
const BASE = (process.env.BASE || 'http://127.0.0.1:4173').replace(/\/$/, '')
const OUT = 'e2e/shots/hub'
// tên và link game bài đổi hệ lấy từ mã nguồn, đổi tên không phải sửa ở đây
const HOMOT = Object.fromEntries([...readFileSync('src/games/homot/name.ts', 'utf8').matchAll(/HOMOT_(\w+) = '([^']+)'/g)].map((m) => [m[1], m[2]]))
mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a)
const errors = []
let ok = true
const assert = (c, m) => { if (!c) { ok = false; throw new Error('SAI: ' + m) } else log('  ✓', m) }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--mute-audio', '--enable-unsafe-swiftshader'] })
async function player(name, vp = { width: 1280, height: 860 }, touch = false) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: Number(process.env.DSF) || 1, ...(touch ? { hasTouch: true, isMobile: true } : {}) })
  // máy chạy thử không có card hình: sân cầu lông và bắn bi 3D chỉ bật ở nơi cần thử
  if (process.env.THEME) await ctx.addInitScript((t) => { try { localStorage.setItem('ccn_theme', t) } catch { /* trang trống */ } }, process.env.THEME)
  await ctx.addInitScript(() => { try { if (!localStorage.getItem('ccn_cau_view')) localStorage.setItem('ccn_cau_view', '2d'); if (!localStorage.getItem('ccn_bi_flat')) localStorage.setItem('ccn_bi_flat', '1') } catch { /* trang trống */ } })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(`[${name}] ${e.message}`))
  p.on('console', (m) => m.type() === 'error' && !/favicon|fonts|firebase-public|ERR_|net::/.test(m.text()) && errors.push(`[${name}] ${m.text()}`))
  return p
}
const groom = (p) => p.evaluate(() => window.__ccnGRoom)

async function setup(path, n, phoneIdx = 1, touchIdx = -1, old = process.env.OLD_BASE) {
  const A = await player('A')
  await A.goto(BASE + path)
  await A.fill('input[placeholder="Nhập tên hiển thị"]', 'An')
  await A.click('text=Tạo phòng mới')
  await A.waitForSelector('.code b', { timeout: 20000 })
  const code = (await A.textContent('.code b')).trim()
  const others = []
  for (let i = 1; i < n; i++) {
    const P = await (i === touchIdx ? player('P' + i, { width: 360, height: 640 }, true) : player('P' + i, i === phoneIdx ? { width: 390, height: 844 } : undefined))
    // OLD_BASE: cho người thứ hai trở đi mở bản web cũ, để thử tab cũ và tab mới chung phòng
    await P.goto((old || BASE) + path + '?room=' + code)
    await P.fill('input[placeholder="Nhập tên hiển thị"]', ['Bình', 'Chi', 'Dũng'][i - 1])
    await P.click('text=Vào phòng')
    others.push(P)
  }
  await sleep(1500)
  return { A, others, code }
}

async function playTurnBased(path, label, bots = 1, prep) {
  log(`== ${label} ==`)
  const { A, others, code } = await setup(path, 2)
  const B = others[0]
  let r = await groom(A)
  assert(r.seats.filter(Boolean).length === 2, `${label}: 2 người vào phòng ${code}`)
  for (let k = 0; k < bots; k++) {
    await A.locator(`.gh-seat >> nth=${2 + k} >> text=Thêm máy`).click()
    await sleep(400)
  }
  assert((await groom(B)).seats[2]?.bot, `${label}: chủ phòng thêm máy`)
  if (prep) await prep(A)
  // chat
  await B.fill('.chat-form input', 'Chào cả phòng')
  await B.press('.chat-form input', 'Enter')
  await A.waitForFunction(() => document.querySelector('.chat-list')?.textContent?.includes('Chào cả phòng'), null, { timeout: 5000 })
  assert(true, `${label}: chat tới máy chủ phòng`)
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await sleep(1200)
  await A.screenshot({ path: `${OUT}/${label}-start.png` })
  await B.screenshot({ path: `${OUT}/${label}-start-phone.png` })
  const end = Date.now() + 14 * 60000
  while (Date.now() < end) {
    r = await groom(A)
    if (r.status === 'over') break
    if (!process.env.REALTIME) for (const P of [A, B]) await P.evaluate(() => window.__ccnBotMove && window.__ccnBotMove()).catch(() => {})
    await sleep(700)
  }
  assert(r.status === 'over', `${label}: ván kết thúc (seq ${r.g?.seq})`)
  await sleep(1500)
  const ra = await groom(A), rb = await groom(B)
  assert(JSON.stringify(ra.g) === JSON.stringify(rb.g), `${label}: hai máy cùng trạng thái cuối`)
  await A.screenshot({ path: `${OUT}/${label}-over.png` })
  await B.screenshot({ path: `${OUT}/${label}-over-phone.png` })
  await A.click('text=Về phòng chờ, chơi ván mới')
  await sleep(800)
  assert((await groom(B)).status === 'lobby', `${label}: về phòng chờ`)
  await A.context().close(); await B.context().close()
}

// Ô Ăn Quan có bán nhà: thua thì tự chọn nhà bán, vào ván sau, thua hẳn khi bán 3 nhà
async function playHouses() {
  log('== bán nhà ==')
  const { A, others: [B] } = await setup('/o-an-quan', 2)
  assert((await A.locator('.gh-opts select').inputValue()) === 'on', 'bán nhà: phòng mới bật sẵn')
  await A.screenshot({ path: `${OUT}/bannha-phongcho.png` })
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await A.waitForSelector('.oq-round')
  const Q = [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0]
  // đi nước cuối của ván: An ăn quan, thêm 11 điểm
  const endRound = async (a, b, extra = {}) => {
    await A.evaluate((p) => window.__ccnPatch(p), { stones: Q.map((_, i) => (i === 3 ? 1 : 0)), quan: Q, capStones: [a - 11, b, 0, 0], capQuan: [0, 0, 0, 0], turn: 0, last: null, spread: null, ...extra })
    await A.locator('[aria-label="Ô 3 có 1 quân"]').click()
    await A.getByRole('button', { name: 'Rải sang phải' }).click()
  }
  await endRound(50, 20)
  const pick = B.locator('[aria-label^="Bán nhà"]')
  await pick.first().waitFor({ timeout: 15000 })
  assert((await pick.count()) === 5, 'bán nhà: thiếu 15 điểm, được chọn trong 5 nhà')
  assert((await A.locator('[aria-label^="Bán nhà"]').count()) === 0, 'bán nhà: người thắng không bấm thay được')
  await B.screenshot({ path: `${OUT}/bannha-chon-phone.png`, fullPage: true })
  await pick.nth(1).click()
  await B.locator('[aria-label^="Cầm nhà"]').first().waitFor()
  assert((await B.locator('[aria-label^="Cầm nhà"]').count()) === 4, 'bán nhà: còn lẻ 5 điểm thì cầm tạm 1 trong 4 nhà còn lại')
  await B.locator('[aria-label^="Cầm nhà"]').nth(2).click()
  await A.getByRole('button', { name: 'Vào ván 2' }).waitFor()
  await A.screenshot({ path: `${OUT}/bannha-ketqua.png`, fullPage: true })
  await A.getByRole('button', { name: 'Vào ván 2' }).click()
  await B.waitForFunction(() => document.querySelector('.oq-round')?.textContent === 'Ván 2/5')
  let g = (await groom(B)).g
  assert(g.turn === 1 && g.stones.reduce((x, y) => x + y) === 50, 'bán nhà: ván 2 đủ quân, tới lượt Bình đi trước')
  assert((await B.locator('.oq-home').count()) === 2, 'bán nhà: bàn hiện nhà đã bán và nhà đang cầm')
  await B.screenshot({ path: `${OUT}/bannha-van2-phone.png`, fullPage: true })
  await A.screenshot({ path: `${OUT}/bannha-van2.png`, fullPage: true })
  await endRound(60, 10)
  for (let i = 0; i < 2; i++) { await pick.first().waitFor({ timeout: 15000 }); await pick.first().click(); await sleep(700) }
  await A.waitForFunction(() => window.__ccnGRoom.status === 'over', null, { timeout: 10000 })
  g = (await groom(A)).g
  assert(/An thắng cả trận/.test(await A.textContent('.oq-status')), 'bán nhà: Bình bán 3 nhà, An thắng cả trận')
  await A.screenshot({ path: `${OUT}/bannha-het.png`, fullPage: true })
  await A.click('text=Về phòng chờ, chơi ván mới')
  await A.waitForSelector('.gh-opts select')
  await A.context().close(); await B.context().close()
}

async function playDraw() {
  log('== Vẽ Vời Đoán Ý ==')
  const { A, others, code } = await setup('/ve-doan', 3)
  const [B, C] = others
  assert((await groom(A)).seats.filter(Boolean).length === 3, 'vẽ: 3 người vào phòng ' + code)
  await A.selectOption('.gh-opts select >> nth=0', '1')
  await A.selectOption('.gh-opts select >> nth=1', '60')
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await sleep(1500)
  const pages = [A, B, C]
  let drew = false, guessed = 0
  const end = Date.now() + 8 * 60000
  let r
  while (Date.now() < end) {
    r = await groom(A)
    if (r.status === 'over') break
    const g = r.g
    const drawerPage = pages[g.drawer]
    if (g.phase === 'choose') {
      await drawerPage.evaluate(() => window.__ccnBotMove()).catch(() => {})
      await sleep(800); continue
    }
    if (g.phase === 'draw') {
      if (!drew) {
        const cv = drawerPage.locator('canvas.vd-layer').last()
        const box = await cv.boundingBox()
        await drawerPage.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.3)
        await drawerPage.mouse.down()
        for (let k = 0; k <= 20; k++) await drawerPage.mouse.move(box.x + box.width * (0.2 + k * 0.03), box.y + box.height * (0.3 + Math.sin(k / 3) * 0.2), { steps: 2 })
        await drawerPage.mouse.up()
        await sleep(1500)
        const n = await pages[(g.drawer + 1) % 3].evaluate(() => window.__ccnStrokes)
        assert(n > 0, 'vẽ: nét vẽ đồng bộ sang người đoán (' + n + ' mảnh)')
        // tẩy cỡ lớn để xoá nhanh; bút và tẩy nhớ cỡ riêng
        await drawerPage.click('.vd-tool[title^="Tẩy"]')
        assert(Number(await drawerPage.inputValue('.vd-slider input')) === 80, 'vẽ: tẩy mặc định cỡ to (80)')
        await drawerPage.locator('.vd-slider input').fill('120')
        await drawerPage.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.3)
        await drawerPage.mouse.down()
        await drawerPage.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.35, { steps: 8 })
        await drawerPage.mouse.up()
        await sleep(1200)
        const n2 = await pages[(g.drawer + 1) % 3].evaluate(() => window.__ccnStrokes)
        assert(n2 > n, `vẽ: nét tẩy cỡ 120 đồng bộ (${n} → ${n2} mảnh)`)
        await drawerPage.screenshot({ path: `${OUT}/vedoan-eraser.png` })
        await drawerPage.click('.vd-tool[title^="Bút"]')
        assert(Number(await drawerPage.inputValue('.vd-slider input')) === 10, 'vẽ: về bút thì cỡ bút giữ nguyên')
        await drawerPage.screenshot({ path: `${OUT}/vedoan-drawer.png` })
        await pages[(g.drawer + 1) % 3].screenshot({ path: `${OUT}/vedoan-guesser.png` })
        drew = true
      }
      for (let i = 0; i < 3; i++) {
        if (i === g.drawer || g.guessedBy?.[i]) continue
        const P = pages[i]
        const inp = P.locator('.vd-guess input')
        if (!(await inp.isEnabled().catch(() => false))) continue
        await inp.fill('sai bét')
        await inp.press('Enter')
        await sleep(300)
        await inp.fill(g.word)
        await inp.press('Enter')
        guessed++
        await sleep(400)
      }
      await sleep(800); continue
    }
    await sleep(800)
  }
  assert(r.status === 'over', 'vẽ: hết ván (vòng 1, 3 lượt vẽ)')
  assert(guessed >= 3, 'vẽ: người chơi đoán qua ô nhập ' + guessed + ' lần')
  const sc = r.g.scores
  assert(sc.slice(0, 3).every((x) => x > 0), 'vẽ: ai cũng có điểm ' + JSON.stringify(sc.slice(0, 3)))
  await sleep(1000)
  await A.screenshot({ path: `${OUT}/vedoan-over.png` })
  await B.screenshot({ path: `${OUT}/vedoan-over-phone.png` })
  for (const P of pages) await P.context().close()
}

/** Vẽ Vời Đoán Ý với máy: một người + một máy; máy tự vẽ, tự đoán, màn hình không lộ đáp án */
async function playDrawBots() {
  log('== Vẽ Vời Đoán Ý với máy ==')
  const { A, others } = await setup('/ve-doan', 2)
  const [B] = others
  // B chỉ xem trên điện thoại để soi đồng bộ; ghế 2 trả lại cho máy
  await A.locator('.gh-seat >> nth=1 >> .gh-seat-act button').click()
  await sleep(500)
  await A.locator('.gh-seat >> nth=1 >> text=Thêm máy').click()
  await sleep(500)
  assert((await groom(A)).seats[1]?.bot, 'vẽ: chủ phòng thêm được máy')
  await A.selectOption('.gh-opts select >> nth=0', '1')
  await A.selectOption('.gh-opts select >> nth=1', '60')
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  const until = async (f, m, ms) => {
    const end = Date.now() + ms
    while (Date.now() < end) { const r = await groom(A); if (f(r.g, r)) return r.g; await sleep(150) }
    throw new Error('SAI: chờ ' + m)
  }
  // lượt 1: người vẽ, máy đoán
  let g = await until((x) => x?.phase === 'choose', 'chọn từ', 10000)
  await A.locator('.vd-card').first().click()
  g = await until((x) => x.phase === 'draw', 'bắt đầu vẽ', 5000)
  await sleep(6000)
  assert(!(await groom(A)).g.feed?.some((f) => f.seat === 1 && !f.sys), 'vẽ: bảng trống thì máy chưa đoán')
  const box = await A.locator('canvas.vd-layer').last().boundingBox()
  await A.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.4)
  await A.mouse.down()
  for (let k = 0; k <= 20; k++) await A.mouse.move(box.x + box.width * (0.2 + k * 0.03), box.y + box.height * (0.4 + Math.sin(k / 3) * 0.2), { steps: 2 })
  await A.mouse.up()
  g = await until((x) => x.phase === 'reveal', 'hết lượt 1', 62000)
  assert(g.feed.some((f) => f.seat === 1 && !f.sys), 'vẽ: máy có tham gia đoán: ' + JSON.stringify(g.feed.filter((f) => f.seat === 1 && !f.sys)))
  await A.screenshot({ path: `${OUT}/vedoan-may-doan.png` })
  // lượt 2: máy vẽ
  g = await until((x) => x.phase === 'draw' && x.drawer === 1, 'máy chọn từ', 15000)
  assert(g.options.length === 1 && g.word, 'vẽ: máy tự chọn từ có tranh')
  const counts = []
  const t0 = Date.now()
  let shot = 0
  while (Date.now() - t0 < 24000) {
    counts.push(await B.evaluate(() => window.__ccnStrokes))
    if (Date.now() - t0 > 7000 * (shot + 1) && shot < 3) await A.screenshot({ path: `${OUT}/vedoan-may-ve-${++shot}.png` })
    const now = (await groom(A)).g
    if (now.phase !== 'draw') break
    for (const P of [A, B]) assertQuiet(!(await P.evaluate((w) => document.body.innerText.toLowerCase().includes(w.toLowerCase()), now.word)), 'vẽ: màn hình lộ đáp án ' + now.word)
    await sleep(500)
  }
  assert(counts[0] < 6 && Math.max(...counts) > 15, 'vẽ: nét của máy hiện dần trên máy khác ' + counts.filter((_, i) => i % 5 === 0).join('→'))
  await B.screenshot({ path: `${OUT}/vedoan-may-ve-phone.png` })
  // máy điều khiển tải lại trang giữa chừng: tranh vẽ tiếp, không nhân đôi
  const before = await B.evaluate(() => window.__ccnStrokes)
  await A.reload()
  await A.waitForSelector('.vd-guess input', { timeout: 20000 })
  await sleep(1500)
  assert((await B.evaluate(() => window.__ccnStrokes)) >= before * 0.9, 'vẽ: tải lại trang vẫn giữ tranh')
  await A.locator('.vd-guess input').fill(g.word)
  await A.locator('.vd-guess input').press('Enter')
  g = await until((x) => x.phase === 'reveal' || x.phase === 'over', 'hết lượt 2 sau khi người đoán đúng', 6000)
  assert(g.guessedBy[0] > 0, 'vẽ: đoán đúng tranh của máy, sang đáp án ngay')
  await until((x, r) => r.status === 'over', 'hết ván', 15000)
  await sleep(800)
  await A.screenshot({ path: `${OUT}/vedoan-may-het.png` })
  await A.context().close(); await B.context().close()
}
const assertQuiet = (ok, m) => { if (!ok) throw new Error('SAI: ' + m) }

/** Bầu Cua tự tay: giành cái, chạm bát lắc, kéo thả chip, kéo nắp mở bát, thả cảm xúc */
async function playBauCuaHands() {
  log('== Bầu Cua tự tay ==')
  const { A, others } = await setup('/bau-cua', 2)
  const B = others[0]
  await A.locator('.gh-seat >> nth=2 >> text=Thêm máy').click()
  await sleep(400)
  await A.selectOption('.gh-opts select >> nth=0', '5')
  assert((await A.inputValue('.gh-opts select >> nth=1')) === 'claim', 'bầu cua: mặc định giành cái')
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  const g = async () => (await groom(A)).g
  const until = async (f, m, ms = 15000) => {
    const end = Date.now() + ms
    while (Date.now() < end) { if (f(await g())) return; await sleep(200) }
    throw new Error('SAI: chờ ' + m)
  }
  await until((s) => s?.phase === 'claim', 'pha giành cái')
  await B.screenshot({ path: `${OUT}/baucua-claim-phone.png` })
  await B.getByRole('button', { name: /Giành cái/ }).click()
  await until((s) => s.phase === 'shake' && s.banker === 1, 'B làm cái')
  assert(true, 'bầu cua: Bình bấm giành cái trên điện thoại → làm nhà cái')
  await B.locator('.bc-bowl').click()
  await sleep(300)
  await B.locator('.bc-bowl').click()
  await until((s) => s.shakes >= 2, 'lắc 2 lần')
  assert(true, 'bầu cua: nhà cái chạm bát lắc 2 lần')
  await A.screenshot({ path: `${OUT}/baucua-shake.png` })
  await B.getByRole('button', { name: 'Mời đặt cược' }).click()
  await until((s) => s.phase === 'bet', 'pha đặt cược')
  // kéo chip 100 thả vào Cua
  const chip = await A.locator('.bc-chip[aria-label="Chip 100 xu"]').boundingBox()
  const tile = await A.locator('[data-sym="1"]').boundingBox()
  await A.mouse.move(chip.x + chip.width / 2, chip.y + chip.height / 2)
  await A.mouse.down()
  await A.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2, { steps: 12 })
  await A.screenshot({ path: `${OUT}/baucua-drag.png` })
  await A.mouse.up()
  await until((s) => s.bets[1] === 100, 'cược kéo thả')
  assert(true, 'bầu cua: kéo thả chip 100 vào Cua')
  await A.locator('.bc-chip[aria-label="Chip 50 xu"]').click()
  await A.locator('[data-sym="3"] .bc-tile-btn').click()
  await until((s) => s.bets[3] === 50, 'cược chạm')
  assert(true, 'bầu cua: chọn chip rồi chạm vẫn đặt được')
  await A.getByRole('button', { name: 'Chốt cược' }).click()
  await until((s) => s.phase === 'open' && s.opener === 1, 'pha mở bát', 30000)
  assert((await g()).last.round === 0, 'bầu cua: chưa mở bát thì chưa có hột')
  await B.screenshot({ path: `${OUT}/baucua-open-phone.png` })
  // nhà cái kéo nắp lên để mở
  await B.locator('.bc-bowl').scrollIntoViewIfNeeded()
  const t0 = (await g()).t0
  const bowl = await B.locator('.bc-bowl').boundingBox()
  await B.mouse.move(bowl.x + bowl.width / 2, bowl.y + bowl.height / 2)
  await B.mouse.down()
  await B.mouse.move(bowl.x + bowl.width / 2, bowl.y + bowl.height / 2 - 70, { steps: 8 })
  await B.mouse.up()
  await until((s) => s.phase === 'roll' || s.phase === 'result', 'mở bát')
  const opened = (await g()).t0
  assert(opened - t0 < 5000, `bầu cua: nhà cái kéo nắp mở bát (sau ${opened - t0} ms, chưa tới hạn tự mở)`)
  await A.locator('.bc-emote >> nth=7').click()
  await B.waitForSelector('.bc-emo-fly', { timeout: 4000 })
  assert(true, 'bầu cua: thả cảm xúc hiện bên máy kia')
  await sleep(500)
  await A.screenshot({ path: `${OUT}/baucua-reveal.png` })
  await B.screenshot({ path: `${OUT}/baucua-reveal-phone.png` })
  // phần còn lại tua nhanh
  const end = Date.now() + 6 * 60000
  let r
  while (Date.now() < end) {
    r = await groom(A)
    if (r.status === 'over') break
    for (const P of [A, B]) await P.evaluate(() => window.__ccnBotMove && window.__ccnBotMove()).catch(() => {})
    await sleep(500)
  }
  assert(r.status === 'over', 'bầu cua tự tay: hết ván')
  await sleep(1200)
  assert(JSON.stringify((await groom(A)).g) === JSON.stringify((await groom(B)).g), 'bầu cua tự tay: hai máy cùng trạng thái')
  await A.context().close(); await B.context().close()
}

/** Chạm luân phiên hai nút Trái, Phải bằng cảm ứng */
function tapper(P, gap) {
  let on = true, n = 0
  const done = (async () => {
    while (on) {
      const box = await P.locator('.kc-pull').nth(n++ % 2).boundingBox({ timeout: 300 }).catch(() => null)
      if (box) await P.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2).catch(() => {})
      await sleep(gap)
    }
  })()
  return () => ((on = false), done)
}

/** Nhấn luân phiên hai phím mũi tên trên trang P tới khi stop() */
function masher(P, gap) {
  let on = true, n = 0
  const done = (async () => {
    while (on) {
      await P.keyboard.press(n++ % 2 ? 'ArrowRight' : 'ArrowLeft', { delay: Math.round(gap * 0.4) }).catch(() => {})
      await sleep(gap * 0.6)
    }
  })()
  return () => ((on = false), done)
}

async function playTug(mode, n, bots) {
  const label = `keoco-${mode}-${n + bots}`
  log(`== ${label} ==`)
  const { A, others } = await setup('/keo-co', n, 1, 2) // người thứ ba dùng điện thoại nhỏ, màn cảm ứng
  const pages = [A, ...others]
  if (mode === 'solo') await A.selectOption('.gh-opts select >> nth=0', 'solo')
  for (let k = 0; k < bots; k++) {
    await A.locator(`.gh-seat >> nth=${n + k} >> text=Thêm máy`).click()
    await sleep(400)
  }
  await sleep(600)
  assert((await groom(A)).seats.filter(Boolean).length === n + bots, `${label}: đủ ${n + bots} người`)
  await A.screenshot({ path: `${OUT}/${label}-lobby.png` })
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await A.waitForFunction(() => window.__ccnGRoom?.g?.phase === 'pull')
  await sleep(1500)
  await A.screenshot({ path: `${OUT}/${label}-ready.png` })
  // con trỏ đang ở ô chat lúc vào giờ kéo thì vẫn kéo được
  await A.focus('.chat-form input')
  // A nhấn nhanh, người thứ hai nhấn giữ, những người còn lại nhấn chậm
  await sleep(3000)
  const stops = [masher(A, 90), ...others.slice(1).map((P, i) => (i ? masher(P, 380) : tapper(P, 350)))]
  const B = others[0]
  if (B) {
    const box = await B.locator('.kc-pull').first().boundingBox()
    await B.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await B.mouse.down()
  }
  const T = others[1]
  if (T) {
    const box = await T.locator('.kc-pull').first().boundingBox()
    assert(box.y >= 0 && box.y + box.height <= 640, `${label}: nút kéo nằm trọn trong màn hình điện thoại nhỏ (${Math.round(box.y)}–${Math.round(box.y + box.height)}/640)`)
  }
  await sleep(3500)
  if (T) await T.screenshot({ path: `${OUT}/${label}-pull-small.png` })
  await A.screenshot({ path: `${OUT}/${label}-pull.png` })
  if (B) await B.screenshot({ path: `${OUT}/${label}-pull-phone.png` })
  const end = Date.now() + 4 * 60000
  let r, shot = false
  while (Date.now() < end) {
    r = await groom(A)
    if (!shot && r.g.phase === 'result') { shot = true; await sleep(900); await A.screenshot({ path: `${OUT}/${label}-result.png` }) }
    if (r.status === 'over') break
    await sleep(300)
  }
  if (B) await B.mouse.up()
  assert((await A.evaluate(() => scrollY)) === 0, `${label}: phím kéo không làm cuộn trang`)
  await Promise.all(stops.map((f) => f()))
  if (T) assert(r.g.sum[2] > 0.5, `${label}: chạm trên màn cảm ứng kéo được`)
  assert(r.status === 'over', `${label}: trận kết thúc sau ${r.g?.round} hiệp`)
  await sleep(1200)
  const all = await Promise.all(pages.map(groom))
  assert(all.every((x) => JSON.stringify(x.g) === JSON.stringify(all[0].g)), `${label}: mọi máy cùng kết quả`)
  const g = all[0].g
  log('  công kéo:', JSON.stringify(g.sum), 'hiệp thắng:', JSON.stringify(g.wins))
  assert(!(await A.inputValue('.chat-form input')).trim(), `${label}: phím kéo không lọt vào ô chat`)
  if (B) assert(g.sum[0] > g.sum[1] * 1.5 && g.sum[1] > 0, `${label}: nhấn liên tục khoẻ hơn hẳn nhấn giữ`)
  if (mode === 'solo') assert(g.wins[0] === g.need, `${label}: người nhấn nhanh nhất thắng`)
  await A.screenshot({ path: `${OUT}/${label}-over.png` })
  if (B) await B.screenshot({ path: `${OUT}/${label}-over-phone.png`, fullPage: true })
  await A.click('text=Về phòng chờ, chơi ván mới')
  await sleep(800)
  assert((await groom(A)).status === 'lobby', `${label}: về phòng chờ`)
  for (const P of pages) await P.context().close()
}

/** Người chơi tự động cho Nhảy Bao Bố: đọc đường đua rồi nhấn giữ, thả bằng down/up thật trên trang */
function hopper(P, down, up, { late = 90, throws } = {}) {
  let on = true
  const seen = { hops: 0, thrown: 0 }
  const done = (async () => {
    while (on) {
      const b = await P.evaluate(() => { const r = window.__ccnRace?.(); return r && { el: r.el, ready: r.ready, from: r.from, hz: r.hz, gifts: [...r.track.springs, ...r.track.baskets], m: r.m, k: r.k } }).catch(() => null)
      if (!b || b.el < 0 || b.from >= 60) { await sleep(120); continue }
      if (b.el < b.ready) { await sleep(Math.min(200, b.ready - b.el + 5)); continue }
      if (throws && (await throws())) seen.thrown++
      let y = b.from + 2.75
      const gift = b.gifts.find((g) => g > b.from + 1 && g < b.from + 2.9)
      if (gift) y = gift
      for (let j = 0; j < 3; j++) {
        const h = b.hz.find(([p, q]) => y > p - 0.3 && y < q + 0.3)
        if (!h) break
        if (h[1] + 0.35 < b.from + 3.1) y = h[1] + 0.35
        else { y = Math.max(b.from + 0.6, h[0] - 0.4); break }
      }
      await sleep(late)
      const want = (y - b.from - 0.5) / 2.7
      await down()
      // canh theo đồng hồ của chính trang để không lệch vì máy chậm
      await P.evaluate((w) => new Promise((ok) => { const t = Date.now(); const f = () => { const c = window.__ccnRace().charge; if (c >= w - 0.02 || Date.now() - t > 2500) ok(); else setTimeout(f, 4) }; f() }), want).catch(() => {})
      await up()
      seen.hops++
      await sleep(60)
    }
  })()
  return Object.assign(() => ((on = false), done.then(() => seen)), { seen })
}

/** Nhảy Bao Bố: 3 người (bàn phím, chuột, điện thoại nhỏ cảm ứng) + máy */
async function playSacks(bots, rounds) {
  const label = `baobo-${3 + bots}`
  log(`== ${label} ==`)
  const { A, others } = await setup('/nhay-bao-bo', 3, -1, 2)
  const [B, C] = others
  for (let i = 0; i < bots; i++) { await A.locator(`.gh-seat >> nth=${3 + i} >> text=Thêm máy`).click(); await sleep(350) }
  await A.selectOption('.gh-opts select >> nth=0', String(rounds))
  await sleep(400)
  await A.screenshot({ path: `${OUT}/${label}-lobby.png` })
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  const race = (P) => P.evaluate(() => window.__ccnRace?.())
  const until = async (P, f, m, ms = 15000) => {
    const end = Date.now() + ms
    while (Date.now() < end) { const b = await race(P); if (b && f(b)) return b; await sleep(60) }
    throw new Error('SAI: chờ ' + m)
  }
  await until(A, (b) => b.el > -2600, 'đếm ngược')
  await A.screenshot({ path: `${OUT}/${label}-ready.png` })
  await A.focus('.chat-form input') // đang gõ chat lúc xuất phát thì phím vẫn nhảy được
  const small = await C.evaluate(() => [document.documentElement.scrollWidth <= innerWidth + 1, ...['.bb-field canvas', '.bb-jump', '.bb-throw'].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [q, Math.round(r.top), Math.round(r.bottom)] })])
  assert(small[0] && small.slice(1).every((r) => r[1] >= 0 && r[2] <= 640), `${label}: đường đua và nút nằm trọn trong điện thoại 360×640 ` + JSON.stringify(small.slice(1)))
  await until(A, (b) => b.el > 60, 'xuất phát')
  const cdp = await C.context().newCDPSession(C)
  const jb = await C.locator('.bb-jump').boundingBox()
  const tb = await C.locator('.bb-throw').boundingBox()
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts })
  const cv = await B.locator('.bb-field canvas').boundingBox()
  await B.mouse.move(cv.x + cv.width / 2, cv.y + cv.height / 2)
  const thrower = (P, act) => async () => { if (await P.locator('.bb-throw:not(:disabled)').count()) { await act(); return true } }
  const stops = [
    hopper(A, () => A.keyboard.down('Space'), () => A.keyboard.up('Space'), { throws: thrower(A, () => A.keyboard.press('ArrowRight')) }),
    hopper(B, () => B.mouse.down(), () => B.mouse.up(), { late: 260 }),
    hopper(C, () => touch('touchStart', [{ x: jb.x + 60, y: jb.y + 50, id: 1 }]), () => touch('touchEnd', []), { late: 330, throws: thrower(C, () => C.touchscreen.tap(tb.x + tb.width / 2, tb.y + tb.height / 2)) }),
  ]
  await until(A, (b) => b.x[0] > 3 && b.x[1] > 3 && b.x[2] > 3, 'cả ba nhảy được')
  assert(true, `${label}: nhảy được bằng phím cách, chuột và cảm ứng`)
  assert(!(await A.inputValue('.chat-form input')).trim(), `${label}: phím nhảy không lọt vào ô chat`)
  // khung vẽ không được dựng lại giữa chặng (mỗi lần dựng là một khung hình trắng, mắt thấy nháy), kể cả khi màn hình trống trước lượt vẽ
  const flash = await A.evaluate(() => new Promise((ok) => {
    const cv = document.querySelector('.bb-field canvas'), c = cv.getContext('2d')
    const d = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width')
    let resets = 0, blank = 0, frames = 0
    Object.defineProperty(cv, 'width', { configurable: true, get: () => d.get.call(cv), set: (v) => (resets++, d.set.call(cv, v)) })
    const t = performance.now()
    const look = () => {
      frames++
      if (!c.getImageData(5, 5, 1, 1).data[3]) blank++
      if (performance.now() - t < 2500) requestAnimationFrame(look)
      else (delete cv.width, ok({ resets, blank, frames }))
    }
    requestAnimationFrame(look)
  }))
  assert(!flash.resets && !flash.blank, `${label}: màn hình không bị nháy ` + JSON.stringify(flash))
  await A.keyboard.press('Digit1')
  await until(B, (b) => b.m[0].e % 10 === 0 && b.m[0].e > 0, 'cảm xúc tới máy B')
  await C.locator('.bb-moods button >> nth=3').tap()
  await until(A, (b) => b.m[2].e % 10 === 3, 'cảm xúc từ điện thoại')
  assert(true, `${label}: thả cảm xúc bằng phím và cảm ứng, máy khác thấy`)
  const T = Date.now() + 25000
  let peel = null, shots = 0
  const used = new Set(), seen = new Set()
  const watch = setInterval(async () => { const b = await race(A).catch(() => null); for (const [p, m] of Object.entries(b?.m || {})) { if (m.d > 3.2) seen.add('bay'); if (m.o === 5) seen.add('đấm'); if (m.o === 6) seen.add('kéo'); for (const q of m.p || []) used.add(`${p}:${q.t}:${q.w || 0}`) } }, 150)
  while (Date.now() < T && !(peel && shots > 2)) {
    const b = await race(A)
    if (!b || b.el > 26000) break
    if (b.charge > 0.55 && shots < 3) { shots++; await A.screenshot({ path: `${OUT}/${label}-play${shots}.png` }); await C.screenshot({ path: `${OUT}/${label}-play${shots}-small.png` }) }
    if (!peel) for (const [p, m] of Object.entries(b.m)) if (m.p?.length) peel = { by: +p, ...m.p[0] }
    if (peel && shots < 9) { shots = 9; await sleep(250); await A.screenshot({ path: `${OUT}/${label}-peel.png` }) }
    await sleep(120)
  }
  assert(peel, `${label}: có người dùng vật phẩm ` + JSON.stringify(peel))
  const other = await until(B, (b) => b.m[peel.by].p?.length, 'vật phẩm tới máy B')
  assert(other.m[peel.by].p[0].x === peel.x, `${label}: máy khác thấy cùng vật phẩm`)
  const [xa, xb] = await Promise.all([race(A), race(B)])
  assert(Object.keys(xa.x).every((p) => Math.abs(xa.x[p] - xb.x[p]) < 6), `${label}: hai máy thấy mọi người gần cùng chỗ ` + JSON.stringify([xa.x, xb.x]))
  // mở lại trang giữa chặng vẫn chạy tiếp từ chỗ cũ
  if (bots < 3 && xb.x[1] < 50 && !(await groom(A)).g.last?.k) {
    const at = (await race(B)).from
    await B.reload()
    const back = await until(B, (b) => b.from > 0, 'B mở lại trang', 20000)
    assert(back.from >= at - 0.01, `${label}: mở lại trang giữa chặng vẫn ở chỗ cũ (${at} → ${back.from})`)
  }
  const end = Date.now() + 200_000
  let r, shot = false
  while (Date.now() < end) {
    r = await groom(A)
    if (!shot && r.g.phase !== 'race') { shot = true; await sleep(900); await A.screenshot({ path: `${OUT}/${label}-result.png` }); await C.screenshot({ path: `${OUT}/${label}-result-small.png` }) }
    if (r.status === 'over') break
    await sleep(200)
  }
  clearInterval(watch)
  const kinds = [0, 1, 2, 3].map((w) => [...used].filter((q) => q.endsWith(':' + w)).length)
  assert(seen.has('bay'), `${label}: có lò xo hoặc pháo bắn đi xa; đã thấy ${[...seen]}; vỏ chuối, dây, pháo, khiên đã dùng: ${kinds}`)
  const hops = await Promise.all(stops.map((f) => f()))
  log('  số lần nhảy, ném:', JSON.stringify(hops), 'về đích:', JSON.stringify(r.g.last.f), 'điểm:', JSON.stringify(r.g.pts))
  assert(r.status === 'over' && r.g.round === rounds, `${label}: xong ${rounds} chặng`)
  assert(r.g.last.f[0] > 0, `${label}: người chơi về đích`)
  assert((await A.evaluate(() => scrollY)) === 0, `${label}: phím nhảy không làm cuộn trang`)
  await sleep(1000)
  const all = await Promise.all([A, B, C].map(groom))
  assert(all.every((x) => JSON.stringify(x.g) === JSON.stringify(all[0].g)), `${label}: mọi máy cùng kết quả`)
  await A.screenshot({ path: `${OUT}/${label}-over.png` })
  await C.screenshot({ path: `${OUT}/${label}-over-small.png` })
  await A.click('text=Về phòng chờ, chơi ván mới')
  await sleep(800)
  assert((await groom(C)).status === 'lobby', `${label}: về phòng chờ`)
  for (const P of [A, B, C]) await P.context().close()
}

/** Nối Từ: gõ thật ở lượt chính và dây phụ, từ sai, vật phẩm, cà chua, duyệt từ lạ, hồn ma, hết ván */
async function playWords() {
  log('== Nối Từ ==')
  const words = readFileSync('public/tu-dien/noi-tu.txt', 'utf8').split('\n')
  const cont = new Map()
  for (const w of words) { const [a, b] = w.split(' '); if (b) cont.set(a, [...(cont.get(a) || []), b]) }
  const next = (syl, i = 0) => cont.get(syl).filter((b) => (cont.get(b) || []).length > 5)[i]
  const { A, others } = await setup('/noi-tu', 3, 1, 2)
  const pages = [A, ...others]
  const [B, C] = others
  await A.locator('.gh-seat >> nth=3 >> text=Thêm máy').click()
  await A.selectOption('.gh-opts select >> nth=0', '12')
  await A.selectOption('.gh-opts select >> nth=1', '1')
  await sleep(500)
  await A.screenshot({ path: `${OUT}/noitu-lobby.png` })
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  const g = async () => (await groom(A))?.g
  const until = async (f, m, ms = 30000) => {
    const end = Date.now() + ms
    while (Date.now() < end) { const s = await g(); if (s && f(s)) return s; await sleep(100) }
    throw new Error('SAI: chờ ' + m)
  }
  // âm cuối không còn từ nào nối được thì đợi lượt khác
  const type = async (P, text) => { if (!text) return; await P.fill('.nt-form input', text); await P.press('.nt-form input', 'Enter') }
  const err = (P) => P.textContent('.nt-msg')
  // chuỗi chính: ai tới lượt thì nối; trả về khi tới lượt người thật thoả f
  const playUntil = async (f, m) => {
    const end = Date.now() + 90000
    let k = 0
    while (Date.now() < end) {
      const s = await g()
      if (s && f(s)) return s
      if (s && s.turn < 3 && s.phase === 'play' && s.k !== k && next(s.need, 3)) { k = s.k; await type(pages[s.turn], next(s.need, 3 + (k % 3)) || next(s.need, 3)) }
      await sleep(150)
    }
    throw new Error('SAI: chờ ' + m)
  }
  let s = await until((x) => x.phase === 'play', 'vào ván')
  for (const P of pages) await P.waitForSelector('.nt-form button:not(:disabled)')
  assert(true, 'nối từ: từ điển tải xong trên cả 3 máy')
  s = await playUntil((x) => x.turn === 0, 'An tới lượt')
  await A.screenshot({ path: `${OUT}/noitu-turn.png` })
  await B.screenshot({ path: `${OUT}/noitu-side-phone.png` })
  await type(A, 'zzz')
  await A.waitForFunction(() => document.querySelector('.nt-msg').textContent.includes('chưa có trong từ điển'))
  assert(/Xin cả bàn duyệt/.test(await err(A)), 'nối từ: từ lạ thì báo và cho xin duyệt')
  // xin duyệt, hai người kia đồng ý
  await type(A, 'mimi')
  await A.getByRole('button', { name: /Xin cả bàn duyệt/ }).click()
  await B.waitForSelector('.nt-vote')
  await B.screenshot({ path: `${OUT}/noitu-vote-phone.png` })
  const k0 = (await g()).k
  await B.locator('.nt-yes').click()
  await C.locator('.nt-yes').tap()
  s = await until((x) => x.k > k0, 'duyệt xong')
  assert(s.words[0] >= 1, 'nối từ: cả bàn duyệt thì từ lạ được tính')
  // dây phụ: Chi (điện thoại nhỏ) nối tới khi có vật phẩm, trong lúc người khác chơi lượt chính
  const small = await C.evaluate(() => {
    const r = document.querySelector('.nt-form').getBoundingClientRect()
    return { bottom: r.bottom, wide: document.documentElement.scrollWidth, w: innerWidth }
  })
  await B.screenshot({ path: `${OUT}/noitu-toast-phone.png` })
  assert(small.wide <= small.w + 1 && small.bottom <= 640, `nối từ: ô gõ nằm trọn trong điện thoại nhỏ (${Math.round(small.bottom)}/640)`)
  const seat = 2
  let n = 0
  s = await playUntil((x) => x.turn !== seat, 'không phải lượt Chi')
  const end = Date.now() + 60000
  while (Date.now() < end) {
    s = await g()
    if (s.items?.[seat]) break
    if (s.turn === seat) { await type(C, next(s.need, 4) || next(s.need)) } else { await type(C, next(s.side[seat], n++ % 3)) }
    if (s.turn < 2 && s.phase === 'play') await type(pages[s.turn], next(s.need, 5) || next(s.need))
    await sleep(450)
  }
  assert(s.items?.[seat], `nối từ: nối dây phụ được vật phẩm (${s.items?.[seat]}, ${s.sideN[seat]} từ)`)
  await C.screenshot({ path: `${OUT}/noitu-item-small.png` })
  // ép có cà chua để thử ném: ghi thẳng vào phòng qua móc kiểm thử
  await playUntil((x) => x.turn === 1 && x.phase === 'play', 'Bình tới lượt')
  await C.evaluate(() => window.__ccnSetItems('cr'))
  await C.waitForSelector('.nt-item:has-text("Cà chua")')
  await C.locator('.nt-item:has-text("Cà chua")').tap()
  await B.waitForSelector('.nt-splat')
  await sleep(300)
  await B.screenshot({ path: `${OUT}/noitu-tomato-phone.png` })
  const splats = await B.locator('.nt-splat').count()
  await B.locator('.nt-splat').first().click()
  assert((await B.locator('.nt-splat').count()) < splats, 'nối từ: cà chua che màn hình người tới lượt, chạm để lau')
  const lim = (await g()).limit
  if ((await g()).turn === 1) {
    await C.locator('.nt-item:has-text("Hối thúc")').tap({ timeout: 2000 }).catch(() => {})
    await sleep(500)
    log('  hối thúc: ', lim, '→', (await g()).limit)
  }
  // không ai gõ nữa: hết giờ, bị loại, thành hồn ma; hồn ma nối để hồi sinh
  s = await until((x) => x.hearts.slice(0, 3).some((h) => !h), 'có người bị loại', 60000)
  const dead = s.hearts.findIndex((h) => !h)
  const D = pages[dead]
  await D.waitForSelector('.nt-status:has-text("Hồn ma")')
  await sleep(400)
  await D.screenshot({ path: `${OUT}/noitu-ghost.png` })
  for (let i = 0; i < 24; i++) {
    s = await g()
    if (s.revived[dead] || s.phase === 'over') break
    await type(D, next(s.side[dead], i % 3) || cont.get(s.side[dead])[0])
    await sleep(300)
  }
  assert(s.revived[dead], 'nối từ: hồn ma nối đủ từ thì hồi sinh')
  s = await until((x) => x.phase === 'over', 'hết ván', 240000)
  await sleep(1200)
  const all = await Promise.all(pages.map(groom))
  assert(all.every((x) => x.status === 'over' && JSON.stringify(x.g) === JSON.stringify(all[0].g)), 'nối từ: hết ván, mọi máy cùng kết quả')
  await A.screenshot({ path: `${OUT}/noitu-over.png` })
  await B.screenshot({ path: `${OUT}/noitu-over-phone.png` })
  await A.click('text=Về phòng chờ, chơi ván mới')
  await sleep(800)
  assert((await groom(B)).status === 'lobby', 'nối từ: về phòng chờ')
  for (const P of pages) await P.context().close()
}

/** Bom Dưa Hấu: phím + cần gạt cảm ứng + máy; rớt mạng, mở lại trang; hồn ma ném bom */
const bomNow = (P) => P.evaluate(() => { const b = window.__ccnBom?.(); return b && { t: b.t, rid: b.rid, evs: b.evs, pos: b.pos, stats: b.world.stats.map((s) => ({ ...s, dead: s.dead === Infinity ? null : s.dead })) } })
async function bomUntil(P, f, m, ms = 15000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const b = await bomNow(P); if (b && f(b)) return b; await sleep(60) }
  throw new Error('SAI: chờ ' + m)
}
const near = (a, b, d = 0.6) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) <= d

async function playBombs() {
  log('== Bom Dưa Hấu: 3 người + 1 máy ==')
  const { A, others } = await setup('/dat-bom', 3, -1, 1)
  const [B, C] = others // B: điện thoại nhỏ cảm ứng
  await A.locator('.gh-seat >> nth=3 >> text=Thêm máy').click()
  await A.selectOption('.gh-opts select >> nth=0', '1')
  await sleep(500)
  await A.screenshot({ path: `${OUT}/datbom-lobby.png` })
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await bomUntil(A, (b) => b.t > -2500, 'đếm ngược')
  await A.screenshot({ path: `${OUT}/datbom-ready.png` })
  await A.focus('.chat-form input') // đang gõ chat lúc vào giờ chơi thì phím vẫn chạy được
  await bomUntil(A, (b) => b.t > 200, 'vào hiệp')
  const start = (await bomNow(A)).pos
  // B gạt cần sang trái (góc dưới phải), thả rồi đặt bom
  const small = await B.evaluate(() => [document.documentElement.scrollWidth <= innerWidth + 1, ...['.db-pad', '.db-bomb', '.db-field canvas'].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [q, Math.round(r.top), Math.round(r.bottom)] })])
  assert(small[0] && small.slice(1).every((r) => r[1] >= 0 && r[2] <= 640), 'bom: sân và nút nằm trọn trong điện thoại 360×640 ' + JSON.stringify(small.slice(1)))
  const padBox = await B.locator('.db-pad').boundingBox()
  const cdp = await B.context().newCDPSession(B)
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts })
  const cx = padBox.x + padBox.width / 2, cy = padBox.y + padBox.height / 2
  await touch('touchStart', [{ x: cx, y: cy, id: 1 }])
  await touch('touchMove', [{ x: cx - 45, y: cy, id: 1 }])
  await A.keyboard.down('ArrowRight')
  await bomUntil(A, (b) => b.pos[0].x > start[0].x + 0.4 || b.stats[0].dead, 'A chạy bằng phím')
  assert(true, 'bom: phím mũi tên chạy được dù đang ở ô chat')
  await A.keyboard.press('Space')
  await bomUntil(B, (b) => b.evs.some((e) => e.s === 0 && e.y === 'b'), 'bom của A tới máy B')
  assert(true, 'bom: máy B thấy bom của A')
  await bomUntil(B, (b) => b.pos[1].x < start[1].x - 0.4, 'B chạy bằng cần gạt')
  // vừa giữ cần vừa bấm nút bom bằng ngón thứ hai
  const bb = await B.locator('.db-bomb').boundingBox()
  await touch('touchStart', [{ x: cx - 45, y: cy, id: 1 }, { x: bb.x + 60, y: bb.y + 60, id: 2 }])
  await touch('touchEnd', [{ x: cx - 45, y: cy, id: 1 }])
  await bomUntil(A, (b) => b.evs.some((e) => e.s === 1 && e.y === 'b'), 'bom của B tới máy A')
  assert(true, 'bom: vừa gạt vừa bấm bom bằng hai ngón')
  await sleep(500)
  let [x, y] = await Promise.all([bomNow(A), bomNow(B)])
  assert([0, 1, 2, 3].every((p) => near(x.pos[p], y.pos[p], 1.1)), 'bom: hai máy thấy mọi người cùng chỗ ' + JSON.stringify([x.pos, y.pos]))
  await A.screenshot({ path: `${OUT}/datbom-play.png` })
  await B.screenshot({ path: `${OUT}/datbom-play-phone.png` })
  await A.keyboard.up('ArrowRight')
  await touch('touchEnd', [])
  // A đứng cạnh bom của mình tới khi dính
  await bomUntil(A, (b) => b.evs.some((e) => e.s === 3 && e.y === 'b'), 'máy đặt bom', 20000)
  assert(true, 'bom: máy tự đặt bom')
  for (let i = 0; i < 8 && !(await bomNow(A)).stats[0].dead; i++) { await A.keyboard.press('Space'); await sleep(1200) }
  await bomUntil(B, (b) => b.stats[0].dead, 'A bị loại', 20000)
  await sleep(1300)
  await A.keyboard.down('ArrowRight')
  await sleep(700)
  await A.keyboard.up('ArrowRight')
  x = await bomNow(A)
  const over = async () => (await groom(A)).status === 'over'
  if (!(await over())) {
    const g = x.pos[0]
    assert(g.x < 0 || g.y < 0 || g.x > 12 || g.y > 10, 'bom: bị loại thì thành hồn ma chạy quanh sân')
    await sleep(2500)
    for (let i = 0; i < 5; i++) { await A.keyboard.press('Space'); await sleep(300) }
    await bomUntil(B, (b) => b.evs.some((e) => e.s === 0 && e.g === 1), 'hồn ma ném bom')
    assert(true, 'bom: hồn ma ném được bom')
    await A.screenshot({ path: `${OUT}/datbom-ghost.png` })
  }
  const end = Date.now() + 300_000
  let shot = false, seen = ''
  const told = new Set()
  while (Date.now() < end && !(await over())) {
    const b = await bomNow(A)
    if (process.env.TRACE && b.rid !== seen) { seen = b.rid; log('hiệp mới', b.rid) }
    if (process.env.TRACE) for (const e of b.evs) if (e.y === 'd' && !told.has(e.id)) { told.add(e.id); log('loại', e.s, 'bởi', e.by, 'lúc', e.t) }
    if (!shot && b.t > 80_000) { shot = true; await A.screenshot({ path: `${OUT}/datbom-closing.png` }) }
    await sleep(300)
  }
  x = await groom(A)
  assert(x.status === 'over', 'bom: trận kết thúc sau ' + x.g.round + ' hiệp')
  await sleep(1200)
  const all = await Promise.all([A, B, C].map(groom))
  assert(all.every((r) => JSON.stringify(r.g) === JSON.stringify(all[0].g)), 'bom: ba máy cùng kết quả ' + JSON.stringify(all[0].g.wins))
  const w = await Promise.all([A, B, C].map((P) => P.evaluate(() => JSON.stringify(window.__ccnBom().world.stats))))
  assert(w.every((v) => v === w[0]), 'bom: ba máy dựng ra cùng một sân')
  x = await bomNow(A)
  assert(x.evs.length > 5 && x.stats.filter((v) => v.dead && v.dead < x.t).length >= 3, 'bom: hết trận sân vẫn giữ nguyên diễn biến')
  await A.screenshot({ path: `${OUT}/datbom-over.png` })
  await B.screenshot({ path: `${OUT}/datbom-over-phone.png`, fullPage: true })
  await A.click('text=Về phòng chờ, chơi ván mới')
  await sleep(800)
  assert((await groom(B)).status === 'lobby', 'bom: về phòng chờ')
  for (const P of [A, B, C]) await P.context().close()
}

async function playBombsDrop() {
  log('== Bom Dưa Hấu: mở lại trang, rớt mạng ==')
  const { A, others } = await setup('/dat-bom', 2, -1)
  const B = others[0]
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await bomUntil(B, (b) => b.t > 200, 'vào hiệp')
  await B.keyboard.down('ArrowLeft')
  await bomUntil(B, (b) => b.pos[1].x <= 11.3, 'B chạy')
  await B.keyboard.up('ArrowLeft')
  await sleep(600)
  const before = await bomNow(B)
  await B.reload()
  const back = await bomUntil(B, (b) => b.t > before.t + 500, 'B mở lại trang', 20000)
  await sleep(2000)
  const after = await bomNow(B)
  assert(near(before.pos[1], after.pos[1], 0.1) && back.rid === before.rid, 'bom: mở lại trang vẫn đứng đúng chỗ cũ ' + JSON.stringify([before.pos[1], after.pos[1]]))
  // chủ phòng rời đi: B thành máy điều khiển, gạch rơi loại ghế vắng, hiệp vẫn chốt được
  await A.context().close()
  await bomUntil(B, (b) => b.t > 60_000, 'gần hết giờ', 80_000)
  await bomUntil(B, (b) => b.t > 73_500 || b.stats.some((v) => v.dead), 'gạch rơi', 20_000)
  await B.screenshot({ path: `${OUT}/datbom-closing.png` })
  const end = Date.now() + 60_000
  let r
  while (Date.now() < end) { r = await groom(B); if (r.g?.phase !== 'play' || r.g.round > 1) break; await sleep(200) }
  assert(r.g.phase !== 'play' || r.g.round > 1, 'bom: chủ phòng rớt mạng, hiệp vẫn chốt được ' + JSON.stringify(r.g.wins))
  await B.context().close()
}

/** Bắn Bi: chuột, cảm ứng, phím; máy bắn; mở lại trang và chủ phòng rời đi giữa ván */
const biNow = (P) => P.evaluate(() => window.__ccnBi?.())
async function untilP(P, f, m, ms = 15000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const r = await f(P); if (r) return r; await sleep(60) }
  throw new Error('SAI: chờ ' + m)
}
async function playMarbles() {
  log('== Bắn Bi: 2 người + 2 máy ==')
  const { A, others } = await setup('/ban-bi', 2, -1, 1)
  const B = others[0] // điện thoại nhỏ cảm ứng
  for (const i of [2, 3]) { await A.locator(`.gh-seat >> nth=${i} >> text=Thêm máy`).click(); await sleep(300) }
  await A.selectOption('.gh-opts select >> nth=1', '4')
  await sleep(500)
  assert((await groom(B)).opts.turns === 4, 'bi: chủ phòng đổi số lượt')
  await A.screenshot({ path: `${OUT}/banbi-lobby.png` })
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await A.waitForSelector('.bi-field canvas')
  await B.waitForSelector('.bi-field canvas')
  const small = await B.evaluate(() => [document.documentElement.scrollWidth <= innerWidth + 1, ...['.bi-field', '.bi-act'].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [q, Math.round(r.top), Math.round(r.bottom)] })])
  assert(small[0] && small.slice(1).every((r) => r[1] >= 0 && r[2] <= 640), 'bi: sân và hàng nút nằm trọn trong điện thoại 360×640 ' + JSON.stringify(small.slice(1)))
  const cdp = await B.context().newCDPSession(B)
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts })
  const seen = new Set()
  const shots = new Map() // lượt → [cú bắn trên A, trên B]
  const end = Date.now() + 6 * 60000
  let aShots = 0
  while (Date.now() < end) {
    const r = await groom(A)
    if (r.status === 'over') break
    const [a, b] = await Promise.all([biNow(A), biNow(B)])
    if (a?.canAim) {
      const seq = r.g.seq
      if (aShots++ % 2 === 0) {
        if (!seen.has('mouse')) {
          await A.locator('.bi-spot input').fill('30')
          assert(await A.locator('.bi-spot input').inputValue() === '30', 'bi: chọn được chỗ đặt bi')
        }
        const c = await A.locator('.bi-field').boundingBox()
        await A.mouse.move(c.x + c.width / 2, c.y + c.height * 0.6)
        await A.mouse.down()
        await A.mouse.move(c.x + c.width / 2 - 40, c.y + c.height * 0.6 + 170, { steps: 6 })
        await sleep(120)
        if (!seen.has('watch')) {
          seen.add('watch')
          await untilP(B, async (P) => (await biNow(P)).signals[0]?.p > 0.3, 'B thấy A đang ngắm', 4000)
          assert(true, 'bi: người chờ thấy người bắn đang ngắm')
          await B.locator('.bi-act button >> nth=0').tap()
          await untilP(A, async (P) => (await groom(P)).g.bets?.[1] === 1, 'phiếu đoán của B', 4000)
          // máy có thể đã thổi bụi trước, khi đó nút của B bị khoá
          await B.locator('.bi-act button >> nth=2').tap({ timeout: 1500 }).catch(() => {})
          await untilP(A, async (P) => (await groom(P)).g.dust >= 0, 'bụi', 4000)
          await B.locator('.bi-feel button >> nth=3').tap()
          await untilP(A, async (P) => (await biNow(P)).flying.some((f) => f.seat === 1 && f.e === 3), 'cà chua của B', 4000)
          assert((await biNow(A)).aim.pow > 0.3, 'bi: đang kéo mà bị đoán, thổi bụi, ném cà chua thì vẫn giữ được đường kéo')
          await sleep(500)
          await A.screenshot({ path: `${OUT}/banbi-dust.png` })
          await B.screenshot({ path: `${OUT}/banbi-wait-phone.png` })
        }
        assertQuiet((await biNow(A)).aim.pow > 0.3, 'bi: kéo chuột ra lực')
        if (!seen.has('mouse')) await A.screenshot({ path: `${OUT}/banbi-aim.png` })
        await A.mouse.up()
        seen.add('mouse')
      } else {
        const a0 = (await biNow(A)).aim.a
        await A.keyboard.down('ArrowRight'); await sleep(200); await A.keyboard.up('ArrowRight')
        assertQuiet((await biNow(A)).aim.a > a0 + 0.05, 'bi: phím xoay hướng')
        await A.keyboard.press('Space')
        seen.add('key')
      }
      await untilP(B, async (P) => (await groom(P)).g?.seq > seq, 'cú bắn của A tới máy B', 5000)
    } else if (b?.canAim) {
      const seq = r.g.seq
      const c = await B.locator('.bi-field').boundingBox()
      const x = c.x + c.width / 2, y = c.y + c.height * 0.55
      if (!seen.has('tap')) { // chạm nhẹ không được bắn
        await touch('touchStart', [{ x, y, id: 1 }]); await touch('touchEnd', [])
        await sleep(300)
        assert((await biNow(B)).canAim && (await groom(B)).g.seq === seq, 'bi: chạm nhẹ thì không bắn')
        seen.add('tap')
      }
      const y0 = await B.evaluate(() => scrollY)
      await touch('touchStart', [{ x, y, id: 1 }])
      for (let i = 1; i <= 6; i++) await touch('touchMove', [{ x: x + i * 3, y: y + i * 20, id: 1 }])
      await sleep(120)
      if (!seen.has('touch')) await B.screenshot({ path: `${OUT}/banbi-aim-phone.png` })
      await touch('touchEnd', [])
      assertQuiet((await B.evaluate(() => scrollY)) === y0, 'bi: kéo để ngắm không làm cuộn trang')
      seen.add('touch')
      await untilP(A, async (P) => (await groom(P)).g?.seq > seq, 'cú bắn của B tới máy A', 5000)
    } else if (r.g?.last && !shots.has(r.g.seq)) {
      // hai máy tự chiếu lại, bi dừng cùng chỗ với trạng thái phòng
      const x = await Promise.all([A, B].map((P) => untilP(P, async (Q) => { const v = await biNow(Q); return v && !v.rolling && v.key.startsWith(r.g.seq + ',') ? v : null }, 'bi dừng')))
      assertQuiet(x[0].key === x[1].key && JSON.stringify(x[0].balls) === JSON.stringify(x[1].balls), 'bi: hai máy chiếu ra cùng một sân')
      shots.set(r.g.seq, r.g.last.seat)
    }
    if (!seen.has('roll') && a?.rolling) { seen.add('roll'); await A.screenshot({ path: `${OUT}/banbi-roll.png` }) }
    await sleep(80)
  }
  for (const k of ['mouse', 'key', 'touch']) assert(seen.has(k), 'bi: bắn được bằng ' + k)
  assert(shots.size > 5 && new Set(shots.values()).size === 4, `bi: ${shots.size} cú so được, hai máy khớp nhau, đủ cả người và máy`)
  await sleep(4000)
  const [ra, rb] = await Promise.all([groom(A), groom(B)])
  assert(ra.status === 'over' && JSON.stringify(ra.g) === JSON.stringify(rb.g), 'bi: hết ván, hai máy cùng điểm ' + JSON.stringify(ra.g.pts))
  assert(await A.locator('.bi-final li').count() === 4, 'bi: hiện bảng điểm')
  await A.screenshot({ path: `${OUT}/banbi-over.png` })
  await B.screenshot({ path: `${OUT}/banbi-over-phone.png`, fullPage: true })
  await A.click('text=Về phòng chờ, chơi ván mới')
  await sleep(800)
  assert((await groom(B)).status === 'lobby', 'bi: về phòng chờ')
  for (const P of [A, B]) await P.context().close()
}
/** Bắn Bi: thả sỏi bằng cảm ứng, lau bụi */
async function playMarblesPranks() {
  log('== Bắn Bi: thả sỏi, lau bụi ==')
  const { A, others } = await setup('/ban-bi', 2, -1, 1)
  const B = others[0]
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  for (const P of [A, B]) await P.waitForSelector('.bi-field canvas')
  const give = await A.evaluate(() => typeof window.__ccnBiPower)
  assert(give === 'function', 'bi: có móc thử năng lượng')
  await A.evaluate(() => window.__ccnBiPower(5))
  await untilP(B, async (P) => (await groom(P)).g.power?.[1] === 5, 'năng lượng thử')
  const [S, W] = await untilP(A, async () => ((await biNow(A)).canAim ? [A, B] : (await biNow(B)).canAim ? [B, A] : null), 'có người tới lượt')
  const w = W === A ? 0 : 1
  await W.click('.bi-act button >> nth=3')
  await sleep(1200) // máy quay chuyển sang nhìn từ trên
  const c = await W.locator('.bi-field').boundingBox()
  const at = await W.evaluate(() => window.__ccnBiAt(20, 20))
  await W.mouse.click(c.x + at.x, c.y + at.y)
  const g = await untilP(S, async (P) => { const g = (await groom(P)).g; return g.rocks ? g : null }, 'sỏi tới máy người bắn', 5000)
  assert(g.power[w] === 2, 'bi: thả sỏi trừ 3 năng lượng')
  await W.click('.bi-act button >> nth=2')
  await S.waitForSelector('text=Lau bụi')
  await sleep(300)
  await W.screenshot({ path: `${OUT}/banbi-rock.png` })
  await S.click('text=Lau bụi')
  await untilP(W, async (P) => (await groom(P)).g.dust === -1, 'lau bụi', 4000)
  assert((await biNow(S)).canAim, 'bi: lau bụi xong vẫn đang lượt mình')
  for (const P of [A, B]) await P.context().close()
}
async function playMarblesDrop() {
  log('== Bắn Bi: 6 ghế, mở lại trang, chủ phòng rời đi, hết giờ ==')
  const { A, others } = await setup('/ban-bi', 2, 1)
  const B = others[0]
  for (let i = 2; i < 6; i++) { await A.locator(`.gh-seat >> nth=${i} >> text=Thêm máy`).click(); await sleep(300) }
  await A.selectOption('.gh-opts select >> nth=1', '4')
  await sleep(300)
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  // không ai bắn: hết 20 giây máy bắn thay cả hai người
  const played = (seats) => async (P) => { const g = (await groom(P))?.g; return g?.used && seats.every((i) => (g.used[i] || 0) >= 1) }
  await untilP(B, played([0, 1, 2, 3, 4, 5]), 'ai cũng xong lượt đầu', 200000)
  assert(true, 'bi: hết giờ thì máy bắn thay, sáu ghế đều xong lượt đầu')
  await A.screenshot({ path: `${OUT}/banbi-six.png` })
  await B.screenshot({ path: `${OUT}/banbi-six-phone.png` })
  await B.reload()
  await B.waitForSelector('.bi-field canvas', { timeout: 20000 })
  assert((await groom(B)).status === 'playing', 'bi: mở lại trang vẫn vào đúng ván')
  await A.context().close()
  await untilP(B, async (P) => { const g = (await groom(P)).g; return g.cur === 0 && !g.chain && Date.now() >= g.t0 }, 'tới lượt chủ phòng', 200000)
  const t0 = Date.now()
  await untilP(B, async (P) => (await groom(P)).g.last?.seat === 0, 'bắn thay chủ phòng', 15000)
  assert(Date.now() - t0 < 12000, 'bi: chủ phòng rời đi thì chỉ chờ ít giây rồi bắn thay')
  await B.context().close()
}

/** Bắn Bi: bắn lỗ rồi rượt bi, đủ ba cách bắn, tắt mở sân 3D giữa ván, đếm tin ngắm gửi đi */
async function playMarblesModes() {
  log('== Bắn Bi: bắn lỗ, rượt bi ==')
  const { A, others } = await setup('/ban-bi', 2, 1)
  const B = others[0]
  await A.locator('.gh-seat >> nth=2 >> text=Thêm máy').click()
  // A chơi sân 3D, B chơi sân phẳng: hai cách vẽ phải ra cùng một ván
  for (const [P, v] of [[A, '0'], [B, '1']]) await P.evaluate((v) => localStorage.setItem('ccn_bi_flat', v), v)
  for (const [mode, name] of [[1, 'bắn lỗ'], [2, 'rượt bi']]) {
    await A.selectOption('.gh-opts select >> nth=0', String(mode))
    await A.selectOption('.gh-opts select >> nth=1', '4')
    await untilP(B, async (P) => (await groom(P)).opts.mode === mode, 'kiểu chơi tới máy B')
    await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    await untilP(B, async (P) => (await groom(P)).g?.mode === mode, 'vào ván', 8000)
    assert((await groom(B)).g.fx === true, `bi: ${name}, cả phòng chơi luật mới`)
    await untilP(A, async (P) => (await biNow(P))?.flat === false, 'sân 3D', 20000)
    assert((await biNow(B)).flat === true, 'bi: máy tắt 3D thì có sân phẳng')
    const kinds = new Set()
    let n = 0, same = 0, shown = false
    const end = Date.now() + 5 * 60000
    while (Date.now() < end && (await groom(A)).status !== 'over') {
      for (const [P, Q, seat] of [[A, B, 0], [B, A, 1]]) {
        const v = await biNow(P)
        if (!v?.canAim) continue
        const r = await groom(P) // đọc lại cho từng người, người trước vừa bắn thì số thứ tự đã đổi
        const k = n++ % 3
        await P.locator(`.bi-shots button >> nth=${k}`).click()
        const c = await P.locator('.bi-field').boundingBox()
        const [x, y] = [c.x + c.width / 2, c.y + c.height * 0.62]
        await P.mouse.move(x, y)
        await P.mouse.down()
        await P.mouse.move(x + 4, y + 105, { steps: 6 })
        await untilP(Q, async (P) => { const m = (await biNow(P)).signals[seat]; return m?.k === r.g.seq && m.p > 0 && Math.round(m.p * 1000) % 10 === k }, 'thấy đúng cách bắn', 8000).catch(async (e) => { throw new Error(`${e.message} ${JSON.stringify([seat, k, r.g.seq, await biNow(P).then((v) => [v.aim, v.canAim, v.flat]), (await biNow(Q)).signals, (await groom(Q)).g.seq])}`) })
        if (!shown) { shown = true; await sleep(900); await P.screenshot({ path: `${OUT}/banbi-mode${mode}.png` }) }
        await P.mouse.up()
        const g = await untilP(Q, async (P) => { const g = (await groom(P)).g; return g.seq > r.g.seq ? g : null }, 'cú bắn', 5000)
        assertQuiet((g.last.k || 0) === k, 'bi: đúng cách bắn đã chọn')
        kinds.add(k)
        if (n < 5 && P === A) for (const to of [true, false]) { await P.click('.bi-mode'); await untilP(P, async (P) => (await biNow(P))?.flat === to, 'đổi kiểu sân', 20000) }
      }
      const g = (await groom(A)).g
      if (g?.last) {
        const v = await Promise.all([A, B].map(biNow))
        if (v.every((q) => q && !q.rolling && q.key.startsWith(g.seq + ',')) && v[0].key === v[1].key) { assertQuiet(JSON.stringify(v[0].balls) === JSON.stringify(v[1].balls), 'bi: hai máy chiếu khớp'); same++ }
      }
      await sleep(120)
    }
    assert((await groom(B)).status === 'over' && kinds.size === 3 && same > 5, `bi: ${name} xong ván, ba cách bắn, ${same} lần so hai máy khớp`)
    await sleep(2500)
    await A.click('text=Về phòng chờ, chơi ván mới')
    await untilP(B, async (P) => (await groom(P)).status === 'lobby', 'về phòng chờ')
  }
  for (const P of [A, B]) await P.context().close()
}

/** Tạt Lon: chuột, phím, cảm ứng, máy; mở lại trang và chủ phòng rời đi giữa trận */
const lonNow = (P) => P.evaluate(() => window.__ccnLon?.())
async function lonUntil(P, f, m, ms = 15000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const b = await lonNow(P); if (b && f(b)) return b; await sleep(50) }
  throw new Error('SAI: chờ ' + m)
}
async function playCans() {
  log('== Tạt Lon: 3 người + 1 máy ==')
  const { A, others } = await setup('/tat-lon', 3, -1, 1)
  const [B, C] = others // B: điện thoại nhỏ cảm ứng
  await A.locator('.gh-seat >> nth=3 >> text=Thêm máy').click()
  await A.selectOption('.gh-opts select >> nth=0', '2')
  await sleep(500)
  await A.screenshot({ path: `${OUT}/tatlon-lobby.png` })
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await lonUntil(A, (b) => b.t > -2500, 'đếm ngược')
  await A.screenshot({ path: `${OUT}/tatlon-ready.png` })
  await A.focus('.chat-form input') // đang gõ chat lúc vào giờ chơi thì phím vẫn chạy được
  await lonUntil(A, (b) => b.t > 200, 'vào trận')
  const small = await B.evaluate(() => [document.documentElement.scrollWidth <= innerWidth + 1, ...['.tl-pad', '.tl-act', '.tl-field canvas'].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [q, Math.round(r.top), Math.round(r.bottom)] })])
  assert(small[0] && small.slice(1).every((r) => r[1] >= 0 && r[2] <= 640), 'lon: sân và nút nằm trọn trong điện thoại 360×640 ' + JSON.stringify(small.slice(1)))
  const cdp = await B.context().newCDPSession(B)
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts })
  const padBox = await B.locator('.tl-pad').boundingBox()
  const act = await B.locator('.tl-act').boundingBox()
  const cx = padBox.x + padBox.width / 2, cy = padBox.y + padBox.height / 2
  const ax = act.x + act.width / 2, ay = act.y + act.height / 2

  // chạy bằng phím và cần gạt, máy kia thấy theo
  let b = await lonNow(A)
  const s0 = b.pos
  await A.keyboard.down('ArrowRight')
  await touch('touchStart', [{ x: cx, y: cy, id: 1 }])
  await touch('touchMove', [{ x: cx - 45, y: cy, id: 1 }])
  const moved = (i, sign) => (x) => (x.pos[i].x - s0[i].x) * sign > 0.6 || x.world.k > 0
  await lonUntil(B, moved(0, 1), 'A chạy bằng phím')
  await lonUntil(A, moved(1, -1), 'B chạy bằng cần gạt')
  await sleep(250)
  const [p, q] = await Promise.all([lonNow(A), lonNow(B)])
  assert(p.world.k !== q.world.k || [0, 1, 2, 3].every((i) => near(p.pos[i], q.pos[i], 1.4)), 'lon: hai máy thấy mọi người cùng chỗ')
  await A.keyboard.up('ArrowRight')
  await touch('touchEnd', [])

  // ném: A bằng chuột hoặc phím cách, B bằng nút dép
  const canThrow = (x, i) => x.world.keeper !== i && x.t > x.world.start && x.world.shoes[i].some((h) => !h.out) && x.pos[i].y >= 7.6
  const threw = (i) => (x) => x.evs.some((e) => e.s === i && e.e === 'q')
  const seen = new Set()
  const cv = await A.locator('.tl-field canvas').boundingBox()
  const at = (x, y) => [cv.x + ((x + 0.45) / 13.9) * cv.width, cv.y + ((y + 1.05) / 12.5) * cv.height]
  const end = Date.now() + 125_000
  let shot = false, keptShot = false, moves = 0, downShot = false
  while (Date.now() < end && (await groom(A)).status !== 'over') {
    b = await lonNow(A)
    if (canThrow(b, 0) && b.world.can.up) {
      if (seen.has('mouse')) {
        await A.keyboard.down('Space'); await sleep(430); await A.keyboard.up('Space'); seen.add('space')
      } else {
        await A.mouse.move(...at(6.5, 2.6)); await A.mouse.down(); await sleep(430)
        if (!shot) { shot = true; await A.screenshot({ path: `${OUT}/tatlon-aim.png` }) }
        await A.mouse.up()
        await lonUntil(C, threw(0), 'dép của A tới máy C', 4000)
        seen.add('mouse')
      }
    }
    const y = await lonNow(B)
    if (canThrow(y, 1) && y.world.can.up) {
      await touch('touchStart', [{ x: ax, y: ay, id: 2 }])
      await touch('touchMove', [{ x: ax + (6.5 - y.pos[1].x) * 8, y: ay - (y.pos[1].y - 2.6) * 8, id: 2 }])
      await sleep(400)
      if (!seen.has('touch')) await B.screenshot({ path: `${OUT}/tatlon-aim-phone.png` })
      await touch('touchEnd', [])
      seen.add('touch')
    }
    if (b.world.keeper === 0 && !keptShot && b.t > b.world.start + 800) { keptShot = true; await A.screenshot({ path: `${OUT}/tatlon-keeper.png` }) }
    if (!b.world.can.up && !downShot) { downShot = true; await C.screenshot({ path: `${OUT}/tatlon-down.png` }) }
    // C cứ chạy lên chạy xuống để có người bị bắt
    if (moves++ % 6 === 0) await C.keyboard.down('ArrowUp')
    if (moves % 6 === 3) { await C.keyboard.up('ArrowUp'); await C.keyboard.down('ArrowDown'); await sleep(200); await C.keyboard.up('ArrowDown') }
    await sleep(200)
  }
  for (const k of ['mouse', 'space', 'touch']) assert(seen.has(k), 'lon: ném được bằng ' + k)
  const r = await groom(A)
  assert(r.status === 'over', 'lon: hết giờ thì chốt trận')
  await sleep(1200)
  const all = await Promise.all([A, B, C].map(groom))
  assert(all.every((x) => JSON.stringify(x.g) === JSON.stringify(all[0].g)), 'lon: ba máy cùng điểm ' + JSON.stringify(all[0].g.score))
  const w = await Promise.all([A, B, C].map(lonNow))
  assert(w.every((x) => JSON.stringify(x.world) === JSON.stringify(w[0].world)), 'lon: ba máy dựng ra cùng một sân')
  const c = (t) => w[0].world.fx.filter((f) => f.type === t).length
  log('  ném', c('throw'), 'trúng', c('hit'), 'đem dép về', c('back'), 'bắt', c('tag'), 'sự kiện', w[0].evs.length)
  assert(c('hit') > 0 && w[0].evs.some((e) => e.s === 1 && e.e === 'q'), 'lon: có lần trúng lon, dép ném từ điện thoại tới mọi máy')
  assert(JSON.stringify(all[0].g.score) === JSON.stringify(w[0].world.score), 'lon: điểm chốt đúng với diễn biến')
  await A.screenshot({ path: `${OUT}/tatlon-over.png` })
  await B.screenshot({ path: `${OUT}/tatlon-over-phone.png`, fullPage: true })
  await A.click('text=Về phòng chờ, chơi ván mới')
  await sleep(800)
  assert((await groom(B)).status === 'lobby', 'lon: về phòng chờ')
  for (const P of [A, B, C]) await P.context().close()
}

async function playCansDrop() {
  log('== Tạt Lon: 6 ghế, mở lại trang, chủ phòng rời đi ==')
  const { A, others } = await setup('/tat-lon', 2, 1)
  const B = others[0]
  for (let i = 2; i < 6; i++) { await A.locator(`.gh-seat >> nth=${i} >> text=Thêm máy`).click(); await sleep(300) }
  await A.selectOption('.gh-opts select >> nth=0', '2')
  await sleep(300)
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await lonUntil(B, (b) => b.t > 6000, 'vào trận')
  await A.screenshot({ path: `${OUT}/tatlon-six.png` })
  await B.screenshot({ path: `${OUT}/tatlon-six-phone.png` })
  const before = await lonNow(B)
  await B.reload()
  const back = await lonUntil(B, (b) => b.t > before.t + 500 && b.evs.length >= before.evs.length, 'B mở lại trang', 20000)
  assert(back.rid === before.rid, 'lon: mở lại trang vẫn vào đúng trận')
  await A.context().close()
  const n = (await lonNow(B)).evs.length
  await lonUntil(B, (b) => b.evs.filter((e) => e.s >= 2).length > 0 && b.evs.length > n + 6, 'B chơi hộ các máy', 30000)
  assert(true, 'lon: chủ phòng rời đi, máy vẫn chơi tiếp')
  const end = Date.now() + 130_000
  while (Date.now() < end && (await groom(B)).status !== 'over') await sleep(300)
  const r = await groom(B)
  assert(r.status === 'over', 'lon: chủ phòng rời đi, trận vẫn chốt ' + JSON.stringify(r.g.score))
  await B.context().close()
}

/** Cầu Lông: bàn phím đấu với cảm ứng, rồi đánh đôi có máy; mở lại trang và chủ phòng rời đi giữa trận */
const cauNow = (P) => P.evaluate(() => window.__ccnCau?.())
async function cauUntil(P, f, m, ms = 15000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const b = await cauNow(P); if (b && f(b)) return b; await sleep(40) }
  throw new Error('SAI: chờ ' + m)
}
async function playShuttle() {
  log('== Cầu Lông: máy tính đấu điện thoại ==')
  const { A, others } = await setup('/cau-long', 2, -1, 1)
  const B = others[0]
  await A.selectOption('.gh-opts select >> nth=1', '5')
  await sleep(400)
  await A.screenshot({ path: `${OUT}/caulong-lobby.png` })
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await cauUntil(A, (b) => b.t < 0, 'đếm ngược')
  await A.focus('.chat-form input') // đang gõ chat lúc vào trận thì phím vẫn chạy được
  await A.screenshot({ path: `${OUT}/caulong-ready.png` })
  await cauUntil(A, (b) => b.t > 200, 'vào trận')
  const small = await B.evaluate(() => [document.documentElement.scrollWidth <= innerWidth + 1, ...['.cl-pad', '.cl-strong', '.cl-field > canvas'].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [q, Math.round(r.top), Math.round(r.bottom), Math.round(r.right)] })])
  assert(small[0] && small.slice(1).every((r) => r[1] >= 0 && r[2] <= 640 && r[3] <= 352), 'cầu: sân và nút nằm trọn trong điện thoại 360×640 ' + JSON.stringify(small.slice(1)))
  const cdp = await B.context().newCDPSession(B)
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts })
  const box = async (q) => { const r = await B.locator(q).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width } }
  const [padB, strong, soft, jump] = [await box('.cl-pad'), await box('.cl-strong'), await box('.cl-soft'), await box('.cl-jump')]
  // chạy bằng phím và nút trái phải, máy kia thấy theo
  let b = await cauNow(A)
  await A.keyboard.down('ArrowLeft')
  await touch('touchStart', [{ x: padB.x + padB.w / 4, y: padB.y, id: 1 }])
  await cauUntil(B, (x) => x.pos[0] < b.pos[0] - 0.6, 'A chạy bằng phím')
  await cauUntil(A, (x) => x.pos[1] > b.pos[1] + 0.6, 'B chạy bằng nút')
  await A.keyboard.up('ArrowLeft')
  await touch('touchEnd', [])
  assert(true, 'cầu: hai máy thấy nhau chạy')

  // mỗi bên tự chạy tới chỗ cầu rồi đánh, bằng phím thật và chạm thật
  const seen = new Set()
  let stop = false
  const drive = async (P, seat, go, hit) => {
    const side = seat ? 1 : -1
    let dir = '0,0', last = ''
    while (!stop) {
      const c = await cauNow(P).catch(() => null)
      if (!c) { await sleep(50); continue }
      const w = c.world, me = c.pos[seat]
      const mz = c.lanes?.[seat] ?? 0, bz = c.ball?.z ?? 0
      let want = [0, 0]
      if (!w.n && w.server === seat && c.t > w.start + 700) { await hit('strong'); await sleep(150); continue }
      const f = w.flight
      // hai bên đỡ quá giỏi thì pha cầu không bao giờ dứt: qua 12 lần chạm thì ghế 1 bỏ cầu
      if (f && f.s !== seat && !w.done && c.ball && !(seat && w.n >= 12)) {
        const d = f.land + side * 0.1 - me
        const e = c.real ? f.side - mz : 0
        want = [d, e].map((v) => (Math.abs(v) < 0.25 ? 0 : Math.sign(v)))
        const key = w.k + ':' + w.n
        if (key !== last && c.ball.x * side > 0 && Math.hypot(c.ball.x - me, c.ball.y - 1.35, c.real ? bz - mz : 0) < 1.15) { last = key; await hit(w.n % 3 === 2 ? 'soft' : w.n % 3 === 1 ? 'strong' : 'smash', c.real) }
      }
      if (String(want) !== dir) { dir = String(want); await go(...want) }
      await sleep(20)
    }
    await go(0, 0)
  }
  // sân phẳng nhìn ngang: phím lên là chạy vào phía trong sân (z âm)
  const keyGo = async (d, z) => {
    for (const k of ['ArrowLeft', 'ArrowRight', ...(z === undefined ? [] : ['ArrowUp', 'ArrowDown'])]) await A.keyboard.up(k)
    if (d) await A.keyboard.down(d < 0 ? 'ArrowLeft' : 'ArrowRight')
    if (z) await A.keyboard.down(z < 0 ? 'ArrowUp' : 'ArrowDown')
  }
  const keyHit = async (k, real) => { seen.add('A' + k); if (k === 'smash') await A.keyboard.press(real ? 'KeyX' : 'ArrowUp'); await A.keyboard.press(k === 'soft' ? 'KeyC' : 'Space') }
  const held = new Map()
  const touchGo = async (d, z) => { if (held.size) await touch('touchEnd', []); held.clear(); if (d || z) { held.set(1, { x: padB.x + (d * padB.w) / 4, y: padB.y + (z * padB.w) / 4, id: 1 }); await touch('touchStart', [...held.values()]) } }
  const tap = async (q) => { await touch('touchStart', [...held.values(), { x: q.x, y: q.y, id: 2 }]); await touch('touchEnd', []); if (held.size) await touch('touchStart', [...held.values()]) }
  const touchHit = async (k) => { seen.add('B' + k); if (k === 'smash') await tap(jump); await tap(k === 'soft' ? soft : strong) }
  const runs = [drive(A, 0, keyGo, keyHit), drive(B, 1, touchGo, touchHit)]
  const end = Date.now() + 240_000
  let shots = 0
  while (Date.now() < end && (await groom(A)).status !== 'over') {
    const c = await cauNow(A)
    if (c?.world.flight && c.world.n >= 2 && shots < 3) { shots++; await A.screenshot({ path: `${OUT}/caulong-play${shots}.png` }); await B.screenshot({ path: `${OUT}/caulong-play-phone${shots}.png` }); await sleep(2500) }
    await sleep(150)
  }
  stop = true
  await Promise.all(runs)
  assert((await groom(A)).status === 'over', 'cầu: tới điểm thì chốt trận')
  await sleep(1200)
  const [ra, rb, wa, wb] = [await groom(A), await groom(B), await cauNow(A), await cauNow(B)]
  assert(JSON.stringify(ra.g) === JSON.stringify(rb.g), 'cầu: hai máy cùng tỉ số ' + JSON.stringify(ra.g.score))
  assert(JSON.stringify(wa.stats) === JSON.stringify(wb.stats) && JSON.stringify(wa.stats.score) === JSON.stringify(ra.g.score), 'cầu: hai máy dựng ra cùng một trận')
  // OLD_REAL: bản cũ đem thử đã biết luật sân thật (từ PR 44), chỉ chưa có tự chạy
  assert(!!wa.real === (!process.env.OLD_BASE || !!process.env.OLD_REAL) && (!wa.real || wa.evs.some((e) => e.r)), wa.real ? 'cầu: cả phòng mở bản mới thì chơi luật sân thật' : 'cầu: có người mở bản cũ thì cả phòng chơi luật cũ')
  const by = (i) => wa.evs.filter((e) => e.s === i && e.n > 0).length
  log('  cú đánh', wa.evs.length, 'đỡ được', by(0), by(1), 'dài nhất', ra.g.longest, 'kiểu', [...new Set(wa.evs.map((e) => e.c))].sort().join(), [...seen].join(' '))
  assert(by(0) > 1 && by(1) > 1, 'cầu: cả phím lẫn cảm ứng đều đỡ được cầu')
  await A.screenshot({ path: `${OUT}/caulong-over.png` })
  await B.screenshot({ path: `${OUT}/caulong-over-phone.png`, fullPage: true })
  for (const has of [1, 1, 1, 0]) {
    await A.click('.cl-view')
    await A.waitForFunction((n) => document.querySelectorAll('.cl-gl canvas').length === n, has, { timeout: 15000 })
  }
  assert(true, 'cầu: nút đổi góc nhìn đi hết bốn kiểu rồi quay lại')
  await A.click('text=Về phòng chờ, chơi ván mới')
  await sleep(800)
  assert((await groom(B)).status === 'lobby', 'cầu: về phòng chờ')
  for (const P of [A, B]) await P.context().close()
}

/** Một mình trên điện thoại đấu với máy, không đụng cần chạy: nhân vật tự chạy, chỉ vuốt nút đánh */
async function playShuttleAuto() {
  log('== Cầu Lông: tự chạy đón cầu, vuốt nút để chọn góc ==')
  const P = await player('Tự chạy', { width: 360, height: 640 }, true)
  await P.goto(BASE + '/cau-long')
  await P.fill('input[placeholder="Nhập tên hiển thị"]', 'An')
  await P.click('text=Tạo phòng mới')
  await P.waitForSelector('.code b', { timeout: 20000 })
  await P.locator('text=Thêm máy').first().click()
  await sleep(500)
  await P.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await cauUntil(P, (b) => b.t > 300, 'vào trận tự chạy')
  const cdp = await P.context().newCDPSession(P)
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts })
  const r = await P.locator('.cl-strong').boundingBox()
  const at = { x: r.x + r.width / 2, y: r.y + r.height / 2, id: 1 }
  let ring = 9, tip = '', shot = false
  const sides = new Map() // chỗ rơi của từng cú đỡ
  const end = Date.now() + 90_000
  const mine = (b) => b.evs.filter((e) => e.s === 0 && e.n > 0)
  let b = await cauNow(P)
  while (Date.now() < end && !(mine(b).length >= 3 && tip)) {
    const ui = await P.evaluate(() => { const a = document.querySelector('.cl-acts'); return { hit: a?.dataset.hit === '1', ring: Number(a?.style.getPropertyValue('--ring') || 2), sub: document.querySelector('.cl-title small')?.textContent ?? '' } })
    b = await cauNow(P)
    ring = Math.min(ring, ui.ring)
    if (b.world.flight?.s === 0 && b.world.n > 1) sides.set(b.world.k + ':' + b.world.n, b.world.flight.side)
    if (ui.ring > 0.3 && ui.ring < 0.9 && !shot) { shot = true; await P.screenshot({ path: `${OUT}/caulong-ring-phone.png` }) }
    if (b.world.done?.team === 1 && ui.sub) tip = ui.sub
    if (ui.hit && (!b.world.n || mine(b).length < 3)) {
      // sân nhìn ngang: vuốt xuống là đánh về phía dưới màn hình (z dương)
      // gửi liền ba tin rồi mới chờ, để máy thử bận cũng không biến cú vuốt thành bấm giữ
      await Promise.all([touch('touchStart', [at]), touch('touchMove', [{ ...at, y: at.y + 26 }]), touch('touchEnd', [])])
      await sleep(120)
    }
    await sleep(20)
  }
  assert(mine(b).length >= 3, 'cầu: không đụng cần chạy vẫn đỡ được cầu ' + mine(b).length)
  assert(sides.size >= 2 && [...sides.values()].every((z) => z > 0.4), 'cầu: vuốt trên nút thì cầu bay về phía đó ' + JSON.stringify([...sides.values()]))
  assert(ring < 0.3, 'cầu: vòng quanh nút khép dần tới nhịp đánh ' + ring)
  assert(tip.length > 12, 'cầu: mất điểm thì nói vì sao: ' + tip)
  await P.locator('.cl-auto').tap()
  assert((await P.locator('.cl-auto').textContent()).includes('tắt') && (await P.evaluate(() => localStorage.getItem('ccn_cau_tuchay'))) === '0', 'cầu: tắt được tự chạy và nhớ lựa chọn')
  await P.click('text=Huỷ ván, về phòng chờ')
  await P.click('text=Bấm lần nữa để huỷ ván')
  await P.waitForSelector('.gh-opts select')
  await P.selectOption('.gh-opts select >> nth=3', '0')
  await sleep(400)
  await P.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await cauUntil(P, (x) => x.t > 100, 'ván cấm tự chạy')
  assert((await groom(P)).g.hand === 1 && (await P.locator('.cl-auto').count()) === 0, 'cầu: chủ phòng không cho thì không có nút tự chạy')
  await P.context().close()
}

/** Người chờ sân cổ vũ, ném cà chua, tặng hoa; hết trận thì vào thay người thua */
async function playShuttleQueue() {
  log('== Cầu Lông: 3 người thật và 1 máy xoay vòng sân đơn ==')
  const { A, others } = await setup('/cau-long', 3, -1, 2)
  const [B, C] = others
  await A.locator('.gh-seat >> nth=3 >> text=Thêm máy').click()
  await A.selectOption('.gh-opts select >> nth=0', 'single')
  await A.selectOption('.gh-opts select >> nth=1', '5')
  await sleep(400)
  assert((await A.locator('.gh-seat >> nth=2').textContent()).includes('chờ sân'), 'cầu: phòng chờ báo ai phải chờ sân')
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await cauUntil(C, (b) => b.t > 300, 'vào trận')
  let stop = false
  // hai người trên sân chỉ giao cầu, không đỡ, nên trận xong nhanh
  const serve = (async () => { while (!stop) { for (const P of [A, B]) await P.keyboard.press('Space').catch(() => {}); await sleep(900) } })()
  await C.waitForSelector('.cl-fun')
  const fits = await C.evaluate(() => [document.documentElement.scrollWidth <= innerWidth + 1, Math.round(document.querySelector('.cl-fun').getBoundingClientRect().bottom)])
  assert(fits[0] && fits[1] <= 640, 'cầu: thanh cổ vũ nằm trọn trong điện thoại ' + fits[1])
  await C.locator('.cl-cheer button >> nth=1').tap()
  // canh từ lúc bấm: pha được tiếp lực có thể qua mất trong lúc chờ cà chua và chụp hình
  const boosted = cauUntil(A, (b) => b.world.boost >= 0, 'khán giả tiếp lực', 40000)
  boosted.catch(() => {}) // lỗi được báo ở chỗ await bên dưới
  await sleep(900)
  await C.locator('.cl-throw button >> nth=0').tap()
  await cauUntil(A, (b) => b.funs.some((f) => f.s === 2 && f.f === 4 && f.to === 0), 'cà chua của C tới máy A')
  await sleep(750)
  await A.screenshot({ path: `${OUT}/caulong-tomato.png` })
  await C.screenshot({ path: `${OUT}/caulong-fan-phone.png` })
  await C.locator('.cl-throw button >> nth=3').tap()
  await B.locator('.cl-emo button >> nth=2').click()
  await cauUntil(C, (b) => b.funs.some((f) => f.s === 1 && f.f === 2) && b.funs.some((f) => f.f === 5), 'cảm xúc của B và hoa tới máy C')
  await boosted
  assert(true, 'cầu: cổ vũ thành lực cho đội ở pha sau')
  const end = Date.now() + 120_000
  while (Date.now() < end && (await groom(A)).g.phase === 'play') await sleep(200)
  await sleep(500)
  assert((await A.evaluate(() => scrollY)) < 150, 'cầu: bấm dở phím cách lúc hết trận không làm trang tụt xuống')
  await A.screenshot({ path: `${OUT}/caulong-rest.png` })
  await C.screenshot({ path: `${OUT}/caulong-rest-phone.png` })
  while (Date.now() < end && (await groom(A)).g.round !== 2) await sleep(200)
  stop = true
  await serve
  const g = (await groom(C)).g
  const lost = g.crown[0] ? 1 : 0
  assert(g.round === 2 && g.players.includes(2) && !g.players.includes(lost), 'cầu: thắng ở lại, người chờ vào sân ' + JSON.stringify([g.players, g.queue, g.crown]))
  await cauUntil(C, (b) => b.t > 300 && b.rid === g.rid, 'trận hai')
  await sleep(400)
  assert((await C.locator('.cl-pad').count()) === 1 && (await [A, B][lost].locator('.cl-cheer').count()) === 1, 'cầu: người vào sân có nút chơi, người ra có nút cổ vũ')
  for (const P of [A, B, C]) await P.context().close()
}

async function playShuttleDouble() {
  log('== Cầu Lông: đánh đôi với máy, mở lại trang, chủ phòng rời đi ==')
  const { A, others } = await setup('/cau-long', 2)
  const B = others[0]
  for (let i = 2; i < 4; i++) { await A.locator(`.gh-seat >> nth=${i} >> text=Thêm máy`).click(); await sleep(300) }
  await A.selectOption('.gh-opts select >> nth=1', '5')
  await A.selectOption('.gh-opts select >> nth=2', '2')
  // A xem sân 3D và chơi hộ hai máy, B xem sân phẳng
  await A.evaluate(() => localStorage.setItem('ccn_cau_view', 'vai'))
  await sleep(300)
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await cauUntil(B, (b) => b.world.n >= 2 && b.t > 3000, 'có pha cầu', 40000)
  const wa = await cauUntil(A, (b) => b.view?.triangles > 10000 && b.world.k >= 1 && b.world.n >= 1, 'A xem sân 3D qua pha hai', 60000)
  const wb = await cauUntil(B, (b) => b.world.k >= wa.world.k && b.evs.length >= wa.evs.length, 'B theo kịp')
  assert(wa.view.cut === 0, 'cầu: góc nhìn trong sân luôn thấy trọn bốn góc sân')
  assert(!wb.view && JSON.stringify(wa.world.score) === JSON.stringify(wb.world.score) && wa.evs.length > 2, 'cầu: máy xem 3D và máy xem sân phẳng cùng một trận ' + JSON.stringify([wa.world.score, wa.evs.length]))
  await A.screenshot({ path: `${OUT}/caulong-double.png` })
  await A.click('.cl-view')
  await sleep(1500)
  assert((await A.locator('.cl-view').first().textContent()).includes('thứ nhất') && !errors.some((e) => /'(arm|material)'/.test(e)), 'cầu: góc nhìn thứ nhất vẽ được tay và vợt ' + errors.slice(-1))
  await A.screenshot({ path: `${OUT}/caulong-first.png` })
  await B.screenshot({ path: `${OUT}/caulong-double-phone.png` })
  const before = await cauNow(B)
  await B.reload()
  const back = await cauUntil(B, (b) => b.t > before.t + 500 && b.evs.length >= before.evs.length, 'B mở lại trang', 20000)
  assert(back.rid === before.rid, 'cầu: mở lại trang vẫn vào đúng trận')
  await A.context().close()
  const n = (await cauNow(B)).evs.length
  await cauUntil(B, (b) => b.evs.length > n + 3, 'B chơi hộ các máy', 40000)
  assert(true, 'cầu: chủ phòng rời đi, máy vẫn chơi tiếp')
  const end = Date.now() + 240_000
  while (Date.now() < end && (await groom(B)).status !== 'over') await sleep(300)
  const r = await groom(B)
  assert(r.status === 'over', 'cầu: chủ phòng rời đi, trận vẫn chốt ' + JSON.stringify(r.g.score))
  await B.context().close()
}
/** Cướp Cờ: phím, cần gạt, nhử, hò reo, máy; mở lại trang và chủ phòng rời đi giữa trận */
const coNow = (P) => P.evaluate(() => window.__ccnCo?.())
async function coUntil(P, f, m, ms = 15000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const b = await coNow(P); if (b && f(b)) return b; await sleep(40) }
  throw new Error('SAI: chờ ' + m)
}
async function playFlag() {
  log('== Cướp Cờ: 3 người + 1 máy ==')
  const { A, others } = await setup('/cuop-co', 3, -1, 1)
  const [B, C] = others // B: điện thoại nhỏ cảm ứng, đội xanh; A và C đội đỏ
  await A.locator('.gh-seat >> nth=3 >> text=Thêm máy').click()
  await A.selectOption('.gh-opts select >> nth=0', '5')
  await sleep(500)
  await A.screenshot({ path: `${OUT}/cuopco-lobby.png` })
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await coUntil(A, (b) => b.t > -4000, 'đếm ngược')
  await A.screenshot({ path: `${OUT}/cuopco-ready.png` })
  await A.focus('.chat-form input') // đang gõ chat lúc vào giờ chơi thì phím vẫn chạy được
  await coUntil(A, (b) => b.t > 200, 'vào trận')
  const small = await B.evaluate(() => [document.documentElement.scrollWidth <= innerWidth + 1, ...['.cc-pad', '.cc-act', '.cc-feint', '.cc-field canvas'].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [q, Math.round(r.left), Math.round(r.right), Math.round(r.top), Math.round(r.bottom)] })])
  assert(small[0] && small.slice(1).every((r) => r[1] >= 0 && r[2] <= 360 && r[3] >= 0 && r[4] <= 640), 'cờ: sân và nút nằm trọn trong điện thoại 360×640 ' + JSON.stringify(small.slice(1)))
  const cdp = await B.context().newCDPSession(B)
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts })
  const mid = async (q) => { const r = await B.locator(q).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } }
  const [padAt, actAt, feintAt] = [await mid('.cc-pad'), await mid('.cc-act'), await mid('.cc-feint')]
  const tap = async (at) => { await touch('touchStart', [{ ...at, id: 2 }]); await sleep(40); await touch('touchEnd', []) }

  await A.keyboard.press('Digit1')
  await touch('touchStart', [{ ...(await mid('.cc-says button >> nth=1')), id: 3 }]); await touch('touchEnd', [])
  await coUntil(C, (b) => [0, 1].every((s) => b.world.fx.some((f) => f.type === 'say' && f.s === s)), 'câu trêu tới máy C')
  await A.screenshot({ path: `${OUT}/cuopco-say.png` })
  const seen = new Set(), shots = new Set()
  const snap = async (P, n) => { if (!shots.has(n)) { shots.add(n); await P.screenshot({ path: `${OUT}/cuopco-${n}.png` }) } }
  const end = Date.now() + 170_000
  let held = new Set(), padDir = ''
  const press = async (want) => {
    for (const k of held) if (!want.includes(k)) { await A.keyboard.up(k); held.delete(k) }
    for (const k of want) if (!held.has(k)) { await A.keyboard.down(k); held.add(k) }
  }
  const steer = async (dir) => {
    if (dir === padDir) return
    if (padDir) await touch('touchEnd', [])
    padDir = dir
    if (!dir) return
    await touch('touchStart', [{ ...padAt, id: 1 }])
    await touch('touchMove', [{ x: padAt.x + (dir === 'L' ? -48 : 48), y: padAt.y, id: 1 }])
  }
  while (Date.now() < end && (await groom(A)).status !== 'over') {
    const b = await coNow(A)
    const w = b.world
    const hot = b.t > w.start + 60 && !w.over
    if (hot && w.on.includes(0)) {
      const p = b.pos[0]
      if (w.holder === 0) { await press(['ArrowLeft']); await snap(A, 'holding') }
      else {
        const dx = 7 - p.x, dy = 4.7 - p.y
        await press([...(Math.abs(dx) > 0.3 ? [dx > 0 ? 'ArrowRight' : 'ArrowLeft'] : []), ...(Math.abs(dy) > 0.25 ? [dy > 0 ? 'ArrowDown' : 'ArrowUp'] : [])])
        if (Math.hypot(dx, dy) < 0.8) {
          if (!seen.has('feint')) { await A.keyboard.press('KeyF'); seen.add('feint'); await sleep(120); await snap(A, 'feint') }
          await A.keyboard.press('Space')
          seen.add('grab')
        }
      }
    } else {
      await press([])
      if (hot) { await A.keyboard.press('Space'); seen.add('cheer'); await snap(A, 'cheer') }
    }
    const y = await coNow(B)
    const yhot = y.t > y.world.start + 60 && !y.world.over
    if (yhot && y.world.on.includes(1)) {
      if (y.world.holder === 1) await steer('R')
      else if (Math.abs(y.pos[1].x - 7) > 0.5) await steer(y.pos[1].x > 7 ? 'L' : 'R')
      else { await steer(''); if (!seen.has('tapFeint')) { await tap(feintAt); seen.add('tapFeint'); await snap(B, 'phone') } await tap(actAt); seen.add('tapAct') }
    } else {
      await steer('')
      if (yhot) { await tap(actAt); seen.add('tapCheer') }
    }
    if (w.last && b.t < w.hush - 700) await snap(C, 'point')
    if (w.bags.some((x) => b.t > x.t + 200 && b.t < x.land - 200)) await snap(C, 'bag')
    if (w.fx.some((f) => f.type === 'dusty' && b.t - f.t < 500)) await snap(C, 'dusty')
    if (w.nums.length > 1 && hot) await snap(C, 'double')
    await sleep(60)
  }
  await press([])
  for (const k of ['feint', 'grab', 'cheer', 'tapFeint', 'tapAct', 'tapCheer']) assert(seen.has(k), 'cờ: thao tác được ' + k)
  assert((await groom(A)).status === 'over', 'cờ: đủ điểm thì chốt trận')
  await sleep(1200)
  const all = await Promise.all([A, B, C].map(groom))
  assert(all.every((x) => JSON.stringify(x.g) === JSON.stringify(all[0].g)), 'cờ: ba máy cùng điểm ' + JSON.stringify(all[0].g.score))
  const w = await Promise.all([A, B, C].map(coNow))
  assert(w.every((x) => JSON.stringify(x.world) === JSON.stringify(w[0].world)), 'cờ: ba máy dựng ra cùng một sân')
  const c = (t) => w[0].world.fx.filter((f) => f.type === t).length
  log('  giật', c('grab'), 'đem về', c('home'), 'bắt', c('tag'), 'hết lượt', c('time'), 'hò reo', c('cheer'), 'ném bột', c('throw'), 'dính', c('dusty'), 'chuyền', c('pass'), 'trêu', c('say'), 'sự kiện', w[0].evs.length)
  assert(w[0].evs.some((e) => e.s === 0 && e.e === 'g') && w[0].evs.some((e) => e.s === 0 && e.e === 'c'), 'cờ: giật cờ và hò reo bằng phím tới mọi máy')
  assert(w[0].evs.some((e) => e.s === 1), 'cờ: thao tác trên điện thoại tới mọi máy')
  assert(c('throw') > 0, 'cờ: hò đủ thì ném được bao bột')
  assert(JSON.stringify(all[0].g.score) === JSON.stringify(w[0].world.score), 'cờ: điểm chốt đúng với diễn biến')
  await A.screenshot({ path: `${OUT}/cuopco-over.png` })
  await B.screenshot({ path: `${OUT}/cuopco-over-phone.png`, fullPage: true })
  await A.click('text=Về phòng chờ, chơi ván mới')
  await sleep(800)
  assert((await groom(B)).status === 'lobby', 'cờ: về phòng chờ')
  for (const P of [A, B, C]) await P.context().close()
}

async function playFlagDrop() {
  log('== Cướp Cờ: 8 ghế, mở lại trang, chủ phòng rời đi ==')
  const { A, others } = await setup('/cuop-co', 2, 1)
  const B = others[0]
  for (let i = 2; i < 8; i++) { await A.locator(`.gh-seat >> nth=${i} >> text=Thêm máy`).click(); await sleep(300) }
  await A.selectOption('.gh-opts select >> nth=0', '5')
  await sleep(300)
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await coUntil(B, (b) => b.t > b.world.start + 900, 'gọi số')
  await A.screenshot({ path: `${OUT}/cuopco-eight.png` })
  await B.screenshot({ path: `${OUT}/cuopco-eight-phone.png` })
  const before = await coNow(B)
  await B.reload()
  const back = await coUntil(B, (b) => b.t > before.t + 500 && b.evs.length >= before.evs.length, 'B mở lại trang', 20000)
  assert(back.rid === before.rid, 'cờ: mở lại trang vẫn vào đúng trận')
  await A.context().close()
  const n = (await coNow(B)).evs.length
  await coUntil(B, (b) => b.evs.filter((e) => e.s >= 2).length > 2 && b.evs.length > n + 4, 'B chơi hộ các máy', 40000)
  assert(true, 'cờ: chủ phòng rời đi, máy vẫn chơi tiếp')
  const end = Date.now() + 240_000
  while (Date.now() < end && (await groom(B)).status !== 'over') await sleep(300)
  const r = await groom(B)
  assert(r.status === 'over', 'cờ: chủ phòng rời đi, trận vẫn chốt ' + JSON.stringify(r.g.score))
  await B.context().close()
}

/** Bắn Súng Nước: chuột, phím, cảm ứng, máy; mở lại trang và chủ phòng rời đi giữa trận */
const waterNow = (P) => P.evaluate(() => window.__ccnNuoc?.())
async function waterUntil(P, f, m, ms = 15000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const b = await waterNow(P); if (b && f(b)) return b; await sleep(50) }
  throw new Error('SAI: chờ ' + m)
}
async function playWater() {
  log('== Bắn Súng Nước: 3 người + 1 máy ==')
  const { A, others } = await setup('/ban-sung-nuoc', 3, -1, 1)
  const [B, C] = others // B: điện thoại nhỏ cảm ứng
  await A.locator('.gh-seat >> nth=3 >> text=Thêm máy').click()
  await A.selectOption('.gh-opts select >> nth=1', '2')
  await A.click('.sn-maps >> text=Bờ Ao')
  await sleep(500)
  assert((await B.getAttribute('.sn-maps button >> nth=3', 'aria-checked')) === 'true' && (await B.textContent('.sn-maps p')).includes('mặt ao'), 'nước: chủ phòng chọn bản đồ, máy khác thấy theo')
  await A.screenshot({ path: `${OUT}/sungnuoc-lobby.png` })
  await B.locator('.sn-maps').scrollIntoViewIfNeeded()
  await B.screenshot({ path: `${OUT}/sungnuoc-lobby-phone.png` })
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await waterUntil(A, (b) => b.t > -3700, 'đếm ngược')
  await A.screenshot({ path: `${OUT}/sungnuoc-ready.png` })
  assert((await waterNow(A)).map === 2, 'nước: vào đúng bản đồ đã chọn')
  await A.focus('.chat-form input') // đang gõ chat lúc vào giờ chơi thì phím vẫn chạy được
  await waterUntil(A, (b) => b.t > 200, 'vào trận')
  const small = await B.evaluate(() => [document.documentElement.scrollWidth <= innerWidth + 1, ...['.sn-pad', '.sn-throw', '.sn-shoot', '.sn-moods', '.sn-field canvas'].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [q, Math.round(r.top), Math.round(r.bottom)] })])
  assert(small[0] && small.slice(1).every((r) => r[1] >= 0 && r[2] <= 640), 'nước: sân và nút nằm trọn trong điện thoại 360×640 ' + JSON.stringify(small.slice(1)))
  const cdp = await B.context().newCDPSession(B)
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts })
  const mid = async (q) => { const r = await B.locator(q).first().boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2] }
  const [gx, gy] = await mid('.sn-pad'), [fx, fy] = await mid('.sn-shoot'), [tx, ty] = await mid('.sn-throw')

  // chạy bằng phím và cần gạt, máy kia thấy theo
  const s0 = (await waterNow(A)).pos
  await A.keyboard.down('KeyS')
  await touch('touchStart', [{ x: gx, y: gy, id: 1 }])
  await touch('touchMove', [{ x: gx, y: gy + (s0[1].y > 9 ? -45 : 45), id: 1 }])
  const moved = (i) => (x) => near(x.pos[i], s0[i], 0.7) === false || x.world.downs[i] > 0
  await waterUntil(B, moved(0), 'A chạy bằng phím')
  await waterUntil(A, moved(1), 'B chạy bằng cần gạt')
  await sleep(250)
  const [p, q] = await Promise.all([waterNow(A), waterNow(B)])
  assert([0, 1, 2, 3].every((i) => p.world.downs[i] !== q.world.downs[i] || near(p.pos[i], q.pos[i], 1.4)), 'nước: hai máy thấy mọi người cùng chỗ')
  await A.keyboard.up('KeyS')
  // hai ngón cùng lúc: vừa chạy vừa bắn
  await touch('touchStart', [{ x: gx, y: gy - 40, id: 1 }, { x: fx, y: fy, id: 2 }])
  await touch('touchMove', [{ x: gx, y: gy - 40, id: 1 }, { x: fx + 40, y: fy, id: 2 }])
  await waterUntil(A, (b) => b.look[1].fire || b.world.downs[1] > 0, 'A thấy B bắn', 5000)
  assert(true, 'nước: điện thoại vừa chạy vừa bắn bằng hai cần')
  await B.screenshot({ path: `${OUT}/sungnuoc-phone.png` })
  await touch('touchEnd', [])

  // khung vẽ không được dựng lại giữa trận (mỗi lần dựng là một khung hình trắng)
  const top0 = await C.evaluate(() => scrollY)
  const flash = await A.evaluate(() => new Promise((ok) => {
    const cv = document.querySelector('.sn-field canvas')
    const d = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width')
    let resets = 0
    Object.defineProperty(cv, 'width', { configurable: true, get: () => d.get.call(cv), set: (v) => (resets++, d.set.call(cv, v)) })
    setTimeout(() => (delete cv.width, ok(resets)), 1500)
  }))
  assert(!flash, 'nước: màn hình không bị nháy')

  // A đuổi theo người gần nhất: chuột để ngắm, giữ để bắn; C bắn bằng phím cách; B chạm giữ để tự ngắm
  const cv = await A.locator('.sn-field > canvas').boundingBox()
  const seen = new Set()
  const shots = {}
  const poke = (type, pts) => touch(type, pts).catch(() => {}) // nhấc tay khi chưa chạm thì Chrome báo lỗi, bỏ qua
  const end = Date.now() + 125_000
  let held = '', n = 0
  await C.keyboard.down('Space')
  while (Date.now() < end && (await groom(A)).status !== 'over') {
    const b = await waterNow(A)
    n++
    const me = b.pos[0]
    const foe = [1, 2, 3].filter((i) => b.t > b.world.bornAt[i]).map((i) => ({ i, d: Math.hypot(b.pos[i].x - me.x, b.pos[i].y - me.y) })).sort((x, y) => x.d - y.d)[0]
    const jar = b.taps.map(({ x, y }) => ({ x, y, d: Math.hypot(x - me.x, y - me.y) })).sort((x, y) => x.d - y.d)[0]
    const dry = b.look[0].water < 20 || (seen.has('refilling') && b.look[0].water < 80)
    if (dry) seen.add('refilling'); else seen.delete('refilling')
    const to = dry ? jar : foe && b.pos[foe.i]
    if (to) {
      const f = dry ? to : { x: to.x, y: to.y - 0.42 }
      await A.mouse.move(cv.x + Math.min(0.98, Math.max(0.02, (f.x - b.cam.x) / b.cam.w)) * cv.width, cv.y + Math.min(0.98, Math.max(0.02, (f.y - b.cam.y) / b.cam.h)) * cv.height)
      const want = (dry ? jar.d > 1.2 : foe.d > 3) ? (n % 5 === 4 ? ['KeyW', 'KeyA', 'KeyS', 'KeyD'][n % 4] : Math.abs(to.x - me.x) > Math.abs(to.y - me.y) ? (to.x > me.x ? 'KeyD' : 'KeyA') : to.y > me.y ? 'KeyS' : 'KeyW') : ''
      if (want !== held) { if (held) await A.keyboard.up(held); if (want) await A.keyboard.down(want); held = want }
      if (!dry && foe.d < 5.5) { await A.mouse.down(); seen.add('mouse') } else await A.mouse.up()
      if (!dry && foe.d < 5 && b.world.balloons[0] && n % 7 === 0) await A.keyboard.press('KeyE')
    }
    if (n % 12 === 3) await poke('touchStart', [{ x: fx, y: fy, id: 3 }])
    if (n % 12 === 8) { await poke('touchEnd', []); await poke('touchStart', [{ x: tx, y: ty, id: 4 }]); await poke('touchEnd', []) }
    if (n % 12 === 9) { await poke('touchStart', [{ x: gx, y: gy, id: 5 }]); await poke('touchMove', [{ x: gx + (n % 24 > 12 ? 40 : -40), y: gy + 20, id: 5 }]) }
    if (n % 12 === 2) await poke('touchEnd', [])
    if (n % 30 === 15) await A.keyboard.press('Digit' + (1 + (n % 6)))
    if (n % 30 === 5) await B.locator('.sn-moods button').nth(n % 6).click({ timeout: 500 }).catch(() => {})
    if (n % 10 === 0) { const k = ['KeyD', 'KeyS', 'KeyA', 'KeyW'][(n / 10) % 4]; await C.keyboard.down(k); setTimeout(() => C.keyboard.up(k).catch(() => {}), 900) }
    if (n % 40 === 20) { await C.keyboard.up('Space'); await sleep(50) }
    if (n % 40 === 30) await C.keyboard.down('Space')
    for (const [k, ok] of [['fight', foe && foe.d < 4 && b.look[0].fire], ['down', b.t < b.world.bornAt[0] && b.world.downs[0]], ['balloon', b.world.shots.some((h) => b.t > h.t0 && b.t < h.t1 && Math.hypot(h.x - me.x, h.y - me.y) < 5)]])
      if (ok && (shots[k] = (shots[k] || 0) + 1) <= 3) { await A.screenshot({ path: `${OUT}/sungnuoc-${k}${shots[k]}.png` }); await B.screenshot({ path: `${OUT}/sungnuoc-${k}${shots[k]}-phone.png` }) }
    await sleep(60)
  }
  await C.keyboard.up('Space')
  await A.mouse.up() // còn giữ chuột trên sân thì cú bấm sau vẫn thuộc về sân
  assert(seen.has('mouse'), 'nước: bắn được bằng chuột')
  const r = await groom(A)
  assert(r.status === 'over', 'nước: hết giờ thì chốt trận')
  await sleep(1200)
  const all = await Promise.all([A, B, C].map(groom))
  assert(all.every((x) => JSON.stringify(x.g) === JSON.stringify(all[0].g)), 'nước: ba máy cùng điểm ' + JSON.stringify(all[0].g.score))
  const w = await Promise.all([A, B, C].map(waterNow))
  assert(w.every((x) => JSON.stringify(x.world) === JSON.stringify(w[0].world)), 'nước: ba máy dựng ra cùng một trận')
  const c = (e, i) => w[0].evs.filter((x) => x.e === e && (i === undefined || x.s === i)).length
  log('  ướt sũng', c('u'), 'nhặt đồ', c('n'), 'ném bóng', c('q'), 'sự kiện', w[0].evs.length)
  assert(c('u') > 0 && c('q', 1) > 0 && c('q', 0) > 0, 'nước: có người ướt sũng, ném được bóng bằng phím và nút')
  assert(c('m', 0) > 0 && c('m', 1) > 0, 'nước: thả cảm xúc bằng phím và nút')
  assert(JSON.stringify(all[0].g.score) === JSON.stringify(w[0].world.score), 'nước: điểm chốt đúng với diễn biến')
  assert(!(await A.inputValue('.chat-form input')).trim() && (await C.evaluate(() => scrollY)) === top0, 'nước: phím chơi không lọt vào ô chat, không cuộn trang')
  await A.screenshot({ path: `${OUT}/sungnuoc-over.png` })
  await B.screenshot({ path: `${OUT}/sungnuoc-over-phone.png`, fullPage: true })
  await A.click('text=Về phòng chờ, chơi ván mới')
  const t0 = Date.now()
  await B.waitForFunction(() => window.__ccnGRoom?.status === 'lobby', null, { timeout: 5000 })
  assert(true, `nước: về phòng chờ (${Date.now() - t0} ms)`)
  for (const P of [A, B, C]) await P.context().close()
}

async function playWaterDrop() {
  log('== Bắn Súng Nước: 8 ghế chia đội, mở lại trang, chủ phòng rời đi ==')
  const { A, others } = await setup('/ban-sung-nuoc', 2, 1)
  const B = others[0]
  for (let i = 2; i < 8; i++) { await A.locator(`.gh-seat >> nth=${i} >> text=Thêm máy`).click(); await sleep(300) }
  await A.selectOption('.gh-opts select >> nth=0', 'team')
  await A.selectOption('.gh-opts select >> nth=1', '2')
  await A.click('.sn-maps >> text=Chợ Quê')
  await sleep(400)
  assert((await A.textContent('.gh-seat >> nth=1')).includes('Đội Xanh'), 'nước: phòng chờ ghi rõ đội')
  await A.screenshot({ path: `${OUT}/sungnuoc-team-lobby.png` })
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await waterUntil(B, (b) => b.t > 9000, 'vào trận')
  await A.screenshot({ path: `${OUT}/sungnuoc-team.png` })
  await B.screenshot({ path: `${OUT}/sungnuoc-team-phone.png` })
  const before = await waterNow(B)
  await B.reload()
  const back = await waterUntil(B, (b) => b.t > before.t + 500 && b.evs.length >= before.evs.length, 'B mở lại trang', 20000)
  assert(back.rid === before.rid && (back.world.downs[1] !== before.world.downs[1] || near(back.pos[1], before.pos[1], 1.2)), 'nước: mở lại trang vẫn vào đúng trận, đúng chỗ')
  await A.context().close()
  const n = (await waterNow(B)).evs.length
  await waterUntil(B, (b) => b.evs.length > n + 6, 'B chơi hộ các máy', 40000)
  assert(true, 'nước: chủ phòng rời đi, máy vẫn chơi tiếp')
  const end = Date.now() + 130_000
  while (Date.now() < end && (await groom(B)).status !== 'over') await sleep(300)
  const r = await groom(B)
  assert(r.status === 'over', 'nước: chủ phòng rời đi, trận vẫn chốt ' + JSON.stringify(r.g.score))
  await sleep(600)
  await B.screenshot({ path: `${OUT}/sungnuoc-team-over-phone.png`, fullPage: true })
  await B.context().close()
}

/** Năm Mười: hai người chơi thật (máy tính, điện thoại cảm ứng) thay nhau đi tìm; rồi 8 ghế có máy, mở lại trang, chủ phòng rời đi */
const hideNow = (P) => P.evaluate(() => window.__ccnHide?.())
async function hideUntil(P, f, m, ms = 15000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const b = await hideNow(P); if (b && f(b)) return b; await sleep(50) }
  throw new Error('SAI: chờ ' + m)
}
async function playHide() {
  log('== Năm Mười: 2 người ==')
  const { Paths, makeMap } = await import('../src/games/nammuoi/map.ts')
  const { A, others } = await setup('/nam-muoi', 2, -1, 1)
  const B = others[0] // điện thoại nhỏ cảm ứng
  await A.selectOption('.gh-opts select >> nth=0', '2')
  await sleep(500)
  await A.screenshot({ path: `${OUT}/nammuoi-lobby.png` })
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await hideUntil(A, (b) => b.t > -2500, 'chuẩn bị')
  await A.screenshot({ path: `${OUT}/nammuoi-ready.png` })
  await A.focus('.chat-form input') // đang gõ chat lúc vào giờ chơi thì phím vẫn chạy được
  let b = await hideUntil(A, (b) => b.t > 200, 'vào trận')
  assert(b.rid.startsWith('v2'), 'trốn: cả hai trang đều mới thì chơi trên bản đồ mới')
  const small = await B.evaluate(() => [document.documentElement.scrollWidth <= innerWidth + 1, ...['.nm-pad', '.nm-act', '.nm-dash', '.nm-field canvas'].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [q, Math.round(r.top), Math.round(r.bottom)] })])
  assert(small[0] && small.slice(1).every((r) => r[1] >= 0 && r[2] <= 640), 'trốn: khung hình và nút nằm trọn trong điện thoại 360×640 ' + JSON.stringify(small.slice(1)))
  const cdp = await B.context().newCDPSession(B)
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts })
  const box = await B.locator('.nm-pad').boundingBox()
  const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2]
  let held = []
  let down = false
  const steer = async (i, d) => {
    const n = d ? Math.hypot(d.x, d.y) : 1
    const [x, y] = d ? [d.x / n, d.y / n] : [0, 0]
    if (i === 0) {
      const want = [x > 0.38 && 'ArrowRight', x < -0.38 && 'ArrowLeft', y > 0.38 && 'ArrowDown', y < -0.38 && 'ArrowUp'].filter(Boolean)
      for (const k of held) if (!want.includes(k)) await A.keyboard.up(k)
      for (const k of want) if (!held.includes(k)) await A.keyboard.down(k)
      held = want
    } else if (d) {
      if (!down) await touch('touchStart', [{ x: cx, y: cy, id: 1 }])
      down = true
      await touch('touchMove', [{ x: cx + x * 45, y: cy + y * 45, id: 1 }])
    } else if (down) { down = false; await touch('touchEnd', []) }
  }
  const act = async (i) => { if (i === 0) await A.keyboard.press('Space'); else await B.locator('.nm-act').tap() }
  /** Đi bằng phím hoặc cần gạt thật tới gần p */
  const go = async (i, map, p, near, stop = () => false, ms = 20000) => {
    const paths = new Paths(map)
    const end = Date.now() + ms
    while (Date.now() < end) {
      const x = await hideNow([A, B][i])
      const q = x.pos[i]
      if (Math.hypot(q.x - p.x, q.y - p.y) < near || stop(x)) { await steer(i, null); return x }
      await steer(i, paths.step(q, p))
      await sleep(30)
    }
    throw new Error('SAI: không đi tới được chỗ ' + JSON.stringify(p))
  }
  for (const round of [0, 1]) {
    b = await hideUntil(A, (x) => x.world.k === round && x.stage === 'count', 'đếm lượt ' + round, 100000)
    const map = makeMap(b.rid, round)
    const front = { x: map.post.x, y: map.post.y + 2 }
    const S = b.world.seeker
    const T = 1 - S
    const [seek, hide] = S === 0 ? [A, B] : [B, A]
    assert(JSON.stringify(map.props) === JSON.stringify(b.props), 'trốn: xóm sinh ra giống nhau')
    await seek.locator('.nm-dark').waitFor({ timeout: 2000 })
    assert(!(await hide.locator('.nm-dark').count()), `trốn: lượt ${round + 1}, chỉ người tìm bị che mắt`)
    await seek.screenshot({ path: `${OUT}/nammuoi-count-${S ? 'phone' : 'pc'}.png` })
    const paths = new Paths(map)
    const spot = [...map.props].map((p) => ({ x: p.x, y: p.y + 0.6 })).filter((p) => Math.hypot(p.x - map.post.x, p.y - map.post.y) > 4 && paths.far(front, p) > 5).sort((p, q) => paths.far(front, p) - paths.far(front, q))[0]
    await go(T, map, spot, 0.35)
    await act(T)
    if (T === 0) await A.keyboard.press('3'); else await B.locator('.nm-pick button >> nth=2').tap()
    b = await hideUntil(seek, (x) => x.form[T] === 3, 'máy kia thấy dáng giả', 4000)
    assert(near(b.pos[T], (await hideNow(hide)).pos[T], 0.3), 'trốn: hai máy thấy cùng một chỗ trốn')
    await hide.screenshot({ path: `${OUT}/nammuoi-hidden-${T ? 'phone' : 'pc'}.png` })
    await hideUntil(seek, (x) => x.stage === 'seek', 'mở mắt', 15000)
    await sleep(300)
    await seek.screenshot({ path: `${OUT}/nammuoi-open-${S ? 'phone' : 'pc'}.png` })
    const at = (await hideNow(seek)).pos[T]
    b = await go(S, map, at, 1.1)
    await sleep(200)
    await seek.screenshot({ path: `${OUT}/nammuoi-seek-${S ? 'phone' : 'pc'}.png` })
    // người tìm đứng sát mà vẫn trêu, rồi thả cảm xúc: máy kia thấy cả hai
    if (T === 0) await A.keyboard.press('ShiftLeft'); else await B.locator('.nm-dash').tap()
    b = await hideUntil(seek, (x) => x.world.taunts[T] === 1, 'tin trêu tới máy người tìm', 4000)
    await seek.screenshot({ path: `${OUT}/nammuoi-taunt-${S ? 'phone' : 'pc'}.png` })
    if (T === 0) await A.locator('.nm-emotes button >> nth=3').click()
    else { await B.locator('.nm-smile').tap(); await B.screenshot({ path: `${OUT}/nammuoi-emotes-phone.png` }); await B.locator('.nm-emotes button >> nth=3').tap() }
    await seek.locator('.nm-mote', { hasText: '😜' }).waitFor({ timeout: 4000 })
    assert(true, `trốn: trêu và thả cảm xúc bằng ${T ? 'điện thoại' : 'máy tính'}, máy kia thấy ngay`)
    // chỉ tới khi trúng: lần chỉ nhầm thì đứng ngẩn rồi chỉ món khác
    for (let n = 0; n < 6 && b.world.status[T] === 'hide'; n++) {
      if (S === 0 && n % 2 === 0) {
        const c = await A.locator('.nm-field canvas').boundingBox()
        const q = b.pos[0]
        const view = [Math.min(10, Math.max(0, q.x - 7)), Math.min(6, Math.max(0, q.y - 6.4))]
        await A.mouse.click(c.x + ((at.x - view[0]) / 14) * c.width, c.y + ((at.y - view[1]) / 12) * c.height)
      } else await act(S)
      await sleep(500)
      b = await hideNow(seek)
      if (b.world.stun > b.t) await sleep(b.world.stun - b.t + 100)
      b = await hideNow(seek)
    }
    assert(b.world.status[T] === 'seen', `trốn: chỉ trúng mặt (${S ? 'điện thoại' : 'máy tính'}), chỉ nhầm ${b.world.checked.length} lần`)
    await hideUntil(hide, (x) => x.form[T] === 0 && x.world.status[T] === 'seen', 'người trốn hiện hình')
    await hide.screenshot({ path: `${OUT}/nammuoi-seen-${T ? 'phone' : 'pc'}.png` })
    const done = (x) => x.world.k > round || x.world.over < 1e9
    // lượt đầu người trốn chạy về trước, lượt sau người tìm chạy về trước
    await go(round ? S : T, map, { x: map.post.x, y: map.post.y + 0.9 }, 0.2, done)
    b = await hideUntil(A, done, 'xong lượt')
    assert(b.world.fx.some((f) => f.k === round && f.type === (round ? 'caught' : 'safe')), round ? 'trốn: người tìm về gốc trước, bắt được' : 'trốn: người trốn về gốc trước, thoát')
    if (!round) { await sleep(700); await A.screenshot({ path: `${OUT}/nammuoi-break.png` }) }
  }
  const end = Date.now() + 15000
  while (Date.now() < end && (await groom(A)).status !== 'over') await sleep(200)
  await sleep(800)
  const all = await Promise.all([A, B].map(groom))
  assert(all[0].status === 'over' && JSON.stringify(all[0].g) === JSON.stringify(all[1].g), 'trốn: hết lượt thì chốt, hai máy cùng điểm ' + JSON.stringify(all[0].g.score))
  assert(all[0].g.score.reduce((p, q) => p + q, 0) === 8, 'trốn: về gốc 3 điểm, bắt 1 điểm và thưởng 2 điểm, trêu 1 điểm mỗi lần')
  await A.screenshot({ path: `${OUT}/nammuoi-over.png` })
  await B.screenshot({ path: `${OUT}/nammuoi-over-phone.png`, fullPage: true })
  await A.click('text=Về phòng chờ, chơi ván mới')
  await sleep(800)
  assert((await groom(B)).status === 'lobby', 'trốn: về phòng chờ')
  for (const P of [A, B]) await P.context().close()
}

async function playHideDrop() {
  log('== Năm Mười: 8 ghế, mở lại trang, chủ phòng rời đi ==')
  const { A, others } = await setup('/nam-muoi', 2, 1)
  const B = others[0]
  for (let i = 2; i < 8; i++) { await A.locator(`.gh-seat >> nth=${i} >> text=Thêm máy`).click(); await sleep(300) }
  await A.selectOption('.gh-opts select >> nth=0', '2')
  await sleep(300)
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await hideUntil(B, (b) => b.stage === 'count' && b.t > b.world.start + 9000, 'gần đếm xong')
  await A.screenshot({ path: `${OUT}/nammuoi-eight.png` })
  await B.screenshot({ path: `${OUT}/nammuoi-eight-phone.png` })
  assert(Object.values((await hideNow(B)).form).filter(Boolean).length > 1, 'trốn: các máy đã giả dạng')
  await hideUntil(B, (b) => b.stage === 'seek' && b.evs.length > 0, 'bắt đầu tìm', 70000)
  const [p, q] = await Promise.all([hideNow(A), hideNow(B)])
  assert([2, 3, 4, 5, 6, 7].every((i) => p.world.k !== q.world.k || near(p.pos[i], q.pos[i], 1.5)), 'trốn: hai máy thấy mọi người cùng chỗ')
  await A.screenshot({ path: `${OUT}/nammuoi-eight-seek.png` })
  await B.reload()
  const back = await hideUntil(B, (b) => b.evs.length >= q.evs.length, 'B mở lại trang', 20000)
  assert(back.rid === q.rid && (back.world.k !== q.world.k || back.world.status[1] !== q.world.status[1] || near(back.pos[1], q.pos[1], 0.6)), 'trốn: mở lại trang vẫn ở đúng trận, đúng chỗ')
  await A.context().close()
  const n = (await hideNow(B)).evs.length
  await hideUntil(B, (b) => b.evs.length > n + 1 || b.world.k > 0, 'B chơi hộ các máy', 60000)
  const shots = new Set()
  const end = Date.now() + 200_000
  while (Date.now() < end && (await groom(B)).status !== 'over') {
    const x = await hideNow(B)
    if (x?.stage === 'break' && x.t > x.world.start - 5000 && !shots.has('break')) { shots.add('break'); await B.screenshot({ path: `${OUT}/nammuoi-eight-break.png` }) }
    for (const type of ['tomato', 'saved', 'taunt']) if (!shots.has(type) && x?.world.fx.some((f) => f.type === type && f.k === x.world.k && x.t - f.t < 900)) { shots.add(type); await B.screenshot({ path: `${OUT}/nammuoi-${type}.png` }) }
    await sleep(250)
  }
  log('  chụp được', [...shots].join())
  const r = await groom(B)
  assert(r.status === 'over', 'trốn: chủ phòng rời đi, trận vẫn chốt ' + JSON.stringify(r.g.score))
  await B.context().close()
}

/** Đoán Bài Hát: gõ đàn bằng phím và cảm ứng, tiếng tới máy kia, xếp emoji, đoán, chọn nhanh, có máy chơi cùng */
async function playSongsListen() {
  log('== Đoán Bài Hát: nghe và đoán ==')
  const { A, others } = await setup('/doan-nhac', 2, -1, 1)
  const B = others[0]
  // iPhone: người nghe chỉ chạm vào trang, không bấm nút tiếng nào
  for (const P of [A, B]) await P.evaluate(() => {
    const start = OscillatorNode.prototype.start
    window.__notes = 0
    OscillatorNode.prototype.start = function (t) { if (this.context.state === 'running') window.__notes++; return start.call(this, t) }
  })
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await A.waitForSelector('.dn-notes span')
  await B.waitForSelector('.dn-notes span')
  await B.locator('.dn-round').tap()
  await sleep(3500)
  assert((await A.evaluate(() => window.__notes)) > 0, 'nghe và đoán: máy chủ phòng tự có tiếng')
  assert((await B.evaluate(() => window.__notes)) > 0, 'nghe và đoán: người nghe chạm vào đâu cũng mở tiếng')
  assert(!(await A.locator('.dn-keys').count()), 'nghe và đoán: không ai phải gõ đàn')
  const [x, y] = await Promise.all([A, B].map((P) => P.locator('.dn-side input').isEnabled()))
  assert(x && y, 'nghe và đoán: cả hai đều đoán được')
  assert(await B.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nghe và đoán: vừa điện thoại nhỏ')
  await A.screenshot({ path: `${OUT}/doannhac-auto.png` })
  await B.screenshot({ path: `${OUT}/doannhac-auto-phone.png` })
  await A.getByRole('button', { name: /Bỏ qua lượt này/ }).click()
  await A.getByRole('button', { name: /Sang lượt tiếp/ }).click()
  await B.waitForSelector('.dn-round:has-text("2/10")')
  assert(true, 'nghe và đoán: sang bài 2')
  await A.context().close(); await B.context().close()
}

async function playSongsHost() {
  log('== Đoán Bài Hát: quản trò mở nhạc ==')
  const { A, others } = await setup('/doan-nhac', 2, -1, 1)
  const B = others[0]
  await A.selectOption('.gh-opts select >> nth=0', '1')
  await A.selectOption('.gh-opts select >> nth=2', 'host')
  await sleep(300)
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  const until = async (f, m, ms = 20000) => {
    const end = Date.now() + ms
    while (Date.now() < end) { const s = (await groom(A)).g; if (s && f(s)) return s; await sleep(150) }
    throw new Error('SAI: chờ ' + m)
  }
  const small = (P, m) => P.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1).then((x) => assert(x, m))
  await A.waitForSelector('.dn-host input')
  assert(await A.getByRole('button', { name: '▶ Bắt đầu' }).isDisabled(), 'quản trò: chưa có tên bài thì chưa bắt đầu được')
  await A.getByRole('button', { name: /Gợi ý/ }).click()
  assert((await A.inputValue('.dn-host input')).length > 1, 'quản trò: nút gợi ý điền tên bài')
  await A.fill('.dn-host input', 'Trời Xanh (Remix)')
  await A.screenshot({ path: `${OUT}/doannhac-host-choose.png` })
  await A.press('.dn-host input', 'Enter')
  await until((x) => x.phase === 'play', 'quản trò bắt đầu')
  await A.locator('.dn-grid button >> nth=3').click()
  await B.waitForSelector('.dn-clue span')
  await B.fill('.dn-side input', 'blue sky')
  await B.press('.dn-side input', 'Enter')
  await A.waitForSelector('.dn-judge button')
  await sleep(500)
  await A.screenshot({ path: `${OUT}/doannhac-host-play.png` })
  await B.screenshot({ path: `${OUT}/doannhac-host-listen-phone.png` })
  await small(B, 'quản trò: màn nghe vừa điện thoại nhỏ')
  assert(!(await B.textContent('.dn')).includes('Remix'), 'quản trò: người đoán không thấy tên bài')
  await A.locator('.dn-judge button').click()
  await until((x) => x.got[1] > 0, 'chấm tay')
  await A.waitForSelector('.dn-reveal h2')
  assert((await A.textContent('.dn-reveal h2')) === 'Trời Xanh (Remix)', 'quản trò: chấm tay xong thì công bố')
  await A.getByRole('button', { name: /Sang lượt tiếp/ }).click()
  await B.waitForSelector('.dn-host input')
  await sleep(500)
  await B.screenshot({ path: `${OUT}/doannhac-host-choose-phone.png`, fullPage: true })
  await small(B, 'quản trò: màn chọn bài vừa điện thoại nhỏ')
  await B.fill('.dn-host input', 'Mưa Đêm')
  await B.press('.dn-host input', 'Enter')
  await until((x) => x.phase === 'play' && x.performer === 1, 'quản trò trên điện thoại')
  await A.fill('.dn-side input', 'mua dem')
  await A.press('.dn-side input', 'Enter')
  await until((x) => x.got[0] > 0, 'đoán đúng tên quản trò nhập')
  assert(true, 'quản trò: máy tự chấm đúng, không cần dấu')
  await A.context().close(); await B.context().close()
}

async function playSongs() {
  log('== Đoán Bài Hát ==')
  const { A, others } = await setup('/doan-nhac', 2, -1, 1)
  const B = others[0]
  // đo độ lớn âm thanh thật sự phát ra loa
  for (const P of [A, B]) await P.evaluate(() => {
    const conn = AudioNode.prototype.connect
    window.__peak = 0
    AudioNode.prototype.connect = function (to, ...r) {
      if (to instanceof AudioDestinationNode) {
        const an = this.context.createAnalyser()
        conn.call(this, an)
        const buf = new Float32Array(an.fftSize)
        setInterval(() => { an.getFloatTimeDomainData(buf); for (const x of buf) window.__peak = Math.max(window.__peak, Math.abs(x)) }, 20)
      }
      return conn.call(this, to, ...r)
    }
  })
  await A.locator('.gh-seat >> nth=2 >> text=Thêm máy').click()
  await sleep(400)
  await B.locator('text=Thử tiếng').tap()
  await sleep(700)
  assert(await B.evaluate(() => window.__peak > 0.05), 'nhạc: thử tiếng ngay lần chạm đầu ở phòng chờ')
  await B.waitForSelector('.dn-check small')
  await B.screenshot({ path: `${OUT}/doannhac-check-phone.png`, fullPage: true })
  await sleep(600)
  await B.evaluate(() => { window.__peak = 0 })
  await A.selectOption('.gh-opts select >> nth=0', '2')
  await A.selectOption('.gh-opts select >> nth=1', '45')
  assert((await A.inputValue('.gh-opts select >> nth=2')) === 'listen', 'nhạc: mặc định game tự phát nhạc')
  await A.selectOption('.gh-opts select >> nth=2', 'mix')
  await A.screenshot({ path: `${OUT}/doannhac-lobby.png` })
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  const g = async () => (await groom(A)).g
  const until = async (f, m, ms = 20000) => {
    const end = Date.now() + ms
    while (Date.now() < end) { const s = await g(); if (s && f(s)) return s; await sleep(150) }
    throw new Error('SAI: chờ ' + m)
  }
  const small = (P, m) => P.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1).then((x) => assert(x, m))
  // --- lượt 1: An gõ đàn bằng bàn phím
  await until((s) => s.phase === 'choose' && s.performer === 0, 'An chọn bài')
  await sleep(700)
  await A.screenshot({ path: `${OUT}/doannhac-choose.png` })
  await B.screenshot({ path: `${OUT}/doannhac-wait-phone.png` })
  await A.locator('.dn-opt.dn-tune >> nth=0 >> text=Nghe thử').click()
  await sleep(1200)
  assert(await A.evaluate(() => window.__peak > 0.05), 'nhạc: nghe thử phát ra tiếng')
  assert(await B.evaluate(() => window.__peak === 0), 'nhạc: nghe thử không lọt sang máy khác')
  await A.locator('.dn-opt.dn-tune >> nth=0 >> text=Chọn bài này').click()
  let s = await until((x) => x.phase === 'play', 'bắt đầu diễn')
  await A.waitForSelector('.dn-keys')
  for (let i = 0; i < 14; i++) { await A.keyboard.press('asdfgh'[i % 6]); await sleep(230) }
  await A.locator('.dn-voices >> text=Mèo').click()
  for (let i = 0; i < 4; i++) { await A.locator('.dn-keys button').nth(i).click(); await sleep(230) }
  await sleep(1300)
  await A.screenshot({ path: `${OUT}/doannhac-play.png` })
  await B.screenshot({ path: `${OUT}/doannhac-listen-phone.png` })
  assert((await A.locator('.dn-notes span').count()) === 12 && (await B.locator('.dn-notes span').count()) === 12, 'nhạc: máy kia thấy đủ nốt')
  const seq = (P) => P.evaluate(() => [...document.querySelectorAll('.dn-notes span')].map((x) => x.style.top + x.textContent).join())
  assert((await seq(A)) === (await seq(B)), 'nhạc: hai máy cùng giai điệu, cùng tiếng đàn')
  assert(await B.evaluate(() => window.__peak > 0.05), 'nhạc: điện thoại phát ra tiếng đàn của người kia')
  await small(B, 'nhạc: màn nghe không tràn ngang trên điện thoại nhỏ')
  const titleOf = async (id) => (await A.textContent('.dn-song')) || id
  const title = await titleOf(s.song)
  await B.fill('.dn-side input', 'sai bét')
  await B.press('.dn-side input', 'Enter')
  await until((x) => x.feed.some((f) => f.text === 'sai bét'), 'đoán sai hiện cho cả phòng')
  await B.fill('.dn-side input', title)
  await B.press('.dn-side input', 'Enter')
  s = await until((x) => x.got[1] > 0, 'đoán đúng')
  assert(s.scores[1] > 25 && s.scores[0] >= 20, `nhạc: đoán đúng "${title}", cả hai có điểm`)
  // chờ máy đoán hoặc hết giờ
  await until((x) => x.phase === 'reveal', 'công bố', 50000)
  await sleep(700)
  assert((await A.locator('.dn-main').boundingBox()).width > 700, 'nhạc: màn công bố giữ nguyên bố cục')
  await A.screenshot({ path: `${OUT}/doannhac-reveal.png` })
  // --- lượt 2: Bình dùng điện thoại, xếp emoji nếu có, không thì chạm phím đàn
  await until((x) => x.phase === 'choose' && x.performer === 1, 'Bình chọn bài', 15000)
  await sleep(600)
  await B.screenshot({ path: `${OUT}/doannhac-choose-phone.png` })
  await small(B, 'nhạc: màn chọn bài không tràn ngang')
  await B.locator('.dn-opt.dn-emoji >> nth=0 >> text=Chọn bài này').tap()
  await B.waitForSelector('.dn-emo')
  await B.locator('.dn-piano').scrollIntoViewIfNeeded()
  for (const n of ['Đô', 'Mi', 'Sol', 'Fa thăng']) { await B.locator(`.dn-piano [aria-label="Nốt ${n}"]`).first().tap(); await sleep(150) }
  await sleep(1400)
  assert((await A.locator('.dn-notes span').count()) === 4 && (await seq(A)).split('♪').length === 5, 'nhạc: đàn tự do trên điện thoại tới máy kia, cả phím đen')
  await B.screenshot({ path: `${OUT}/doannhac-piano-phone.png` })
  await B.locator('.dn-voices >> text=Trống').tap()
  for (let i = 0; i < 6; i++) { await B.locator('.dn-drums button').nth(i).tap(); await sleep(150) }
  await sleep(1400)
  assert((await A.locator('.dn-notes span').count()) === 10, 'nhạc: 6 tiếng trống tới máy kia')
  await B.locator('.dn-sug button >> nth=0').tap()
  await B.locator('.dn-sug button >> nth=1').tap()
  await B.locator('.dn-grid button >> nth=3').tap()
  await until((x) => Object.values(x.clue || {}).length === 3, 'emoji tới phòng')
  await sleep(500)
  assert((await A.locator('.dn-clue span').count()) === 3, 'nhạc: người đoán thấy 3 hình')
  await B.screenshot({ path: `${OUT}/doannhac-emoji-phone.png`, fullPage: true })
  await A.screenshot({ path: `${OUT}/doannhac-emoji.png` })
  // chọn nhanh
  await A.waitForSelector('.dn-choices button', { timeout: 40000 })
  await A.screenshot({ path: `${OUT}/doannhac-pick.png` })
  s = await g()
  if (s.phase === 'play') {
    await A.locator('.dn-choices button').nth(Object.values(s.choices).indexOf(s.song)).click()
    await until((x) => x.got[0] === 25, 'chọn nhanh đúng')
    assert(true, 'nhạc: chọn nhanh đúng được 25 điểm')
  }
  // --- lượt 3: máy làm nhạc công, tự đàn hoặc tự xếp hình
  await until((x) => x.phase === 'play' && x.performer === 2, 'máy diễn', 40000)
  await sleep(4500)
  assert((await A.locator('.dn-notes span, .dn-clue span').count()) >= 2, 'nhạc: máy tự diễn được')
  await A.screenshot({ path: `${OUT}/doannhac-bot.png` })
  await A.getByRole('button', { name: /Bỏ qua lượt này/ }).click()
  await until((x) => x.phase === 'reveal', 'bỏ qua')
  await A.getByRole('button', { name: /Sang lượt tiếp/ }).click()
  // --- vòng 2: điện thoại chạm phím đàn; mở lại trang giữa lượt vẫn chơi tiếp
  await until((x) => x.phase === 'choose' && x.performer === 0 && x.round === 2, 'vòng 2')
  await A.getByRole('button', { name: /Bỏ qua lượt này/ }).click()
  await until((x) => x.phase === 'reveal', 'bỏ qua')
  await A.getByRole('button', { name: /Sang lượt tiếp/ }).click()
  await until((x) => x.phase === 'choose' && x.performer === 1, 'Bình lượt 2')
  if (await B.locator('.dn-opt.dn-tune').count()) {
    await B.locator('.dn-opt.dn-tune >> nth=0 >> text=Chọn bài này').tap()
    await B.waitForSelector('.dn-keys')
    const kb = await B.locator('.dn-keys').boundingBox()
    assert(kb.y >= 0 && kb.y + kb.height <= 640, 'nhạc: phím đàn nằm trọn trong màn hình điện thoại nhỏ')
    for (let i = 0; i < 9; i++) { await B.locator('.dn-keys button').nth(i % 6).tap(); await sleep(150) }
    await sleep(1400)
    assert((await A.locator('.dn-notes span').count()) === 9, 'nhạc: chạm phím đàn trên điện thoại, mỗi chạm đúng một nốt')
    await B.screenshot({ path: `${OUT}/doannhac-play-phone.png` })
    const before = await seq(B)
    await B.reload()
    await B.waitForSelector('.dn-keys', { timeout: 15000 })
    await sleep(800)
    assert((await seq(B)) === before, 'nhạc: mở lại trang giữa lượt vẫn giữ các nốt đã đàn')
  }
  const end = Date.now() + 3 * 60000
  let r
  while (Date.now() < end) {
    r = await groom(A)
    if (r.status === 'over') break
    const b = A.getByRole('button', { name: /Bỏ qua lượt này|Sang lượt tiếp/ })
    if (await b.count()) await b.click({ timeout: 1000 }).catch(() => {})
    await sleep(500)
  }
  assert(r.status === 'over', 'nhạc: hết ván')
  await sleep(1200)
  assert(JSON.stringify((await groom(A)).g) === JSON.stringify((await groom(B)).g), 'nhạc: hai máy cùng kết quả')
  await A.screenshot({ path: `${OUT}/doannhac-over.png` })
  await A.context().close(); await B.context().close()
}

/** Gián điệp: 4 người + máy; xem từ, viết gợi ý, giăng dây, ném đồ, nhắn, bỏ phiếu, gián điệp đoán */
async function playSpy(bots) {
  const label = `giandiep-${4 + bots}`
  log(`== ${label} ==`)
  const { A, others } = await setup('/gian-diep', 4, 1, 2)
  const pages = [A, ...others]
  const [, B, C] = pages
  for (let k = 0; k < bots; k++) {
    await A.locator(`.gh-seat >> nth=${4 + k} >> text=Thêm máy`).click()
    await sleep(400)
  }
  await A.selectOption('.gh-opts select >> nth=2', '30')
  await A.selectOption('.gh-opts select >> nth=3', '30')
  await sleep(500)
  await A.screenshot({ path: `${OUT}/${label}-lobby.png` })
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  const g = async () => (await groom(A)).g
  const until = async (f, m, ms = 40000) => {
    const end = Date.now() + ms
    while (Date.now() < end) { const s = await g(); if (s && f(s)) return s; await sleep(150) }
    throw new Error('SAI: chờ ' + m)
  }
  const fits = (P, m) => P.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1).then((x) => assert(x, `${label}: ${m} không tràn ngang`))
  let s = await until((x) => x.phase === 'word', 'nhận từ')
  const spies = Object.values(s.spies)
  assert(spies.length === (4 + bots >= 7 ? 2 : 1), `${label}: đúng số gián điệp`)
  await Promise.all(pages.map((P) => P.locator('.gd-card').click()))
  await sleep(800)
  await A.screenshot({ path: `${OUT}/${label}-word.png` })
  await C.screenshot({ path: `${OUT}/${label}-word-small.png` })
  for (let i = 0; i < 4; i++) {
    const card = await pages[i].textContent('.gd-front b')
    const k = spies.includes(i) ? 1 : 0
    const all = await pages[i].evaluate(() => document.body.innerText)
    assert(card === s.words[k] && !all.includes(s.words[1 - k]), `${label}: người ${i + 1} chỉ thấy từ của mình`)
  }
  await Promise.all(pages.map((P) => P.getByRole('button', { name: 'Đã nhớ từ' }).click()))
  s = await until((x) => x.phase === 'clue', 'viết gợi ý')
  await A.fill('.gd-panel input', 'nó là ' + s.words[spies.includes(0) ? 1 : 0])
  assert(await A.getByRole('button', { name: 'Ghim lên' }).isDisabled(), `${label}: chặn nhắc thẳng từ`)
  await A.fill('.gd-panel input', 'ai cũng từng thử')
  await A.press('.gd-panel input', 'Enter')
  await until((x) => x.draft[0], 'gợi ý của An')
  await sleep(500)
  assert(!(await B.textContent('.gd-cork')).includes('ai cũng từng thử'), `${label}: gợi ý còn giấu`)
  // chưa có việc chính thì chạm ảnh là ném đồ
  await A.locator('.gd-tools button').first().click()
  await A.locator('[data-seat="1"] button').click()
  await B.waitForSelector('.gd-fly', { timeout: 4000, state: 'attached' })
  assert(true, `${label}: ném cà chua bay sang máy kia`)
  await A.screenshot({ path: `${OUT}/${label}-clue.png` })
  await B.screenshot({ path: `${OUT}/${label}-clue-phone.png` })
  const lines = ['', 'mình hay gặp cuối tuần', 'nhớ hồi còn nhỏ', 'tuỳ người thích']
  await pages[1].fill('.gd-panel input', lines[1]); await pages[1].press('.gd-panel input', 'Enter')
  await pages[2].fill('.gd-panel input', lines[2]); await pages[2].press('.gd-panel input', 'Enter')
  await pages[3].fill('.gd-panel input', lines[3]) // không bấm gửi: sắp hết giờ thì tự gửi
  s = await until((x) => x.phase === 'talk', 'mở gợi ý')
  const clues = Object.values(s.clues)
  assert(clues.find((c) => c.seat === 3).text === lines[3], `${label}: hết giờ tự gửi chữ đang gõ`)
  assert(clues.slice(4).every((c) => c.text), `${label}: máy cũng viết gợi ý`)
  await B.waitForFunction(() => document.querySelector('.gd-cork').textContent.includes('ai cũng từng thử'))
  const target = spies[0]
  const t2 = [0, 1, 2, 3].find((x) => x !== target)
  for (let i = 0; i < 4; i++) await pages[i].locator(`[data-seat="${i === target ? t2 : target}"] button`).click()
  await until((x) => [0, 1, 2, 3].every((i) => x.sus[i] >= 0), 'dây nghi ngờ')
  await C.locator('.gd-say input').fill('Ai đó lạ lạ nha')
  await C.locator('.gd-say input').press('Enter')
  await A.waitForSelector('.gd-said')
  assert((await A.locator('.gd-strings g').count()) >= 4, `${label}: thấy dây nghi ngờ của cả phòng`)
  await A.fill('.chat-form input', 'từ mình là ' + s.words[spies.includes(0) ? 1 : 0])
  await A.press('.chat-form input', 'Enter')
  await A.waitForSelector('.chat-err')
  assert(true, `${label}: chặn nhắn từ bí mật ra khung trò chuyện`)
  await A.fill('.chat-form input', '')
  await A.screenshot({ path: `${OUT}/${label}-talk.png`, fullPage: true })
  await B.screenshot({ path: `${OUT}/${label}-talk-phone.png`, fullPage: true })
  await C.screenshot({ path: `${OUT}/${label}-talk-small.png`, fullPage: true })
  await fits(C, 'màn bàn bạc điện thoại nhỏ')
  s = await until((x) => x.phase === 'vote', 'bỏ phiếu')
  await A.waitForSelector('.gd-vote')
  for (let i = 1; i < 4; i++) await pages[i].locator(`[data-seat="${i === target ? t2 : target}"] button`).click()
  await sleep(400)
  assert((await A.locator('.gd-strings g').count()) === 0, `${label}: phiếu kín, người khác không thấy`)
  await B.screenshot({ path: `${OUT}/${label}-vote-phone.png` })
  await A.locator(`[data-seat="${0 === target ? t2 : target}"] button`).click()
  s = await until((x) => x.phase === 'reveal', 'mở phiếu')
  await sleep(1300)
  await A.screenshot({ path: `${OUT}/${label}-reveal.png` })
  await B.screenshot({ path: `${OUT}/${label}-reveal-phone.png` })
  // máy bầu theo ý riêng nên có thể hoà hoặc loại nhầm; đường loại đúng thì thử luôn lượt đoán
  if (s.out === target) {
    s = await until((x) => x.phase === 'guess' || x.phase === 'over', 'đoán từ')
    if (target < 4) {
      const S = pages[target]
      await S.waitForSelector('.gd-guess input')
      await S.screenshot({ path: `${OUT}/${label}-guess.png` })
      await S.fill('.gd-guess .gd-panel input', s.words[0])
      await S.press('.gd-guess .gd-panel input', 'Enter')
      s = await until((x) => x.phase === 'over', 'đoán trúng')
      assert(s.winner === 'spy' && s.how === 'guess', `${label}: gián điệp đoán trúng thì lật kèo`)
    }
  } else log('  (vòng 1 không loại gián điệp, bỏ qua lượt đoán)')
  const end = Date.now() + 5 * 60000
  let r
  while (Date.now() < end) {
    r = await groom(A)
    if (r.status === 'over') break
    for (const P of pages) await P.evaluate(() => window.__ccnBotMove()).catch(() => {})
    await sleep(500)
  }
  assert(r.status === 'over', `${label}: hết ván (${r.g.how}, vòng ${r.g.round})`)
  await sleep(1500)
  const all = await Promise.all(pages.map(groom))
  assert(all.every((x) => JSON.stringify(x.g) === JSON.stringify(r.g)), `${label}: mọi máy cùng kết quả`)
  assert((await B.textContent('.gd-words')).includes(r.g.words[1]), `${label}: hết ván mới lộ cả hai từ`)
  await A.screenshot({ path: `${OUT}/${label}-over.png`, fullPage: true })
  await B.screenshot({ path: `${OUT}/${label}-over-phone.png`, fullPage: true })
  await A.click('text=Về phòng chờ, chơi ván mới')
  await A.waitForSelector('.gh-lobby')
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  s = await until((x) => x.phase === 'word' && x.round === 0, 'ván hai')
  assert(s.pair !== r.g.pair, `${label}: ván sau đổi cặp từ`)
  for (const P of pages) await P.context().close()
}

// Cờ Vua: An (chuột) đấu Bình (điện thoại cảm ứng), Chi ngồi xem
async function playChess() {
  log('== Cờ Vua ==')
  const { A, others, code } = await setup('/co-vua', 3, -1, 1)
  const [B, C] = others
  const g = async (p = C) => (await groom(p)).g
  const at = async (p, sq) => {
    // trang có thể đang cuộn xuống dưới: ô ngoài màn hình thì chuột bấm không trúng
    await p.locator(`.cv-sq[data-sq="${sq}"]`).scrollIntoViewIfNeeded()
    const b = await p.locator(`.cv-sq[data-sq="${sq}"]`).boundingBox()
    return [b.x + b.width / 2, b.y + b.height / 2]
  }
  const tap = async (p, sq) => (p === B ? p.touchscreen.tap(...(await at(p, sq))) : p.mouse.click(...(await at(p, sq))))
  const drag = async (p, a, b) => {
    const [x, y] = await at(p, a), [u, v] = await at(p, b)
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move((x + u) / 2, (y + v) / 2, { steps: 4 })
    await p.mouse.move(u, v, { steps: 4 })
    await p.mouse.up()
  }
  const until = async (n) => {
    const end = Date.now() + 6000
    let m = []
    while (Date.now() < end) {
      m = ((await g()).moves || '').split(' ').filter(Boolean)
      if (m.length === n) return m
      await sleep(80)
    }
    throw new Error(`SAI: cờ vua: đợi ${n} nước, đang có ${m.length}: ${m.join(' ')}`)
  }
  let r = await groom(A)
  assert(r.seats.filter(Boolean).length === 3, 'cờ vua: 3 người vào phòng ' + code)
  await A.locator('.gh-seat >> nth=3 >> text=Thêm máy').click()
  await A.selectOption('.gh-opts select >> nth=0', '5+3')
  await A.selectOption('.gh-opts select >> nth=1', 'host')
  await A.screenshot({ path: `${OUT}/covua-lobby.png` })
  const begin = async () => {
    await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
    for (const p of [A, B, C]) await p.waitForSelector('.cv-board', { timeout: 10000 })
    await B.locator('.cv-board').scrollIntoViewIfNeeded()
  }
  await begin()
  assert((await g()).clk[0] === 300000, 'cờ vua: đồng hồ 5 phút')
  await tap(A, 'g1')
  assert((await A.locator('.cv-sq.go').count()) === 2, 'cờ vua: chọn Mã thì sáng đúng 2 ô')
  await A.screenshot({ path: `${OUT}/covua-start.png` })
  await tap(C, 'e2'); await tap(C, 'e4')
  await A.waitForSelector('.cv-stand button.done')
  assert(!(await g()).moves, 'cờ vua: khán đài đoán nước, bàn cờ không đổi')
  await C.click('.cv-cheer button >> nth=1')
  await C.click('.cv-bar[data-side="w"] .cv-face')
  await C.click('.cv-tray button >> nth=0')
  await A.waitForSelector('.cv-toss')
  await sleep(700)
  await C.screenshot({ path: `${OUT}/covua-fan.png` })
  await tap(A, 'e2'); await tap(A, 'e4'); await until(1)
  assert((await g()).pts[2] === 3, 'cờ vua: đoán trúng được 3 điểm')
  await tap(B, 'a7'); await tap(B, 'a6'); await until(2)
  await drag(A, 'e4', 'e5'); await until(3)
  await tap(B, 'd7'); await tap(B, 'd5'); await until(4)
  // Đen đặt trước nước ăn lại
  await tap(B, 'c7'); await tap(B, 'd6')
  assert((await B.locator('.cv-sq.pre').count()) === 2, 'cờ vua: đặt trước nước đi khi chưa tới lượt')
  await drag(A, 'e5', 'd6')
  const m = await until(6)
  assert(m[4] === 'e5d6' && m[5] === 'c7d6', 'cờ vua: bắt tốt qua đường, nước đặt trước tự đi')
  let n = 6
  for (const [w, b] of [['g1f3', 'h7h6'], ['f1e2', 'g7g5'], ['e1g1', 'g5g4'], ['f3d4', 'h6h5'], ['h2h3', 'g4h3'], ['b2b3', 'h3g2']]) {
    await drag(A, w.slice(0, 2), w.slice(2)); await until(++n)
    await tap(B, b.slice(0, 2)); await tap(B, b.slice(2)); await until(++n)
  }
  const sans = await C.locator('.cv-moves button').allTextContents()
  assert(sans.some((x) => x.includes('O-O')), 'cờ vua: nhập thành')
  await A.screenshot({ path: `${OUT}/covua-mid.png` })
  await A.click('text=Hỏi khán đài')
  await C.waitForSelector('text=đang hỏi khán đài')
  await tap(C, 'a2'); await tap(C, 'a3')
  await A.waitForFunction(() => document.querySelectorAll('.cv-arrows line').length === 2, null, { timeout: 6000 })
  await A.screenshot({ path: `${OUT}/covua-help.png` })
  assert(true, 'cờ vua: người và máy ở khán đài hiến kế bằng mũi tên')
  await drag(A, 'a2', 'a3'); await until(++n)
  await tap(B, 'g2'); await tap(B, 'f1')
  await B.waitForSelector('.cv-promo')
  await sleep(400)
  await B.screenshot({ path: `${OUT}/covua-promo-phone.png` })
  await B.tap('.cv-promo button[aria-label="Mã"]')
  assert((await until(++n)).at(-1) === 'g2f1n', 'cờ vua: phong cấp thành Mã')
  // xin hoà bị từ chối, xin đi lại được đồng ý
  await A.click('text=Xin hoà')
  await B.waitForSelector('.cv-ask')
  await B.locator('.cv-ask').scrollIntoViewIfNeeded()
  await B.screenshot({ path: `${OUT}/covua-ask-phone.png` })
  await B.tap('.cv-ask >> text=Từ chối')
  await A.waitForSelector('text=không đồng ý')
  await B.locator('.cv-acts >> text=Đi lại').tap()
  await A.click('.cv-ask >> text=Đồng ý')
  await until(--n)
  assert((await A.locator('.cv-man:not(.dead)').count()) === 28, 'cờ vua: đi lại thì quân bị ăn đứng lại bàn')
  await A.click('.cv-emos button >> nth=5')
  await B.waitForSelector('.cv-emo')
  assert(true, 'cờ vua: thả cảm xúc sang máy khác')
  await A.click('[aria-label="Về đầu ván"]')
  assert((await A.locator('.cv-man').count()) === 32, 'cờ vua: xem lại từ đầu ván')
  await A.click('[aria-label="Về thế hiện tại"]')
  await A.click('text=Đầu hàng')
  await A.click('text=Chắc chưa?')
  await B.waitForSelector('.cv-end >> text=Bạn thắng!')
  r = await groom(C)
  assert(r.g.end === 'resign' && r.g.win === 1 && r.g.pts[2] >= 11, 'cờ vua: đầu hàng, cổ vũ đúng bên được 5 điểm')
  // thắng ở lại: Chi vào thay An
  await C.click('.cv-end >> text=Ván tiếp')
  await A.waitForFunction(() => window.__ccnGRoom.g.round === 2)
  r = await groom(A)
  assert(r.g.white === 2 && r.g.black === 1 && r.g.queue.join() === '3,0', 'cờ vua: người thắng ở lại, khán đài vào thay')
  await tap(C, 'd2'); await tap(C, 'd4'); await until(1)
  await B.locator('.cv-stand').scrollIntoViewIfNeeded()
  await B.screenshot({ path: `${OUT}/covua-stand-phone.png` })
  await C.click('text=Đầu hàng')
  await C.click('text=Chắc chưa?')
  await A.waitForSelector('.cv-end')
  // ván hai: chiếu hết nhanh, có bàn phím
  await A.click('text=Kết thúc buổi chơi')
  await A.waitForSelector('.gh-lobby')
  await begin()
  await A.focus('.cv-board')
  for (const k of ['ArrowRight', 'Enter', 'ArrowUp', 'Enter']) await A.keyboard.press(k)
  assert((await until(1))[0] === 'f2f3', 'cờ vua: đi bằng bàn phím')
  await tap(B, 'e7'); await tap(B, 'e5'); await until(2)
  await tap(A, 'g2'); await tap(A, 'g4'); await until(3)
  await tap(B, 'd8'); await tap(B, 'h4')
  await A.waitForSelector('.cv-end')
  await sleep(700)
  assert((await g()).end === 'mate', 'cờ vua: chiếu hết')
  await A.screenshot({ path: `${OUT}/covua-mate.png` })
  await B.locator('.cv-board').scrollIntoViewIfNeeded()
  await B.screenshot({ path: `${OUT}/covua-mate-phone.png` })
  // ván ba: hết giờ
  await A.click('text=Kết thúc buổi chơi')
  await A.waitForSelector('.gh-lobby')
  await begin()
  await A.evaluate(() => window.__ccnSetClock(2500))
  await C.waitForSelector('.cv-end', { timeout: 9000 })
  assert((await g()).end === 'time' && (await g()).win === 1, 'cờ vua: hết giờ thì thua')
  for (const p of [A, B, C]) await p.context().close()
}
// một người đấu máy tới hết ván; máy đồng ý cho đi lại
async function playChessBot() {
  const { A } = await setup('/co-vua', 1)
  await A.locator('.gh-seat >> nth=1 >> text=Thêm máy').click()
  await A.waitForSelector('text=Mức của máy')
  await A.selectOption('.gh-opts select >> nth=0', '3+2')
  await A.selectOption('.gh-opts select >> nth=2', 'easy')
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await A.waitForSelector('.cv-board')
  const len = async () => ((await groom(A)).g.moves || '').split(' ').filter(Boolean).length
  const end = Date.now() + 7 * 60000
  let undone = false, hurry = false, r
  while (Date.now() < end) {
    r = await groom(A)
    if (r.g.end) break
    // máy nghĩ như người nên ván dài: sau 40 nước vặn đồng hồ cho hai bên đi vội
    if (!hurry && (await len()) >= 40) {
      await A.evaluate(() => window.__ccnSetClock(15_000))
      hurry = true
    }
    if (!undone && (await len()) >= 6) {
      await A.waitForFunction(() => { const s = window.__ccnGRoom.g; return s.fen.split(' ')[1] === (s.white === 0 ? 'w' : 'b') })
      const n = await len()
      await A.click('.cv-acts >> text=Đi lại')
      await A.waitForFunction((k) => window.__ccnGRoom.g.moves.split(' ').length === k, n - 2, { timeout: 6000 })
      undone = true
      assert(true, 'cờ vua: máy cho đi lại')
    }
    await A.evaluate(() => { const s = window.__ccnGRoom.g; if (s && s.fen.split(' ')[1] === (s.white === 0 ? 'w' : 'b')) window.__ccnBotMove() }).catch(() => {})
    await sleep(300)
  }
  assert(r.g.end, `cờ vua: đấu máy tới hết ván (${r.g.end}, ${await len()} nước)`)
  await A.context().close()
}

// Cờ Ca Rô: máy tính + điện thoại chạm hai lần + người thứ ba cùng phe An; đoán nước, cục tẩy, ném đồ, hết trận
async function playCaro() {
  log('== Cờ Ca Rô ==')
  const { A, others: [B, C], code } = await setup('/co-ca-ro', 3, -1, 1)
  const g = async () => (await groom(A)).g
  const spot = async (p, x, y) => {
    const b = await p.locator('.cr-svg').boundingBox()
    const u = b.width / 624
    return [b.x + (12 + x * 40 + 20) * u, b.y + (12 + y * 40 + 20) * u]
  }
  const hit = async (p, x, y) => (p === B ? p.touchscreen.tap(...(await spot(p, x, y))) : p.mouse.click(...(await spot(p, x, y))))
  const count = async () => [...(await g()).cells].filter((x) => x !== '.').length
  const until = async (n) => {
    for (const end = Date.now() + 6000; Date.now() < end; await sleep(80)) if ((await count()) === n) return
    throw new Error(`SAI: ca rô: đợi ${n} quân, đang có ${await count()}`)
  }
  assert((await groom(A)).seats.filter(Boolean).length === 3, 'ca rô: 3 người vào phòng ' + code)
  assert((await A.locator('.gh-seat >> nth=1').textContent()).includes('Phe O'), 'ca rô: phòng chờ ghi rõ phe')
  await A.selectOption('.gh-opts select >> nth=1', '60')
  await A.screenshot({ path: `${OUT}/caro-lobby.png` })
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  for (const p of [A, B, C]) await p.waitForSelector('.cr-svg', { timeout: 10000 })
  await A.evaluate(() => window.__ccnPatch({ cur: 0, first: 0 }))
  await sleep(400)
  await B.locator('.cr-svg').scrollIntoViewIfNeeded()
  await hit(C, 7, 7)
  await A.waitForSelector('.cr-tip')
  assert((await B.locator('.cr-tip').count()) === 0, 'ca rô: đồng đội chỉ chỗ, phe kia không thấy')
  await A.screenshot({ path: `${OUT}/caro-tip.png` })
  await hit(A, 7, 7); await until(1)
  await hit(B, 8, 7); await sleep(400)
  assert((await count()) === 1 && (await B.locator('.cr-ghost').count()) === 1, 'ca rô: điện thoại chạm lần đầu chỉ ngắm')
  await B.screenshot({ path: `${OUT}/caro-aim-phone.png` })
  await hit(B, 8, 7); await until(2)
  await hit(B, 6, 6)
  await B.waitForSelector('.cr-guess')
  assert((await A.locator('.cr-guess').count()) === 0, 'ca rô: lời đoán giữ kín')
  await hit(C, 6, 6); await until(3)
  assert((await g()).eyes[1] === 1, 'ca rô: đoán trúng được ghi điểm')
  await sleep(300)
  await B.screenshot({ path: `${OUT}/caro-hit-phone.png` })
  await A.locator('.cr-man', { hasText: 'Bình' }).click()
  await A.locator('.cr-reacts button', { hasText: '🍅' }).click()
  await B.waitForSelector('.cr-fly.toss')
  assert(true, 'ca rô: ném cà chua sang máy khác')
  // cục tẩy
  await A.evaluate(() => window.__ccnPatch({ rubs: [0, 1] }))
  await B.locator('text=Dùng cục tẩy').tap()
  await hit(B, 7, 7); await sleep(250)
  await B.locator('.cr-acts >> text=Xoá ô').tap(); await until(2)
  await sleep(500)
  await A.screenshot({ path: `${OUT}/caro-rub.png` })
  assert((await g()).last.k === 'rub', 'ca rô: tẩy được quân phe kia')
  // bàn phím, thắng ván, tự sang ván kế
  const board = (l) => { const b = Array(225).fill('.'); for (const [p, x, y] of l) b[y * 15 + x] = p; return b.join('') }
  const mid = [...[4, 5, 6, 7].map((x) => ['0', x, x]), ['1', 3, 3], ['1', 5, 4], ['1', 6, 4], ['1', 7, 4], ['0', 8, 4], ['0', 9, 7], ['1', 7, 8], ['1', 6, 9], ['0', 10, 6], ['1', 9, 5]]
  await A.evaluate(([cells]) => window.__ccnPatch({ cells, cur: 0, turnOf: [2, 2], last: { c: 5 * 15 + 9, seat: 1, k: 'mv', auto: false } }), [board(mid)])
  await sleep(500)
  await A.screenshot({ path: `${OUT}/caro-mid.png` })
  await B.screenshot({ path: `${OUT}/caro-mid-phone.png` })
  await A.focus('.cr-svg')
  for (const k of ['ArrowLeft', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter']) await A.keyboard.press(k)
  await sleep(1100)
  let s = await g()
  assert(s.end === 'win' && s.wins[0] === 1 && s.line.length === 5, 'ca rô: đánh bằng bàn phím, 5 quân chéo thắng ván')
  await A.screenshot({ path: `${OUT}/caro-win.png` })
  await B.screenshot({ path: `${OUT}/caro-win-phone.png` })
  await A.waitForFunction(() => window.__ccnGRoom.g.round === 2, null, { timeout: 12000 })
  s = await g()
  assert(s.cur === 1, 'ca rô: ván kế phe kia đánh trước')
  // hết giờ: máy đánh giùm
  await A.evaluate(() => window.__ccnPatch({ limit: 1500 }))
  await A.waitForFunction(() => window.__ccnGRoom.g.last?.auto, null, { timeout: 8000 })
  assert(true, 'ca rô: hết giờ thì máy đánh giùm')
  await A.evaluate(([cells]) => window.__ccnPatch({ cells, cur: 0, turnOf: [2, 2], limit: 60000 }), [board(mid)])
  await sleep(400)
  await hit(A, 8, 8)
  await A.waitForSelector('text=Về phòng chờ, chơi ván mới')
  assert((await groom(B)).status === 'over', 'ca rô: thắng đủ ván thì hết trận')
  await sleep(2400)
  await A.screenshot({ path: `${OUT}/caro-over.png` })
  await A.click('text=Về phòng chờ, chơi ván mới')
  await B.waitForSelector('.gh-lobby')
  for (const p of [A, B, C]) await p.context().close()
}
// một người đấu 2 máy tới hết trận, chế độ tối
async function playCaroBot() {
  const { A } = await setup('/co-ca-ro', 1)
  await A.evaluate(() => localStorage.setItem('ccn_theme', 'dark'))
  for (const i of [1, 2]) { await A.locator(`.gh-seat >> nth=${i} >> text=Thêm máy`).click(); await sleep(400) }
  await A.selectOption('.gh-opts select >> nth=0', '1')
  await A.selectOption('.gh-opts select >> nth=4', 'easy')
  await A.reload()
  await A.waitForSelector('.gh-lobby')
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await A.waitForSelector('.cr-svg')
  let r, shot = false
  for (const end = Date.now() + 8 * 60000; Date.now() < end; await sleep(300)) {
    r = await groom(A)
    if (r.status === 'over') break
    if (!shot && [...r.g.cells].filter((x) => x !== '.').length > 9) { shot = true; await A.screenshot({ path: `${OUT}/caro-dark.png` }) }
    await A.evaluate(() => window.__ccnBotMove()).catch(() => {})
  }
  assert(r.status === 'over', `ca rô: đấu với máy tới hết trận (${[...r.g.cells].filter((x) => x !== '.').length} quân)`)
  await A.context().close()
}

// Lô Tô: máy tính + điện thoại 360px + người thứ ba; chọn tờ, dò tay, bốc số, cà chua, Kinh hụt, Kinh trùng, hết trận
async function playLoto() {
  log('== Lô Tô ==')
  const { A, others: [B, C], code } = await setup('/lo-to', 3, -1, 1)
  const g = async () => (await groom(A)).g
  const patch = (p) => A.evaluate((x) => window.__ccnPatch(x), p)
  const until = async (f, m, ms = 9000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (f(await g())) return
    throw new Error('SAI: lô tô: đợi ' + m + ' ' + JSON.stringify(await groom(A)))
  }
  const fits = async (p, m) => assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'lô tô: không tràn ngang ' + m)
  assert((await groom(A)).seats.filter(Boolean).length === 3, 'lô tô: 3 người vào phòng ' + code)
  await A.screenshot({ path: `${OUT}/loto-lobby.png`, fullPage: true })
  await A.selectOption('.gh-opts select >> nth=0', '1')
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  for (const p of [A, B, C]) await p.waitForSelector('.lt-table')
  await A.locator('.lt-mini >> nth=0').click()
  await A.locator('.lt-mini >> nth=3').click()
  await B.locator('.lt-mini >> nth=1').tap()
  await until((s) => s.own[0] === 0 && s.own[3] === 0 && s.own[1] === 1, 'lấy tờ')
  await sleep(400)
  assert(await B.locator('.lt-mini >> nth=0').isDisabled(), 'lô tô: không lấy được tờ người khác đã lấy')
  await A.screenshot({ path: `${OUT}/loto-pick.png` })
  await B.screenshot({ path: `${OUT}/loto-pick-phone.png` })
  await fits(B, 'lúc chọn tờ')
  await C.locator('.lt-mini >> nth=2').click()
  for (const p of [A, B, C]) await p.locator('.lt-go').click()
  await until((s) => s.phase === 'play', 'vào pha kêu số')
  assert((await g()).pot === 40, 'lô tô: 4 tờ góp 40 xu vào hũ')
  await patch({ caller: 0 })
  await A.locator('.lt-draw:not([disabled])').click({ timeout: 6000 })
  await until((s) => s.called.length >= 1, 'bốc số')
  assert((await B.locator('.lt-draw').count()) === 0, 'lô tô: chỉ người cầm lồng cầu có nút bốc')
  await A.waitForSelector('.lt-ball.hid')
  await A.screenshot({ path: `${OUT}/loto-verse.png` })
  // số trên tờ của từng người, theo hàng
  const rows = (p, k = 0) => p.locator('.lt-sheet').nth(k).evaluate((el) => {
    const c = [...el.querySelectorAll('.lt-block > *')].map((x) => Number(x.textContent) || 0)
    return Array.from({ length: 9 }, (_, r) => c.slice(r * 9, r * 9 + 9).filter(Boolean))
  })
  const mark = async (p, n, k = 0) => { const b = p.locator('.lt-sheet').nth(k).locator('.lt-block button').filter({ hasText: new RegExp(`^${n}$`) }); await (p === B ? b.tap() : b.click()) }
  const ra = await rows(A), rb = await rows(B)
  // Kinh hụt: đánh bừa một hàng rồi hô
  for (const n of ra[8]) await mark(A, n)
  await patch({ called: [], t0: Date.now() })
  await A.locator('.lt-kinh.hot').click()
  await until((s) => s.pot === 45 && s.foul?.length === 1, 'phạt Kinh hụt')
  await B.waitForSelector('.lt-shout.bad')
  await A.screenshot({ path: `${OUT}/loto-foul.png` })
  for (const n of ra[8]) await mark(A, n)
  // Bình còn chờ một số, An ném cà chua
  const need = [...new Set([...ra[2], ...rb[4].slice(0, 4)])].filter((n) => n !== ra[2][4] && n !== rb[4][4])
  await patch({ called: need, t0: Date.now() - 2500 })
  for (const n of rb[4].slice(0, 4)) await mark(B, n)
  for (const n of ra[2].slice(0, 4)) await mark(A, n)
  await A.locator('.lt-man', { hasText: 'Bình' }).click()
  await A.locator('.lt-reacts button', { hasText: '🍅' }).click()
  await B.waitForSelector('.lt-splat')
  await A.waitForSelector('.lt-man.near')
  await sleep(500)
  await B.screenshot({ path: `${OUT}/loto-splat-phone.png` })
  await A.screenshot({ path: `${OUT}/loto-play.png` })
  await fits(B, 'lúc dò số')
  for (let i = 0; i < 3; i++) { await B.locator('.lt-splat').tap(); await sleep(80) }
  assert((await B.locator('.lt-splat').count()) === 0, 'lô tô: chạm 3 cái thì lau sạch cà chua')
  // tải lại trang vẫn còn dấu
  const on = await B.locator('.lt-block .on').count()
  await B.reload()
  await B.waitForSelector('.lt-sheet')
  assert(on === 4 && (await B.locator('.lt-block .on').count()) === 4, 'lô tô: tải lại trang vẫn còn dấu đã đánh')
  // hai người Kinh trùng
  await patch({ called: [...need, ra[2][4], rb[4][4]], t0: Date.now() - 2500 })
  await mark(A, ra[2][4]); await mark(B, rb[4][4])
  await A.locator('.lt-kinh.hot').click()
  await until((s) => s.phase === 'check', 'xét Kinh')
  await sleep(500)
  await C.screenshot({ path: `${OUT}/loto-kinh.png` })
  await B.locator('.lt-kinh.hot').tap()
  await until((s) => s.phase === 'show' && s.kinh.length === 2, 'Kinh trùng')
  const s = await g()
  assert(s.gain === 22 && s.pot === 1, 'lô tô: Kinh trùng chia đôi hũ 45 xu, dư 1 xu để lại')
  await sleep(600)
  await A.screenshot({ path: `${OUT}/loto-show.png` })
  await B.screenshot({ path: `${OUT}/loto-show-phone.png` })
  await A.waitForSelector('text=Về phòng chờ, chơi ván mới', { timeout: 15000 })
  await sleep(600)
  await A.screenshot({ path: `${OUT}/loto-over.png` })
  await A.click('text=Về phòng chờ, chơi ván mới')
  await B.waitForSelector('.gh-lobby')
  for (const p of [A, B, C]) await p.context().close()
}
// một người với 7 máy, máy dò giùm, chế độ tối, chơi thật tới hết ván
async function playLotoBot() {
  const { A } = await setup('/lo-to', 1)
  await A.evaluate(() => localStorage.setItem('ccn_theme', 'dark'))
  for (let i = 1; i < 8; i++) { await A.locator(`.gh-seat >> nth=${i} >> text=Thêm máy`).click(); await sleep(400) }
  for (const [i, v] of [[0, '1'], [2, 'fast'], [4, 'auto']]) await A.selectOption(`.gh-opts select >> nth=${i}`, v)
  await A.reload()
  await A.waitForSelector('.gh-lobby')
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  let r, shot = 0
  for (const end = Date.now() + 5 * 60000; Date.now() < end; await sleep(300)) {
    r = await groom(A)
    if (r.status === 'over') break
    // kêu thật vài số rồi cho sẵn 25 số để ván thử khỏi kéo dài
    if (shot < 1 && r.g?.called?.length > 3) {
      shot = 1
      await A.evaluate(() => window.__ccnPatch({ called: Array.from({ length: 25 }, (_, i) => ((i * 37) % 90) + 1) }))
      await sleep(2500)
      await A.screenshot({ path: `${OUT}/loto-dark.png` })
    }
    if (shot < 2 && r.g?.phase === 'show') { shot = 2; await A.screenshot({ path: `${OUT}/loto-dark-show.png` }) }
  }
  assert(r.status === 'over', `lô tô: chơi với 7 máy tới hết trận (${r.g.called?.length} số)`)
  await A.context().close()
}

/** Trang quản trị: khoá khi chưa có mật khẩu, đếm đúng người theo game, tự cập nhật khi có người rời */
// Tỉ Phú Xuyên Việt: 3 người bấm thật trên giao diện + 1 máy, dựng sẵn vài tình huống hiếm rồi chơi tới hết ván
// đổi sang bàn phẳng để bấm được từng ô; tab bản cũ không có nút này thì thôi
async function flatBoard(P) {
  await P.waitForSelector('.tp-view, .tp-map', { timeout: 10000 })
  const b = P.locator('.tp-dim[aria-label="Đổi sang bàn phẳng"]')
  if (await b.count()) await b.click()
  await P.waitForSelector('.tp-map', { timeout: 5000 })
}
async function playRich() {
  log('== Tỉ Phú Xuyên Việt ==')
  const { A, others, code } = await setup('/ti-phu', 3, 1, -1, '')
  const [B, C] = others
  const pages = [A, B, C]
  assert((await groom(A)).seats.filter(Boolean).length === 3, 'tỉ phú: 3 người vào phòng ' + code)
  for (const k of [3, 4, 5]) { await A.locator(`.gh-seat >> nth=${k} >> text=Thêm máy`).click(); await sleep(400) }
  await A.selectOption('.gh-opts select >> nth=1', '8')
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  // máy A bắt đầu ở bàn 3D: phóng bằng con lăn, bấm trúng ô, về cả bàn, rồi cả ba sang bàn phẳng
  await A.waitForSelector('.tp-view[data-dim="3d"] canvas', { timeout: 15000 })
  await A.waitForSelector('.tp-view[data-cam="follow"]', { timeout: 3000 }) // mặc định nhìn gần, bấm bản đồ nhỏ thì về cả bàn
  await A.click('.tp-mini')
  await A.waitForSelector('.tp-view[data-cam="full"]', { timeout: 3000 })
  const box = await A.locator('.tp-view').boundingBox()
  await sleep(2500)
  await A.mouse.click(box.x + box.width * 0.06, box.y + box.height * 0.8)
  assert(await A.waitForSelector('.tp-deed', { timeout: 4000 }), 'tỉ phú: bấm ô trên bàn 3D ra giấy tờ')
  await A.click('.tp-x')
  await A.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await A.mouse.wheel(0, -240)
  await A.waitForSelector('.tp-view[data-cam="free"]', { timeout: 3000 })
  await A.click('.tp-zoom')
  await A.waitForSelector('.tp-view[data-cam="full"]', { timeout: 3000 })
  assert(true, 'tỉ phú: phóng to bằng con lăn rồi về cả bàn')
  await Promise.all(pages.map(flatBoard))
  await sleep(1800)
  const shot = async (name) => {
    await A.screenshot({ path: `${OUT}/tiphu-${name}.png` })
    await B.screenshot({ path: `${OUT}/tiphu-${name}-phone.png` })
  }
  await shot('start')
  const patch = async (p, limit) => {
    await A.evaluate(([p, l]) => window.__ccnPatch(p, l), [p, limit])
    await sleep(700)
  }
  const own = Array(28).fill(-1), lvl = Array(28).fill(0)
  const give = { 1: [0, 1], 3: [0, 2], 4: [3, 0], 5: [1, 3], 6: [2, 0], 8: [2, 1], 10: [2, 2], 13: [1, 1], 15: [0, 3], 18: [1, 0], 19: [3, 2], 22: [1, 0], 23: [1, 3], 26: [0, 1] }
  for (const [i, [o, l]] of Object.entries(give)) { own[i] = o; lvl[i] = l }
  const base = { own, lvl, order: [0, 1, 2, 3, 4, 5], cur: 1, pos: [3, 12, 12, 25, 9, 20, 0, 0], stuck: Array(8).fill(false), idle: Array(8).fill(0), built: false, again: false }
  await patch({ ...base, phase: 'roll' }, 20000)
  await shot('roll')
  await A.click('.tp-guess button >> nth=2')
  await A.waitForFunction(() => document.querySelector('.tp-guess button.on'), null, { timeout: 3000 })
  await C.click('.tp-emos button >> nth=3')
  await A.waitForSelector('.tp-pl[data-seat="2"] .tp-emo', { timeout: 3000 })
  assert(true, 'tỉ phú: thả cảm xúc sang máy khác')
  // chỉ xây được khi dừng ở đất của mình, chọn xây mấy cấp cũng được
  assert((await groom(A)).g.visit === true && !(await B.locator('text=Xây nhà').count()), 'tỉ phú: tới lượt không xây được ở ô khác')
  await patch({ phase: 'up', tile: 13, pos: [3, 13, 12, 25, 9, 20, 0, 0] }, 20000)
  await shot('build')
  await B.click('.tp-acts button >> nth=1')
  await sleep(1500)
  assert((await groom(A)).g.lvl[13] === 3, 'tỉ phú: dừng ở đất của mình thì xây, hai cấp một lần')
  await patch({ ...base, phase: 'roll' }, 20000)
  await B.click('.tp-roll')
  await sleep(500)
  await shot('dice')
  await sleep(1300)
  await shot('walk')
  assert((await groom(C)).g.rollSeq === 1 || (await groom(C)).g.rollSeq > 0, 'tỉ phú: lắc xúc xắc đồng bộ')
  await patch({ ...base, phase: 'buy', tile: 12 })
  await shot('buy')
  await B.click('text=Đem đấu giá')
  await A.waitForSelector('.tp-acts button.primary', { timeout: 4000 })
  await A.click('.tp-acts button.primary')
  await sleep(300)
  await shot('auction')
  const g1 = (await groom(C)).g
  assert(g1.phase === 'auction' ? g1.bid > 0 : g1.own[12] >= 0, 'tỉ phú: đấu giá đồng bộ')
  await patch({ ...base, phase: 'duel', tile: 15, hands: [-1, -1], pos: [3, 15, 12, 25, 9, 20, 0, 0] })
  await shot('duel')
  await B.click('.tp-hand >> nth=1')
  await sleep(300)
  await A.click('.tp-hand >> nth=0')
  await sleep(600)
  await shot('duel-open')
  assert((await groom(C)).g.duel?.amt === 250, 'tỉ phú: búa thắng kéo, trả nửa tiền thuê')
  await patch({ ...base, phase: 'card', tile: 16, deal: [9, 9, 9], pos: [3, 16, 12, 25, 9, 20, 0, 0] })
  await shot('cards')
  await B.click('.tp-cards button >> nth=1')
  await sleep(1000)
  await shot('card')
  await patch({ ...base, phase: 'bus', tile: 21, pos: [3, 21, 12, 25, 9, 20, 0, 0] })
  await shot('bus')
  await B.locator('.tp-tile[data-tile="27"]').click()
  await sleep(500)
  assert((await groom(A)).g.pos[1] === 27, 'tỉ phú: chạm ô trên bàn để đi xe')
  await patch({ ...base, phase: 'debt', tile: 15, debt: 780, debtTo: 0, cash: [900, 120, 700, 650, 800, 950, 0, 0], pos: [3, 15, 12, 25, 9, 20, 0, 0] }, 20000)
  await shot('debt')
  await B.click('.tp-chips button >> nth=0')
  await sleep(500)
  await A.click('.tp-tile[data-tile="0"]')
  await sleep(300)
  await A.screenshot({ path: `${OUT}/tiphu-deed.png` })
  await A.click('.tp-x')
  await C.setViewportSize({ width: 375, height: 667 })
  await C.waitForSelector('.tp-view[data-cam="follow"]', { timeout: 3000 })
  await C.click('.tp-zoom') // rồi về cả bàn
  await sleep(900)
  await C.locator('.tp-tile[data-tile="23"]').click()
  await sleep(500)
  await C.screenshot({ path: `${OUT}/tiphu-deed-phone.png` })
  await C.click('.tp-x')
  await Promise.all(pages.map((p) => p.context().close()))
}
// ván 8 vòng, 3 người bấm nút thật + 1 máy, chơi tới hết
// old: địa chỉ bản web cũ cho hai người vào sau, để thử tab cũ và tab mới chung ván
async function playRichFull(old = '') {
  const { A, others } = await setup('/ti-phu', 3, 1, -1, old)
  const [B, C] = others
  const pages = [A, B, C]
  await A.locator('.gh-seat >> nth=3 >> text=Thêm máy').click()
  await A.selectOption('.gh-opts select >> nth=0', '2')
  await sleep(300)
  await A.selectOption('.gh-opts select >> nth=1', '8')
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await A.waitForSelector('.tp-view', { timeout: 30000 })
  await Promise.all([B, C].map(flatBoard)) // máy A chơi trọn ván ở bàn 3D
  if (old) {
    await sleep(500)
    const g = (await groom(A)).g
    assert(!g.visit, 'tỉ phú: phòng còn tab cũ thì chơi luật cũ')
  }
  const end = Date.now() + 10 * 60000
  let r
  while (Date.now() < end) {
    r = await groom(A)
    if (r.status === 'over') break
    await Promise.all(pages.map(async (P) => {
      const one = P.locator('.tp-roll:enabled, .tp-power button:enabled, .tp-acts > button.primary:enabled, .tp-hand, .tp-cards button:enabled, .tp-panel.mine .tp-chips button').first()
      if (await one.count()) await one.click({ timeout: 800 }).catch(() => {})
      else if (await P.locator('text=Ở lại đây').count()) await P.click('text=Ở lại đây', { timeout: 800 }).catch(() => {})
      else if (Math.random() < 0.2) await P.locator('.tp-guess button').first().click({ timeout: 500 }).catch(() => {})
    }))
    await sleep(350)
  }
  assert(r.status === 'over', `tỉ phú: ván kết thúc (${r.g.why}, vòng ${r.g.round})`)
  await A.waitForSelector('.tp-result', { timeout: 8000 })
  await B.waitForSelector('.tp-result', { timeout: 8000 })
  const [ra, rc] = [await groom(A), await groom(C)]
  const sum = ({ g }) => JSON.stringify(old ? [g.cash, g.pos, g.own, g.lvl, g.out, g.round, g.winner] : g)
  assert(sum(ra) === sum(rc), 'tỉ phú: các máy cùng trạng thái cuối' + (old ? ' (tab cũ chung tab mới)' : ''))
  await A.screenshot({ path: `${OUT}/tiphu-over.png` })
  await B.screenshot({ path: `${OUT}/tiphu-over-phone.png` })
  await A.click('text=Về phòng chờ, chơi ván mới')
  await sleep(800)
  assert((await groom(B)).status === 'lobby', 'tỉ phú: về phòng chờ')
  await Promise.all(pages.map((p) => p.context().close()))
}

// ---- Bắn Cung: chuột, bàn phím, cảm ứng, thêm máy; ngắm bằng thao tác thật, đọc độ lệch qua __ccnAim
async function bowShot(P, how) {
  await P.locator('.bn-field > canvas').scrollIntoViewIfNeeded()
  const b = await P.locator('.bn-field > canvas').boundingBox()
  let x = b.x + b.width / 2, y = b.y + b.height * 0.7
  const cdp = how === 'touch' ? await P.context().newCDPSession(P) : null
  const touch = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const held = new Set()
  if (how === 'mouse') { await P.mouse.move(x, y); await P.mouse.down() } else if (how === 'touch') await touch('touchStart')
  else await P.keyboard.down('Space')
  let a = null
  for (let i = 0; i < 160; i++) {
    a = await P.evaluate(() => window.__ccnAim())
    if (!a || (a.held > 850 && a.ring >= 9) || a.held > 3500) break
    if (how === 'key') {
      const want = new Set([a.dx > 8 ? 'ArrowRight' : a.dx < -8 ? 'ArrowLeft' : '', a.dy > 8 ? 'ArrowDown' : a.dy < -8 ? 'ArrowUp' : ''].filter(Boolean))
      for (const k of held) if (!want.has(k)) { await P.keyboard.up(k); held.delete(k) }
      for (const k of want) if (!held.has(k)) { await P.keyboard.down(k); held.add(k) }
    } else {
      x += a.dx * 0.8; y += a.dy * 0.8
      if (how === 'mouse') await P.mouse.move(x, y)
      else await touch('touchMove')
    }
    await sleep(16)
  }
  if (how === 'mouse') await P.mouse.up()
  else if (how === 'touch') await touch('touchEnd')
  else { await P.keyboard.up('Space'); for (const k of held) await P.keyboard.up(k) }
  if (cdp) await cdp.detach()
}
async function playBows() {
  log('== Bắn Cung ==')
  const { A, others: [B, C] } = await setup('/ban-cung', 3, -1, 2)
  const all = [[A, 'mouse', 0], [B, 'key', 1], [C, 'touch', 2]]
  for (let i = 3; i < 8; i++) { await A.locator(`.gh-seat >> nth=${i} >> text=Thêm máy`).click(); await sleep(250) }
  await A.selectOption('.gh-opts select >> nth=0', '3')
  await sleep(300)
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await A.waitForSelector('.bn-intro')
  assert((await groom(A)).g.players.length === 8 && (await groom(A)).g.x === 1, 'bắn cung: 8 người, 3 người thật 5 máy, luật mới')
  await sleep(900)
  await C.screenshot({ path: `${OUT}/bancung-intro-phone.png` })
  let henned = false, shooed = false
  const fought = []
  for (let round = 1; round <= 3; round++) {
    await A.waitForFunction((n) => { const r = window.__ccnGRoom; return r.g.round === n && r.g.phase === 'shoot' && document.querySelector('canvas.bn-can') }, round, { timeout: 60000 })
    // chạm nhẹ thì không mất tên
    if (round === 1) {
      await A.locator('.bn-field > canvas').click({ position: { x: 60, y: 60 } })
      await sleep(400)
      assert(!(await groom(A)).g.shots?.[0], 'bắn cung: chạm nhầm không mất tên')
    }
    if (round > 1) {
      // vòng đấu bóng: vừa bắn vừa né bằng nút (chuột, chạm) và phím
      await Promise.all(all.map(async ([P, how, seat]) => {
        const mine = async () => { const g = (await groom(P)).g; return { on: g.round === round && g.phase === 'shoot', shots: g.shots?.[seat]?.length || 0, steps: g.steps?.[seat]?.length || 0 } }
        for (let n = 0; n < 8; n++) {
          if (!(await mine()).on) break
          if (n === 2) {
            const was = (await mine()).steps
            const btn = P.locator('.bn-steps button >> nth=0')
            if (how === 'key') await P.keyboard.press('KeyE')
            else if (how === 'touch') await btn.tap({ timeout: 3000 })
            else await btn.click({ timeout: 3000 })
            await sleep(500)
            assert((await mine()).steps === was + 1, `bắn cung: né bằng ${how}`)
          }
          const shot = bowShot(P, how)
          if (n === 1 || n === 4) { await sleep(900); await P.screenshot({ path: `${OUT}/bancung-r${round}-${how}-${n}.png` }) }
          await shot
          await sleep(how === 'key' ? 650 : 800)
          if (n === 5) await P.screenshot({ path: `${OUT}/bancung-r${round}-${how}-${n}.png` })
          if (round === 2 && n === 5 && seat === 2) {
            await P.reload()
            await P.waitForSelector('.bn-steps', { timeout: 20000 })
            assert((await groom(P)).g.round === 2, 'bắn cung: mở lại trang vẫn ở đúng vòng')
          }
        }
        fought[seat] = Math.max(fought[seat] || 0, (await mine()).shots)
      }))
      await A.waitForSelector('.bn-danger', { timeout: 15000 }).then(() => A.screenshot({ path: `${OUT}/bancung-r${round}-danger.png` }), () => {})
    } else await Promise.all(all.map(async ([P, how, seat]) => {
      for (let n = 0; n < 3; n++) {
        const count = (await groom(P)).g.shots?.[seat]?.length || 0
        if (count >= 3 || (await groom(P)).g.phase !== 'shoot') break
        const shot = bowShot(P, how)
        if (n === 0) { await sleep(1000); await P.screenshot({ path: `${OUT}/bancung-r${round}-${how}.png` }) }
        await shot
        await P.waitForFunction(([s, c]) => (window.__ccnGRoom.g.shots?.[s]?.length || 0) > c || window.__ccnGRoom.g.phase !== 'shoot', [seat, count], { timeout: 6000 }).catch(() => {})
        await sleep(600)
        // có gà thì A thả vào B
        const btn = P.locator('.bn-seat', { hasText: 'Bình' }).locator('.bn-hen')
        if (seat === 0 && !henned && (await btn.count())) {
          await btn.click({ timeout: 1500 }).then(() => (henned = true), () => {})
          if (henned) {
            await B.waitForSelector('.bn-hot', { timeout: 3000 })
            await B.screenshot({ path: `${OUT}/bancung-hen.png` })
            await B.keyboard.press('KeyX')
            await B.waitForSelector('.bn-hot', { state: 'detached', timeout: 1500 })
            shooed = Object.values((await groom(B)).g.hens || {}).some((h) => h.to === 1 && h.off > 0)
          }
        }
      }
    }))
    const g = (await groom(A)).g
    log('  điểm sau vòng', round, JSON.stringify(g.total), 'phát:', JSON.stringify(all.map(([, , s]) => Object.values(g.shots?.[s] || []).map((q) => q.s))))
    await A.waitForSelector('.bn-card', { timeout: 40000 })
    if (round === 1) {
      // An thách Bình, Bình nhận; Chi ném cà chua vào An
      await A.locator('.bn-card li', { hasText: 'Bình' }).locator('.bn-dare button').click()
      await B.waitForSelector('.bn-offer', { timeout: 4000 })
      await B.screenshot({ path: `${OUT}/bancung-offer.png` })
      await B.click('.bn-offer .btn.primary')
      const fly = A.waitForSelector('.bn-fly', { timeout: 4000 })
      await C.locator('.bn-seat', { hasText: 'An' }).first().locator('.bn-poke').tap()
      await fly
      await sleep(550)
      await A.screenshot({ path: `${OUT}/bancung-toy.png` })
      await A.waitForFunction(() => Object.values(window.__ccnGRoom.g.next || {}).some((d) => d.a === 0 && d.b === 1 && d.ok), null, { timeout: 3000 })
      assert(true, 'bắn cung: thách đấu, nhận kèo, ném cà chua tới máy người khác')
    }
    if (round === 2) {
      const d = Object.values((await groom(A)).g.duels || {}).find((q) => q.a === 0 && q.b === 1)
      assert(d && d.w !== -1, `bắn cung: kèo tay đôi được chốt (${JSON.stringify(d)})`)
    }
    await A.screenshot({ path: `${OUT}/bancung-r${round}-card.png` })
    await C.screenshot({ path: `${OUT}/bancung-r${round}-card-phone.png` })
  }
  await A.waitForFunction(() => window.__ccnGRoom.status === 'over', null, { timeout: 30000 })
  await sleep(1200)
  const [ga, gb, gc] = await Promise.all([A, B, C].map(async (P) => JSON.stringify((await groom(P)).g)))
  assert(ga === gb && gb === gc, 'bắn cung: ba máy cùng trạng thái cuối')
  const g = JSON.parse(ga)
  for (const [, how, s] of all) assert(g.total[s] >= 25 && fought[s] >= 5, `bắn cung: ngắm bằng ${how} bắn trúng thật (${g.total[s]} điểm, ${fought[s]} mũi ở vòng đấu bóng)`)
  assert(henned && shooed, 'bắn cung: thả gà và đuổi gà')
  const wide = await C.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  assert(wide <= 0, 'bắn cung: điện thoại 360px không tràn ngang')
  await A.screenshot({ path: `${OUT}/bancung-over.png` })
  await C.screenshot({ path: `${OUT}/bancung-over-phone.png` })
  await A.click('text=Về phòng chờ, chơi ván mới')
  await sleep(800)
  assert((await groom(B)).status === 'lobby', 'bắn cung: về phòng chờ')
  for (const [P] of all) await P.context().close()
}
// Cờ Tướng: hai người đi thật bằng chạm và kéo, đủ xin đi lại, cầu hoà, chiếu, chiếu hết, xem lại; thêm một người ngồi xem
const ctSpot = (P, i, flip) => P.evaluate(([i, flip]) => {
  const svg = document.querySelector('.ct-svg'), j = flip ? 89 - i : i
  const q = new DOMPoint((j % 9) * 60, Math.floor(j / 9) * 60).matrixTransform(svg.getScreenCTM())
  return [q.x, q.y]
}, [i, flip])
async function ctMove(P, from, to, flip, drag) {
  await P.evaluate(() => document.querySelector('.ct-stage').scrollIntoView({ block: 'center' }))
  const a = await ctSpot(P, from, flip), b = await ctSpot(P, to, flip)
  if (drag) {
    await P.mouse.move(...a); await P.mouse.down(); await P.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 })
    await P.mouse.move(...b, { steps: 4 }); await P.mouse.up()
  } else {
    await P.mouse.click(...a); await P.mouse.click(...b)
  }
  await sleep(500)
}
const CT_NEAR = {
  moves: '826502228163072483670826564703136548293847380112382933422920191020112588898800031110121948370339372039407016405862535849883426081011040364372441111203041607190237010219',
  board: '.C..kaeCr...Pa.....hH.e....p...p..Rp.....hp......r...PP.....P..R...E................AKAE..',
  mate: [12, 13],
}
async function playXiangqi() {
  log('== Cờ Tướng, hai người ==')
  const { A, others, code } = await setup('/co-tuong', 3)
  const [B, C] = others
  const g = async (P = A) => (await groom(P)).g
  const n = async (P) => ((await g(P)).moves || '').length / 4
  assert((await groom(A)).seats.filter(Boolean).length === 2, 'cờ tướng: 2 ghế, người thứ ba vào xem ' + code)
  await A.selectOption('.gh-opts select >> nth=1', 'host')
  await A.screenshot({ path: `${OUT}/cotuong-lobby.png` })
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  for (const P of [A, B, C]) await P.waitForSelector('.ct-svg', { timeout: 10000 })
  await sleep(500)
  await A.screenshot({ path: `${OUT}/cotuong-start.png` })
  await B.screenshot({ path: `${OUT}/cotuong-start-phone.png` })
  await ctMove(B, 19, 22, true)
  assert((await n()) === 0, 'cờ tướng: chưa tới lượt thì không đi được')
  // khán đài: trò chuyện, chọn phe, đoán nước, mách nước, thả cảm xúc
  await C.fill('.chat-form input', 'Khán đài đây')
  await C.press('.chat-form input', 'Enter')
  await A.waitForFunction(() => document.querySelector('.chat-list')?.textContent?.includes('Khán đài đây'), null, { timeout: 5000 })
  assert(true, 'cờ tướng: người xem trò chuyện được')
  await C.click('text=Cổ vũ An')
  await ctMove(C, 64, 65, false)
  assert((await n()) === 0, 'cờ tướng: người xem đoán chứ không đi được quân')
  assert((await A.locator('.ct-arrow').count()) === 0, 'cờ tướng: chưa hỏi thì không thấy lời đoán')
  await A.click('text=Hỏi khán đài')
  await A.waitForSelector('.ct-arrow', { timeout: 4000 })
  await A.evaluate(() => scrollTo(0, 0))
  await A.screenshot({ path: `${OUT}/cotuong-help.png` })
  assert(true, 'cờ tướng: hỏi khán đài thì hiện mũi tên')
  await C.click('.ct-toss button >> nth=1')
  await B.click('.ct-toss button >> nth=5')
  await A.waitForFunction(() => document.querySelectorAll('.ct-fly').length >= 2, null, { timeout: 4000 })
  await sleep(700)
  await A.screenshot({ path: `${OUT}/cotuong-toss.png` })
  await C.screenshot({ path: `${OUT}/cotuong-watch.png` })
  assert(true, 'cờ tướng: cảm xúc bay sang máy khác')
  await ctMove(A, 64, 65, false)
  await C.waitForFunction(() => /3 điểm/.test(document.querySelector('.ct-stands ul')?.textContent || ''), null, { timeout: 4000 })
  assert(true, 'cờ tướng: đoán trúng được 3 điểm')
  assert((await n()) === 1, 'cờ tướng: chạm quân rồi chạm ô để đi')
  await ctMove(B, 1, 20, true, true)
  assert((await n(A)) === 2 && (await n(C)) === 2, 'cờ tướng: kéo thả để đi, bên Đen thấy bàn lật lại')
  await ctMove(A, 65, 67, false)
  const before = await n()
  await B.click('text=Xin đi lại').catch(() => {})
  await A.waitForSelector('.ct-ask-btns', { timeout: 4000 })
  await A.screenshot({ path: `${OUT}/cotuong-ask.png` })
  await A.click('.ct-ask-btns >> text=Đồng ý')
  await sleep(500)
  assert((await n(B)) === before - 2, 'cờ tướng: xin đi lại, bên kia đồng ý thì lùi 2 nước')
  // nhảy tới một ván thật còn đúng một nước là Đỏ chiếu hết
  await A.evaluate(([moves, board]) => window.__ccnPatch({ moves, board, cur: 0 }), [CT_NEAR.moves, CT_NEAR.board])
  await sleep(700)
  await A.screenshot({ path: `${OUT}/cotuong-mid.png` })
  await A.evaluate(() => document.querySelector('.ct-stage').scrollIntoView({ block: 'center' }))
  const [f, t] = CT_NEAR.mate
  await A.mouse.click(...(await ctSpot(A, f, false)))
  await sleep(300)
  await A.screenshot({ path: `${OUT}/cotuong-pick.png` })
  await A.mouse.click(...(await ctSpot(A, t, false)))
  await sleep(450)
  await A.screenshot({ path: `${OUT}/cotuong-mate-shout.png` })
  await B.screenshot({ path: `${OUT}/cotuong-mate-shout-phone.png` })
  const r = await groom(C)
  assert(r.status === 'over' && r.g.why === 'mate' && r.g.winner === 0, 'cờ tướng: chiếu hết thì hết ván')
  assert((await A.textContent('.ct-result')).includes('Bạn thắng') && (await B.textContent('.ct-result')).includes('An thắng'), 'cờ tướng: hai bên thấy đúng kết quả')
  await sleep(1800)
  await B.click('[aria-label="Lùi một nước"]')
  await B.waitForSelector('text=Đang xem lại nước')
  await sleep(500)
  await A.screenshot({ path: `${OUT}/cotuong-over.png` })
  await B.screenshot({ path: `${OUT}/cotuong-over-phone.png`, fullPage: true })
  assert(await B.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'cờ tướng: vừa bề ngang điện thoại')
  await C.click('text=Xếp hàng đấu ván sau')
  await A.waitForSelector('text=Chi vào đấu với An', { timeout: 4000 })
  await A.screenshot({ path: `${OUT}/cotuong-next.png` })
  await A.click('text=Chi vào đấu với An')
  await C.waitForSelector('text=Hỏi khán đài', { timeout: 5000 })
  const r2 = await groom(B)
  assert(r2.status === 'playing' && r2.seats[1].name === 'Chi' && r2.g.players[0] === 1, 'cờ tướng: người xem vào thay người thua')
  assert(await B.locator('text=Cổ vũ Chi').count(), 'cờ tướng: người thua lên khán đài')
  await C.click('text=Xin thua')
  await C.click('text=Bấm lần nữa để thua')
  await A.click('text=Đấu lại, đổi bên')
  await sleep(700)
  assert((await groom(A)).g.players[0] === 0, 'cờ tướng: đấu lại thì đổi bên')
  await A.click('text=Huỷ ván, về phòng chờ')
  await A.click('text=Bấm lần nữa để huỷ ván')
  await sleep(700)
  // hết giờ
  await A.selectOption('.gh-opts select >> nth=0', '5')
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await A.waitForSelector('.ct-clock')
  await A.evaluate(() => window.__ccnPatch({ clocks: [2500, 300000] }))
  await A.waitForSelector('.ct-result', { timeout: 9000 })
  assert((await g(B)).why === 'time' && (await g(B)).winner === 1, 'cờ tướng: hết giờ thì thua')
  await Promise.all([A, B, C].map((p) => p.context().close()))
}
async function playXiangqiBot() {
  log('== Cờ Tướng, với máy ==')
  const { A } = await setup('/co-tuong', 1)
  await A.locator('.gh-seat >> nth=1 >> text=Thêm máy').click()
  await sleep(500)
  await A.selectOption('.gh-opts select >> nth=0', '3')
  await A.selectOption('.gh-opts select >> nth=1', 'host')
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await A.waitForSelector('.ct-svg')
  assert((await A.locator('.ct-clock').count()) === 0, 'cờ tướng: chơi với máy không có đồng hồ')
  const len = () => A.evaluate(() => (window.__ccnGRoom.g.moves || '').length / 4)
  const botDone = (k) => A.waitForFunction((k) => (window.__ccnGRoom.g.moves || '').length / 4 >= k, k, { timeout: 15000 })
  await ctMove(A, 64, 67, false)
  await botDone(2)
  assert(true, 'cờ tướng: máy trả lời')
  assert(A.workers().length <= 1, 'cờ tướng: máy nghĩ trên luồng nền')
  await A.click('text=Đi lại')
  await sleep(600)
  assert((await len()) === 0, 'cờ tướng: đi lại với máy được ngay')
  // đi lại lúc máy đang nghĩ thì máy phải bỏ nước cũ
  await ctMove(A, 64, 67, false)
  await A.click('text=Đi lại')
  await sleep(4500)
  assert((await len()) === 0, 'cờ tướng: đi lại lúc máy đang nghĩ')
  for (let k = 0; k < 16; k++) {
    if ((await groom(A)).status === 'over') break
    await A.evaluate(() => window.__ccnBotMove())
    await botDone(k * 2 + 2).catch(() => {})
  }
  assert((await len()) >= 30 || (await groom(A)).status === 'over', 'cờ tướng: đánh liền 16 nước với máy mức Khó')
  await A.click('text=Đổi sang quân hình vẽ')
  await sleep(600)
  await A.screenshot({ path: `${OUT}/cotuong-hinh.png` })
  if ((await groom(A)).status !== 'over') {
    await A.click('text=Xin thua')
    await A.click('text=Bấm lần nữa để thua')
    await A.waitForSelector('.ct-result.lose')
    assert(true, 'cờ tướng: xin thua')
  }
  await A.context().close()
}

/** Xì Dách: hai người thật và một máy, nặn bằng chuột và bằng ngón tay, tới hết buổi */
async function playSqueeze() {
  log('== Xì Dách ==')
  // chạy trên Firebase emulator thì nạp luật thật, vì kho bài kín dựa vào luật
  await fetch('http://127.0.0.1:9000/.settings/rules.json?ns=demo-cacangua', { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: readFileSync('database.rules.json', 'utf8') }).catch(() => {})
  const { A, others } = await setup('/xi-dach', 2, -1, 1)
  const [B] = others
  await A.locator('.gh-seat >> nth=2 >> text=Thêm máy').click()
  await sleep(500)
  await A.selectOption('.gh-opts select >> nth=0', '4')
  await sleep(400)
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  const pages = [A, B]
  const g = async () => (await groom(A)).g
  const shots = new Set()
  const shot = async (P, name) => { if (!shots.has(name)) { shots.add(name); await P.screenshot({ path: `${OUT}/xidach-${name}.png` }) } }
  const until = async (f, m, ms = 30000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(150)) if (await f()) return; assert(false, m) }
  let peeled = 0, hid = 0, checked = 0, draws = 0, tossed = false
  for (let round = 1; round <= 4; round++) {
    await until(async () => { const x = await g(); return x.round === round && x.phase === 'bet' }, `xì dách: vào ván ${round}`)
    await sleep(700)
    for (const [i, P] of pages.entries()) if ((await g()).cai !== i) await P.locator('.xd-chip-' + (i ? 50 : 100)).click()
    await sleep(500)
    await shot(A, 'bet-pc'); await shot(B, 'bet-phone')
    for (const P of pages) {
      const bar = P.locator('.xd-cutbar input')
      if (await bar.count()) { await bar.evaluate((e) => e.scrollIntoView({ block: 'center' })); const b = await bar.boundingBox(); await P.mouse.click(b.x + b.width * 0.3, b.y + b.height / 2); await sleep(300); await shot(P, 'cut') }
    }
    await until(async () => (await g()).phase === 'play', 'xì dách: chia bài')
    const at0 = await g()
    assert(!at0.shown && at0.cnt.slice(0, 3).join() === '2,2,2', `xì dách ván ${round}: chia mỗi người 2 lá, dữ liệu chung không có lá nào`)
    const end = Date.now() + 150000
    while (Date.now() < end) {
      const x = await g()
      if (x.phase === 'settle' || x.phase === 'over') break
      for (const [i, P] of pages.entries()) {
        const big = P.locator('.xd-squeeze .xd-big:not(.xd-wait)')
        if (await big.count()) {
          await big.evaluate((e) => e.scrollIntoView({ block: 'center' })).catch(() => {})
          const b = await big.boundingBox().catch(() => null)
          if (!b) continue
          const Q = pages[1 - i]
          const side = peeled % 2
          const [x0, y0, x1, y1] = side ? [b.x + b.width / 2, b.y + b.height - 6, b.x + b.width * 0.44, b.y + b.height * 0.42] : [b.x + 5, b.y + b.height * 0.6, b.x + b.width * 0.72, b.y + b.height * 0.52]
          await P.mouse.move(x0, y0); await P.mouse.down()
          await P.mouse.move(x1, y1, { steps: 12 })
          await sleep(350)
          await shot(P, `peel-${side ? 'bottom' : 'side'}-${i ? 'phone' : 'pc'}`)
          if (!tossed && (await Q.locator('.xd-emote').count())) {
            assert((await Q.locator('.xd-nan').count()) > 0, 'xì dách: người kia thấy lá bài đang được nặn')
            await Q.locator('.xd-emote >> nth=0').click()
            await P.locator('.xd-hit-big').waitFor({ timeout: 5000 })
            assert(true, 'xì dách: thổi phù thì người đang nặn thấy ngay')
            tossed = true
            await shot(P, 'blow')
          }
          await P.mouse.move(side ? x1 : b.x + b.width * 1.15, side ? b.y - b.height * 0.1 : y1, { steps: 6 })
          await P.mouse.up()
          await sleep(350)
          peeled++
          continue
        }
        const draw = P.getByRole('button', { name: 'Rút thêm', exact: true })
        if (!(await draw.count())) continue
        const pts = Number((await P.textContent('.xd-total')).match(/\d+/)?.[0] ?? 21)
        const check = P.locator('.xd-check')
        await shot(P, `choose-${i ? 'phone' : 'pc'}`)
        if (pts < 17 && (await draw.isEnabled())) { await draw.click(); draws++ }
        else if (await check.count()) { await shot(P, `check-${i ? 'phone' : 'pc'}`); await check.first().click(); checked++ }
        else {
          const stand = P.locator('.xd-acts .btn >> nth=1')
          if (await stand.isEnabled().catch(() => false)) await stand.click().catch(() => {})
          await sleep(300)
          const y = await g()
          if (y.done[i] && !y.shown?.[i] && y.phase !== 'open') { hid++; assert(!JSON.stringify(y).includes('"card'), 'xì dách: dằn rồi mà bài vẫn kín') }
        }
        await sleep(250)
      }
      for (const [i, P] of pages.entries()) if ((await g()).phase === 'bank' && (await P.locator('.xd-spot').count())) await shot(P, `watch-${i ? 'phone' : 'pc'}`)
      for (const [i, P] of pages.entries()) { const q = P.locator('.xd-guess .btn >> nth=0'); if (await q.count()) { await shot(P, `guess-${i ? 'phone' : 'pc'}`); await q.click({ timeout: 1000 }).catch(() => {}) } }
      await sleep(150)
    }
    const x = await g()
    assert(x.phase === 'settle', `xì dách ván ${round}: tính xu`)
    const sh = [0, 1, 2].map((p) => Object.values(x.shown[p]))
    const flat = sh.flat()
    assert(new Set(flat).size === flat.length && sh.every((h, p) => h.length === x.cnt[p]), `xì dách ván ${round}: mọi bài đã lật, không trùng lá nào (${flat.length} lá)`)
    assert(x.delta.reduce((a, b) => a + b, 0) === 0, `xì dách ván ${round}: xu ăn thua cân nhau (${x.delta.slice(0, 3)})`)
    await sleep(900)
    await shot(A, `settle-pc`); await shot(B, `settle-phone`)
    for (const P of pages) await P.locator('.xd-result .btn').click()
  }
  await A.waitForSelector('.xd-over')
  await sleep(600)
  await A.screenshot({ path: `${OUT}/xidach-over.png` }); await B.screenshot({ path: `${OUT}/xidach-over-phone.png` })
  assert((await groom(B)).status === 'over', `xì dách: hết buổi (nặn ${peeled} lá, rút ${draws}, dằn kín ${hid}, xét ${checked})`)
  for (const P of pages) await P.context().close()
}

/** Xì Dách: 8 ghế; một người thoát giữa ván thì bàn vẫn chạy tiếp, người còn lại không bấm gì vẫn tự đi khi hết giờ */
async function playSqueezeDrop() {
  const { A, others } = await setup('/xi-dach', 3, 1)
  for (let i = 3; i < 8; i++) { await A.locator(`.gh-seat >> nth=${i} >> text=Thêm máy`).click(); await sleep(250) }
  await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  const g = async (P = A) => (await groom(P)).g
  const until = async (f, m, ms = 90000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(250)) if (await f()) return assert(true, m); assert(false, m) }
  await until(async () => (await g()).phase === 'play', 'xì dách 8 ghế: không ai đặt, không ai kinh thì vẫn tự chia')
  await sleep(1500)
  await A.screenshot({ path: `${OUT}/xidach-eight.png` }); await others[0].screenshot({ path: `${OUT}/xidach-eight-phone.png` })
  await others[1].context().close()
  await until(async () => (await g()).phase === 'settle', 'xì dách 8 ghế: có người thoát và hai người bỏ máy, ván vẫn xong', 220000)
  const x = await g()
  assert(x.seats.every((p) => Object.values(x.shown[p] || {}).length === x.cnt[p]), 'xì dách 8 ghế: bài người vắng cũng được lật')
  assert([0, 1].every((p) => x.shown[p].length), 'xì dách: người để quên máy vẫn được đi thay')
  await A.screenshot({ path: `${OUT}/xidach-eight-settle.png` }); await others[0].screenshot({ path: `${OUT}/xidach-eight-settle-phone.png` })
  await until(async () => (await g()).round === 2, 'xì dách 8 ghế: tự sang ván kế')
  for (const P of [A, others[0]]) await P.context().close()
}

async function playAdmin() {
  log('== Trang quản trị ==')
  const dbUrl = (p) => `http://127.0.0.1:9000/${p}.json?ns=demo-cacangua`
  // emulator chỉ nạp luật cho namespace mặc định, nên nạp luật thật cho namespace của bản thử
  const rules = await fetch(dbUrl('.settings/rules'), { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: readFileSync('database.rules.json', 'utf8') })
  assert(rules.ok, 'quản trị: nạp luật database thật')
  const put = await fetch(dbUrl('adminKey'), { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify('mat-khau-thu-nghiem') })
  assert(put.ok, 'quản trị: đặt adminKey như trong Firebase Console')
  const T = await player('Tu')
  await T.goto(BASE + '/admin')
  await T.waitForSelector('input[type=password]', { timeout: 20000 })
  assert((await T.locator('.ad').count()) === 0, 'quản trị: chưa nhập mật khẩu thì không thấy số liệu')
  await T.fill('input[type=password]', 'sai-mat-khau-roi')
  await T.click('text=Mở trang quản trị')
  await T.waitForSelector('.error')
  await T.screenshot({ path: `${OUT}/admin-login.png` })
  await T.fill('input[type=password]', ' mat-khau-thu-nghiem ') // khoảng trắng thừa vẫn vào được
  await T.click('text=Mở trang quản trị')
  await T.waitForSelector('.ad')
  const cells = (k) => T.locator(`tr[data-kind=${k}] td:not(.ad-barcol)`).allTextContents().then((x) => x.join(','))
  const wait = async (f, m) => {
    for (let i = 0; i < 50; i++) { if (await f()) return assert(true, m); await sleep(200) }
    assert(false, m)
  }
  assert((await cells('keoco')) === '0,0,0', 'quản trị: chưa ai chơi thì hiện 0')
  // Kéo Co 2 người đang đấu, cờ cá ngựa 2 người ở phòng chờ
  const K = await setup('/keo-co', 2)
  const C = await setup('/', 2)
  await wait(async () => (await cells('keoco')) === '0,2,0' && (await cells('cangua')) === '0,2,0', 'quản trị: hai phòng chờ, mỗi phòng 2 người')
  await K.A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
  await wait(async () => (await cells('keoco')) === '2,0,0', 'quản trị: bắt đầu ván thì chuyển sang đang chơi')
  assert((await T.textContent('.ad-rooms')).includes(K.code), 'quản trị: thấy mã phòng đang chơi')
  const plays = (k) => T.locator(`li[data-plays=${k}] b`).allTextContents().then((x) => x.join())
  await wait(async () => (await plays('keoco')) === '1 ván' && (await plays('cangua')) === '', 'quản trị: ván Kéo Co vừa bắt đầu được tính một lượt chơi')
  await C.A.getByRole('button', { name: 'Bắt đầu ván' }).click()
  await wait(async () => (await plays('cangua')) === '1 ván', 'quản trị: cờ cá ngựa cũng được tính')
  await T.screenshot({ path: `${OUT}/admin.png`, fullPage: true })
  await T.setViewportSize({ width: 390, height: 844 })
  assert(await T.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.ad-scroll')].every((x) => x.scrollWidth <= x.clientWidth)), 'quản trị: vừa màn hình điện thoại')
  await T.screenshot({ path: `${OUT}/admin-phone.png`, fullPage: true })
  await K.others[0].context().close()
  await wait(async () => (await cells('keoco')) === '1,0,0', 'quản trị: một người đóng trang thì số giảm ngay')
  await K.A.context().close()
  await wait(async () => (await cells('keoco')) === '0,0,0', 'quản trị: phòng bỏ dở không còn tính là đang chơi')
  await T.reload()
  await T.waitForSelector('.ad', { timeout: 20000 })
  assert(true, 'quản trị: mở lại trang không phải nhập lại mật khẩu')
  await wait(async () => (await plays('keoco')) === '1 ván', 'quản trị: lượt chơi vẫn còn sau khi phòng đã trống')
  await T.click('text=Khoá máy này')
  await T.waitForSelector('input[type=password]')
  assert(true, 'quản trị: khoá lại được')
  for (const P of [C.A, ...C.others, T]) await P.context().close()
}

try {
  // trang chủ cờ cá ngựa có dải sảnh, link sang game khác
  const H = await player('home')
  await H.goto(BASE + '/')
  assert(await H.locator('.gh-strip a[href="/o-an-quan"]').count(), 'trang cờ cá ngựa có link sang sảnh')
  for (const p of ['/ho-mot', '/chiec-la-cuoi-cung']) {
    await H.goto(BASE + p)
    assert((await H.textContent('h1')).includes(HOMOT.NAME), `link cũ ${p} vẫn mở đúng game`)
  }
  await H.goto(BASE + HOMOT.PATH)
  assert((await H.textContent('h1')).includes(HOMOT.NAME), `link riêng ${HOMOT.PATH} mở đúng game`)
  await H.screenshot({ path: `${OUT}/homot-home.png` })
  await H.context().close()
  if (!process.env.ONLY || process.env.ONLY === 'bannha' || process.env.ONLY === 'oanquan') await playHouses()
  if (!process.env.ONLY || process.env.ONLY === 'oanquan') await playTurnBased('/o-an-quan', 'oanquan')
  if (!process.env.ONLY || process.env.ONLY === 'homot') await playTurnBased(HOMOT.PATH, 'homot')
  if (!process.env.ONLY || process.env.ONLY === 'baucua') await playTurnBased('/bau-cua', 'baucua', 2, async (A) => { await A.selectOption('.gh-opts select >> nth=0', '5') })
  if (!process.env.ONLY || process.env.ONLY === 'baucua' || process.env.ONLY === 'baucua-tay') await playBauCuaHands()
  if (!process.env.ONLY || process.env.ONLY === 'masoi') await playTurnBased('/ma-soi', 'masoi', 3, async (A) => { await A.selectOption('.gh-opts select >> nth=0', '60') })
  if (!process.env.ONLY || process.env.ONLY === 'keoco') {
    await Promise.all([playTug('solo', 2, 0), playTug('team', 3, 3)])
    await playTug('solo', 4, 0)
  }
  if (!process.env.ONLY || process.env.ONLY === 'baobo') {
    await playSacks(1, 1)
    await playSacks(5, 3)
  }
  if (!process.env.ONLY || process.env.ONLY === 'bancung') await playBows()
  if (!process.env.ONLY || process.env.ONLY === 'noitu') await playWords()
  // Đoán Bài Hát đã gỡ khỏi sảnh (22/12): if (!process.env.ONLY || process.env.ONLY === 'doannhac') await playSongs()
  // Đoán Bài Hát đã gỡ khỏi sảnh (22/12): if (!process.env.ONLY || process.env.ONLY === 'doannhac' || process.env.ONLY === 'doannhac-nghe') await playSongsListen()
  // Đoán Bài Hát đã gỡ khỏi sảnh (22/12): if (!process.env.ONLY || process.env.ONLY === 'doannhac' || process.env.ONLY === 'doannhac-host') await playSongsHost()
  if (!process.env.ONLY || process.env.ONLY === 'giandiep') await Promise.all([playSpy(0), playSpy(4)])
  if (!process.env.ONLY || process.env.ONLY === 'datbom') await Promise.all([playBombs(), playBombsDrop()])
  if (!process.env.ONLY || process.env.ONLY === 'tatlon') await Promise.all([playCans(), playCansDrop()])
  if (!process.env.ONLY || process.env.ONLY === 'caulong') await Promise.all([playShuttle(), playShuttleDouble(), playShuttleQueue(), playShuttleAuto()])
  if (!process.env.ONLY || process.env.ONLY === 'cuopco') await Promise.all([playFlag(), playFlagDrop()])
  if (!process.env.ONLY || process.env.ONLY === 'nammuoi') await Promise.all([playHide(), playHideDrop()])
  if (!process.env.ONLY || process.env.ONLY === 'sungnuoc') await Promise.all([playWater(), playWaterDrop()])
  if (!process.env.ONLY || process.env.ONLY === 'banbi') await Promise.all([playMarbles(), playMarblesModes(), playMarblesPranks().then(playMarblesDrop)])
  if (!process.env.ONLY || process.env.ONLY === 'xidach') await Promise.all([playSqueeze(), playSqueezeDrop()])
  if (!process.env.ONLY || process.env.ONLY === 'tiphu') await Promise.all([playRich(), playRichFull(), process.env.OLD_BASE && playRichFull(process.env.OLD_BASE)])
  if (!process.env.ONLY || process.env.ONLY === 'covua') await Promise.all([playChess(), playChessBot()])
  if (!process.env.ONLY || process.env.ONLY === 'caro') await Promise.all([playCaro(), playCaroBot()])
  if (!process.env.ONLY || process.env.ONLY === 'loto') await Promise.all([playLoto(), playLotoBot()])
  if (!process.env.ONLY || process.env.ONLY === 'cotuong') await Promise.all([playXiangqi(), playXiangqiBot()])
  if (!process.env.ONLY || process.env.ONLY === 'vedoan') await playDraw()
  if (!process.env.ONLY || process.env.ONLY === 'vedoan-may') await playDrawBots()
  // chạy cuối vì nạp luật thật cho cả emulator
  if (!process.env.ONLY || process.env.ONLY === 'admin') await playAdmin()
} catch (e) {
  ok = false
  console.log(e)
}
await browser.close()
if (errors.length) { ok = false; console.log('LỖI CONSOLE:\n' + errors.slice(0, 20).join('\n')) }
console.log(ok ? 'SẢNH GAME ĐẠT ✅' : 'SẢNH GAME CHƯA ĐẠT ❌')
process.exit(ok ? 0 : 1)
