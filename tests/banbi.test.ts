import { describe, expect, it } from 'vitest'
import { AIM_MS, AWAY_MS, BanBi, HIT, MAX_ROCKS, MISS, POWER_MAX, rockFits, MAX_CHAIN, SEATS, deadline, freeX, ringSize, winners, type BBiState } from '../src/games/banbi/logic'
import { CAT, H, LINE, RING, SHOOTER_R, STEEL, Sim, VALUE, VMAX, W, firstHit, inRing, makeBalls, radiusOf, shooterId } from '../src/games/banbi/sim'

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
/** Đi qua Firebase: bỏ mảng rỗng, mảng thành object, bỏ null */
function wire(x: unknown): unknown {
  if (x === null) return undefined
  if (Array.isArray(x)) return x.length ? Object.fromEntries(x.map((v, i) => [i, wire(v)])) : undefined
  if (typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, wire(v)]).filter(([, v]) => v !== undefined))
  return x
}
const fresh = (n = 2, turns = 4) => BanBi.newState(Array.from({ length: n }, (_, i) => i), () => 0, { now: 0, turns })
/** Sân tự xếp: ring là các viên, me/foe là chỗ bi cái */
const scene = (ring: number[], me: number[], foe: number[] = [-1, -1], over: Partial<BBiState> = {}): BBiState => {
  const s = fresh()
  return { ...s, ring, sh: [...me, ...foe, ...Array(SEATS * 2 - 4).fill(-1)], ...over }
}
const shoot = (s: BBiState, vx: number, vy: number, x?: number) => BanBi.apply(s, s.cur, { t: 'shoot', vx, vy, x, now: s.t0 }, rng(3))!

describe('bắn bi: vật lý', () => {
  it('cùng một cú bắn thì mọi lần tính ra y hệt nhau', () => {
    const s = fresh(6)
    const go = () => new Sim(makeBalls(s.ring, [50, LINE]), shooterId(0), 11, -120).run()
    expect(go().balls).toEqual(go().balls)
    expect(go().hits.length).toBeGreaterThan(3)
  })
  it('bi luôn nằm trong sân, không chồng lên nhau và luôn dừng', () => {
    const r = rng(8)
    for (let i = 0; i < 150; i++) {
      const s = BanBi.newState([0, 1, 2, 3, 4, 5], r, { now: 0 })
      const a = r() * Math.PI * 2
      const sim = new Sim(makeBalls(s.ring, [20 + r() * 60, LINE]), shooterId(0), Math.cos(a) * VMAX, Math.sin(a) * VMAX).run()
      expect(sim.step).toBeLessThan(6 * 120)
      for (const b of sim.balls) {
        expect(b.x >= b.r - 0.2 && b.x <= W - b.r + 0.2 && b.y >= b.r - 0.2 && b.y <= H - b.r + 0.2).toBe(true)
        for (const c of sim.balls) if (c !== b) expect(Math.hypot(b.x - c.x, b.y - c.y)).toBeGreaterThan(b.r + c.r - 0.3)
      }
    }
  })
  it('đường ngắm báo đúng viên sẽ chạm đầu tiên', () => {
    const balls = makeBalls([50, 42, 0, 50, 30, 1], [50, LINE])
    const see = firstHit(balls, shooterId(0), 0, -1, 200)
    expect(see.ball?.id).toBe(0)
    expect(see.d).toBeCloseTo(50 - SHOOTER_R - radiusOf(0))
    expect(firstHit(balls, shooterId(0), 1, 0, 40)).toEqual({ d: 40, ball: null })
    const sim = new Sim(balls, shooterId(0), 0, -120).run()
    expect([sim.hits[0].a, sim.hits[0].b]).toContain(0)
  })
})

