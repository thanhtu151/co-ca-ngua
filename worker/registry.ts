// Sổ chung (một Durable Object duy nhất): chống tạo phòng hàng loạt, và gom số người chơi cho trang /admin.
import { DurableObject } from 'cloudflare:workers'
import { dayOf } from '../src/net/day'
import type { Node } from '../src/net/tree'
import { HOUR_SLOTS, SLOT_MS, billSoFar, cycleStart, type HourUse } from '../src/net/usage'
import type { Env } from './index'

export interface RoomInfo {
  kind: string
  status: string
  seats: Node
  /** mã người → lúc vào */
  people: Record<string, number>
  createdAt?: number
  resetAt?: number
  /** đang nhận người lạ */
  pub?: boolean
}

const STALE_MS = 86400_000
/** Dòng lâu không được báo lại thì hỏi thẳng phòng: tin "hết người" có thể đã lạc, hoặc phòng chưa từng thức dậy sau khi máy chủ khởi động lại */
const ASK_MS = 600_000
/** Hỏi song song từng đợt chừng này phòng; nhiều nhất nửa giờ một lượt, vì mỗi lần hỏi là một yêu cầu tính vào hạn mức */
const ASK_BATCH = 20
const ASK_EVERY_MS = 1800_000
/** Giữ số liệu mức dùng 14 ngày, gửi cho trang quản trị 48 giờ gần nhất */
const USAGE_KEEP = (14 * 86400_000) / SLOT_MS
const USAGE_SHOW = (48 * 3600_000) / SLOT_MS
const KIND = /^[a-z]{2,20}$/

async function sign(secret: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode('xom-game-admin')))
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** khung 5 phút, số tin, thời gian có người (ms), đông nhất trong phòng */
export type UseRow = [slot: number, msgs: number, ms: number, most: number]

/** Một lần phòng báo sổ chung: mọi thứ đang nợ đi chung, vì mỗi lần gọi là một yêu cầu */
export interface Note {
  code: string
  kind: string
  /** ai đang ở phòng, '' là hết người; không có thì giữ nguyên dòng cũ */
  info?: string
  past: UseRow[]
  /** game của các ván vừa bắt đầu */
  plays: string[]
}

