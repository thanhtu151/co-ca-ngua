// Một phòng chơi = một Durable Object. Nói chuyện với trình duyệt (src/net/cloud.ts) bằng JSON qua WebSocket.
// Không dùng setTimeout/setInterval: phòng rảnh phải ngủ được, nếu không sẽ tốn hạn mức "thời gian chạy" của gói miễn phí.
import { DurableObject } from 'cloudflare:workers'
import { getAt, overlaps, same, setAt, split, type Node } from '../src/net/tree'
import { uidOf } from '../src/net/uid'
import { applyWrites, RULES, type Change, type Write } from './core'
import type { Env } from './index'
import type { RoomInfo } from './registry'

/** Ghi xuống ổ nhiều nhất 4 giây một lần (hạn mức 100.000 lượt ghi mỗi ngày) */
const FLUSH_MS = 4000
/** Trình duyệt gửi ping mỗi 20 giây; im quá lâu coi như đã rớt mạng (tab ẩn bị trình duyệt hãm còn 1 lần/phút) */
const DEAD_MS = 100_000
const SWEEP_MS = 10_000
/** Phòng chỉ còn trang đang ngủ thì không có tin nào tới: tự dậy kiểm tra */
const WATCH_MS = 100_000
/** Phòng không ai vào quá lâu thì xoá dữ liệu */
const EXPIRE_MS = 7 * 86400_000
const MAX_MSG = 200_000
/** Nhánh ghi thêm mãi (chat, nét vẽ): chỉ giữ chừng này mục mới nhất */
const KEEP: Record<string, number> = { chat: 200, gchat: 200, gstrokes: 3000, gnotes: 600 }

/** Đi theo từng kết nối, còn nguyên khi phòng ngủ dậy */
interface Session {
  uid: string | null
  ip: string
  at: number
  subs: string[]
  /** việc làm khi kết nối đứt */
  bye: Record<string, unknown>
}

type ClientMsg =
  | { t: 'hi'; key: string }
  | { t: 'on'; i: number; p: string }
  | { t: 'off'; i: number; p: string }
  | { t: 'get'; i: number; p: string }
  | { t: 'w'; i: number; w: Write[] }
  | { t: 'tx'; i: number; p: string; r: string; v: unknown }
  | { t: 'bye'; i: number; p: string; v?: unknown; x?: boolean }
  | { t: 'f' }

function fingerprint(s: string): string {
  let a = 0x811c9dc5, b = 0x1b873593
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    a = Math.imul(a ^ c, 0x01000193)
    b = Math.imul(b ^ c, 0x85ebca6b) ^ (b >>> 13)
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length.toString(36)
}