describe('bắn bi: luật', () => {
  it('rải bi: đủ số viên, nằm gọn trong vòng, có mắt mèo và bi sắt', () => {
    for (let n = 2; n <= 6; n++)
      for (let seed = 0; seed < 40; seed++) {
        const s = BanBi.newState(Array.from({ length: n }, (_, i) => i), rng(seed), { now: 0 })
        const b = makeBalls(s.ring, [])
        const kinds = b.map((_, i) => s.ring[i * 3 + 2])
        expect(b.length).toBe(ringSize(n))
        expect([kinds.filter((k) => k === CAT).length, kinds.filter((k) => k === STEEL).length]).toEqual([1, 1])
        for (const x of b) {
          expect(Math.hypot(x.x - RING.x, x.y - RING.y)).toBeLessThan(RING.r - x.r)
          for (const y of b) if (x !== y) expect(Math.hypot(x.x - y.x, x.y - y.y)).toBeGreaterThan(x.r + y.r)
        }
      }
  })
  it('bắn văng bi khỏi vòng thì được điểm theo loại và bắn tiếp, tối đa 3 cú', () => {
    // viên sát mép vòng phía trên, một viên khác nằm yên ở xa
    const edge = (k: number) => [50, RING.y - 24, k, 40, 50, 0]
    for (const k of [0, CAT, STEEL]) {
      const s = scene(edge(k), [50, 24])
      const n = shoot(s, 0, -60)
      expect(n.last!.got).toEqual([k])
      expect(n.pts[0]).toBe(VALUE[k])
      expect([n.cur, n.chain, n.used[0]]).toEqual([0, 1, 0])
      expect(n.ring.length).toBe(3)
    }
    const last = shoot(scene(edge(0), [50, 24], [-1, -1], { chain: MAX_CHAIN - 1 }), 0, -60)
    expect([last.cur, last.chain, last.used[0]]).toEqual([1, 0, 1])
  })
  it('trượt thì hết lượt, bi cái nằm lại chỗ dừng', () => {
    const n = shoot(scene([50, 42, 0], [80, 92]), 30, 0)
    expect([n.cur, n.last!.got.length, n.last!.stuck]).toEqual([1, 0, false])
    expect(n.sh[0]).toBeGreaterThan(80)
  })
  it('mắc lại trong vòng tay trắng: trả 1 điểm, thêm 1 viên vào vòng, bi cái về tay', () => {
    const s = scene([50, 20, 0], [50, 75], [-1, -1], { pts: [2, 0, 0, 0, 0, 0] })
    const n = shoot(s, 0, -60)
    expect(n.last).toMatchObject({ stuck: true, paid: true })
    expect([n.pts[0], n.ring.length, n.sh[0]]).toEqual([1, 6, -1])
    const poor = shoot({ ...s, pts: [0, 0, 0, 0, 0, 0] }, 0, -60)
    expect(poor.last).toMatchObject({ stuck: true, paid: false })
    expect([poor.pts[0], poor.ring.length]).toEqual([0, 3])
  })
  it('chọi trúng bi cái người khác thì lấy 1 điểm, họ hết điểm thì thôi', () => {
    const s = scene([50, 42, 0], [20, 92], [40, 92], { pts: [0, 3, 0, 0, 0, 0] })
    const n = shoot(s, 70, 0)
    expect(n.last!.robbed).toEqual([1])
    expect(n.pts.slice(0, 2)).toEqual([1, 2])
    expect(n.cur).toBe(1) // chọi trúng không được bắn tiếp
    expect(shoot({ ...s, pts: [0, 0, 0, 0, 0, 0] }, 70, 0).pts.slice(0, 2)).toEqual([0, 0])
  })
  it('hết bi trong vòng thì rải mẻ mới, không đè lên bi cái', () => {
    const n = shoot(scene([50, 18, 0], [50, 24]), 0, -40)
    expect(n.last!.fresh).toBe(true)
    expect(n.ring.length / 3).toBeGreaterThan(8)
    const b = makeBalls(n.ring, n.sh)
    for (const x of b) for (const y of b) if (x !== y) expect(Math.hypot(x.x - y.x, x.y - y.y)).toBeGreaterThan(x.r + y.r)
  })
  it('đặt bi trên vạch không đè bi khác', () => {
    const s = scene([50, 42, 0], [-1, -1], [50, LINE])
    expect(Math.abs(freeX(s, 50) - 50)).toBeGreaterThanOrEqual(SHOOTER_R * 2)
    expect(freeX(s, 20)).toBe(20)
    expect(freeX(s, -400)).toBeGreaterThanOrEqual(10)
  })
  it('chặn bắn sớm, sai lượt, quá mạnh và số hỏng', () => {
    const s = fresh()
    const a = { t: 'shoot' as const, vx: 0, vy: -100, now: s.t0 }
    expect(BanBi.apply(s, 0, a, rng(1))).not.toBeNull()
    expect(BanBi.apply(s, 1, a, rng(1))).toBeNull()
    expect(BanBi.apply(s, 0, { ...a, now: s.t0 - 1 }, rng(1))).toBeNull()
    for (const bad of [{ vy: -VMAX - 5 }, { vy: 0 }, { vx: NaN }, { now: NaN }]) expect(BanBi.apply(s, 0, { ...a, ...bad }, rng(1))).toBeNull()
  })
  it('hết giờ thì máy bắn thay; người vắng mặt chỉ chờ ít giây', () => {
    const s = fresh()
    expect(deadline(s)).toBe(s.t0 + AIM_MS)
    expect(BanBi.apply(s, 0, { t: 'tick', now: s.until - 1 }, rng(1))).toBeNull()
    expect(BanBi.apply(s, 0, { t: 'tick', now: s.until }, rng(1))!.last!.seat).toBe(0)
    for (let i = 0; i < 20; i++) expect(BanBi.apply(s, 0, { t: 'tick', now: s.until }, rng(i))!.cur).toBe(1) // bắn thay chỉ một cú
    expect(BanBi.apply(s, 0, { t: 'tick', now: s.t0 + AWAY_MS - 1, away: true }, rng(1))).toBeNull()
    expect(BanBi.apply(s, 0, { t: 'tick', now: s.t0 + AWAY_MS, away: true }, rng(1))).not.toBeNull()
  })
  it('đoán: đúng thì thêm năng lượng, người đang bắn không được đoán, đoán rồi không đổi', () => {
    const s = { ...scene([50, 18, 0, 40, 50, 0], [50, 24]), order: [0, 1, 2] }
    let n = BanBi.apply(s, 1, { t: 'bet', v: HIT, n: s.seq }, rng(1))!
    n = BanBi.apply(n, 2, { t: 'bet', v: MISS, n: s.seq }, rng(1))!
    expect(BanBi.apply(n, 1, { t: 'bet', v: MISS, n: s.seq }, rng(1))).toBeNull()
    expect(BanBi.apply(n, 0, { t: 'bet', v: HIT, n: s.seq }, rng(1))).toBeNull()
    expect(BanBi.apply(n, 5, { t: 'bet', v: HIT, n: s.seq }, rng(1))).toBeNull()
    expect(BanBi.apply(s, 1, { t: 'bet', v: HIT, n: s.seq - 1 }, rng(1))).toBeNull()
    const o = shoot(n, 0, -60)
    expect(o.last!.right).toEqual([1])
    expect([o.power[1] - n.power[1], o.power[2] - n.power[2]]).toEqual([1, 0])
    expect(o.bets.every((b) => b === 0)).toBe(true)
  })
  it('thổi bụi và lau bụi: trả đúng năng lượng, bụi chỉ dính một cú', () => {
    const s = scene([50, 42, 0], [80, 92])
    const n = BanBi.apply(s, 1, { t: 'dust', n: s.seq }, rng(1))!
    expect([n.dust, n.power[1]]).toEqual([1, 0])
    expect(BanBi.apply(n, 1, { t: 'dust', n: s.seq }, rng(1))).toBeNull()
    expect(BanBi.apply(s, 0, { t: 'dust', n: s.seq }, rng(1))).toBeNull()
    expect(BanBi.apply(n, 1, { t: 'wipe', n: s.seq }, rng(1))).toBeNull()
    const w = BanBi.apply(n, 0, { t: 'wipe', n: s.seq }, rng(1))!
    expect([w.dust, w.power[0]]).toEqual([-1, 1])
    expect(shoot(n, 30, 0).dust).toBe(-1)
  })
  it('sỏi: chặn được bi, đứng yên, hết một vòng thì biến mất, không thả đè lên bi', () => {
    const s = scene([50, 42, 0], [20, 92], [-1, -1], { power: [0, 5, 0, 0, 0, 0] })
    const drop = (x: number, y: number, from = s) => BanBi.apply(from, 1, { t: 'rock', n: s.seq, x, y }, rng(1))
    for (const [x, y] of [[50, 42], [2, 40], [50, 95], [NaN, 5]]) expect(drop(x, y)).toBeNull()
    const n = drop(20, 70)!
    expect([n.power[1], n.rocks]).toEqual([2, [20, 70, 2]])
    expect(drop(80, 70, n)).toBeNull() // hết năng lượng
    const o = shoot(n, 0, -100)
    expect(o.sh[1]).toBeGreaterThan(72) // dội lại trước viên sỏi
    expect(o.rocks).toEqual([20, 70, 1])
    expect(shoot({ ...o, sh: s.sh }, 0, -20, 80).rocks).toEqual([])
    const full = { ...s, rocks: [20, 20, 2, 80, 20, 2, 80, 70, 2] }
    expect(full.rocks.length / 3).toBe(MAX_ROCKS)
    expect(drop(20, 60, full)).toBeNull()
    expect(rockFits(s, 20, 86)).toBe(false)
  })
  it('chơi trọn ván với máy, ai cũng đủ lượt, qua Firebase không đổi', () => {
    const total = Array(SEATS).fill(0)
    let pranks = 0
    for (let g = 0; g < 30; g++) {
      const r = rng(g + 100)
      const n = 2 + (g % 5)
      let s = BanBi.newState(Array.from({ length: n }, (_, i) => i), r, { now: 0, turns: 4 })
      let guard = 0
      while (s.phase !== 'over') {
        if (guard++ > 4 * 3 * n) throw new Error('ván không dứt')
        const ask = BanBi.bot as (s: BBiState, p: number, r: () => number, now: number) => Parameters<typeof BanBi.apply>[2]
        // người chờ đoán và phá trước, rồi tới cú bắn
        for (const p of s.order) {
          const a = ask(s, p, r, s.t0 + 1000)
          if (a.t === 'tick') continue
          const n = BanBi.apply(s, p, a, r)!
          expect(n, JSON.stringify(a)).not.toBeNull()
          expect(n.seq).toBe(s.seq)
          expect(BanBi.normalize(wire(n))).toEqual(n)
          if (a.t !== 'bet') pranks++
          s = n
        }
        let bot = ask(s, s.cur, r, s.t0 + 7000)
        while (bot.t !== 'shoot') bot = ask(s, s.cur, r, s.t0 + 7000)
        const next = BanBi.apply(s, s.cur, bot, r)!
        expect(next).not.toBeNull()
        expect(BanBi.normalize(wire(next))).toEqual(next)
        expect(next.power.every((p) => p >= 0 && p <= POWER_MAX)).toBe(true)
        expect(next.pts.every((p) => p >= 0 && Number.isInteger(p))).toBe(true)
        for (let i = 0; i < next.ring.length; i += 3) expect(inRing(next.ring[i], next.ring[i + 1])).toBe(true)
        s = next
      }
      expect(s.order.every((p) => s.used[p] === 4)).toBe(true)
      const rank = BanBi.result(s)!
      expect([...rank].sort()).toEqual([...s.order].sort())
      expect(winners(s)).toContain(rank[0])
      expect(BanBi.turn(s)).toBe(-1)
      s.pts.forEach((p, i) => (total[i] += p))
    }
    expect(total[0]).toBeGreaterThan(80)
    expect(pranks).toBeGreaterThan(10)
  })
})
