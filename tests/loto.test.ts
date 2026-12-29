import { describe, expect, it } from 'vitest'
import { AMMO, CHECK_MS, FINE, PRICE, START_BAL, apply, bot, cellsOf, deadline, fullRow, heard, minGap, newState, normalize, result, revealMs, sheetsOf, turn, waits, type LTAction, type LTState } from '../src/games/loto/logic'
import { N, colOf, rowNums, seeded, sheet } from '../src/games/loto/sheet'
import { readNumber, verseOf } from '../src/games/loto/verses'

const T = 1_700_000_000_000
const go = (s: LTState, seat: number, a: LTAction, rnd = seeded(1)) => {
  const n = apply(s, seat, a, rnd)
  expect(n, JSON.stringify(a)).not.toBeNull()
  // đi qua Firebase: mảng rỗng và null biến mất
  const back = normalize(JSON.parse(JSON.stringify(n, (_, v) => (v === null || (Array.isArray(v) && !v.length) ? undefined : v))))
  expect(back).toEqual(n)
  return back
}
const no = (s: LTState, seat: number, a: LTAction) => expect(apply(s, seat, a, seeded(1))).toBeNull()
/** Hai người, mỗi người một tờ, vào pha kêu số */
const playing = (o = {}) => {
  let s = newState([0, 1], seeded(3), { now: T, ...o })
  s = go(s, 0, { t: 'take', i: 0, now: T })
  s = go(s, 1, { t: 'take', i: 1, now: T })
  s = go(s, 0, { t: 'ready', now: T })
  return go(s, 1, { t: 'ready', now: T })
}

describe('tờ lô tô', () => {
  it('mỗi hàng 5 số, mỗi cột 5 số, đúng cột, không trùng', () => {
    for (let k = 0; k < 500; k++) {
      const c = sheet(k * 7919)
      const all = c.filter(Boolean)
      expect(new Set(all).size).toBe(45)
      for (let r = 0; r < N; r++) expect(rowNums(c, r)).toHaveLength(5)
      for (let x = 0; x < N; x++) {
        const col = c.filter((n, i) => n && i % N === x)
        expect(col).toHaveLength(5)
        expect(col.every((n) => n >= 1 && n <= 90 && colOf(n) === x)).toBe(true)
      }
    }
  })
  it('đọc số và câu vần đủ cho 90 số', () => {
    expect([1, 5, 10, 11, 15, 20, 21, 24, 35, 90].map(readNumber)).toEqual(['một', 'năm', 'mười', 'mười một', 'mười lăm', 'hai mươi', 'hai mươi mốt', 'hai mươi bốn', 'ba mươi lăm', 'chín mươi'])
    for (let n = 1; n <= 90; n++) expect(verseOf(n, n % 5)).toHaveLength(2)
  })
})

