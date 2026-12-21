// Máy chủ không với tới được → phải hiện thông báo thân thiện, không treo
import { chromium } from 'playwright-core'
const BASE = process.env.BASE || 'http://127.0.0.1:4173/'
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const p = await b.newPage()
await p.goto(BASE)
await p.fill('input[placeholder="Nhập tên hiển thị"]', 'Test')
await p.getByRole('button', { name: /Tạo phòng/ }).click()
const t0 = Date.now()
await p.waitForFunction(() => /máy chủ|kết nối/i.test(document.body.innerText), null, { timeout: 30000 })
const msg = await p.evaluate(() => [...document.querySelectorAll('.err, .net-banner, .net-msg, p, div')].map((e) => e.textContent).find((t) => /máy chủ|kết nối/i.test(t || '') && (t || '').length < 200))
console.log('thông báo sau', Math.round((Date.now() - t0) / 1000), 's:', msg)
const stillUsable = await p.getByRole('button', { name: /Tạo phòng/ }).isEnabled()
console.log('nút Tạo phòng dùng lại được:', stillUsable)
await b.close()
if (!stillUsable) process.exit(1)
console.log('BUSY ĐẠT ✅')
