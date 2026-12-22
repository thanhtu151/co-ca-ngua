import { describe, expect, it } from 'vitest'
import {
  BaoBo, FINISH, HOP, LAST_MS, GRACE_MS, MAX_MS, MUD, OVER, READY_MS, REACH_MAX, RESULT_MS, SLIP, TOPPLE, TRACK,
  bananas, botRun, charge, chargeMs, closeAt, comboNow, dropSpot, finishMs, hazards, landAt, makeTrack, newRunner, normalizeMsg, outcome, overheld,
  passable, poseAt, press, readyAt, release, restX, throwTarget, type BBState, type Peel, type Track,
} from '../src/games/baobo/logic'

const flat: Track = { mud: [], baskets: [] }
const seeds = Array.from({ length: 300 }, (_, i) => i * 7919 + 1)

/** Người chơi tự động: giữ tới mức p rồi thả, nghỉ gap ms sau mỗi lần chạm đất */
function play(track: Track, pick: (x: number) => number, gap: number, peels: Peel[] = []) {
  const r = newRunner(0)
  let presses = 0
  while (r.m.o !== FINISH && r.m.t < 200_000) {
    const at = r.ready + gap
    press(r, at)
    presses++
    release(r, at + pick(restX(track, r.m)) * chargeMs(comboNow(r)), track, peels)
  }
  return { ms: finishMs(r.m), presses }
}

describe('nhảy bao bố: một cú nhảy', () => {
  it('giữ lâu hơn thì nhảy xa hơn, giữ quá tay thì ngã', () => {
    const go = (hold: number) => {
      const r = newRunner(0)
      press(r, 100)
      return release(r, 100 + hold, flat, [])!
    }
    expect(go(200).d).toBeLessThan(go(500).d)
    expect(go(chargeMs(0)).d).toBe(REACH_MAX)
    expect(go(chargeMs(0) * OVER + 5)).toMatchObject({ d: 0, o: TOPPLE })
    const r = newRunner(0)
    press(r, 0)
    expect(overheld(r, chargeMs(0), flat, [])).toBeNull()
    expect(overheld(r, chargeMs(0) * OVER + 1, flat, [])?.o).toBe(TOPPLE)
    expect(charge(r, 5000)).toBe(-1)
  })

  it('nhấn trước giờ xuất phát thì chỉ lấy đà từ lúc xuất phát', () => {
    const r = newRunner(0)
    press(r, -900)
    expect(charge(r, -100)).toBe(-1)
    expect(charge(r, 360)).toBeCloseTo(0.5)
  })

  it('nhấn sát lúc chạm đất thì cộng nhịp và lấy đà nhanh hơn, trễ thì mất nhịp', () => {
    const r = newRunner(0)
    press(r, 0)
    release(r, 500, flat, [])
    press(r, r.ready - 100)
    expect(comboNow(r)).toBe(1)
    release(r, r.ready + 400, flat, [])
    press(r, r.ready + 100)
    expect(comboNow(r)).toBe(2)
    release(r, r.ready + 500, flat, [])
    press(r, r.ready + 400)
    expect(comboNow(r)).toBe(0)
    expect(chargeMs(5)).toBeLessThan(chargeMs(0))
  })

  it('sa bùn thì bò sang bờ bên kia, đạp vỏ chuối thì ngã, vùng dậy được sớm hơn', () => {
    const t: Track = { mud: [[2, 3]], baskets: [6] }
    expect(outcome(t, [], 0, 2.5)).toBe(MUD)
    expect(outcome(t, [], 0, 3.1)).toBe(HOP)
    expect(outcome(t, [{ o: 0, x: 4, t: 0 }], 2, 2.1)).toBe(SLIP)
    const m = { k: 0, n: 1, t: 0, x: 0, d: 2.5, o: MUD, c: 0, i: 0 }
    expect(restX(t, m)).toBeGreaterThan(3)
    expect(poseAt(t, m, landAt(m) + 10).st).toBe('mud')
    expect(poseAt(t, m, readyAt(m) + 1)).toMatchObject({ st: 'stand', x: restX(t, m) })
    expect(poseAt(t, newRunner(0).m, -2000).st).toBe('stand')
    const r = newRunner(0)
    press(r, 0)
    overheld(r, 2000, flat, [])
    const full = r.ready
    for (let i = 0; i < 9; i++) expect(press(r, r.m.t + 50 + i * 20)).toBe('wriggle')
    expect(r.ready).toBeLessThan(full)
    expect(r.ready - r.m.t).toBeGreaterThanOrEqual(650)
  })

  it('đáp trúng giỏ quà thì có vỏ chuối', () => {
    const t: Track = { mud: [], baskets: [2] }
    const r = newRunner(0)
    press(r, 0)
    release(r, ((2 - 0.5) / 2.7) * chargeMs(0), t, [])
    expect(bananas(r.m)).toBe(1)
  })

  it('đập phím liên tục chậm hơn hẳn nhảy đúng đà, và cả chặng chỉ cần vài chục lần nhấn', () => {
    const mash = play(flat, () => 0.08, 50)
    const good = play(flat, () => 0.95, 120)
    expect(good.ms).toBeLessThan(mash.ms * 0.65)
    expect(good.presses).toBeLessThan(30)
    expect(good.ms).toBeGreaterThan(18_000)
  })
})

