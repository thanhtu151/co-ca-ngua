// Xếp hạng game theo số ván đã bắt đầu
import type { AnyKind } from './stats'

/** game → ngày (net/day.ts) → số ván */
export type Plays = Record<string, Record<string, number>>

/** Cộng số ván từ nhiều máy chủ */
export function mergePlays(list: Plays[]): Plays {
  const out: Plays = {}
  for (const p of list)
    for (const [kind, days] of Object.entries(p)) {
      const o = (out[kind] ||= {})
      for (const [d, n] of Object.entries(days)) o[d] = (o[d] || 0) + n
    }
  return out
}

/** Số ván trong `days` ngày gần nhất tính cả hôm nay (0 = từ trước tới nay), nhiều nhất đứng đầu, bằng nhau thì giữ thứ tự ở sảnh */
export function rankPlays(p: Plays, kinds: AnyKind[], days: number, today: number): { kind: AnyKind; n: number }[] {
  return kinds
    .map((kind) => ({
      kind,
      n: Object.entries(p[kind] || {}).reduce((sum, [d, n]) => (days && Number(d) <= today - days ? sum : sum + n), 0),
    }))
    .sort((a, b) => b.n - a.n)
}

export function firstDay(p: Plays): number | null {
  const days = Object.values(p).flatMap((x) => Object.keys(x).map(Number))
  return days.length ? Math.min(...days) : null
}
