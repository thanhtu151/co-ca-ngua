// Ghép người chơi ngẫu nhiên bằng nhiều trình duyệt, với luật database thật.
// Chạy: npm run match (Firebase emulator)   E2E_SCRIPT=e2e/match.mjs npm run cloud (Cloudflare)
import { chromium } from 'playwright-core'
import { mkdirSync, readFileSync } from 'node:fs'
const BASE = (process.env.BASE || 'http://127.0.0.1:4173').replace(/\/$/, '')
const OUT = 'e2e/shots/match'
mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const errors = []
const check = (c, m) => { if (!c) throw new Error('SAI: ' + m); console.log(new Date().toISOString().slice(11, 19), '  ✓', m) }
if (!process.env.CLOUD) {
  const r = await fetch('http://127.0.0.1:9000/.settings/rules.json?ns=demo-cacangua', { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: readFileSync('database.rules.json', 'utf8') })
  if (!r.ok) throw new Error('không nạp được luật')
}
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--mute-audio'] })

async function person(name, path, phone) {
  const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1000, height: 800 }, deviceScaleFactor: Number(process.env.DSF) || 1 })
  await ctx.addInitScript(() => localStorage.setItem('ccn_view', '2d'))
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(`[${name}] ${e.message}`))
  p.on('console', (m) => m.type() === 'error' && !/favicon|fonts|firebase-public|ERR_|net::/.test(m.text()) && errors.push(`[${name}] ${m.text()}`))
  await p.goto(BASE + path)
  await p.fill('input[placeholder="Nhập tên hiển thị"]', name)
  return p
}
const quick = (p) => p.locator('.gh-quick').click()
const read = (p) => p.evaluate(() => { const r = window.__ccnGRoom || window.__ccnRoom; return r && { code: r.code, status: r.status, host: r.hostId, seats: r.seats.filter(Boolean) } })
const names = (r) => (r ? r.seats.map((s) => s.name).join() : '')
async function until(p, f, m, ms) {
  const t0 = Date.now()
  for (;;) {
    const r = await read(p)
    if (r && f(r)) return check(true, `${m} (${((Date.now() - t0) / 1000).toFixed(0)}s)`), r
    if (Date.now() - t0 > ms) { console.log(JSON.stringify(r)); check(false, m) }
    await sleep(200)
  }
}

