// Chỉ dùng khi kiểm thử trên máy (wrangler dev): thêm đường đọc/ghi thẳng dữ liệu phòng, bỏ qua luật, giống quyền owner của Firebase emulator.
// Bản đưa lên mạng dùng index.ts, không có đường này.
import main, { Registry as BaseRegistry, type Env } from './index'
import { Room as Base } from './room'
import { getAt, split, toValue } from '../src/net/tree'

export class Registry extends BaseRegistry {
  protected askMs = 2_000
  protected askEveryMs = 0
  protected put(sql: string, ...args: (string | number)[]) {
    super.put(sql, ...args)
    if (args.length) console.log('ROW', Date.now(), args[0], 'registry')
  }
}

export class Room extends Base {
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
