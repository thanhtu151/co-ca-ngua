import { describe, expect, it } from 'vitest'
import { foldAt, foldFrom, odds, readPeel } from '../src/games/xidach/fold'
import {
  BANK_MS, BET_MS, GRACE_MS, GUESS_PRIZE, LOAN_TO, OPEN_MS, PLAY_MS, SETTLE_MS, START, XiDach, apply, botBet, botDraws, cons, evaluate, isNatural, judge, netOf, newState, normalize, points, result, type XDAction, type XDState,
} from '../src/games/xidach/logic'

/** 'A♠' → số */
const c = (t: string) => ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'].indexOf(t.slice(0, -1)) + 13 * '♠♣♦♥'.indexOf(t.slice(-1))
const h = (t: string) => t.split(' ').map(c)
const seeded = (n: number) => () => ((n = (n * 1103515245 + 12345) % 2147483648) / 2147483648)
/** đi qua Firebase: mảng rỗng mất, mảng thành object */
const wire = (s: XDState) => normalize(JSON.parse(JSON.stringify(s, (_, v) => (Array.isArray(v) ? (v.length ? Object.fromEntries(v.map((x, i) => [i, x])) : undefined) : v))))
const must = (s: XDState, seat: number, a: XDAction) => {
  const n = apply(s, seat, a, seeded(3))
  if (!n) throw new Error(`không đi được ${seat} ${JSON.stringify(a)} ở ${s.phase}`)
  return wire(n)
}
const start = (n = 3, o = {}) => newState([...Array(n).keys()], seeded(1), { host: 0, now: 0, rounds: 4, ...o })
const dealt = (n = 3, bet = 100) => {
  let s = start(n)
  for (const p of cons(s)) s = must(s, p, { t: 'bet', n: bet as 100 })
  return must(s, 0, { t: 'deal', now: 1000 })
}

describe('xì dách: tính điểm', () => {
  it('át đổi theo số lá', () => {
    expect(points(h('A♠ 9♦'))).toBe(20)
    expect(points(h('A♠ 5♦ 5♥'))).toBe(21)
    expect(points(h('A♠ 7♦ 8♥'))).toBe(16)
    expect(points(h('A♠ A♦ 9♥'))).toBe(21)
    expect(points(h('A♠ 2♦ 3♥ 4♥'))).toBe(10)
    expect(points(h('K♠ Q♦ 5♥'))).toBe(25)
  })
  it('các loại bài', () => {
    expect(evaluate(h('A♠ A♦')).kind).toBe('bang')
    for (const t of ['A♠ 10♦', 'J♠ A♦', 'A♥ K♥']) expect(evaluate(h(t)).kind).toBe('dach')
    expect(evaluate(h('A♠ 5♦ 5♥')).kind).toBe('diem') // 21 điểm thường
    expect(evaluate(h('2♠ 3♦ 4♥ 5♥ 7♠')).kind).toBe('linh')
    expect(evaluate(h('2♠ 3♦ 4♥ 5♥ K♠')).kind).toBe('quac')
    expect(evaluate(h('10♠ 5♦')).kind).toBe('non')
    expect(evaluate(h('10♠ 5♦'), 15).kind).toBe('diem')
    expect(isNatural(h('A♠ 5♦ 5♥'))).toBe(false)
  })
  it('so bài với nhà cái', () => {
    expect(judge(h('A♠ A♦'), h('A♥ K♥'))).toBe(3)
    expect(judge(h('10♠ 9♦'), h('A♥ K♥'))).toBe(-2)
    expect(judge(h('A♠ K♦'), h('A♥ K♥'))).toBe(0)
    expect(judge(h('2♠ 3♦ 4♥ 5♥ 7♠'), h('K♥ Q♥ A♣'))).toBe(2)
    expect(judge(h('10♠ 9♦'), h('10♥ 8♥'))).toBe(1)
    expect(judge(h('10♠ 9♦'), h('10♥ 9♥'))).toBe(0)
    expect(judge(h('10♠ 6♦ K♠'), h('10♥ 7♥'))).toBe(-1)
    expect(judge(h('10♠ 6♦ K♠'), h('10♥ 5♥ J♥'))).toBe(0) // cùng quắc
    expect(judge(h('10♠ 6♦'), h('10♥ 5♥ J♥'))).toBe(1)
    expect(judge(null, h('10♥ 7♥'))).toBe(-1)
    expect(judge(h('10♠ 6♦'), null)).toBe(1)
  })
})

