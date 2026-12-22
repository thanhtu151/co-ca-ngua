import { describe, expect, it } from 'vitest'
import {
  MAX_RATE, GRACE_MS, KeoCo, MAX_SEATS, PULL_MS, READY_MS, RESULT_MS, WIN_DIFF,
  advance, botPower, botWork, matchWinner, maxRounds, newPuller, newState, normalize, power, press, release, ropeLead, splitTeams, surgeAt, surges,
  type KCState,
} from '../src/games/keoco/logic'

function lcg(seed: number) {
  let x = seed
  return () => ((x = (x * 16807) % 2147483647) / 2147483647)
}

/** Công kéo sau `sec` giây khi nhấn `rate` lần/giây, mỗi lần giữ phím `duty` phần chu kỳ */
function mash(rate: number, sec = 10, duty = 0.4, one = false) {
  const p = newPuller()
  const dt = 1 / 120
  let n = 0
  for (let t = 0; t < sec; t += dt) {
    const c = t * rate
    if (Math.floor(c) >= n) {
      press(p, t * 1000, one || n % 2 ? 'L' : 'R')
      n = Math.floor(c) + 1
    }
    if (p.held && c % 1 > duty) release(p)
    advance(p, dt, 1)
  }
  return p
}
function holdFor(sec: number) {
  const p = newPuller()
  press(p, 0, 'L')
  for (let t = 0; t < sec; t += 1 / 120) advance(p, 1 / 120, 1)
  return p
}
const W = (o: Record<number, number>) => Array.from({ length: MAX_SEATS }, (_, i) => o[i] || 0)
const start = (seats: number[], o: Record<string, unknown> = {}) => newState(seats, lcg(5), { now: 1_000_000, ...o })
const end = (s: KCState, el: number, w: number[], out: number[] = []) => KeoCo.apply(s, s.players[0], { t: 'end', k: s.t0, now: s.t0 + el, w, out }, lcg(9))

describe('kéo co: lực nhấn', () => {
  it('nhấn giữ: có lực ngay nhưng mất dần', () => {
    const f = [0.2, 1, 2, 4].map((t) => power(holdFor(t)))
    expect(f[0]).toBeGreaterThan(0.35)
    for (let i = 1; i < f.length; i++) expect(f[i]).toBeLessThan(f[i - 1])
    expect(f[3]).toBeLessThan(0.12)
  })
  it('nhấn liên tục luôn hơn nhấn giữ, càng nhanh càng khoẻ', () => {
    const hold = holdFor(10).w
    const w = [3, 4, 6, 8].map((r) => mash(r).w)
    expect(w[0]).toBeGreaterThan(hold * 1.8)
    for (let i = 1; i < w.length; i++) expect(w[i]).toBeGreaterThan(w[i - 1])
  })
  it('thả tay thì sức bám hồi lại', () => {
    const p = holdFor(4)
    const g = p.grip
    release(p)
    for (let i = 0; i < 360; i++) advance(p, 1 / 120, 0)
    expect(p.grip).toBeGreaterThan(g + 0.5)
  })
  it('nhấn mãi một phím thì chỉ như nhấn giữ, thua xa luân phiên hai phím', () => {
    expect(mash(8, 10, 0.4, true).w).toBeLessThan(mash(8).w * 0.5)
    const p = newPuller()
    expect([press(p, 0, 'L'), press(p, 200, 'L'), press(p, 400, 'R')]).toEqual(['ok', 'same', 'ok'])
  })
  it('nhanh hơn mức tính thì không khoẻ thêm', () => {
    expect(mash(14).w).toBeLessThan(mash(MAX_RATE).w * 1.05)
    expect(mash(100).w).toBeLessThan(mash(MAX_RATE).w * 1.05)
    expect(power(mash(100))).toBeLessThanOrEqual(1)
  })
})

describe('kéo co: máy', () => {
  it('công tích luỹ khớp với tích phân lực', () => {
    for (const seed of [1, 77, 123456789]) {
      let w = 0
      for (let t = 0; t < PULL_MS; t += 5) w += botPower(seed, 3, t + 2.5) * 0.005
      expect(botWork(seed, 3, PULL_MS)).toBeCloseTo(w, 1)
      expect(botWork(seed, 3, PULL_MS + 9999)).toBe(botWork(seed, 3, PULL_MS))
    }
  })
  it('người nhấn nhanh thắng được máy, nhấn chậm thì thua', () => {
    for (let seed = 1; seed < 40; seed++) {
      expect(botWork(seed, 1, 10_000)).toBeLessThan(mash(10).w * 1.2)
      expect(botWork(seed, 1, 10_000)).toBeGreaterThan(mash(2).w)
    }
  })
  it('nhịp Dô ta nằm gọn trong hiệp và không chồng nhau', () => {
    for (let seed = 1; seed < 200; seed++) {
      const s = surges(seed)
      expect(s[2] + 2000).toBeLessThan(PULL_MS)
      expect(s[1] - s[0]).toBeGreaterThan(2000)
      expect(surgeAt(seed, s[1] + 10)).toBe(true)
      expect(surgeAt(seed, 0)).toBe(false)
    }
  })
})

