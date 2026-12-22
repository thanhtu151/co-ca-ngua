// Theo dõi trực tiếp ai đang online. Chỉ đọc danh sách online và vài trường của phòng đang có người, không tải cả ván.
import { onValue, ref, remove, set, type Database } from 'firebase/database'
import { allBackends } from '../net/groom'
import { GAMES } from '../hub/games'
import { summarize, type Presence, type RoomMeta, type Source, type Summary } from './stats'

export type Access = 'checking' | 'locked' | 'open'

const backends = () => allBackends(GAMES.map((g) => g.kind))

/** Nhập mật khẩu quản trị cho máy này. Đúng hay sai do luật database quyết định. */
export async function unlock(password: string): Promise<void> {
  const res = await Promise.allSettled(backends().map(async (b) => set(ref(b.db, 'admins/' + (await b.auth)), password)))
  if (res.some((r) => r.status === 'fulfilled')) return
  throw (res[0] as PromiseRejectedResult).reason
}

export async function lock(): Promise<void> {
  await Promise.all(backends().map(async (b) => remove(ref(b.db, 'admins/' + (await b.auth)))))
}

function watchBranch(db: Database, presPath: string, roomPath: string, src: Source, changed: () => void, denied: (e: Error) => void): () => void {
  const watching = new Map<string, () => void>()
  const fields = roomPath === 'rooms' ? (['status', 'seats'] as const) : (['kind', 'status', 'seats'] as const)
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
  /** số kết nối theo từng Firebase project, mỗi project có giới hạn riêng */
  projects: { name: string; connections: number; locked: boolean }[]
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
    sources: ['rooms', 'grooms'].map((p): Source => ({ prefix: `${b.name}/${p}/`, project: b.name, presence: {}, meta: {} })),
  }))
  let error: string | undefined
  const emit = () => {
    if (closed) return
    const access = items.some((i) => i.access === 'open') ? 'open' : items.some((i) => i.access === 'checking') ? 'checking' : 'locked'
    cb({
      access,
      connected: items.every((i) => i.connected),
      summary: summarize(items.flatMap((i) => i.sources)),
      projects: items.map((i) => ({ name: i.b.name, connections: summarize(i.sources).connections, locked: i.access === 'locked' })),
      error,
    })
  }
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
