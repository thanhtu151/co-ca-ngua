import { expect, it } from 'vitest'
import { placedOnCloud } from '../src/net/cloud'

it('VITE_NET chọn nơi tạo phòng mới; không đặt thì theo danh sách game', () => {
  const list = ['cangua', 'baucua']
  expect(placedOnCloud('baucua', '', list)).toBe(true)
  expect(placedOnCloud('keoco', '', list)).toBe(false)
  expect(placedOnCloud('keoco', '', ['all'])).toBe(true)
  expect(placedOnCloud('keoco', '', [''])).toBe(false)
  expect(placedOnCloud('baucua', 'fb', ['all'])).toBe(false)
  expect(placedOnCloud('keoco', 'cf', [''])).toBe(true)
})