describe('nhảy bao bố: đường đua và máy', () => {
  it('đường nào cũng nhảy qua được, kể cả khi bị ném vỏ chuối', () => {
    for (const seed of seeds) {
      const t = makeTrack(seed)
      expect(passable(hazards(t, []))).toBe(true)
      expect(t.mud.length).toBeGreaterThan(6)
      expect(t.baskets.length).toBeGreaterThan(1)
      const lane: Peel[] = []
      for (let x = 0; x < TRACK; x += 3) {
        const c = dropSpot(t, lane, x)
        if (c === null) continue
        expect(c - x).toBeGreaterThan(2)
        lane.push({ o: 0, x: c, t: 0 })
      }
      expect(passable(hazards(t, lane))).toBe(true)
    }
  })

  it('máy về đích trong thời gian hợp lý, giống nhau trên mọi máy', () => {
    const times = seeds.flatMap((seed) => [0, 3, 7].map((seat) => {
      const run = botRun(seed, seat, makeTrack(seed), [])
      expect(run).toEqual(botRun(seed, seat, makeTrack(seed), []))
      expect(run[run.length - 1].o).toBe(FINISH)
      for (let i = 1; i < run.length; i++) expect(run[i].t).toBeGreaterThanOrEqual(readyAt(run[i - 1]))
      return finishMs(run[run.length - 1])
    })).sort((a, b) => a - b)
    console.log('máy về đích (giây): nhanh nhất, giữa, chậm nhất', times[0] / 1000, times[times.length >> 1] / 1000, times[times.length - 1] / 1000)
    expect(times[0]).toBeGreaterThan(22_000)
    expect(times[times.length >> 1]).toBeLessThan(42_000)
    expect(times[times.length - 1]).toBeLessThan(MAX_MS)
  })

  it('vỏ chuối tới trễ không làm đổi các cú nhảy đã xong của máy', () => {
    for (const seed of seeds.slice(0, 60)) {
      const t = makeTrack(seed)
      const a = botRun(seed, 2, t, [])
      const b = botRun(seed, 2, t, [{ o: 2, x: 30, t: 9000 }])
      const n = a.filter((m) => m.t <= 9000).length
      expect(b.slice(0, n - 1)).toEqual(a.slice(0, n - 1))
    }
  })

  it('ném người ngay phía trước, dẫn đầu thì ném người bám sát', () => {
    const xs = new Map([[0, 10], [1, 14], [2, 20], [3, 8]])
    expect(throwTarget(0, xs)).toBe(1)
    expect(throwTarget(2, xs)).toBe(1)
    expect(throwTarget(0, new Map([[0, 10], [1, TRACK + 1]]))).toBe(-1)
  })
})

describe('nhảy bao bố: trận đấu', () => {
  const rnd = () => 0.4
  const start = (o: object = {}) => BaoBo.newState([0, 1, 2], rnd, { now: 1000, bots: [2], rounds: 3, ...o })
  const end = (s: BBState, el: number, f: number[], out: number[] = [], x = [0, 0, 0]) => BaoBo.apply(s, 0, { t: 'end', k: s.t0, now: s.t0 + el, f, x, out }, rnd)

  it('đủ người thật về đích thì chốt, máy tính theo giờ sẽ về', () => {
    const s = start()
    expect(s.t0).toBe(1000 + READY_MS)
    expect(end(s, 30_500, [30_000, 0, 40_000])).toBeNull()
    expect(end(s, 33_000, [30_000, 32_000, 40_000])).toBeNull() // chưa hết thời gian chờ
    const n = end(s, 32_000 + GRACE_MS, [30_000, 32_000, 40_000])!
    expect(n.last.rank).toEqual([0, 1, 2])
    expect(n.pts.slice(0, 3)).toEqual([3, 2, 1])
    expect(BaoBo.apply(n, 0, { t: 'end', k: s.t0, now: s.t0 + 99_000, f: [], x: [], out: [] }, rnd)).toBeNull()
  })

  it('người chưa về bị chốt sau người đầu tiên, xếp theo quãng đường, không có điểm', () => {
    const s = start()
    expect(closeAt(s, [30_000, 0, 0], [])).toBe(30_000 + LAST_MS + GRACE_MS)
    const n = end(s, 30_000 + LAST_MS + GRACE_MS, [30_000, 0, 0], [], [61, 20, 45])!
    expect(n.last.rank).toEqual([0, 2, 1])
    expect(n.pts.slice(0, 3)).toEqual([3, 0, 0])
    expect(end(s, 31_600, [30_000, 0, 0], [1])).not.toBeNull() // người mất kết nối thì không phải chờ
    expect(end(s, MAX_MS - 1, [0, 0, 0])).toBeNull()
    expect(end(s, MAX_MS, [0, 0, 0])).not.toBeNull()
  })

  it('chơi đủ số chặng thì xong trận, dữ liệu qua Firebase vẫn nguyên', () => {
    let s = start()
    for (let i = 1; i <= 3; i++) {
      s = BaoBo.normalize(JSON.parse(JSON.stringify(s)))
      s = end(s, 40_000, [31_000, 30_000, 35_000])!
      if (i < 3) {
        expect(BaoBo.apply(s, 0, { t: 'tick', now: s.t0 + RESULT_MS - 1 }, rnd)).toBeNull()
        s = BaoBo.apply(s, 0, BaoBo.bot(s, 0, rnd), rnd)!
        expect(s.round).toBe(i + 1)
      }
    }
    expect(BaoBo.result(s)).toEqual([1, 0, 2])
    expect(BaoBo.turn(s)).toBe(-1)
    expect(BaoBo.normalize(JSON.parse(JSON.stringify(s)))).toEqual(s)
    expect(BaoBo.normalize(null).players).toEqual([])
    expect(normalizeMsg({ k: 1, x: 2, p: { 1: { o: 2, x: 3, t: 4 } } })?.p).toEqual([{ o: 2, x: 3, t: 4 }])
    expect(normalizeMsg('x')).toBeNull()
  })
})
