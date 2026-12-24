// Chọn nhân vật: ở mọi game, một máy tính và một điện thoại chọn hai nhân vật khác nhau, cả hai cùng thấy trong phòng chờ và lúc chơi.
// Chạy: E2E_SCRIPT=e2e/look.mjs npm run cloud    (ONLY=tiphu,covua để thử vài game). Ảnh ở e2e/shots/look
import { chromium } from 'playwright-core'
import { mkdirSync, readFileSync } from 'node:fs'
const BASE = (process.env.BASE || 'http://127.0.0.1:4173').replace(/\/$/, '')
const OUT = 'e2e/shots/look'
mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const homot = readFileSync('src/games/homot/name.ts', 'utf8').match(/HOMOT_PATH = '([^']+)'/)[1]
const GAMES = [...readFileSync('src/hub/games.ts', 'utf8').matchAll(/kind: '(\w+)', path: ('([^']+)'|HOMOT_PATH)/g)].map((m) => [m[1], m[3] || homot])
const only = process.env.ONLY?.split(',')
const problems = []
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--mute-audio', '--enable-unsafe-swiftshader'] })
const code = (char, hat, face) => 1 + char + 14 * (hat + 10 * face)

async function open(vp, touch, tag) {
  const ctx = await browser.newContext({ viewport: vp, ...(touch ? { hasTouch: true, isMobile: true } : {}) })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => problems.push(`[${tag}] lỗi trang: ${e.message}`))
  return p
}
const looks = (p) => p.evaluate(() => {
  const r = window.__ccnGRoom || window.__ccnRoom
  const o = r?.opts || r?.settings || {}
  return Object.keys(o).filter((k) => k.startsWith('lk_')).map((k) => o[k]).sort((a, b) => a - b).join()
})
async function until(f, what, ms = 12000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) if (await f()) return true
  problems.push('không đạt: ' + what)
  return false
}
/** Chọn trong khung nhân vật theo tên */
async function pick(p, names) {
  if (!(await p.locator('.lk-panel').count())) await p.click('.lk-head')
  for (const [row, name] of names) await p.locator(`[aria-label="${row}"] [aria-label="${name}"]`).click()
}

async function play([kind, path]) {
  const A = await open({ width: 1280, height: 860 }, false, kind + '-pc')
  const B = await open({ width: 390, height: 780 }, true, kind + '-dt')
  try {
    await A.goto(BASE + path)
    await A.fill('input[placeholder="Nhập tên hiển thị"]', 'An')
    await pick(A, [['Nhân vật', 'Hổ'], ['Đội đầu', 'Nón lá'], ['Đeo mặt', 'Kính râm']])
    if (kind === 'tiphu') await A.screenshot({ path: `${OUT}/${kind}-0-chu.png`, fullPage: true })
    await A.click('text=Tạo phòng mới')
    await A.waitForSelector('.code b', { timeout: 20000 })
    const room = await A.evaluate(() => new URLSearchParams(location.search).get('room'))
    await B.goto(BASE + '/sanh')
    await B.evaluate(() => localStorage.setItem('ccn_name', 'Bình'))
    await B.goto(`${BASE}${path}?room=${room}`)
    await B.waitForSelector('.code b', { timeout: 20000 })
    const sit = B.locator('button:visible', { hasText: /^(Ngồi đây|Chọn ghế)$/ }).first()
    await sit.waitFor({ timeout: 6000 }).then(() => sit.click()).catch(() => {})
    // chọn ngay trong phòng chờ
    await pick(B, [['Nhân vật', 'Thỏ'], ['Đội đầu', 'Mũ Noel']])
    const both = [code(8, 1, 2), code(1, 8, 0)].sort((a, b) => a - b).join()
    await until(async () => (await looks(A)) === both && (await looks(B)) === both, `${kind}: hai máy cùng thấy hai nhân vật (${await looks(A)} | ${await looks(B)}, cần ${both})`)
    for (const [n, p] of [['pc', A], ['dt', B]]) if ((await p.locator('.gh-seat .lk-icon, .seat .lk-icon').count()) !== 2) problems.push(`${kind}-${n}: phòng chờ thiếu hình nhân vật`)
    if (kind === 'tiphu') {
      await B.screenshot({ path: `${OUT}/${kind}-1-cho-dt.png`, fullPage: true })
      // đổi về theo ghế rồi chọn lại, tải lại trang vẫn nhớ
      await B.click('.lk-foot >> text=Theo màu ghế')
      await until(async () => (await looks(A)) === String(code(8, 1, 2)), 'bỏ chọn thì máy kia thấy bỏ')
      await pick(B, [['Nhân vật', 'Thỏ'], ['Đội đầu', 'Mũ Noel']])
      await until(async () => (await looks(A)) === both, 'chọn lại')
      await B.reload()
      await until(async () => (await looks(B)) === both && (await B.locator('.lk-text small').textContent()) === 'Thỏ, mũ noel', 'tải lại vẫn nhớ nhân vật')
    }
    await B.click('.lk-head').catch(() => {})
    for (let i = 0; i < 4; i++) {
      const b = A.locator('button:visible', { hasText: 'Thêm máy' }).first()
      if (!(await b.count())) break
      await b.click()
      await sleep(350)
    }
    await A.locator('button:visible', { hasText: /^Bắt đầu( ván)?$/ }).first().click()
    for (const [i, ms] of [3500, 6000, 9000].entries()) {
      await sleep(ms)
      await A.evaluate(() => scrollTo(0, 0))
      await A.screenshot({ path: `${OUT}/${kind}-${2 + i}-pc.png` })
      await B.screenshot({ path: `${OUT}/${kind}-${2 + i}-dt.png` })
    }
    if ((await looks(A)) !== both) problems.push(`${kind}: vào ván thì mất nhân vật`)
  } catch (e) {
    problems.push(`[${kind}] ${String(e.message).split('\n')[0]}`)
  }
  await A.context().close()
  await B.context().close()
  console.log('xong', kind)
}
const queue = GAMES.filter((g) => !only || only.includes(g[0]))
await Promise.all(Array.from({ length: 2 }, async () => {
  for (let q; (q = queue.shift()); ) await play(q)
}))
await browser.close()
console.log(problems.length ? 'CẦN XEM LẠI:\n' + problems.join('\n') : 'NHÂN VẬT ĐẠT ✅')
process.exitCode = problems.length ? 1 : 0
