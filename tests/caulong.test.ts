import { describe, expect, it } from 'vitest'
import { CauLong, KING, matchOf, normalize, type CLState } from '../src/games/caulong/logic'
import { Coach, Walker, spotOf, sweetIn, type Go } from '../src/games/caulong/assist'
import { Brain, JUMP_MS, Pilot, gap, jumpZ, pick, predictAt, shoot, shootAt, type Ctx, type MoveMsg, type NewEv } from '../src/games/caulong/sim'
import { FULL_POWER, FUN, HALF, PAUSE_MS, SERVE_WAIT, SHOT, SHOW_MS, Sim, WIDE1, along, finished, fly, inBox, spawnAt, spawnX, type Ev, type Match } from '../src/games/caulong/world'

const duel: Match = { players: [0, 1], team: [0, 1, 0, 1], target: 11, first: 0, level: 1 }
function rng(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
let uid = 0
const ev = (s: number, t: number, k: number, n: number, x: number, y: number, shot: number, off = 0, q = 0): Ev => ({
  id: 'e' + String(uid++).padStart(6, '0'), s, t, k, n, x, y, ...shoot(shot, x, y, s % 2 ? 1 : -1, off), c: shot, q,
})
/** Cú đỡ lúc cầu của f còn cao y, ở phía đang rơi */
function reply(sim: Sim, s: number, y: number, shot: number, q = 0): Ev {
  const r = sim.rallies[sim.rallies.length - 1].done ? sim.rallies[sim.rallies.length - 1] : sim.rallies[sim.rallies.length - 2]
  const f = r.flights[r.flights.length - 1]
  let ms = f.path.ms
  while (along(f.path, ms).y < y) ms -= 4
  const c = along(f.path, ms)
  return ev(s, f.t0 + ms, r.k, r.flights.length, c.x, c.y, shot, 0, q)
}

/** Cho máy tự đánh cả trận, tin đi giữa hai máy chậm lag ms */
function play(m: Match, seed: number, lag = 0, step = 16) {
  const rnd = rng(seed)
  const all: { e: Ev; at: number }[] = []
  const moves: { seat: number; m: MoveMsg; at: number }[] = []
  // mỗi ghế một máy, chỉ thấy tin của người khác sau lag ms
  const at0 = (seat: number) => (m.real ? spawnAt(m, new Sim(m).at(0), seat) : { x: spawnX(m, 0, m.first, seat), z: 0 })
  const pcs = m.players.map((seat) => ({ seat, sim: new Sim(m), pilot: new Pilot(seat, at0(seat).x, 0, at0(seat).z), brain: new Brain(rnd), seen: -1, count: -1 }))
  let t = 0
  for (; t < 40 * 60_000; t += step) {
    for (const pc of pcs) {
      const know = all.filter((x) => x.e.s === pc.seat || x.at + lag <= t)
      if (know.length !== pc.count) {
        pc.count = know.length
        pc.sim.setEvents(know.map((x) => x.e))
      }
      const seen = (p: number) => {
        for (let i = moves.length - 1; i >= 0; i--) if (moves[i].seat === p && moves[i].at + lag <= t) return predictAt(m, p, moves[i].m, t)
        return at0(p)
      }
      const ctx: Ctx = {
        match: m,
        world: () => pc.sim.at(t),
        emit: (e: NewEv) => {
          all.push({ e: { ...e, id: 'e' + String(uid++).padStart(8, '0') }, at: t })
          pc.count = -1
          pc.sim.setEvents(all.filter((x) => x.e.s === pc.seat || x.at + lag <= t).map((x) => x.e))
        },
        send: (seat, msg) => void moves.push({ seat, m: msg, at: t }),
        pos: (p) => seen(p).x,
        lane: (p) => seen(p).z,
      }
      pc.brain.step(ctx, pc.pilot, t, step)
    }
    if (pcs.every((pc) => pc.sim.over >= 0 && t > pc.sim.over + 3_000)) break
  }
  return { t, all: all.map((x) => x.e), pcs, moves }
}

describe('cầu lông: đường cầu', () => {
  it('mỗi kiểu đánh rơi đúng khu của nó, từ mọi chỗ trên sân', () => {
    for (const side of [-1, 1])
      for (const far of [0.5, 2, 3.5, 5, 6]) {
        const go = (shot: number, y: number, off = 0) => {
          const { u, v } = shoot(shot, side * far, y, side, off)
          expect(Math.abs(u)).toBeLessThan(45)
          expect(Math.abs(v)).toBeLessThan(45)
          const p = fly(side * far, y, u, v)
          expect(p.net).toBe(-1)
          return { deep: p.land * -side, ms: p.ms }
        }
        for (const [shot, y] of [[SHOT.clear, 2.3], [SHOT.lob, 0.6]]) {
          const r = go(shot, y)
          expect(r.deep).toBeGreaterThan(4)
          expect(r.deep).toBeLessThan(HALF)
          expect(r.ms).toBeGreaterThan(1_100)
        }
        for (const [shot, y] of [[SHOT.drop, 2.2], [SHOT.net, 0.7]]) {
          const r = go(shot, y)
          expect(r.deep).toBeGreaterThan(0.2)
          expect(r.deep).toBeLessThan(2.6)
        }
        const s = go(SHOT.smash, 2.9)
        expect(s.deep).toBeGreaterThan(2)
        expect(s.deep).toBeLessThan(HALF)
        if (far > 5) continue
        expect(go(SHOT.fire, 2.9).ms).toBeLessThan(s.ms)
        if (far < 4) expect(s.ms).toBeLessThan(900)
        const d = go(SHOT.drive, 1.5)
        expect(d.deep).toBeGreaterThan(3)
        expect(d.deep).toBeLessThan(HALF)
      }
  })
  it('cầu quá thấp thì mắc lưới, sượt mép thì lăn qua', () => {
    const low = fly(-2, 1, 9, 0)
    expect(low.net).toBeGreaterThan(0)
    expect(low.land).toBeLessThan(0)
    let rolled = false
    for (let v = 2; v < 6 && !rolled; v += 0.01) {
      const free = fly(-2, 1, 9, v, true)
      const i = free.xs.findIndex((x) => x >= 0)
      if (Math.abs(free.ys[i] - 1.54) < 0.02) {
        const p = fly(-2, 1, 9, v)
        rolled = p.net < 0 && p.land > 0 && p.land < 1.2
      }
    }
    expect(rolled).toBe(true)
  })
  it('nút bấm và độ cao quyết định kiểu đánh', () => {
    expect(pick(true, true, 2.6)).toBe(SHOT.smash)
    expect(pick(true, false, 2.4)).toBe(SHOT.clear)
    expect(pick(true, false, 1.5)).toBe(SHOT.drive)
    expect(pick(true, false, 0.5)).toBe(SHOT.lob)
    expect(pick(false, true, 2.6)).toBe(SHOT.drop)
    expect(pick(false, false, 0.5)).toBe(SHOT.net)
    expect(jumpZ(0, JUMP_MS / 2)).toBeGreaterThan(0.6)
    expect(jumpZ(0, JUMP_MS)).toBe(0)
    expect(gap(duel, 0, -2, 0, { x: -1.75, y: 1.35 })).toBeCloseTo(0)
  })
})

describe('cầu lông: tỉ số', () => {
  it('thắng cách 2 điểm, có mức trần', () => {
    expect(finished([11, 9], 11)).toBe(true)
    expect(finished([11, 10], 11)).toBe(false)
    expect(finished([12, 10], 11)).toBe(true)
    expect(finished([15, 14], 11)).toBe(true)
    expect(finished([30, 29], 21)).toBe(true)
    expect(finished([5, 4], 5)).toBe(false)
  })
  it('cầu rơi trong sân, ra ngoài, mắc lưới', () => {
    const sim = new Sim(duel)
    const serve = ev(0, 1_000, 0, 0, -1.9, 0.95, SHOT.high)
    sim.setEvents([serve])
    let r = sim.rallies[0]
    expect(r.done).toMatchObject({ team: 0, why: 'in', by: 0 })
    expect(sim.at(r.done!.t).score).toEqual([0, 0]) // chờ tin trễ rồi mới báo
    expect(sim.at(r.done!.t + SHOW_MS).score).toEqual([1, 0])
    expect(sim.rallies[1]).toMatchObject({ server: 0, start: r.done!.t + PAUSE_MS, score: [1, 0] })
    sim.setEvents([{ ...serve, u: 16, v: 14 }])
    expect(sim.rallies[0].done).toMatchObject({ team: 1, why: 'out' })
    expect(sim.rallies[1].server).toBe(1)
    sim.setEvents([{ ...serve, u: 7, v: 1 }])
    r = sim.rallies[0]
    expect(r.done).toMatchObject({ team: 1, why: 'net' })
  })
  it('chỉ nhận cú đánh hợp lệ, tin tới trễ vẫn được tính', () => {
    const sim = new Sim(duel)
    const s = ev(0, 1_000, 0, 0, -1.9, 0.95, SHOT.high)
    sim.setEvents([ev(1, 900, 0, 0, 2, 0.95, SHOT.high), ev(0, SERVE_WAIT - 1, 0, 0, -2, 0.95, SHOT.high)])
    expect(sim.rallies[0].flights.length).toBe(0) // sai người giao, giao quá sớm
    sim.setEvents([s])
    const back = reply(sim, 1, 1.5, SHOT.drop)
    sim.setEvents([back, s])
    expect(sim.rallies[0].flights.length).toBe(2)
    expect(sim.rallies[0].done!.team).toBe(1)
    for (const bad of [{ ...back, s: 0 }, { ...back, t: s.t + 30 }, { ...back, x: back.x + 1 }, { ...back, t: back.t + 5_000 }]) {
      sim.setEvents([s, bad])
      expect(sim.rallies[0].flights.length).toBe(1)
    }
    // cầu đã mắc lưới thì không đỡ được
    const bad = { ...s, u: 7, v: 1 }
    sim.setEvents([bad, { ...back, t: 1_300, x: -0.05, y: 1 }])
    expect(sim.rallies[0].flights.length).toBe(1)
  })
  it('bốn cú đúng điểm thì đầy lực, đập lửa xong thì về không', () => {
    const sim = new Sim(duel)
    const evs = [ev(0, 1_000, 0, 0, -1.9, 0.95, SHOT.high)]
    sim.setEvents(evs)
    for (let i = 1; i <= 8; i++) {
      evs.push(reply(sim, i % 2, 1.95, SHOT.clear, 1))
      sim.setEvents(evs)
    }
    const f = sim.rallies[0].flights
    expect(f.length).toBe(9)
    expect(sim.at(f[8].t0).power).toEqual([FULL_POWER, FULL_POWER, 0, 0, 0, 0, 0, 0])
    evs.push(reply(sim, 1, 2.6, SHOT.fire, 1))
    sim.setEvents(evs)
    expect(sim.rallies[0].flights.length).toBe(10)
    expect(sim.at(sim.rallies[0].flights[9].t0).power).toEqual([FULL_POWER, 0, 0, 0, 0, 0, 0, 0])
  })
  it('khán giả chờ sân cổ vũ thì đội đông hơn được thêm lực ở pha sau', () => {
    const sim = new Sim(duel)
    const s = ev(0, 1_000, 0, 0, -1.9, 0.95, SHOT.high)
    const c = (who: number, t: number, to: number) => ({ id: `c${who}${t}`, s: who, t, f: FUN.cheer, to })
    sim.setEvents([s], [c(2, 500, 1), c(3, 600, 0), c(3, 900, 1), c(4, 700, 0), c(0, 800, 0)])
    expect(sim.rallies[0].boost).toBe(-1)
    expect(sim.rallies[1]).toMatchObject({ boost: 1, power0: [0, 1, 0, 0, 0, 0, 0, 0] }) // người trên sân không tự cổ vũ được
    sim.setEvents([s], [c(2, 500, 1), c(3, 600, 0)])
    expect(sim.rallies[1].boost).toBe(-1)
  })
  it('đánh đôi: giành lại quyền giao thì đổi người giao', () => {
    const m: Match = { ...duel, players: [0, 1, 2, 3], first: 0 }
    const sim = new Sim(m)
    const evs: Ev[] = []
    const servers: number[] = []
    for (let k = 0; k < 6; k++) {
      sim.setEvents(evs)
      const r = sim.rallies[k]
      servers.push(r.server)
      const side = r.server % 2 ? 1 : -1
      evs.push({ ...ev(r.server, r.start + SERVE_WAIT, k, 0, side * 2, 0.95, SHOT.high), u: -side * 20, v: 16 }) // luôn ra ngoài
    }
    expect(servers).toEqual([0, 1, 2, 3, 0, 1])
  })
})

describe('cầu lông: trạng thái phòng', () => {
  it('dựng lại từ dữ liệu Firebase và chốt trận đúng một lần', () => {
    const s = CauLong.newState([0, 1, 3], () => 0.5, { now: 1_000, target: 5, bots: [3], level: 2 })
    expect(normalize(JSON.parse(JSON.stringify(s)))).toEqual(s)
    expect(normalize({ ...s, players: { 0: 0, 1: 1, 2: 3 }, bots: undefined }).players).toEqual([0, 1, 3])
    const end = { t: 'end' as const, rid: s.rid, now: s.t0 + 60_000, score: [3, 5], wins: [2, 3, 0, 1], longest: 9 }
    expect(CauLong.apply(s, 0, { ...end, score: [3, 4] }, Math.random)).toBeNull()
    expect(CauLong.apply(s, 0, { ...end, rid: 'khac' }, Math.random)).toBeNull()
    expect(CauLong.apply(s, 2, end, Math.random)).toBeNull()
    const o = CauLong.apply(s, 0, end, Math.random) as CLState
    expect(CauLong.result(o)).toEqual([1, 3, 0])
    expect(CauLong.apply(o, 0, end, Math.random)).toBeNull()
  })
  it('có người chờ sân: thắng ở lại, thua xếp cuối hàng, đủ 3 trận là Vua sân', () => {
    let s = CauLong.newState([0, 1, 2, 5], () => 0.3, { now: 0, mode: 'single', target: 5 })
    expect([s.players, s.queue]).toEqual([[0, 1], [2, 5]])
    const seen: number[][] = []
    for (let i = 1; i <= KING; i++) {
      const score = s.team[0] ? [1, 5] : [5, 1] // ghế 0 thắng mãi
      s = CauLong.apply(s, 0, { t: 'end', rid: s.rid, now: s.t0 + 1_000, score, wins: [5], longest: 3 }, Math.random)!
      if (i === KING) break
      expect([s.phase, CauLong.result(s)]).toEqual(['rest', null])
      expect(CauLong.apply(s, 0, { t: 'tick', now: s.until - 1 }, Math.random)).toBeNull()
      const old = s.rid
      s = normalize(JSON.parse(JSON.stringify(CauLong.apply(s, 0, { t: 'tick', now: s.until }, Math.random))))
      expect(s.rid).not.toBe(old)
      expect(s.team[s.players[0]]).not.toBe(s.team[s.players[1]])
      seen.push(s.players, s.queue)
    }
    expect(seen).toEqual([[0, 2], [5, 1], [0, 5], [1, 2]])
    expect(CauLong.result(s)![0]).toBe(0)
    // sân đôi 5 người: chỉ một người trong đội thua phải ra
    const d = CauLong.newState([0, 1, 2, 3, 4], () => 0, { now: 0, target: 5 })
    const e = CauLong.apply(d, 0, { t: 'end', rid: d.rid, now: d.t0, score: [5, 2], wins: [3, 0, 2, 2], longest: 3 }, Math.random)!
    const n = CauLong.apply(e, 0, { t: 'tick', now: e.until }, Math.random)!
    expect([n.players, n.queue]).toEqual([[0, 2, 3, 4], [1]])
    expect(n.players.map((p) => n.team[p])).toEqual([0, 0, 1, 1])
  })
  it('hai người ngồi cùng bên vẫn đứng hai sân', () => {
    const s = CauLong.newState([1, 3], () => 0, {})
    expect(new Set(s.players.map((p) => s.team[p])).size).toBe(2)
    expect(matchOf(s).target).toBe(11)
  })
})

describe('cầu lông: máy đánh với máy', () => {
  it('trận nào cũng xong, có đủ kiểu đánh, hai máy cùng tỉ số dù mạng chậm', () => {
    const shots = new Set<number>()
    for (const [i, m] of [duel, { ...duel, level: 0 }, { ...duel, level: 2 }, { ...duel, players: [0, 1, 2, 3] }, { ...duel, players: [0, 1, 3] }].entries()) {
      for (const lag of [0, 150]) {
        const g = play({ ...m, target: 5 }, 7 + i, lag)
        const st = g.pcs[0].sim.stats()
        expect(finished(st.score, 5)).toBe(true)
        for (const pc of g.pcs) expect(pc.sim.stats()).toEqual(st)
        g.all.forEach((e) => shots.add(e.c))
        expect(g.t).toBeLessThan(8 * 60_000)
      }
    }
    expect([...shots].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
  }, 60_000)
  it('máy khó thắng máy dễ', () => {
    // hai bên hai sức: chạy tay thay cho play()
    let hard = 0
    for (let i = 0; i < 6; i++) {
      const m: Match = { ...duel, target: 5 }
      const sim = new Sim(m)
      const rnd = rng(50 + i)
      const evs: Ev[] = []
      const ps = [0, 1].map((s) => new Pilot(s, spawnX(m, 0, 0, s), 0))
      const bs = [0, 1].map(() => new Brain(rnd))
      for (let t = 0; t < 20 * 60_000 && sim.over < 0; t += 16)
        for (const s of [0, 1])
          bs[s].step(
            { match: { ...m, level: s ? 2 : 0 }, world: () => sim.at(t), emit: (e) => { evs.push({ ...e, id: 'z' + String(uid++).padStart(8, '0') }); sim.setEvents(evs) }, send: () => {}, pos: (p) => ps[p].x },
            ps[s], t, 16,
          )
      if (sim.stats().score[1] > sim.stats().score[0]) hard++
    }
    expect(hard).toBeGreaterThanOrEqual(5)
  }, 60_000)
})

describe('cầu lông: luật sân thật', () => {
  const real: Match = { ...duel, real: true }
  const four: Match = { ...real, players: [0, 1, 2, 3] }
  /** Cú giao rơi ở (x, z) */
  const serve = (sim: Sim, k: number, to: number, shot: number = SHOT.high): Ev => {
    const r = sim.rallies[k]
    const at = spawnAt(sim.m, r, r.server)
    const side = r.server % 2 ? 1 : -1
    return { id: 'r' + uid++, s: r.server, t: r.start + SERVE_WAIT, k, n: 0, x: at.x, y: 0.95, z: at.z, ...shootAt(shot, at.x, 0.95, at.z, side, shot === SHOT.short ? 0.5 : -0.4, to), c: shot, q: 0 }
  }
  it('giao chéo ô thì hợp lệ, sai ô thì mất điểm', () => {
    const sim = new Sim(real)
    expect(spawnAt(real, sim.at(0), 0).z).toBeGreaterThan(0) // điểm 0 là chẵn: đứng ô bên phải
    expect(spawnAt(real, sim.at(0), 1).z).toBeLessThan(0)
    const good = serve(sim, 0, -1)
    sim.setEvents([good])
    expect(sim.rallies[0].done).toMatchObject({ team: 0, why: 'in' })
    const r = sim.rallies[1] // được điểm: vẫn người đó giao, điểm lẻ nên sang ô trái
    expect([r.server, spawnAt(real, r, 0).z < 0, spawnAt(real, r, 1).z > 0]).toEqual([0, true, true])
    sim.setEvents([serve(new Sim(real), 0, 1)])
    expect(sim.rallies[0].done).toMatchObject({ team: 1, why: 'serve' })
    expect(inBox(real, 0, sim.rallies[0].court, 1.2, -1)).toBe(false) // chưa qua vạch giao cầu ngắn
    expect(inBox(real, 0, sim.rallies[0].court, 5, -1)).toBe(true)
    expect(inBox(four, 0, sim.rallies[0].court, 5, -1)).toBe(false) // đánh đôi: quá vạch giao cầu dài
  })
  it('ra ngoài biên dọc thì mất điểm, sân đơn hẹp hơn sân đôi', () => {
    for (const [m, team] of [[real, 0], [four, 1]] as const) {
      const sim = new Sim(m)
      const s = serve(sim, 0, -1)
      const f = fly(s.x, s.y, s.u, s.v, false, s.z, s.r)
      let ms = f.ms
      while (along(f, ms).y < 1.5) ms -= 4
      const c = along(f, ms)
      const receiver = sim.rallies[0].receiver
      const back: Ev = { id: 'b' + uid++, s: receiver, t: s.t + ms, k: 0, n: 1, x: c.x, y: c.y, z: c.z, ...shootAt(SHOT.drive, c.x, c.y, c.z, 1, 0, 2.2), c: SHOT.drive, q: 0 }
      const p = fly(back.x, back.y, back.u, back.v, false, back.z, back.r)
      expect(p.side).toBeGreaterThan(WIDE1 + 0.05)
      sim.setEvents([s, back])
      expect(sim.rallies[0].flights.length).toBe(2)
      expect(sim.rallies[0].done!.team).toBe(team)
      // đánh đôi: đồng đội của người đỡ không được đỡ thay cú giao
      sim.setEvents([s, { ...back, s: 4 - receiver }])
      expect(sim.rallies[0].flights.length).toBe(1)
    }
  })
  it('đánh đôi: được điểm thì đổi ô, giành lại giao thì giao theo điểm chẵn lẻ', () => {
    const sim = new Sim(four)
    const evs: Ev[] = []
    const seen: number[][] = []
    // 0 được hai điểm liền rồi mất giao, đội kia được một điểm rồi mất giao
    for (const win of [1, 1, 0, 1, 0, 0]) {
      sim.setEvents(evs)
      const k = evs.length
      const r = sim.rallies[k]
      seen.push([r.server, r.receiver])
      const half = -Math.sign(spawnAt(four, r, r.server).z)
      evs.push(serve(sim, k, half * (win ? 1 : -1)))
    }
    expect(seen).toEqual([[0, 1], [0, 3], [0, 1], [3, 2], [3, 0], [2, 1]])
  })
  it('cú nào cũng rơi trong sân khi canh đúng, kể cả đánh chéo', () => {
    for (const side of [-1, 1])
      for (const x of [0.6, 2, 4, 5.5])
        for (const z of [-2, 0, 2])
          for (const to of [-1.45, 0, 1.45])
            for (const [shot, y] of [[SHOT.clear, 2.3], [SHOT.lob, 0.6], [SHOT.drop, 2.2], [SHOT.net, 0.7], [SHOT.smash, 2.9]]) {
              const s = shootAt(shot, side * x, y, z, side, 0, to)
              const p = fly(side * x, y, s.u, s.v, false, z, s.r)
              expect(p.net).toBe(-1)
              expect(p.land * -side).toBeGreaterThan(0.1)
              expect(p.land * -side).toBeLessThan(HALF)
              expect(Math.abs(p.side)).toBeLessThan(WIDE1)
            }
  })
  it('máy đánh với máy: trận nào cũng xong, hai máy cùng tỉ số dù mạng chậm', () => {
    const why = new Map<string, number>()
    let hits = 0
    let rallies = 0
    for (const [i, m] of [real, { ...real, level: 0 }, { ...real, level: 2 }, four, { ...real, players: [0, 1, 3] }].entries())
      for (const lag of [0, 150]) {
        const g = play({ ...m, target: 5 }, 70 + i, lag)
        const st = g.pcs[0].sim.stats()
        expect(finished(st.score, 5)).toBe(true)
        for (const pc of g.pcs) expect(pc.sim.stats()).toEqual(st)
        for (const r of g.pcs[0].sim.rallies) {
          rallies++
          hits += r.flights.length
          if (r.done) why.set(r.done.why, (why.get(r.done.why) ?? 0) + 1)
        }
      }
    if (process.env.SHOW) console.log(hits / rallies, [...why])
    expect(hits / rallies).toBeGreaterThan(2.5)
    expect((why.get('serve') ?? 0) / rallies).toBeLessThan(0.1)
  }, 60_000)
})

describe('cầu lông: tự chạy và lời khuyên', () => {
  const real: Match = { ...duel, real: true, target: 21 }
  /** Người ghế 0 đấu với máy ghế 1. keys: phím hướng đang giữ, press: có vung vợt lúc còn wait ms nữa là đúng nhịp không */
  function human(m: Match, seed: number, auto: boolean, keys: (t: number) => Go, press: (wait: number) => boolean, ms = 150_000) {
    const rnd = rng(seed)
    const sim = new Sim(m)
    const evs: Ev[] = []
    const at = (p: number) => spawnAt(m, sim.at(0), p)
    const me = new Pilot(0, at(0).x, 0, at(0).z)
    const foe = new Pilot(1, at(1).x, 0, at(1).z)
    const [brain, walker, coach] = [new Brain(rnd), new Walker(), new Coach()]
    const tips: string[] = []
    const balls = { came: 0, back: 0 }
    let [flight, told] = ['', -1]
    for (let t = 0; t < ms && sim.over < 0; t += 16) {
      const pos = (p: number) => (p ? { x: foe.x, z: foe.lane } : { x: me.x, z: me.lane })
      const ctx: Ctx = {
        match: m, world: () => sim.at(t), send: () => {}, pos: (p) => pos(p).x, lane: (p) => pos(p).z,
        emit: (e) => {
          evs.push({ ...e, id: 'h' + String(uid++).padStart(8, '0') })
          sim.setEvents(evs)
        },
      }
      brain.step(ctx, foe, t, 16)
      const w = ctx.world()
      const spot = spotOf(m, w, me, t, pos)
      const key = keys(t)
      me.aim = key.z
      if (w.done && told !== w.k) {
        told = w.k
        const tip = coach.tip(m, w, 0, true)
        if (tip) tips.push(tip)
      }
      if (spot && w.flight!.e.id !== flight && Math.abs(w.flight!.path.land) < HALF && Math.abs(w.flight!.path.side) < WIDE1) {
        flight = w.flight!.e.id
        balls.came++
      }
      if (!w.n && w.server === 0 && t > w.start + SERVE_WAIT) me.swing(ctx, t, true, rnd)
      else if (spot && press(sweetIn(m, w, 0, me.x, me.lane, t))) me.swing(ctx, t, true, rnd)
      const go = walker.step(m, w, me, t, key, spot, auto)
      me.step(ctx, t, 16, go.x, rnd, go.z)
      coach.watch(m, ctx.world(), me, t, spot)
    }
    balls.back = evs.filter((e) => e.s === 0 && e.n > 0).length
    return { balls, tips, evs }
  }
  const still = () => ({ x: 0, z: 0 })
  it('bật tự chạy thì chỉ cần bấm đúng nhịp là đỡ được gần hết, tắt thì phải tự chạy', () => {
    const on = human(real, 5, true, still, (w) => w >= 0 && w < 40)
    const off = human(real, 5, false, still, (w) => w >= 0 && w < 40)
    if (process.env.SHOW) console.log(on.balls, off.balls, on.tips, off.tips)
    expect(on.balls.came).toBeGreaterThan(15)
    expect(on.balls.back / on.balls.came).toBeGreaterThan(0.7)
    expect(off.balls.back / off.balls.came).toBeLessThan(on.balls.back / on.balls.came - 0.2)
  })
  it('tự chạy mà giữ hướng ngang thì vẫn đón được cầu và cầu bay về phía đó', () => {
    const g = human(real, 8, true, () => ({ x: 0, z: 1 }), (w) => w >= 0 && w < 40)
    const mine = g.evs.filter((e) => e.s === 0 && e.n > 0)
    if (process.env.SHOW) console.log(g.balls)
    expect(g.balls.back / g.balls.came).toBeGreaterThan(0.7)
    expect(mine.filter((e) => fly(e.x, e.y, e.u, e.v, false, e.z, e.r).side > 0.5).length / mine.length).toBeGreaterThan(0.8)
  })
  it('bấm lùi thì giành lại đôi chân tới hết đường cầu đó', () => {
    const walker = new Walker()
    const me = new Pilot(0, -3, 0, 0)
    const w = { ...new Sim(real).at(0), n: 2, flight: { t0: 0 } } as ReturnType<Sim['at']>
    const spot = { x: -1, z: 1 }
    expect(walker.step(real, w, me, 500, { x: 0, z: 0 }, spot, true)).toEqual({ x: 2, z: 1 })
    expect(walker.step(real, w, me, 516, { x: 0, z: -1 }, spot, true)).toEqual({ x: 2, z: 1 }) // giữ ngang là nhắm góc
    expect(walker.step(real, w, me, 532, { x: -1, z: 0 }, spot, true)).toEqual({ x: -1, z: 0 })
    expect(walker.step(real, w, me, 548, { x: 0, z: -1 }, spot, true)).toEqual({ x: 0, z: -1 })
    expect(walker.step(real, w, me, 564, { x: 0, z: 0 }, spot, true)).toEqual({ x: 0, z: 0 })
    expect(walker.step(real, { ...w, n: 4 }, me, 580, { x: 0, z: 0 }, spot, true)).toEqual({ x: 2, z: 1 }) // cầu sau lại tự chạy
  })
  it('nói đúng vì sao mất điểm', () => {
    expect(human(real, 5, true, still, () => false, 40_000).tips).toContain('Cầu trong tầm mà chưa vung. Báo sáng là đánh')
    expect(human(real, 5, true, still, (w) => w > 500, 40_000).tips).toContain('Vung sớm quá. Chờ báo sáng rồi đánh')
    const far = human(real, 5, false, still, () => false, 60_000).tips
    if (process.env.SHOW) console.log(far)
    expect(far.some((x) => /^Đứng cách cầu \d,\d m\. (Lùi|Chạy) /.test(x))).toBe(true)
  })
  it('chủ phòng cấm tự chạy thì trận nào cũng nhớ', () => {
    const s = CauLong.newState([0, 1, 2], () => 0.5, { mode: 'single', real: true, auto: 0 })
    expect(normalize(JSON.parse(JSON.stringify(s))).hand).toBe(1)
    expect('hand' in CauLong.newState([0, 1], () => 0.5, { real: true, auto: 1 })).toBe(false)
  })
})
