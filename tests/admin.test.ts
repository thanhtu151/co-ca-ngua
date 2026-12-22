import { describe, expect, it } from 'vitest'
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
    const now = 10_000_000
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
