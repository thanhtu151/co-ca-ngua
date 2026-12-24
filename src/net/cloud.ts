// Kết nối tới phòng chơi trên Cloudflare (worker/). Mỗi phòng một WebSocket.
// Giữ một bản sao dữ liệu phòng, ghi thì hiện ngay tại máy mình rồi mới đợi máy chủ duyệt (giống Firebase).
import { clean, getAt, overlaps, same, setAt, split, type Node } from './tree'
import { uidOf } from './uid'
import type { HourUse } from './usage'

export const cloudUrl = ((import.meta.env.VITE_CF_URL as string | undefined) || '').replace(/\/$/, '')
const cloudGames = ((import.meta.env.VITE_CF_GAMES as string | undefined) || '').split(',').map((s) => s.trim())

/** Mã phòng Firebase có 5 chữ, mã phòng Cloudflare có 6: nhìn link là biết phòng nằm ở đâu, nên phòng cũ vẫn mở được */
export const CLOUD_CODE = 6
export const isCloudCode = (code: string) => !!cloudUrl && code.length === CLOUD_CODE
/**
 * Nơi tạo phòng mới, chọn lúc build: VITE_NET=fb thì mọi game ở Firebase, cf thì mọi game ở Cloudflare.
 * Không đặt thì theo danh sách VITE_CF_GAMES ("all" hoặc "keoco,noitu,…").
 */
export const NET = ((import.meta.env.VITE_NET as string | undefined) || '').trim()
export function placedOnCloud(kind: string, net: string, games: string[]): boolean {
  if (net === 'fb') return false
  return net === 'cf' || games.includes('all') || games.includes(kind)
}

/** Công tắc khẩn ở trang quản trị đang bật, hoặc máy chủ Cloudflare không trả lời: phòng mới tạm về Firebase */
let fallback = false
/** Game bị tắt riêng ở trang quản trị: phòng mới về Firebase */
let turnedOff: string[] = []
let askedAt = 0
let asking: Promise<void> | null = null
const NET_FRESH_MS = 30_000
const NET_RETRY_MS = 5000

/** Gọi trước khi tạo hoặc tìm phòng, để biết công tắc khẩn đang thế nào */
export function checkNet(now = false): Promise<void> {
  if (!cloudUrl || NET === 'fb' || (!now && Date.now() - askedAt < (fallback ? NET_RETRY_MS : NET_FRESH_MS))) return Promise.resolve()
  return (asking ||= (async () => {
    const stop = new AbortController()
    const late = setTimeout(() => stop.abort(), 3000)
    try {
      const res = await fetch(cloudUrl + '/net', { signal: stop.signal })
      if (!res.ok) throw new Error('net ' + res.status)
      const net = await res.json()
      fallback = net.fb === true
      turnedOff = Array.isArray(net.off) ? net.off : []
    } catch {
      fallback = true
    }
    clearTimeout(late)
    askedAt = Date.now()
    asking = null
  })())
}

/** Có công tắc nào đang đưa phòng mới về Firebase không */
export const divertsToFirebase = () => fallback || turnedOff.length > 0
/** Bản build này có đặt game đó ở Cloudflare không (chưa tính công tắc) */
export const cloudGame = (kind: string) => !!cloudUrl && placedOnCloud(kind, NET, cloudGames)
/** Game này có tạo phòng mới trên Cloudflare không */
export const cloudHosts = (kind: string) => cloudGame(kind) && !fallback && !turnedOff.includes(kind)

