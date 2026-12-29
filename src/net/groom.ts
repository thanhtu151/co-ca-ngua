// Phòng chơi chung cho các game trong sảnh (Ô ăn quan, bài đổi hệ, Vẽ Vời Đoán Ý).
// Mỗi game có thể dùng một Firebase project riêng (mỗi project gói miễn phí chịu ~100 kết nối cùng lúc):
// đặt biến môi trường VITE_FB_<GAME>='{"apiKey":"...","databaseURL":"...",...}' (GAME = OANQUAN | HOMOT | VEDOAN).
// Không đặt thì dùng chung project của cờ cá ngựa.
import { initializeApp, getApps, type FirebaseApp } from 'firebase/app'
import { getAuth, signInAnonymously, connectAuthEmulator } from 'firebase/auth'
import {
  cloudDb,
  park,
  unpark,
  cloudNow,
  getDatabase,
  connectDatabaseEmulator,
  ref,
  runTransaction,
  onChildAdded,
  onChildChanged,
  onChildRemoved,
  onValue,
  set,
  get,
  push,
  remove,
  update,
  query,
  limitToLast,
  serverTimestamp,
  type Database,
  type DataSnapshot,
} from './rtdb'
import { countPlay } from './plays'
import { normalizeMsg, type RunMsg } from '../games/baobo/logic'
import { BUSY_MSG, CHAT_MAX, OFFLINE_MSG, createRoom, firebaseConfig, friendlyError, type ChatMsg } from './store'
import { checkNet, cloudHosts, cloudUid, isCloudCode, releaseCloudRoom } from './cloud'
import { keepPresence, leaveRoom, watchPresent } from './life'

export type GameKind = 'oanquan' | 'homot' | 'vedoan' | 'baucua' | 'masoi' | 'keoco' | 'doannhac' | 'noitu' | 'giandiep' | 'datbom' | 'tatlon' | 'baobo' | 'tiphu' | 'covua' | 'bancung' | 'cotuong' | 'caulong' | 'cuopco' | 'banbi' | 'sungnuoc' | 'nammuoi' | 'xidach' | 'caro' | 'loto'
export const MAX_GSEATS = 8

export interface GSeat {
  id: string
  name: string
  bot?: boolean
}

export interface GRoom {
  code: string
  kind: GameKind
  hostId: string
  createdAt: number
  resetAt?: number // lúc phòng bỏ trống được làm mới
  status: 'lobby' | 'playing' | 'over'
  seats: (GSeat | null)[] // luôn 8 phần tử
  opts: Record<string, number | boolean | string>
  g?: unknown // trạng thái game (JSON thô, mỗi game tự normalize)
}

const env = import.meta.env
const emulatorHost = env.VITE_FIREBASE_EMULATOR as string | undefined

function configFor(kind: GameKind | 'cangua') {
  // cờ cá ngựa luôn ở project mặc định
  const raw = kind === 'cangua' ? undefined : (env['VITE_FB_' + kind.toUpperCase()] as string | undefined)
  if (raw && !emulatorHost) {
    try {
      const c = JSON.parse(raw)
      if (c.apiKey && c.databaseURL) return { name: 'g-' + kind, cfg: c }
    } catch {
      /* cấu hình hỏng → dùng chung */
    }
  }
  return { name: '[DEFAULT]', cfg: firebaseConfig }
}

interface Backend {
  db: Database
  /** đăng nhập ẩn danh; lần trước hỏng thì lần đọc sau thử lại */
  readonly auth: Promise<string>
  offset: number
  connected: boolean
  connSubs: Set<(c: boolean) => void>
}
const backends = new Map<string, Backend>()

function withTimeout<T>(p: Promise<T>, ms: number, msg: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(msg)), ms)
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    )
  })
}

