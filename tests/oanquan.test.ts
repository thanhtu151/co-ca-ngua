import { describe, expect, it } from 'vitest'
import {
  MAX_MOVES, QUAN_VALUE, cellCount, isLegal, legalMoves, oanquan, traceMove, type OQAction, type OQState,
} from '../src/games/oanquan/engine'
import type { OQMatch } from '../src/games/oanquan/houses'

function rng(seed: number) {
  let x = seed >>> 0 || 1
  return () => {
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0
    return x / 4294967296
  }
}
const R = rng(1)

/** Trạng thái tùy chỉnh: điền sỏi/quan theo ý */
function custom(seats: number[], stones: number[], quan?: number[], opts?: Record<string, unknown>): OQState {
  const s = oanquan.newState(seats, R, opts)
  expect(stones.length).toBe(cellCount(s))
  return { ...s, stones: stones.slice(), quan: quan ? quan.slice() : s.quan.slice() }
}

const totals = (s: OQState) => ({
  stones: s.stones.reduce((a, b) => a + b, 0) + s.capStones.reduce((a, b) => a + b, 0),
  quan: s.quan.reduce((a, b) => a + b, 0) + s.capQuan.reduce((a, b) => a + b, 0),
})

/** Mô phỏng Firebase: bỏ mảng rỗng, null, undefined; một số mảng thành object */
function firebaseize(v: unknown, flip = { n: 0 }): unknown {
  if (Array.isArray(v)) {
    if (!v.length) return undefined
    const items = v.map((x) => firebaseize(x, flip))
    if (flip.n++ % 3 === 0) {
      const o: Record<string, unknown> = {}
      items.forEach((x, i) => { if (x !== undefined) o[String(i)] = x })
      return o
    }
    return items
  }
  if (v && typeof v === 'object') {
    const o: Record<string, unknown> = {}
    for (const [k, x] of Object.entries(v)) {
      const y = firebaseize(x, flip)
      if (y !== undefined && y !== null) o[k] = y
    }
    return Object.keys(o).length ? o : undefined
  }
  return v === null ? undefined : v
}

describe('newState', () => {
  it('2 người dùng bàn truyền thống', () => {
    const s = oanquan.newState([0, 2], R)
    expect(s.mode).toBe('2p')
    expect(s.stones).toEqual([0, 5, 5, 5, 5, 5, 0, 5, 5, 5, 5, 5])
    expect(s.quan).toEqual([1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0])
    expect(s.sides).toEqual([0, 2])
    expect(oanquan.turn(s)).toBe(0)
  })
  it('3–4 người dùng bàn 4 cạnh; 3 người có một cạnh bỏ trống', () => {
    const s4 = oanquan.newState([0, 1, 2, 3], R)
    expect(s4.mode).toBe('4p')
    expect(cellCount(s4)).toBe(24)
    expect(totals(s4)).toEqual({ stones: 100, quan: 4 })
    const s3 = oanquan.newState([0, 1, 3], R, { mode: '2p' })
    expect(s3.mode).toBe('4p')
    expect(s3.sides).toEqual([0, 1, -1, 3])
    expect(legalMoves({ ...s3, turn: 1 }, 1).every((m) => m.cell >= 7 && m.cell <= 11)).toBe(true)
  })
  it('2 người có thể chọn bàn 4 cạnh', () => {
    const s = oanquan.newState([1, 3], R, { mode: '4p' })
    expect(s.sides).toEqual([-1, 1, -1, 3])
    expect(s.turn).toBe(1)
  })
})

describe('legality', () => {
  const s = oanquan.newState([0, 1], R)
  it('chỉ bốc ô dân của mình, có quân', () => {
    expect(isLegal(s, 0, { cell: 1, dir: 1 })).toBe(true)
    expect(oanquan.apply(s, 0, { cell: 0, dir: 1 }, R)).toBeNull() // ô quan
    expect(oanquan.apply(s, 0, { cell: 7, dir: 1 }, R)).toBeNull() // ô đối thủ
    expect(oanquan.apply(s, 1, { cell: 7, dir: 1 }, R)).toBeNull() // chưa tới lượt
    expect(oanquan.apply(s, 0, { cell: 1, dir: 2 as 1 }, R)).toBeNull()
    expect(oanquan.apply(s, 0, { cell: 1.5, dir: 1 }, R)).toBeNull()
    const e = { ...s, stones: s.stones.map((v, i) => (i === 3 ? 0 : v)) }
    expect(oanquan.apply(e, 0, { cell: 3, dir: 1 }, R)).toBeNull()
  })
  it('apply không sửa trạng thái gốc', () => {
    const copy = JSON.parse(JSON.stringify(s))
    oanquan.apply(s, 0, { cell: 3, dir: 1 }, R)
    expect(s).toEqual(copy)
  })
})