const PING_MS = 20_000
const PONG_MS = 10_000
/** Phòng chỉ ghi xuống ổ khi có tin tới: máy chủ báo còn việc chưa ghi thì ngơi tay chừng này nhắc một lần */
const NUDGE_MS = 5000
/** Mỗi lần gửi là một tin tính vào hạn mức, nên tin không gấp đợi chừng này để đi chung với tin khác */
const LAG_MS = 50
/** Nét vẽ: vài mảnh liền nhau đi chung một tin */
const INK_MS = 250
/** Một gói gộp không quá chừng này ký tự (máy chủ nhận tối đa 200.000) */
const PACK_MAX = 100_000
/** Tin này đợi được bao lâu */
function lagOf(m: { t?: string; w?: [string, unknown][] }): number {
  if (m.t === 'bye' || m.t === 'off' || m.t === 'f') return LAG_MS
  if (m.t !== 'w' || !m.w?.length) return 0
  const all = (names: string[]) => m.w!.every(([p]) => names.includes(split(p)[0]))
  return all(['gstrokes']) ? INK_MS : all(['presence', 'gpresence', 'seen', 'gseen']) ? LAG_MS : 0
}

function secret(): string {
  try {
    let k = localStorage.getItem('xg_key')
    if (!k) localStorage.setItem('xg_key', (k = crypto.randomUUID() + crypto.randomUUID()))
    return k
  } catch {
    return (memKey ||= crypto.randomUUID() + crypto.randomUUID())
  }
}
let memKey = ''

let uid: Promise<string> | null = null
export const cloudUid = () => (uid ||= uidOf(secret()))

interface Pending {
  id: number
  writes: [string[], Node][]
  /** gửi lại sau khi nối lại được */
  wire?: object
  done: () => void
  fail: (e: Error) => void
}
interface TxJob extends Pending {
  /** `out` tính từ `base` */
  base?: Node
  out?: unknown
}
interface Listener {
  path: string[]
  fire: () => void
  deny: (e: Error) => void
}
interface Reply {
  t: 'ok' | 'no' | 'val' | 'gone'
  v?: Node
  r?: string
  /** máy chủ còn việc chưa ghi xuống ổ */
  n?: 1
}

const denied = () => new Error('PERMISSION_DENIED: permission denied')

export class CloudRoom {
  readonly code: string
  offset = 0
  connected = false
  private ws: WebSocket | null = null
  private srv: Node = null
  private view: Node = null
  private pending: Pending[] = []
  private rev = ''
  private listeners = new Set<Listener>()
  private subs = new Map<string, { n: number; ready: boolean }>()
  private replies = new Map<number, (r: Reply) => void>()
  private connSubs = new Set<() => void>()
  private id = 0
  private tries = 0
  private closed = false
  private retry?: ReturnType<typeof setTimeout>
  private ping?: ReturnType<typeof setInterval>
  private pong?: ReturnType<typeof setTimeout>
  private nudge?: ReturnType<typeof setTimeout>
  /** máy chủ nhận được gói gộp nhiều tin */
  private packs = false
  private out: string[] = []
  private outTimer?: ReturnType<typeof setTimeout>
  private outAt = Infinity
  private txQueue: Promise<unknown> = Promise.resolve()

  constructor(code: string) {
    this.code = code
    addEventListener('online', this.wake)
    document.addEventListener('visibilitychange', this.wake)
    this.open()
  }

  private wake = () => {
    if (this.closed || document.visibilityState === 'hidden') return
    if (!this.ws) this.open()
    else if (this.connected) this.beat()
  }

  private open() {
    clearTimeout(this.retry)
    if (this.closed || this.ws) return
    const ws = new WebSocket(`${cloudUrl.replace(/^http/, 'ws')}/r/${this.code}`)
    this.ws = ws
    const slow = setTimeout(() => ws.close(), 12_000)
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hi', key: secret() }))
    ws.onmessage = (e) => {
      if (ws !== this.ws) return
      if (e.data === 'q') return clearTimeout(this.pong)
      const m = JSON.parse(e.data)
      if (m.t === 'hi') clearTimeout(slow)
      this.receive(m)
    }
    ws.onclose = () => {
      clearTimeout(slow)
      if (ws === this.ws) this.lost()
    }
  }

