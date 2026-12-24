// Phòng Cloudflare ngủ rồi dậy, người cuối rời đi lúc phòng đang ngủ, máy chủ khởi động lại: không được mất ván.
// Cần wrangler dev đang chạy với worker/dev.ts.
//   node --experimental-strip-types e2e/nap.mjs <cổng>              tạo phòng rồi thử, in ra mã phòng
//   node --experimental-strip-types e2e/nap.mjs <cổng> <mã phòng>   sau khi khởi động lại máy chủ: ván còn nguyên
// PAD=6000 thử phòng to không đính kèm được; chạy worker với --var FULL:1 (và FULL=1 cho bài này) để thử lúc hết hạn mức ghi.
import { uidOf } from '../src/net/uid.ts'

const [port, old] = process.argv.slice(2)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const code = old || Array.from({ length: 6 }, () => 'ABCDEFGH'[Math.floor(Math.random() * 8)]).join('')
const path = 'grooms/' + code
const keys = ['An', 'Binh'].map((n) => (n + code).repeat(4))
const [an, binh] = await Promise.all(keys.map(uidOf))
let failed = false
const check = (ok, what) => {
  console.log(ok ? '  ✓' : '  SAI:', what)
  failed ||= !ok
}

function connect(key) {
  return new Promise((done, fail) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/r/${code}`, { headers: { origin: 'http://localhost' } })
    const waiting = new Map()
    let id = 0
    const ask = (m) =>
      new Promise((r) => {
        waiting.set(++id, r)
        ws.send(JSON.stringify({ ...m, i: id }))
      })
    const pack = (list) => {
      const got = list.map(() => new Promise((r) => waiting.set(++id, r)))
      ws.send(JSON.stringify({ t: 'm', m: list.map((m, k) => ({ ...m, i: id - list.length + 1 + k })) }))
      return Promise.all(got)
    }
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hi', key }))
    ws.onerror = () => fail(new Error('không nối được'))
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data)
      if (m.t === 'hi') done({ ws, ask, pack })
      else waiting.get(m.i)?.(m)
    }
  })
}
const turn = async (P) => (await P.ask({ t: 'get', p: path })).v?.g?.n
async function edit(P, change) {
  const cur = await P.ask({ t: 'get', p: path })
  const r = await P.ask({ t: 'tx', p: path, r: cur.r, v: { ...cur.v, ...change } })
  if (r.t !== 'ok') throw new Error('máy chủ từ chối: ' + r.t)
}

const A = await connect(keys[0])
if (old) check((await turn(A)) === 6, 'máy chủ khởi động lại, ván còn nguyên')
else {
  const B = await connect(keys[1])
  await A.ask({ t: 'w', w: [['limits/' + an, { '.sv': 'timestamp' }]] })
  const seats = Object.fromEntries([...Array(8)].map((_, i) => [i, i > 1 ? false : { id: i ? binh : an, name: 'N' + i }]))
  await edit(A, { code, kind: 'baucua', hostId: an, createdAt: Date.now(), status: 'lobby', seats, opts: { v: 1 } })
  const here = `gpresence/${code}/${an}`
  await A.ask({ t: 'w', w: [[here, { '.sv': 'timestamp' }]] })
  await A.ask({ t: 'bye', p: here, v: null })
  await edit(A, { status: 'playing', g: { n: 0 } })
  // gói gộp: nhiều tin một lần gửi, mỗi việc vẫn có trả lời riêng; việc phải xuống ổ thì máy chủ dặn nhắc (n: 1)
  const chat = `gchat/${code}/-a`
  const [pres, said] = await A.pack([
    { t: 'w', w: [[here, { '.sv': 'timestamp' }]] },
    { t: 'w', w: [[chat, { uid: an, by: 'An', text: 'chào', t: { '.sv': 'timestamp' } }], ['chatlimit/' + an, { '.sv': 'timestamp' }]] },
  ])
  check(pres.t === 'ok' && !pres.n && said.t === 'ok' && said.n === 1, 'gói gộp hai tin: cả hai được nhận, tin chat được dặn nhắc ghi ổ')
  A.ws.send('{"t":"f"}')
  const pad = 'ạ'.repeat(Number(process.env.PAD || 0))
  for (let n = 1; n <= 5; n++) await edit(A, { g: { n, pad } })
  if (pad) A.ws.send('{"t":"f"}')
  await sleep(16_000)
  check((await turn(B)) === 5, 'phòng ngủ rồi dậy, ván còn nguyên')
  // hết hạn mức ghi thì chat không giữ được qua giấc ngủ, chỉ ván chơi giữ được
  if (!process.env.FULL) check((await B.ask({ t: 'get', p: chat })).v?.text === 'chào', 'phòng ngủ rồi dậy, tin chat còn nguyên')
  await edit(A, { g: { n: 6 } })
  await sleep(500)
  B.ws.close()
  await sleep(16_000)
  A.ws.close()
  await sleep(1500)
  check((await turn(await connect(keys[0]))) === 6, 'người cuối rời đi lúc phòng ngủ, ván còn nguyên')
  console.log('mã phòng', code)
}
process.exit(failed ? 1 : 0)
