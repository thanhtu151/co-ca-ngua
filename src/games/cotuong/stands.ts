// Khán đài: mỗi người trong phòng giữ một mẩu tin nhỏ của mình (cổ vũ ai, đoán nước nào, thả gì), nằm ngoài ván cờ
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CTState } from './logic'
import { plies } from './logic'
import { unpackMoves, type Move, type Side } from './rules'

export interface Fan {
  id: string
  /** tên */
  n: string
  /** cổ vũ phe nào, -1 là chưa chọn */
  s: Side | -1
  /** nước đang đoán: ván g, sau k nước, đi từ f tới t */
  g: number
  k: number
  f: number
  t: number
  /** điểm đoán nước */
  p: number
  /** món vừa thả (số thứ tự trong TOSSES), lúc thả, và nhắm vào phe nào */
  e: number
  x: number
  v: Side | -1
  /** lúc xếp hàng chờ đấu, 0 là không xếp hàng */
  w: number
}
export type FanData = Omit<Fan, 'id'>

/** Món thả: hình thì bay lên bàn, chữ thì thành bong bóng lời nói. foe: ném sang phe đối thủ */
export const TOSSES: { icon?: string; text?: string; foe?: boolean }[] = [
  { icon: '👏' }, { icon: '🔥' }, { icon: '🌹' }, { icon: '😱' }, { icon: '😂', foe: true }, { icon: '🍅', foe: true },
  { text: 'Cao tay!' }, { text: 'Nhanh nào', foe: true }, { text: 'Run chưa?', foe: true },
]
export const TOSS_GAP = 700
export const EXACT = 3, SAME_PIECE = 1

const num = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) ? x : d)
const side = (x: unknown): Side | -1 => (x === 0 || x === 1 ? x : -1)

export function normalizeFan(id: string, raw: unknown): Fan | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (typeof o.n !== 'string') return null
  return {
    id, n: o.n, s: side(o.s), g: num(o.g, 0), k: num(o.k, 0), f: num(o.f, 0), t: num(o.t, 0), p: num(o.p, 0),
    e: num(o.e, 0), x: num(o.x, 0), v: side(o.v), w: num(o.w, 0),
  }
}

/** Nước người này đoán cho lượt sau k nước của ván đang chơi */
export function guessAt(x: Fan, s: CTState, k: number): Move | null {
  return x.g === s.gid && x.k === k && x.f !== x.t ? { from: x.f, to: x.t } : null
}

export function scoreGuess(g: Move | null, real: Move): number {
  if (!g || g.from !== real.from) return 0
  return g.to === real.to ? EXACT : SAME_PIECE
}

/** Gom các nước khán đài đang mách, nhiều người đoán xếp trước */
export function advice(fans: Fan[], s: CTState): { move: Move; names: string[] }[] {
  const m = new Map<number, { move: Move; names: string[] }>()
  for (const x of fans) {
    const g = guessAt(x, s, plies(s))
    if (!g) continue
    const key = g.from * 90 + g.to
    const it = m.get(key) || { move: g, names: [] }
    it.names.push(x.n)
    m.set(key, it)
  }
  return [...m.values()].sort((a, b) => b.names.length - a.names.length)
}

/** Người thách đấu ván sau: ai xếp hàng sớm nhất trong những người không ngồi ghế */
export const challenger = (fans: Fan[]): Fan | null => fans.filter((x) => x.w > 0).sort((a, b) => a.w - b.w)[0] || null

export interface Stands {
  /** mọi người đang có mặt, kể cả hai người chơi */
  all: Fan[]
  me: Fan | null
  put(patch: Partial<FanData>): void
}

export function useStands(o: {
  enabled: boolean
  listen(cb: (raw: Record<string, unknown>) => void): () => void
  send(x: FanData): void
  myId: string
  myName: string
  present: Set<string>
}): Stands {
  const { enabled, listen, send, myId, myName, present } = o
  const [raw, setRaw] = useState<Record<string, unknown> | null>(null)
  useEffect(() => (enabled ? listen(setRaw) : undefined), [enabled, listen])
  const fans = useMemo(() => Object.entries(raw || {}).flatMap(([id, v]) => normalizeFan(id, v) || []), [raw])
  const me = fans.find((x) => x.id === myId) || null
  const mine = useRef(me)
  useEffect(() => {
    mine.current = me
  }, [me])
  const put = useCallback((patch: Partial<FanData>) => {
    const base = mine.current || { n: myName, s: -1, g: 0, k: 0, f: 0, t: 0, p: 0, e: 0, x: 0, v: -1, w: 0 }
    const { id: _id, ...rest } = { id: myId, ...base, n: myName.slice(0, 40), ...patch } as Fan
    void _id
    mine.current = { id: myId, ...rest }
    send(rest)
  }, [send, myId, myName])
  // có tên trong khán đài thì mới được trò chuyện; người vào lại thì thôi xếp hàng
  const ready = raw !== null
  useEffect(() => {
    if (enabled && ready) put({ w: 0 })
  }, [enabled, ready, put])
  const all = useMemo(() => fans.filter((x) => present.has(x.id)), [fans, present])
  return { all, me, put }
}

/** Nước cuối của ván, nếu có */
export const lastMove = (s: CTState): Move | null => unpackMoves(s.moves.slice(-4))[0] || null
