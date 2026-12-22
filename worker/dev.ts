// Chỉ dùng khi kiểm thử trên máy (wrangler dev): thêm đường đọc/ghi thẳng dữ liệu phòng, bỏ qua luật, giống quyền owner của Firebase emulator.
// Bản đưa lên mạng dùng index.ts, không có đường này.
import main, { Registry, type Env } from './index'
import { Room as Base } from './room'
import { getAt, split, toValue } from '../src/net/tree'

export { Registry }

export class Room extends Base {
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url)
    if (!url.pathname.startsWith('/debug/')) return super.fetch(req)
    const path = url.pathname.slice('/debug/'.length)
    if (req.method === 'PUT') this.write([[path, await req.json()]], undefined, Date.now())
    return Response.json(toValue(getAt(this.tree, split(path))))
  }
}

export default {
  fetch(req: Request, env: Env) {
    const code = /^\/debug\/[a-z]+\/([A-Z0-9]{6})/.exec(new URL(req.url).pathname)?.[1]
    return code ? env.ROOM.get(env.ROOM.idFromName(code)).fetch(req) : main.fetch(req, env)
  },
}
