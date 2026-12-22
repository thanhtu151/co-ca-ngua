import { describe, expect, it } from 'vitest'
import {
  ARROWS, BanCung, DUEL_STAKE, HEN_MAX, HEN_MS, READY_MS, SHOOT_MS, SHOW_MS, SPLIT_BONUS, STAGES, TOY_MS,
  apply, bot, deadline, henOn, impact, newState, normalize, perfectAim, result, ringOf, stageOf, standings, sway, windAt,
  type BNState,
} from '../src/games/bancung/logic'

const T = 1_700_000_000_000
const rng = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}
/** Firebase làm mất mảng rỗng và biến mảng thành object */
const wire = (x: unknown): unknown => {
  if (Array.isArray(x)) return x.length ? Object.fromEntries(x.flatMap((v, i) => (wire(v) === undefined ? [] : [[i, wire(v)]]))) : undefined
  if (x && typeof x === 'object') {
    const e = Object.entries(x).flatMap(([k, v]) => (wire(v) === undefined ? [] : [[k, wire(v)] as const]))
    return e.length ? Object.fromEntries(e) : undefined
  }
  return x
}
const start = (players = [0, 1], o = {}) => newState(players, rng(7), { now: T, rounds: 3, ...o })
const shoot = (s: BNState, seat: number, e: number, dx = 0, dy = 0, p = 1) => {
  const a = perfectAim(stageOf(s), s.seed, e)
  return apply(s, seat, { t: 'shoot', k: s.t0, n: s.shots[seat].length, e, x: a.x + dx, y: a.y + dy, p }, Math.random)
}

