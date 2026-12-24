// Phòng ghép ngẫu nhiên: không ai quen ai nên phòng tự đếm giờ rồi bắt đầu, tự về phòng chờ, và tự trao quyền khi chủ phòng đi mất.
import { useEffect, useRef, useState } from 'react'
import { isCloudCode } from './cloud'
import { AWAY_MS, isPureBot, type LifeSeat } from './life'
import { worthMoving, type Matcher } from './match'
import { sfx } from '../sound'

/** Chưa đủ người: chờ thêm rồi cho máy vào chơi cùng */
export const WAIT_MS = 45_000
/** Đủ người chơi nhưng còn ghế: chờ thêm chút cho đông */
export const MORE_MS = 20_000
export const FULL_MS = 5_000
/** Hết ván: tự về phòng chờ để đón người mới */
export const AGAIN_MS = 30_000
const LOOK_MS = 8_000
/** Phòng Cloudflare: mỗi lần tìm tính vào hạn mức. Hai người mở phòng cùng lúc gặp nhau ngay mấy lần đầu, càng về sau càng tìm thưa. */
const LOOK_MAX_MS = 60_000
const POST_MS = 30_000
/** Máy điều khiển không phản hồi thì máy khác làm thay */
const BACKUP_MS = 5_000

export function waitFor(humans: number, min: number, seats: number): number {
  return humans >= seats ? FULL_MS : humans >= min ? MORE_MS : WAIT_MS
}

/** Cho máy ngồi thêm khi chưa đủ người chơi */
export function addBots<S extends LifeSeat>(seats: (S | null)[], min: number, fill: number, bot: (i: number) => S): (S | null)[] {
  const out = [...seats]
  let n = out.filter(Boolean).length
  if (n >= min) return out
  for (let i = 0; i < out.length && n < fill; i++)
    if (!out[i]) {
      out[i] = bot(i)
      n++
    }
  return out
}

/** Về phòng chờ thì bỏ ghế máy, nhường chỗ cho người thật */
export const dropBots = <S extends LifeSeat>(seats: (S | null)[]) => seats.map((s) => (s && isPureBot(s) ? null : s))

interface MatchRoom {
  status: string
  hostId: string
  createdAt: number
  resetAt?: number
  seats: (LifeSeat | null)[]
}

export interface MatchView {
  humans: number
  /** số giây tới lúc tự bắt đầu (phòng chờ) hoặc tự về phòng chờ (hết ván); null = đang chờ không hẹn giờ */
  left: number | null
  /** hết giờ thì có máy vào chơi cùng */
  withBots: boolean
  hold(): void
}

