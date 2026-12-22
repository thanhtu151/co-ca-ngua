import { firstDay, mergePlays, rankPlays } from '../src/admin/plays'
import { dayOf, dayStart } from '../src/net/day'
import { describe, expect, it } from 'vitest'
import { LEGACY_UNTIL } from '../src/net/life'
import { onlyFresh, summarize, whyDenied, type Source } from '../src/admin/stats'

const src = (over: Partial<Source>): Source => ({ prefix: 'p/', project: 'p', presence: {}, meta: {}, ...over })
const seat = (id: string, bot = false) => ({ id, name: id.toUpperCase(), ...(bot ? { bot } : {}) })

describe('đếm người đang chơi', () => {
  it('tách đang chơi, phòng chờ, người xem; không tính máy và người đã rời', () => {
    const s = summarize([
      src({
        presence: { AAAAA: { a: 5, b: 3, xem: 9 }, BBBBB: { c: 1 } },
        meta: {
          AAAAA: { kind: 'keoco', status: 'playing', seats: { 0: seat('a'), 1: seat('b'), 2: seat('roi'), 3: seat('may', true), 4: false } },
          BBBBB: { kind: 'keoco', status: 'lobby', seats: [seat('c'), false] },
        },
      }),
    ])
    expect(s.games.get('keoco')).toEqual({ playing: 2, waiting: 1, watching: 1, rooms: 1 })
    expect(s.rooms[0]).toMatchObject({ code: 'AAAAA', names: ['A', 'B'], bots: 1, watching: 1, since: 3 })
    expect(s.connections).toBe(4)
  })
  it('người im lặng quá 3 phút không còn hiện; giờ mở phòng tính theo lúc tạo', () => {
    const now = LEGACY_UNTIL + 10_000_000
    const presence = onlyFresh({ AAAAA: { a: now - 60_000, b: now - 181_000 }, BBBBB: { c: now - 9 * 3600_000 } }, now)
    expect(presence).toEqual({ AAAAA: { a: now - 60_000 } })
    const s = summarize([src({ presence, meta: { AAAAA: { kind: 'keoco', status: 'playing', seats: [seat('a'), seat('b')], createdAt: 7 } } })])
    expect(s.rooms).toHaveLength(1)
    expect(s.rooms[0]).toMatchObject({ names: ['A'], since: 7 })
  })
  it('phòng bỏ dở và mã phòng không tồn tại không tính là đang chơi', () => {
    const s = summarize([
      src({ presence: { CCCCC: { xem: 1 }, DDDDD: { lac: 1 } }, meta: { CCCCC: { kind: 'cangua', status: 'playing', seats: [seat('roi')] }, DDDDD: { kind: 'cangua' } } }),
    ])
    expect(s.total).toEqual({ playing: 0, waiting: 0, watching: 1, rooms: 0 })
    expect(s.rooms).toHaveLength(1)
  })
  it('một người mở hai phòng chỉ tính một lần ở tổng, ưu tiên nơi đang chơi', () => {
    const s = summarize([
      src({ presence: { AAAAA: { a: 1 } }, meta: { AAAAA: { kind: 'cangua', status: 'lobby', seats: [seat('a')] } } }),
      src({ prefix: 'p/g/', presence: { BBBBB: { a: 2 } }, meta: { BBBBB: { kind: 'homot', status: 'playing', seats: [seat('a')] } } }),
    ])
    expect(s.total).toEqual({ playing: 1, waiting: 0, watching: 0, rooms: 1 })
    expect(s.games.get('cangua')?.waiting).toBe(1)
    expect(s.connections).toBe(2)
  })
})

describe('báo lý do không mở được trang quản trị', () => {
  it('phân biệt quá ngắn, toàn số và không khớp', () => {
    expect(whyDenied('abc123')).toContain('10 ký tự')
    expect(whyDenied('123456789012')).toContain('toàn số')
    expect(whyDenied('mat-khau-rat-dai')).toContain('chưa khớp')
  })
})

describe('xếp hạng lượt chơi', () => {
  it('cộng hai máy chủ, lọc theo ngày, nhiều nhất đứng đầu', () => {
    const p = mergePlays([{ keoco: { 100: 3, 93: 9 } }, { keoco: { 100: 1 }, homot: { 100: 5, 94: 1 } }])
    const names = ['cangua', 'keoco', 'homot'] as const
    expect(rankPlays(p, [...names], 1, 100)).toEqual([{ kind: 'homot', n: 5 }, { kind: 'keoco', n: 4 }, { kind: 'cangua', n: 0 }])
    expect(rankPlays(p, [...names], 7, 100).map((x) => x.n)).toEqual([6, 4, 0]) // ngày 94 còn tính, ngày 93 thì không
    expect(rankPlays(p, [...names], 0, 100)[0]).toEqual({ kind: 'keoco', n: 13 })
    expect(firstDay(p)).toBe(93)
    expect(firstDay({})).toBe(null)
  })
  it('sang ngày mới lúc 0 giờ Việt Nam', () => {
    const midnight = Date.parse('2026-12-23T00:00:00+07:00')
    expect(dayOf(midnight)).toBe(dayOf(midnight - 1) + 1)
    expect(dayStart(dayOf(midnight))).toBe(midnight)
  })
})