  private lost() {
    this.ws = null
    clearInterval(this.ping)
    clearTimeout(this.pong)
    clearTimeout(this.outTimer)
    this.outAt = Infinity
    this.out = []
    const waiting = [...this.replies.values()]
    this.replies.clear()
    waiting.forEach((f) => f({ t: 'gone' }))
    if (this.connected) {
      this.connected = false
      this.connSubs.forEach((f) => f())
    }
    if (this.closed) return
    const wait = Math.min(10_000, 400 * 2 ** this.tries++) * (0.7 + Math.random() * 0.6)
    this.retry = setTimeout(() => this.open(), wait)
  }

  private beat() {
    clearTimeout(this.pong)
    this.ws?.send('p')
    this.pong = setTimeout(() => {
      // im lặng: coi như đứt, không đợi hệ điều hành báo
      const ws = this.ws
      if (!ws) return
      this.lost()
      ws.close()
    }, PONG_MS)
  }

  private receive(m: { t: string; i: number; m?: 1; n?: 1; p: string; v: Node; r?: string; now: number; c: [string, Node][] }) {
    if (m.t === 'hi') {
      this.offset = m.now - Date.now()
      this.connected = true
      this.packs = m.m === 1
      this.tries = 0
      let beats = 0
      this.ping = setInterval(() => {
        this.beat()
        // máy chủ bản cũ: 40 giây một tin thật để phòng dọn người đã rớt mạng. Bản mới dọn theo tin “vẫn ở đây” mỗi phút.
        if (!this.packs && ++beats % 2 === 0) this.send({ t: 'f' })
      }, PING_MS)
      for (const [p, s] of this.subs) {
        s.ready = false
        this.listen(p)
      }
      // việc chưa kịp duyệt trước khi đứt thì gửi lại
      for (const p of this.pending) if (p.wire) this.sendPending(p)
      this.connSubs.forEach((f) => f())
    } else if (m.t === 'ch') {
      for (const [p, v] of m.c) this.srv = setAt(this.srv, split(p), clean(v, 0))
      if (m.p && m.r) this.rev = m.r
      this.refresh(m.c.map(([p]) => split(p)))
    } else {
      if (m.n) this.remind()
      const f = this.replies.get(m.i)
      this.replies.delete(m.i)
      f?.(m as unknown as Reply)
    }
  }

  private send(x: object) {
    if (!this.connected || this.ws?.readyState !== 1) return
    const text = JSON.stringify(x)
    if (!this.packs) return this.ws.send(text)
    this.out.push(text)
    const lag = lagOf(x)
    // gấp: gửi ngay khi xong việc đang làm, kéo theo mọi tin đang đợi nên thứ tự không đổi
    if (!lag) return queueMicrotask(this.flush)
    const at = Date.now() + lag
    if (at >= this.outAt) return
    this.outAt = at
    clearTimeout(this.outTimer)
    this.outTimer = setTimeout(this.flush, lag)
  }

  private flush = () => {
    clearTimeout(this.outTimer)
    this.outAt = Infinity
    const list = this.out
    this.out = []
    if (this.ws?.readyState !== 1) return
    while (list.length) {
      let n = 1
      for (let size = list[0].length; n < list.length && n < 50 && size + list[n].length < PACK_MAX; n++) size += list[n].length
      const part = list.splice(0, n)
      this.ws.send(n === 1 ? part[0] : `{"t":"m","m":[${part.join()}]}`)
    }
  }

  private remind() {
    clearTimeout(this.nudge)
    this.nudge = setTimeout(() => this.send({ t: 'f' }), NUDGE_MS)
  }

  /** Gửi và đợi trả lời; đứt kết nối thì nhận {t:'gone'} */
  private ask(x: object, i = ++this.id): Promise<Reply> {
    return new Promise((done) => {
      if (!this.connected || this.ws?.readyState !== 1) return done({ t: 'gone' })
      this.replies.set(i, done)
      this.send({ ...x, i })
    })
  }

  private listen(p: string) {
    this.ask({ t: 'on', p }).then((r) => {
      const s = this.subs.get(p)
      if (!s) return
      const path = split(p)
      if (r.t === 'val') {
        this.take(path, r)
        s.ready = true
        this.refresh([path])
      } else if (r.t === 'no') this.listeners.forEach((l) => l.path.join('/') === p && l.deny(denied()))
    })
  }

