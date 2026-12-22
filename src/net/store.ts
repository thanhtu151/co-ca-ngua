import { initializeApp, type FirebaseApp } from 'firebase/app'
import { getAuth, signInAnonymously, connectAuthEmulator, type Auth } from 'firebase/auth'
import { CLOUD_CODE, cloudHosts, cloudUid, isCloudCode, releaseCloudRoom } from './cloud'
import { countPlay } from './plays'
import {
  cloudDb,
  park,
  unpark,
  cloudNow,
  getDatabase,
  push,
  update,
  query,
  limitToLast,
  connectDatabaseEmulator,
  ref,
  runTransaction,
  onValue,
  set,
  serverTimestamp,
  type Database,
} from './rtdb'

/** Thông báo thân thiện khi máy chủ quá tải / mất mạng */
export const BUSY_MSG = 'Máy chủ đang đông người chơi, bạn thử lại sau ít phút nhé.'
export const OFFLINE_MSG = 'Không kết nối được tới máy chủ. Kiểm tra mạng rồi thử lại nhé.'

function withTimeout<T>(p: Promise<T>, ms: number, msg: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(msg)), ms)
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    )
  })
}

/** Chuyển lỗi Firebase sang câu tiếng Việt dễ hiểu */
export function friendlyError(e: unknown): string {
  const m = String((e as Error)?.message || e || '')
  if (m === BUSY_MSG || m === OFFLINE_MSG) return m
  if (/network|offline|unavailable|timeout/i.test(m)) return OFFLINE_MSG
  if (/too-many|quota|limit|max.*connections/i.test(m)) return BUSY_MSG
  if (/permission|denied/i.test(m)) return 'Thao tác không được phép. Bạn tải lại trang rồi thử lại nhé.'
  return BUSY_MSG
}
import { normalizeRoom, serialize, type Room } from '../game/engine'
import { keepPresence, watchPresent } from './life'

export interface Reaction {
  e: string
  by: string
  t: number
  id: string
}

export interface ChatMsg {
  id: string
  uid: string
  by: string
  text: string
  t: number
}

export const CHAT_MAX = 200

export interface RoomConn {
  online: boolean
  subscribe(cb: (room: Room | null) => void): () => void
  mutate(fn: (room: Room) => Room | void): Promise<void>
  onConnected(cb: (c: boolean) => void): () => void
  onError(cb: (msg: string) => void): () => void
  onPresence(cb: (ids: Set<string>) => void): () => void
  sendReaction(e: string, by: string): void
  onReaction(cb: (r: Reaction) => void): () => void
  sendChat(text: string, by: string): Promise<string | null>
  onChat(cb: (msgs: ChatMsg[]) => void): () => void
  now(): number
  close(): void
}

const env = import.meta.env
export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  databaseURL: env.VITE_FIREBASE_DATABASE_URL as string | undefined,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
}

const emulatorHost = env.VITE_FIREBASE_EMULATOR as string | undefined // chỉ dùng khi kiểm thử, vd 127.0.0.1:9000
if (emulatorHost) {
  firebaseConfig.apiKey ||= 'demo-key'
  firebaseConfig.projectId ||= 'demo-cacangua'
  firebaseConfig.databaseURL ||= `http://${emulatorHost}?ns=demo-cacangua`
}

export const onlineEnabled = !!(firebaseConfig.databaseURL && firebaseConfig.apiKey)

let app: FirebaseApp | null = null
let db: Database | null = null
let auth: Auth | null = null
let offset = 0
let connected = false
const connSubs = new Set<(c: boolean) => void>()

function getApp() {
  if (!app) app = initializeApp(firebaseConfig)
  return app
}

function getDb() {
  if (!db) {
    db = getDatabase(getApp())
    if (emulatorHost) {
      const [h, port] = emulatorHost.split(':')
      connectDatabaseEmulator(db, h, Number(port))
    }
    onValue(ref(db, '.info/serverTimeOffset'), (s) => (offset = s.val() || 0))
    onValue(ref(db, '.info/connected'), (s) => {
      connected = s.val() === true
      connSubs.forEach((cb) => cb(connected))
    })
  }
  return db
}

/** Theo dõi trạng thái kết nối tới Firebase */
export function watchConnected(cb: (c: boolean) => void): () => void {
  getDb()
  connSubs.add(cb)
  cb(connected)
  return () => connSubs.delete(cb)
}

