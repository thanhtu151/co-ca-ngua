import { expect, it } from 'vitest'
import { billSoFar, cycleStart, gbSeconds, monthlyCost } from '../src/net/usage'

it('khớp hoá đơn Cloudflare thật ngày 23/12: 4,84 triệu ms, khoảng 620 GB-giây, chưa phát sinh', () => {
  expect(gbSeconds(1_580_000)).toBeGreaterThan(600)
  expect(gbSeconds(1_580_000)).toBeLessThan(650)
  expect(billSoFar(1_580_000)).toBe(5)
})

it('chi phí tháng suy từ số giờ đã đo, tách phần nằm trong gói', () => {
  // giờ đông sáng 23/12: 174.480 tin
  const c = monthlyCost(174_480, 1)
  expect(c.over).toBeGreaterThan(1.3)
  expect(c.over).toBeLessThan(1.6)
  expect(c.full).toBeGreaterThan(c.over)
  expect(monthlyCost(0, 0)).toEqual({ full: 0, over: 0 })
})

it('hoá đơn cộng dồn: trong gói thì 5 USD, vượt gói mới tăng', () => {
  expect(billSoFar(0)).toBe(5)
  expect(billSoFar(12_000_000)).toBeCloseTo(5)
  expect(billSoFar(252_000_000)).toBeCloseTo(8)
})

it('kỳ hoá đơn tính từ ngày 22', () => {
  expect(cycleStart(Date.UTC(2026, 11, 23, 5))).toBe(Date.UTC(2026, 11, 22))
  expect(cycleStart(Date.UTC(2027, 0, 21, 23))).toBe(Date.UTC(2026, 11, 22))
  expect(cycleStart(Date.UTC(2027, 0, 22))).toBe(Date.UTC(2027, 0, 22))
})
