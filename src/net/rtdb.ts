// Cùng tên hàm với 'firebase/database', chạy được cho cả hai nơi: phòng trên Firebase và phòng trên Cloudflare (cloud.ts).
// Game mới cứ viết như với Firebase, không cần biết phòng đang nằm ở đâu.
import * as fb from 'firebase/database'
import type { Database, DatabaseReference, DataSnapshot, Query, Unsubscribe } from 'firebase/database'
import { cloudRoom, type CloudRoom } from './cloud'
import { getAt, same, setAt, sortedKeys, split, toValue, type Node } from './tree'

export { getDatabase, connectDatabaseEmulator, serverTimestamp } from 'firebase/database'
export type { Database, DataSnapshot } from 'firebase/database'

class CloudDb {
  room: CloudRoom
  constructor(code: string) {
    this.room = cloudRoom(code)
  }
}
class CloudRef {
  room: CloudRoom
  path: string
  last: number // limitToLast, 0 = lấy hết
  constructor(room: CloudRoom, path: string, last = 0) {
    this.room = room
    this.path = split(path).join('/')
    this.last = last
  }
  get key() {
    return split(this.path).pop() ?? null
  }
}
class Limit {
  n: number
  constructor(n: number) {
    this.n = n
  }
}

export const cloudDb = (code: string) => new CloudDb(code) as unknown as Database
const parked = new Map<Database, ReturnType<typeof setTimeout>>()
/** Rời phòng Firebase: gửi nốt việc trả ghế rồi ngắt, để trang bỏ quên không chiếm kết nối */
export function park(db: Database) {
  clearTimeout(parked.get(db))
  parked.set(db, setTimeout(() => fb.goOffline(db), 3000))
}
/** Sắp dùng lại: nối lại nếu đã ngắt */
export function unpark(db: Database) {
  if (!parked.has(db)) return
  clearTimeout(parked.get(db))
  parked.delete(db)
  fb.goOnline(db)
}
/** Giờ máy chủ của phòng đó */
export const cloudNow = (db: Database) => Date.now() + (db as unknown as CloudDb).room.offset

const own = (r: unknown): CloudRef | null => (r instanceof CloudRef ? r : null)

function snap(key: string | null, node: Node): DataSnapshot {
  return {
    key,
    val: () => toValue(node),
    exists: () => node !== null,
    forEach(cb: (c: DataSnapshot) => boolean | void) {
      for (const k of sortedKeys(node)) if (cb(snap(k, getAt(node, [k]))) === true) return true
      return false
    },
  } as unknown as DataSnapshot
}

function lastOf(node: Node, n: number): Node {
  if (!n) return node
  const keys = sortedKeys(node)
  let out = node
  for (const k of keys.slice(0, Math.max(0, keys.length - n))) out = setAt(out, [k], null)
  return out
}

export function ref(db: Database, path = ''): DatabaseReference {
  const d = db as unknown
  return d instanceof CloudDb ? (new CloudRef(d.room, path) as unknown as DatabaseReference) : path ? fb.ref(db, path) : fb.ref(db)
}

export function limitToLast(n: number) {
  return new Limit(n)
}
export function query(q: DatabaseReference, limit: Limit): Query {
  const r = own(q)
  return r ? (new CloudRef(r.room, r.path, limit.n) as unknown as Query) : fb.query(q, fb.limitToLast(limit.n))
}

type Heard = (s: DataSnapshot) => unknown
type Denied = (e: Error) => unknown

export function onValue(q: Query, cb: Heard, deny?: Denied): Unsubscribe {
  const r = own(q)
  if (!r) return fb.onValue(q, cb, deny)
  if (r.path === '.info/connected') return r.room.watchConnected(() => cb(snap('connected', r.room.connected)))
  return r.room.watch(split(r.path), (now) => cb(snap(r.key, lastOf(now, r.last))), deny)
}

function onChild(kind: 'added' | 'changed' | 'removed', real: (q: Query, cb: Heard, deny?: Denied) => Unsubscribe) {
  return (q: Query, cb: Heard, deny?: Denied): Unsubscribe => {
    const r = own(q)
    if (!r) return real(q, cb, deny)
    return r.room.watch(
      split(r.path),
      (a, b) => {
        const now = lastOf(a, r.last)
        const old = b === undefined ? null : lastOf(b, r.last)
        for (const k of sortedKeys(kind === 'removed' ? old : now)) {
          const x = getAt(now, [k])
          const y = getAt(old, [k])
          if (kind === 'added' ? y === null : kind === 'removed' ? x === null : y !== null && !same(x, y)) cb(snap(k, kind === 'removed' ? y : x))
        }
      },
      deny,
    )
  }
}
export const onChildAdded = onChild('added', fb.onChildAdded)
export const onChildChanged = onChild('changed', fb.onChildChanged)
export const onChildRemoved = onChild('removed', fb.onChildRemoved)

export function set(q: DatabaseReference, v: unknown): Promise<void> {
  const r = own(q)
  return r ? r.room.write([[r.path, v]]) : fb.set(q, v)
}
export const remove = (q: DatabaseReference): Promise<void> => set(q, null)

export function update(q: DatabaseReference, u: Record<string, unknown>): Promise<void> {
  const r = own(q)
  return r ? r.room.write(Object.entries(u).map(([k, v]) => [`${r.path}/${k}`, v])) : fb.update(q, u)
}

let seq = 0
/** Khoá tăng dần theo giờ, để tin sau luôn đứng sau tin trước */
function newKey(now: number) {
  seq = (seq + 1) % 1296
  return '-' + now.toString(36).padStart(9, '0') + seq.toString(36).padStart(2, '0') + Math.random().toString(36).slice(2, 8).padEnd(6, '0')
}

/** Khác Firebase một chút: có giá trị thì trả về lời hứa ghi xong */
export function push(q: DatabaseReference): DatabaseReference
export function push(q: DatabaseReference, v: unknown): Promise<unknown>
export function push(q: DatabaseReference, v?: unknown): DatabaseReference | Promise<unknown> {
  const r = own(q)
  if (!r) return v === undefined ? fb.push(q) : fb.push(q, v).then()
  const kid = new CloudRef(r.room, `${r.path}/${newKey(Date.now() + r.room.offset)}`) as unknown as DatabaseReference
  return v === undefined ? kid : set(kid, v)
}

export async function get(q: Query): Promise<DataSnapshot> {
  const r = own(q)
  return r ? snap(r.key, lastOf(await r.room.get(r.path), r.last)) : fb.get(q)
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function runTransaction(q: DatabaseReference, fn: (cur: any) => unknown, options?: { applyLocally?: boolean }): Promise<{ committed: boolean }> {
  const r = own(q)
  return r ? r.room.transact(r.path, (n) => fn(toValue(n)), options?.applyLocally !== false) : fb.runTransaction(q, fn, options)
}

export function onDisconnect(q: DatabaseReference): { set(v: unknown): Promise<void>; remove(): Promise<void>; cancel(): Promise<void> } {
  const r = own(q)
  if (!r) return fb.onDisconnect(q)
  return {
    set: (v) => r.room.onBye(r.path, v),
    remove: () => r.room.onBye(r.path, null),
    cancel: () => r.room.onBye(r.path, null, true),
  }
}