describe('xì dách: một ván', () => {
  it('đặt, chia, rút, dằn, xét rồi lật', () => {
    let s = start()
    expect(apply(s, 0, { t: 'bet', n: 100 }, seeded(1))).toBeNull() // nhà cái không đặt
    expect(apply(s, 0, { t: 'deal', now: 10 }, seeded(1))).toBeNull()
    s = must(s, 1, { t: 'bet', n: 100 })
    s = must(s, 0, { t: 'deal', now: BET_MS }) // hết giờ thì người chưa đặt vào mức nhỏ nhất
    expect(s.bet.slice(0, 3)).toEqual([0, 100, 20])
    expect(s.cnt.slice(0, 4)).toEqual([2, 2, 2, 0])
    s = must(s, 1, { t: 'draw', now: BET_MS + 1000 })
    expect(apply(s, 0, { t: 'draw', now: BET_MS + 1000 }, seeded(1))).toBeNull() // chưa tới nhà cái
    s = must(s, 1, { t: 'stand', now: BET_MS + 2000 })
    s = must(s, 1, { t: 'guess', g: 1 })
    expect(apply(s, 1, { t: 'show', cards: h('10♠ 5♦ 6♥'), now: 1 }, seeded(1))).toBeNull() // chưa tới lúc lật
    s = must(s, 2, { t: 'stand', now: BET_MS + 3000 })
    expect(s.phase).toBe('bank')
    s = must(s, 0, { t: 'check', to: 1, now: BET_MS + 4000 })
    expect(s.seen[1]).toBe(2)
    s = must(s, 1, { t: 'show', cards: h('10♠ 5♦ 4♥'), now: BET_MS + 4500 })
    s = must(s, 0, { t: 'draw', now: BET_MS + 5000 })
    expect(apply(s, 2, { t: 'guess', g: 1 }, seeded(1))).toBeNull() // cái đã rút, hết đoán
    s = must(s, 0, { t: 'stand', now: BET_MS + 6000 })
    expect(s.phase).toBe('open')
    s = must(s, 2, { t: 'show', cards: h('10♣ 7♦'), now: BET_MS + 6100 })
    // nhà cái 18 lúc xét, rút thêm thì quắc
    expect(apply(s, 0, { t: 'show', cards: h('10♠ 8♦ 9♥'), now: 1 }, seeded(1))).toBeNull() // trùng lá đã lật
    s = must(s, 0, { t: 'show', cards: h('K♥ 8♦ 9♥'), now: BET_MS + 6200 })
    expect(s.phase).toBe('settle')
    expect(s.delta.slice(0, 3)).toEqual([-120, 100, 20])
    expect(s.bonus[1]).toBe(GUESS_PRIZE)
    expect(s.chips.slice(0, 3)).toEqual([START - 120, START + 100 + GUESS_PRIZE, START + 20])
    for (const p of [0, 1, 2]) s = must(s, p, { t: 'ready', now: 90_000 })
    expect([s.phase, s.round, s.cai]).toEqual(['bet', 2, 1])
  })

  it('xì dách của tay con lật ngay, của nhà cái thì mở hết', () => {
    let s = dealt()
    expect(apply(s, 1, { t: 'show', cards: h('10♠ 9♦'), now: 2000 }, seeded(1))).toBeNull()
    s = must(s, 1, { t: 'show', cards: h('A♠ K♦'), now: 2000 })
    expect([s.done[1], s.phase]).toEqual([1, 'play'])
    s = must(s, 0, { t: 'show', cards: h('A♥ A♦'), now: 3000 })
    expect(s.phase).toBe('open')
    s = must(s, 2, { t: 'show', cards: h('10♥ 9♥'), now: 3500 })
    expect(s.delta.slice(0, 3)).toEqual([600, -300, -300])
  })

  it('không ai làm gì thì vẫn chạy hết ván', () => {
    let s = dealt()
    let now = 1000 + PLAY_MS + GRACE_MS
    expect(apply(s, 0, { t: 'tick', now: now - 1 }, seeded(1))).toBeNull()
    s = must(s, 0, { t: 'tick', now })
    s = must(s, 0, { t: 'tick', now: (now += BANK_MS + GRACE_MS) })
    expect(s.phase).toBe('open')
    s = must(s, 0, { t: 'tick', now: (now += OPEN_MS) })
    expect(s.delta.slice(0, 3)).toEqual([0, 0, 0]) // cùng không lật: hoà
    s = must(s, 0, { t: 'tick', now: (now += SETTLE_MS) })
    expect(s.round).toBe(2)
  })

  it('giành cái, cháy túi thì vay', () => {
    let s = start(3, { banker: 'steal' })
    s.chips[2] = 100
    s = must(s, 1, { t: 'bet', n: 50 })
    expect(apply(s, 2, { t: 'bet', n: 200 }, seeded(1))).toBeNull()
    s = must(s, 2, { t: 'bet', n: 100 })
    s = must(s, 0, { t: 'deal', now: 0 })
    s = must(s, 1, { t: 'show', cards: h('A♠ K♦'), now: 1 })
    s = must(s, 2, { t: 'stand', now: 2 })
    s = must(s, 0, { t: 'stand', now: 3 })
    s = must(s, 2, { t: 'show', cards: h('10♠ 6♠'), now: 4 })
    s = must(s, 0, { t: 'show', cards: h('10♦ 10♥'), now: 5 })
    s = must(s, 0, { t: 'tick', now: 5 + SETTLE_MS })
    expect(s.cai).toBe(1)
    expect([s.chips[2], s.loan[2], netOf(s, 2)]).toEqual([LOAN_TO, LOAN_TO, 0])
  })

  it('máy đấu máy: xu luôn cân bằng, ván luôn kết thúc', () => {
    const rnd = seeded(7)
    let draws = 0
    for (let g = 0; g < 200; g++) {
      const n = 2 + (g % 7)
      let s = newState([...Array(n).keys()], rnd, { host: 0, now: 0, rounds: 4, banker: g % 2 ? 'steal' : 'rotate', bots: [...Array(n).keys()] })
      let now = 0
      const go = (seat: number, a: XDAction) => {
        const x = apply(s, seat, a, rnd)
        if (x) s = wire(x)
        return !!x
      }
      while (s.phase !== 'over') {
        const deck = Array.from({ length: 52 }, (_, i) => i)
        for (let i = 51; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]] }
        const hand = (p: number) => deck.slice(p * 5, p * 5 + s.cnt[p])
        for (const p of cons(s)) expect(go(p, { t: 'bet', n: botBet(s, p, rnd) as 20 })).toBe(true)
        expect(go(s.cai, { t: 'deal', now: ++now })).toBe(true)
        const cai = s.cai
        for (const p of [...cons(s), cai]) {
          if (s.phase === 'open') break
          if (isNatural(hand(p))) { expect(go(p, { t: 'show', cards: hand(p), now: ++now })).toBe(true); continue }
          while (botDraws(s, p, hand(p), rnd)) { draws++; expect(go(p, { t: 'draw', now: ++now })).toBe(true) }
          expect(go(p, { t: 'stand', now: ++now })).toBe(true)
        }
        for (const p of s.seats) if (!s.shown[p].length) expect(go(p, { t: 'show', cards: hand(p), now: ++now })).toBe(true)
        expect(s.phase).toBe('settle')
        expect(s.delta.reduce((a, b) => a + b, 0)).toBe(0)
        expect(s.seats.reduce((a, p) => a + netOf(s, p) - START, 0)).toBe(0)
        go(cai, { t: 'tick', now: s.until })
      }
      expect(result(s)!.slice().sort()).toEqual(s.seats)
    }
    expect(draws).toBeGreaterThan(500)
    expect(XiDach.turn(start())).toBe(0)
  })
})