async function scenario(path, tag) {
  const An = await person('An', path)
  await An.click('text=Tạo phòng mới')
  await An.waitForSelector('.code b', { timeout: 20000 })
  const mine = (await An.textContent('.code b')).trim()

  const Binh = await person('Bình', path)
  await quick(Binh)
  let b = await until(Binh, (r) => names(r) === 'Bình', `${tag}: chưa có ai thì được phòng riêng để chờ`, 20000)
  check(b.code !== mine, `${tag}: không bị ghép vào phòng rủ bạn của An`)
  await sleep(1500)
  await Binh.screenshot({ path: `${OUT}/${tag}-dang-tim.png` })
  await Binh.click('text=Chờ người thật')

  // An tự mở cửa thì người lạ mới vào được, và phòng vẫn đợi An bắt đầu
  {
    const Khoa = await person('Khoa', path)
    await An.click('text=Cho người lạ vào')
    await sleep(800)
    await An.screenshot({ path: `${OUT}/${tag}-mo-cua.png` })
    // Bình đang chờ một mình ở phòng mới hơn nên cũng được dời sang phòng của An
    await until(An, (r) => /Bình/.test(names(r)), `${tag}: An bật "Cho người lạ vào" thì Bình được ghép sang`, 20000)
    await quick(Khoa)
    await until(An, (r) => /Khoa/.test(names(r)), `${tag}: người bấm Chơi ngay vào được phòng An đã mở`, 20000)
    await sleep(23000)
    check((await read(An)).status === 'lobby', `${tag}: phòng của An không tự bắt đầu`)
    await An.click('text=Cho người lạ vào')
    await sleep(800)
    await Khoa.context().close()
    await Binh.click('text=Thoát')
    await sleep(8500) // mỗi người chỉ mở được 1 phòng mỗi 8 giây
    await quick(Binh)
    b = await until(Binh, (r) => names(r) === 'Bình' && r.code !== mine, `${tag}: An tắt đi thì Bình lại có phòng riêng`, 20000)
    await Binh.click('text=Chờ người thật')
  }

  const Chi = await person('Chi', path, true)
  await quick(Chi)
  const c = await until(Chi, (r) => r.seats.length === 2, `${tag}: người bấm sau vào đúng phòng đang chờ`, 20000)
  check(c.code === b.code, `${tag}: Bình và Chi chung một phòng`)
  await sleep(1200)
  await Chi.screenshot({ path: `${OUT}/${tag}-da-ghep-dien-thoai.png` })
  // chủ phòng thoát: quyền sang người còn lại
  await Binh.click('text=Thoát')
  const left = await until(Chi, (r) => names(r) === 'Chi' && r.host === r.seats[0].id, `${tag}: chủ phòng thoát thì Chi nhận quyền`, 8000)
  check(left.status === 'lobby', `${tag}: Chi vẫn ở phòng chờ`)
  // hai người bấm cùng lúc, cộng Chi đang chờ: phải gom về một phòng
  const Dung = await person('Dũng', path)
  await Promise.all([quick(Dung), quick(Binh)])
  await until(Chi, (r) => r.seats.length === 3, `${tag}: ba người gom về một phòng`, 40000)
  const t0 = Date.now()
  const on = await until(Chi, (r) => r.status === 'playing', `${tag}: phòng tự bắt đầu`, 30000)
  check(Date.now() - t0 > 15000 && on.seats.every((s) => !s.bot), `${tag}: chờ thêm người trước khi bắt đầu, đủ người thì không thêm máy`)
  check((await read(An)).status === 'lobby' && !/Chi|Dũng/.test(names(await read(An))), `${tag}: phòng của An không có người lạ`)
  await Dung.screenshot({ path: `${OUT}/${tag}-dang-choi.png` })
  // ván đang chạy thì người mới không bị ném vào xem
  await Dung.click('text=Thoát')
  await quick(Dung)
  const d = await until(Dung, (r) => r.status === 'lobby' && names(r) === 'Dũng', `${tag}: phòng đang chơi không nhận thêm, Dũng được phòng mới`, 20000)
  check(d.code !== c.code, `${tag}: Dũng ở phòng khác`)
  const solo = await until(Dung, (r) => r.status === 'playing', `${tag}: chờ lâu không có ai thì chơi với máy`, 55000)
  check(solo.seats.filter((s) => s.bot).length === 3, `${tag}: có 3 máy vào chơi cùng`)
  for (const p of [An, Binh, Chi, Dung]) await p.context().close()
}

/** Hai người bấm đúng cùng lúc khi chưa có phòng nào */
async function tie(path, tag) {
  const [A, B] = await Promise.all([person('Em', path), person('Giang', path)])
  await Promise.all([quick(A), quick(B)])
  await until(A, (r) => r.seats.length === 2, `${tag}: hai người bấm cùng lúc vẫn gặp nhau`, 30000)
  await until(B, (r) => r.seats.length === 2, `${tag}: người kia cũng thấy đủ hai người`, 10000)
  check((await read(A)).code === (await read(B)).code, `${tag}: cùng một phòng`)
  // bấm Bắt đầu luôn, rồi một người đóng tab giữa ván không làm hỏng ván của người kia
  await A.click('text=Bắt đầu luôn')
  await until(B, (r) => r.status === 'playing', `${tag}: bắt đầu luôn được`, 8000)
  const host = (await read(B)).host
  const [stay, go] = (await read(B)).seats[0].id === host && (await read(B)).seats[0].name === 'Em' ? [B, A] : [A, B]
  await go.context().close()
  await until(stay, (r) => r.host !== host, `${tag}: chủ phòng đóng tab giữa ván, người còn lại nhận quyền`, 30000)
  await stay.context().close()
}

const runs = [scenario('/', 'cờ'), scenario('/keo-co', 'kéo co'), tie('/co-vua', 'cờ vua'), tie('/noi-tu', 'nối từ')]
const res = await Promise.allSettled(runs)
await browser.close()
const bad = res.filter((r) => r.status === 'rejected')
bad.forEach((r) => console.log(r.reason))
if (errors.length) console.log('LỖI CONSOLE:\n' + errors.slice(0, 20).join('\n'))
const ok = !bad.length && !errors.length
console.log(ok ? 'GHÉP NGẪU NHIÊN ĐẠT ✅' : 'GHÉP NGẪU NHIÊN CHƯA ĐẠT ❌')
process.exit(ok ? 0 : 1)
