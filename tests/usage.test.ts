import { expect, it } from 'vitest'
import { gbSeconds, monthlyCost } from '../src/net/usage'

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
