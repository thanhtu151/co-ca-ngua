import { useEffect, useState } from 'react'
import { loadLook, looksOf, saveLook, setLooks, withLook } from './look'

/** Nhân vật của người dùng trang này, nhớ trên máy cho mọi game */
export function useMyLook(): [number, (code: number) => void] {
  const [code, setCode] = useState(loadLook)
  return [
    code,
    (c) => {
      saveLook(c)
      setCode(c)
    },
  ]
}

type Seats = ({ id: string } | null)[]

/**
 * Đưa nhân vật của mình vào phần cài đặt của phòng và cho bàn chơi biết nhân vật của cả phòng.
 * `write` nhận hàm sửa phần cài đặt (null = không đổi gì) và ghi lên máy chủ.
 */
export function useRoomLook<T extends object>(myId: string, room: { seats: Seats; opts: T } | null, write: (edit: (seats: Seats, opts: T) => T | null) => void) {
  const [code, pick] = useMyLook()
  const looks = room ? looksOf(room.seats, room.opts as Record<string, unknown>) : []
  setLooks(looks)
  const seated = !!room?.seats.some((s) => s?.id === myId)
  // chỉ ghi lúc vừa ngồi hoặc vừa đổi nhân vật, không canh theo phòng, để hai thẻ cùng một người không giành nhau ghi mãi
  useEffect(() => {
    if (!seated) return
    // bấm thử liên tục thì chỉ gửi lần cuối
    const t = setTimeout(() => write((seats, opts) => withLook(seats, opts, myId, code)), 500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seated, code, myId])
  return { code, pick, looks }
}