  private take(path: string[], r: Reply) {
    this.srv = setAt(this.srv, path, clean(r.v, 0))
    if (r.r) this.rev = r.r
  }

  /** Tính lại bản hiển thị = dữ liệu máy chủ + việc mình đang đợi duyệt */
  private refresh(paths: string[][]) {
    let v = this.srv
    for (const p of this.pending) for (const [path, x] of p.writes) v = setAt(v, path, x)
    this.view = v
    for (const l of [...this.listeners]) if (this.listeners.has(l) && paths.some((p) => overlaps(p, l.path))) l.fire()
  }

  private ready(path: string[]) {
    for (let i = path.length; i > 0; i--) if (this.subs.get(path.slice(0, i).join('/'))?.ready) return true
    return false
  }

  value(path: string[]): Node {
    return getAt(this.view, path)
  }

  /** cb nhận giá trị cũ và mới; gọi lần đầu khi máy chủ trả dữ liệu, sau đó chỉ khi có thay đổi */
  watch(path: string[], cb: (now: Node, before: Node | undefined) => void, deny: (e: Error) => void = () => {}): () => void {
    const p = path.join('/')
    let last: Node | undefined
    const l: Listener = {
      path,
      deny,
      fire: () => {
        if (!this.ready(path)) return
        const v = this.value(path)
        if (last !== undefined && same(v, last)) return
        const before = last
        last = v
        cb(v, before)
      },
    }
    this.listeners.add(l)
    const s = this.subs.get(p)
    if (s) {
      s.n++
      queueMicrotask(() => this.listeners.has(l) && l.fire())
    } else {
      this.subs.set(p, { n: 1, ready: false })
      this.listen(p)
    }
    return () => {
      if (!this.listeners.delete(l)) return
      const s = this.subs.get(p)
      if (!s || --s.n > 0) return
      this.subs.delete(p)
      this.send({ t: 'off', p, i: 0 })
    }
  }

  watchConnected(cb: () => void): () => void {
    this.connSubs.add(cb)
    queueMicrotask(() => this.connSubs.has(cb) && cb())
    return () => this.connSubs.delete(cb)
  }

  private now() {
    return Date.now() + this.offset
  }

  private sendPending(p: Pending) {
    this.ask(p.wire!, p.id).then((r) => {
      if (r.t === 'gone') return // sẽ gửi lại khi nối được
      this.settle(p)
      if (r.t === 'ok') p.done()
      else p.fail(denied())
    })
  }

  private settle(p: Pending, path?: string[]) {
    this.pending = this.pending.filter((x) => x !== p)
    this.refresh(path ? [path] : p.writes.map(([q]) => q))
    if (!this.packs) this.remind()
  }

  write(w: [string, unknown][]): Promise<void> {
    return new Promise((done, fail) => {
      const p: Pending = {
        id: ++this.id,
        writes: w.map(([path, v]) => [split(path), clean(v, this.now())]),
        wire: { t: 'w', w },
        done,
        fail,
      }
      this.pending.push(p)
      this.refresh(p.writes.map(([path]) => path))
      this.sendPending(p)
    })
  }

  async get(path: string): Promise<Node> {
    for (;;) {
      await this.online()
      const r = await this.ask({ t: 'get', p: path })
      if (r.t === 'val') return clean(r.v, 0)
      if (r.t === 'no') throw denied()
    }
  }

  private online(): Promise<void> {
    return new Promise((done) => {
      if (this.connected) return done()
      const off = this.watchConnected(() => {
        if (!this.connected) return
        off()
        done()
      })
    })
  }

