// Kiểm thử luật game "Bài đổi hệ!" + fuzz bằng bot
import { describe, expect, it } from 'vitest'
import {
  HoMot, TOTAL_CARDS, apply, bot, cardPoints, fullDeck, matches, newState, normalize, result, turn,
  type HMAction, type HMState,
} from '../src/games/homot/logic'

function mkRnd(seed: number) {
  let x = seed >>> 0 || 1
  return () => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0) / 0x100000000)
}
const rnd = mkRnd(42)

/** Tạo trạng thái thủ công để kiểm thử từng luật */
function setup(opts: { seats?: number[]; hands: Record<number, string[]>; top: string; suit?: HMState['suit']; turn?: number; draw?: string[] }): HMState {
  const seats = opts.seats ?? [0, 1, 2, 3]
  const s = newState(seats, mkRnd(1))
  s.hands = [0, 1, 2, 3].map((i) => opts.hands[i] ?? [])
  s.discard = [opts.top]
  s.suit = opts.suit ?? (opts.top.split('-')[0] as HMState['suit'])
  s.turn = opts.turn ?? seats[0]
  // phần còn lại vào chồng rút (giữ đủ 108 lá)
  const used = new Set([...s.hands.flat(), opts.top])
  s.draw = opts.draw ?? fullDeck().filter((c) => !used.has(c))
  return s
}

function stripEmpty(x: unknown): unknown {
  // Mô phỏng Firebase: mảng rỗng biến mất, một số mảng thành object
  if (Array.isArray(x)) {
    const items = x.map(stripEmpty)
    if (!x.length) return undefined
    if (x.length % 2 === 0) return Object.fromEntries(items.map((v, i) => [String(i), v]).filter(([, v]) => v !== undefined))
    return items
  }
  if (x && typeof x === 'object') {
    const o: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(x)) {
      const r = stripEmpty(v)
      if (r !== undefined && r !== null) o[k] = r
    }
    return o
  }
  return x
}

const countAll = (s: HMState) => s.hands.reduce((a, h) => a + h.length, 0) + s.draw.length + s.discard.length

describe('Bài đổi hệ — bộ bài và chia bài', () => {
  it('bộ bài 108 lá, không trùng', () => {
    const d = fullDeck()
    expect(d).toHaveLength(TOTAL_CARDS)
    expect(new Set(d).size).toBe(TOTAL_CARDS)
    expect(d.filter((c) => c.startsWith('mai-')).length).toBe(25)
    expect(d.filter((c) => c.startsWith('w-')).length).toBe(8)
  })
  it('chia 7 lá, lật lá số, ghế trống rỗng', () => {
    const s = newState([0, 2], mkRnd(7))
    expect(s.hands[0]).toHaveLength(7)
    expect(s.hands[2]).toHaveLength(7)
    expect(s.hands[1]).toHaveLength(0)
    expect(s.discard[0]).toMatch(/^(mai|dao|truc|sen)-\d-/)
    expect([0, 2]).toContain(turn(s))
    expect(countAll(s)).toBe(TOTAL_CARDS)
  })
})

