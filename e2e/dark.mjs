// Chế độ tối: mở mọi game (trang chủ, phòng chờ, lúc chơi) ở cỡ máy tính và điện thoại, chụp ảnh và soi chữ khó đọc.
// Chạy: E2E_SCRIPT=e2e/dark.mjs npm run cloud    (ONLY=covua,tiphu để thử vài game, THEME=light để so bản sáng)
import { chromium } from 'playwright-core'
import { mkdirSync, readFileSync } from 'node:fs'
const BASE = (process.env.BASE || 'http://127.0.0.1:4173').replace(/\/$/, '')
const THEME = process.env.THEME || 'dark'
const OUT = `e2e/shots/${THEME}`
mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const homot = readFileSync('src/games/homot/name.ts', 'utf8').match(/HOMOT_PATH = '([^']+)'/)[1]
const GAMES = [...readFileSync('src/hub/games.ts', 'utf8').matchAll(/kind: '(\w+)', path: ('([^']+)'|HOMOT_PATH)/g)].map((m) => [m[1], m[3] || homot])
const only = process.env.ONLY?.split(',')
const problems = []
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--mute-audio', '--enable-unsafe-swiftshader'] })

async function open(vp, touch) {
  const ctx = await browser.newContext({ viewport: vp, ...(touch ? { hasTouch: true, isMobile: true } : {}) })
  await ctx.addInitScript((t) => {
    localStorage.setItem('ccn_cau_view', '2d')
    localStorage.setItem('ccn_view', '2d')
    if (!localStorage.getItem('ccn_theme')) localStorage.setItem('ccn_theme', t)
  }, THEME)
  const p = await ctx.newPage()
  p.on('pageerror', (e) => problems.push(`[lỗi trang] ${e.message}`))
  return p
}

/** Chữ có tương phản dưới 3 so với nền phẳng gần nhất (bỏ qua chữ nằm trên hình, canvas hoặc nền chuyển màu) */
const audit = (page) =>
  page.evaluate(() => {
    const parse = (c) => {
      const n = (c.match(/-?[\d.]+(?:e-?\d+)?/g) || []).map(Number)
      if (c.startsWith('color(srgb')) return [n[0] * 255, n[1] * 255, n[2] * 255, n[3] ?? 1]
      return /^rgb/.test(c) ? [n[0], n[1], n[2], n[3] ?? 1] : null
    }
    const lum = (c) => {
      const f = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2])
    }
    const out = new Set()
    for (const el of document.querySelectorAll('body *')) {
      if (el instanceof SVGElement || el.tagName === 'CANVAS') continue
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      if (!r.width || !r.height || cs.visibility === 'hidden') continue
      const field = el.matches('input, select, textarea')
      const text = field ? el.value || el.placeholder : [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim()
      if (!text || !/[\p{L}\d]/u.test(text)) continue
      const layers = []
      let skip = false
      let op = 1
      for (let e = el; e; e = e.parentElement) {
        const s = getComputedStyle(e)
        op *= +s.opacity
        if (layers.at(-1)?.[3] >= 1) continue
        if (s.backgroundImage !== 'none' && e !== document.body) skip = true
        const c = parse(s.backgroundColor)
        if (c && c[3] > 0) layers.push(c)
      }
      if (skip || op < 0.35) continue
      let bg = [27, 22, 18]
      for (const l of layers.reverse()) bg = bg.map((b, i) => l[i] * l[3] + b * (1 - l[3]))
      const fg = parse(cs.color)
      if (!fg) continue
      const a = lum(fg), b = lum(bg)
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
      if (ratio < (el.closest(':disabled') ? 2 : 3)) out.add(`${ratio.toFixed(2)} ${el.tagName.toLowerCase()}.${el.className} "${text.slice(0, 24)}" chữ ${cs.color} nền rgb(${bg.map(Math.round)})`)
    }
    if (document.documentElement.scrollWidth > innerWidth + 1) out.add(`tràn ngang ${document.documentElement.scrollWidth} > ${innerWidth}`)
    return [...out]
  })
// chữ trắng trên nền màu của game, toạ độ mờ trên bàn cờ vua, số trong vòng đếm giờ (nền là hình SVG): giống hệt bản sáng
const KNOWN = /gh-hub-go|gh-pill|-av "|db-bomb|small\.(rk|fl) |ms-reveal-role|tl-(sub|keeper)|\bb\. "\d+" chữ rgb\((47, 33, 64|58, 42, 20)\)/
async function shot(page, name) {
  for (const x of (await audit(page)).filter((x) => !KNOWN.test(x))) problems.push(`[${name}] ${x}`)
  await page.screenshot({ path: `${OUT}/${name}.png` })
}

const VIEWS = [['pc', { width: 1280, height: 860 }, false], ['dt', { width: 360, height: 740 }, true]]

if (!only) {
  // nút bật tắt: bấm thì đổi màu, tải lại vẫn nhớ, bấm lại thì về màu sáng
  const p = await open({ width: 390, height: 844 }, true)
  await p.goto(BASE + '/sanh')
  const theme = () => p.evaluate(() => document.documentElement.dataset.theme)
  const first = await theme()
  await p.click('.theme-btn')
  const second = await theme()
  await p.reload()
  if (second !== (first === 'dark' ? 'light' : 'dark')) problems.push(`nút không đổi chế độ: ${first} → ${second}`)
  if (((await theme()) || 'light') !== second) problems.push('tải lại không nhớ chế độ')
  await p.context().close()
  for (const [v, vp, touch] of VIEWS) {
    const q = await open(vp, touch)
    await q.goto(BASE + '/sanh')
    await sleep(500)
    await shot(q, `sanh-${v}`)
    await q.context().close()
  }
}

async function play([kind, path], [v, vp, touch]) {
  const p = await open(vp, touch)
  try {
    await p.goto(BASE + path)
    await p.fill('input[placeholder="Nhập tên hiển thị"]', 'An')
    await sleep(300)
    await shot(p, `${kind}-1-chu-${v}`)
    await p.click('text=Tạo phòng mới')
    await p.waitForSelector('.code b', { timeout: 20000 })
    for (let i = 0; i < 5; i++) {
      const b = p.locator('button:visible', { hasText: 'Thêm máy' }).first()
      if (!(await b.count())) break
      await b.click()
      await sleep(350)
    }
    await shot(p, `${kind}-2-cho-${v}`)
    await p.locator('button:visible', { hasText: /^Bắt đầu( ván)?$/ }).first().click()
    for (const [i, ms] of [1500, 7000, 9000].entries()) {
      await sleep(ms)
      if (i) await p.evaluate(() => window.__ccnBotMove?.()).catch(() => {})
      await sleep(500)
      await shot(p, `${kind}-${3 + i}-choi-${v}`)
    }
  } catch (e) {
    problems.push(`[${kind}-${v}] ${String(e.message).split('\n')[0]}`)
  }
  await p.context().close()
}
// 3 game chạy cùng lúc cho nhanh
const queue = GAMES.filter((g) => !only || only.includes(g[0])).flatMap((g) => VIEWS.map((v) => [g, v]))
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let q; (q = queue.shift()); ) await play(...q)
}))
await browser.close()
const uniq = [...new Set(problems)]
console.log(uniq.length ? 'CẦN XEM LẠI:\n' + uniq.join('\n') : 'CHẾ ĐỘ TỐI ĐẠT ✅')
process.exitCode = uniq.length ? 1 : 0
