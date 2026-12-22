import { describe, expect, it } from 'vitest'
import { TatLon, matchOf, normalize, winnerOf, type TLState } from '../src/games/tatlon/logic'
import { Brain, Pilot, aimAt, predict, type Ctx, type MoveMsg, type NewEv } from '../src/games/tatlon/sim'
import { BORROW_MS, CAN_MS, HOME, KEEP_MS, LINE, MAX_KICKS, SEATS, SWITCH_MS, Sim, handOf, hitAt, type Ev, type Match } from '../src/games/tatlon/world'

function rng(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const M: Match = { players: [0, 1, 2], first: 0, dur: 120_000 }
let n = 0
const ev = (s: number, t: number, e: Ev['e'], x: Partial<Ev> = {}): Ev => ({ id: 'e' + String(n++).padStart(6, '0'), s, t, k: 0, e, ...x })
const shot = (s: number, t: number, i = 0, x: Partial<Ev> = {}) => ev(s, t, 'q', { i, x: HOME.x, y: 8.6, u: HOME.x, v: HOME.y, ...x })
const run = (evs: Ev[], t: number, m = M) => {
  const s = new Sim(m)
  s.setEvents(evs)
  return s.at(t)
}

describe('tạt lon: sân chơi', () => {
  it('ném đúng lực đúng hướng thì trúng, lệch hướng, non tay hay quá tay thì trượt', () => {
    expect(hitAt(6.5, 8.6, 6.5, 2.6)).not.toBeNull()
    expect(hitAt(6.5, 8.6, 6.5, 4.2)).not.toBeNull() // rơi trước rồi trượt tới
    expect(hitAt(6.5, 8.6, 6.5, 5.5)).toBeNull()
    expect(hitAt(6.5, 8.6, 6.5, 0.4)).toBeNull() // bay qua đầu lon
    expect(hitAt(6.5, 8.6, 9, 2.6)).toBeNull()
  })
  it('lon đổ, người canh nhặt và dựng lại; điểm tính đúng', () => {
    const a = shot(1, 1000)
    let w = run([a], 3000)
    expect(w.can.up).toBe(false)
    expect(w.score).toEqual([0, 1, 0, 0, 0, 0])
    expect(handOf(w, 1)).toBe(1)
    expect(w.can.y).toBeLessThanOrEqual(LINE - 1)
    w = run([a, ev(1, 3500, 'l'), ev(0, 4000, 'l'), ev(0, 5000, 'd')], 5100) // ghế 1 không phải người canh
    expect(w.can.up).toBe(true)
  })
  it('nhặt dép ngoài vạch đem về mới có điểm, bị bắt thì mất và thành người canh', () => {
    const a = shot(1, 1000)
    const evs = [a, ev(1, 3000, 'n', { i: 0 })]
    expect(run(evs, 3100).loot[1]).toBe(1)
    expect(run([...evs, ev(1, 4000, 's', { x: 5 })], 4100).score[1]).toBe(3)
    // lon đang đổ thì không bắt được
    expect(run([...evs, ev(1, 4000, 'b')], 4100).k).toBe(0)
    const w = run([...evs, ev(0, 3500, 'l'), ev(0, 5000, 'd'), ev(1, 6000, 'b', { x: 5, y: 5 }), ev(1, 6050, 's')], 6100)
    expect([w.k, w.keeper, w.prev, w.why, w.start]).toEqual([1, 1, 0, 'tag', 6000 + SWITCH_MS])
    expect(w.score.slice(0, 2)).toEqual([3, 1])
    expect(w.tags[0]).toBe(1)
    expect(handOf(w, 1)).toBe(2)
  })
  it('canh lâu quá thì đổi sang người canh ít nhất', () => {
    expect(run([], KEEP_MS + 1).keeper).toBe(1)
    const t2 = KEEP_MS + SWITCH_MS + KEEP_MS + 1
    expect(run([], t2).keeper).toBe(2)
  })
  it('đá lon có giới hạn, người canh nhặt rồi thì thôi', () => {
    const a = shot(1, 1000)
    const kicks = [0, 1, 2].map((i) => ev(2, 3000 + i * 1000, 'k', { u: 9, v: 3 }))
    expect(run([a, ...kicks], 7000).can.kicks).toBe(MAX_KICKS)
    expect(run([a, ev(0, 2900, 'l'), ...kicks], 7000).can.kicks).toBe(0)
  })
  it('hết dép thì chờ đủ giờ mới được mượn, 30 giây cuối nhân đôi', () => {
    const miss = { u: 2, v: 3 }
    const evs = [shot(1, 1000, 0, miss), shot(1, 2000, 1, miss)]
    expect(handOf(run([...evs, ev(1, 2000 + BORROW_MS - 1, 'm')], 30_000), 1)).toBe(0)
    expect(handOf(run([...evs, ev(1, 2000 + BORROW_MS, 'm')], 30_000), 1)).toBe(1)
    const long = { ...M, dur: 35_000 }
    expect(run([shot(1, 4000)], 8000, long).score[1]).toBe(1)
    expect(run([shot(1, 6000)], 8000, long).score[1]).toBe(2)
  })
  it('hai dép trúng gần như cùng lúc chỉ tính chiếc tới trước', () => {
    const w = run([shot(1, 1000), shot(2, 1040)], 3000)
    expect(w.score.slice(0, 3)).toEqual([0, 1, 0])
  })
  it('sự kiện tới trễ hay sai thứ tự vẫn ra cùng một sân', () => {
    const { evs, m } = play(4, 7, 60_000)
    const all = run(evs, m.dur, m)
    const r = rng(3)
    const s = new Sim(m)
    // mỗi tin trễ ngẫu nhiên tới 1,5 giây, máy vẫn chạy đều
    const come = evs.map((e) => ({ e, at: e.t + r() * 1500 })).sort((a, b) => a.at - b.at)
    const got: Ev[] = []
    for (let t = 0; t <= m.dur + 2000; t += 50) {
      while (come[got.length]?.at <= t) {
        got.push(come[got.length].e)
        s.setEvents(got)
      }
      s.at(t)
    }
    expect(got.length).toBe(evs.length)
    expect(s.at(m.dur)).toEqual(all)
  })
})

function play(count: number, seed: number, dur: number) {
  const rnd = rng(seed)
  const players = [...Array(count).keys()]
  const m: Match = { players, first: 0, dur }
  const sim = new Sim(m)
  const evs: Ev[] = []
  const moves: Record<number, MoveMsg> = {}
  let t = 0
  let far = 0
  const pilots = players.map((p) => new Pilot(p, { x: 6, y: 9 }, -1))
  const brains = players.map(() => new Brain(rnd))
  const ctx: Ctx = {
    match: m,
    world: () => sim.at(t),
    emit: (e: NewEv) => {
      evs.push({ ...e, t: Math.floor(e.t), id: String(evs.length).padStart(6, '0') })
      sim.setEvents(evs)
    },
    send: (p, msg) => void (moves[p] = msg),
    pos: (p) => pilots[p].p,
  }
  for (t = 0; t < dur; t += 50)
    for (const p of players) {
      brains[p].step(ctx, pilots[p], t, 50)
      const { x, y } = pilots[p].p
      if (!(x >= 0 && x <= 13 && y >= 0 && y <= 11)) throw new Error('ra khỏi sân')
      const w = sim.at(t)
      if (w.k === pilots[p].k && moves[p]?.k === w.k) {
        const g = predict(moves[p], t, p === w.keeper)
        far = Math.max(far, Math.hypot(g.x - x, g.y - y))
      }
    }
  return { evs, m, w: sim.at(dur), far }
}

describe('tạt lon: điều khiển và máy chơi', () => {
  it('máy chơi hết trận: có trúng, có nhặt dép, có bắt; máy khác đoán vị trí sát', () => {
    let tag = 0
    for (let i = 0; i < 4; i++) {
      const { w, far, evs } = play(4, 11 + i, 120_000)
      const c = (x: string) => w.fx.filter((f) => f.type === x).length
      expect(c('hit')).toBeGreaterThan(4)
      expect(c('back')).toBeGreaterThan(2)
      expect(far).toBeLessThan(1.3) // lúc vọt đi 9–10 đơn vị/giây, gửi cách nhau 80 ms
      expect(evs.length).toBeLessThan(400)
      tag += c('tag')
    }
    expect(tag).toBeGreaterThan(2)
  })
  it('dấu ngắm chạy trọn tầm ném', () => {
    const fars = Array.from({ length: 60 }, (_, i) => aimAt(i * 50, 0).far)
    expect(Math.min(...fars)).toBeLessThan(3)
    expect(Math.max(...fars)).toBeGreaterThan(9)
  })
  it('chạy qua lon đang nằm thì sút lon', () => {
    const sim = new Sim(M)
    const evs = [shot(1, 1000)]
    sim.setEvents(evs)
    let t = 1000 + 1500
    const c = { ...sim.at(t).can }
    expect(t).toBeGreaterThan(c.t0 + CAN_MS)
    const p = new Pilot(2, { x: c.x, y: c.y + 1.2 }, 0)
    const ctx: Ctx = { match: M, world: () => sim.at(t), emit: (e) => (evs.push({ ...e, t: Math.floor(e.t), id: 'z' + n++ }), sim.setEvents(evs)), send: () => {}, pos: () => ({ x: 0, y: 0 }) }
    for (let i = 0; i < 12; i++, t += 50) p.step(ctx, t, 50, { x: 0, y: -1 })
    expect(evs.filter((e) => e.e === 'k').length).toBe(1)
    expect(sim.at(t).can.kicks).toBe(1)
  })
})

describe('tạt lon: trạng thái phòng', () => {
  it('chỉ chốt được khi hết giờ, xếp hạng đúng, qua Firebase vẫn nguyên', () => {
    const s = TatLon.newState([0, 2, 5], () => 0.5, { now: 1000, minutes: 2, bots: [5] })
    expect([s.first, s.dur, s.bots]).toEqual([2, 120_000, [5]])
    expect(matchOf(s).players).toEqual([0, 2, 5])
    const end = { t: 'end' as const, rid: s.rid, now: s.t0 + s.dur, score: [4, 0, 9, 0, 0, 9], hits: [1], tags: [0, 0, 1, 0, 0, 2] }
    expect(TatLon.apply(s, 0, { ...end, now: s.t0 + 5 }, Math.random)).toBeNull()
    expect(TatLon.apply(s, 0, { ...end, rid: 'khac' }, Math.random)).toBeNull()
    expect(TatLon.apply(s, 1, end, Math.random)).toBeNull()
    const o = TatLon.apply(s, 0, end, Math.random)!
    expect(TatLon.result(o)).toEqual([5, 2, 0])
    expect(winnerOf(o)).toBe(-1)
    expect(TatLon.turn(o)).toBe(-1)
    expect(TatLon.apply(o, 0, end, Math.random)).toBeNull()
    const raw = JSON.parse(JSON.stringify({ ...o, bots: undefined, score: { 2: 9, 5: 9, 0: 4 } }))
    expect(normalize(raw)).toEqual({ ...o, bots: [] } satisfies TLState)
    expect(normalize(null).score.length).toBe(SEATS)
  })
})
