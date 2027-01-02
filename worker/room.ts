// Một phòng chơi = một Durable Object. Nói chuyện với trình duyệt (src/net/cloud.ts) bằng JSON qua WebSocket.
// Không dùng setTimeout/setInterval: phòng rảnh phải ngủ được, nếu không sẽ tốn hạn mức "thời gian chạy" của gói miễn phí.
import { DurableObject } from 'cloudflare:workers'
import { getAt, overlaps, same, setAt, split, type Node } from '../src/net/tree'
import { uidOf } from '../src/net/uid'
import { applyWrites, RULES, type Change, type Write } from './core'
import type { Env } from './index'
import type { Note, RoomInfo, UseRow } from './registry'
import { SLOT_MS } from '../src/net/usage'

/**
 * Gói miễn phí chỉ cho ghi ổ 100.000 dòng mỗi ngày, nên ghi thật thưa. Giữa hai lần ghi, bản chụp phòng nằm trong
 * phần đính kèm của từng kết nối (không tính hạn mức): phòng ngủ rồi dậy vẫn đủ. Chỉ khi máy chủ khởi động lại
 * mới phải lùi về bản trên ổ.
 */
const SAVE_MS = 120_000
/** Phòng to quá không đính kèm được thì phải ghi ổ dày hơn */
const BIG_SAVE_MS = 10_000
/** Phần đính kèm tối đa 16.384 byte, chừa chỗ cho thông tin của kết nối */
const SNAP_MAX = 11_000
/** Báo sổ chung nhiều nhất 5 phút một lần, trừ khi phòng vừa có người, vừa hết người hoặc đang chờ người lạ: mỗi lần báo tốn một yêu cầu và một dòng ghi */
const REPORT_MS = 300_000
/** Tab bỏ quên vẫn giữ kết nối nhưng không báo “vẫn ở đây” nữa: quá mốc này thì không tính là có người (cùng mốc với src/net/life.ts) */
const SIGNAL_MS = 180_000
/** Mức dùng: gom chừng này khung 5 phút rồi mới gửi sổ chung, hoặc đi nhờ lần báo khác sớm hơn */
const USE_BATCH = 3
/** Mốc chống gửi dồn dập: mất cũng không sao, không đáng ghi ổ */
const TRIVIAL = ['limits', 'chatlimit']
const ALL = () => true
/** Không có tin nào chừng này thì Cloudflare cho phòng ngủ và thôi tính tiền thời gian chạy */
const NAP_MS = 10_000
/** Dòng trên ổ gom mọi nhánh nhỏ của phòng (ván, ghế, ai đang ở đây…); mỗi nhánh trong KEEP một dòng riêng */
const MAIN = '.room'
/** Trình duyệt gửi ping mỗi 20 giây; im quá lâu coi như đã rớt mạng (tab ẩn bị trình duyệt hãm còn 1 lần/phút) */
const DEAD_MS = 100_000
const SWEEP_MS = 10_000
/** Phòng chỉ còn trang đang ngủ thì không có tin nào tới: tự dậy kiểm tra */
const WATCH_MS = 900_000
/** Phòng đang nhận người lạ thì kiểm tra dày hơn, để không ghép ai vào phòng bỏ hoang */
const WATCH_OPEN_MS = 100_000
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
  snap?: Snap
}

/** Bản chụp phòng, chép vào mọi kết nối sau mỗi thay đổi; `n` lớn nhất là mới nhất */
interface Snap {
  n: number
  /** JSON của Saved; null: phòng to quá, xem trên ổ */
  data: Uint8Array | null
  use?: Use
}

