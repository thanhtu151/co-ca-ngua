// Nhạc nền: chỉ tải và phát sau khi chạm, nhỏ lại lúc chơi, nút tắt được nhớ, tab ẩn thì im, nút không làm vỡ thanh trên.
// Chạy: E2E_SCRIPT=e2e/music.mjs npm run cloud    (ONLY=keoco,covua để thử vài game)
import { chromium } from 'playwright-core'
import { mkdirSync, readFileSync } from 'node:fs'
const BASE = 'http://127.0.0.1:4173'
const OUT = 'e2e/shots/music'
mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const homot = readFileSync('src/games/homot/name.ts', 'utf8').match(/HOMOT_PATH = '([^']+)'/)[1]
const only = process.env.ONLY?.split(',')
const GAMES = [...readFileSync('src/hub/games.ts', 'utf8').matchAll(/kind: '(\w+)', path: ('([^']+)'|HOMOT_PATH)/g)].map((m) => [m[1], m[3] || homot]).filter(([k]) => !only || only.includes(k))
const bad = []
const check = (ok, what) => {
  console.log(ok ? '  ✓' : '  ✗', what)
  if (!ok) bad.push(what)
}
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--mute-audio', '--enable-unsafe-swiftshader', '--autoplay-policy=user-gesture-required'] })

/** Trang có cài máy đo: nghe đúng thứ đi ra loa của nhạc nền */
async function open(vp, touch) {
  const ctx = await browser.newContext({ viewport: vp, ...(touch ? { hasTouch: true, isMobile: true } : {}) })
  await ctx.addInitScript(() => {
    localStorage.setItem('ccn_cau_view', '2d')
    localStorage.setItem('ccn_view', '2d')
    const plain = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (to, ...rest) {
      if (this instanceof GainNode && to === this.context.destination && !window.__tap && !(this.context instanceof OfflineAudioContext)) {
        const an = this.context.createAnalyser()
        an.fftSize = 32768
        plain.call(this, an)
        window.__tap = { an, ctx: this.context, gain: this.gain }
      }
      return plain.call(this, to, ...rest)
    }
    window.__level = () => {
      const t = window.__tap
      if (!t || t.ctx.state !== 'running') return 0
      const x = new Float32Array(t.an.fftSize)
      t.an.getFloatTimeDomainData(x)
      return Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length)
    }
  })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => bad.push(`lỗi trang: ${e.message}`))
  p.songs = 0
  p.on('request', (r) => r.url().includes('nhac-tet') && p.songs++)
  return p
}
const level = (p) => p.evaluate(() => window.__level())
const gain = (p) => p.evaluate(() => window.__tap?.gain.value ?? 0)
const btn = (p) => p.getByRole('button', { name: 'Nhạc nền' })

console.log('Sảnh')
{
  const p = await open({ width: 1280, height: 800 })
  await p.goto(BASE + '/sanh')
  await sleep(1200)
  check(p.songs === 0, 'chưa chạm thì chưa tải nhạc')
  await p.mouse.click(5, 400)
  await sleep(3500)
  const lobby = await level(p)
  check(p.songs === 1 && lobby > 0.02, `chạm xong thì phát (độ lớn ${lobby.toFixed(3)})`)
  await p.screenshot({ path: `${OUT}/sanh.png` })
  await btn(p).click()
  await sleep(500)
  check((await level(p)) === 0 && (await btn(p).getAttribute('aria-pressed')) === 'false', 'bấm nút thì im')
  await p.screenshot({ path: `${OUT}/sanh-tat.png` })
  await p.reload()
  await p.mouse.click(5, 400)
  await sleep(1500)
  check(p.songs === 1 && (await level(p)) === 0, 'tải lại trang vẫn im, không tải nhạc')
  await btn(p).click()
  await sleep(3000)
  check((await level(p)) > 0.02, 'bật lại thì phát')
  const setHidden = (h) => p.evaluate((h) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') })
    document.dispatchEvent(new Event('visibilitychange'))
  }, h)
  await setHidden(true)
  await sleep(400)
  check((await level(p)) === 0, 'tab ẩn thì im')
  await setHidden(false)
  await sleep(2500)
  check((await level(p)) > 0.02, 'quay lại thì phát tiếp')
  await p.goto(BASE + '/keo-co')
  const pos = await p.evaluate(() => +sessionStorage.getItem('ccn_music_pos'))
  check(pos > 3, `sang trang khác nhớ chỗ đang nghe (${pos.toFixed(1)} giây)`)
  await p.context().close()
}

async function game([kind, path]) {
  for (const [size, vp, touch] of [['dt', { width: 360, height: 740 }, true], ['mt', { width: 1280, height: 800 }, false]]) {
    const p = await open(vp, touch)
    const wide = async (where) => {
      const w = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      const b = await btn(p).boundingBox()
      const over = await p.evaluate(() => {
        const r = [...document.querySelectorAll('.topbar button, .topbar h1, .topbar .code, .home > .btn')].filter((e) => e.offsetParent).map((e) => [e, e.getBoundingClientRect()])
        const out = r.filter(([e, x]) => x.left < -1 || x.right > innerWidth + 1 || (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 2)).map(([e]) => `lòi ra: ${e.textContent}`)
        return out.concat(r.flatMap(([a, x], i) => r.slice(i + 1).filter(([b, y]) => !a.contains(b) && !b.contains(a) && x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1).map(([b]) => `${a.textContent}/${b.textContent}`)))
      })
      check(w <= 1 && b && b.x >= 0 && b.x + b.width <= vp.width && !over.length, `${kind} ${size} ${where}: nút hiện đủ, không tràn, không đè ${w > 1 ? `(tràn ${w})` : ''}${over.join(' ')}`)
      await p.screenshot({ path: `${OUT}/${kind}-${size}-${where}.png` })
    }
    await p.goto(BASE + path)
    await wide('trang-chu')
    await p.fill('input[placeholder="Nhập tên hiển thị"]', 'An')
    await p.click('text=Tạo phòng mới')
    await p.waitForSelector('.code b', { timeout: 20000 })
    await sleep(3000)
    await wide('phong-cho')
    const lobby = [await level(p), await gain(p)]
    for (let i = 0; i < 5; i++) {
      const b = p.locator('button:visible', { hasText: 'Thêm máy' }).first()
      if (!(await b.count())) break
      await b.click()
      await sleep(350)
    }
    await p.locator('button:visible', { hasText: /^Bắt đầu( ván)?$/ }).first().click()
    await sleep(4000)
    await wide('dang-choi')
    const play = [await level(p), await gain(p)]
    const want = kind === 'cuopco' || kind === 'nammuoi' ? 0.09 : 0.17 // LEVELS trong src/music.ts
    check(lobby[0] > 0.015 && play[0] > 0.004 && Math.abs(lobby[1] - 0.3) < 0.01 && Math.abs(play[1] - want) < 0.01, `${kind} ${size}: lúc chơi nhỏ lại (${lobby[1].toFixed(2)} → ${play[1].toFixed(2)})`)
    await p.context().close()
  }
}
const queue = [...GAMES]
await Promise.all([0, 1, 2].map(async () => {
  for (let g; (g = queue.shift()); ) await game(g).catch((e) => bad.push(`${g[0]}: ${e.message.split('\n')[0]}`))
}))
await browser.close()
console.log(bad.length ? `\n${bad.length} chỗ sai:\n${bad.join('\n')}` : '\nĐạt hết')
process.exit(bad.length ? 1 : 0)