describe('rải và ăn (2p)', () => {
  //            q0 1  2  3  4  5  q6 7  8  9 10 11
  it('rải hết rồi gặp ô trống + ô có quân thì ăn', () => {
    const s = custom([0, 1], [0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3], [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0])
    // bốc ô 1 (2 sỏi) đi -1: rải vào ô 0 (quan), ô 11. Ô kế 10 trống, ô 9 trống → dừng
    const a = oanquan.apply(s, 0, { cell: 1, dir: -1 }, R)!
    expect(a.stones).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4])
    expect(a.last!.path).toEqual([1, 0, 11])
    expect(a.last!.captures).toEqual([])
    expect(a.turn).toBe(1)
  })
  it('ăn liên tiếp (chuỗi), kể cả ô quan', () => {
    //  ô 2 có 1 sỏi, đi +1: rải vào 3; ô 4 trống, ô 5 có 2 → ăn; ô 6 (quan) không trống → dừng
    const s = custom([0, 1], [0, 0, 1, 0, 0, 2, 0, 0, 3, 0, 0, 0], [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0])
    const a = oanquan.apply(s, 0, { cell: 2, dir: 1 }, R)!
    expect(a.last!.captures).toEqual([5])
    expect(a.capStones[0]).toBe(2)
    // chuỗi: ô 4 trống, 5 có, 6 trống (quan đã mất), 7 có, 8 trống, 9 có
    const s2 = custom([0, 1], [0, 0, 1, 0, 0, 2, 0, 4, 0, 6, 0, 0], [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
    const b = oanquan.apply(s2, 0, { cell: 2, dir: 1 }, R)!
    expect(b.last!.captures).toEqual([5, 7, 9])
    expect(b.scores[0]).toBe(12)
    // ăn ô quan: ô 5 trống, ô 6 có quan + 3 sỏi
    const s3 = custom([0, 1], [0, 0, 0, 1, 0, 0, 3, 2, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0])
    const c = oanquan.apply(s3, 0, { cell: 3, dir: 1 }, R)!
    expect(c.last!.captures).toEqual([6])
    expect(c.capQuan[0]).toBe(1)
    expect(c.scores[0]).toBe(3 + QUAN_VALUE)
    expect(c.log.at(-1)).toBe('Cam ăn 3 quân và 1 quan.')
  })
  it('gặp ô dân có quân thì bốc rải tiếp', () => {
    // ô 1 (1 sỏi) đi +1 → rải ô 2; ô 3 có 2 sỏi → bốc, rải 4, 5; ô 6 quan → dừng
    const s = custom([0, 1], [0, 1, 0, 2, 0, 0, 0, 1, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0])
    const a = oanquan.apply(s, 0, { cell: 1, dir: 1 }, R)!
    expect(a.last!.path).toEqual([1, 2, 3, 4, 5])
    expect(a.last!.picks).toEqual([3])
    expect(a.stones).toEqual([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 0, 0])
    expect(a.last!.captures).toEqual([])
  })
  it('không được bốc ô quan: gặp ô quan có quân là dừng', () => {
    const s = custom([0, 1], [2, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 3], [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0])
    // ô 4 đi +1 → rải 5; ô kế 6 là quan (có quan) → dừng
    const a = oanquan.apply(s, 0, { cell: 4, dir: 1 }, R)!
    expect(a.last!.captures).toEqual([])
    expect(a.last!.picks).toEqual([])
    expect(a.capStones[0]).toBe(0)
  })
  it('hai ô trống liền nhau thì dừng', () => {
    const s = custom([0, 1], [0, 1, 0, 0, 0, 5, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0])
    const a = oanquan.apply(s, 0, { cell: 1, dir: 1 }, R)!
    expect(a.last!.captures).toEqual([])
  })
})

