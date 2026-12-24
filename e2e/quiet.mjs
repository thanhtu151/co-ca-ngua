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
let plays = 0
const admin = await open('/admin?token=' + encodeURIComponent(token), null, (m, ws) => {
  if (m.t === 'in') seen = m.rooms
  if (m.t === 'play' && m.kind === 'baucua') plays++
  if (m.t === 'room') seen = { ...seen, [m.code]: m.info }
  return m.t === 'in' && ws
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

// dòng trong sổ bị kẹt dù phòng đã trống: mở trang quản trị thì sổ hỏi lại phòng và tự bỏ; phòng có người vẫn giữ
const stuck = code.slice(0, 5) + 'Z'
await fetch(`http://127.0.0.1:${port}/debug-stuck/${stuck}`, { method: 'POST', body: JSON.stringify({ kind: 'baucua', status: 'lobby', seats: {}, people: { ma: 1 } }) })
await sleep(3000)
check(seen[stuck] && seen[code], 'dòng kẹt đang hiện cùng phòng có người')
admin.send(JSON.stringify({ t: 'usage' }))
await sleep(1500)
check(!seen[stuck], 'sổ hỏi lại thì dòng kẹt tự mất')
check(seen[code]?.people[an], 'phòng có người vẫn hiện')

// số ván không báo riêng mà đi chung với lần báo sau; phòng hết người thì phải báo nốt
const now = await send({ t: 'get', p: 'grooms/' + code })
const start = await send({ t: 'tx', p: 'grooms/' + code, r: now.r, v: { ...now.v, status: 'playing', g: { round: 1 } } })
check(start.t === 'ok' && plays === 0, 'ván vừa bắt đầu thì chưa tốn thêm lần báo nào')
await send({ t: 'bye', p: `gpresence/${code}/${an}`, v: null })
room.close()
await sleep(1500)
check(plays === 1 && !seen[code], 'phòng hết người thì báo nốt ván đó, đúng một lần')
process.exit(failed ? 1 : 0)
