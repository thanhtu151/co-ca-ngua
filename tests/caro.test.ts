import { describe, expect, it } from 'vitest'
import { think } from '../src/games/caro/ai'
import { CaRo, END_MS, RUB_HITS, apply, bot, deadline, mover, newState, normalize, split, turn, type CRState } from '../src/games/caro/logic'
import { CELLS, EMPTY, SIZE, put, winLine } from '../src/games/caro/rules'

const lcg = (seed: number) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
const T = 1_700_000_000_000
const at = (x: number, y: number) => y * SIZE + x
/** Đặt quân theo danh sách [phe, x, y] */
const lay = (l: [number, number, number][]) => l.reduce((b, [p, x, y]) => put(b, at(x, y), String(p)), EMPTY)
const row = (p: number, x: number, y: number, n: number) => Array.from({ length: n }, (_, i): [number, number, number] => [p, x + i, y])
const game = (seats = [0, 1], o = {}) => newState(seats, () => 0, { now: T, ...o })
const go = (s: CRState, seat: number, a: Parameters<typeof apply>[2]) => {
  const n = apply(s, seat, a, lcg(1))
  expect(n, JSON.stringify(a)).not.toBeNull()
  // đi qua Firebase: mảng rỗng và null biến mất
  return normalize(JSON.parse(JSON.stringify(n, (_, v) => (v === null || (Array.isArray(v) && !v.length) ? undefined : v))))
}