function backend(kind: GameKind | 'cangua'): Backend {
  const { name, cfg } = configFor(kind)
  let b = backends.get(name)
  if (b) return b
  const app: FirebaseApp = getApps().find((a) => a.name === name) || (name === '[DEFAULT]' ? initializeApp(cfg) : initializeApp(cfg, name))
  const db = getDatabase(app)
  const auth = getAuth(app)
  if (emulatorHost) {
    const [h, port] = emulatorHost.split(':')
    try {
      connectDatabaseEmulator(db, h, Number(port))
    } catch {
      /* đã nối (dùng chung app với cờ cá ngựa) */
    }
    try {
      connectAuthEmulator(auth, 'http://' + emulatorHost.replace(/:\d+$/, ':9099'), { disableWarnings: true })
    } catch {
      /* đã nối */
    }
  }
  let signing: Promise<string> | null = null
  const nb: Backend = {
    db,
    get auth() {
      return (signing ??= signIn())
    },
    offset: 0,
    connected: false,
    connSubs: new Set(),
  }
  const signIn = (): Promise<string> =>
    withTimeout(
      auth.authStateReady().then(async () => auth.currentUser?.uid || (await signInAnonymously(auth)).user.uid),
      15000,
      OFFLINE_MSG,
    ).catch((e) => {
      signing = null // không tự thử lại ngay: máy chủ từ chối liên tục thì trang sẽ gọi dồn dập không dứt
      throw new Error(friendlyError(e))
    })
  nb.auth.catch(() => {})
  onValue(ref(db, '.info/serverTimeOffset'), (s) => (nb.offset = s.val() || 0))
  onValue(ref(db, '.info/connected'), (s) => {
    nb.connected = s.val() === true
    nb.connSubs.forEach((cb) => cb(nb.connected))
  })
  backends.set(name, nb)
  b = nb
  return b
}

/** Các Firebase project đang dùng, mỗi project một lần (trang quản trị theo dõi hết) */
export function allBackends(kinds: (GameKind | 'cangua')[]): { name: string; db: Database; auth: Promise<string>; now(): number; onConnected(cb: (c: boolean) => void): () => void }[] {
  const names = [...new Map(kinds.map((k) => [configFor(k).name, k]))]
  return names.map(([name, k]) => {
    const b = backend(k)
    return {
      name,
      db: b.db,
      auth: b.auth,
      now: () => Date.now() + b.offset,
      onConnected(cb) {
        b.connSubs.add(cb)
        cb(b.connected)
        return () => b.connSubs.delete(cb)
      },
    }
  })
}

/** Database Firebase của một game, để tìm phòng đang chờ */
export const gameDb = (kind: GameKind) => backend(kind).db

/** Không có mã phòng = sắp tạo phòng mới */
export async function ensureGameAuth(kind: GameKind, code?: string): Promise<string> {
  if (!code) await checkNet()
  if (code ? isCloudCode(code) : cloudHosts(kind)) return cloudUid()
  return backend(kind).auth
}

function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x))
}

/** Firebase → GRoom chuẩn (ghế luôn đủ 8, mảng có thể thành object) */
export function normalizeGRoom(raw: unknown): GRoom | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const seatsRaw = (r.seats || {}) as Record<string, unknown>
  const seats: (GSeat | null)[] = []
  for (let i = 0; i < MAX_GSEATS; i++) {
    const s = seatsRaw[i] as GSeat | false | undefined
    seats.push(s && typeof s === 'object' && typeof s.id === 'string' ? { id: s.id, name: String(s.name || ''), ...(s.bot ? { bot: true } : {}) } : null)
  }
  return {
    code: String(r.code || ''),
    kind: r.kind as GameKind,
    hostId: String(r.hostId || ''),
    createdAt: Number(r.createdAt || 0),
    ...(r.resetAt ? { resetAt: Number(r.resetAt) } : {}),
    status: (r.status as GRoom['status']) || 'lobby',
    seats,
    opts: (r.opts as GRoom['opts']) || {},
    ...(r.g !== undefined && r.g !== null ? { g: r.g } : {}),
  }
}

export function serializeGRoom(r: GRoom) {
  const plain = JSON.parse(JSON.stringify(r))
  const seats: Record<string, GSeat | false> = {}
  r.seats.forEach((s, i) => (seats[i] = s ? s : false))
  plain.seats = seats
  if (!r.opts || !Object.keys(r.opts).length) plain.opts = { v: 1 }
  return plain
}

