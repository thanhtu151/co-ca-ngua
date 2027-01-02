// Bánh Mì Đầu Hẻm: chơi thật nhiều ngày bằng cách bấm nút trên trang, ở điện thoại và máy tính.
// Chạy: npx vite build && npx vite preview --port 4173 & BASE=http://127.0.0.1:4173 node e2e/banhmi.mjs
import { existsSync, mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE || 'http://127.0.0.1:4173'
const DAYS = Number(process.env.DAYS || 3)
const OUT = 'e2e/shots/banhmi'
mkdirSync(OUT, { recursive: true })
const executablePath = [process.env.CHROME, '/opt/pw-browsers/chromium', '/usr/bin/google-chrome'].find((p) => p && existsSync(p))
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox', '--mute-audio'] })
const problems = []
const VIEWS = { phone: { width: 390, height: 780 }, small: { width: 360, height: 620 }, desktop: { width: 1366, height: 820 }, land: { width: 844, height: 390 } }
const only = process.env.ONLY?.split(',')

/** Nút tiếp theo nên bấm, đọc từ tình hình trên quầy */
const next = () => {
  const s = window.__bmShift
  if (s.over) return null
  if (s.trouble) return '.bm-trouble .btn'
  if (document.querySelector('.bm-pay')) {
    const i = s.seats.findIndex((c) => c?.phase === 'pay')
    const c = s.seats[i]
    if (!c) return null
    if (c.pay.by === 'so') return '.bm-pay .btn.primary'
    if (c.pay.by === 'qr') return c.pay.given === c.due ? '.bm-pay-act .btn.primary' : '.bm-pay-act .btn:not(.primary)'
    const sum = Number(/(\d+)k/.exec(document.querySelector('.bm-bill .sum').textContent)[1])
    const rest = c.pay.given - c.due - sum
    if (rest === 0) return '.bm-pay-act .btn.primary'
    if (rest < 0) return '.bm-pay-act .btn:not(.primary)'
    return `[data-note="${[200, 100, 50, 20, 10, 5, 2, 1].find((n) => n <= rest)}"]`
  }
  const pay = s.seats.findIndex((c) => c?.phase === 'pay')
  if (pay >= 0) return `[data-at="seat${pay}"]`
  if (s.seats.some((c) => c?.phase === 'wait' && c.items.some((x) => !x.tops && !x.done))) return '[data-at="cafe"]'
  const t = s.seats.map((c, i) => ({ c, i })).filter(({ c }) => c?.phase === 'wait').sort((a, b) => a.c.patience - b.c.patience)[0]
  if (!t) return null
  const want = t.c.items.find((x) => x.tops && !x.done).tops
  const g = s.grill.findIndex((l) => l && l.t >= 3.4)
  if (!s.build) return g >= 0 ? `[data-at="grill${g}"]` : s.grill.some(Boolean) ? null : '[data-at="basket"]'
  const bad = s.build.tops.find((x) => !want.includes(x))
  if (bad) return bad === 'trung' ? '.bm-dump' : `[data-at="${bad}"]`
  const miss = want.find((x) => !s.build.tops.includes(x))
  if (miss === 'trung' && s.pan[0] && s.pan[0].t < 3) return null
  if (miss === 'trung' && s.pan[0]?.t >= 8.5) return '[data-at="pan0"]'
  return miss ? `[data-at="${miss}"]` : `[data-at="seat${t.i}"]`
}

/** Không tràn ngang, không có nút nào nằm ngoài màn hình ở màn bán hàng */
async function fit(p, name, where) {
  const bad = await p.evaluate(() => {
    const out = []
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push('tràn ngang')
    for (const b of document.querySelectorAll('.bm-stall button')) {
      const r = b.getBoundingClientRect()
      if (b.closest('.bm-fire, .bm-bins, .bm-notes') && (r.width < 40 || r.height < 28)) out.push(`nút quá nhỏ ${Math.round(r.width)}×${Math.round(r.height)}: ` + (b.dataset.at || b.textContent))
      if (r.width && (r.left < -2 || r.right > innerWidth + 2 || (r.bottom > innerHeight + 2 && !b.closest('.bm-seats')) || r.top < 0)) out.push('nút ngoài màn hình: ' + (b.dataset.at || b.textContent.slice(0, 20)))
    }
    return out
  })
  for (const b of bad) problems.push(`[${name}] ${where}: ${b}`)
}

async function run(name) {
  const phone = name !== 'desktop'
  const ctx = await browser.newContext({ viewport: VIEWS[name], hasTouch: phone, isMobile: phone, deviceScaleFactor: 2 })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => problems.push(`[${name}] ${e.message}`))
  p.on('console', (m) => m.type() === 'error' && !/favicon|fonts|ERR_/.test(m.text()) && problems.push(`[${name}] ${m.text()}`))
  const shot = (n) => p.screenshot({ path: `${OUT}/${name}-${n}.png` })
  const press = async (sel) => {
    try {
      const at = p.locator(sel).first()
      await (phone ? at.tap({ timeout: 1500, force: sel.includes('seat') || sel.includes('trouble') }) : at.click({ timeout: 1500, force: sel.includes('seat') || sel.includes('trouble') }))
    } catch (e) {
      // nút vừa mất vì khách đi hoặc món vừa cháy thì thôi, còn lại là lỗi
      if (await p.locator(sel).count()) problems.push(`[${name}] không bấm được ${sel}: ${e.message.split('\n')[0]}`)
    }
  }
  if (process.env.SEED) await p.addInitScript((v) => localStorage.getItem('ccn_banhmi') || localStorage.setItem('ccn_banhmi', v), process.env.SEED)
  await p.goto(BASE + '/banh-mi')
  await p.waitForSelector('.bm-card')
  await p.waitForTimeout(500)
  await shot('0-nha')
  await fit(p, name, 'trang đầu')
  await press('.bm-card > .btn.primary')
  for (let d = 1; d <= DAYS; d++) {
    await p.waitForSelector('.bm-goods')
    await p.waitForTimeout(200)
    await p.screenshot({ path: `${OUT}/${name}-${d}-cho.png`, fullPage: true })
    await fit(p, name, `chợ ngày ${d}`)
    await press('.bm-go .btn')
    await p.waitForSelector('.bm-stall')
    const t0 = Date.now()
    const seen = new Set()
    while (await p.locator('.bm-stall').count()) {
      if (Date.now() - t0 > 300_000) { problems.push(`[${name}] ngày ${d} không kết thúc`); break }
      const now = await p.evaluate(() => {
        const s = window.__bmShift
        return s.trouble?.kind || (document.querySelector('.bm-pay') ? 'tien-' + (s.seats.find((c) => c?.phase === 'pay')?.pay.by ?? '') : s.build?.tops.length >= 2 && s.seats.filter((c) => c?.phase === 'wait').length > 1 ? 'ban' : '')
      })
      if (now && !seen.has(now)) {
        seen.add(now)
        await shot(`${d}-${now}`)
        await fit(p, name, `bán ngày ${d} (${now})`)
      }
      const sel = await p.evaluate(next)
      if (sel) await press(sel)
      await p.waitForTimeout(sel ? 130 : 200)
    }
    await p.waitForSelector('.bm-night')
    await p.waitForTimeout(200)
    await p.screenshot({ path: `${OUT}/${name}-${d}-toi.png`, fullPage: true })
    await fit(p, name, `tối ngày ${d}`)
    console.log(name, 'ngày', d, await p.locator('.bm-result').innerText().then((t) => t.replace(/\s*\n\s*/g, ' · ')))
    const up = p.locator('.bm-up:not([disabled])').first()
    if (await up.count()) await up.click()
    if (d < DAYS) await press('.bm-go .btn')
  }
  // mở lại trang thì còn nguyên quán
  await p.reload()
  const text = await p.locator('.bm-card > .btn.primary').innerText()
  if (!/ngày \d+/.test(text)) problems.push(`[${name}] mất bản lưu: ${text}`)
  await ctx.close()
}

await Promise.all(Object.keys(VIEWS).filter((v) => !only || only.includes(v)).map(run))
await browser.close()
console.log(problems.length ? 'LỖI:\n' + [...new Set(problems)].join('\n') : 'BÁNH MÌ ĐẠT ✅')
process.exitCode = problems.length ? 1 : 0