describe('cờ ca rô', () => {
  it('thắng khi đủ 5 quân theo cả bốn hướng, 4 quân thì chưa', () => {
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const five = Array.from({ length: 5 }, (_, i): [number, number, number] => [0, 5 + dx * i, 7 + dy * i])
      expect(winLine(lay(five), at(5 + dx * 2, 7 + dy * 2), 5, true)).toHaveLength(5)
      expect(winLine(lay(five.slice(1)), at(5 + dx * 2, 7 + dy * 2), 5, true)).toBeNull()
    }
    // không nối qua mép bàn
    expect(winLine(lay([...row(0, 12, 3, 3), ...row(0, 0, 4, 2)]), at(12, 3), 5, true)).toBeNull()
  })

  it('đúng 5 quân bị chặn hai đầu không tính; mép bàn không phải chặn; 6 quân vẫn thắng', () => {
    const shut = lay([...row(0, 4, 2, 5), [1, 3, 2], [1, 9, 2]])
    expect(winLine(shut, at(5, 2), 5, true)).toBeNull()
    expect(winLine(shut, at(5, 2), 5, false)).toHaveLength(5)
    expect(winLine(lay([...row(0, 0, 2, 5), [1, 5, 2]]), at(0, 2), 5, true)).toHaveLength(5)
    expect(winLine(lay([...row(0, 4, 2, 6), [1, 3, 2], [1, 10, 2]]), at(5, 2), 5, true)).toHaveLength(6)
  })

  it('chia phe theo ghế chẵn lẻ và san cho đều', () => {
    expect(split([0, 1, 2, 3])).toEqual([[0, 2], [1, 3]])
    expect(split([0, 2])).toEqual([[0], [2]])
    const t = split([0, 2, 4, 6, 7])
    expect(t.map((x) => x.length).sort()).toEqual([2, 3])
    expect(t.flat().sort()).toEqual([0, 2, 4, 6, 7])
  })

  it('người cùng phe thay nhau đánh, sai lượt thì không được', () => {
    let s = game([0, 1, 2])
    expect(turn(s)).toBe(0)
    expect(apply(s, 1, { t: 'mv', c: 1, now: T }, Math.random)).toBeNull()
    expect(apply(s, 2, { t: 'mv', c: 1, now: T }, Math.random)).toBeNull()
    const order: number[] = []
    for (const c of [0, 30, 4, 60, 8]) {
      order.push(mover(s))
      s = go(s, mover(s), { t: 'mv', c, now: T + 3000 })
    }
    expect(order).toEqual([0, 1, 2, 1, 0])
    expect(apply(s, mover(s), { t: 'mv', c: 0, now: T }, Math.random)).toBeNull()
  })

  it('đoán trúng đủ lần thì phe được cục tẩy, nước ép và nước đầu không tính', () => {
    let s = game()
    s = go(s, 1, { t: 'mark', c: 112 })
    s = go(s, 0, { t: 'mv', c: 112, now: T + 3000 })
    expect(s.hit).toEqual([])
    const spots = [0, 6, 33, 39, 66, 72]
    for (let i = 0; i < RUB_HITS; i++) {
      s = go(s, 1, { t: 'mv', c: spots[i * 2], now: T + 3000 })
      s = go(s, 1, { t: 'mark', c: 200 })
      s = go(s, 1, { t: 'mark', c: spots[i * 2 + 1] })
      s = go(s, 0, { t: 'mv', c: spots[i * 2 + 1], now: T + 3000 })
      expect(s.hit).toEqual([1])
      expect(s.marks).toEqual([])
    }
    expect(s.eyes[1]).toBe(RUB_HITS)
    expect(s.rubs).toEqual([0, 1])
    // không tẩy được quân vừa đánh, quân mình, ô trống
    for (const c of [72, 0, 100]) expect(apply(s, 1, { t: 'rub', c, now: T + 3000 }, Math.random)).toBeNull()
    s = go(s, 1, { t: 'rub', c: 112, now: T + 3000 })
    expect(s.cells[112]).toBe('.')
    expect(s.rubs).toEqual([0, 0])
    expect(mover(s)).toBe(0)
    // nước ép
    let f: CRState = { ...game(), cells: lay([...row(1, 3, 3, 4)]), last: { c: at(3, 3), seat: 1, k: 'mv', auto: false } }
    f = go(f, 1, { t: 'mark', c: at(7, 3) })
    f = go(f, 0, { t: 'mv', c: at(7, 3), now: T + 3000 })
    expect(f.hit).toEqual([])
  })

  it('hết ván thì tự sang ván kế, đổi bên đánh trước, đủ ván thì hết trận', () => {
    let s: CRState = { ...game([0, 1], { need: 2 }), cells: lay(row(0, 3, 3, 4)) }
    s = go(s, 0, { t: 'mv', c: at(7, 3), now: T + 3000 })
    expect([s.end, s.win, s.wins, s.over]).toEqual(['win', 0, [1, 0], false])
    expect(CaRo.result(s)).toBeNull()
    expect(apply(s, 1, { t: 'mv', c: 0, now: T + 4000 }, Math.random)).toBeNull()
    expect(apply(s, 0, { t: 'tick', now: T + 3000 + END_MS - 1 }, Math.random)).toBeNull()
    s = go(s, 0, { t: 'tick', now: T + 3000 + END_MS })
    expect([s.round, s.cur, s.cells]).toEqual([2, 1, EMPTY])
    s = go({ ...s, cells: lay(row(1, 3, 3, 4)), wins: [1, 1] }, 1, { t: 'mv', c: at(7, 3), now: T + 20_000 })
    expect(s.over).toBe(true)
    expect(CaRo.result(s)).toEqual([1, 0])
    expect(turn(s)).toBe(-1)
  })

  it('hết giờ thì máy đánh giùm, lượt sau của người đó đợi ngắn hơn', () => {
    let s = game([0, 1], { seconds: 15 })
    expect(apply(s, 0, { t: 'tick', now: deadline(s) - 1 }, Math.random)).toBeNull()
    s = go(s, 0, { t: 'tick', now: deadline(s) })
    expect([s.last?.auto, s.last?.seat, mover(s)]).toEqual([true, 0, 1])
    s = go(s, 1, { t: 'mv', c: 0, now: s.t0 + 100 })
    expect(deadline(s) - s.t0).toBe(5000)
    s = go(s, 0, { t: 'mv', c: 5, now: s.t0 + 100 })
    s = go(s, 1, { t: 'mv', c: 9, now: s.t0 + 100 })
    expect(deadline(s) - s.t0).toBe(15_000)
  })

  it('kín bàn mà chưa ai thắng thì hoà', () => {
    // hoa văn 2-2 không có 5 quân nào thẳng hàng
    const cells = Array.from({ length: CELLS }, (_, c) => String((Math.floor((c % SIZE) / 2) + Math.floor(c / SIZE)) % 2)).join('')
    const c = [...cells].findIndex((x, i) => x === '0' && !winLine(cells, i, 5, true))
    const s = go({ ...game(), cells: put(cells, c, '.') }, 0, { t: 'mv', c, now: T + 3000 })
    expect([s.end, s.win, s.wins]).toEqual(['full', -1, [0, 0]])
    expect(go(s, 0, { t: 'tick', now: deadline(s) }).round).toBe(2)
  })

  it('ném đồ: không ném chính mình, không ném dồn dập', () => {
    let s = game()
    s = go(s, 0, { t: 'react', k: 4, to: 1, now: T })
    expect(apply(s, 0, { t: 'react', k: 4, to: 1, now: T + 100 }, Math.random)).toBeNull()
    expect(apply(s, 1, { t: 'react', k: 4, to: 1, now: T }, Math.random)).toBeNull()
    expect(apply(s, 5, { t: 'react', k: 4, to: 1, now: T }, Math.random)).toBeNull()
  })

  it('máy thấy nước thắng, biết đỡ bốn và đỡ ba hở', () => {
    const rule = { need: 5, block: true }
    for (const lv of ['normal', 'hard'] as const) {
      const ends = (y: number, x: number, n: number) => [at(x - 1, y), at(x + n, y)]
      expect(ends(3, 3, 4)).toContain(think(lay([...row(0, 3, 3, 4), ...row(1, 3, 9, 4)]), 0, rule, lv, lcg(3)))
      expect(think(lay([...row(1, 3, 9, 4), [0, 2, 9], [0, 8, 2]]), 0, rule, lv, lcg(3))).toBe(at(7, 9))
      expect([...ends(9, 5, 3), at(3, 9), at(9, 9)]).toContain(think(lay([...row(1, 5, 9, 3), [0, 8, 2], [0, 2, 3]]), 0, rule, lv, lcg(3)))
    }
    // bốn quân đã bị chặn một đầu bên kia thì đánh vào cũng không thắng
    const dead = lay([...row(0, 4, 4, 4), [1, 3, 4], [1, 9, 4]])
    expect(winLine(put(dead, at(8, 4), '0'), at(8, 4), 5, true)).toBeNull()
  })

  it('ván toàn máy chơi hợp lệ tới hết trận, nghĩ có nhịp', () => {
    for (let k = 0; k < 4; k++) {
      const rnd = lcg(k + 5)
      const seats = [[0, 1], [0, 1, 2], [0, 1, 2, 3, 4, 5, 6, 7], [1, 3, 5]][k]
      let s = newState(seats, rnd, { now: T, bots: seats, need: 1, level: k % 2 ? 'easy' : 'normal' })
      let now = T, n = 0
      while (!s.over && n++ < 20_000) {
        now += 500
        const a = seats.map((x) => ({ x, a: bot(s, x, rnd, now) })).find((q) => q.a.t !== 'tick')
        if (a) {
          if (a.a.t === 'mv') expect(now).toBeGreaterThan(s.t0 + 1500)
          s = go(s, a.x, a.a)
        } else if (now >= deadline(s)) s = go(s, mover(s), { t: 'tick', now })
      }
      expect(s.over).toBe(true)
    }
  })

  it('dữ liệu hỏng vẫn dựng được trạng thái', () => {
    for (const x of [null, {}, { teams: { 0: { 0: 4 } }, cells: 'abc', cur: 9 }]) expect(() => turn(normalize(x))).not.toThrow()
  })
})
