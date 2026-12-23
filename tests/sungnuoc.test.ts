import { describe, expect, it } from 'vitest'
import { Brain } from '../src/games/sungnuoc/brain'
import { dist } from '../src/lib/motion'
import { BODY, H, MAPS, W } from '../src/games/sungnuoc/map'
import { SungNuoc, allKnow, knowsKey, matchOf, normalize, ranking, splitTeams, winTeam, winners, type SNState } from '../src/games/sungnuoc/logic'
import { Pilot, RANGE, Spray, assist, hiddenFrom, predict, spraying, type Ctx, type MoveMsg, type NewEv } from '../src/games/sungnuoc/sim'
import { DOWN_MS, ITEM_MS, SAFE_MS, SEATS, Sim, isUp, itemAt, type Ev, type Match } from '../src/games/sungnuoc/world'

function rng(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const solo = Array(SEATS).fill(-1) as number[]
const M: Match = { players: [0, 1, 2], team: solo, dur: 120_000, rid: 'rtest', map: MAPS[0] }
let n = 0
const ev = (s: number, t: number, e: Ev['e'], x: Partial<Ev> = {}): Ev => ({ id: 'e' + String(n++).padStart(6, '0'), s, t, k: 0, e, ...x })
const run = (evs: Ev[], t: number, m = M) => {
  const s = new Sim(m)
  s.setEvents(evs)
  return s.at(t)
}

describe.each(MAPS)('súng nước: bản đồ $name', (map) => {
  const { spawns, spots, bushes, jars, taps } = map
  it('chỗ xuất phát, chỗ đồ, bụi, lu nước đều đi tới được', () => {
    expect([spawns.length, spots.length]).toEqual([8, 8]) // luật máy chủ chỉ nhận số thứ tự 0..9
    for (const p of [...spawns, ...spots, ...bushes]) {
      expect(map.blocked(p.x, p.y, BODY - 0.01), JSON.stringify(p)).toBe(false)
      expect(map.pathLen(spawns[0], p)).toBeGreaterThanOrEqual(0)
    }
    // Xóm Nhỏ có sẵn một chỗ xuất phát trong bụi, giữ nguyên để khớp với trang bản cũ
    for (const p of map.id ? [...spawns, ...spots] : spots) expect(map.bushAt(p), 'đồ hay chỗ xuất phát bị bụi che ' + JSON.stringify(p)).toBe(-1)
    for (const j of jars) expect([0, 1, 2, 3, 4, 5, 6, 7].some((i) => map.nearWater(map.settle({ x: j.x + Math.cos(i) * 1.1, y: j.y + Math.sin(i) * 1.1 })))).toBe(true)
  })
  it('đối xứng qua tâm, hai nửa sân công bằng', () => {
    const flip = (p: { x: number; y: number }) => ({ x: W - p.x, y: H - p.y })
    for (const list of [spawns, spots, bushes, jars]) for (const p of list) expect(list.some((q) => dist(q, flip(p)) < 1e-6), JSON.stringify(p)).toBe(true)
    for (let x = 0.25; x < W; x += 0.5) for (let y = 0.25; y < H; y += 0.5) expect(map.blocked(x, y)).toBe(map.blocked(W - x, H - y))
    expect(spawns.map((p) => (p.x < W / 2 ? 0 : 1))).toEqual([0, 1, 1, 0, 0, 1, 1, 0])
  })
  it('chạy húc vào vật cản không xuyên qua, không ra khỏi sân', () => {
    const r = rng(5)
    let p = { ...spawns[0] }
    for (let i = 0; i < 9000; i++) {
      const a = r() * 7
      p = map.walk(p, Math.cos(a) * 0.9, Math.sin(a) * 0.9)
      if (map.blocked(p.x, p.y, BODY - 0.05)) throw new Error('lọt vào vật cản ' + JSON.stringify(p))
    }
  })
  it('máy tìm được đường tới mọi chỗ, tới chỗ nước thì múc được', () => {
    for (const a of spawns)
      for (const b of [...spots, ...taps]) {
        let p = { ...a }
        for (let i = 0; i < 500 && dist(p, b) > 1.3; i++) {
          const s = map.nextStep(p, b)
          const d = Math.max(0.01, dist(s, p))
          p = map.walk(p, ((s.x - p.x) / d) * 0.2, ((s.y - p.y) / d) * 0.2)
        }
        expect(dist(p, b), JSON.stringify([a, b, p])).toBeLessThan(1.8)
      }
  })
})

describe('súng nước: bản đồ', () => {
  it('nước bay qua vật thấp, không qua vật cao; người thì không đi qua được cả hai', () => {
    const [, , ao, truong] = MAPS
    expect([ao.clear({ x: 5.5, y: 9 }, { x: 12.8, y: 9 }), ao.clear({ x: 5.5, y: 9 }, { x: 12.8, y: 9 }, 0, true)]).toEqual([false, true])
    expect(truong.clear({ x: 13, y: 1 }, { x: 13, y: 5 }, 0, true)).toBe(false)
    expect(ao.nearWater({ x: 5.6, y: 9 })).toBe(true)
    expect(ao.nearWater({ x: 5, y: 9 })).toBe(false)
  })
  it('đổi bản đồ mỗi trận, không lặp nơi vừa chơi; phòng còn trang cũ thì chơi Xóm Nhỏ', () => {
    const go = (o: object, r = Math.random) => SungNuoc.newState([0, 1], r, { now: 1, ...o }).map
    const r = rng(9)
    const got = new Set(Array.from({ length: 200 }, () => go({ maps: true, map: 'mix', last: 2 }, r)))
    expect([...got].sort()).toEqual([0, 1, 3, 4])
    expect([go({ maps: true, map: 3 }), go({ maps: true, map: 0 }), go({ maps: false, map: 3 }), go({ map: 3 })]).toEqual([3, 0, 0, 0])
    expect([normalize({ map: 99 }).map, normalize({}).map, normalize({ map: 4 }).map]).toEqual([0, 0, 4])
    const seats = [{ id: 'aaa' }, null, { id: 'bot1', bot: true }, { id: 'bbb' }]
    expect(allKnow(seats, { [knowsKey('aaa')]: true })).toBe(false)
    expect(allKnow(seats, { [knowsKey('aaa')]: true, [knowsKey('bbb')]: true })).toBe(true)
  })
})

describe('súng nước: điểm và đồ', () => {
  it('ướt sũng thì người bắn được điểm, thay áo rồi mới bị bắn tiếp', () => {
    const a = ev(1, 5000, 'u', { by: 0, i: 3, x: 5, y: 8 })
    let w = run([a], 5100)
    expect([w.score[0], w.downs[1], isUp(w, 1, 5100), w.spawn[1]]).toEqual([1, 1, false, 3])
    // tin của chiếc áo cũ, hay lúc áo còn mới tinh, đều không tính
    w = run([a, ev(1, 5050, 'u', { by: 2 }), ev(1, 5000 + DOWN_MS + 200, 'u', { by: 2, k: 1 })], 20_000)
    expect(w.score.slice(0, 3)).toEqual([1, 0, 0])
    w = run([a, ev(1, 5000 + DOWN_MS + SAFE_MS, 'u', { by: 2, k: 1 })], 20_000)
    expect(w.score.slice(0, 3)).toEqual([1, 0, 1])
    expect(run([ev(1, 5000, 'u', { by: 1 }), ev(1, 5000, 'u', { by: 7 })], 6000).downs[1]).toBe(0)
  })
  it('người dẫn đầu đội vương miện, hạ được thì hai điểm', () => {
    const evs = [ev(1, 5000, 'u', { by: 0 }), ev(2, 6000, 'u', { by: 0 })]
    expect(run(evs, 7000).crown).toBe(0)
    const w = run([...evs, ev(0, 9000, 'u', { by: 1 })], 9500)
    expect(w.score.slice(0, 3)).toEqual([2, 3, 0]) // 1 + vương miện + trả thù
    expect(w.crown).toBe(1)
  })
  it('cùng đội không làm ướt nhau', () => {
    const m = { ...M, players: [0, 1, 2, 3], team: [0, 1, 0, 1, -1, -1, -1, -1] }
    expect(run([ev(2, 5000, 'u', { by: 0 })], 6000, m).downs[2]).toBe(0)
    expect(run([ev(1, 5000, 'u', { by: 0 })], 6000, m).score[0]).toBe(1)
  })
  it('trả thù chỉ được thưởng một lần, chuỗi hạ đứt khi bị ướt sũng', () => {
    const evs = [ev(1, 5000, 'u', { by: 0 }), ev(0, 9000, 'u', { by: 1 }), ev(0, 15_000, 'u', { by: 1, k: 1 }), ev(2, 16_000, 'u', { by: 1 })]
    const w = run(evs, 17_000)
    expect(w.fx.map((f) => [f.s, f.revenge, f.streak])).toEqual([[0, false, 1], [1, true, 1], [1, false, 2], [1, false, 3]])
    expect([w.grudge[0], w.grudge[1], w.streak[0]]).toEqual([1, -1, 0])
  })
  it('thả cảm xúc được cả lúc đang thay áo, nhưng không dồn dập', () => {
    const w = run([ev(1, 5000, 'u', { by: 0 }), ev(1, 5500, 'm', { i: 2 }), ev(1, 5700, 'm', { i: 0 }), ev(2, 5700, 'm', { i: 9 })], 6000)
    expect([w.mood[1], w.mood[2].t < 0]).toEqual([{ i: 2, t: 5500 }, true])
  })
  it('đồ chỉ một người nhặt được, lát sau mới có lại; bóng nước ném hết là hết', () => {
    const w0 = run([], 20_000)
    const i = M.map.spots.findIndex((_, k) => itemAt(M, w0, k, 20_000) === 'balloon')
    const w = run([ev(0, 20_000, 'n', { i }), ev(1, 20_050, 'n', { i })], 20_100)
    expect(w.balloons.slice(0, 2)).toEqual([2, 1])
    expect(itemAt(M, w, i, 20_100)).toBeNull()
    expect(itemAt(M, w, i, 20_000 + ITEM_MS)).not.toBeNull()
    const t = run([1000, 1100, 1200].map((x) => ev(0, x, 'q', { x: 2, y: 9, u: 20, v: 9 })), 3000)
    expect(t.shots.length).toBe(1)
    expect(t.shots[0].x).toBeCloseTo(8.5)
  })
})

function play(count: number, seed: number, dur: number, team = false, map = MAPS[0]) {
  const rnd = rng(seed)
  const players = [...Array(count).keys()]
  const m: Match = { players, team: team ? splitTeams(players) : solo, dur, rid: 'r' + seed, map }
  const sim = new Sim(m)
  const evs: Ev[] = []
  const moves: Record<number, MoveMsg> = {}
  let t = 0
  let far = 0
  let sent = 0
  const pilots = players.map((p) => new Pilot(p, map.spawns[sim.at(0).spawn[p]], 0))
  const brains = players.map(() => new Brain(rnd))
  const spray = new Spray()
  let empty = 0
  let filled = 0
  const ctx: Ctx = {
    match: m,
    world: () => sim.at(t),
    emit: (e: NewEv) => {
      evs.push({ ...e, t: Math.floor(e.t), id: String(evs.length).padStart(6, '0') })
      sim.setEvents(evs)
    },
    send: (p, msg) => void ((moves[p] = msg), sent++),
    pos: (p) => pilots[p].p,
  }
  for (t = 50; t < dur; t += 50) {
    for (const p of players) {
      const was = pilots[p].empty
      brains[p].step(ctx, pilots[p], t, 50, (q) => pilots[q].firing)
      if (!was && pilots[p].empty) empty++
      if (pilots[p].filling) filled++
      const at = pilots[p].p
      if (map.blocked(at.x, at.y, BODY - 0.05)) throw new Error('lọt vào vật cản')
      if (moves[p]?.k === pilots[p].k) {
        far = Math.max(far, dist(predict(m.map, moves[p], t), at))
        if (t - moves[p].t > 200) expect(spraying(moves[p], t)).toBe(pilots[p].firing)
      }
    }
    const up = players.filter((p) => isUp(sim.at(t), p, t)).map((s) => ({ s, p: pilots[s].p, aim: pilots[s].aim }))
    spray.step(m, t, 50, up.filter((o) => pilots[o.s].firing), up, (d, s) => pilots[s].splat(ctx, t, d))
  }
  return { evs, m, w: sim.at(dur), far, sent, empty, filled }
}

describe('súng nước: điều khiển, tia nước và máy chơi', () => {
  it('tia nước trúng người, không xuyên tường, không quá tầm', () => {
    const hits = (from: { x: number; y: number }, to: { x: number; y: number }) => {
      const s = new Spray()
      let c = 0
      for (let t = 50; t < 3000; t += 50) s.step(M, t, 50, t < 2000 ? [{ s: 0, p: from, aim: Math.atan2(to.y - from.y, to.x - from.x) }] : [], [{ s: 0, p: from }, { s: 1, p: to }], () => c++)
      expect(s.drops.length).toBe(0)
      return c
    }
    expect(hits({ x: 1.3, y: 8 }, { x: 4.5, y: 8 })).toBeGreaterThan(14)
    expect(hits({ x: 5, y: 9 }, { x: 8, y: 9 })).toBe(0) // có bức tường ở giữa
    expect(hits({ x: 0.5, y: 17 }, { x: 0.5 + RANGE + 0.7, y: 17 })).toBe(0)
  })
  it('hết nước thì ngưng bắn, đứng cạnh lu thì đầy lại', () => {
    const sim = new Sim(M)
    let t = 0
    const ctx: Ctx = { match: M, world: () => sim.at(t), emit: () => {}, send: () => {}, pos: () => ({ x: 20, y: 9 }) }
    const p = new Pilot(0, { x: 5, y: 7 }, 0)
    for (t = 50; t < 9000; t += 50) p.step(ctx, t, 50, { go: null, aim: 0, fire: true })
    expect([p.firing, p.water]).toEqual([false, 0])
    p.p = { x: 1.6, y: 2.7 }
    for (; t < 11_000; t += 50) p.step(ctx, t, 50, { go: null, aim: 0, fire: false })
    expect(p.water).toBe(100)
    p.step(ctx, t, 50, { go: null, aim: 0, fire: true })
    expect(p.firing).toBe(true)
  })
  it('trúng nước thì bị đẩy lùi, đồng đội bắn vào thì được tiếp nước', () => {
    const sim = new Sim({ ...M, team: [0, 1, 0, -1, -1, -1, -1, -1] })
    const ctx: Ctx = { match: sim.m, world: () => sim.at(2000), emit: () => {}, send: () => {}, pos: () => ({ x: 20, y: 9 }) }
    const drop = { x: 5, y: 8, vx: 10.5, vy: 0, d: 2 }
    const p = new Pilot(0, { x: 5, y: 7 }, 0)
    p.water = 5
    p.splat(ctx, 2000, { ...drop, s: 1 })
    expect(p.wet).toBeGreaterThan(0)
    expect(p.p.x).toBeGreaterThan(5)
    const { wet } = p
    p.splat(ctx, 2000, { ...drop, s: 2 })
    expect([p.wet, p.water > 5]).toEqual([wet, true])
  })
  it('tự ngắm giúp chỉ trong góc hẹp và trong tầm', () => {
    const me = { x: 5, y: 9 }
    expect(assist(me, 0, 0.3, [{ x: 8, y: 9.4 }])).toBeCloseTo(Math.atan2(0.4, 3))
    expect(assist(me, 0, 0.3, [{ x: 5, y: 12 }])).toBeNull()
    expect(assist(me, 0, 7, [{ x: 25, y: 9 }])).toBeNull()
  })
  it('núp bụi thì khuất, lại gần, cùng bụi hay đang bắn thì lộ', () => {
    const q = M.map.bushes[0]
    expect(hiddenFrom(M.map, { x: q.x + 4, y: q.y }, q, false)).toBe(true)
    expect(hiddenFrom(M.map, { x: q.x + 4, y: q.y }, q, true)).toBe(false)
    expect(hiddenFrom(M.map, { x: q.x + 2, y: q.y }, q, false)).toBe(false)
    expect(M.map.clear(q, { x: q.x + 0.5, y: q.y })).toBe(true)
  })
  it.each(MAPS)('$name: máy chơi hết trận, có ghi điểm, có múc nước, tin gửi vừa phải, máy khác đoán vị trí sát', (map) => {
    let talk = 0
    for (const [count, team] of [[2, false], [4, false], [8, false], [6, true]] as const) {
      const { w, far, evs, sent, filled, m } = play(count, 20 + count, 120_000, team, map)
      const c = (x: string) => evs.filter((e) => e.e === x).length
      talk += c('m')
      const rate = sent / 120 / count
      console.log(map.name, count, team ? 'đội' : 'đơn', 'điểm', w.score.slice(0, count).join(), 'nhặt', c('n'), 'ném', c('q'), 'tin/giây/người', rate.toFixed(2), 'lệch', far.toFixed(2), 'múc', filled)
      expect(c('u')).toBeGreaterThan(count)
      expect(c('u')).toBeLessThan(count * 25)
      expect(c('q')).toBeGreaterThan(1)
      expect(filled).toBeGreaterThan(20)
      expect(rate).toBeLessThan(8)
      expect(far).toBeLessThan(1.5) // lúc bị hai bóng nước hất liền
      expect(evs.length).toBeLessThan(500)
      if (count > 4) expect(talk).toBeGreaterThan(5)
      // tới trễ, sai thứ tự vẫn ra cùng kết quả
      const r = rng(3)
      const s = new Sim(m)
      const come = evs.map((e) => ({ e, at: e.t + r() * 1500 })).sort((a, b) => a.at - b.at)
      const got: Ev[] = []
      for (let t = 0; t <= m.dur + 2000; t += 50) {
        while (come[got.length]?.at <= t) {
          got.push(come[got.length].e)
          s.setEvents(got)
        }
        s.at(t)
      }
      expect(s.at(m.dur)).toEqual(w)
    }
  })
})

describe('súng nước: trạng thái phòng', () => {
  it('chia đội đều nhau', () => {
    const t = splitTeams([0, 2, 4, 5])
    expect([0, 2, 4, 5].filter((p) => t[p] === 0).length).toBe(2)
    expect(t[1]).toBe(-1)
    expect(splitTeams([0, 2]).slice(0, 3).filter((x) => x >= 0).sort()).toEqual([0, 1])
  })
  it('chỉ chốt được khi hết giờ, xếp hạng đúng, qua Firebase vẫn nguyên', () => {
    const s = SungNuoc.newState([0, 2, 5], () => 0.5, { now: 1000, minutes: 2, bots: [5] })
    expect([s.dur, s.bots, matchOf(s).players]).toEqual([120_000, [5], [0, 2, 5]])
    const end = { t: 'end' as const, rid: s.rid, now: s.t0 + s.dur, score: [4, 0, 9, 0, 0, 9], downs: [1, 0, 5, 0, 0, 2] }
    expect(SungNuoc.apply(s, 0, { ...end, now: s.t0 + 5 }, Math.random)).toBeNull()
    expect(SungNuoc.apply(s, 0, { ...end, rid: 'khac' }, Math.random)).toBeNull()
    expect(SungNuoc.apply(s, 1, end, Math.random)).toBeNull()
    const o = SungNuoc.apply(s, 0, end, Math.random)!
    expect(ranking(o)).toEqual([5, 2, 0])
    expect(winners(o)).toEqual([5])
    expect(SungNuoc.turn(o)).toBe(-1)
    const raw = JSON.parse(JSON.stringify({ ...o, bots: undefined, score: { 2: 9, 5: 9, 0: 4 } }))
    expect(normalize(raw)).toEqual({ ...o, bots: [] } satisfies SNState)
    expect(normalize(null).score.length).toBe(SEATS)
  })
  it('chơi đội thì tính điểm cả đội', () => {
    const s = SungNuoc.newState([0, 1, 2, 3], () => 0.5, { now: 1000, minutes: 2, mode: 'team' })
    const o = SungNuoc.apply(s, 0, { t: 'end', rid: s.rid, now: s.t0 + s.dur, score: [5, 3, 0, 3], downs: [] }, Math.random)!
    expect([winTeam(o), winners(o), ranking(o)]).toEqual([1, [1, 3], [1, 3, 0, 2]])
  })
  it('bản đồ nằm gọn trong mức luật máy chủ cho phép', () => expect([W, H]).toEqual([26, 18]))
})
