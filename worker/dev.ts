// Chỉ dùng khi kiểm thử trên máy (wrangler dev): thêm đường đọc/ghi thẳng dữ liệu phòng, bỏ qua luật, giống quyền owner của Firebase emulator.
// Bản đưa lên mạng dùng index.ts, không có đường này.
import main, { Registry as BaseRegistry, type Env } from './index'
import { Room as Base } from './room'
import { getAt, split, toValue } from '../src/net/tree'

/** COUNT=1: in từng tin và từng lần hỏi sổ chung, để đếm yêu cầu */
const count = (env: Env, ...x: unknown[]) => (env as { COUNT?: string }).COUNT && console.log('REQ', Date.now(), ...x)

export class Registry extends BaseRegistry {
  protected askMs = 2_000
  protected askEveryMs = 0
  report(code: string, info: string) {
    count(this.env, code, 'sổ', 'report')
    super.report(code, info)
  }
  usedAll(...a: Parameters<BaseRegistry['usedAll']>) {
    count(this.env, '-', 'sổ', 'used')
    super.usedAll(...a)
  }
  played(kind: string) {
    count(this.env, '-', 'sổ', 'played')
    super.played(kind)
  }
  allowCreate(uid: string, ip: string) {
    count(this.env, '-', 'sổ', 'allowCreate')
    return super.allowCreate(uid, ip)
  }
  waiting(kind: string, ip: string) {
    count(this.env, '-', 'sổ', 'waiting')
    return super.waiting(kind, ip)
  }
  switches() {
    count(this.env, '-', 'sổ', 'switches')
    return super.switches()
  }
  protected put(sql: string, ...args: (string | number)[]) {
    super.put(sql, ...args)
    if (args.length) console.log('ROW', Date.now(), args[0], 'registry')
  }
}

export class Room extends Base {
  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if ((this.env as { COUNT?: string }).COUNT) {
      const m = JSON.parse(String(raw)) as { t: string; p?: string; w?: [string][]; m?: { t: string }[] }
      const late = m.t === 'tx' && (m as { r?: string }).r !== this['rev'](m.p!) ? '-trễ' : ''
      count(this.env, this.code, 'tin' + late, m.m ? 'gộp' + m.m.length : m.t + ':' + (m.w ? [...new Set(m.w.map(([p]) => split(p)[0]))].join('+') : m.p ? split(m.p)[0] : ''))
    }
    return super.webSocketMessage(ws, raw)
  }
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url)
    if (!url.pathname.startsWith('/debug/')) return super.fetch(req)
    const path = url.pathname.slice('/debug/'.length)
    if (req.method === 'PUT') {
      this.write([[path, await req.json()]], undefined, Date.now())
      this.after()
    }
    return Response.json(toValue(getAt(this.tree, split(path))))
  }

  /** In từng dòng ghi ổ để đo hạn mức; FULL=1 thì giả như đã hết hạn mức */
  protected put(sql: string, ...args: string[]): boolean {
    if ((this.env as { FULL?: string }).FULL) return false
    const ok = super.put(sql, ...args)
    console.log('ROW', Date.now(), this.code, sql.includes('.code') ? '.code' : args[0])
    return ok
  }
}

export default {
  async fetch(req: Request, env: Env) {
    // giả một dòng sổ chung bị kẹt: tin "hết người" của phòng đã lạc
    const stuck = /^\/debug-stuck\/([A-Z0-9]{6})$/.exec(new URL(req.url).pathname)?.[1]
    if (stuck) {
      await env.REGISTRY.get(env.REGISTRY.idFromName('all')).report(stuck, await req.text())
      return new Response('ok')
    }
    const code = /^\/debug\/[a-z]+\/([A-Z0-9]{6})/.exec(new URL(req.url).pathname)?.[1]
    return code ? env.ROOM.get(env.ROOM.idFromName(code)).fetch(req) : main.fetch(req, env)
  },
}