describe('kéo co: chia phe', () => {
  it('đội lệch nhau tối đa một người, đội nào cũng có người', () => {
    for (let mask = 0; mask < 256; mask++) {
      const ps = [...Array(8).keys()].filter((i) => mask & (1 << i))
      if (ps.length < 2) continue
      const t = splitTeams(ps)
      const a = ps.filter((p) => t[p] === 0).length
      expect(Math.abs(a - (ps.length - a))).toBeLessThanOrEqual(1)
      expect(a).toBeGreaterThan(0)
    }
    expect(splitTeams([0, 1, 2, 3, 4, 5]).slice(0, 6)).toEqual([0, 1, 0, 1, 0, 1])
  })
  it('đấu đơn: mỗi người một phe, quá 4 người thì chuyển sang đội', () => {
    expect(start([0, 2, 3], { mode: 'solo' }).side.slice(0, 4)).toEqual([0, -1, 1, 2])
    expect(start([0, 1, 2, 3, 4], { mode: 'solo' }).mode).toBe('team')
  })
  it('1 đấu 1 và đội lệch người đều so theo trung bình', () => {
    const s = start([0, 1, 2])
    expect(ropeLead(s, W({ 0: 5, 2: 5, 1: 5 })).lead).toBe(0)
    expect(ropeLead(s, W({ 0: 5, 2: 5, 1: 6 })).side).toBe(1)
  })
  it('đấu đơn 4 người: người khoẻ nhất được dây dù ngồi góc nào', () => {
    const s = start([0, 1, 2, 3], { mode: 'solo' })
    for (let best = 0; best < 4; best++) {
      const w = [9, 9, 9, 9, 0, 0, 0, 0]
      w[best] = 10
      expect(ropeLead(s, w)).toEqual({ side: best, lead: 1 / WIN_DIFF })
    }
    expect(ropeLead(s, W({ 0: 9, 1: 9 })).side).toBe(-1)
  })
})

describe('kéo co: hiệp và trận', () => {
  it('chưa qua vạch, chưa hết giờ thì không chốt được; sai mốc hiệp cũng không', () => {
    const s = start([0, 1])
    expect(end(s, 5000, W({ 0: 2, 1: 1 }))).toBeNull()
    expect(end(s, -100, W({ 0: 9 }))).toBeNull()
    expect(KeoCo.apply(s, 0, { t: 'end', k: s.t0 - 1, now: s.t0 + 9000, w: W({ 0: 9 }), out: [] }, lcg(1))).toBeNull()
    expect(KeoCo.apply(s, 5, { t: 'end', k: s.t0, now: s.t0 + 9000, w: W({ 0: 9 }), out: [] }, lcg(1))).toBeNull()
  })
  it('qua vạch thắng sớm; hết giờ thì ai lấn hơn thắng; bằng nhau thì hoà', () => {
    const s = start([0, 1])
    expect(end(s, 9000, W({ 0: 6, 1: 6 - WIN_DIFF }))).toMatchObject({ phase: 'result', wins: [1, 0, 0, 0] })
    expect(end(s, PULL_MS + GRACE_MS, W({ 0: 6, 1: 6.1 }))).toMatchObject({ phase: 'result', wins: [0, 1, 0, 0] })
    expect(end(s, PULL_MS + GRACE_MS, W({}))?.last.winner).toBe(-1)
  })
  it('công kéo gian lận bị chặn trần theo thời gian', () => {
    expect(end(start([0, 1]), 2000, W({ 0: 999 }))!.last.w[0]).toBeLessThanOrEqual(4)
  })
  it('ghế mất kết nối được bỏ khỏi trung bình đội ở hiệp sau, máy thì không', () => {
    const a = end(start([0, 1, 2, 3], { bots: [3] }), PULL_MS, W({ 0: 5 }), [2, 3])!
    expect(a.out).toEqual([2])
    const b = KeoCo.apply(a, 0, KeoCo.bot(a, 0, lcg(1)), lcg(2))!
    expect(b).toMatchObject({ phase: 'pull', round: 2, t0: a.t0 + RESULT_MS + READY_MS })
    expect(KeoCo.apply(a, 0, { t: 'tick', now: a.t0 + 100 }, lcg(2))).toBeNull()
    expect(ropeLead(b, W({ 0: 6, 1: 5, 3: 5 })).side).toBe(0)
  })
  it('chơi trọn trận mọi kiểu, trạng thái đi qua Firebase không đổi', () => {
    const rnd = lcg(42)
    for (const mode of ['team', 'solo'])
      for (let n = 2; n <= (mode === 'solo' ? 4 : 8); n++)
        for (const need of [1, 2, 3])
          for (let k = 0; k < 8; k++) {
            let s = start([...Array(n).keys()], { mode, need, bots: k % 2 ? [1] : [] })
            let guard = 0
            while (!KeoCo.result(s) && guard++ < 40) {
              const w = W(Object.fromEntries(s.players.map((p) => [p, k === 0 ? 0 : rnd() * 25])))
              const next = s.phase === 'pull' ? end(s, PULL_MS + GRACE_MS, w)! : KeoCo.apply(s, 0, KeoCo.bot(s, 0, rnd), rnd)!
              // Firebase bỏ mảng rỗng và biến mảng thành object
              const raw = JSON.parse(JSON.stringify(next), (_, v) => (Array.isArray(v) ? (v.length ? { ...v } : undefined) : v))
              s = normalize(raw)
              expect(s).toEqual(next)
              expect(s.round).toBeLessThanOrEqual(maxRounds(s))
            }
            const r = KeoCo.result(s)!
            expect([...r].sort()).toEqual([...s.players])
            if (matchWinner(s) >= 0) expect(s.side[r[0]]).toBe(matchWinner(s))
          }
  })
})