describe('lô tô', () => {
  it('chọn tờ: không lấy tờ của người khác, trả lại được, quá số tờ thì thôi', () => {
    let s = newState([0, 1], seeded(3), { now: T })
    no(s, 0, { t: 'ready', now: T })
    s = go(s, 0, { t: 'take', i: 4, now: T })
    no(s, 1, { t: 'take', i: 4, now: T })
    s = go(s, 0, { t: 'take', i: 4, now: T })
    for (const i of [2, 3]) s = go(s, 0, { t: 'take', i, now: T })
    no(s, 0, { t: 'take', i: 5, now: T })
    s = go(s, 0, { t: 'ready', now: T })
    no(s, 0, { t: 'take', i: 2, now: T })
    // hết giờ: người chưa chọn được phát một tờ
    no(s, 0, { t: 'tick', now: deadline(s) - 1 })
    s = go(s, 0, { t: 'tick', now: deadline(s) })
    expect([s.phase, sheetsOf(s, 1).length, s.pot]).toEqual(['play', 1, 3 * PRICE])
    expect(s.bal.slice(0, 2)).toEqual([START_BAL - 20, START_BAL - 10])
  })

  it('chỉ người kêu được bốc, không bốc dồn; hết giờ thì tự ra số; không trùng số', () => {
    let s: LTState = { ...playing(), caller: 0 }
    no(s, 1, { t: 'draw', now: T + 5000 })
    s = go(s, 0, { t: 'draw', now: T + 2000 })
    no(s, 0, { t: 'draw', now: s.t0 + minGap(s) - 1 })
    s = go(s, 0, { t: 'draw', now: s.t0 + minGap(s) })
    const rnd = seeded(9)
    while (s.called.length < 90) s = go(s, 0, { t: 'tick', now: deadline(s) }, rnd)
    expect(new Set(s.called).size).toBe(90)
    // kêu hết mà không ai hô: hũ dồn sang ván sau
    s = go(s, 0, { t: 'tick', now: deadline(s) })
    expect([s.phase, s.pot, s.gain]).toEqual(['show', 2 * PRICE, 0])
    s = go(s, 0, { t: 'tick', now: deadline(s) })
    expect([s.round, s.phase, s.pot, s.caller]).toEqual([2, 'pick', 2 * PRICE, 1])
  })

  it('Kinh đúng ăn hũ, Kinh trùng chia đôi, số chưa đọc xong chưa tính', () => {
    let s = playing()
    const a = rowNums(cellsOf(s, 0), 3), b = rowNums(cellsOf(s, 1), 5)
    s = { ...s, called: [...new Set([...b, ...a.slice(0, 4)])].filter((n) => n !== a[4]).concat(a[4]), t0: T }
    expect(heard(s, T + revealMs(s) - 1)).not.toContain(a[4])
    const wait = apply(s, 0, { t: 'kinh', i: 0, row: 3, now: T + revealMs(s) - 1 }, seeded(1))!
    expect(wait.foul).toHaveLength(1)
    no(s, 0, { t: 'kinh', i: 1, row: 5, now: T + 9000 }) // tờ người khác
    const now = T + revealMs(s)
    s = go(s, 0, { t: 'kinh', i: 0, row: 3, now })
    expect(s.phase).toBe('check')
    no(s, 0, { t: 'draw', now: now + 9000 })
    no(s, 0, { t: 'kinh', i: 0, row: 3, now: now + 100 })
    s = go(s, 1, { t: 'kinh', i: 1, row: 5, now: now + 2000 })
    no(s, 0, { t: 'tick', now: now + CHECK_MS - 1 })
    s = go(s, 0, { t: 'tick', now: now + CHECK_MS })
    expect([s.phase, s.gain, s.pot, s.bal[0], s.bal[1]]).toEqual(['show', PRICE, 0, START_BAL, START_BAL])
    s = go({ ...s, human: true }, 1, { t: 'next', now: now + CHECK_MS + 4000 })
    expect([s.round, s.caller, s.called]).toEqual([2, 0, []])
  })

  it('hô Kinh sai bị phạt vào hũ, không hô dồn', () => {
    let s = playing()
    s = go(s, 0, { t: 'kinh', i: 0, row: 0, now: T + 5000 })
    expect([s.phase, s.pot, s.bal[0]]).toEqual(['play', 2 * PRICE + FINE, START_BAL - PRICE - FINE])
    no(s, 0, { t: 'kinh', i: 0, row: 1, now: T + 6000 })
  })

  it('biết ai đang chờ số nào', () => {
    let s = playing()
    const a = rowNums(cellsOf(s, 0), 3)
    s = { ...s, called: a.slice(1) }
    expect(waits(s, 0, s.called)).toContain(a[0])
    expect(fullRow(s, 0, s.called)).toBeUndefined()
    expect(fullRow(s, 0, [...s.called, a[0]])).toMatchObject({ i: 0, row: 3 })
  })

  it('cà chua có hạn, phải nhắm ai đó, không ném dồn', () => {
    let s = playing()
    no(s, 0, { t: 'react', k: 0, to: -1, now: T })
    no(s, 0, { t: 'react', k: 0, to: 0, now: T })
    for (let i = 0; i < AMMO; i++) s = go(s, 0, { t: 'react', k: 0, to: 1, now: T + i * 1000 })
    no(s, 0, { t: 'react', k: 0, to: 1, now: T + 9000 })
    s = go(s, 0, { t: 'react', k: 2, to: 1, now: T + 9000 })
    no(s, 0, { t: 'react', k: 2, to: 1, now: T + 9100 })
  })

  it('ván toàn máy chơi hợp lệ tới hết trận, tổng xu không đổi', () => {
    const stat: string[] = []
    for (let k = 0; k < 40; k++) {
      const rnd = seeded(k + 5)
      const seats = [[0, 1], [0, 1, 2, 3], [0, 1, 2, 3, 4, 5, 6, 7], [1, 3, 5]][k % 4]
      let s = newState(seats, rnd, { now: T, bots: seats, rounds: 3, caller: k % 3 ? 'turn' : 'auto', sheets: k % 2 ? 1 : 2, pace: ['slow', 'normal', 'fast'][k % 3] })
      let now = T, n = 0, balls = 0
      while (s.phase !== 'over' && n++ < 20_000) {
        now += 500
        const a = seats.map((x) => ({ x, a: bot(s, x, rnd, now) })).find((q) => q.a.t !== 'tick')
        if (a) {
          if (a.a.t === 'kinh') balls += s.phase === 'play' ? s.called.length : 0
          const next = go(s, a.x, a.a, rnd)
          expect(next.foul).toEqual([])
          s = next
        } else if (now >= deadline(s)) s = go(s, turn(s), { t: 'tick', now }, rnd)
        expect(s.bal.reduce((x, y) => x + y) + s.pot).toBe(seats.length * START_BAL)
      }
      expect(s.phase).toBe('over')
      expect(result(s)!.slice().sort()).toEqual(seats)
      stat.push(`${seats.length} người ${s.pace}: ${Math.round((now - T) / 6000) / 10} phút, ${Math.round(balls / 3)} số/ván`)
    }
    if (process.env.STAT) console.log(stat.join('\n'))
  })

  it('dữ liệu hỏng vẫn dựng được trạng thái', () => {
    for (const x of [null, {}, { players: { 0: 4 }, pace: 'toString', own: 'a' }]) expect(() => deadline(normalize(x))).not.toThrow()
  })
})