  /**
   * Sửa phòng dựa trên bản mới nhất; người khác vừa sửa trước thì chạy lại trên bản mới. Lần lượt từng việc một.
   * `fn` chạy ngay khi gọi (như Firebase): màn hình có nơi đọc giá trị ô chọn bên trong `fn`, để lát sau mới đọc là sai.
   */
  transact(path: string, fn: (cur: Node) => unknown, applyLocally: boolean): Promise<{ committed: boolean }> {
    const p = split(path)
    const job: TxJob = { id: 0, writes: [], done() {}, fail() {} }
    if (this.ready(p)) {
      job.base = this.value(p)
      job.out = fn(job.base)
      if (job.out === undefined) return Promise.resolve({ committed: false })
      if (applyLocally) job.writes = [[p, clean(job.out, this.now())]]
      this.pending.push(job)
      this.refresh([p])
    }
    const run = this.txQueue.then(() => this.runTx(path, fn, applyLocally, job)).finally(() => this.settle(job, p))
    this.txQueue = run.catch(() => {})
    return run
  }

  private async runTx(p: string, fn: (cur: Node) => unknown, applyLocally: boolean, job: TxJob): Promise<{ committed: boolean }> {
    const path = split(p)
    let fresh = this.ready(path)
    for (let i = 0; i < 25; i++) {
      await this.online()
      if (!fresh) {
        const r = await this.ask({ t: 'get', p })
        if (r.t === 'gone') continue
        if (r.t === 'no') throw denied()
        this.take(path, r)
        fresh = true
      }
      const cur = getAt(this.srv, path)
      if (job.out === undefined || !same(cur, job.base!)) {
        job.base = cur
        job.out = fn(cur)
        if (job.out === undefined) return { committed: false }
        job.writes = applyLocally ? [[path, clean(job.out, this.now())]] : []
        if (!this.pending.includes(job)) this.pending.push(job)
      }
      this.refresh([path])
      const r = await this.ask({ t: 'tx', p, r: this.rev, v: job.out })
      if (r.t === 'ok') return { committed: true }
      if (r.t === 'no') throw denied()
      if (r.t === 'val') this.take(path, r)
      else fresh = false
    }
    throw new Error('too-many-retries')
  }

  /** Hẹn việc cho máy chủ làm khi mình đứt kết nối */
  async onBye(p: string, v: unknown, cancel = false): Promise<void> {
    const r = await this.ask({ t: 'bye', p, ...(cancel ? { x: true } : { v }) })
    if (r.t === 'no') throw denied()
  }

  close() {
    if (this.closed) return
    this.closed = true
    removeEventListener('online', this.wake)
    document.removeEventListener('visibilitychange', this.wake)
    clearTimeout(this.retry)
    clearTimeout(this.nudge)
    this.flush()
    const ws = this.ws
    this.lost()
    ws?.close(1000)
  }
}

const rooms = new Map<string, { room: CloudRoom; idle?: ReturnType<typeof setTimeout> }>()

/** Mỗi phòng một kết nối, dùng chung cho cả trang */
export function cloudRoom(code: string): CloudRoom {
  let r = rooms.get(code)
  if (!r) rooms.set(code, (r = { room: new CloudRoom(code) }))
  clearTimeout(r.idle)
  return r.room
}

/** Rời phòng: đợi gửi nốt việc trả ghế rồi mới ngắt */
export function releaseCloudRoom(code: string) {
  const r = rooms.get(code)
  if (!r) return
  clearTimeout(r.idle)
  r.idle = setTimeout(() => {
    rooms.delete(code)
    r.room.close()
  }, 3000)
}

export interface CloudAdmin {
  access: 'checking' | 'locked' | 'open'
  connected: boolean
  rooms: Record<string, { kind: string; status: string; seats: unknown; people: Record<string, number> }>
  /** game → ngày → số ván đã bắt đầu */
  plays: Record<string, Record<string, number>>
  /** công tắc khẩn: phòng mới tạm về Firebase */
  fb: boolean
  /** các game bị tắt riêng */
  off: string[]
  usage: HourUse[]
  /** tự tắt theo chi phí: ngưỡng, game, hoá đơn ước tính tới giờ, dòng log lần tắt gần nhất */
  auto: { usd: number; kind: string; bill: number; log: string } | null
}
const TOKEN = 'xg_admin'

