// Đếm lượt chơi của phòng trên Firebase: mỗi ván bắt đầu cộng 1 vào plays/<game>/<ngày>.
// Phòng trên Cloudflare thì máy chủ tự đếm (worker/room.ts), không đi qua đây.
import { increment } from 'firebase/database'
import { dayOf } from './day'
import { ref, serverTimestamp, update, type Database } from './rtdb'

/** Đếm hỏng thì thôi, không được làm phiền ván đang chơi */
export function countPlay(db: Database, kind: string, code: string, uid: string, now: number) {
  update(ref(db), {
    ['playlimit/' + uid]: { t: serverTimestamp(), code },
    [`plays/${kind}/${dayOf(now)}`]: increment(1),
  }).catch(() => {})
}