describe('rải lại khi hết quân và vay', () => {
  it('đến lượt mà hết quân thì rải 5 quân từ phần đã ăn', () => {
    const s = custom([0, 1], [0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0])
    s.capStones = [0, 7, 0, 0]
    const a = oanquan.apply(s, 0, { cell: 1, dir: 1 }, R)!
    expect(a.turn).toBe(1)
    expect(a.stones.slice(7, 12)).toEqual([1, 1, 1, 1, 1])
    expect(a.capStones[1]).toBe(2)
    expect(a.spread).toEqual({ seat: 1, debt: false, seq: a.seq })
    expect(totals(a)).toEqual(totals(s))
  })
  it('không đủ thì vay (điểm âm)', () => {
    const s = custom([0, 1], [0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0])
    const a = oanquan.apply(s, 0, { cell: 1, dir: 1 }, R)!
    expect(a.capStones[1]).toBe(-5)
    expect(a.scores[1]).toBe(-5)
    expect(a.spread!.debt).toBe(true)
    expect(totals(a)).toEqual(totals(s))
    expect(legalMoves(a, 1).length).toBe(10)
  })
})

describe('hết ván', () => {
  it('ăn ô quan cuối cùng thì kết thúc, quân còn lại về chủ cạnh', () => {
    // quan 0 đã hết, ô 6 còn quan; ô 7 có quân nên chuỗi ăn dừng sau ô 6
    const s = custom([0, 1], [0, 0, 0, 1, 0, 0, 0, 1, 2, 0, 3, 0], [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0])
    // ô 3 đi +1 → rải 4; ô 5 trống, ô 6 có quan → ăn quan
    const a = oanquan.apply(s, 0, { cell: 3, dir: 1 }, R)!
    expect(a.over).toBe(true)
    expect(oanquan.turn(a)).toBe(-1)
    expect(a.capQuan[0]).toBe(1)
    expect(a.capStones[0]).toBe(1) // ô 4 thu về
    expect(a.capStones[1]).toBe(6)
    expect(oanquan.result(a)).toEqual([0, 1])
    expect(a.log.at(-1)).toContain('Cam thắng với 11 điểm')
  })
  it('4p: hết khi cả 4 góc trống; cạnh không chủ giữ nguyên', () => {
    const st = Array(24).fill(0)
    st[1] = 1; st[14] = 3; st[20] = 2
    const q = Array(24).fill(0)
    q[6] = 1
    const s = custom([0, 1, 3], st, q)
    // ô 3 (1 sỏi) đi +1 → rải ô 4; ô 5 trống, góc 6 có quan → ăn
    s.stones[1] = 0; s.stones[3] = 1
    const a = oanquan.apply(s, 0, { cell: 3, dir: 1 }, R)!
    expect(a.last!.captures).toEqual([6])
    expect(a.over).toBe(true)
    expect(a.stones[14]).toBe(3) // cạnh 2 không có chủ
    expect(a.capStones[3]).toBe(2)
    expect(totals(a)).toEqual(totals(s))
  })
})

describe('4 cạnh', () => {
  it('rải vòng qua góc và lượt đi theo chiều kim đồng hồ', () => {
    const s = oanquan.newState([0, 1, 2, 3], R)
    const a = oanquan.apply(s, 0, { cell: 5, dir: 1 }, R)!
    expect(a.last!.path.slice(0, 6)).toEqual([5, 6, 7, 8, 9, 10])
    expect(a.turn).toBe(1)
    const s3 = oanquan.newState([0, 1, 3], R)
    const b = oanquan.apply({ ...s3, turn: 1 }, 1, { cell: 7, dir: 1 }, R)!
    expect(b.turn).toBe(3)
    const c = oanquan.apply(s3, 0, { cell: 1, dir: -1 }, R)!
    expect(c.last!.path.slice(0, 3)).toEqual([1, 0, 23])
  })
  it('traceMove cho khung cuối trùng với bàn sau khi đi', () => {
    const s = oanquan.newState([0, 1, 2, 3], R)
    const m: OQAction = { cell: 3, dir: -1 }
    const fr = traceMove(s, m)
    const a = oanquan.apply(s, 0, m, R)!
    expect(fr.at(-1)!.stones).toEqual(a.stones)
    expect(fr.at(-1)!.quan).toEqual(a.quan)
  })
})