export function useMatch<R extends MatchRoom>(o: {
  /** người lạ vào được */
  on: boolean
  /** phòng do nút Chơi ngay mở; không có thì chủ phòng vẫn điều khiển như thường */
  auto: boolean
  live: boolean
  conn: { mutate(fn: (r: R) => R | void): Promise<void> }
  room: R | null | undefined
  code: string
  me: LifeSeat
  match: Matcher
  min: number
  seatCount: number
  present: Set<string>
  now: number
  away: (id: string) => number
  driver: boolean
  /** bắt đầu ván, thêm máy nếu thiếu người */
  start: () => void
  again: () => void
  /** đã giữ được ghế ở phòng khác */
  move: (code: string) => void
}): MatchView | null {
  const { conn, code, match, present, now, away, driver } = o
  const room = o.room
  const { id: myId, name: myName } = o.me
  const open = o.on && o.live && !!room
  const on = open && o.auto
  const status = room?.status ?? ''
  const ids = room ? room.seats.slice(0, o.seatCount).flatMap((s) => (s && !s.bot && present.has(s.id) ? [s.id] : [])).sort() : []
  const seated = ids.includes(myId)
  const at = room ? Math.max(room.createdAt, room.resetAt || 0) : 0
  const key = `${status}:${ids.join()}`
  const [mark, setMark] = useState({ key: '', at: now, hold: false })
  const latest = useRef(o)
  useEffect(() => {
    latest.current = o
  })

  // đếm lại từ đầu mỗi khi có người vào, ra: mọi máy cùng thấy lúc đó nên đồng hồ khớp nhau
  if (mark.key !== key) setMark({ key, at: now, hold: false })

  const wait = status === 'over' ? AGAIN_MS : waitFor(ids.length, o.min, o.seatCount)
  const due = mark.hold || (status !== 'lobby' && status !== 'over') ? Infinity : mark.at + wait
  const fired = useRef(0)
  useEffect(() => {
    if (!on || !seated || mark.key !== key || now < due + (driver ? 0 : BACKUP_MS) || now < fired.current) return
    fired.current = now + 3000
    if (status === 'lobby') latest.current.start()
    else latest.current.again()
  }, [on, seated, mark.key, key, now, due, driver, status])

  // chủ phòng đi mất: người còn lại nhận quyền, khác với phòng rủ bạn (luôn đợi chủ phòng)
  const hostId = room?.hostId ?? ''
  const nextClaim = useRef(0)
  useEffect(() => {
    if (!on || !driver || !seated || hostId === myId || now < nextClaim.current || away(hostId) < AWAY_MS) return
    nextClaim.current = now + 3000
    conn.mutate((r) => {
      if (r.hostId !== hostId) return
      r.hostId = myId
      return r
    })
  }, [on, driver, seated, hostId, myId, now, away, conn])

  // giữ phòng trong danh sách chờ
  const n = ids.length
  // phòng rủ bạn đang mở cửa thì phải có chủ phòng ở đó mới nhận người lạ
  const listed = open && driver && seated && (o.auto || hostId === myId) && status === 'lobby' && n < o.seatCount
  const posted = useRef(false)
  // máy khác lên làm máy điều khiển thì để tin lại cho máy đó lo tiếp
  const closed = !o.on || status !== 'lobby' || n >= o.seatCount
  useEffect(() => {
    if (!listed) {
      if (posted.current) match.unpost(code, closed)
      posted.current = false
      return
    }
    const post = () => match.post({ code, n, at }, myId)
    post()
    posted.current = true
    const iv = setInterval(post, POST_MS)
    return () => clearInterval(iv)
  }, [listed, closed, match, code, n, at, myId])
  const here = useRef(false)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
      if (!posted.current) return
      posted.current = false
      match.unpost(code, !latest.current.room?.seats.some((s) => s && !s.bot && s.id !== myId))
    }
  }, [match, code, myId])

  // có người vừa vào: kêu một tiếng, vì người chờ hay mở sang trang khác
  const before = useRef(0)
  useEffect(() => {
    if (open && status === 'lobby' && before.current > 0 && n > before.current) sfx.turn()
    before.current = n
  }, [open, status, n])

  // đang chờ một mình: thỉnh thoảng xem có phòng nào khác cũng đang chờ
  const alone = on && status === 'lobby' && n === 1 && seated
  useEffect(() => {
    if (!alone) return
    let busy = false
    const look = async () => {
      if (busy) return
      busy = true
      const better = worthMoving({ code, n: 1, at })
      const to = await match.join({ id: myId, name: myName }, (x) => x.code !== code && better(x))
      busy = false
      // đã giữ ghế bên kia thì sang, dù phòng này vừa có người vào (người đó nhận phòng này)
      if (to && here.current) latest.current.move(to)
    }
    let wait = LOOK_MS
    let t = setTimeout(function again() {
      look()
      t = setTimeout(again, wait)
      if (isCloudCode(code)) wait = Math.min(LOOK_MAX_MS, wait * 1.5)
    }, 2000 + Math.random() * 1500)
    return () => clearTimeout(t)
  }, [alone, match, code, at, myId, myName])

  if (!o.on || !o.auto || !room) return null
  return {
    humans: n,
    left: due === Infinity ? null : Math.max(0, Math.ceil((due - now) / 1000)),
    withBots: n < o.min,
    hold: () => setMark((m) => ({ ...m, hold: true })),
  }
}
