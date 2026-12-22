// Ghép người chơi ngẫu nhiên. Phòng mở cho người lạ có cờ `pub` trong opts (cờ cá ngựa: settings).
// Phòng tạo để rủ bạn không có cờ này nên không bị ghép, trừ khi chủ phòng tự bật. Phòng do nút Chơi ngay mở có thêm cờ `auto`: tự bắt đầu, tự trao quyền chủ phòng.
// Danh sách phòng đang chờ: game trên Cloudflare hỏi sổ chung của máy chủ (worker/registry.ts), game trên Firebase nằm ở nhánh open/<game>/<mã phòng>.
import { cloudHosts, cloudUrl, isCloudCode, releaseCloudRoom } from './cloud'
import { SIGNAL_MS, type LifeSeat } from './life'
import { cloudDb, get, onDisconnect, onValue, ref, remove, runTransaction, serverTimestamp, set, unpark, type Database } from './rtdb'

export interface OpenRoom {
  code: string
  /** số người đang chờ */
  n: number
  /** lúc phòng được mở */
  at: number
}

type Opts = Record<string, unknown>
interface RawRoom {
  kind?: string
  status?: string
  opts?: Opts
  settings?: Opts
  seats?: Record<string, LifeSeat | false | null>
}

export const isOlder = (a: OpenRoom, b: OpenRoom) => a.at < b.at || (a.at === b.at && a.code < b.code)
/** Phòng đông người hơn trước, rồi tới phòng chờ lâu hơn */
export const byBest = (a: OpenRoom, b: OpenRoom) => b.n - a.n || (isOlder(a, b) ? -1 : 1)
/** Hai người bấm cùng lúc thì mỗi người mở một phòng: người ở phòng mới hơn dời sang phòng cũ hơn, nên không ai đổi chéo cho nhau */
export const worthMoving = (mine: OpenRoom) => (o: OpenRoom) => o.n > 1 || isOlder(o, mine)

/** Ngồi vào ghế trống đầu tiên; null nếu phòng không còn nhận người */
export function sitDown(raw: RawRoom | null, kind: string, seatCount: (opts: Opts) => number, me: LifeSeat): RawRoom | null {
  const opts = raw?.opts || raw?.settings
  if (!raw || !opts?.pub || raw.status !== 'lobby' || (raw.kind || 'cangua') !== kind) return null
  const seats = { ...raw.seats }
  if (Object.values(seats).some((s) => s && s.id === me.id)) return null
  for (let i = 0; i < seatCount(opts); i++) if (!seats[i]) return { ...raw, seats: { ...seats, [i]: me } }
  return null
}

function within<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error('timeout')), ms))])
}

export interface Matcher {
  /** Tìm và giữ một ghế trong phòng đang chờ; trả về mã phòng, hoặc '' nếu chưa có phòng nào */
  join(me: LifeSeat, ok?: (o: OpenRoom) => boolean): Promise<string>
  /** Đưa phòng vào danh sách chờ */
  post(o: OpenRoom, uid: string): void
  /** Thôi phụ trách việc đưa tin; `gone`: gỡ luôn phòng khỏi danh sách */
  unpost(code: string, gone: boolean): void
}

export function matcher(kind: string, seatCount: (opts: Opts) => number, firebase: () => Database): Matcher {
  const branch = kind === 'cangua' ? 'rooms' : 'grooms'
  const cloud = cloudHosts(kind)
  const spot = (code: string) => ref(firebase(), `open/${kind}/${code}`)

  async function find(): Promise<OpenRoom[]> {
    if (cloud) {
      const res = await fetch(`${cloudUrl}/match?kind=${kind}`)
      return res.ok ? res.json() : []
    }
    unpark(firebase())
    const all = ((await get(ref(firebase(), 'open/' + kind))).val() || {}) as Record<string, { n: number; at: number; t: number }>
    const list = Object.entries(all)
    for (const [code, o] of list) if (o.t < Date.now() - 2 * 600_000) remove(spot(code)).catch(() => {})
    return list.filter(([, o]) => o.t > Date.now() - SIGNAL_MS).map(([code, o]) => ({ code, n: o.n, at: o.at }))
  }

  async function take(code: string, me: LifeSeat): Promise<boolean> {
    const room = ref(cloud ? cloudDb(code) : firebase(), `${branch}/${code}`)
    let off = () => {}
    let sat = false
    try {
      // nghe phòng trước để việc giữ ghế chạy trên dữ liệu thật
      await within(new Promise<void>((yes, no) => (off = onValue(room, () => yes(), no))), 8000)
      const res = await within(
        runTransaction(room, (cur) => {
          const next = sitDown(cur, kind, seatCount, me)
          sat = !!next
          return next ?? undefined
        }),
        8000,
      )
      return res.committed && sat
    } catch {
      return false
    } finally {
      off()
      if (cloud) releaseCloudRoom(code)
    }
  }

  return {
    async join(me, ok = () => true) {
      const list = await within(find(), 8000).catch(() => [] as OpenRoom[])
      for (const o of list.filter(ok).sort(byBest).slice(0, 4)) if (await take(o.code, me)) return o.code
      return ''
    },
    // phòng Cloudflare thì máy chủ tự biết phòng nào đang chờ
    post(o, uid) {
      if (cloud || isCloudCode(o.code)) return
      onDisconnect(spot(o.code)).remove().catch(() => {})
      set(spot(o.code), { by: uid, n: o.n, at: o.at, t: serverTimestamp() }).catch(() => {})
    },
    unpost(code, gone) {
      if (cloud || isCloudCode(code)) return
      onDisconnect(spot(code)).cancel().catch(() => {})
      if (gone) remove(spot(code)).catch(() => {})
    },
  }
}