describe('xì dách: nặn bài', () => {
  const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-6)
  it('phần nhấc lên và phần còn nằm ghép lại đủ lá bài, mặt bài không bị ngược chữ', () => {
    for (const edge of [0, 1, 2, 3] as const)
      for (const open of [0.1, 0.3, 0.5]) {
        const f = foldFrom(edge, open)!
        expect(f.open).toBeGreaterThan(open * 0.8)
        expect(f.open).toBeLessThan(open * 1.2)
        const [a, b, c2, d] = f.matrix
        near(a * d - b * c2, 1) // chỉ xoay, không soi gương
      }
    // kéo mép trái sang phải: góc trái-trên của lưng là góc phải-trên của mặt bài
    const f = foldAt([0, 70], [40, 70])!
    const [a, b, c2, d, e, g] = f.matrix
    near(a * 100 + c2 * 0 + e, 40)
    near(b * 100 + d * 0 + g, 0)
  })
  it('đọc mép bài đúng với mọi lá', () => {
    for (let r = 0; r < 13; r++) {
      const text = readPeel(foldFrom(0, 0.42)!, 0, r)
      const names = r === 0 ? 'Át' : String(['', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'][r])
      expect(text).toContain(names)
      expect(readPeel(foldFrom(0, 0.1)!, 0, r)).toBe('')
      const top = readPeel(foldFrom(2, 0.35)!, 2, r)
      expect(top).toBe(r === 0 ? 'Trống trơn: Át!' : r < 3 ? '1 nút ở giữa: 2 hoặc 3' : r < 10 ? '2 nút: từ 4 tới 10' : 'Có viền! J, Q hoặc K')
    }
  })
  it('lời nhắc trước khi nặn khớp với luật', () => {
    expect(odds(h('A♠'))).toContain('xì dách')
    expect(odds(h('10♠ 4♦'))).toBe('Đang 14 điểm. Từ 8 trở lên là quắc, ra 7 là đúng 21')
    expect(odds(h('2♠ 3♦'))).toBe('Đang 5 điểm. Lá nào cũng an toàn')
    expect(odds(h('10♠ 2♦'))).toContain('Ra lá 10 điểm là quắc')
    expect(odds(h('2♠ 3♦ 4♥ 5♥'))).toBe('Đang 14 điểm. Dưới 8 là ngũ linh!')
    expect(odds(h('10♠ 6♦ 5♦'))).toBe('Đang 21 điểm. Lá nào cũng quắc…')
  })
})
