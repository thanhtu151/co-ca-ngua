import { describe, expect, it } from 'vitest'
import { FLOOR, GOODS, REGULARS, UP_LIST, type Top } from '../src/games/banhmi/data'
import * as E from '../src/games/banhmi/engine'

const none = { banh: 0, cha: 0, trung: 0, xiu: 0, cafe: 0 }
const open = (shop = E.newShop(7), buy = { ...none, banh: 10, cha: 10 }) => E.startShift(shop, E.planDay(shop), buy)
function until(s: E.Shift, f: () => boolean, max = 60) {
  for (let i = 0; i < max * 20 && !f(); i++) E.tick(s, 0.05)
  expect(f()).toBe(true)
}

/** Người chơi giả: mỗi `beat` giây làm một thao tác, `slip` là tỉ lệ làm ẩu */
function play(shop: E.Shop, beat: number, slip: number, rnd: E.Rnd) {
  const day = E.planDay(shop)
  const s = E.startShift(shop, day, E.affordable(day, day.advice, shop.money - 12))
  let wait = 0
  while (!s.over) {
    E.tick(s, 0.1)
    s.fx = []
    expect(s.t).toBeLessThan(900)
    if ((wait -= 0.1) > 0) continue
    wait = beat
    if (s.trouble) { wait = 0.25; E.tapTrouble(s); continue }
    const pay = s.seats.findIndex((c) => c?.phase === 'pay')
    if (pay >= 0) {
      const c = s.seats[pay]!
      wait = beat * 2.5
      if (c.pay!.by === 'tien') E.giveChange(s, pay, c.pay!.given - c.due + (rnd() < slip ? 5 : 0))
      else if (c.pay!.by === 'qr') E.checkQr(s, pay, rnd() < slip || c.pay!.given === c.due)
      else E.answerDebt(s, pay, true)
      continue
    }
    if (s.seats.some((c) => c?.phase === 'wait' && c.items.some((x) => !x.tops && !x.done))) { E.pourCafe(s); continue }
    const burnt = s.grill.findIndex((l) => l && E.toastOf(l.t) === 'chay')
    if (burnt >= 0) { E.tapGrill(s, burnt); continue }
    const target = s.seats.map((c, i) => ({ c, i })).filter(({ c }) => c?.phase === 'wait' && c.items.some((x) => x.tops && !x.done)).sort((a, b) => a.c!.patience - b.c!.patience)[0]
    if (!target) { if (!s.build && s.queue.length && !s.grill.some(Boolean)) E.putLoaf(s); continue }
    const it = target.c!.items.find((x) => x.tops && !x.done)!
    if (!s.build) {
      const ready = s.grill.findIndex((l) => l && E.toastOf(l.t) === 'gion')
      if (ready >= 0) E.tapGrill(s, ready)
      else if (!s.grill.some(Boolean)) E.putLoaf(s)
      else if (it.tops!.includes('trung') && !s.pan.some(Boolean)) E.putEgg(s)
      continue
    }
    const wrong = s.build.tops.some((t) => (['cha', 'trung', 'xiu'] as Top[]).includes(t) && !it.tops!.includes(t))
    if (wrong) { E.dumpBuild(s); continue }
    const extra = s.build.tops.find((t) => !it.tops!.includes(t))
    if (extra) { E.addTop(s, extra); continue }
    const need = it.tops!.find((t) => !s.build!.tops.includes(t))
    if (need === 'trung' && s.pan[0] && E.eggOf(s.pan[0].t) === 'song') continue
    if (need === 'trung' && s.pan[0] && E.eggOf(s.pan[0].t) === 'chay') { E.tapPan(s, 0); continue }
    if (need && !(s.build.tops.length > 2 && rnd() < slip)) E.addTop(s, need)
    else E.tapSeat(s, target.i)
  }
  return E.closeDay(s)
}