/** Mức dùng chưa báo cho sổ chung */
interface Use {
  /** số tin nhận được */
  msgs: number
  /** thời gian phòng thức, ước tính */
  ms: number
  /** đông nhất trong phòng */
  n: number
  /** khung 5 phút đang đếm */
  slot: number
  /** các khung đã xong, đợi gửi chung một lần */
  past?: UseRow[]
  /** game của các ván vừa bắt đầu, chưa báo */
  plays?: string[]
}
interface Saved {
  code: string
  told: string
  toldAt: number
  flushed: number
  dirty: string[]
  tree: Node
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
type Packed = { t: 'm'; m: Exclude<ClientMsg, { t: 'hi' }>[] }

function fingerprint(s: string): string {
  let a = 0x811c9dc5, b = 0x1b873593
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    a = Math.imul(a ^ c, 0x01000193)
    b = Math.imul(b ^ c, 0x85ebca6b) ^ (b >>> 13)
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length.toString(36)
}

/** Tin báo sổ chung của một phòng đang chờ người lạ; đã vào ván thì không ghép thêm ai */
function seeking(told: string): boolean {
  if (!told.startsWith('{')) return false
  const i = JSON.parse(told) as RoomInfo
  return i.pub === true && i.status === 'lobby'
}

export class Room extends DurableObject<Env> {
  protected tree: Node = null
  /** dấu vân tay của nội dung phòng, để biết máy gửi có đang sửa trên bản mới nhất không */
  private prints = new Map<string, { node: Node; print: string }>()
  private dirty = new Set<string>()
  private flushed = 0
  private swept = 0
  private told = ''
  private toldAt = 0
  /** lần gần nhất phòng không còn ai */
  private emptied = 0
  protected code = ''
  private snapN = 0
  private big = false
  /** nội dung phòng đổi từ lần chụp trước */
  private moved = false
  private use: Use = { msgs: 0, ms: 0, n: 0, slot: 0 }
  /** lúc có việc gần nhất, để đếm thời gian thức */
  private busyAt = 0
  private sessions = new WeakMap<WebSocket, Session>()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('p', 'q'))
    let main: Node = null
    try {
      ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID')
      for (const r of ctx.storage.sql.exec<{ k: string; v: string }>('SELECT k, v FROM kv')) {
        if (r.k === '.code') this.code = r.v
        else if (r.k === '.empty') this.emptied = Number(r.v)
        else if (r.k === MAIN) main = JSON.parse(r.v)
        else if (!r.k.startsWith('.')) this.tree = setAt(this.tree, [r.k], JSON.parse(r.v)) // kể cả phòng lưu kiểu cũ, mỗi nhánh một dòng
      }
    } catch (e) {
      console.error('không đọc được ổ', e) // hết hạn mức: phòng mới vẫn chơi được, chỉ không lưu lại
    }
    if (main) this.setCore(main)
    for (const b of ['rooms', 'grooms']) this.code ||= Object.keys((getAt(this.tree, [b]) as object) || {})[0] || ''
    // còn tên người trên ổ mà không rõ đã báo gì cho sổ chung: báo lại từ đầu
    if (getAt(this.tree, ['presence']) || getAt(this.tree, ['gpresence'])) this.told = '?'
    for (const ws of ctx.getWebSockets()) this.adopt(ws)
    this.use.ms += NAP_MS // thức dậy lần nào cũng chờ thêm chừng này mới ngủ lại
    this.busyAt = Date.now()
  }

  /** Lấy lại bản chụp trong phần đính kèm nếu mới hơn bản đang có */
  private adopt(ws: WebSocket) {
    const snap = this.session(ws)?.snap
    if (!snap || snap.n <= this.snapN) return
    this.snapN = snap.n
    this.big = !snap.data
    if (snap.use) this.use = { ...snap.use }
    if (!snap.data) return
    const s = JSON.parse(new TextDecoder().decode(snap.data)) as Saved
    this.code = s.code
    this.told = s.told
    this.toldAt = s.toldAt
    this.flushed = s.flushed
    this.dirty = new Set(s.dirty)
    this.setCore(s.tree)
  }

  /** Mọi nhánh trừ các nhánh trong KEEP */
  private core(): Node {
    return Object.fromEntries(Object.entries((this.tree as Record<string, Node>) || {}).filter(([k]) => !(k in KEEP)))
  }
  private setCore(core: Node) {
    for (const k of Object.keys(this.core() as object)) this.tree = setAt(this.tree, [k], null)
    for (const [k, v] of Object.entries((core as Record<string, Node>) || {})) this.tree = setAt(this.tree, [k], v)
  }

  private stamp() {
    const saved: Saved = { code: this.code, told: this.told, toldAt: this.toldAt, flushed: this.flushed, dirty: [...this.dirty], tree: this.core() }
    const data = new TextEncoder().encode(JSON.stringify(saved))
    this.big = data.length > SNAP_MAX
    this.moved = false
    const snap: Snap = { n: ++this.snapN, data: this.big ? null : data, use: { ...this.use } }
    for (const ws of this.ctx.getWebSockets()) {
      const s = this.session(ws)
      if (s) this.save(ws, { ...s, snap })
    }
  }

  /** Mọi lệnh ghi ổ đi qua đây. Hết hạn mức thì ván vẫn chơi tiếp, chỉ không lưu xuống ổ. */
  protected put(sql: string, ...args: string[]): boolean {
    try {
      this.ctx.storage.sql.exec(sql, ...args)
      return true
    } catch (e) {
      console.error('không ghi được ổ', e)
      return false
    }
  }

  async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket', { status: 426 })
    const code = new URL(req.url).pathname.split('/').pop()!
    this.code ||= code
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
    this.use.msgs++
    let m: ClientMsg | Packed
    try {
      m = JSON.parse(raw)
    } catch {
      return ws.close(1003, 'bad message')
    }
    if (m.t === 'hi') {
      if (typeof m.key !== 'string' || m.key.length < 20 || m.key.length > 100) return ws.close(1008, 'bad key')
      const uid = await uidOf(m.key)
      this.save(ws, { ...s, uid })
      this.send(ws, { t: 'hi', now: Date.now(), m: 1 }) // m: nhận được gói gộp nhiều tin
      this.wakeIn(this.watch())
      return this.after()
    }
    if (!s.uid) return ws.close(1008, 'say hi first')
    const list = m.t === 'm' ? m.m : [m]
    if (!Array.isArray(list) || list.length > 100) return ws.close(1003, 'bad message')
    for (const x of list) {
      const now = this.session(ws) // việc trước trong gói có thể vừa đổi thông tin kết nối
      if (!now?.uid || !x) return
      await this.handle(ws, now, now.uid, x)
    }
    this.after(list.some((x) => x.t === 'f'))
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
      return this.done(ws, m.i)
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
      return this.done(ws, m.i)
    }
    // bye: hẹn việc khi kết nối đứt
    const bye = { ...s.bye }
    if (m.x) delete bye[m.p]
    else if (Object.keys(bye).length < 10 && JSON.stringify(m.v ?? null).length < 500) bye[m.p] = m.v ?? null
    else return nack()
    this.save(ws, { ...s, bye })
    this.send(ws, { t: 'ok', i: m.i })
  }

  /** Ghi xong. `n`: còn việc phải xuống ổ trước khi phòng ngủ, nhờ người chơi ngơi tay thì nhắc một tin */
  private done(ws: WebSocket, i: number) {
    const owed = this.big ? this.dirty.size > 0 : [...this.dirty].some((k) => k in KEEP)
    this.send(ws, { t: 'ok', i, ...(owed ? { n: 1 } : {}) })
  }

  webSocketClose(ws: WebSocket) {
    this.adopt(ws) // người cuối rời đi đúng lúc phòng đang ngủ
    this.gone(ws)
    this.after()
  }
  webSocketError(ws: WebSocket) {
    this.adopt(ws)
    this.gone(ws)
    this.after()
  }

  private gone(ws: WebSocket) {
    const s = this.session(ws)
    ws.serializeAttachment(null)
    this.sessions.delete(ws)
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
    // báo "vẫn ở đây" mỗi phút thì chỉ cần vào bản chụp, không đáng ghi ổ
    const beat = ([p, v]: Change) => p[0].endsWith('presence') && v !== null && getAt(old, p) !== null
    for (const c of changed) if (!TRIVIAL.includes(c[0][0]) && !beat(c)) this.dirty.add(c[0][0] in KEEP ? c[0][0] : MAIN)
    if (changed.length) this.moved = true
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
      this.use.plays = [...(this.use.plays || []), kind]
      this.moved = true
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

  /**
   * Sau mỗi tin: dọn kết nối chết, báo sổ chung nếu số người đổi, ghi ổ nếu tới giờ, chụp lại phòng.
   * `quiet`: người chơi vừa ngơi tay; `check`: dọn kết nối chết ngay, không đợi tới lượt.
   */
  protected after(quiet = false, check = false) {
    const now = Date.now()
    if (check || now - this.swept > SWEEP_MS) {
      this.swept = now
      for (const ws of this.ctx.getWebSockets()) {
        const seen = Math.max(this.session(ws)?.at || 0, this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() || 0)
        if (now - seen > DEAD_MS) this.gone(ws)
      }
      this.dropGhosts(now)
    }
    const empty = !this.live().length
    this.meter(now)
    this.report(now)
    if (empty || now - this.flushed > (this.big ? BIG_SAVE_MS : SAVE_MS)) this.flush(now)
    // những nhánh không nằm trong bản chụp phải xuống ổ trước khi phòng ngủ
    else if (quiet) this.flush(now, this.big ? ALL : (k) => k in KEEP)
    if (this.moved || quiet) {
      const small = !this.big
      this.stamp()
      // vừa lớn quá cỡ đính kèm: chưa kịp nhờ ai nhắc nên ghi ổ luôn
      if (small && this.big) this.flush(now)
    }
    if (empty && this.tree !== null) this.sleep(now)
  }

  /** Đo mức dùng cho trang quản trị, đếm theo khung 5 phút */
  private meter(now: number) {
    const n = this.live().length
    this.use.n = Math.max(this.use.n, n)
    this.use.ms += Math.min(now - this.busyAt, NAP_MS)
    this.busyAt = now
    const slot = Math.floor(now / SLOT_MS)
    this.use.slot ||= slot
    if (slot === this.use.slot && n) return
    const { msgs, ms, n: most, slot: then, past = [], plays } = this.use
    this.use = { msgs: 0, ms: 0, n, slot, past: msgs ? [...past, [then, msgs, ms, most] as UseRow].slice(-USE_BATCH * 4) : past, plays }
    this.moved = true
  }

  /** Không còn ai: ghi mốc để tính ngày xoá. Mỗi lần ghi, mỗi lần hẹn giờ đều tính một dòng nên mốc còn mới thì thôi. */
  private sleep(now: number) {
    if (now - this.emptied > 86400_000 && this.put("INSERT OR REPLACE INTO kv VALUES ('.empty', ?)", String(now))) this.emptied = now
    this.wakeIn(EXPIRE_MS)
  }

  /** Hẹn giờ dậy, trừ khi đã có hẹn sớm hơn: lúc đó dậy rồi tự hẹn tiếp */
  private wakeIn(ms: number) {
    const at = Date.now() + ms
    void this.ctx.storage
      .getAlarm()
      .then((old) => (old && old <= at ? undefined : this.ctx.storage.setAlarm(at)))
      .catch(() => {})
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

  private flush(now: number, only: (branch: string) => boolean = ALL) {
    for (const k of [...this.dirty].filter(only)) {
      if (k in KEEP) this.trim(k)
      const v = k === MAIN ? this.core() : getAt(this.tree, [k])
      const ok = v === null ? this.put('DELETE FROM kv WHERE k = ?', k) : this.put('INSERT OR REPLACE INTO kv VALUES (?, ?)', k, JSON.stringify(v))
      if (!ok) break
      this.dirty.delete(k)
      this.moved = true
    }
    if (only === ALL) this.flushed = now
  }

  private trim(branch: string) {
    const items = getAt(this.tree, [branch, this.code])
    if (!items || typeof items !== 'object') return
    const keys = Object.keys(items)
    if (keys.length <= KEEP[branch] * 1.2) return
    const old = keys.sort().slice(0, keys.length - KEEP[branch])
    this.write(old.map((k): Write => [`${branch}/${this.code}/${k}`, null]), undefined, Date.now())
  }

  /** Báo cho trang quản trị: ai đang ở phòng này. Mức dùng và số ván đi chung một lần báo. */
  private report(now: number) {
    const g = getAt(this.tree, ['grooms', this.code]) as Record<string, Node> | null
    const c = getAt(this.tree, ['rooms', this.code]) as Record<string, Node> | null
    const room = g || c
    const people = getAt(this.tree, [g ? 'gpresence' : 'presence', this.code]) as Record<string, number> | null
    // giữ lúc vào của từng người, để báo "vẫn ở đây" không bị tính là có thay đổi
    const before = this.told.startsWith('{') ? (JSON.parse(this.told) as RoomInfo).people : {}
    const joined = people && Object.fromEntries(Object.entries(people).filter(([, at]) => at > now - SIGNAL_MS).map(([id, at]) => [id, before[id] ?? at]))
    const info: RoomInfo | null =
      room && joined && Object.keys(joined).length
        ? { kind: g ? String(g.kind) : 'cangua', status: String(room.status), seats: room.seats, people: joined, createdAt: Number(room.createdAt) || 0, resetAt: Number(room.resetAt) || 0 }
        : null
    const opts = (room?.opts || room?.settings) as Record<string, Node> | undefined
    // phòng rủ bạn đang mở cửa thì phải có chủ phòng ở đó mới nhận người lạ
    if (info && opts?.pub === true && (opts.auto === true || String(room!.hostId) in info.people)) info.pub = true
    const text = info ? JSON.stringify(info) : ''
    const { past = [], plays = [] } = this.use
    // phòng đang chờ người lạ thì báo ngay, để ghép đúng số người
    const news = text !== this.told && (!text || !this.told.startsWith('{') || seeking(text) || this.open() || now - this.toldAt >= REPORT_MS)
    const owed = past.length > 0 || plays.length > 0
    if (!news && past.length < USE_BATCH && !(owed && !this.live().length)) return
    const note: Note = { code: this.code, past, plays, kind: g ? String(g.kind) : c ? 'cangua' : '' }
    if (text !== this.told) {
      note.info = this.told = text
      this.toldAt = now
    }
    this.use = { ...this.use, past: [], plays: [] }
    this.moved = true
    const lost = () => {
      if (note.info !== undefined) this.told = '?'
      this.use.past = [...past, ...(this.use.past || [])].slice(-USE_BATCH * 4)
      this.use.plays = [...plays, ...(this.use.plays || [])]
      this.moved = true
    }
    this.ctx.waitUntil(this.registry().note(note).catch(lost))
  }

  /** Sổ chung hỏi lại: dọn người đã đứt kết nối rồi trả lời hiện trạng, '' nếu không còn ai */
  check(): string {
    this.after(false, true)
    return this.told.startsWith('{') ? this.told : ''
  }

  /** Lần báo gần nhất cho biết phòng đang chờ người lạ */
  private open() {
    return seeking(this.told)
  }
  private watch() {
    return this.open() ? WATCH_OPEN_MS : WATCH_MS
  }

  private registry() {
    return this.env.REGISTRY.get(this.env.REGISTRY.idFromName('all'), { locationHint: 'apac' })
  }

  async alarm() {
    const now = Date.now()
    // còn tên trong danh sách nghĩa là máy chủ vừa khởi động lại, chưa kịp biết mọi người đã rời
    const names = ['presence', 'gpresence'].some((b) => getAt(this.tree, [b, this.code]) !== null)
    if (this.live().length || names || !this.emptied) {
      this.after(false, true)
      if (this.live().length) this.wakeIn(this.watch())
      return
    }
    const left = this.emptied + EXPIRE_MS - now
    if (left > 0) return this.wakeIn(left)
    this.tree = null
    this.dirty.clear()
    this.told = this.code = ''
    this.emptied = 0
    this.put('DELETE FROM kv')
  }

  private session(ws: WebSocket): Session | null {
    const known = this.sessions.get(ws)
    if (known) return known
    const s = ws.deserializeAttachment() as Session | null
    if (s) this.sessions.set(ws, s)
    return s
  }
  private save(ws: WebSocket, s: Session) {
    this.sessions.set(ws, s)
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