describe('Bài đổi hệ — luật đánh', () => {
  it('khớp hệ hoặc khớp số/hành động; đa sắc luôn khớp', () => {
    const s = setup({ hands: {}, top: 'mai-7-a' })
    expect(matches(s, 'mai-2-a')).toBe(true)
    expect(matches(s, 'dao-7-a')).toBe(true)
    expect(matches(s, 'dao-8-a')).toBe(false)
    expect(matches(s, 'w-lixi-0')).toBe(true)
    const t = setup({ hands: {}, top: 'dao-skip-a' })
    expect(matches(t, 'sen-skip-b')).toBe(true)
    expect(matches(t, 'sen-d2-b')).toBe(false)
  })
  it('đánh lá không hợp lệ / không phải lượt / không có lá → null', () => {
    const s = setup({ hands: { 0: ['dao-8-a', 'mai-1-a'], 1: ['mai-2-a'] }, top: 'mai-7-a' })
    expect(apply(s, 0, { t: 'play', card: 'dao-8-a' }, rnd)).toBeNull()
    expect(apply(s, 1, { t: 'play', card: 'mai-2-a' }, rnd)).toBeNull()
    expect(apply(s, 0, { t: 'play', card: 'mai-9-a' }, rnd)).toBeNull()
    expect(apply(s, 0, { t: 'pass' }, rnd)).toBeNull()
    const n = apply(s, 0, { t: 'play', card: 'mai-1-a' }, rnd)!
    expect(n.turn).toBe(1)
    expect(n.discard.at(-1)).toBe('mai-1-a')
    expect(s.hands[0]).toHaveLength(2) // không sửa trạng thái cũ
  })
  it('Bỏ lượt: người kế mất lượt', () => {
    const s = setup({ hands: { 0: ['mai-skip-a', 'mai-1-a'], 1: ['x'], 2: ['y'], 3: ['z'] }, top: 'mai-7-a' })
    const n = apply(s, 0, { t: 'play', card: 'mai-skip-a' }, rnd)!
    expect(n.turn).toBe(2)
    expect(n.last.target).toBe(1)
  })
  it('Đổi chiều với 3+ người: đổi hướng', () => {
    const s = setup({ hands: { 0: ['mai-rev-a', 'mai-1-a'] }, top: 'mai-7-a' })
    const n = apply(s, 0, { t: 'play', card: 'mai-rev-a' }, rnd)!
    expect(n.dir).toBe(-1)
    expect(n.turn).toBe(3)
    const m = apply({ ...n, hands: n.hands.map((h, i) => (i === 3 ? ['mai-5-a', 'mai-6-a'] : h)) }, 3, { t: 'play', card: 'mai-5-a' }, rnd)!
    expect(m.turn).toBe(2)
  })
  it('Đổi chiều với 2 người = Bỏ lượt', () => {
    const s = setup({ seats: [1, 3], hands: { 1: ['mai-rev-a', 'mai-1-a'], 3: ['dao-1-a'] }, top: 'mai-7-a', turn: 1 })
    const n = apply(s, 1, { t: 'play', card: 'mai-rev-a' }, rnd)!
    expect(n.turn).toBe(1)
    expect(n.dir).toBe(1)
  })
  it('Thêm 2: người kế rút 2 và mất lượt', () => {
    const s = setup({ hands: { 0: ['mai-d2-a', 'mai-1-a'], 1: ['dao-1-a'] }, top: 'mai-7-a' })
    const n = apply(s, 0, { t: 'play', card: 'mai-d2-a' }, rnd)!
    expect(n.hands[1]).toHaveLength(3)
    expect(n.turn).toBe(2)
    expect(countAll(n)).toBe(countAll(s))
  })
  it('Lì xì: bắt buộc chọn hệ, đổi hệ hiện hành', () => {
    const s = setup({ hands: { 0: ['w-lixi-0', 'mai-1-a'] }, top: 'mai-7-a' })
    expect(apply(s, 0, { t: 'play', card: 'w-lixi-0' }, rnd)).toBeNull()
    const n = apply(s, 0, { t: 'play', card: 'w-lixi-0', suit: 'sen' }, rnd)!
    expect(n.suit).toBe('sen')
    expect(n.turn).toBe(1)
    expect(matches(n, 'sen-3-a')).toBe(true)
    expect(matches(n, 'mai-1-a')).toBe(false)
  })
  it('Pháo +4: chọn hệ, người kế rút 4 và mất lượt', () => {
    const s = setup({ hands: { 0: ['w-p4-0', 'mai-1-a'] }, top: 'mai-7-a' })
    const n = apply(s, 0, { t: 'play', card: 'w-p4-0', suit: 'truc' }, rnd)!
    expect(n.suit).toBe('truc')
    expect(n.hands[1]).toHaveLength(4)
    expect(n.turn).toBe(2)
  })
  it('Rút rồi đánh ngay lá vừa rút; hoặc bỏ lượt', () => {
    const s = setup({ hands: { 0: ['dao-8-a', 'sen-1-a'] }, top: 'mai-7-a', draw: ['mai-3-a'] })
    s.draw = [...fullDeck().filter((c) => !['dao-8-a', 'sen-1-a', 'mai-7-a', 'mai-3-a'].includes(c)), 'mai-3-a']
    const d = apply(s, 0, { t: 'draw' }, rnd)!
    expect(d.turn).toBe(0)
    expect(d.drawn).toBe('mai-3-a')
    expect(apply(d, 0, { t: 'draw' }, rnd)).toBeNull()
    const p = apply(d, 0, { t: 'play', card: 'mai-3-a' }, rnd)!
    expect(p.turn).toBe(1)
    expect(p.drawn).toBe('')
    const q = apply(d, 0, { t: 'pass' }, rnd)!
    expect(q.turn).toBe(1)
    expect(q.hands[0]).toContain('mai-3-a')
  })
  it('Sau khi rút chỉ được đánh lá vừa rút', () => {
    const s = setup({ hands: { 0: ['dao-8-a', 'sen-1-a'] }, top: 'mai-7-a' })
    s.draw = [...fullDeck().filter((c) => !['dao-8-a', 'sen-1-a', 'mai-7-a', 'mai-3-a', 'w-lixi-1'].includes(c)), 'w-lixi-1', 'mai-3-a']
    const d = apply(s, 0, { t: 'draw' }, rnd)!
    d.hands[0].push('w-lixi-1')
    expect(apply(d, 0, { t: 'play', card: 'w-lixi-1', suit: 'mai' }, rnd)).toBeNull()
  })
  it('Rút lá không đánh được → mất lượt luôn', () => {
    const s = setup({ hands: { 0: ['dao-8-a'] }, top: 'mai-7-a' })
    s.draw = [...fullDeck().filter((c) => !['dao-8-a', 'mai-7-a', 'sen-2-a'].includes(c)), 'sen-2-a']
    const d = apply(s, 0, { t: 'draw' }, rnd)!
    expect(d.turn).toBe(1)
    expect(d.drawn).toBe('')
  })
})

