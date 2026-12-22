// Vòng đời phòng: ai đang có mặt, bao giờ trả ghế, bao giờ phòng trống được làm mới.
// Không có server riêng nên máy của người còn trong phòng (hoặc người vào sau) làm các việc này; luật database kiểm lại.
import { get, onDisconnect, onValue, ref, remove, runTransaction, serverTimestamp, set, type Database } from 'firebase/database'

/** Phòng chờ: đóng tab hoặc mất mạng quá lâu thì trả ghế */
export const SEAT_GRACE_MS = 30_000
/** Giữa ván cờ cá ngựa: vắng quá lâu thì máy đi thay */
export const AWAY_MS = 10_000
/** Cả phòng không còn ai quá lâu thì người vào sau được phòng mới (luật database dùng cùng mốc) */
export const EMPTY_MS = 600_000

export interface LifeSeat {
  id: string
  name: string
  bot?: boolean
}

/** Ghế máy do chủ phòng thêm; ghế người chơi được máy đi thay vẫn giữ mã người chơi */
export const isPureBot = (s: LifeSeat) => !!s.bot && s.id.startsWith('bot')

export const MACHINE_TAG = ' (máy)'
export const toMachine = <S extends LifeSeat>(s: S): S => ({ ...s, bot: true, name: s.name + MACHINE_TAG })
export const toHuman = (s: LifeSeat): LifeSeat => ({ id: s.id, name: s.name.endsWith(MACHINE_TAG) ? s.name.slice(0, -MACHINE_TAG.length) : s.name })

/**
 * Dọn ghế ở phòng chờ: trả ghế của người vắng quá lâu, trả ghế máy-đi-thay về cho người.
 * Ghế của chủ phòng luôn được giữ. Trả về null khi không có gì đổi.
 */
export function sweepSeats<S extends LifeSeat>(seats: (S | null)[], hostId: string, gone: (id: string) => boolean): (S | null)[] | null {
  let changed = false
  const out = seats.map((s) => {
    if (!s || isPureBot(s)) return s
    if (s.id !== hostId && gone(s.id)) {
      changed = true
      return null
    }
    if (s.bot) {
      changed = true
      return toHuman(s) as S
    }
    return s
  })
  return changed ? out : null
}

/** Ghế người mới vào có thể ngồi: ghế trống trước, không có thì ghế của người vắng quá lâu (trừ chủ phòng) */
export function findSeat(seats: (LifeSeat | null)[], hostId: string, gone: (id: string) => boolean): number {
  const free = seats.findIndex((s) => !s)
  return free >= 0 ? free : seats.findIndex((s) => !!s && !s.bot && s.id !== hostId && gone(s.id))
}

interface RawRoom {
  hostId?: string
  createdAt?: number
  resetAt?: number
  seats?: Record<string, { id?: string } | false | null>
}

function memberIds(raw: RawRoom): string[] {
  const ids = Object.values(raw.seats || {}).map((s) => (s ? s.id : undefined))
  return [raw.hostId, ...ids].filter((x): x is string => !!x)
}

/** Phòng không còn thành viên nào (không kể mình) từ quá EMPTY_MS */
export function isAbandoned(raw: RawRoom, present: Set<string>, seen: number | null, me: string, now: number): boolean {
  if (memberIds(raw).some((id) => id !== me && present.has(id))) return false
  return Math.max(seen ?? raw.createdAt ?? now, raw.resetAt ?? 0) < now - EMPTY_MS
}

export interface LifePaths {
  room: string
  presence: string
  seen: string // lúc gần nhất còn thành viên trong phòng
}

/**
 * Báo có mặt, ghi lại lúc rời phòng, và làm mới phòng bỏ trống quá lâu trước khi bước vào.
 * `renewed` nhận dữ liệu phòng cũ, trả về phòng chờ mới do mình làm chủ.
 */
export function keepPresence(db: Database, paths: LifePaths, myId: string, now: () => number, renewed: (old: unknown) => object): { close(freeSeat: () => Promise<void>): void } {
  const roomRef = ref(db, paths.room)
  const presRef = ref(db, `${paths.presence}/${myId}`)
  const seenRef = ref(db, paths.seen)
  let closed = false
  let live = false
  let armed = false
  let member = false
  let session = 0
  const quiet = () => {}

  // chỉ thành viên mới ghi được mốc này, nên phải đợi tới khi có ghế
  const arm = () => {
    if (!live || !member || armed) return
    armed = true
    onDisconnect(seenRef).set(serverTimestamp()).catch(quiet)
    set(seenRef, serverTimestamp()).catch(quiet)
  }

  let loaded = () => {}
  const firstRoom = new Promise<void>((r) => (loaded = r))
  const offRoom = onValue(
    roomRef,
    (s) => {
      const raw = s.val() as RawRoom | null
      member = !!raw && memberIds(raw).includes(myId)
      arm()
      loaded()
    },
    () => loaded(),
  )

  const renew = async () => {
    await firstRoom
    const [room, pres, seen] = await Promise.all([get(roomRef), get(ref(db, paths.presence)), get(seenRef)])
    const present = new Set(Object.keys(pres.val() || {}))
    const stale = (raw: RawRoom | null) => !!raw && isAbandoned(raw, present, seen.val(), myId, now())
    if (closed || !stale(room.val())) return
    await runTransaction(roomRef, (cur) => (cur === null ? null : stale(cur) ? { ...renewed(cur), resetAt: serverTimestamp() } : undefined), { applyLocally: false })
  }

  const offConn = onValue(ref(db, '.info/connected'), (s) => {
    const mine = ++session
    live = armed = false
    if (s.val() !== true) return
    // xem phòng có bị bỏ trống không trước khi ghi tên mình vào
    Promise.race([renew(), new Promise((r) => setTimeout(r, 6000))])
      .catch(quiet)
      .then(() => {
        if (closed || mine !== session) return
        live = true
        onDisconnect(presRef).remove().catch(quiet)
        set(presRef, serverTimestamp()).catch(quiet)
        arm()
      })
  })
  // mở hai tab rồi đóng một: tab kia ghi lại là mình vẫn ở đây
  let again: ReturnType<typeof setTimeout> | undefined
  const offMine = onValue(presRef, (s) => {
    clearTimeout(again)
    if (s.exists()) return
    again = setTimeout(() => {
      if (live && !closed) set(presRef, serverTimestamp()).catch(quiet)
    }, 1000)
  })
  // người xem đứng đợi trong phòng bỏ dở: đủ giờ thì nhận phòng mới
  const wait = setInterval(() => {
    if (live && !member) renew().catch(quiet)
  }, 15_000)

  return {
    close(freeSeat) {
      closed = true
      clearInterval(wait)
      clearTimeout(again)
      offConn()
      offMine()
      onDisconnect(presRef).cancel().catch(quiet)
      if (member) {
        onDisconnect(seenRef).cancel().catch(quiet)
        set(seenRef, serverTimestamp()).catch(quiet)
      }
      remove(presRef).catch(quiet)
      // giữ dữ liệu phòng trong bộ nhớ tới khi trả ghế xong
      freeSeat().catch(quiet).finally(offRoom)
    },
  }
}
