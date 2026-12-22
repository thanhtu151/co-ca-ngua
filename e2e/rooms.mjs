// Phòng khi người chơi thoát: trả ghế, giữ chỗ chủ phòng, máy đi thay, phòng trống được làm mới. Chạy với luật database thật.
import { chromium } from 'playwright-core'
import { mkdirSync, readFileSync } from 'node:fs'
const BASE = (process.env.BASE || 'http://127.0.0.1:4173').replace(/\/$/, '')
const OUT = 'e2e/shots/rooms'
mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const errors = []
let ok = true
const assert = (c, m) => { if (!c) { ok = false; throw new Error('SAI: ' + m) } else console.log(new Date().toISOString().slice(11, 19), '  ✓', m) }
const url = (p) => (process.env.CLOUD ? `${process.env.CLOUD}/debug/${p}` : `http://127.0.0.1:9000/${p}.json?ns=demo-cacangua`)
const api = (p, method = 'GET', body) =>
  fetch(url(p), { method, headers: { Authorization: 'Bearer owner' }, body }).then((r) => { if (!r.ok) throw new Error(p + ' ' + r.status); return r.json() })
if (!process.env.CLOUD) await api('.settings/rules', 'PUT', readFileSync('database.rules.json', 'utf8'))
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--mute-audio'] })

async function person(name) {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 } })
  await ctx.addInitScript(() => localStorage.setItem('ccn_view', '2d')) // 3D dựng bằng CPU làm máy thử nghẽn
  const P = { name, ctx }
  P.open = async (url) => {
    P.page = await ctx.newPage()
    P.page.on('pageerror', (e) => errors.push(`[${name}] ${e.message}`))
    P.page.on('console', (m) => m.type() === 'error' && !/favicon|fonts|firebase-public|ERR_|net::|unload is not allowed/.test(m.text()) && errors.push(`[${name}] ${m.text()}`))
    await P.page.goto(BASE + url)
    return P
  }
  return P
}