function adminSocket(token: string) {
  return new WebSocket(`${cloudUrl.replace(/^http/, 'ws')}/admin?token=${encodeURIComponent(token)}`)
}

/** Gửi mật khẩu quản trị; đúng thì nhớ máy này */
export function unlockCloud(password: string): Promise<void> {
  return new Promise((done, fail) => {
    const ws = adminSocket('')
    const end = (e?: Error) => {
      clearTimeout(t)
      ws.onclose = null
      ws.close()
      if (e) fail(e)
      else done()
    }
    const t = setTimeout(() => end(new Error('timeout')), 12_000)
    ws.onclose = () => end(new Error('network'))
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data)
      if (m.t === 'locked') ws.send(password)
      else if (m.t === 'token') {
        localStorage.setItem(TOKEN, m.token)
        end()
      } else end(m.t === 'slow' ? new Error('Bạn thử sai nhiều lần quá, đợi 10 phút rồi thử lại nhé.') : denied())
    }
  })
}
export const lockCloud = () => localStorage.removeItem(TOKEN)

/** Kết nối quản trị đã mở khoá, để gửi lệnh */
let adminWs: WebSocket | null = null
/** Bật/tắt công tắc khẩn; máy chủ báo lại cho mọi trang quản trị đang mở */
export const setFallback = (fb: boolean) => command({ t: 'net', fb })
/** Tắt riêng một game: phòng mới của game đó về Firebase */
export const setGameOff = (kind: string, off: boolean) => command({ t: 'off', kind, off })
function command(x: object) {
  if (adminWs?.readyState === 1) adminWs.send(JSON.stringify(x))
}

export function watchCloudAdmin(cb: (s: CloudAdmin) => void): () => void {
  const s: CloudAdmin = { access: 'checking', connected: false, rooms: {}, plays: {}, fb: false, off: [], usage: [], auto: null }
  let ws: WebSocket | null = null
  let closed = false
  let tries = 0
  let retry: ReturnType<typeof setTimeout> | undefined
  const open = () => {
    const w = (ws = adminSocket(localStorage.getItem(TOKEN) || ''))
    w.onmessage = (e) => {
      if (e.data === 'q') return
      const m = JSON.parse(e.data)
      tries = 0
      s.connected = true
      if (m.t === 'locked') {
        s.access = 'locked'
        closed = true
        w.close()
      } else if (m.t === 'in') {
        s.access = 'open'
        s.rooms = m.rooms
        s.plays = m.plays || {}
        s.fb = m.fb === true
        s.off = m.off || []
        s.usage = m.usage || []
        s.auto = m.auto || null
        adminWs = w
      } else if (m.t === 'net') {
        s.fb = m.fb === true
        s.off = m.off || []
        s.auto = m.auto || s.auto
      } else if (m.t === 'usage') {
        s.usage = m.usage
        s.auto = m.auto || null
      } else if (m.t === 'play') {
        s.plays = { ...s.plays, [m.kind]: { ...s.plays[m.kind], [m.day]: m.n } }
      } else if (m.t === 'room') {
        s.rooms = { ...s.rooms }
        if (m.info) s.rooms[m.code] = m.info
        else delete s.rooms[m.code]
      }
      cb({ ...s })
    }
    w.onclose = () => {
      if (closed) return
      s.connected = false
      if (s.access === 'checking' && tries >= 2) s.access = 'locked'
      cb({ ...s })
      retry = setTimeout(open, Math.min(10_000, 500 * 2 ** tries++))
    }
  }
  open()
  const ping = setInterval(() => ws?.readyState === 1 && ws.send('p'), 25_000)
  const more = setInterval(() => s.access === 'open' && command({ t: 'usage' }), 300_000)
  return () => {
    closed = true
    clearInterval(ping)
    clearInterval(more)
    clearTimeout(retry)
    ws?.close()
  }
}