let authPromise: Promise<string> | null = null
/** Đăng nhập ẩn danh (mỗi trình duyệt một mã cố định); trả về uid. Không có mã phòng = sắp tạo phòng mới. */
export function ensureAuth(code?: string): Promise<string> {
  if (code ? isCloudCode(code) : cloudHosts('cangua')) return cloudUid()
  if (!authPromise) {
    if (!auth) {
      auth = getAuth(getApp())
      if (emulatorHost) connectAuthEmulator(auth, 'http://' + emulatorHost.replace(/:\d+$/, ':9099'), { disableWarnings: true })
    }
    const a = auth
    authPromise = withTimeout(
      a.authStateReady().then(async () => a.currentUser?.uid || (await signInAnonymously(a)).user.uid),
      15000,
      OFFLINE_MSG,
    ).catch((e) => {
      authPromise = null
      throw new Error(friendlyError(e))
    })
  }
  return authPromise
}

function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x))
}

export function randomCode(length = 5) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let s = ''
  const a = new Uint32Array(length)
  crypto.getRandomValues(a)
  for (const v of a) s += chars[v % chars.length]
  return s
}

/** Ghi phòng mới vào nhánh `branch`, trên Cloudflare hoặc Firebase; trả về mã phòng */
export async function createRoom(branch: 'rooms' | 'grooms', firebase: (() => Database) | null, uid: string, make: (code: string) => object): Promise<string> {
  // giới hạn tạo phòng (luật database: mỗi người tối đa 1 phòng / 8 giây)
  const mark = (d: Database) =>
    withTimeout(set(ref(d, 'limits/' + uid), serverTimestamp()), 12000, BUSY_MSG).catch((e) => {
      if (/permission|denied/i.test(String(e?.message))) throw new Error('Bạn vừa tạo phòng, đợi vài giây rồi thử lại nhé.')
      throw e
    })
  if (firebase) unpark(firebase())
  try {
    if (firebase) await mark(firebase())
    for (let i = 0; i < 5; i++) {
      const code = randomCode(firebase ? 5 : CLOUD_CODE)
      const d = firebase ? firebase() : cloudDb(code)
      try {
        if (!firebase) await mark(d)
        const res = await withTimeout(
          runTransaction(ref(d, `${branch}/${code}`), (cur) => (cur ? undefined : make(code))),
          12000,
          BUSY_MSG,
        )
        if (res.committed) return code
      } finally {
        if (!firebase) releaseCloudRoom(code)
      }
    }
  } catch (e) {
    const m = String((e as Error)?.message || '')
    throw new Error(m.startsWith('Bạn vừa') ? m : friendlyError(e))
  }
  throw new Error('Không tạo được phòng, thử lại nhé.')
}

/** Tạo phòng online mới; trả về mã phòng */
export function createOnlineRoom(uid: string, make: (code: string) => Room): Promise<string> {
  return createRoom('rooms', cloudHosts('cangua') ? null : getDb, uid, (code) => serialize(make(code)))
}