export function createGameRoom(kind: GameKind, uid: string, make: (code: string) => GRoom): Promise<string> {
  return createRoom('grooms', cloudHosts(kind) ? null : () => backend(kind).db, uid, (code) => serializeGRoom(make(code)))
}

export interface GStroke {
  key: string
  data: unknown
}

export interface GPull {
  k: number
  w: number
  f: number
}

/** Nhảy bao bố: cú nhảy mới nhất của một ghế (xem games/baobo) */
export type GRun = RunMsg

/** Đặt bom, tạt lon, cầu lông: tin di chuyển và sự kiện của một hiệp, mỗi thứ là một object phẳng nhỏ (xem games/datbom, games/tatlon, games/caulong) */
export interface GArena<M, E> {
  onMoves(cb: (seat: number, m: M) => void): () => void
  onEvents(cb: (all: (E & { id: string })[]) => void): () => void
  move(seat: number, m: M): void
  emit(e: E): void
}

/** Gói tiếng đàn (chỉ game đoán bài hát): k = mốc đầu lượt, v = tiếng đàn, n = nốt MIDI, t = ms từ đầu lượt */
export interface GNotes {
  k: number
  seat: number
  v: number
  n: number[]
  t: number[]
}

/** Bắn bi: hướng ngắm (cú k, góc a, lực p, chỗ đặt x) và cảm xúc e lần thứ n của một ghế */
export interface GSignal {
  k: number
  a: number
  p: number
  x: number
  e: number
  n: number
}

/** Xì dách: đang nặn lá i tới p phần trăm (o = nhấc từ mép nào), và món e vừa thả cho ghế to, lần thứ n */
export interface GNan {
  k: number
  i: number
  p: number
  o: number
  e: number
  to: number
  n: number
}

/** Xì dách: kho bài kín của một ván (luật `gsec`). Máy này xào, máy kia kinh, nên không ai biết bài của người khác. */
export interface GVault {
  /** by = ai đã xào, cut = ai đã kinh; '' = chưa */
  watch(cb: (s: { by: string; cut: string }) => void): () => void
  shuffle(who: Record<number, string>): Promise<void>
  cut(): Promise<void>
  /** Đọc lá thứ i của một ghế; máy chủ từ chối nếu chưa được xem */
  peek(seat: number, i: number): Promise<number>
}

export interface GameConn {
  kind: GameKind
  subscribe(cb: (room: GRoom | null) => void): () => void
  mutate(fn: (room: GRoom) => GRoom | void): Promise<void>
  onConnected(cb: (c: boolean) => void): () => void
  onError(cb: (msg: string) => void): () => void
  onPresence(cb: (ids: Set<string>) => void): () => void
  sendChat(text: string, by: string): Promise<string | null>
  onChat(cb: (msgs: ChatMsg[]) => void): () => void
  // nét vẽ (chỉ game vẽ)
  onStrokes(cb: (items: GStroke[]) => void): () => void
  addStroke(data: unknown): void
  removeStrokes(keys: string[]): void
  clearStrokes(): void
  // công kéo của từng ghế (chỉ game kéo co), nằm ngoài phòng để mỗi lần gửi chỉ vài chục byte
  onPulls(cb: (pulls: Record<number, GPull>) => void): () => void
  sendPull(seat: number, p: GPull): void
  // cú nhảy của từng ghế (chỉ game nhảy bao bố)
  onRuns(cb: (runs: Record<number, GRun>) => void): () => void
  sendRun(seat: number, m: GRun): void
  // hướng ngắm và cảm xúc (chỉ game bắn bi)
  onSignals(cb: (all: Record<number, GSignal>) => void): () => void
  sendSignal(seat: number, m: GSignal): void
  // xì dách: động tác nặn bài, đồ ném qua lại, và kho bài kín
  onNans(cb: (all: Record<number, GNan>) => void): () => void
  sendNan(seat: number, m: GNan): void
  vault(rid: string): GVault
  // tiếng đàn (chỉ game đoán bài hát)
  onNotes(cb: (b: GNotes) => void): () => void
  sendNotes(b: GNotes): void
  /** Xoá tiếng đàn của lượt trước */
  clearSounds(): void
  /** Đặt bom, tạt lon: đường riêng cho hiệp rid, nằm ngoài phòng để mỗi tin chỉ vài chục byte */
  arena<M extends object, E extends object>(rid: string): GArena<M, E>
  /** Đặt bom, tạt lon: xoá dữ liệu các hiệp đã mở, trừ hiệp keep */
  clearArenas(keep: string): void
  /** Cờ tướng: mẩu tin của từng người trong phòng, kể cả người ngồi xem (xem games/cotuong/stands) */
  onFans(cb: (raw: Record<string, unknown>) => void): () => void
  sendFan(x: object): void
  now(): number
  close(): void
}

