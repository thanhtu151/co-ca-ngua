// Theo dõi trực tiếp ai đang online. Chỉ đọc danh sách online và vài trường của phòng đang có người, không tải cả ván.
import { onValue, ref, remove, set, type Database } from 'firebase/database'
import { mergePlays, type Plays } from './plays'
import { NET, checkNet, cloudUrl, divertsToFirebase, lockCloud, unlockCloud, watchCloudAdmin } from '../net/cloud'
import type { CloudAdmin } from '../net/cloud'
import type { HourUse } from '../net/usage'
import { allBackends } from '../net/groom'
import { GAMES } from '../hub/games'
import { onlyFresh, summarize, type Presence, type RoomMeta, type Source, type Summary } from './stats'

export const CLOUD_NAME = 'cloudflare'

export type Access = 'checking' | 'locked' | 'open'

const allFirebase = () => allBackends(GAMES.map((g) => g.kind))
/** Đọc đúng nơi mà cờ VITE_NET chọn; không đặt cờ thì game nằm ở cả hai nơi nên đọc cả hai */
const useCloud = !!cloudUrl && NET !== 'fb'
const useFirebase = !cloudUrl || NET !== 'cf'

/** Nhập mật khẩu quản trị cho máy này. Đúng hay sai do luật database quyết định. */
export async function unlock(password: string): Promise<void> {
  await checkNet(true)
  // Firebase và Cloudflare có mật khẩu riêng; đúng ở nơi nào thì xem được số liệu nơi đó
  const res = await Promise.allSettled([
    ...(useFirebase || divertsToFirebase() ? allFirebase() : []).map(async (b) => set(ref(b.db, 'admins/' + (await b.auth)), password)),
    ...(useCloud ? [unlockCloud(password)] : []),
  ])
  if (res.some((r) => r.status === 'fulfilled')) return
  throw (res[0] as PromiseRejectedResult).reason
}

export async function lock(): Promise<void> {
  lockCloud()
  await Promise.all((useFirebase || divertsToFirebase() ? allFirebase() : []).map(async (b) => remove(ref(b.db, 'admins/' + (await b.auth)))))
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
  /** các game bị tắt riêng, phòng mới về Firebase */
  off: string[]
  usage: HourUse[]
  auto: CloudAdmin['auto']
  error?: string
}

/** Gọi cb mỗi khi có người vào, ra hoặc phòng đổi trạng thái */
export function watchLive(cb: (s: LiveState) => void): () => void {
  let closed = false
  const stops: (() => void)[] = []
  const watchFirebase = (b: ReturnType<typeof allFirebase>[number]) => ({
    b,
    connected: false,
    access: 'checking' as Access,
    plays: {} as Plays,
    sources: ['rooms', 'grooms'].map((p): Source => ({ prefix: `${b.name}/${p}/`, project: b.name, presence: {}, meta: {} })),
  })
  const items: ReturnType<typeof watchFirebase>[] = []
  let error: string | undefined
  const cloud = { access: (useCloud ? 'checking' : 'locked') as Access, connected: !useCloud }
  // phòng trên Cloudflare: máy chủ gom sẵn, đổi về cùng dạng với hai nhánh của Firebase
  let cloudPlays: Plays = {}
  let fallback: boolean | null = null
  let off: string[] = []
  let usage: HourUse[] = []
  let auto: CloudAdmin['auto'] = null
  const cloudSource: Source = { prefix: 'cloudflare/', project: CLOUD_NAME, presence: {}, meta: {} }
  if (useCloud)
    stops.push(
      watchCloudAdmin((s) => {
        cloud.access = s.access
        cloud.connected = s.connected || s.access === 'locked'
        cloudPlays = s.access === 'open' ? s.plays : {}
        fallback = s.access === 'open' && s.connected ? s.fb : null
        off = s.off
        usage = s.usage
        auto = s.auto
        // cờ cf nhưng có công tắc đang đưa phòng mới về Firebase: xem thêm ở đó
        if (s.access === 'open' && (s.fb || s.off.length)) openFirebase()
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
        ...(useCloud ? [{ name: CLOUD_NAME, connections: summarize([cloudSource]).connections, locked: cloud.access === 'locked' }] : []),
      ],
      plays: mergePlays([...items.map((i) => i.plays), cloudPlays]),
      fallback,
      off,
      usage,
      auto,
      error,
    })
  }
  const tick = setInterval(emit, 15_000)
  stops.push(() => clearInterval(tick))
  const openFirebase = () => {
    if (!closed && !items.length) for (const b of allFirebase()) follow(watchFirebase(b))
  }
  const follow = (it: ReturnType<typeof watchFirebase>) => {
    items.push(it)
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
  if (useFirebase) openFirebase()
  return () => {
    closed = true
    stops.forEach((f) => f())
  }
}
