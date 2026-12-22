// Dùng chung cho phòng cờ cá ngựa và phòng của các game khác: đếm giờ vắng, tự ngồi vào ghế, trả ghế người vắng
import { useCallback, useEffect, useRef } from 'react'
import { SEAT_GRACE_MS, SIGNAL_MS, findSeat, sweepSeats, type LifeSeat } from './life'

/** Trả về hàm cho biết một người đã vắng bao lâu (ms), 0 nếu đang có mặt */
export function useAway(present: Set<string>, ids: string[], now: number, live: boolean): (id: string) => number {
  const since = useRef(new Map<string, number>())
  const key = ids.join()
  const clock = useRef(now)
  useEffect(() => {
    const m = since.current
    // trang vừa ngủ dậy: giờ vắng ghi trước đó không còn đúng
    if (now - clock.current > SIGNAL_MS) m.clear()
    clock.current = now
    // mình đang mất mạng thì không biết ai còn ai mất
    if (!live) return m.clear()
    const all = new Set(key.split(','))
    for (const id of m.keys()) if (present.has(id) || !all.has(id)) m.delete(id)
    for (const id of all) if (id && !present.has(id) && !m.has(id)) m.set(id, now)
  }, [present, key, now, live])
  return useCallback((id) => (since.current.has(id) ? clock.current - since.current.get(id)! : 0), [])
}

interface LobbyRoom {
  status: string
  hostId: string
  seats: (LifeSeat | null)[]
}

interface LobbyConn<R> {
  mutate(fn: (r: R) => R | void): Promise<void>
  onConnected(cb: (c: boolean) => void): () => void
  now(): number
}

const REJOIN_MS = 15_000
const RETRY_MS = 3_000

/**
 * Phòng chờ: tự vào ghế khi mở link, vào lại ghế sau khi rớt mạng, và (nếu là máy điều khiển) trả ghế người vắng.
 * `stand()` gọi khi người chơi tự rời ghế, để không bị tự ngồi lại.
 */
export function useLobby<R extends LobbyRoom>(o: {
  enabled: boolean
  conn: LobbyConn<R>
  room: R | null | undefined
  seatCount: number
  me: LifeSeat
  now: number
  away: (id: string) => number
  driver: boolean
}): { stand(): void } {
  const { enabled, conn, room, seatCount, now, away, driver } = o
  const { id: myId, name: myName } = o.me
  const joined = useRef(false)
  const had = useRef(false)
  const rejoinUntil = useRef(0)
  const nextJoin = useRef(0)
  const nextSweep = useRef(0)
  const awake = useRef(0)

  useEffect(() => {
    let dropped = false
    let ever = false
    return conn.onConnected((c) => {
      if (!c) dropped = ever
      else {
        if (dropped) rejoinUntil.current = conn.now() + REJOIN_MS
        ever = true
      }
    })
  }, [conn])

  useEffect(() => {
    if (!enabled || !room) return
    // trang vừa ngủ dậy (điện thoại chuyển ứng dụng): ghế có thể đã bị trả, vào lại như khi rớt mạng
    const t = conn.now()
    if (awake.current && t - awake.current > SIGNAL_MS) rejoinUntil.current = t + REJOIN_MS
    awake.current = t
    if (room.status !== 'lobby') {
      joined.current = true
      had.current = false
      return
    }
    if (room.seats.some((s) => s?.id === myId)) {
      joined.current = had.current = true
      return
    }
    if (joined.current && !(had.current && t < rejoinUntil.current)) {
      had.current = false
      return
    }
    const gone = (id: string) => away(id) >= SEAT_GRACE_MS
    if (now < nextJoin.current || findSeat(room.seats.slice(0, seatCount), room.hostId, gone) < 0) return
    nextJoin.current = now + RETRY_MS
    conn.mutate((r) => {
      if (r.status !== 'lobby' || r.seats.some((s) => s?.id === myId)) return
      const i = findSeat(r.seats.slice(0, seatCount), r.hostId, gone)
      if (i < 0) return
      r.seats[i] = { id: myId, name: myName }
      return r
    })
  }, [enabled, room, conn, myId, myName, seatCount, now, away])

  useEffect(() => {
    if (!enabled || !driver || room?.status !== 'lobby' || now < nextSweep.current) return
    const gone = (id: string) => away(id) >= SEAT_GRACE_MS
    if (!sweepSeats(room.seats, room.hostId, gone)) return
    nextSweep.current = now + RETRY_MS
    conn.mutate((r) => {
      const seats = r.status === 'lobby' && sweepSeats(r.seats, r.hostId, gone)
      if (!seats) return
      r.seats = seats
      return r
    })
  }, [enabled, driver, room, conn, now, away])

  return {
    stand: useCallback(() => {
      had.current = false
    }, []),
  }
}
