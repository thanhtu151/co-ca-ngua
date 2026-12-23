// Máy chủ online của Xóm Game trên Cloudflare Workers (gói miễn phí). Web nằm ở Vercel (và Cloudflare Pages).
//   /r/<mã phòng>  phòng chơi        /admin  số liệu cho trang quản trị        /net  công tắc khẩn        /match?kind=<game>  phòng đang chờ ghép người
import { Room } from './room'
import { Registry } from './registry'

export { Room, Registry }

export interface Env {
  ROOM: DurableObjectNamespace<Room>
  REGISTRY: DurableObjectNamespace<Registry>
  /** Mật khẩu trang quản trị, đặt bằng `wrangler secret put ADMIN_KEY` hoặc trong bảng điều khiển */
  ADMIN_KEY?: string
  /** Tự tắt: hoá đơn ước tính của kỳ này chạm chừng này USD thì game đang đo về Firebase. Đặt trong wrangler.jsonc. */
  AUTO_OFF_USD?: string
  AUTO_OFF_GAME?: string
}

const ORIGIN = /^(https:\/\/((co-ca-ngua|xom-game)(-[a-z0-9-]+)?)\.vercel\.app|https:\/\/([a-z0-9-]+\.)?xom-game\.pages\.dev|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/

/** Công tắc khẩn, nhớ vài giây để không phải hỏi sổ chung mỗi lần có người mở trang */
let net = { fb: false, off: [] as string[], at: 0 }
const NET_MS = 3000

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url)
    if (url.pathname === '/') return new Response('Xóm Game: máy chủ đang chạy.', { headers: { 'content-type': 'text/plain; charset=utf-8' } })
    if (url.pathname === '/net') {
      if (Date.now() - net.at > NET_MS) net = { ...(await env.REGISTRY.get(env.REGISTRY.idFromName('all'), { locationHint: 'apac' }).switches()), at: Date.now() }
      return Response.json({ fb: net.fb, off: net.off }, { headers: { 'access-control-allow-origin': '*', 'cache-control': 'no-store' } })
    }
    if (url.pathname === '/match') {
      const origin = req.headers.get('Origin') || ''
      if (!ORIGIN.test(origin)) return new Response('Forbidden', { status: 403 })
      const all = env.REGISTRY.get(env.REGISTRY.idFromName('all'), { locationHint: 'apac' })
      const list = await all.waiting(url.searchParams.get('kind') || '', req.headers.get('cf-connecting-ip') || '?')
      return Response.json(list, { headers: { 'access-control-allow-origin': origin, vary: 'Origin', 'cache-control': 'no-store' } })
    }
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Not found', { status: 404 })
    if (!ORIGIN.test(req.headers.get('Origin') || '')) return new Response('Forbidden', { status: 403 })
    const code = /^\/r\/([A-Z0-9]{6})$/.exec(url.pathname)?.[1]
    if (code) return env.ROOM.get(env.ROOM.idFromName(code), { locationHint: 'apac' }).fetch(req)
    if (url.pathname === '/admin') return env.REGISTRY.get(env.REGISTRY.idFromName('all'), { locationHint: 'apac' }).fetch(req)
    return new Response('Not found', { status: 404 })
  },
}
