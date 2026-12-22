import { describe, expect, it } from 'vitest'
import { leaveRoom } from '../src/net/life'
import { byBest, sitDown, worthMoving, type OpenRoom } from '../src/net/match'
import { FULL_MS, MORE_MS, WAIT_MS, addBots, dropBots, waitFor } from '../src/net/useMatch'

const an = { id: 'an', name: 'An' }
const binh = { id: 'binh', name: 'Bình' }
const chi = { id: 'chi', name: 'Chi' }
const bot = (i: number) => ({ id: 'bot' + i, name: 'Máy', bot: true })
const four = () => 4

describe('ghép ngẫu nhiên', () => {
  const room = (extra = {}) => ({ kind: 'keoco', status: 'lobby', opts: { pub: true }, seats: { 0: an, 1: false as const, 2: false as const, 3: false as const }, ...extra })
  it('chỉ vào phòng mở cho người lạ, đúng game, đang chờ và còn ghế', () => {
    expect(sitDown(room(), 'keoco', four, binh)?.seats?.[1]).toEqual(binh)
    expect(sitDown(room({ opts: { need: 2 } }), 'keoco', four, binh)).toBeNull()
    expect(sitDown(room({ opts: { pub: false } }), 'keoco', four, binh)).toBeNull()
    expect(sitDown(room({ status: 'playing' }), 'keoco', four, binh)).toBeNull()
    expect(sitDown(room(), 'noitu', four, binh)).toBeNull()
    expect(sitDown(room(), 'keoco', () => 1, binh)).toBeNull()
    expect(sitDown(room(), 'keoco', four, an)).toBeNull()
    expect(sitDown(null, 'keoco', four, an)).toBeNull()
    expect(sitDown({ status: 'lobby', settings: { pub: true }, seats: { 0: an } }, 'cangua', four, binh)?.seats?.[1]).toEqual(binh)
  })
  it('hai phòng một người không đổi chéo cho nhau, kể cả khi mở cùng lúc', () => {
    const o = (code: string, at: number, n = 1): OpenRoom => ({ code, at, n })
    for (const [a, b] of [[o('A', 1), o('B', 2)], [o('A', 5), o('B', 5)]]) expect([worthMoving(a)(b), worthMoving(b)(a)]).toEqual([false, true])
    expect(worthMoving(o('A', 1))(o('B', 2, 2))).toBe(true)
    expect([o('A', 1), o('B', 2, 3), o('C', 0)].sort(byBest).map((x) => x.code)).toEqual(['B', 'C', 'A'])
  })
  it('thời gian chờ và số máy vào thêm', () => {
    expect([waitFor(1, 2, 4), waitFor(3, 5, 8), waitFor(2, 2, 4), waitFor(4, 2, 4)]).toEqual([WAIT_MS, WAIT_MS, MORE_MS, FULL_MS])
    expect(addBots([null, an, null, null], 2, 4, bot).filter(Boolean)).toHaveLength(4)
    expect(addBots([an, null, null, null], 2, 2, bot)).toEqual([an, bot(1), null, null])
    expect(addBots([an, binh, null, null], 2, 4, bot)).toEqual([an, binh, null, null])
    expect(dropBots([an, bot(1), { ...binh, bot: true }])).toEqual([an, null, { ...binh, bot: true }])
  })
  it('chủ phòng rời phòng ghép thì trao quyền; phòng rủ bạn vẫn giữ ghế chủ phòng', () => {
    const r = (status = 'lobby') => ({ status, hostId: 'an', seats: [an, bot(1), binh, chi] })
    const a = r()
    expect(leaveRoom(a, 'an', true)).toBe(true)
    expect([a.hostId, a.seats[0]]).toEqual(['binh', null])
    const b = r()
    expect([leaveRoom(b, 'an', false), b.hostId, b.seats[0]]).toEqual([false, 'an', an])
    const c = r('playing')
    expect([leaveRoom(c, 'an', true), c.hostId, c.seats[0]]).toEqual([true, 'binh', an])
    const d = r()
    expect([leaveRoom(d, 'binh', false), d.hostId, d.seats[2]]).toEqual([true, 'an', null])
    expect(leaveRoom(r('playing'), 'binh', true)).toBe(false)
  })
})