export class Room extends DurableObject<Env> {
  protected tree: Node = null
  /** dấu vân tay của nội dung phòng, để biết máy gửi có đang sửa trên bản mới nhất không */
  private prints = new Map<string, { node: Node; print: string }>()
  private dirty = new Set<string>()
  private flushed = 0
  private swept = 0
  private told = ''
  private code = ''

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('p', 'q'))
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID')
    for (const r of ctx.storage.sql.exec<{ k: string; v: string }>('SELECT k, v FROM kv')) {
      if (r.k === '.code') this.code = r.v
      else if (r.k === '.told') this.told = r.v
      else if (r.k === '.empty') continue
      else this.tree = setAt(this.tree, [r.k], JSON.parse(r.v))
    }
  }

  async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket', { status: 426 })
    const code = new URL(req.url).pathname.split('/').pop()!
    if (!this.code) {
      this.code = code
      this.ctx.storage.sql.exec("INSERT OR REPLACE INTO kv VALUES ('.code', ?)", code)
    }
    if (this.ctx.getWebSockets().length >= 60) return new Response('full', { status: 503 })
    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server)
    this.save(server, { uid: null, ip: req.headers.get('cf-connecting-ip') || '', at: Date.now(), subs: [], bye: {} })
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== 'string' || raw.length > MAX_MSG) return ws.close(1009, 'too big')
    const s = this.session(ws)
    if (!s) return
    let m: ClientMsg
    try {
      m = JSON.parse(raw)
    } catch {
      return ws.close(1003, 'bad message')
    }
    if (m.t === 'hi') {
      if (typeof m.key !== 'string' || m.key.length < 20 || m.key.length > 100) return ws.close(1008, 'bad key')
      const uid = await uidOf(m.key)
      this.save(ws, { ...s, uid })
      this.send(ws, { t: 'hi', now: Date.now() })
      void this.ctx.storage.setAlarm(Date.now() + WATCH_MS)
    } else if (!s.uid) return ws.close(1008, 'say hi first')
    else await this.handle(ws, s, s.uid, m)
    this.after()
  }

  private async handle(ws: WebSocket, s: Session, uid: string, m: Exclude<ClientMsg, { t: 'hi' }>) {
    if (m.t === 'f') return
    const nack = () => this.send(ws, { t: 'no', i: m.i })
    const now = Date.now()
    if (m.t === 'w') {
      if (!Array.isArray(m.w) || m.w.length > 200 || !m.w.every((x) => Array.isArray(x) && this.mine(x[0]))) return nack()
      // mỗi lần tạo phòng ghi mốc limits/<uid>: hỏi sổ chung để một người không tạo hàng loạt phòng
      if (m.w.some(([p]) => split(p)[0] === 'limits') && !(await this.registry().allowCreate(uid, s.ip))) return nack()
      if (!this.write(m.w, uid, now)) return nack()
      return this.send(ws, { t: 'ok', i: m.i })
    }
    if (typeof m.p !== 'string' || !this.mine(m.p)) return nack()
    if (m.t === 'off') return this.save(ws, { ...s, subs: s.subs.filter((p) => p !== m.p) })
    if (m.t === 'on' || m.t === 'get') {
      if (!RULES.canRead(this.tree, split(m.p), uid, now)) return nack()
      if (m.t === 'on' && !s.subs.includes(m.p)) {
        if (s.subs.length >= 60) return nack()
        this.save(ws, { ...s, subs: [...s.subs, m.p] })
      }
      return this.send(ws, { t: 'val', i: m.i, p: m.p, v: getAt(this.tree, split(m.p)), r: m.p.startsWith('rooms/') || m.p.startsWith('grooms/') ? this.rev(m.p) : '' })
    }
    if (m.t === 'tx') {
      if (m.p !== 'rooms/' + this.code && m.p !== 'grooms/' + this.code) return nack()
      if (m.r !== this.rev(m.p)) return this.send(ws, { t: 'val', i: m.i, p: m.p, v: getAt(this.tree, split(m.p)), r: this.rev(m.p) })
      if (!this.write([[m.p, m.v]], uid, now)) return nack()
      return this.send(ws, { t: 'ok', i: m.i })
    }
    // bye: hẹn việc khi kết nối đứt
    const bye = { ...s.bye }
    if (m.x) delete bye[m.p]
    else if (Object.keys(bye).length < 10 && JSON.stringify(m.v ?? null).length < 500) bye[m.p] = m.v ?? null
    else return nack()
    this.save(ws, { ...s, bye })
    this.send(ws, { t: 'ok', i: m.i })
  }

  webSocketClose(ws: WebSocket) {
    this.gone(ws)
    this.after()
  }
  webSocketError(ws: WebSocket) {
    this.gone(ws)
    this.after()
  }

  private gone(ws: WebSocket) {
    const s = this.session(ws)
    ws.serializeAttachment(null)
    try {
      ws.close(1000, 'bye')
    } catch {
      /* đã đóng */
    }
    if (!s?.uid) return
    // từng việc một: việc này bị luật chặn thì việc kia vẫn chạy. Mốc "seen" trước, vì nó cần mình còn là thành viên.
    for (const [p, v] of Object.entries(s.bye)) this.write([[p, v]], s.uid, Date.now())
  }

  /** Đường dẫn phải thuộc phòng này: <nhánh>/<mã phòng>/…, hoặc mốc riêng của người chơi */
  private mine(p: unknown): boolean {
    if (typeof p !== 'string' || p.length > 300) return false
    const [branch, id] = split(p)
    return branch === 'limits' || branch === 'chatlimit' ? !!id : id === this.code
  }

  private rev(p: string) {
    // tính từ nội dung nên phòng ngủ dậy vẫn ra đúng dấu cũ
    const node = getAt(this.tree, split(p))
    const old = this.prints.get(p)
    if (old && old.node === node) return old.print
    const print = fingerprint(JSON.stringify(node))
    this.prints.set(p, { node, print })
    return print
  }

  protected write(w: Write[], uid: string | undefined, now: number): boolean {
    const r = applyWrites(this.tree, w, uid, now)
    if (!r) return false
    const old = this.tree
    this.tree = r.tree
    const changed = r.changes.filter(([p, v]) => !same(getAt(old, p), v))
    // báo "vẫn ở đây" mỗi phút thì không đáng ghi ổ
    for (const [p, v] of changed) if (!(p[0].endsWith('presence') && v !== null && getAt(old, p) !== null)) this.dirty.add(p[0])
    this.tell(changed)
    this.countPlay(old)
    return true
  }

  /** Ván vừa bắt đầu thì cộng một lượt chơi cho trang quản trị */
  private countPlay(old: Node) {
    for (const branch of ['rooms', 'grooms']) {
      const status = [branch, this.code, 'status']
      if (getAt(this.tree, status) !== 'playing' || getAt(old, status) === 'playing') continue
      const kind = branch === 'rooms' ? 'cangua' : String(getAt(this.tree, [branch, this.code, 'kind']))
      this.ctx.waitUntil(this.registry().played(kind).catch(() => {}))
    }
  }

  private tell(changes: Change[]) {
    if (!changes.length) return
    const packets = new Map<string, string>()
    for (const ws of this.ctx.getWebSockets()) {
      const s = this.session(ws)
      if (!s?.subs.length) continue
      const subs = s.subs.map(split)
      // người nghe sâu hơn chỗ ghi chỉ nhận phần của mình
      const list = changes.flatMap(([p, v]) =>
        subs.some((q) => q.length <= p.length && overlaps(p, q))
          ? [[p.join('/'), v]]
          : subs.filter((q) => overlaps(p, q)).map((q) => [q.join('/'), getAt(this.tree, q)]),
      )
      if (!list.length) continue
      const key = list.map((x) => x[0]).join()
      let text = packets.get(key)
      if (!text) {
        const room = ['rooms/', 'grooms/'].map((b) => b + this.code).find((p) => list.some((x) => String(x[0]).startsWith(p)))
        packets.set(key, (text = JSON.stringify({ t: 'ch', c: list, ...(room ? { p: room, r: this.rev(room) } : {}) })))
      }
      this.raw(ws, text)
    }
  }

  /** Sau mỗi tin: dọn kết nối chết, ghi ổ nếu tới giờ, báo sổ chung nếu số người đổi */
  private after(check = false) {
    const now = Date.now()
    if (check || now - this.swept > SWEEP_MS) {
      this.swept = now
      for (const ws of this.ctx.getWebSockets()) {
        const seen = Math.max(this.session(ws)?.at || 0, this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() || 0)
        if (now - seen > DEAD_MS) this.gone(ws)
      }
      this.dropGhosts(now)
    }
    this.report()
    const empty = !this.live().length
    if (empty || now - this.flushed > FLUSH_MS) this.flush(now)
    if (empty) this.sleep(now)
  }

  /** Không còn ai: hẹn ngày xoá */
  private sleep(now: number) {
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO kv VALUES ('.empty', ?)", String(now))
    void this.ctx.storage.setAlarm(now + EXPIRE_MS)
  }

  private live() {
    return this.ctx.getWebSockets().filter((ws) => this.session(ws)?.uid)
  }

  /** Máy chủ vừa khởi động lại thì có người đứt kết nối mà không kịp báo */
  private dropGhosts(now: number) {
    const here = new Set(this.live().map((ws) => this.session(ws)!.uid))
    for (const [pres, seen] of [['presence', 'seen'], ['gpresence', 'gseen']]) {
      const people = getAt(this.tree, [pres, this.code])
      if (!people || typeof people !== 'object') continue
      const ghosts = Object.keys(people).filter((id) => !here.has(id))
      if (ghosts.length) this.write([[`${seen}/${this.code}`, now], ...ghosts.map((id): Write => [`${pres}/${this.code}/${id}`, null])], undefined, now)
    }
  }

  private flush(now: number) {
    if (!this.dirty.size) return
    for (const k of this.dirty) {
      if (k in KEEP) this.trim(k)
      const v = getAt(this.tree, [k])
      if (v === null) this.ctx.storage.sql.exec('DELETE FROM kv WHERE k = ?', k)
      else this.ctx.storage.sql.exec('INSERT OR REPLACE INTO kv VALUES (?, ?)', k, JSON.stringify(v))
    }
    this.dirty.clear()
    this.flushed = now
  }

  private trim(branch: string) {
    const items = getAt(this.tree, [branch, this.code])
    if (!items || typeof items !== 'object') return
    const keys = Object.keys(items)
    if (keys.length <= KEEP[branch] * 1.2) return
    const old = keys.sort().slice(0, keys.length - KEEP[branch])
    this.write(old.map((k): Write => [`${branch}/${this.code}/${k}`, null]), undefined, Date.now())
  }

  /** Báo cho trang quản trị: ai đang ở phòng này. Chỉ báo khi có thay đổi. */
  private report() {
    const g = getAt(this.tree, ['grooms', this.code]) as Record<string, Node> | null
    const c = getAt(this.tree, ['rooms', this.code]) as Record<string, Node> | null
    const room = g || c
    const people = getAt(this.tree, [g ? 'gpresence' : 'presence', this.code]) as Record<string, number> | null
    // giữ lúc vào của từng người, để báo "vẫn ở đây" không bị tính là có thay đổi
    const before = this.told.startsWith('{') ? (JSON.parse(this.told) as RoomInfo).people : {}
    const joined = people && Object.fromEntries(Object.entries(people).map(([id, at]) => [id, before[id] ?? at]))
    const info: RoomInfo | null =
      room && joined
        ? { kind: g ? String(g.kind) : 'cangua', status: String(room.status), seats: room.seats, people: joined, createdAt: Number(room.createdAt) || 0, resetAt: Number(room.resetAt) || 0 }
        : null
    const opts = (room?.opts || room?.settings) as Record<string, Node> | undefined
    // phòng rủ bạn đang mở cửa thì phải có chủ phòng ở đó mới nhận người lạ
    if (info && opts?.pub === true && (opts.auto === true || String(room!.hostId) in info.people)) info.pub = true
    const text = info ? JSON.stringify(info) : ''
    if (text === this.told) return
    this.told = text
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO kv VALUES ('.told', ?)", text)
    this.ctx.waitUntil(this.registry().report(this.code, text).catch(() => void (this.told = '?')))
  }

  private registry() {
    return this.env.REGISTRY.get(this.env.REGISTRY.idFromName('all'), { locationHint: 'apac' })
  }

  async alarm() {
    const now = Date.now()
    if (this.live().length) {
      this.after(true)
      if (this.live().length) void this.ctx.storage.setAlarm(now + WATCH_MS)
      return
    }
    const [e] = this.ctx.storage.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = '.empty'")
    // còn tên trong danh sách nghĩa là máy chủ vừa khởi động lại, chưa kịp biết mọi người đã rời
    const names = ['presence', 'gpresence'].some((b) => getAt(this.tree, [b, this.code]) !== null)
    if (names || !e) return this.after(true)
    const left = Number(e.v) + EXPIRE_MS - now
    if (left > 0) return void this.ctx.storage.setAlarm(now + left)
    this.tree = null
    this.dirty.clear()
    this.told = this.code = ''
    this.ctx.storage.sql.exec('DELETE FROM kv')
  }

  private session(ws: WebSocket): Session | null {
    return ws.deserializeAttachment() as Session | null
  }
  private save(ws: WebSocket, s: Session) {
    ws.serializeAttachment(s)
  }
  private send(ws: WebSocket, x: object) {
    this.raw(ws, JSON.stringify(x))
  }
  private raw(ws: WebSocket, text: string) {
    try {
      ws.send(text)
    } catch {
      /* vừa đứt, sự kiện đóng sẽ dọn */
    }
  }
}
