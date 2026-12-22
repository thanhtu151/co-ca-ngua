// Vòng đời phòng: ai đang có mặt, bao giờ trả ghế, bao giờ phòng trống được làm mới.
// Không có server riêng nên máy của người còn trong phòng (hoặc người vào sau) làm các việc này; luật database kiểm lại.
import { get, onDisconnect, onValue, ref, remove, runTransaction, serverTimestamp, set, type Database } from './rtdb'

/** Phòng chờ: đóng tab hoặc mất mạng quá lâu thì trả ghế */
export const SEAT_GRACE_MS = 30_000
/** Giữa ván cờ cá ngựa: vắng quá lâu thì máy đi thay */
export const AWAY_MS = 10_000
/** Cả phòng không còn ai quá lâu thì người vào sau được phòng mới (luật database dùng cùng mốc) */
export const EMPTY_MS = 600_000
/** Trang đang mở báo "vẫn ở đây" mỗi phút; quá SIGNAL_MS không báo thì coi như đã thoát (luật database dùng cùng mốc) */
export const BEAT_MS = 60_000
export const SIGNAL_MS = 180_000

/** Danh sách có mặt: mã người chơi → lần báo gần nhất */
export type Beats = Record<string, number>
/** Trang bản mới ghi giờ có mặt kết thúc bằng ...777 (lùi vài giây cho chắc không vượt giờ máy chủ).
 *  Trang bản cũ chưa tải lại chỉ ghi một lần lúc vào và không báo định kỳ, nên không được coi là vắng vì im lặng,
 *  tới LEGACY_UNTIL (6 giờ sáng 23/12 giờ VN) thì áp mốc như mọi người để dọn phòng kẹt vì tab cũ bỏ quên. */
export const BEAT_TAG = 777
export const LEGACY_UNTIL = 1797980400000
export const beatStamp = (now: number) => Math.floor((now - 3000) / 1000) * 1000 - 1000 + BEAT_TAG
export const isBeat = (t: number) => t % 1000 === BEAT_TAG
export const freshIds = (beats: Beats | null, now: number, limit = SIGNAL_MS) =>
  Object.keys(beats || {}).filter((id) => beats![id] > now - limit || (now < LEGACY_UNTIL && !isBeat(beats![id])))

/** Theo dõi ai đang có mặt; người im lặng quá lâu tự rơi khỏi danh sách */
export function watchPresent(db: Database, path: string, now: () => number, cb: (ids: Set<string>) => void): () => void {
  let beats: Beats | null = null
  let last: string | undefined
  const tell = () => {
    const ids = freshIds(beats, now()).sort()
    if (ids.join() === last) return
    last = ids.join()
    cb(new Set(ids))
  }
  const off = onValue(ref(db, path), (s) => ((beats = s.val()), tell()), () => {})
  const iv = setInterval(tell, 5000)
  return () => {
    clearInterval(iv)
    off()
  }
}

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

/**
 * Bấm Thoát. Phòng rủ bạn: trả ghế ở phòng chờ, riêng chủ phòng luôn được giữ ghế.
 * Phòng ghép ngẫu nhiên (`open`): ai cũng trả ghế, chủ phòng trao quyền cho người còn lại. Trả về false khi không có gì đổi.
 */
export function leaveRoom<S extends LifeSeat>(r: { status: string; hostId: string; seats: (S | null)[] }, myId: string, open: boolean): boolean {
  const host = r.hostId === myId
  const next = open && host ? r.seats.find((s) => s && !s.bot && s.id !== myId) : undefined
  const free = r.status === 'lobby' && (open || !host) && r.seats.some((s) => s?.id === myId)
  if (next) r.hostId = next.id
  if (free) r.seats = r.seats.map((s) => (s?.id === myId ? null : s))
  return free || !!next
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
export function isAbandoned(raw: RawRoom, beats: Beats | null, seen: number | null, me: string, now: number): boolean {
  const recent = freshIds(beats, now, EMPTY_MS)
  if (memberIds(raw).some((id) => id !== me && recent.includes(id))) return false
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
    const stale = (raw: RawRoom | null) => !!raw && isAbandoned(raw, pres.val(), seen.val(), myId, now())
    if (closed || !stale(room.val())) return
    await runTransaction(roomRef, (cur) => (cur === null ? null : stale(cur) ? { ...renewed(cur), resetAt: serverTimestamp() } : undefined), { applyLocally: false })
  }

  let beatAt = 0
  const beat = () => {
    beatAt = now()
    // đồng hồ máy lệch quá vài giây thì máy chủ từ chối: ghi giờ máy chủ, khi đó bị coi như tab cũ (không bị tính vắng)
    set(presRef, beatStamp(now())).catch(() => set(presRef, serverTimestamp()).catch(quiet))
  }
  const enter = () => {
    const mine = ++session
    live = armed = false
    // xem phòng có bị bỏ trống không trước khi ghi tên mình vào
    Promise.race([renew(), new Promise((r) => setTimeout(r, 6000))])
      .catch(quiet)
      .then(() => {
        if (closed || mine !== session) return
        live = true
        onDisconnect(presRef).remove().catch(quiet)
        beat()
        arm()
      })
  }
  const offConn = onValue(ref(db, '.info/connected'), (s) => {
    if (s.val() === true) return enter()
    session++
    live = armed = false
  })
  // báo "vẫn ở đây". Trang vừa ngủ dậy sau thời gian dài thì vào phòng lại từ đầu, vì mọi người đã coi mình là vắng.
  const still = () => {
    if (!live || closed) return
    if (now() - beatAt > SIGNAL_MS) enter()
    else beat()
  }
  const beats = setInterval(still, BEAT_MS)
  const shown = () => document.visibilityState === 'visible' && now() - beatAt > BEAT_MS / 2 && still()
  document.addEventListener('visibilitychange', shown)
  // mở hai tab rồi đóng một: tab kia ghi lại là mình vẫn ở đây
  let again: ReturnType<typeof setTimeout> | undefined
  const offMine = onValue(presRef, (s) => {
    clearTimeout(again)
    if (s.exists()) return
    again = setTimeout(() => {
      if (live && !closed) beat()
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
      clearInterval(beats)
      document.removeEventListener('visibilitychange', shown)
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
