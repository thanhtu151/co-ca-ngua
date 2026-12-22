// Tính số người đang chơi từng game từ danh sách online (presence) và thông tin phòng. Không phụ thuộc Firebase.
import type { GameKind } from '../net/groom'
import { freshIds } from '../net/life'

export type AnyKind = GameKind | 'cangua'

/** presence của một nhánh: mã phòng → mã người → lần báo có mặt gần nhất */
export type Presence = Record<string, Record<string, number>>

export interface RoomMeta {
  kind?: AnyKind
  status?: string
  seats?: unknown
  createdAt?: number
  resetAt?: number
}

/** Bỏ người đã im lặng quá lâu: tab bị bỏ quên, đang ngủ, hoặc tên còn sót */
export function onlyFresh(p: Presence, now: number): Presence {
  const out: Presence = {}
  for (const [code, beats] of Object.entries(p)) {
    const ids = freshIds(beats, now)
    if (ids.length) out[code] = Object.fromEntries(ids.map((id) => [id, beats[id]]))
  }
  return out
}

export interface LiveRoom {
  key: string
  code: string
  kind: AnyKind
  status: 'lobby' | 'playing' | 'over'
  /** tên người có ghế và đang mở trang */
  names: string[]
  watching: number
  bots: number
  since: number
}

export interface GameCount {
  playing: number
  waiting: number
  watching: number
  /** số phòng đang có ván chạy và có người ngồi chơi */
  rooms: number
}

export interface Summary {
  games: Map<AnyKind, GameCount>
  rooms: LiveRoom[]
  total: GameCount
  /** số lượt mở phòng, gần bằng số kết nối Firebase mà các phòng đang dùng */
  connections: number
}

export interface Source {
  /** tiền tố phân biệt project và nhánh, vd "[DEFAULT]/grooms/" */
  prefix: string
  project: string
  presence: Presence
  meta: Record<string, RoomMeta>
}

const PLAYING = 3
const WAITING = 2
const WATCHING = 1

function tally(ranks: Map<string, number>, rooms: number): GameCount {
  const n = (r: number) => [...ranks.values()].filter((x) => x === r).length
  return { playing: n(PLAYING), waiting: n(WAITING), watching: n(WATCHING), rooms }
}

export function summarize(sources: Source[]): Summary {
  const rooms: LiveRoom[] = []
  const perGame = new Map<AnyKind, Map<string, number>>()
  const all = new Map<string, number>()
  let connections = 0
  for (const s of sources) {
    for (const [code, people] of Object.entries(s.presence)) {
      const ids = Object.keys(people)
      connections += ids.length
      const m = s.meta[code]
      if (!m?.kind || !m.status || !ids.length) continue // mã phòng không tồn tại, hoặc chưa tải xong
      const status = m.status as LiveRoom['status']
      const seats = Object.values(m.seats || {}).filter((x): x is { id: string; name?: string; bot?: boolean } => !!x && typeof x === 'object')
      const seated = new Map(seats.filter((x) => !x.bot).map((x) => [x.id, String(x.name || 'Chưa đặt tên')]))
      const names = ids.filter((id) => seated.has(id)).map((id) => seated.get(id)!)
      rooms.push({
        key: s.prefix + code,
        code,
        kind: m.kind,
        status,
        names,
        watching: ids.length - names.length,
        bots: seats.filter((x) => x.bot).length,
        since: Math.max(m.createdAt || 0, m.resetAt || 0) || Math.min(...Object.values(people)),
      })
      let g = perGame.get(m.kind)
      if (!g) perGame.set(m.kind, (g = new Map()))
      for (const id of ids) {
        // một người mở nhiều phòng chỉ tính một lần, ưu tiên nơi đang chơi
        const rank = !seated.has(id) ? WATCHING : status === 'playing' ? PLAYING : WAITING
        const uid = s.project + '/' + id
        g.set(uid, Math.max(g.get(uid) || 0, rank))
        all.set(uid, Math.max(all.get(uid) || 0, rank))
      }
    }
  }
  const active = (r: LiveRoom) => r.status === 'playing' && r.names.length > 0
  rooms.sort((a, b) => Number(active(b)) - Number(active(a)) || b.names.length - a.names.length || a.since - b.since)
  const games = new Map([...perGame].map(([k, r]) => [k, tally(r, rooms.filter((x) => x.kind === k && active(x)).length)]))
  return { games, rooms, total: tally(all, rooms.filter(active).length), connections }
}

/** Luật database chỉ trả lời đúng hay sai, nên đoán lý do hay gặp từ mật khẩu vừa nhập */
export function whyDenied(password: string): string {
  if (password.length < 10) return 'Mật khẩu phải từ 10 ký tự. Nếu adminKey trên Firebase ngắn hơn, hãy đặt lại dài hơn.'
  if (/^[\d.]+$/.test(password)) return 'Mật khẩu toàn số có thể bị Firebase lưu thành kiểu số nên không dùng được. Hãy đặt lại adminKey có cả chữ và số.'
  return 'Mật khẩu chưa khớp. Kiểm tra trên Firebase: tên khoá đúng là adminKey, nằm ngang hàng với rooms, kiểu string, không có dấu ngoặc kép hay khoảng trắng thừa.'
}