describe('Bài đổi hệ — hô và bắt lỗi', () => {
  it('hô khi còn 2 lá đúng lượt, hoặc 1 lá bất cứ lúc nào', () => {
    const s = setup({ hands: { 0: ['mai-1-a', 'mai-2-a'], 1: ['dao-1-a', 'dao-2-a'], 2: ['sen-1-a'] }, top: 'mai-7-a' })
    expect(apply(s, 1, { t: 'call' }, rnd)).toBeNull() // 2 lá nhưng chưa tới lượt
    const c = apply(s, 0, { t: 'call' }, rnd)!
    expect(c.called[0]).toBe(true)
    expect(c.turn).toBe(0)
    expect(apply(c, 0, { t: 'call' }, rnd)).toBeNull() // hô rồi
    const c2 = apply(s, 2, { t: 'call' }, rnd)!
    expect(c2.called[2]).toBe(true)
    const p = apply(c, 0, { t: 'play', card: 'mai-1-a' }, rnd)!
    expect(p.called[0]).toBe(true)
    expect(apply(p, 1, { t: 'catch', target: 0 }, rnd)).toBeNull()
  })
  it('bắt lỗi người còn 1 lá chưa hô: rút 2', () => {
    const s = setup({ hands: { 0: ['mai-1-a', 'mai-2-a'], 1: ['dao-1-a', 'dao-2-a'] }, top: 'mai-7-a' })
    const p = apply(s, 0, { t: 'play', card: 'mai-1-a' }, rnd)!
    expect(p.hands[0]).toHaveLength(1)
    expect(apply(p, 0, { t: 'catch', target: 0 }, rnd)).toBeNull() // tự bắt mình
    const k = apply(p, 2, { t: 'catch', target: 0 }, rnd)! // ghế không tới lượt vẫn bắt được
    expect(k.hands[0]).toHaveLength(3)
    expect(k.turn).toBe(1)
    expect(k.last).toMatchObject({ t: 'catch', seat: 2, target: 0, n: 2 })
    expect(apply(k, 2, { t: 'catch', target: 0 }, rnd)).toBeNull()
    // Hô muộn (trước khi bị bắt) vẫn được
    const late = apply(p, 0, { t: 'call' }, rnd)!
    expect(apply(late, 1, { t: 'catch', target: 0 }, rnd)).toBeNull()
  })
  it('bị phạt rút lên 2+ lá thì mất trạng thái đã hô', () => {
    const s = setup({ hands: { 0: ['mai-d2-a', 'mai-1-a'], 1: ['dao-1-a'] }, top: 'mai-7-a' })
    s.called[1] = true
    const n = apply(s, 0, { t: 'play', card: 'mai-d2-a' }, rnd)!
    expect(n.called[1]).toBe(false)
  })
})

describe('Bài đổi hệ — chồng bài', () => {
  it('trộn lại bài đã đánh khi hết chồng rút (giữ lá trên cùng)', () => {
    const s = setup({ hands: { 0: ['dao-8-a'] }, top: 'mai-7-a', draw: [] })
    const rest = fullDeck().filter((c) => c !== 'dao-8-a' && c !== 'mai-7-a')
    s.discard = [...rest, 'mai-7-a']
    s.draw = []
    const d = apply(s, 0, { t: 'draw' }, rnd)!
    expect(d.discard).toEqual(['mai-7-a'])
    expect(d.draw.length).toBe(rest.length - 1)
    expect(d.hands[0]).toHaveLength(2)
    expect(countAll(d)).toBe(TOTAL_CARDS)
  })
  it('hết cả hai chồng: bỏ qua việc rút, mất lượt', () => {
    const s = setup({ seats: [0, 1], hands: { 0: ['dao-8-a'], 1: ['sen-1-a'] }, top: 'mai-7-a', draw: [] })
    s.hands[1] = fullDeck().filter((c) => c !== 'dao-8-a' && c !== 'mai-7-a')
    const d = apply(s, 0, { t: 'draw' }, rnd)!
    expect(d.hands[0]).toHaveLength(1)
    expect(d.turn).toBe(1)
    const s2 = { ...s, turn: 0, hands: [['mai-d2-a', 'dao-8-a'], s.hands[1].filter((c) => c !== 'mai-d2-a'), [], []] }
    const p = apply(s2, 0, { t: 'play', card: 'mai-d2-a' }, rnd)!
    expect(p.last.n).toBe(1) // chỉ còn lá mai-7-a dưới lá vừa đánh để trộn lại
    expect(p.turn).toBe(0)
  })
})

