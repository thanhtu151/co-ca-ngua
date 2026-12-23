// Tab bỏ quên còn kết nối nhưng thôi báo "vẫn ở đây": trang quản trị phải bỏ phòng đó, báo lại thì hiện lại.
// Cần wrangler dev đang chạy với worker/dev.ts và --var ADMIN_KEY:mat-khau-thu-nghiem.
//   node --experimental-strip-types e2e/quiet.mjs <cổng>
import { uidOf } from '../src/net/uid.ts'

const [port] = process.argv.slice(2)
const headers = { origin: 'http://localhost' }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const code = Array.from({ length: 6 }, () => 'ABCDEFGH'[Math.floor(Math.random() * 8)]).join('')
const key = ('An' + code).repeat(4)
const an = await uidOf(key)
let failed = false
const check = (ok, what) => {
  console.log(ok ? '  ✓' : '  SAI:', what)
  failed ||= !ok
}

/** Mở một kết nối, đợi tới khi `ready` trả về giá trị */
const open = (path, start, ready) =>
  new Promise((done, fail) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`, { headers })
    ws.onopen = () => start?.(ws)
    ws.onerror = () => fail(new Error('không nối được ' + path))
    ws.onmessage = (e) => {
      const x = ready(JSON.parse(e.data), ws)
      if (x) done(x)
    }
  })

const token = await open('/admin', null, (m, ws) => (m.t === 'locked' ? void ws.send('mat-khau-thu-nghiem') : m.token))
let seen = {}
await open('/admin?token=' + encodeURIComponent(token), null, (m) => {
  if (m.t === 'in') seen = m.rooms
  if (m.t === 'room') seen = { ...seen, [m.code]: m.info }
  return m.t === 'in'
})
const waiting = new Map()
const room = await open('/r/' + code, (ws) => ws.send(JSON.stringify({ t: 'hi', key })), (m, ws) => (waiting.get(m.i)?.(m), m.t === 'hi' && ws))
let n = 0
const send = async (m) => {
  const r = await new Promise((done) => {
    waiting.set(++n, done)
    room.send(JSON.stringify({ ...m, i: n }))
  })
  await sleep(300) // đợi sổ chung báo tới trang quản trị
  return r
}
const beat = (at) => send({ t: 'w', w: [[`gpresence/${code}/${an}`, at]] })

await send({ t: 'w', w: [['limits/' + an, { '.sv': 'timestamp' }]] })
const seats = Object.fromEntries([...Array(8)].map((_, i) => [i, i ? false : { id: an, name: 'An' }]))
const { r } = await send({ t: 'get', p: 'grooms/' + code })
const made = await send({ t: 'tx', p: 'grooms/' + code, r, v: { code, kind: 'baucua', hostId: an, createdAt: Date.now(), status: 'lobby', seats, opts: { v: 1 } } })
check(made.t === 'ok', 'tạo được phòng')
await beat({ '.sv': 'timestamp' })
check(seen[code]?.people[an], 'người đang ở phòng thì trang quản trị hiện')
await beat(Date.now() - 200_000)
check(!seen[code], 'im hơn 3 phút, dù còn kết nối, thì không hiện nữa')
await beat({ '.sv': 'timestamp' })
check(seen[code]?.people[an], 'báo lại thì hiện lại')
process.exit(failed ? 1 : 0)
