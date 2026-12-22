// Cờ VITE_NET và công tắc khẩn: phòng mới nằm đúng chỗ, quay về Firebase không cần build lại, phòng đang chơi không bị ảnh hưởng.
// Cần ba bản build đang chạy và cả hai máy chủ thử: xem e2e/net.sh
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
const [CF, FB, LIST] = [4181, 4182, 4183].map((p) => `http://127.0.0.1:${p}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const check = (c, m) => { if (!c) throw new Error('SAI: ' + m); console.log('  ✓', m) }
// luật thật và mật khẩu quản trị, như trên Firebase thật
const fb = async (path, body) => {
  const r = await fetch(`http://127.0.0.1:9000/${path}.json?ns=demo-cacangua`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body })
  if (!r.ok) throw new Error('không ghi được ' + path)
}
await fb('.settings/rules', readFileSync('database.rules.json', 'utf8'))
await fb('adminKey', JSON.stringify('mat-khau-thu-nghiem'))
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--mute-audio'] })

/** Mở trang, ghi lại đã gọi tới máy chủ nào */
async function open(url) {
  const p = await (await browser.newContext({ viewport: { width: 1000, height: 800 } })).newPage()
  p.hit = { firebase: 0, cloud: 0 }
  const note = (u) => { if (/127\.0\.0\.1:(9000|9099)/.test(u)) p.hit.firebase++; if (/127\.0\.0\.1:8787/.test(u)) p.hit.cloud++ }
  p.on('request', (r) => note(r.url()))
  p.on('websocket', (w) => note(w.url()))
  await p.goto(url)
  return p
}
async function create(base, path) {
  const p = await open(base + path)
  await p.fill('input[placeholder="Nhập tên hiển thị"]', 'An')
  await p.click('text=Tạo phòng mới')
  await p.waitForURL(/room=/, { timeout: 30000 })
  p.code = new URL(p.url()).searchParams.get('room')
  await p.waitForSelector(`text=${p.code}`)
  await sleep(1500)
  return p
}

const a = await create(CF, '/keo-co')
check(a.code.length === 6 && a.hit.firebase === 0, `cf: Kéo Co ở Cloudflare (${a.code}), không gọi Firebase lần nào`)
const c = await create(CF, '/')
check(c.code.length === 6 && c.hit.firebase === 0, `cf: Cờ Cá Ngựa ở Cloudflare (${c.code}), không gọi Firebase lần nào`)
const f = await create(FB, '/bau-cua')
check(f.code.length === 5 && f.hit.cloud === 0, `fb: Bầu Cua ở Firebase (${f.code}), không gọi Cloudflare lần nào`)
const f2 = await create(FB, '/')
check(f2.code.length === 5 && f2.hit.cloud === 0, `fb: Cờ Cá Ngựa ở Firebase (${f2.code}), không gọi Cloudflare lần nào`)
const l1 = await create(LIST, '/bau-cua')
const l2 = await create(LIST, '/keo-co')
check(l1.code.length === 6 && l2.code.length === 5, `không đặt cờ: theo danh sách game (${l1.code}, ${l2.code})`)

const T = await open(LIST + '/admin')
await T.fill('input[type=password]', 'mat-khau-thu-nghiem')
await T.click('text=Mở trang quản trị')
const box = T.locator('[data-testid=fallback]')
await box.waitFor({ timeout: 20000 })
await box.getByRole('button', { name: 'Đưa phòng mới về Firebase' }).click()
await box.getByRole('button', { name: 'Đồng ý' }).click()
await box.locator('text=đang tạo phòng ở Firebase').waitFor()
await T.screenshot({ path: 'e2e/shots/net-admin.png', fullPage: true })
await sleep(3500)
const s = await create(LIST, '/bau-cua')
check(s.code.length === 5, `bật công tắc: phòng mới về Firebase, không build lại (${s.code})`)
const B = await open(LIST + '/bau-cua?room=' + l1.code)
await B.fill('input[placeholder="Nhập tên hiển thị"]', 'Bình')
await B.click('text=Vào phòng')
await l1.waitForSelector('text=Bình', { timeout: 15000 })
check(true, 'bật công tắc: phòng đang mở trên Cloudflare vẫn vào được')
await box.getByRole('button', { name: 'Dùng lại Cloudflare' }).click()
await box.getByRole('button', { name: 'Đồng ý' }).click()
await box.locator('text=tạo ở Cloudflare').waitFor()
await sleep(3500)
check((await create(LIST, '/bau-cua')).code.length === 6, 'tắt công tắc: phòng mới lại ở Cloudflare')

// máy chủ Cloudflare chết hẳn
const D = await open(LIST + '/bau-cua')
await D.route('http://127.0.0.1:8787/**', (r) => r.abort())
await D.fill('input[placeholder="Nhập tên hiển thị"]', 'An')
await D.click('text=Tạo phòng mới')
await D.waitForURL(/room=/, { timeout: 30000 })
check(new URL(D.url()).searchParams.get('room').length === 5, 'Cloudflare không trả lời: tự về Firebase')
await browser.close()
console.log('CỜ CHUYỂN MÁY CHỦ ĐẠT ✅')
process.exit(0)
