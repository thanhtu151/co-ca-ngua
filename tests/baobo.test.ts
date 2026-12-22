import { describe, expect, it } from 'vitest'
import {
  BaoBo, FINISH, HOP, LAST_MS, GRACE_MS, MAX_MS, MUD, OVER, READY_MS, REACH_MAX, RESULT_MS, SLIP, TOPPLE, TRACK,
  BANANA, CLASSIC, allKnow, knowsKey, FLING_MAX, PUNCH, ROCKET, ROPE, ROPED, ROPE_MS, SHIELD, THEMES, ammo, bounce, emoteAt, emoteMsg, itemAt, itemOf, onSpring, rocket, rocketD, roped, themeOf,
  botRun, charge, chargeMs, closeAt, comboNow, dropSpot, finishMs, hazards, landAt, makeTrack, newRunner, normalizeMsg, outcome, overheld,
  passable, poseAt, press, readyAt, release, restX, throwTarget, type BBState, type Peel, type Track,
} from '../src/games/baobo/logic'

const flat: Track = { mud: [], baskets: [], springs: [], traps: [] }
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
    const t: Track = { mud: [[2, 3]], baskets: [6], springs: [], traps: [] }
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
    const t: Track = { mud: [], baskets: [2], springs: [], traps: [] }
    const r = newRunner(0)
    press(r, 0)
    release(r, ((2 - 0.5) / 2.7) * chargeMs(0), t, [])
    expect(ammo(r.m)).toBe(1)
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
    for (const [j, seed] of seeds.entries()) {
      const t = makeTrack(seed, j % THEMES.length)
      expect(t.springs.length).toBeGreaterThan(0)
      expect(t.traps.length).toBeGreaterThan(0)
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
      const track = makeTrack(seed, seed % THEMES.length)
      const run = botRun(seed, seat, track, [])
      expect(run).toEqual(botRun(seed, seat, track, []))
      expect(run[run.length - 1].o).toBe(FINISH)
      for (let i = 1; i < run.length; i++) expect(run[i].t).toBeGreaterThanOrEqual(readyAt(run[i - 1]) - 1)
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

describe('nhảy bao bố: bẫy, lò xo và vật phẩm', () => {
  const t: Track = { mud: [[9, 10]], baskets: [], springs: [2], traps: [4] }
  const hop = (r: ReturnType<typeof newRunner>, track: Track, d: number, lane: Peel[] = []) => {
    const at = r.ready + 300
    press(r, at)
    return release(r, at + ((d - 0.5) / 2.7) * chargeMs(0), track, lane)!
  }

  it('đáp lò xo thì tự bay xa, không rơi vào bùn', () => {
    const r = newRunner(0)
    const m = hop(r, t, 2)
    expect(onSpring(t, m)).toBe(true)
    expect(bounce(r, landAt(m) - 5, t, [])).toBeNull()
    const f = bounce(r, landAt(m) + 30, t, [])!
    expect(f).toMatchObject({ n: 2, t: Math.round(landAt(m)), o: HOP })
    expect(f.d).toBeGreaterThan(REACH_MAX)
    expect(bounce(r, landAt(f) + 1, t, [])).toBeNull()
    const near: Track = { ...t, mud: [[6, 7.5]] }
    const q = newRunner(0)
    hop(q, near, 2)
    expect(bounce(q, 5000, near, [])!.o).toBe(HOP)
  })

  it('bẫy đấm thì lùi lại, bong bóng thì chắn được', () => {
    expect(outcome(t, [], 1.5, 2.5)).toBe(PUNCH)
    const m = { k: 0, n: 1, t: 0, x: 1.5, d: 2.5, o: PUNCH, c: 0, i: 0 }
    expect(restX(t, m)).toBeLessThan(2)
    expect(poseAt(t, m, landAt(m) + 100).st).toBe('down')
    const lane = [{ o: 0, x: 0, t: 0, w: SHIELD }]
    expect(outcome(t, lane, 1.5, 2.5, 900)).toBe(HOP)
    expect(outcome(t, lane, 1.5, 2.5, 60_000)).toBe(PUNCH)
    expect(outcome(t, [...lane, { o: 0, x: 6, t: 0 }], 4.6, 1.4, 900)).toBe(HOP)
  })

  it('dây kéo: đứng dưới đất thì bị lôi lùi, đang bay hoặc có bong bóng thì thoát', () => {
    const r = newRunner(0)
    const m = hop(r, flat, 3)
    hop(r, flat, 3)
    expect(roped(r, r.m.t + 50, [], flat)).toBeNull()
    expect(roped(r, r.ready + 50, [{ o: 0, x: 0, t: 0, w: SHIELD }], flat)).toBeNull()
    const h = roped(r, r.ready + 50, [], flat)!
    expect(h.o).toBe(ROPED)
    expect(restX(flat, h)).toBeCloseTo(m.x + 3, 1)
    expect(roped(r, h.t + 50, [], flat)).toBeNull() // đang ngã thì không dính tiếp
  })

  it('pháo bay xa hơn khi tụt lại, bay được qua vạch đích', () => {
    expect(rocketD(20)).toBeGreaterThan(rocketD(0))
    const r = newRunner(0)
    r.m = { ...r.m, n: 9, t: 20_000, x: 55, d: 2 }
    r.ready = landAt(r.m)
    const m = rocket(r, 21_000, flat, [], rocketD(0))
    expect(m).toMatchObject({ n: 10, t: 21_000, x: 57, o: FINISH, i: 1 }) // về đích có thêm một món
    expect(finishMs(m)).toBeGreaterThan(21_000)
    for (let s = 0; s < 40; s++) expect(itemOf(flat, s, 0, m)).toBeLessThanOrEqual(ROPE)
    const kinds = new Set(seeds.map((s) => itemAt(flat, s, 1, 0)))
    expect([...kinds].sort()).toEqual([BANANA, ROPE, ROCKET, SHIELD])
  })

  it('máy chịu tác động như người: dây kéo làm chậm, pháo làm nhanh, không đổi chuyện đã qua', () => {
    let hit = 0
    let sum = 0
    for (const [j, seed] of seeds.entries()) {
      const track = makeTrack(seed, j % THEMES.length)
      const plain = botRun(seed, 1, track, [])
      const rope = botRun(seed, 1, track, [{ o: 1, x: 0, t: 8000, w: ROPE }])
      const boost = botRun(seed, 1, track, [{ o: 1, x: 6, t: 8000, w: ROCKET }])
      const old = plain.filter((m) => m.t < 8000)
      for (const r of [rope, boost]) {
        expect(r.slice(0, old.length)).toEqual(old)
        for (let i = 1; i < r.length; i++) {
          expect(r[i].t).toBeGreaterThanOrEqual(readyAt(r[i - 1]) - 1)
          expect(r[i].d).toBeLessThanOrEqual(FLING_MAX)
          expect(r[i].x + r[i].d).toBeLessThanOrEqual((r[i].t / 1000) * 4.5 + 16) // khớp luật database
        }
        expect(r.at(-1)!.o).toBe(FINISH)
      }
      const h = rope.find((m) => m.o === ROPED)
      if (h) hit++, expect(h.t).toBe(8000 + ROPE_MS)
      sum += finishMs(plain.at(-1)!) - finishMs(boost.at(-1)!)
    }
    expect(hit).toBeGreaterThan(seeds.length * 0.3)
    expect(hit).toBeLessThan(seeds.length * 0.85)
    expect(sum / seeds.length).toBeGreaterThan(700)
  })

  it('luật cũ: chỉ bùn và vỏ chuối, đường và máy giữ nguyên như trang bản cũ', () => {
    let h = 0
    for (const seed of seeds.slice(0, 100)) {
      const track = makeTrack(seed, CLASSIC)
      expect([track.springs.length, track.traps.length]).toEqual([0, 0])
      expect(itemAt(track, seed, 1, 2)).toBe(BANANA)
      const run = botRun(seed, 3, track, [{ o: 3, x: 30, t: 9000 }])
      for (const c of JSON.stringify([track.mud, track.baskets, run])) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0
    }
    expect(h).toBe(661650291) // tính bằng mã của bản đang chạy trên web trước PR 35
  })

  it('chỉ chơi luật mới khi mọi người trong ván đều mở bản mới', () => {
    const seats = [{ id: 'alice' }, { id: 'bob' }, { id: 'bot1x', bot: true }, null]
    expect(allKnow(seats, { [knowsKey('alice')]: true })).toBe(false)
    expect(allKnow(seats, { [knowsKey('alice')]: true, [knowsKey('bob')]: true })).toBe(true)
    expect(knowsKey('x'.repeat(40)).length).toBeLessThanOrEqual(24) // luật database giới hạn tên tuỳ chọn
    const old = BaoBo.newState([0, 1], () => 0.4, { now: 1000 })
    expect(BaoBo.normalize(old).fx).toBeUndefined()
    const now = BaoBo.newState([0, 1], () => 0.4, { now: 1000, fx: true })
    expect(BaoBo.normalize(JSON.parse(JSON.stringify(now))).fx).toBe(1)
  })

  it('mỗi chặng một kiểu đường, cảm xúc tự tắt', () => {
    expect(new Set([1, 2, 3, 4, 5].map((n) => themeOf(n, 5))).size).toBe(5)
    expect(THEMES[themeOf(1, 1)].name).toBe('Hỗn chiến')
    expect(emoteAt(emoteMsg(2, 12_340), 12_500)).toBe('😡')
    expect(emoteAt(emoteMsg(2, 12_340), 15_000)).toBe('')
    expect(emoteAt(undefined, 100)).toBe('')
    expect(normalizeMsg({ k: 1, x: 2, e: 502, p: [{ o: 2, x: 3, t: 4, w: 1 }] })).toMatchObject({ e: 502, p: [{ w: 1 }] })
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