describe('Bài đổi hệ — kết thúc và tính điểm', () => {
  it('hết bài thì thắng, xếp hạng theo điểm', () => {
    expect(cardPoints('mai-7-a')).toBe(7)
    expect(cardPoints('dao-skip-a')).toBe(20)
    expect(cardPoints('w-p4-1')).toBe(50)
    const s = setup({
      hands: { 0: ['mai-1-a'], 1: ['w-lixi-0'], 2: ['dao-9-a', 'sen-9-a'], 3: ['truc-skip-a'] },
      top: 'mai-7-a',
    })
    s.called[0] = true
    expect(result(s)).toBeNull()
    const n = apply(s, 0, { t: 'play', card: 'mai-1-a' }, rnd)!
    expect(n.winner).toBe(0)
    expect(turn(n)).toBe(-1)
    expect(result(n)).toEqual([0, 2, 3, 1])
    expect(apply(n, 1, { t: 'draw' }, rnd)).toBeNull()
  })
})

describe('Bài đổi hệ — normalize', () => {
  it('dựng lại từ dữ liệu Firebase thô', () => {
    const s = newState([1, 3], mkRnd(3))
    const raw = stripEmpty(JSON.parse(JSON.stringify(s)))
    expect(normalize(raw)).toEqual(s)
    expect(normalize(null).hands).toEqual([[], [], [], []])
  })
})

describe('Bài đổi hệ — fuzz bằng bot', () => {
  it('2.400 ván bot 2–4 người: bảo toàn 108 lá, luôn hợp lệ, luôn kết thúc', () => {
    const GAMES = 2400
    const seatSets = [[0, 1], [0, 2], [1, 3], [0, 1, 2], [1, 2, 3], [0, 2, 3], [0, 1, 2, 3]]
    let totalSteps = 0
    let reshuffles = 0
    let catches = 0
    for (let g = 0; g < GAMES; g++) {
      const r = mkRnd(1000 + g)
      const seats = seatSets[g % seatSets.length]
      let s = HoMot.newState(seats, r)
      let steps = 0
      while (turn(s) >= 0) {
        expect(steps++).toBeLessThan(5000)
        const seat = turn(s)
        // Thỉnh thoảng một người chơi "quên hô": bỏ qua lời hô của bot
        let a: HMAction = HoMot.bot(s, seat, r)
        if (a.t === 'call' && r() < 0.3) {
          const alt = HoMot.bot({ ...s, called: s.called.map((c, i) => (i === seat ? true : c)) }, seat, r)
          if (alt.t !== 'call' && alt.t !== 'catch') a = alt
        }
        const n = HoMot.apply(s, seat, a, r)
        expect(n, JSON.stringify(a)).not.toBeNull()
        if (a.t === 'catch') catches++
        if (n!.draw.length > s.draw.length) reshuffles++
        s = n!
        expect(countAll(s)).toBe(TOTAL_CARDS)
        if (steps % 7 === 0) {
          const all = [...s.hands.flat(), ...s.draw, ...s.discard]
          expect(new Set(all).size).toBe(TOTAL_CARDS)
          expect(HoMot.normalize(stripEmpty(JSON.parse(JSON.stringify(s))))).toEqual(s)
        }
        expect(s.log.length).toBeLessThanOrEqual(30)
      }
      // bot luôn hợp lệ cho ghế đang tới lượt (đã kiểm ở trên); trạng thái cuối cũng normalize được
      expect(HoMot.normalize(stripEmpty(JSON.parse(JSON.stringify(s))))).toEqual(s)
      const res = HoMot.result(s)!
      expect(res).toHaveLength(seats.length)
      expect(s.hands[res[0]]).toHaveLength(0)
      totalSteps += steps
    }
    expect(totalSteps).toBeGreaterThan(GAMES * 10)
    expect(catches).toBeGreaterThan(0)
    expect(reshuffles).toBeGreaterThan(0)
  }, 120_000)

  it('bot luôn trả nước hợp lệ ngay lần đầu', () => {
    for (let g = 0; g < 300; g++) {
      const r = mkRnd(77 + g)
      let s = newState([0, 1, 2, 3].slice(0, 2 + (g % 3)), r)
      for (let k = 0; k < 400 && turn(s) >= 0; k++) {
        const seat = turn(s)
        const n = apply(s, seat, bot(s, seat, r), r)
        expect(n).not.toBeNull()
        s = n!
      }
    }
  })
})
