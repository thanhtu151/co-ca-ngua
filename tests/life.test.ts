import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EMPTY_MS, LEGACY_UNTIL, SIGNAL_MS, beatStamp, findSeat, freshIds, isAbandoned, isBeat, sweepSeats, toHuman, toMachine } from '../src/net/life'

const an = { id: 'an', name: 'An' }
const binh = { id: 'binh', name: 'Bình' }
const bot = { id: 'bot2x', name: 'Máy 3', bot: true }
const gone = (...ids: string[]) => (id: string) => ids.includes(id)

describe('vòng đời phòng', () => {
  it('trả ghế người vắng nhưng luôn giữ ghế chủ phòng và ghế máy', () => {
    expect(sweepSeats([an, binh, bot, null], 'an', gone('an', 'binh', 'bot2x'))).toEqual([an, null, bot, null])
    expect(sweepSeats([an, binh], 'an', gone('an'))).toBeNull()
  })
  it('về phòng chờ thì ghế máy đi thay trở lại là của người chơi', () => {
    expect(toMachine(binh)).toEqual({ id: 'binh', name: 'Bình (máy)', bot: true })
    expect(toHuman(toMachine(binh))).toEqual(binh)
    expect(sweepSeats([toMachine(an), toMachine(binh)], 'an', gone('binh'))).toEqual([an, null])
  })
  it('người mới ngồi ghế trống trước, rồi mới tới ghế người vắng', () => {
    expect(findSeat([an, binh, null], 'an', gone('binh'))).toBe(2)
    expect(findSeat([an, bot, binh], 'an', gone('an', 'binh'))).toBe(2)
    expect(findSeat([an, binh], 'an', gone('an'))).toBe(-1)
  })
  it('chỉ làm mới khi không còn thành viên nào quá 10 phút', () => {
    const now = LEGACY_UNTIL + 100 * EMPTY_MS // sau mốc tab cũ, mọi người cùng một luật
    const old = now - EMPTY_MS - 1
    const room = { hostId: 'an', createdAt: 1, seats: { 0: an, 1: binh, 2: false as const } }
    const check = (here: string[], seen: number | null, extra = {}, quiet = 0) => isAbandoned({ ...room, ...extra }, Object.fromEntries(here.map((x) => [x, now - quiet])), seen, 'me', now)
    expect(check([], old)).toBe(true)
    expect(check(['me', 'khach'], old)).toBe(true)
    expect(check(['binh'], old)).toBe(false)
    expect(check(['an'], old)).toBe(false)
    expect(check(['an'], old, {}, EMPTY_MS - 1)).toBe(false)
    expect(check(['an'], old, {}, EMPTY_MS + 1)).toBe(true)
    expect(check([], now - EMPTY_MS + 1)).toBe(false)
    expect(check([], null)).toBe(true)
    expect(check([], null, { createdAt: now - 5 })).toBe(false)
    expect(check([], old, { resetAt: now - 5 })).toBe(false)
  })
})

describe('luật database', () => {
  it('chỗ nào hỏi "còn có mặt" cũng phải xét lần báo gần nhất, vì tab ngủ vẫn để lại tên', () => {
    const rules = readFileSync('database.rules.json', 'utf8')
    // mỗi điều kiện presence .exists() phải đi liền với .val() > now - ... (hàm here trong scripts/genrules.py)
    const bare = [...rules.matchAll(/root\.child\('g?presence\/' \+ \$code \+ '\/' \+ (.{0,120}?)\)\.exists\(\)(.{0,40})/g)].filter((m) => !m[2].startsWith(" && (root.child('"))
    expect(rules).toContain('> now - 180000')
    expect(bare.map((m) => m[0])).toEqual([])
  })
})

describe('tab bản cũ chưa tải lại', () => {
  const now = LEGACY_UNTIL - 3_600_000
  it('trang bản mới ghi giờ có đuôi 777, không vượt giờ máy chủ', () => {
    for (const t of [now, now + 1, now + 999, now + 123456]) {
      const b = beatStamp(t)
      expect(isBeat(b)).toBe(true)
      expect(b).toBeLessThanOrEqual(t - 3000)
      expect(b).toBeGreaterThan(t - 6000)
    }
  })
  it('tab cũ im lặng lâu vẫn được tính là có mặt trước LEGACY_UNTIL, tab mới im lặng quá 3 phút thì vắng', () => {
    const beats = { cu: now - 3_600_000, moi: beatStamp(now - SIGNAL_MS - 10_000), moiTot: beatStamp(now - 30_000) }
    expect(freshIds(beats, now).sort()).toEqual(['cu', 'moiTot'])
    expect(isAbandoned({ createdAt: 1, hostId: 'cu', seats: [{ id: 'cu', name: 'A' }] } as never, beats, now - EMPTY_MS * 3, 'x', now)).toBe(false)
  })
  it('từ LEGACY_UNTIL thì tab cũ cũng theo mốc như mọi người', () => {
    const t = LEGACY_UNTIL + 1000
    const beats = { cu: t - 3_600_000, moi: beatStamp(t - 30_000) }
    expect(freshIds(beats, t)).toEqual(['moi'])
  })
})
