// Theo dõi trực tiếp ai đang online. Chỉ đọc danh sách online và vài trường của phòng đang có người, không tải cả ván.
import { onValue, ref, remove, set, type Database } from 'firebase/database'
import { mergePlays, type Plays } from './plays'
import { cloudUrl, lockCloud, unlockCloud, watchCloudAdmin } from '../net/cloud'
import { allBackends } from '../net/groom'
import { GAMES } from '../hub/games'
import { onlyFresh, summarize, type Presence, type RoomMeta, type Source, type Summary } from './stats'

export const CLOUD_NAME = 'cloudflare'

export type Access = 'checking' | 'locked' | 'open'

const backends = () => allBackends(GAMES.map((g) => g.kind))

/** Nhập mật khẩu quản trị cho máy này. Đúng hay sai do luật database quyết định. */
export async function unlock(password: string): Promise<void> {
  // Firebase và Cloudflare có mật khẩu riêng; đúng ở nơi nào thì xem được số liệu nơi đó
  const res = await Promise.allSettled([
    ...backends().map(async (b) => set(ref(b.db, 'admins/' + (await b.auth)), password)),
    ...(cloudUrl ? [unlockCloud(password)] : []),
  ])
  if (res.some((r) => r.status === 'fulfilled')) return
  throw (res[0] as PromiseRejectedResult).reason
}

export async function lock(): Promise<void> {
  lockCloud()
  await Promise.all(backends().map(async (b) => remove(ref(b.db, 'admins/' + (await b.auth)))))
}

function watchBranch(db: Database, presPath: string, roomPath: string, src: Source, changed: () => void, denied: (e: Error) => void): () => void {
  const watching = new Map<string, () => void>()
  const fields = roomPath === 'rooms' ? (['status', 'seats', 'createdAt', 'resetAt'] as const) : (['kind', 'status', 'seats', 'createdAt', 'resetAt'] as const)
  const stop = onValue(
    ref(db, presPath),
    (s) => {
      src.presence = (s.val() || {}) as Presence
      for (const [code, off] of watching)
        if (!src.presence[code]) {
          off()
          watching.delete(code)
          delete src.meta[code]
        }
      for (const code of Object.keys(src.presence)) {
        if (watching.has(code)) continue
        const m: RoomMeta = (src.meta[code] = roomPath === 'rooms' ? { kind: 'cangua' } : {})
        const offs = fields.map((f) =>
          onValue(
            ref(db, `${roomPath}/${code}/${f}`),
            (v) => {
              m[f] = v.val() ?? undefined
              changed()
            },
            () => {},
          ),
        )
        watching.set(code, () => offs.forEach((o) => o()))
      }
      changed()
    },
    denied,
  )
  return () => {
    stop()
    watching.forEach((off) => off())
  }
}

export interface LiveState {
  access: Access
  connected: boolean
  summary: Summary
  plays: Plays
  /** số kết nối theo từng Firebase project, mỗi project có giới hạn riêng */
  projects: { name: string; connections: number; locked: boolean }[]
  /** công tắc khẩn đưa phòng mới về Firebase; null nếu trang này chưa mở được Cloudflare */
  fallback: boolean | null
  error?: string
}

/** Gọi cb mỗi khi có người vào, ra hoặc phòng đổi trạng thái */
export function watchLive(cb: (s: LiveState) => void): () => void {
  let closed = false
  const stops: (() => void)[] = []
  const items = backends().map((b) => ({
    b,
    connected: false,
    access: 'checking' as Access,
    plays: {} as Plays,
    sources: ['rooms', 'grooms'].map((p): Source => ({ prefix: `${b.name}/${p}/`, project: b.name, presence: {}, meta: {} })),
  }))
  let error: string | undefined
  const cloud = { access: (cloudUrl ? 'checking' : 'locked') as Access, connected: !cloudUrl }
  // phòng trên Cloudflare: máy chủ gom sẵn, đổi về cùng dạng với hai nhánh của Firebase
  let cloudPlays: Plays = {}
  let fallback: boolean | null = null
  const cloudSource: Source = { prefix: 'cloudflare/', project: CLOUD_NAME, presence: {}, meta: {} }
  if (cloudUrl)
    stops.push(
      watchCloudAdmin((s) => {
        cloud.access = s.access
        cloud.connected = s.connected || s.access === 'locked'
        cloudPlays = s.access === 'open' ? s.plays : {}
        fallback = s.access === 'open' && s.connected ? s.fb : null
        const rooms = s.access === 'open' ? Object.entries(s.rooms) : []
        cloudSource.presence = Object.fromEntries(rooms.map(([code, r]) => [code, r.people]))
        cloudSource.meta = Object.fromEntries(rooms.map(([code, r]) => [code, r as RoomMeta]))
        emit()
      }),
    )
  const emit = () => {
    if (closed) return
    const all = [...items.map((i) => i.access), cloud.access]
    const access = all.includes('open') ? 'open' : all.includes('checking') ? 'checking' : 'locked'
    cb({
      access,
      connected: items.every((i) => i.connected) && cloud.connected,
      // máy chủ Cloudflare tự ngắt trang im lặng; Firebase thì lọc ở đây. Số kết nối bên dưới vẫn đếm đủ vì chúng còn chiếm chỗ.
      summary: summarize([...items.flatMap((i) => i.sources.map((s) => ({ ...s, presence: onlyFresh(s.presence, i.b.now()) }))), cloudSource]),
      projects: [
        ...items.map((i) => ({ name: i.b.name, connections: summarize(i.sources).connections, locked: i.access === 'locked' })),
        ...(cloudUrl ? [{ name: CLOUD_NAME, connections: summarize([cloudSource]).connections, locked: cloud.access === 'locked' }] : []),
      ],
      plays: mergePlays([...items.map((i) => i.plays), cloudPlays]),
      fallback,
      error,
    })
  }
  const tick = setInterval(emit, 15_000)
  stops.push(() => clearInterval(tick))
  for (const it of items) {
    stops.push(it.b.onConnected((c) => ((it.connected = c), emit())))
    it.b.auth.then(
      () => {
        if (closed) return
        const changed = () => {
          if (it.access !== 'locked') it.access = 'open'
          emit()
        }
        const denied = () => {
          it.access = 'locked'
          for (const s of it.sources) s.presence = s.meta = {}
          emit()
        }
        // bị từ chối ở đây không khoá cả trang: có thể chỉ là luật mới chưa lên
        stops.push(onValue(ref(it.b.db, 'plays'), (s) => ((it.plays = s.val() || {}), emit()), () => ((it.plays = {}), emit())))
        stops.push(watchBranch(it.b.db, 'presence', 'rooms', it.sources[0], changed, denied))
        stops.push(watchBranch(it.b.db, 'gpresence', 'grooms', it.sources[1], changed, denied))
      },
      (e: Error) => {
        error = e.message
        emit()
      },
    )
  }
  return () => {
    closed = true
    stops.forEach((f) => f())
  }
}