/** `renewed`: phòng chờ mới thay cho phòng cũ đã bỏ trống quá lâu */
export function connectOnline(code: string, myId: string, renewed: (old: Room) => Room): RoomConn {
  const cloud = isCloudCode(code) ? cloudDb(code) : null
  const d = cloud || getDb()
  if (!cloud) unpark(d)
  const now = () => (cloud ? cloudNow(cloud) : Date.now() + offset)
  const roomRef = ref(d, 'rooms/' + code)
  const errSubs = new Set<(m: string) => void>()
  const life = keepPresence(
    d,
    { room: 'rooms/' + code, presence: 'presence/' + code, seen: 'seen/' + code },
    myId,
    now,
    (old) => serialize(renewed(normalizeRoom(old)!)),
  )

  const conn: RoomConn = {
    online: true,
    subscribe(cb) {
      return onValue(
        roomRef,
        (s) => cb(normalizeRoom(s.val())),
        (e) => errSubs.forEach((f) => f(friendlyError(e))),
      )
    },
    async mutate(fn) {
      let begins = false
      try {
        const res = await runTransaction(roomRef, (cur) => {
          begins = false
          if (cur === null) return null
          const r = normalizeRoom(cur)
          if (!r) return
          const out = fn(clone(r))
          if (!out) return // huỷ
          begins = r.status !== 'playing' && out.status === 'playing'
          return serialize(out)
        })
        if (begins && res.committed && !cloud) countPlay(d, 'cangua', code, myId, now())
      } catch (e) {
        const m = friendlyError(e)
        errSubs.forEach((cb) => cb(m))
      }
    },
    onConnected: cloud ? (cb) => onValue(ref(cloud, '.info/connected'), (s) => cb(s.val() === true)) : watchConnected,
    onError(cb) {
      errSubs.add(cb)
      return () => errSubs.delete(cb)
    },
    onPresence(cb) {
      return watchPresent(d, 'presence/' + code, now, cb)
    },
    sendReaction(e, by) {
      set(ref(d, 'fx/' + code), { e, by: by.slice(0, 40), t: serverTimestamp(), id: Math.random().toString(36).slice(2, 12) }).catch(() => {})
    },
    onReaction(cb) {
      let first = true
      return onValue(ref(d, 'fx/' + code), (s) => {
        const v = s.val()
        if (first) {
          first = false
          return
        }
        if (v) cb(v)
      })
    },
    async sendChat(text, by) {
      const msg = text.trim().slice(0, CHAT_MAX)
      if (!msg) return null
      const key = push(ref(d, 'chat/' + code)).key!
      try {
        await withTimeout(
          update(ref(d), {
            [`chat/${code}/${key}`]: { uid: myId, by: by.slice(0, 40), text: msg, t: serverTimestamp() },
            [`chatlimit/${myId}`]: serverTimestamp(),
          }),
          10000,
          BUSY_MSG,
        )
        return null
      } catch (e) {
        const m = String((e as Error)?.message || '')
        if (/permission|denied/i.test(m)) return 'Bạn gửi hơi nhanh, đợi một giây rồi gửi lại nhé.'
        return friendlyError(e)
      }
    },
    onChat(cb) {
      return onValue(
        query(ref(d, 'chat/' + code), limitToLast(60)),
        (s) => {
          const out: ChatMsg[] = []
          s.forEach((c) => {
            const v = c.val()
            if (v && typeof v.text === 'string') out.push({ id: c.key!, uid: v.uid, by: v.by, text: v.text, t: v.t || 0 })
          })
          cb(out)
        },
        () => {},
      )
    },
    now,
    close() {
      // ở phòng chờ thì trả ghế ngay; chủ phòng luôn được giữ ghế
      life.close(() =>
        conn.mutate((r) => {
          if (r.status !== 'lobby' || r.hostId === myId || !r.seats.some((s) => s?.id === myId)) return
          r.seats = r.seats.map((s) => (s?.id === myId ? null : s))
          return r
        }),
      )
      if (cloud) releaseCloudRoom(code)
      else park(d)
    },
  }
  return conn
}

export function connectLocal(initial: Room, myId: string): RoomConn {
  let room: Room | null = clone(initial)
  const subs = new Set<(r: Room | null) => void>()
  const rsubs = new Set<(r: Reaction) => void>()
  const csubs = new Set<(m: ChatMsg[]) => void>()
  let chat: ChatMsg[] = []
  const emit = () => subs.forEach((cb) => cb(room ? clone(room) : null))
  return {
    online: false,
    subscribe(cb) {
      subs.add(cb)
      cb(room ? clone(room) : null)
      return () => subs.delete(cb)
    },
    async mutate(fn) {
      if (!room) return
      const out = fn(clone(room))
      if (out) {
        room = clone(out)
        emit()
      }
    },
    onPresence(cb) {
      cb(new Set([myId]))
      return () => {}
    },
    onConnected(cb) {
      cb(true)
      return () => {}
    },
    onError() {
      return () => {}
    },
    sendReaction(e, by) {
      const r = { e, by, t: Date.now(), id: Math.random().toString(36).slice(2) }
      rsubs.forEach((cb) => cb(r))
    },
    onReaction(cb) {
      rsubs.add(cb)
      return () => rsubs.delete(cb)
    },
    async sendChat(text, by) {
      const msg = text.trim().slice(0, CHAT_MAX)
      if (!msg) return null
      chat = [...chat, { id: Math.random().toString(36).slice(2), uid: myId, by, text: msg, t: Date.now() }].slice(-60)
      csubs.forEach((cb) => cb(chat))
      return null
    },
    onChat(cb) {
      csubs.add(cb)
      cb(chat)
      return () => csubs.delete(cb)
    },
    now: () => Date.now(),
    close() {},
  }
}
