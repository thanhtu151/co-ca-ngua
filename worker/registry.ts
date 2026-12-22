// Sổ chung (một Durable Object duy nhất): chống tạo phòng hàng loạt, và gom số người chơi cho trang /admin.
import { DurableObject } from 'cloudflare:workers'
import { dayOf } from '../src/net/day'
import type { Node } from '../src/net/tree'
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

async function sign(secret: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode('xom-game-admin')))
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export class Registry extends DurableObject<Env> {
  private creates = new Map<string, number[]>()
  private asks = new Map<string, number[]>()
  private fails = new Map<string, number[]>()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('p', 'q'))
    this.put('CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, info TEXT NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID')
    this.put('CREATE TABLE IF NOT EXISTS plays (day INTEGER, kind TEXT, n INTEGER NOT NULL, PRIMARY KEY (day, kind)) WITHOUT ROWID')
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

  /** Công tắc khẩn đang bật: phòng mới tạm về Firebase */
  fallback(): boolean {
    return this.ctx.storage.sql.exec("SELECT v FROM flags WHERE k = 'fb'").toArray()[0]?.v === '1'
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
    const rooms: Record<string, RoomInfo> = {}
    for (const r of this.ctx.storage.sql.exec<{ code: string; info: string }>('SELECT code, info FROM rooms')) rooms[r.code] = JSON.parse(r.info)
    const plays: Record<string, Record<string, number>> = {}
    for (const r of this.ctx.storage.sql.exec<{ day: number; kind: string; n: number }>('SELECT day, kind, n FROM plays')) (plays[r.kind] ||= {})[r.day] = r.n
    ws.send(JSON.stringify({ t: 'in', token, rooms, plays, fb: this.fallback() }))
  }

  /** Người ở ngoài cửa gửi mật khẩu; đúng thì nhận mã nhớ máy rồi nối lại bằng mã đó */
  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== 'string' || raw.length > 500) return
    if (this.ctx.getTags(ws).includes('in')) return this.command(raw)
    const ip = String(ws.deserializeAttachment())
    const key = this.env.ADMIN_KEY || ''
    const right = key.length >= 10 && (await sign(raw)) === (await sign(key))
    if (!this.under(this.fails, ip, 10, 600_000)) return ws.send(JSON.stringify({ t: 'slow' }))
    if (!right) return ws.send(JSON.stringify({ t: 'wrong', unset: key.length < 10 }))
    this.fails.delete(ip)
    ws.send(JSON.stringify({ t: 'token', token: await sign(key) }))
  }

  /** Lệnh từ trang quản trị đã mở khoá */
  private command(raw: string) {
    let m: { t?: string; fb?: unknown }
    try {
      m = JSON.parse(raw)
    } catch {
      return
    }
    if (m.t !== 'net' || typeof m.fb !== 'boolean') return
    this.put("INSERT OR REPLACE INTO flags VALUES ('fb', ?)", m.fb ? '1' : '0')
    this.tell(JSON.stringify({ t: 'net', fb: this.fallback() }))
  }

  webSocketClose(ws: WebSocket) {
    try {
      ws.close(1000, 'bye')
    } catch {
      /* đã đóng */
    }
  }
}