export class Registry extends DurableObject<Env> {
  private creates = new Map<string, number[]>()
  private asks = new Map<string, number[]>()
  private fails = new Map<string, number[]>()
  private asked = 0
  protected askMs = ASK_MS
  protected askEveryMs = ASK_EVERY_MS

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('p', 'q'))
    this.put('CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, info TEXT NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID')
    this.put('CREATE TABLE IF NOT EXISTS plays (day INTEGER, kind TEXT, n INTEGER NOT NULL, PRIMARY KEY (day, kind)) WITHOUT ROWID')
    this.put('CREATE TABLE IF NOT EXISTS usage (slot INTEGER, kind TEXT, msgs INTEGER NOT NULL, ms INTEGER NOT NULL, peak INTEGER NOT NULL, PRIMARY KEY (slot, kind)) WITHOUT ROWID')
    this.put('CREATE TABLE IF NOT EXISTS spend (cycle INTEGER, kind TEXT, msgs INTEGER NOT NULL, ms INTEGER NOT NULL, PRIMARY KEY (cycle, kind)) WITHOUT ROWID')
    this.put('CREATE TABLE IF NOT EXISTS flags (k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID')
  }

  /** Hết hạn mức ghi thì bỏ qua: vẫn cho tạo phòng, trang quản trị đang mở vẫn nhận tin */
  protected put(sql: string, ...args: (string | number)[]) {
    try {
      this.ctx.storage.sql.exec(sql, ...args)
    } catch (e) {
      console.error('không ghi được sổ', e)
    }
  }

  /** Công tắc ở trang quản trị. `fb`: mọi phòng mới về Firebase; `off`: chỉ các game này về Firebase */
  switches(): { fb: boolean; off: string[] } {
    const on = this.ctx.storage.sql.exec<{ k: string }>("SELECT k FROM flags WHERE v = '1'").toArray().map((r) => r.k)
    return { fb: on.includes('fb'), off: on.filter((k) => k.startsWith('off:')).map((k) => k.slice(4)) }
  }

  note(n: Note): void {
    if (n.info !== undefined) this.report(n.code, n.info)
    for (const kind of n.plays) this.played(kind)
    if (n.kind && n.past.length) this.usedAll(n.kind, n.past)
  }

  /** Một phòng báo mức dùng của vài khung 5 phút */
  usedAll(kind: string, rows: UseRow[]): void {
    let peak = 0
    for (const r of this.ctx.storage.sql.exec<{ info: string }>('SELECT info FROM rooms')) {
      const i = JSON.parse(r.info) as RoomInfo
      if (i.kind === kind) peak += Object.keys(i.people).length
    }
    for (const [slot, msgs, ms, most] of rows)
      this.put(
        'INSERT INTO usage VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET msgs = msgs + excluded.msgs, ms = ms + excluded.ms, peak = MAX(peak, excluded.peak)',
        slot, kind, msgs, Math.round(ms), Math.max(peak, most),
      )
    const sum = (i: 1 | 2) => Math.round(rows.reduce((s, r) => s + r[i], 0))
    this.spend(kind, sum(1), sum(2))
  }

  /** Cộng dồn theo kỳ hoá đơn, rồi xem đã chạm ngưỡng tự tắt chưa */
  private spend(kind: string, msgs: number, ms: number) {
    const cycle = cycleStart(Date.now())
    const sql = this.ctx.storage.sql
    // lần đầu trong kỳ: lấy cả số đã đo từ trước (gồm luôn lần báo này)
    if (!sql.exec('SELECT 1 FROM spend WHERE cycle = ? LIMIT 1', cycle).toArray().length)
      this.put('INSERT INTO spend SELECT ?, kind, SUM(msgs), SUM(ms) FROM usage WHERE slot >= ? GROUP BY kind', cycle, Math.floor(cycle / SLOT_MS))
    else this.put('INSERT INTO spend VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET msgs = msgs + excluded.msgs, ms = ms + excluded.ms', cycle, kind, msgs, ms)
    if (kind === this.env.AUTO_OFF_GAME) this.autoOff(kind)
  }

  /** Hoá đơn ước tính của kỳ này, tính mọi game */
  private bill(): number {
    const r = this.ctx.storage.sql.exec<{ msgs: number | null }>('SELECT SUM(msgs) AS msgs FROM spend WHERE cycle = ?', cycleStart(Date.now())).toArray()[0]
    return billSoFar(r?.msgs || 0)
  }

  /** Hoá đơn chạm ngưỡng thì tắt game đang đo bằng đúng công tắc riêng của game đó ở trang quản trị */
  private autoOff(kind: string) {
    const limit = Number(this.env.AUTO_OFF_USD)
    const bill = this.bill()
    if (!(limit > 0) || bill < limit || this.switches().off.includes(kind)) return
    this.flag('off:' + kind, true)
    const at = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 19).replace('T', ' ')
    const line = `TỰ TẮT | ${at} giờ VN | hoá đơn ước tính ${bill.toFixed(4)} USD, chạm ngưỡng ${limit} USD | game ${kind} | phòng mới về Firebase, phòng đang chơi chạy nốt`
    console.log(line)
    this.put("INSERT OR REPLACE INTO flags VALUES ('autolog', ?)", line)
    this.tell(JSON.stringify({ t: 'net', ...this.switches(), auto: this.auto() }))
  }
  private auto() {
    const log = this.ctx.storage.sql.exec<{ v: string }>("SELECT v FROM flags WHERE k = 'autolog'").toArray()[0]?.v || ''
    return { usd: Number(this.env.AUTO_OFF_USD) || 0, kind: this.env.AUTO_OFF_GAME || '', bill: this.bill(), log }
  }

  private usage(): HourUse[] {
    const from = Math.floor(Date.now() / SLOT_MS) - USAGE_SHOW
    const per = `SELECT slot / ${HOUR_SLOTS} AS hour, kind, SUM(msgs) AS msgs, SUM(ms) AS ms, MAX(peak) AS peak, MAX(msgs) AS top FROM usage WHERE slot > ? GROUP BY 1, 2`
    // tổng mọi game tính riêng: các game đông nhất ở những lúc khác nhau
    const all = `SELECT slot / ${HOUR_SLOTS} AS hour, '' AS kind, SUM(m) AS msgs, SUM(t) AS ms, MAX(p) AS peak, MAX(m) AS top FROM (SELECT slot, SUM(msgs) AS m, SUM(ms) AS t, SUM(peak) AS p FROM usage WHERE slot > ? GROUP BY slot) GROUP BY 1`
    return [per, all].flatMap((q) => this.ctx.storage.sql.exec(q, from).toArray() as unknown as HourUse[])
  }

  /** Mỗi người 3 phòng trong 24 giây; mỗi địa chỉ mạng 60 phòng trong 10 phút (cả công ty chung một địa chỉ) */
  allowCreate(uid: string, ip: string): boolean {
    return this.under(this.creates, 'u' + uid, 3, 24_000) && this.under(this.creates, 'i' + ip, 60, 600_000)
  }

  /** Các phòng nhận người lạ, đang chờ thêm người */
  waiting(kind: string, ip: string): { code: string; n: number; at: number }[] {
    if (!this.under(this.asks, ip, 300, 60_000)) return []
    const out: { code: string; n: number; at: number }[] = []
    for (const r of this.ctx.storage.sql.exec<{ code: string; info: string }>('SELECT code, info FROM rooms')) {
      const i = JSON.parse(r.info) as RoomInfo
      if (!i.pub || i.kind !== kind || i.status !== 'lobby') continue
      const n = Object.values(i.seats || {}).filter((s) => s && !s.bot && s.id in i.people).length
      if (n) out.push({ code: r.code, n, at: Math.max(i.createdAt || 0, i.resetAt || 0) })
    }
    return out
  }

  private under(m: Map<string, number[]>, key: string, max: number, ms: number): boolean {
    const now = Date.now()
    if (m.size > 5000) m.clear()
    const list = (m.get(key) || []).filter((t) => t > now - ms)
    if (list.length >= max) return false
    m.set(key, [...list, now])
    return true
  }

  report(code: string, info: string): void {
    if (info) this.put('INSERT OR REPLACE INTO rooms VALUES (?, ?, ?)', code, info, Date.now())
    else this.put('DELETE FROM rooms WHERE code = ?', code)
    this.tell(JSON.stringify({ t: 'room', code, info: info ? JSON.parse(info) : null }))
  }

  /** Lúc có người xem trang quản trị: hỏi lại các phòng lâu không báo, bỏ phòng thật ra đã trống */
  private async recheck() {
    const now = Date.now()
    if (now - this.asked < this.askEveryMs) return
    this.asked = now
    const old = this.ctx.storage.sql.exec<{ code: string; at: number }>('SELECT code, at FROM rooms WHERE at < ?', now - this.askMs).toArray()
    for (let i = 0; i < old.length; i += ASK_BATCH)
      await Promise.all(
        old.slice(i, i + ASK_BATCH).map(async ({ code, at }) => {
          const info = await this.env.ROOM.get(this.env.ROOM.idFromName(code)).check().catch(() => null)
          if (info !== '') return
          // trong lúc hỏi có người vừa vào thì phòng đã tự báo dòng mới
          const same = this.ctx.storage.sql.exec('SELECT 1 FROM rooms WHERE code = ? AND at = ?', code, at).toArray().length
          if (same) this.report(code, '')
        }),
      )
  }

  /** Một ván vừa bắt đầu */
  played(kind: string): void {
    const day = dayOf(Date.now())
    this.put('INSERT INTO plays VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1', day, kind)
    const n = this.ctx.storage.sql.exec<{ n: number }>('SELECT n FROM plays WHERE day = ? AND kind = ?', day, kind).toArray()[0]?.n || 0
    this.tell(JSON.stringify({ t: 'play', kind, day, n }))
  }

  private tell(text: string) {
    for (const ws of this.ctx.getWebSockets('in')) {
      try {
        ws.send(text)
      } catch {
        /* vừa đứt */
      }
    }
  }

  async fetch(req: Request): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair()
    const token = new URL(req.url).searchParams.get('token') || ''
    if (token && (await this.valid(token))) {
      this.ctx.acceptWebSocket(server, ['in'])
      this.welcome(server, token)
    } else {
      // chưa có quyền: đợi mật khẩu
      this.ctx.acceptWebSocket(server, ['door'])
      server.serializeAttachment(req.headers.get('cf-connecting-ip') || '?')
      server.send(JSON.stringify({ t: 'locked' }))
    }
    return new Response(null, { status: 101, webSocket: client })
  }

  private async valid(token: string): Promise<boolean> {
    const key = this.env.ADMIN_KEY || ''
    return key.length >= 10 && token === (await sign(key))
  }

  private welcome(ws: WebSocket, token: string) {
    this.put('DELETE FROM rooms WHERE at < ?', Date.now() - STALE_MS)
    this.put('DELETE FROM usage WHERE slot < ?', Math.floor(Date.now() / SLOT_MS) - USAGE_KEEP)
    const rooms: Record<string, RoomInfo> = {}
    for (const r of this.ctx.storage.sql.exec<{ code: string; info: string }>('SELECT code, info FROM rooms')) rooms[r.code] = JSON.parse(r.info)
    const plays: Record<string, Record<string, number>> = {}
    for (const r of this.ctx.storage.sql.exec<{ day: number; kind: string; n: number }>('SELECT day, kind, n FROM plays')) (plays[r.kind] ||= {})[r.day] = r.n
    ws.send(JSON.stringify({ t: 'in', token, rooms, plays, ...this.switches(), usage: this.usage(), auto: this.auto() }))
    this.ctx.waitUntil(this.recheck())
  }

  /** Người ở ngoài cửa gửi mật khẩu; đúng thì nhận mã nhớ máy rồi nối lại bằng mã đó */
  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== 'string' || raw.length > 500) return
    if (this.ctx.getTags(ws).includes('in')) return this.command(ws, raw)
    const ip = String(ws.deserializeAttachment())
    const key = this.env.ADMIN_KEY || ''
    const right = key.length >= 10 && (await sign(raw)) === (await sign(key))
    if (!this.under(this.fails, ip, 10, 600_000)) return ws.send(JSON.stringify({ t: 'slow' }))
    if (!right) return ws.send(JSON.stringify({ t: 'wrong', unset: key.length < 10 }))
    this.fails.delete(ip)
    ws.send(JSON.stringify({ t: 'token', token: await sign(key) }))
  }

  /** Lệnh từ trang quản trị đã mở khoá */
  private command(ws: WebSocket, raw: string) {
    let m: { t?: string; fb?: unknown; kind?: unknown; off?: unknown }
    try {
      m = JSON.parse(raw)
    } catch {
      return
    }
    if (m.t === 'usage') {
      this.ctx.waitUntil(this.recheck())
      return ws.send(JSON.stringify({ t: 'usage', usage: this.usage(), auto: this.auto() }))
    }
    if (m.t === 'net' && typeof m.fb === 'boolean') this.flag('fb', m.fb)
    else if (m.t === 'off' && typeof m.kind === 'string' && KIND.test(m.kind) && typeof m.off === 'boolean') this.flag('off:' + m.kind, m.off)
    else return
    this.tell(JSON.stringify({ t: 'net', ...this.switches() }))
  }
  private flag(k: string, on: boolean) {
    this.put('INSERT OR REPLACE INTO flags VALUES (?, ?)', k, on ? '1' : '0')
  }

  webSocketClose(ws: WebSocket) {
    try {
      ws.close(1000, 'bye')
    } catch {
      /* đã đóng */
    }
  }
}