describe('fuzz', () => {
  it('2.400 ván ngẫu nhiên/bot: bảo toàn quân, luôn kết thúc, bot hợp lệ, normalize đúng', () => {
    const configs: { seats: number[]; opts?: Record<string, unknown> }[] = [
      { seats: [0, 1] }, { seats: [1, 3] }, { seats: [0, 2], opts: { mode: '4p' } },
      { seats: [0, 1, 3] }, { seats: [1, 2, 3] }, { seats: [0, 1, 2, 3] },
    ]
    const rnd = rng(42)
    let games = 0, moves = 0, overs = 0
    for (let g = 0; g < 2400; g++) {
      const cfg = configs[g % configs.length]
      let s = oanquan.newState(cfg.seats, rnd, cfg.opts)
      const t0 = totals(s)
      const useBot = g % 2 === 0
      let n = 0
      while (oanquan.turn(s) >= 0) {
        const seat = oanquan.turn(s)
        const legal = legalMoves(s, seat)
        expect(legal.length).toBeGreaterThan(0)
        const a = useBot || rnd() < 0.3 ? oanquan.bot(s, seat, rnd) : legal[Math.floor(rnd() * legal.length)]
        const next = oanquan.apply(s, seat, a, rnd)
        expect(next).not.toBeNull()
        s = next!
        n++
        const t = totals(s)
        if (t.stones !== t0.stones || t.quan !== t0.quan) throw new Error(`conservation g=${g} n=${n}`)
        if (s.stones.some((v) => v < 0)) throw new Error('negative cell')
        if (n % 17 === 0 || s.over) {
          const back = oanquan.normalize(firebaseize(JSON.parse(JSON.stringify(s))))
          expect(back).toEqual(s)
        }
        if (n > MAX_MOVES + 1) throw new Error('no termination')
      }
      expect(oanquan.result(s)!.slice().sort()).toEqual(s.players.slice().sort())
      if (s.log.length > 30) throw new Error('log too long')
      games++; moves += n; overs += s.moves < MAX_MOVES ? 1 : 0
    }
    expect(games).toBe(2400)
    expect(moves).toBeGreaterThan(games)
    expect(overs).toBeGreaterThan(games * 0.5) // phần lớn ván kết thúc tự nhiên
  })
})

