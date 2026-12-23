import { describe, expect, it } from 'vitest'
import { CHARS, FACES, HATS, decode, encode, lookKey, looksOf, withLook } from '../src/look/look'

const seat = (id: string) => ({ id })

describe('nhân vật tự chọn', () => {
  it('gói rồi mở ra đúng như cũ, không vượt mức 600 của luật máy chủ', () => {
    const seen = new Set<number>()
    for (let char = 0; char < CHARS.length; char++)
      for (let hat = 0; hat < HATS.length; hat++)
        for (let face = 0; face < FACES.length; face++) {
          const code = encode({ char, hat, face })
          expect(code).toBeGreaterThan(0)
          expect(code).toBeLessThanOrEqual(600)
          expect(decode(code)).toEqual({ char, hat, face })
          seen.add(code)
        }
    expect(seen.size).toBe(CHARS.length * HATS.length * FACES.length)
  })

  it('số lạ thì về hình theo ghế', () => {
    for (const v of [0, -1, 1.5, 561, NaN, '3', true, null, undefined]) expect(decode(v)).toBeNull()
  })

  it('khoá không quá 24 ký tự', () => {
    expect(lookKey('x'.repeat(40)).length).toBeLessThanOrEqual(24)
  })

  it('chọn, đổi, bỏ chọn mà không động tới cài đặt khác hay nhân vật người khác', () => {
    const seats = [seat('an'), null, seat('binh')]
    const a = withLook(seats, { rounds: 5 }, 'an', 7)!
    const b = withLook(seats, a, 'binh', 9)!
    expect(b).toEqual({ rounds: 5, lk_an: 7, lk_binh: 9 })
    expect(looksOf(seats, b)).toEqual([7, 0, 9])
    expect(withLook(seats, b, 'an', 7)).toBeNull()
    expect(withLook(seats, b, 'an', 0)).toEqual({ rounds: 5, lk_binh: 9 })
  })

  it('người không ngồi thì không ghi được, người đã rời ghế thì bị dọn', () => {
    const opts = { lk_an: 7, lk_cu: 3 }
    expect(withLook([seat('an')], opts, 'khach', 5)).toBeNull()
    expect(withLook([seat('an')], opts, 'an', 8)).toEqual({ lk_an: 8 })
  })
})
