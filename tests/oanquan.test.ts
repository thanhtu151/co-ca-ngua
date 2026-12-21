import { describe, expect, it } from 'vitest'
import {
  MAX_MOVES, QUAN_VALUE, cellCount, isLegal, legalMoves, oanquan, traceMove, type OQAction, type OQState,
} from '../src/games/oanquan/engine'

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
