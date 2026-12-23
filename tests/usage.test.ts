import { expect, it } from 'vitest'
import { billSoFar, cycleStart, gbSeconds, monthlyCost } from '../src/net/usage'

it('một phòng thức một giờ tốn 450 GB-giây', () => {
  expect(gbSeconds(3600_000)).toBe(450)
})

it('chi phí tháng suy từ số giờ đã đo, tách phần nằm trong gói', () => {
  // 24 giờ, mỗi giờ 10 phòng thức: 3.240.000 GB-giây một tháng
  const c = monthlyCost(0, 240 * 3600_000, 24)
  expect(c.full).toBeCloseTo(40.5)
  expect(c.over).toBeCloseTo(35.5)
  // 20 tin tính là một yêu cầu
  expect(monthlyCost(20_000_000, 0, 720).full).toBeCloseTo(0.15)
  expect(monthlyCost(20_000_000, 0, 720).over).toBe(0)
  expect(monthlyCost(0, 0, 0)).toEqual({ full: 0, over: 0 })
})

it('kỳ hoá đơn tính từ ngày 22', () => {
  expect(cycleStart(Date.UTC(2026, 11, 23, 5))).toBe(Date.UTC(2026, 11, 22))
  expect(cycleStart(Date.UTC(2027, 0, 21, 23))).toBe(Date.UTC(2026, 11, 22))
  expect(cycleStart(Date.UTC(2027, 0, 22))).toBe(Date.UTC(2027, 0, 22))
})

it('hoá đơn cộng dồn: trong gói thì 5 USD, vượt gói mới tăng, sổ chung coi như thức suốt', () => {
  const now = Date.UTC(2026, 11, 23)
  const registry = 86400 * 0.125
  const ms = (gbs: number) => (gbs / 0.125) * 1000
  expect(billSoFar(0, 0, now)).toBe(5)
  expect(billSoFar(0, ms(400_000 - registry), now)).toBeCloseTo(5)
  expect(billSoFar(0, ms(400_000 - registry + 240_000), now)).toBeCloseTo(8)
  expect(billSoFar(20_000_000 * 2, ms(0), now)).toBeCloseTo(5.15)
})