describe('bắn cung', () => {
  it('ngắm đúng thì trúng tâm ở mọi vòng, bia chạy và có gió cũng vậy', () => {
    for (const st of Object.values(STAGES))
      for (const e of [0, 3333, 12000, SHOOT_MS]) {
        const a = perfectAim(st, 99, e)
        const h = impact(st, 99, e, a.x, a.y, 1)
        expect(ringOf(h.x, h.y)).toBe(10)
      }
  })
  it('vòng điểm: tâm 10, mép 1, ngoài bia 0', () => {
    expect([0, 0.09, 0.15, 0.55, 0.99, 1, 3].map((d) => ringOf(d, 0))).toEqual([10, 10, 9, 5, 1, 0, 0])
  })
  it('gió đẩy tên, kéo non tay thì tên rơi thấp', () => {
    const w = windAt(STAGES.far, 5, 1000)
    expect(Math.abs(w)).toBeGreaterThan(2)
    expect(Math.sign(impact(STAGES.far, 5, 1000, 0, 0, 1).x)).toBe(Math.sign(w))
    expect(impact(STAGES.calm, 5, 1000, 0, 0, 0.5).y).toBeGreaterThan(0.9)
  })
  it('tay vững nhất sau khi kéo đủ, giữ lâu thì rung, có gà thì rung hơn', () => {
    const amp = (from: number, hen = false) => Math.max(...Array.from({ length: 60 }, (_, i) => Math.hypot(...Object.values(sway(from + i * 20, 1, hen)))))
    expect(amp(1000)).toBeLessThan(0.1)
    expect(amp(5000)).toBeGreaterThan(amp(1000) * 2)
    expect(amp(1000, true)).toBeGreaterThan(amp(1000) * 2)
  })
  it('chỉ nhận phát hợp lệ', () => {
    const s = start()
    const ok = { t: 'shoot' as const, k: s.t0, n: 0, e: 2000, x: 0, y: 0, p: 1 }
    expect(apply(s, 0, ok, Math.random)).toBeTruthy()
    for (const bad of [{ k: 1 }, { n: 1 }, { e: -5 }, { e: SHOOT_MS + 1 }, { x: NaN }]) expect(apply(s, 0, { ...ok, ...bad }, Math.random)).toBeNull()
    expect(apply(s, 5, ok, Math.random)).toBeNull()
    const s1 = shoot(s, 0, 2000)!
    expect(apply(s1, 0, ok, Math.random)).toBeNull() // gửi lại cùng một phát
    expect(shoot(s1, 0, 2100)).toBeNull() // chưa kịp lắp tên
    expect(s.shots[0]).toHaveLength(0) // không sửa trạng thái cũ
  })
  it('chẻ tên người khác được thưởng, tên của chính mình thì không', () => {
    let s = shoot(start(), 0, 2000)!
    s = shoot(s, 0, 4000)!
    expect(s.shots[0][1].c).toBe(0)
    s = shoot(s, 1, 5000)!
    expect(s.shots[1][0].c).toBe(1)
    expect(s.total[1]).toBe(10 + SPLIT_BONUS)
  })
  it('gà: bắn 9 trở lên mới có, thả một lần, không thả cho mình hay người đã bắn xong', () => {
    let s = shoot(start(), 0, 1000, 5)!
    expect(s.stock[0]).toBe(0)
    s = shoot(s, 0, 2000)!
    expect(s.stock[0]).toBe(1)
    const h = { t: 'hen' as const, k: s.t0, to: 1, e: 3000 }
    expect(apply(s, 0, { ...h, to: 0 }, Math.random)).toBeNull()
    expect(apply(s, 1, { ...h, to: 0 }, Math.random)).toBeNull()
    const u = apply(s, 0, h, Math.random)!
    expect(u.stock[0]).toBe(0)
    expect(henOn(u, 1, 3000 + HEN_MS - 1)?.by).toBe(0)
    expect(henOn(u, 1, 3000 + HEN_MS)).toBeNull()
    expect(apply(u, 0, h, Math.random)).toBeNull()
    for (const e of [4000, 5000, 6000]) s = shoot(s, 1, e)!
    expect(s.stock[1]).toBe(HEN_MAX)
    expect(shoot(s, 0, 7000, 5)!.stock[0]).toBe(HEN_MAX) // bắn xong cả ba mũi cũng được gà
    expect(apply(s, 0, { ...h, e: 7000 }, Math.random)).toBeNull()
  })
  it('đuổi gà nhanh thì gà bay ngược về người thả, chậm thì chỉ đuổi được', () => {
    const s = apply(shoot(start(), 0, 2000)!, 0, { t: 'hen', k: 0, to: 1, e: 3000 }, Math.random)
    expect(s).toBeNull() // sai mã vòng
    const s1 = shoot(start(), 0, 2000)!
    const s2 = apply(s1, 0, { t: 'hen', k: s1.t0, to: 1, e: 3000 }, Math.random)!
    expect(apply(s2, 0, { t: 'shoo', k: s2.t0, e: 3500 }, Math.random)).toBeNull()
    const quick = apply(s2, 1, { t: 'shoo', k: s2.t0, e: 3800 }, Math.random)!
    expect(henOn(quick, 1, 3900)).toBeNull()
    expect(henOn(quick, 0, 3900)).toMatchObject({ by: 1, n: 1 })
    const again = apply(quick, 0, { t: 'shoo', k: s2.t0, e: 4600 }, Math.random)!
    expect(henOn(again, 1, 4700)).toMatchObject({ by: 0, n: 2 })
    const slow = apply(s2, 1, { t: 'shoo', k: s2.t0, e: 6000 }, Math.random)!
    expect([henOn(slow, 0, 6100), henOn(slow, 1, 6100)]).toEqual([null, null])
  })
  it('thách đấu: phải nhận kèo mới tính, người thua đưa điểm cho người thắng', () => {
    const go = (s: BNState, off: number[]) => {
      for (let i = 0; i < ARROWS; i++) for (const p of s.players) s = shoot(s, p, 3000 + i * 1000 + p * 100, off[p])!
      return s
    }
    let s = go(start([0, 1, 2]), [0, 0.5, 0.2])
    expect(apply(start(), 0, { t: 'dare', to: 1 }, Math.random)).toBeNull() // chỉ lúc xem bảng điểm
    s = apply(s, 0, { t: 'dare', to: 1 }, Math.random)!
    expect(apply(s, 0, { t: 'dare', to: 2 }, Math.random)).toBeNull()
    s = apply(s, 2, { t: 'dare', to: 1 }, Math.random)!
    expect(apply(s, 2, { t: 'reply', a: 0, ok: true, now: s.end }, Math.random)).toBeNull()
    const none = apply(apply(s, 1, { t: 'reply', a: 0, ok: false, now: s.end }, Math.random)!, 1, { t: 'reply', a: 2, ok: false, now: s.end }, Math.random)!
    expect(none.next).toEqual([])
    const next = apply(s, 0, { t: 'tick', now: deadline(s) }, Math.random)!
    expect(apply(next, 1, { t: 'reply', a: 0, ok: true, now: next.t0 }, Math.random)).toBeNull() // hết giờ nhận
    const yes = apply(next, 1, { t: 'reply', a: 0, ok: true, now: next.t0 - 1 }, Math.random)!
    expect(yes.duels).toHaveLength(1) // lời thách của người thứ ba bị bỏ
    const off = [0, 0.6, 0.2]
    const plain = go({ ...next, duels: [] }, off)
    const end = go(yes, off)
    expect(end.duels[0]).toMatchObject({ w: 0, d: DUEL_STAKE })
    expect(end.total.map((x, i) => x - plain.total[i]).slice(0, 3)).toEqual([DUEL_STAKE, -DUEL_STAKE, 0])
  })
  it('ném đồ trêu nhau: không đổi điểm, không ném dồn được', () => {
    const s = start()
    const t = { t: 'toy' as const, to: 1, i: 0, now: T }
    const a = apply(s, 0, t, Math.random)!
    expect(a.total).toEqual(s.total)
    expect(apply(a, 0, { ...t, now: T + TOY_MS - 1 }, Math.random)).toBeNull()
    expect(apply(a, 0, { ...t, now: T + TOY_MS }, Math.random)!.fx).toHaveLength(2)
    for (const bad of [{ to: 0 }, { to: 5 }, { i: 9 }]) expect(apply(s, 0, { ...t, ...bad }, Math.random)).toBeNull()
  })
  it('cả phòng bắn xong thì chốt vòng ngay, có người bỏ dở thì chờ hết giờ', () => {
    let s = start()
    for (let i = 0; i < ARROWS; i++) for (const p of [0, 1]) s = shoot(s, p, 9000 - p * 3000 + i * 1000)!
    expect(s.phase).toBe('show')
    expect(s.end).toBe(s.t0 + 11000 + stageOf(s).flight) // theo phát buông muộn nhất
    expect(apply(s, 0, { t: 'tick', now: s.end + SHOW_MS - 1 }, Math.random)).toBeNull()
    s = apply(s, 0, { t: 'tick', now: s.end + SHOW_MS }, Math.random)!
    expect([s.phase, s.round, s.shots.flat().length]).toEqual(['shoot', 2, 0])
    expect(apply(s, 0, { t: 'tick', now: s.t0 + SHOOT_MS }, Math.random)).toBeNull()
    expect(apply(s, 0, { t: 'tick', now: deadline(s) }, Math.random)!.phase).toBe('show')
  })
  it('máy tự chơi hết trận, đi qua Firebase không đổi trạng thái, điểm vừa sức người', () => {
    const avg: number[] = []
    for (let g = 0; g < 30; g++) {
      const r = rng(g + 1)
      const bots = [0, 2, 3, 7]
      let s = newState(bots, r, { now: T, rounds: 7, bots })
      let now = T + READY_MS
      let arrows = 0
      while (!result(s)) {
        now += 350
        expect(now).toBeLessThan(T + 10 * 60_000)
        for (const b of bots) {
          const a = bot(s, b, r, now)
          if (a.t === 'tick') continue
          const n = apply(s, b, a, r)
          expect(n).toBeTruthy()
          s = n!
          if (a.t === 'shoot') arrows++
        }
        const t = apply(s, 0, { t: 'tick', now }, r)
        if (t) s = t
        expect(normalize(wire(s))).toEqual(s)
      }
      expect(arrows).toBe(7 * bots.length * ARROWS)
      expect(result(s)).toEqual(standings(s))
      avg.push(...bots.map((b) => s.total[b] / (8 * ARROWS)))
    }
    const mean = avg.reduce((a, b) => a + b, 0) / avg.length
    console.log('điểm trung bình mỗi mũi của máy', mean.toFixed(2))
    expect(mean).toBeGreaterThan(4)
    expect(mean).toBeLessThan(7.5)
  })
  it('GameDef: 2 đến 8 người', () => {
    expect([BanCung.minPlayers, BanCung.maxPlayers]).toEqual([2, 8])
  })
})