describe('bánh mì đầu hẻm', () => {
  it('nướng: mềm, giòn, cháy', () => {
    const s = open()
    E.putLoaf(s)
    expect(s.stock.banh).toBe(9)
    until(s, () => E.toastOf(s.grill[0]!.t) === 'gion')
    E.tapGrill(s, 0)
    expect(s.build).toEqual({ toast: 'gion', tops: [] })
    E.putLoaf(s)
    until(s, () => E.toastOf(s.grill[0]!.t) === 'chay')
    expect(s.tally.burnt).toBe(1)
    E.tapGrill(s, 0)
    expect(s.grill[0]).toBeNull()
  })

  it('đúng phiếu thì vui và bo, thiếu món thì bớt tiền, sai nhân thì không nhận', () => {
    for (const [change, joy] of [[0, 2], [1, 0]] as const) {
      const s = open()
      until(s, () => !!s.seats[0])
      const c = s.seats[0]!
      const want = c.items[0].tops!
      s.build = { toast: 'gion', tops: change ? want.filter((t) => t === 'cha') : [...want] }
      if (change && want.length === 1) continue
      E.tapSeat(s, 0)
      expect(c.phase).toBe('pay')
      expect(c.joy).toBe(joy)
      expect(c.tip > 0).toBe(joy === 2)
      expect(c.due).toBe(joy === 2 ? 20 : 16)
    }
    const s = open()
    until(s, () => !!s.seats[0])
    s.build = { toast: 'gion', tops: ['xiu'] }
    E.tapSeat(s, 0)
    expect(s.seats[0]!.phase).toBe('wait')
    expect(s.build).not.toBeNull()
  })

  it('thối thiếu phải thối lại, thối đúng thì thu đủ', () => {
    const s = open()
    until(s, () => !!s.seats[0])
    const c = s.seats[0]!
    s.build = { toast: 'gion', tops: [...c.items[0].tops!] }
    E.tapSeat(s, 0)
    c.pay = { by: 'tien', given: 50 }
    const before = s.cash
    expect(E.giveChange(s, 0, 25)).toBe('thieu')
    expect(E.giveChange(s, 0, 30)).toBe('dung')
    expect(s.cash - before).toBe(20)
    expect(s.tally.exact).toBe(0)
  })

  it('hết hàng thì mua thêm giá gấp đôi, không kẹt buổi bán', () => {
    const s = open(E.newShop(7), none)
    const before = s.cash
    E.putLoaf(s)
    expect(before - s.cash).toBe(2 * s.day.cost.banh)
    expect(s.stock.banh).toBe(0)
  })

  it('khách đưa tiền luôn đủ và thối được bằng các tờ có sẵn', () => {
    const rnd = E.seeded(3)
    for (let i = 0; i < 3000; i++) {
      const due = 12 + Math.floor(rnd() * 70)
      const given = E.handCash(rnd, due, 9)
      expect(given).toBeGreaterThanOrEqual(due)
      expect(E.fewestNotes(given - due).reduce((a, b) => a + b, 0)).toBe(given - due)
    }
  })

  it('bản lưu hỏng thì bỏ qua, bản lưu tốt thì đọc lại y nguyên', () => {
    const s = { ...E.newShop(5), day: 4, money: 333 }
    expect(E.readShop(JSON.stringify(s))).toEqual(s)
    for (const bad of [null, '', '{', '{"v":2}', '{"v":1,"day":0}', JSON.stringify({ ...s, stock: { banh: -1 } })]) expect(E.readShop(bad)).toBeNull()
  })

  it('món quen của khách quen làm được vào ngày họ xuất hiện', () => {
    for (const r of REGULARS) {
      for (const t of r.usual.tops) expect(E.topsOn(r.from)).toContain(t)
      if (r.usual.cafe) expect(GOODS.cafe.from).toBeLessThanOrEqual(r.from)
    }
  })

  it('cân bằng: chơi đều tay thì có lời và mua được đồ, chơi ẩu vẫn không phá sản', () => {
    const rows: string[] = []
    for (const [name, beat, slip] of [['giỏi', 0.55, 0.02], ['thường', 0.95, 0.1], ['mới', 1.5, 0.25]] as const) {
      let lost = 0, asked = 0, profit = 0, help = 0, ups = 0, runs = 8
      const byDay: number[] = Array(14).fill(0)
      for (let r = 0; r < runs; r++) {
        let shop = E.newShop(100 + r * 17)
        const rnd = E.seeded(r + 1)
        for (let d = 0; d < 14; d++) {
          const rep = play(shop, beat, slip, rnd)
          const diff = rep.tally.sales + rep.tally.tips - rep.tally.extra - rep.tally.lost - rep.goods + rep.bonus + rep.paid.reduce((a, x) => a + x.amount, 0) + rep.gifts.reduce((a, x) => a + x.money, 0)
          expect(rep.profit).toBe(diff)
          expect(rep.shop.money).toBeGreaterThanOrEqual(FLOOR)
          lost += rep.tally.left
          asked += rep.tally.left + rep.tally.served
          profit += rep.profit
          byDay[d] += rep.profit / runs
          help += rep.help ? 1 : 0
          shop = rep.shop
          for (const u of UP_LIST) if (shop.money - 150 > 200) shop = E.buyUp(shop, u) ?? shop
        }
        ups += shop.ups.length
      }
      rows.push(`${name}: lời/ngày ${Math.round(profit / runs / 14)}k, bỏ về ${Math.round((lost / asked) * 100)}%, má bù ${help}/${runs * 14}, nâng cấp ${ups / runs}/8, từng ngày ${byDay.map(Math.round).join(' ')}`)
      if (name !== 'mới') expect(profit).toBeGreaterThan(0)
      if (name === 'thường') expect(lost / asked).toBeLessThan(0.25)
    }
    console.log(rows.join('\n'))
  })
})