describe('bán nhà', () => {
  const on = { houses: 'on' }
  /** Kết thúc ván với điểm cho sẵn: a ăn quan cuối, bàn đã sạch */
  const endWith = (scores: number[], patch: Partial<OQMatch> = {}, seats = [0, 1]) => {
    const s = custom(seats, [0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0], on)
    // ghế 0 rải 1 viên vào ô 4 rồi ăn quan: cộng 11 điểm
    s.capStones = [scores[0] - 11, scores[1], 0, 0]
    s.match = { ...s.match!, ...patch }
    return oanquan.apply(s, 0, { cell: 3, dir: 1 }, R)!
  }
  const keepAt = (o: Record<number, number>) => Array.from({ length: 12 }, (_, i) => o[i] ?? -1)

  it('không bật thì vẫn chơi một ván như cũ', () => {
    expect(oanquan.newState([0, 1], R).match).toBeNull()
    expect(oanquan.newState([0, 1], R, { houses: 'off' }).match).toBeNull()
  })
  it('thiếu 10 bán 1, thiếu 20 bán 2, lẻ từ 5 thì cầm tạm 1', () => {
    const sales = (b: number) => endWith([70 - b, b]).match!.sales.map((x) => [x.seat, x.to, x.n, x.pawn])
    expect(sales(31)).toEqual([])
    expect(sales(30)).toEqual([[1, 0, 1, true]])
    expect(sales(26)).toEqual([[1, 0, 1, true]])
    expect(sales(25)).toEqual([[1, 0, 1, false]])
    expect(sales(20)).toEqual([[1, 0, 1, false], [1, 0, 1, true]])
    expect(sales(15)).toEqual([[1, 0, 2, false]])
    expect(sales(-4)).toEqual([[1, 0, 3, false]])
  })
  it('người thua tự chọn nhà, rồi vào ván sau với bàn đủ quân', () => {
    let s = endWith([50, 20])
    expect([s.over, s.turn, s.match!.phase]).toEqual([false, 1, 'sell'])
    expect(legalMoves(s, 1)).toEqual([])
    expect(oanquan.apply(s, 0, { sell: 7 }, R)).toBeNull()
    expect(oanquan.apply(s, 1, { sell: 1 }, R)).toBeNull()
    expect(oanquan.apply(s, 1, { next: true }, R)).toBeNull()
    s = oanquan.apply(s, 1, { sell: 8 }, R)!
    expect(s.match!.keep[8]).toBe(0)
    expect(oanquan.apply(s, 1, { sell: 8 }, R)).toBeNull() // đã bán rồi thì không cầm được nữa
    s = oanquan.apply(s, 1, { sell: 9 }, R)!
    expect(s.match!.pawn[9]).toBe(0)
    expect(s.match!.phase).toBe('ready')
    s = oanquan.apply(s, 0, { next: true }, R)!
    expect([s.match!.round, s.turn, s.last]).toEqual([2, 1, null])
    expect(totals(s)).toEqual({ stones: 50, quan: 2 })
    expect(isLegal(s, 1, { cell: 8, dir: 1 })).toBe(true) // chủ cũ vẫn bốc được
    expect(isLegal(s, 0, { cell: 8, dir: 1 })).toBe(false)
  })
  it('hết ván: quân trong nhà đã bán về chủ mới, nhà cầm chia đôi', () => {
    const s = custom([0, 1], [0, 0, 0, 1, 0, 0, 0, 4, 6, 5, 0, 0], [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0], on)
    s.match = { ...s.match!, keep: keepAt({ 8: 0 }), pawn: keepAt({ 9: 0 }) }
    const a = oanquan.apply(s, 0, { cell: 3, dir: 1 }, R)!
    expect(a.scores.slice(0, 2)).toEqual([11 + 6 + 2, 4 + 3])
    expect(a.match!.pawn.every((x) => x === -1)).toBe(true) // chỉ cầm một ván
  })
  it('hơn 10 điểm thì chuộc lại một nhà, chưa tới 10 thì không', () => {
    const lost = keepAt({ 1: 1, 2: 1 })
    expect(endWith([39, 31], { keep: lost }).match!.keep).toEqual(lost)
    const a = endWith([40, 30], { keep: lost }).match!
    expect(a.keep).toEqual(keepAt({ 2: 1 }))
    expect(a.sales.map((x) => x.pawn)).toEqual([true])
    // người thua thiếu 25: trả lại 2 nhà trước, còn lẻ 5 thì cầm
    const b = endWith([60, 10], { keep: lost }).match!
    expect(b.keep).toEqual(keepAt({}))
    expect(b.sales.map((x) => [x.n, x.pawn])).toEqual([[1, true]])
  })
  it('bán tới 3 nhà là thua hẳn; ván cuối không cầm nhà', () => {
    let s = endWith([50, 20], { keep: keepAt({ 7: 0, 8: 0 }), total: [0, 200, 0, 0] })
    expect(s.match!.sales).toEqual([{ seat: 1, to: 0, n: 1, pawn: false }])
    s = oanquan.apply(s, 1, { sell: 11 }, R)!
    expect(s.over).toBe(true)
    expect(oanquan.result(s)).toEqual([0, 1])
    const last = endWith([40, 30], { round: 5 })
    expect(last.over).toBe(true)
    expect(oanquan.result(last)).toEqual([0, 1])
  })
  it('1.200 trận bán nhà: mỗi ván đủ quân, máy luôn đi hợp lệ, normalize đúng', () => {
    const rnd = rng(7)
    for (let g = 0; g < 1200; g++) {
      const seats = [[0, 1], [1, 3], [0, 1, 3], [0, 1, 2, 3]][g % 4]
      let s = oanquan.newState(seats, rnd, on)
      const t0 = totals(s)
      let n = 0
      while (oanquan.turn(s) >= 0) {
        const next = oanquan.apply(s, s.turn, oanquan.bot(s, s.turn, rnd), rnd)
        expect(next).not.toBeNull()
        s = next!
        expect(totals(s)).toEqual(t0)
        if (n++ % 13 === 0 || s.match!.phase !== 'play') expect(oanquan.normalize(firebaseize(JSON.parse(JSON.stringify(s))))).toEqual(s)
        if (n > 5 * (MAX_MOVES + 20)) throw new Error('no termination')
      }
      expect(oanquan.result(s)!.slice().sort()).toEqual(seats)
      expect(s.match!.round).toBeLessThanOrEqual(5)
      expect(s.match!.sales).toEqual([])
    }
  })
})