async function scenario(path, root, pres, seen, big) {
  const tag = root === 'rooms' ? 'cờ' : 'kéo co'
  const room = (code) => api(`${root}/${code}`)
  const seats = (r) => Object.values(r.seats).slice(0, 4).map((s) => (s ? s.name : '-')).join(',')
  const until = async (code, f, m, ms) => {
    const t0 = Date.now()
    for (;;) {
      const r = await room(code)
      if (f(r)) return assert(true, `${tag}: ${m} (${((Date.now() - t0) / 1000).toFixed(0)}s, ghế ${seats(r)})`), Date.now() - t0
      if (Date.now() - t0 > ms) { console.log(JSON.stringify(r).slice(0, 600)); assert(false, `${tag}: ${m}`) }
      await sleep(300)
    }
  }
  const join = async (name, url) => {
    const P = await (await person(name)).open(url)
    await P.page.fill('input[placeholder="Nhập tên hiển thị"]', name)
    await P.page.click('text=Vào phòng')
    return P
  }
  const An = await (await person('An')).open(path)
  await An.page.fill('input[placeholder="Nhập tên hiển thị"]', 'An')
  await An.page.click('text=Tạo phòng mới')
  await An.page.waitForSelector('.code b', { timeout: 20000 })
  const code = (await An.page.textContent('.code b')).trim()
  const url = path + '?room=' + code
  const Binh = await join('Bình', url)
  const Chi = await join('Chi', url)
  await until(code, (r) => /Bình/.test(seats(r)) && /Chi/.test(seats(r)), 'ba người vào phòng', 8000)

  // Thoát → trả ghế ngay
  await Chi.page.click('text=Thoát')
  await until(code, (r) => !/Chi/.test(seats(r)), 'bấm Thoát là trả ghế ngay', 3000)
  // vào lại phòng ngay
  await Chi.page.goto(BASE + url)
  await until(code, (r) => /Chi/.test(seats(r)), 'vào lại thì có ghế', 8000)
  // rớt mạng 40 giây → mất ghế, có mạng lại thì tự ngồi lại
  await Chi.ctx.setOffline(true)
  await Chi.page.evaluate(() => 0)
  await Binh.page.close()
  const waited = await until(code, (r) => !/Bình/.test(seats(r)), 'đóng tab thì trả ghế sau khoảng 30 giây', 45000)
  assert(waited > 25000, `${tag}: không trả ghế sớm hơn hạn`)
  await Chi.ctx.setOffline(false)
  await sleep(4000)
  await until(code, (r) => /Chi/.test(seats(r)), 'người rớt mạng có ghế khi trở lại', 40000)

  // chủ phòng thoát → giữ ghế, giữ quyền
  await An.page.click('text=Thoát')
  await sleep(35000)
  let r = await room(code)
  assert(/An/.test(seats(r)) && r.seats[0].id === r.hostId, `${tag}: chủ phòng thoát 35 giây vẫn giữ ghế và quyền`)
  assert(await Chi.page.locator('text=Chủ phòng đang vắng').count(), `${tag}: người còn lại thấy báo chủ phòng đang vắng`)
  assert(!(await Chi.page.locator('text=nhận quyền').count()), `${tag}: không ai nhận quyền thay`)
  await Chi.page.screenshot({ path: `${OUT}/${root}-chu-phong-vang.png` })
  await An.page.goto(BASE + url)
  await An.page.getByRole('button', { name: big, exact: true }).waitFor({ timeout: 15000 })
  await An.page.getByRole('button', { name: big, exact: true }).click()
  await until(code, (x) => x.status === 'playing', 'chủ phòng quay lại bắt đầu được ván', 8000)

  if (root === 'rooms') {
    await Chi.page.close()
    const chi = (x) => Object.values(x.seats).find((s) => s && /Chi/.test(s.name))
    const ms = await until(code, (x) => chi(x)?.bot, 'vắng giữa ván thì máy đi thay', 20000)
    assert(ms > 8000, `${tag}: máy không vào thay sớm hơn 10 giây`)
    await Chi.open(url)
    await until(code, (x) => chi(x) && !chi(x).bot && chi(x).name === 'Chi', 'quay lại thì lấy lại ghế', 10000)
    await sleep(3000)
    assert(!chi(await room(code)).bot, `${tag}: ghế không bị giành lại`)
  }

  // tất cả thoát giữa ván
  await Chi.page.close()
  await An.page.close()
  await sleep(1500)
  assert((await api(`${pres}/${code}`)) === null, `${tag}: phòng không còn ai`)
  assert(Date.now() - (await api(`${seen}/${code}`)) < 15000, `${tag}: máy chủ ghi lại lúc người cuối rời phòng`)
  await An.open(url)
  await An.page.waitForSelector('.code b', { timeout: 15000 })
  await sleep(2500)
  assert((await room(code)).status === 'playing', `${tag}: quay lại trước 10 phút thì ván còn nguyên`)
  await An.page.close()
  await sleep(1000)
  // người lạ đứng xem khi chưa đủ 10 phút: không đổi gì; đủ giờ thì nhận phòng mới mà không cần tải lại
  const Dung = await join('Dũng', url)
  await sleep(3000)
  assert((await room(code)).status === 'playing', `${tag}: chưa đủ 10 phút thì người lạ chỉ xem`)
  await api(`${seen}/${code}`, 'PUT', String(Date.now() - 601_000))
  await until(code, (x) => x.status === 'lobby' && x.hostId !== r.hostId && seats(x) === 'Dũng,-,-,-', 'đủ 10 phút thì người đang xem nhận phòng mới', 25000)
  await Dung.page.waitForSelector(root === 'rooms' ? 'text=Cần ít nhất 2 người chơi' : 'text=Bắt đầu')
  await Dung.page.screenshot({ path: `${OUT}/${root}-phong-moi.png` })
  // và lần nữa khi mở link sau 10 phút
  await Dung.page.close()
  await sleep(1000)
  await api(`${seen}/${code}`, 'PUT', String(Date.now() - 601_000))
  await api(`${root}/${code}/resetAt`, 'PUT', String(Date.now() - 700_000))
  const Giang = await join('Giang', url)
  await until(code, (x) => seats(x) === 'Giang,-,-,-', 'mở link sau 10 phút thì được phòng mới', 8000)
  for (const P of [An, Binh, Chi, Dung, Giang]) await P.ctx.close()
}

