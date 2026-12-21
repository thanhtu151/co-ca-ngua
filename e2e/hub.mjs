// Sảnh game: 3 game mới chơi online nhiều trình duyệt trên Firebase emulator
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
const BASE = (process.env.BASE || 'http://127.0.0.1:4173').replace(/\/$/, '')
const OUT = 'e2e/shots/hub'
mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a)
const errors = []
let ok = true
const assert = (c, m) => { if (!c) { ok = false; throw new Error('SAI: ' + m) } else log('  ✓', m) }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--mute-audio'] })
async function player(name, vp = { width: 1280, height: 860 }) {
  const ctx = await browser.newContext({ viewport: vp })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(`[${name}] ${e.message}`))
  p.on('console', (m) => m.type() === 'error' && !/favicon|fonts|firebase-public|ERR_|net::/.test(m.text()) && errors.push(`[${name}] ${m.text()}`))
  return p
}
const groom = (p) => p.evaluate(() => window.__ccnGRoom)

async function setup(path, n, phoneIdx = 1) {
  const A = await player('A')
  await A.goto(BASE + path)
  await A.fill('input[placeholder="Nhập tên hiển thị"]', 'An')
  await A.click('text=Tạo phòng mới')
  await A.waitForSelector('.code b', { timeout: 20000 })
  const code = (await A.textContent('.code b')).trim()
  const others = []
  for (let i = 1; i < n; i++) {
    const P = await player('P' + i, i === phoneIdx ? { width: 390, height: 844 } : undefined)
    await P.goto(BASE + path + '?room=' + code)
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

try {
  // trang chủ cờ cá ngựa có dải sảnh, link sang game khác
  const H = await player('home')
  await H.goto(BASE + '/')
  assert(await H.locator('.gh-strip a[href="/o-an-quan"]').count(), 'trang cờ cá ngựa có link sang sảnh')
  await H.goto(BASE + '/ho-mot')
  assert((await H.textContent('h1')).includes('Hô Một'), 'link riêng /ho-mot mở đúng game')
  await H.screenshot({ path: `${OUT}/homot-home.png` })
  await H.context().close()
  if (!process.env.ONLY || process.env.ONLY === 'oanquan') await playTurnBased('/o-an-quan', 'oanquan')
  if (!process.env.ONLY || process.env.ONLY === 'homot') await playTurnBased('/ho-mot', 'homot')
  if (!process.env.ONLY || process.env.ONLY === 'baucua') await playTurnBased('/bau-cua', 'baucua', 2, async (A) => { await A.selectOption('.gh-opts select >> nth=0', '5') })
  if (!process.env.ONLY || process.env.ONLY === 'masoi') await playTurnBased('/ma-soi', 'masoi', 3, async (A) => { await A.selectOption('.gh-opts select >> nth=0', '60') })
  if (!process.env.ONLY || process.env.ONLY === 'vedoan') await playDraw()
} catch (e) {
  ok = false
  console.log(e)
}
await browser.close()
if (errors.length) { ok = false; console.log('LỖI CONSOLE:\n' + errors.slice(0, 20).join('\n')) }
console.log(ok ? 'SẢNH GAME ĐẠT ✅' : 'SẢNH GAME CHƯA ĐẠT ❌')
process.exit(ok ? 0 : 1)
