// Kiểm tra giao diện: chế độ sáng/tối × nhiều cỡ màn hình × mọi màn; tương phản chữ, tràn ngang, nút nhỏ, lỗi console
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'

const BASE = process.env.BASE || 'http://127.0.0.1:4173/'
const DB = 'http://127.0.0.1:9000'
const OUT = 'e2e/shots/ui'
mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const problems = []
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--mute-audio'] })

async function audit(page, label) {
  const res = await page.evaluate(() => {
    const out = { contrast: [], overflow: null, small: [] }
    const parse = (c) => {
      const m = c.match(/rgba?\(([^)]+)\)/)
      if (!m) return null
      const [r, g, b, a = 1] = m[1].split(',').map((x) => parseFloat(x))
      return { r, g, b, a }
    }
    const lum = ({ r, g, b }) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    }
    const bgOf = (el) => {
      let layers = []
      for (let e = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e)
        const c = parse(cs.backgroundColor)
        if (c && c.a > 0) {
          layers.push(c)
          if (c.a >= 1) break
        }
      }
      let base = { r: 244, g: 198, b: 78 } // nền trang
      for (const l of layers.reverse()) base = { r: l.r * l.a + base.r * (1 - l.a), g: l.g * l.a + base.g * (1 - l.a), b: l.b * l.a + base.b * (1 - l.a) }
      return base
    }
    const els = [...document.querySelectorAll('body *')].filter((el) => !(el instanceof SVGElement) && el.tagName !== 'CANVAS')
    for (const el of els) {
      const r = el.getBoundingClientRect()
      if (!r.width || !r.height) continue
      const cs = getComputedStyle(el)
      if (cs.visibility === 'hidden' || +cs.opacity < 0.2) continue
      const isField = el.matches('input, select, textarea')
      const hasText = isField ? !!(el.value || el.placeholder) : [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
      if (!hasText) continue
      const fg = parse(cs.color)
      const bg = bgOf(el)
      const L1 = lum(fg), L2 = lum(bg)
      const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)
      const dis = el.closest('button:disabled, select:disabled, .disabled')
      const min = dis ? 1.8 : 3
      if (ratio < min) out.contrast.push(`${el.tagName.toLowerCase()}.${el.className} "${(isField ? el.value || el.placeholder : el.textContent).trim().slice(0, 30)}" ratio ${ratio.toFixed(2)}`)
      if (isField && el.matches('input') && el.value) {
        if (ratio < 4.5) out.contrast.push(`INPUT text "${el.value}" ratio ${ratio.toFixed(2)}`)
      }
    }
    if (document.documentElement.scrollWidth > innerWidth + 1) out.overflow = `${document.documentElement.scrollWidth} > ${innerWidth}`
    for (const el of document.querySelectorAll('.home-card, .panel, .board-wrap, .topbar, .winner-banner, .seat, .join-row')) {
      const r = el.getBoundingClientRect()
      if (r.width && (r.right > innerWidth + 1 || r.left < -1)) out.overflow = (out.overflow || '') + ` ${el.className} [${Math.round(r.left)}..${Math.round(r.right)}]`
    }
    for (const b of document.querySelectorAll('button, input, select')) {
      if (+getComputedStyle(b).opacity === 0) continue
      const r = b.getBoundingClientRect()
      if (r.width && r.height && (r.height < 28 || r.width < 28) && innerWidth < 600) out.small.push(`${b.tagName} "${(b.textContent || b.value || '').trim().slice(0, 20)}" ${Math.round(r.width)}x${Math.round(r.height)}`)
    }
    return out
  })
  for (const c of res.contrast) problems.push(`[${label}] tương phản thấp: ${c}`)
  if (res.overflow) problems.push(`[${label}] tràn ngang: ${res.overflow}`)
  for (const s of res.small) problems.push(`[${label}] nút nhỏ: ${s}`)
  await page.screenshot({ path: `${OUT}/${label}.png` })
}

const VIEWS = { phone: { width: 360, height: 760 }, tablet: { width: 820, height: 1100 }, desktop: { width: 1366, height: 820 } }

for (const scheme of ['light', 'dark']) {
  for (const [vname, vp] of Object.entries(VIEWS)) {
    const tag = `${scheme}-${vname}`
    const mk = async () => {
      const ctx = await browser.newContext({ viewport: vp, colorScheme: scheme, isMobile: vname === 'phone', hasTouch: vname !== 'desktop' })
      const p = await ctx.newPage()
  await p.addInitScript(() => localStorage.setItem('ccn_view', '2d'))
      p.on('console', (m) => m.type() === 'error' && !/fonts|net::ERR/.test(m.text()) && problems.push(`[${tag}] console: ${m.text()}`))
      p.on('pageerror', (e) => problems.push(`[${tag}] pageerror: ${e.message}`))
      return p
    }
    const A = await mk()
    await A.goto(BASE)
    await A.fill('input[placeholder="Nhập tên hiển thị"]', 'Nguyễn Văn An')
    await A.fill('.join-row input', 'ABCDE')
    await audit(A, `${tag}-1-home`)
    await A.click('text=Tạo phòng mới')
    await A.waitForSelector('.code b')
    const code = (await A.textContent('.code b')).trim()
    const B = await mk()
    await B.goto(BASE + '?room=' + code)
    await B.fill('input[placeholder="Nhập tên hiển thị"]', 'Trần Thị Bình')
    await B.click('text=Vào phòng')
    await A.click('.seat >> nth=2 >> text=Thêm máy')
    await sleep(800)
    await audit(A, `${tag}-2-lobby-host`)
    await audit(B, `${tag}-3-lobby-guest`)
    await A.click('text=Bắt đầu ván')
    await sleep(1500)
    // cho đến lượt A và gieo
    for (let i = 0; i < 40; i++) {
      const roll = A.locator('button.fab-roll:visible, button.roll:visible').first()
      if (await roll.count()) { await roll.click(); break }
      const rb = B.locator('button.fab-roll:visible, button.roll:visible').first()
      if (await rb.count()) await rb.click().catch(() => {})
      const can = B.locator('g.piece.can')
      if (await can.count()) await can.first().click({ force: true }).catch(() => {})
      await sleep(400)
    }
    await sleep(1200)
    await audit(A, `${tag}-4-playing`)
    // ép kết thúc ván qua emulator để chụp màn thắng
    await fetch(`${DB}/rooms/${code}.json?ns=demo-cacangua`, { method: 'PATCH', body: JSON.stringify({ status: 'over' }) })
    const g = await (await fetch(`${DB}/rooms/${code}/game.json?ns=demo-cacangua`)).json()
    await fetch(`${DB}/rooms/${code}/game.json?ns=demo-cacangua`, { method: 'PATCH', body: JSON.stringify({ phase: 'over', winner: 0, seq: g.seq + 1 }) })
    await sleep(1500)
    await audit(A, `${tag}-5-winner-host`)
    await audit(B, `${tag}-6-winner-guest`)
    await A.context().close()
    await B.context().close()
  }
}
await browser.close()
const uniq = [...new Set(problems)]
console.log(uniq.length ? 'VẤN ĐỀ GIAO DIỆN:\n' + uniq.join('\n') : 'GIAO DIỆN ĐẠT ✅')
process.exitCode = uniq.length ? 1 : 0