// Tab bị bỏ quên: trang ngủ thì sau 3 phút im lặng tính là vắng, thức dậy thì tự vào lại; quá giờ không chạm thì tự rời phòng
async function forgotten(path, root, pres) {
  const tag = (root === 'rooms' ? 'cờ' : 'kéo co') + ' (bỏ quên)'
  const names = (r) => Object.values(r.seats).filter(Boolean).map((s) => s.name).join()
  const until = async (f, m, ms) => {
    const t0 = Date.now()
    for (;;) {
      if (await f()) return assert(true, `${tag}: ${m} (${((Date.now() - t0) / 1000).toFixed(0)}s)`)
      if (Date.now() - t0 > ms) assert(false, `${tag}: ${m}`)
      await sleep(300)
    }
  }
  const An = await (await person('An')).open(path)
  await An.page.fill('input[placeholder="Nhập tên hiển thị"]', 'An')
  await An.page.click('text=Tạo phòng mới')
  await An.page.waitForSelector('.code b', { timeout: 20000 })
  const code = (await An.page.textContent('.code b')).trim()
  const room = () => api(`${root}/${code}`)
  const join = async (name, idleMs) => {
    const P = await person(name)
    if (idleMs) await P.ctx.addInitScript((ms) => localStorage.setItem('ccn_idle_ms', ms), String(idleMs))
    await P.open(path + '?room=' + code)
    await P.page.fill('input[placeholder="Nhập tên hiển thị"]', name)
    await P.page.click('text=Vào phòng')
    await until(async () => names(await room()).includes(name), name + ' vào phòng', 8000)
    return P
  }
  // trang ngủ hẳn, rồi giả như lần báo cuối đã gần 3 phút trước
  const Binh = await join('Bình')
  const id = Object.values((await room()).seats).find((s) => s && s.name === 'Bình').id
  const cdp = await Binh.ctx.newCDPSession(Binh.page)
  await cdp.send('Page.setWebLifecycleState', { state: 'frozen' })
  await api(`${pres}/${code}/${id}`, 'PUT', String(Date.now() - 176_000))
  await until(async () => !names(await room()).includes('Bình'), 'trang ngủ quá 3 phút thì mất ghế', 50000)
  assert(await An.page.evaluate(() => document.querySelector('.code')), `${tag}: chủ phòng vẫn ở trong phòng`)
  await cdp.send('Page.setWebLifecycleState', { state: 'active' })
  await Binh.page.close()

  // không chạm gì quá hạn (rút còn 12 giây) → tự rời, trả ghế, ngắt kết nối; bấm Vào lại thì có ghế
  const Chi = await join('Chi', 12000)
  await Chi.page.waitForSelector('text=Vào lại', { timeout: 25000 })
  assert(!names(await room()).includes('Chi') || (await sleep(1500), !names(await room()).includes('Chi')), `${tag}: tự rời phòng thì trả ghế`)
  await Chi.page.screenshot({ path: `${OUT}/${root}-bo-quen.png` })
  await sleep(4500)
  await Chi.page.click('text=Vào lại')
  await until(async () => names(await room()).includes('Chi'), 'bấm Vào lại thì có ghế', 10000)
  for (let i = 0; i < 8; i++) { await Chi.page.mouse.move(100 + i * 9, 200); await sleep(2000) }
  assert(names(await room()).includes('Chi'), `${tag}: còn thao tác thì không bị rời`)
  // chủ phòng bỏ quên: vẫn giữ ghế và quyền
  await An.page.evaluate(() => localStorage.setItem('ccn_idle_ms', '5000'))
  await An.page.reload()
  await An.page.waitForSelector('text=Vào lại', { timeout: 25000 })
  await sleep(1500)
  const r = await room()
  assert(names(r).includes('An') && Object.values(r.seats).some((s) => s && s.id === r.hostId), `${tag}: chủ phòng bỏ quên vẫn giữ ghế và quyền`)
  assert(!Object.keys((await api(`${pres}/${code}`)) || {}).includes(r.hostId), `${tag}: chủ phòng bỏ quên không còn tính là có mặt`)
  await An.page.click('text=Vào lại')
  await An.page.waitForSelector('.code b', { timeout: 15000 })
  for (const P of [An, Binh, Chi]) await P.ctx.close()
}

try {
  const runs = []
  if (process.env.ONLY !== 'grooms') runs.push(scenario('/', 'rooms', 'presence', 'seen', 'Bắt đầu ván'))
  if (process.env.ONLY !== 'rooms') runs.push(scenario('/keo-co', 'grooms', 'gpresence', 'gseen', 'Bắt đầu'))
  if (process.env.ONLY !== 'grooms') runs.push(forgotten('/', 'rooms', 'presence'))
  if (process.env.ONLY !== 'rooms') runs.push(forgotten('/keo-co', 'grooms', 'gpresence'))
  await Promise.all(runs)
} catch (e) {
  ok = false
  console.log(e)
}
await browser.close()
if (errors.length) { ok = false; console.log('LỖI CONSOLE:\n' + errors.slice(0, 20).join('\n')) }
console.log(ok ? 'VÒNG ĐỜI PHÒNG ĐẠT ✅' : 'VÒNG ĐỜI PHÒNG CHƯA ĐẠT ❌')
process.exit(ok ? 0 : 1)