/** Trộn 0..n-1 bằng bộ sinh số khó đoán của trình duyệt */
export function secretShuffle(n: number): number[] {
  const out = Array.from({ length: n }, (_, i) => i)
  const r = crypto.getRandomValues(new Uint32Array(n))
  for (let i = n - 1; i > 0; i--) {
    const j = r[i] % (i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}
/** 8 ghế, mỗi ghế tối đa 5 lá */
const VAULT_SLOTS = 40

/** `renewed`: phòng chờ mới thay cho phòng cũ đã bỏ trống quá lâu */
export function connectGame(kind: GameKind, code: string, myId: string, renewed: (old: GRoom) => GRoom): GameConn {
  const cloud = isCloudCode(code) ? cloudDb(code) : null
  const b = cloud ? null : backend(kind)
  const d = cloud || b!.db
  if (!cloud) unpark(d)
  const now = () => (b ? Date.now() + b.offset : cloudNow(cloud!))
  const roomRef = ref(d, 'grooms/' + code)
  const errSubs = new Set<(m: string) => void>()
  const err = (e: unknown) => errSubs.forEach((f) => f(friendlyError(e)))
  const arenas = new Set<string>()
  const vaults = new Set<string>()
  const arenaRoot = kind === 'tatlon' ? 'glon' : kind === 'caulong' ? 'gcau' : kind === 'cuopco' ? 'gflag' : kind === 'sungnuoc' ? 'gwater' : kind === 'nammuoi' ? 'ghide' : 'gbomb'
  const life = keepPresence(
    d,
    { room: 'grooms/' + code, presence: 'gpresence/' + code, seen: 'gseen/' + code },
    myId,
    now,
    (old) => serializeGRoom(renewed(normalizeGRoom(old)!)),
  )
  const conn: GameConn = {
    kind,
    subscribe(cb) {
      return onValue(roomRef, (s) => cb(normalizeGRoom(s.val())), err)
    },
    async mutate(fn) {
      let begins = false
      try {
        const res = await runTransaction(roomRef, (cur) => {
          begins = false
          if (cur === null) return null
          const r = normalizeGRoom(cur)
          if (!r) return
          const out = fn(clone(r))
          if (!out) return
          begins = r.status !== 'playing' && out.status === 'playing'
          return serializeGRoom(out)
        })
        if (begins && res.committed && !cloud) countPlay(d, kind, code, myId, now())
      } catch (e) {
        err(e)
      }
    },
    onConnected(cb) {
      if (!b) return onValue(ref(d, '.info/connected'), (s) => cb(s.val() === true))
      b.connSubs.add(cb)
      cb(b.connected)
      return () => b.connSubs.delete(cb)
    },
    onError(cb) {
      errSubs.add(cb)
      return () => errSubs.delete(cb)
    },
    onPresence(cb) {
      return watchPresent(d, 'gpresence/' + code, now, cb)
    },
    async sendChat(text, by) {
      const msg = text.trim().slice(0, CHAT_MAX)
      if (!msg) return null
      const key = push(ref(d, 'gchat/' + code)).key!
      try {
        await withTimeout(
          update(ref(d), {
            [`gchat/${code}/${key}`]: { uid: myId, by: by.slice(0, 40), text: msg, t: serverTimestamp() },
            [`chatlimit/${myId}`]: serverTimestamp(),
          }),
          10000,
          BUSY_MSG,
        )
        return null
      } catch (e) {
        if (/permission|denied/i.test(String((e as Error)?.message))) return 'Bạn gửi hơi nhanh, đợi một giây rồi gửi lại nhé.'
        return friendlyError(e)
      }
    },
    onChat(cb) {
      return onValue(
        query(ref(d, 'gchat/' + code), limitToLast(60)),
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
    onStrokes(cb) {
      return onValue(
        query(ref(d, 'gstrokes/' + code), limitToLast(1500)),
        (s) => {
          const out: GStroke[] = []
          s.forEach((c) => {
            out.push({ key: c.key!, data: c.val() })
          })
          cb(out)
        },
        () => {},
      )
    },
    addStroke(data) {
      push(ref(d, 'gstrokes/' + code), data).catch(err)
    },
    removeStrokes(keys) {
      if (!keys.length) return
      const u: Record<string, null> = {}
      for (const k of keys) u[`gstrokes/${code}/${k}`] = null
      update(ref(d), u).catch(err)
    },
    clearStrokes() {
      remove(ref(d, 'gstrokes/' + code)).catch(err)
    },
    onPulls(cb) {
      return onValue(
        ref(d, 'gpull/' + code),
        (s) => {
          const out: Record<number, GPull> = {}
          s.forEach((c) => {
            const v = c.val()
            if (v && typeof v.w === 'number') out[Number(c.key)] = { k: Number(v.k), w: v.w, f: Number(v.f) || 0 }
          })
          cb(out)
        },
        () => {},
      )
    },
    sendPull(seat, p) {
      // gói tới sau khi hiệp đã chốt bị luật từ chối, bỏ qua được
      set(ref(d, `gpull/${code}/${seat}`), p).catch(() => {})
    },
    onRuns(cb) {
      return onValue(
        ref(d, 'gsack/' + code),
        (s) => {
          const out: Record<number, GRun> = {}
          s.forEach((c) => {
            const m = normalizeMsg(c.val())
            if (m) out[Number(c.key)] = m
          })
          cb(out)
        },
        () => {},
      )
    },
    sendRun(seat, m) {
      // gói tới sau khi chặng đã chốt bị luật từ chối, bỏ qua được
      set(ref(d, `gsack/${code}/${seat}`), m).catch(() => {})
    },
    onSignals(cb) {
      return onValue(
        ref(d, 'gbi/' + code),
        (s) => {
          const out: Record<number, GSignal> = {}
          s.forEach((c) => {
            const v = c.val() || {}
            out[Number(c.key)] = { k: Number(v.k) || 0, a: Number(v.a) || 0, p: Number(v.p) || 0, x: Number(v.x) || 0, e: Number(v.e) || 0, n: Number(v.n) || 0 }
          })
          cb(out)
        },
        () => {},
      )
    },
    sendSignal(seat, m) {
      set(ref(d, `gbi/${code}/${seat}`), m).catch(() => {})
    },
    onNans(cb) {
      return onValue(
        ref(d, 'gnan/' + code),
        (s) => {
          const out: Record<number, GNan> = {}
          s.forEach((c) => {
            const v = c.val() || {}
            const n = (x: unknown) => Number(x) || 0
            out[Number(c.key)] = { k: n(v.k), i: n(v.i), p: n(v.p), o: n(v.o), e: n(v.e), to: n(v.to), n: n(v.n) }
          })
          cb(out)
        },
        () => {},
      )
    },
    sendNan(seat, m) {
      set(ref(d, `gnan/${code}/${seat}`), m).catch(() => {})
    },
    vault(rid) {
      const base = `gsec/${code}/${rid}`
      const old = [...vaults].filter((x) => x !== rid)
      vaults.add(rid)
      return {
        watch(cb) {
          const now = { by: '', cut: '' }
          const offs = [
            onValue(ref(d, base + '/by'), (s) => cb(Object.assign(now, { by: String(s.val() || '') })), () => {}),
            onValue(ref(d, base + '/b/by'), (s) => cb(Object.assign(now, { cut: String(s.val() || '') })), () => {}),
          ]
          return () => offs.forEach((f) => f())
        },
        async shuffle(who) {
          // dọn kho của các ván trước
          for (const r of old) {
            vaults.delete(r)
            remove(ref(d, `gsec/${code}/${r}`)).catch(() => {})
          }
          const a = Object.fromEntries(secretShuffle(52).slice(0, VAULT_SLOTS).map((c, j) => [j, c]))
          await set(ref(d, base), { by: myId, who, a })
        },
        async cut() {
          const at = secretShuffle(VAULT_SLOTS)
          const p: Record<number, Record<number, number>> = {}
          const q: Record<number, { s: number; i: number }> = {}
          at.forEach((j, k) => {
            const s = Math.floor(k / 5)
            const i = k % 5
            ;(p[s] ??= {})[i] = j
            q[j] = { s, i }
          })
          await set(ref(d, base + '/b'), { by: myId, p, q })
        },
        async peek(seat, i) {
          const j = (await get(ref(d, `${base}/b/p/${seat}/${i}`))).val()
          if (typeof j !== 'number') throw new Error('chưa có bài')
          const c = (await get(ref(d, `${base}/a/${j}`))).val()
          if (typeof c !== 'number') throw new Error('chưa có bài')
          return c
        },
      }
    },
    onNotes(cb) {
      return onChildAdded(
        query(ref(d, 'gnotes/' + code), limitToLast(300)),
        (c) => {
          const v = c.val()
          const n = Object.values(v?.n || {}).map(Number)
          const t = Object.values(v?.t || {}).map(Number)
          if (n.length && n.length === t.length) cb({ k: Number(v.k), seat: Number(v.seat), v: Number(v.v) || 0, n, t })
        },
        () => {},
      )
    },
    sendNotes(b) {
      // lượt có thể chưa kịp ghi xong ở máy chủ, nên thử lại một lần; vẫn hỏng thì bỏ qua vài nốt
      const send = () => set(push(ref(d, 'gnotes/' + code)), b)
      send().catch(() => setTimeout(() => send().catch(() => {}), 500))
    },
    clearSounds() {
      remove(ref(d, 'gnotes/' + code)).catch(() => {})
    },
    arena<M extends object, E extends object>(rid: string): GArena<M, E> {
      arenas.add(rid)
      const base = `${arenaRoot}/${code}/${rid}`
      return {
        onMoves(cb) {
          const hear = (c: DataSnapshot) => c.val() && cb(Number(c.key), c.val())
          const offs = [onChildAdded(ref(d, base + '/m'), hear, () => {}), onChildChanged(ref(d, base + '/m'), hear, () => {})]
          return () => offs.forEach((f) => f())
        },
        onEvents(cb) {
          const all = new Map<string, E & { id: string }>()
          const tell = () => cb([...all.values()])
          const offs = [
            onChildAdded(ref(d, base + '/e'), (c) => (all.set(c.key!, { ...c.val(), id: c.key! }), tell()), () => {}),
            // máy chủ từ chối sự kiện của mình thì gỡ ra
            onChildRemoved(ref(d, base + '/e'), (c) => (all.delete(c.key!), tell()), () => {}),
          ]
          return () => offs.forEach((f) => f())
        },
        move(seat, m) {
          set(ref(d, `${base}/m/${seat}`), m).catch(() => {})
        },
        emit(e) {
          set(push(ref(d, base + '/e')), e).catch(() => {})
        },
      }
    },
    onFans(cb) {
      return onValue(ref(d, 'gfan/' + code), (s) => cb(s.val() || {}), () => {})
    },
    sendFan(x) {
      set(ref(d, `gfan/${code}/${myId}`), x).catch(() => {})
    },
    clearArenas(keep) {
      for (const rid of arenas) {
        if (rid === keep) continue
        arenas.delete(rid)
        remove(ref(d, `${arenaRoot}/${code}/${rid}`)).catch(() => {})
      }
    },
    now,
    close() {
      life.close(() => conn.mutate((r) => (leaveRoom(r, myId, !!r.opts.auto) ? r : undefined)))
      if (cloud) releaseCloudRoom(code)
      else park(d)
    },
  }
  return conn
}
