// Lúc chuyển từ Firebase sang Cloudflare: phòng cũ (mã 5 chữ) vẫn vào được, phòng mới (mã 6 chữ) nằm trên Cloudflare,
// và máy chủ khởi động lại giữa ván thì mọi người tự nối lại, không mất ván. Cần cả Firebase emulator lẫn wrangler dev.
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
const BASE = 'http://127.0.0.1:4173'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const assert = (c, m) => { if (!c) throw new Error('SAI: ' + m); console.log('  ✓', m) }
const fb = (p, method = 'GET', body) => fetch(`http://127.0.0.1:9000/${p}.json?ns=demo-cacangua`, { method, headers: { Authorization: 'Bearer owner' }, body }).then((r) => r.json())
await fb('.settings/rules', 'PUT', readFileSync('database.rules.json', 'utf8'))
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--mute-audio'] })
const open = async (name, url) => {
  const p = await (await browser.newContext()).newPage()
  await p.goto(BASE + url)
  await p.fill('input[placeholder="Nhập tên hiển thị"]', name)
  return p
}
const until = async (f, m, ms = 15000) => {
  const end = Date.now() + ms
  while (Date.now() < end) { if (await f()) return assert(true, m); await sleep(200) }
  assert(false, m)
}
const seats = Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i, i ? false : { id: 'cu', name: 'Chủ cũ' }]))
await fb('grooms/CUCUC', 'PUT', JSON.stringify({ code: 'CUCUC', kind: 'keoco', hostId: 'cu', createdAt: Date.now(), status: 'lobby', seats, opts: { need: 2, mode: 'team' } }))
await fb('gpresence/CUCUC/cu', 'PUT', String(Date.now()))
const old = await open('Bình', '/keo-co?room=CUCUC')
await old.click('text=Vào phòng')
await until(async () => Object.values((await fb('grooms/CUCUC')).seats).some((s) => s && s.name === 'Bình'), 'phòng cũ trên Firebase vẫn vào được')

const A = await open('An', '/keo-co')
await A.click('text=Tạo phòng mới')
await A.waitForSelector('.code b')
const code = (await A.textContent('.code b')).trim()
assert(code.length === 6 && (await fb('grooms/' + code)) === null, 'phòng mới có mã 6 chữ, không nằm trên Firebase')
const B = await open('Chi', '/keo-co?room=' + code)
await B.click('text=Vào phòng')
const room = (p) => p.evaluate(() => window.__ccnGRoom)
await until(async () => (await room(A))?.seats.filter(Boolean).length === 2, 'hai người vào phòng mới')
await sleep(5500) // đủ lâu để phòng ghi xuống ổ
if (process.env.RESTART) {
  await fetch(process.env.RESTART)
  await sleep(1500)
  await B.selectOption('.gh-opts select >> nth=0', { index: 0 }).catch(() => {})
  await until(async () => (await room(A))?.seats.filter(Boolean).length === 2 && !(await A.evaluate(() => document.body.innerText.includes('Mất kết nối'))), 'máy chủ khởi động lại: cả hai tự nối lại, phòng còn nguyên', 30000)
}
await A.getByRole('button', { name: 'Bắt đầu', exact: true }).click()
await until(async () => (await room(B))?.status === 'playing', 'bắt đầu ván, máy kia nhận được')
await browser.close()
console.log('CHUYỂN NHÀ ĐẠT ✅')
