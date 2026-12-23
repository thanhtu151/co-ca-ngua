import { describe, expect, it } from 'vitest'
import { CuopCo, matchOf, normalize, winnerOf, type CCState } from '../src/games/cuopco/logic'
import type { Pt } from '../src/lib/motion'
import { Brain, CHEER_CUT, DASH_WAIT, DUST_MS, JAM_MS, Pilot, predict, type Ctx, type MoveMsg, type NewEv } from '../src/games/cuopco/sim'
import { EXTRA_MS, FLAG, GRACE_MS, H, LIMIT_MS, LINE, LOB_MS, MAX_PASS, POWER, SHOW_MS, Sim, W, maxRounds, numbersOf, seatsOf, spawnOf, type Ev, type Match } from '../src/games/cuopco/world'

function rng(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const teams = (players: number[]) => Array.from({ length: 8 }, (_, i) => (players.includes(i) ? i % 2 : -1))
const mk = (players: number[], need = 3, seed = 5): Match => ({ players, team: teams(players), need, seed })
let n = 0
const ev = (s: number, t: number, e: Ev['e'], x: Partial<Ev> = {}): Ev => ({ id: 'e' + String(n++).padStart(6, '0'), s, t, k: 0, e, ...x })
const run = (m: Match, evs: Ev[], t: number) => {
  const s = new Sim(m)
  s.setEvents(evs)
  return structuredClone(s.at(t))
}
const ONE = mk([0, 1])
const S = run(ONE, [], 0).start

describe('cướp cờ: sân chơi', () => {
  it('chia số: đội ít người thì một người giữ nhiều số, số nào cũng có người hai bên', () => {
    const m = mk([0, 1, 2, 4])
    expect([1, 2, 3].map((k) => seatsOf(m, k))).toEqual([[0, 1], [2, 1], [4, 1]])
    expect(numbersOf(m, 1)).toEqual([1, 2, 3])
    expect(numbersOf(m, 4)).toEqual([3])
  })
  it('chỗ đứng của ai cũng ở sau vạch, trong sân, không chồng nhau', () => {
    const m = mk([0, 1, 2, 3, 4, 5, 6, 7])
    const at = m.players.map((p) => spawnOf(m, p))
    at.forEach((q, p) => {
      expect(p % 2 ? q.x > W - LINE : q.x < LINE).toBe(true)
      expect(q.y > 1.1 && q.y < H).toBe(true)
    })
    expect(at[2].y - at[0].y).toBeGreaterThan(1.5)
  })
  it('đem cờ về vạch được 1 điểm, bị chạm thì đội kia được 1 điểm', () => {
    let w = run(ONE, [ev(0, S + 2000, 'g'), ev(0, S + 3500, 'h')], S + 3600)
    expect([w.score, w.k, w.flags[0], w.last?.type]).toEqual([[1, 0], 1, 1, 'home'])
    expect(w.start).toBeGreaterThan(S + 3500 + SHOW_MS)
    w = run(ONE, [ev(0, S + 2000, 'g'), ev(0, S + 2600, 'b', { o: 1 })], S + 3600)
    expect([w.score, w.tags[1], w.last]).toEqual([[0, 1], 1, { type: 'tag', team: 1, s: 1 }])
  })
  it('việc không hợp lệ thì bỏ qua', () => {
    const k = (evs: Ev[]) => run(ONE, evs, S + 5000)
    expect(k([ev(0, S - 10, 'g')]).holder).toBe(-1) // chưa gọi số
    expect(k([ev(0, S + 10, 'h')]).score).toEqual([0, 0]) // chưa cầm cờ
    expect(k([ev(0, S + 900, 'g'), ev(1, S + 950, 'g')]).holder).toBe(0) // giật sau
    expect(k([ev(0, S + 900, 'g'), ev(0, S + 900 + GRACE_MS - 1, 'b', { o: 1 })]).k).toBe(0) // vừa giật
    expect(k([ev(0, S + 900, 'g'), ev(0, S + 2000, 'b', { o: 0 })]).k).toBe(0) // tự chạm mình
    expect(k([ev(0, S + 900, 'g', { k: 3 })]).holder).toBe(-1) // tin của lượt khác
    // người không được gọi không giật được
    const m = mk([0, 1, 2, 3])
    const w = run(m, [], 0)
    const off = m.players.find((p) => !w.on.includes(p))!
    expect(run(m, [ev(off, w.start + 500, 'g')], w.start + 600).holder).toBe(-1)
  })
  it('rình lâu thì gọi thêm số, hết lượt thì không ai có điểm', () => {
    const m = mk([0, 1, 2, 3])
    const s = run(m, [], 0).start
    expect(run(m, [], s + EXTRA_MS - 1).on.length).toBe(2)
    expect(run(m, [], s + EXTRA_MS).on.length).toBe(4)
    expect(run(m, [ev(run(m, [], 0).on[0], s + 5000, 'g')], s + EXTRA_MS + 1).on.length).toBe(2)
    const w = run(m, [], s + LIMIT_MS)
    expect([w.k, w.score, w.last?.type]).toEqual([1, [0, 0], 'time'])
    expect(run(ONE, [], S + EXTRA_MS).on.length).toBe(2) // 1 chọi 1 không có ai để gọi thêm
  })
  it('hò đủ tiếng mới ném được bột, chuyền cờ chỉ cho đồng đội trên sân và có giới hạn', () => {
    const m = mk([0, 1, 2, 3, 4, 5])
    const w0 = run(m, [], 0)
    const out = m.players.filter((p) => !w0.on.includes(p))
    const s = w0.start
    const yell = (c: number) => Array.from({ length: c }, (_, i) => ev(out[0], s + 100 + i * 100, 'c'))
    expect(run(m, [...yell(POWER - 1), ev(out[0], s + 900, 'r')], s + 950).bags.length).toBe(0)
    const w = run(m, [...yell(POWER), ev(out[0], s + 900, 'r', { x: 6, y: 5 }), ev(out[0], s + 950, 'r')], s + 990)
    expect([w.bags.length, w.bags[0].land, w.power[out[0]]]).toEqual([1, s + 900 + LOB_MS, 0])
    // rình quá 8 giây nên mỗi đội có hai người trên sân
    const t = s + EXTRA_MS + 100
    const on = run(m, [], t).on
    const [a, b] = on.filter((p) => p % 2 === 0)
    const foe = on.find((p) => p % 2)!
    const pass = (x: number, y: number, at: number) => ev(x, t + at, 'p', { o: y })
    const grab = ev(a, t, 'g')
    expect(run(m, [grab, pass(a, foe, 500)], t + 600).holder).toBe(a)
    expect(run(m, [grab, pass(a, 4, 500), pass(a, 0, 510), pass(a, 2, 520)], t + 600).holder).toBe(b)
    expect(run(m, [grab, pass(a, b, 500), pass(b, a, 1000), pass(a, b, 1500)], t + 1600).holder).toBe(a)
    expect(MAX_PASS).toBe(2)
  })
  it('trêu nhau được cả lúc chờ gọi số', () => {
    expect(run(ONE, [ev(1, 10, 'm', { i: 0 }), ev(1, 20, 'm', { i: 99 })], 100).fx.filter((f) => f.type === 'say').length).toBe(1)
  })
  it('đủ điểm thì hết trận; cả hai bên bỏ mặc thì trận vẫn dừng', () => {
    const m = mk([0, 1], 3)
    const evs: Ev[] = []
    for (let k = 0; k < 3; k++) {
      const s = run(m, evs, evs.at(-1)?.t ?? 0).start
      evs.push(ev(1, s + 1000, 'g', { k }), ev(1, s + 2500, 'h', { k }))
    }
    const w = run(m, evs, 1e6)
    expect([w.over, w.score, w.overAt]).toEqual([true, [0, 3], evs.at(-1)!.t])
    const idle = run(m, [], 1e7)
    expect([idle.over, idle.k + 1]).toEqual([true, maxRounds(3)])
  })
  it('số được gọi đều nhau, hai bên luôn bằng quân', () => {
    const m = mk([0, 1, 2, 3, 4, 5, 6, 7], 7)
    const w = run(m, [], 1e7)
    const c = w.called.slice(1)
    expect(Math.max(...c) - Math.min(...c)).toBeLessThanOrEqual(6)
    for (const list of [[0, 1, 2], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4, 5, 7]])
      for (let t = 0; t < 2e5; t += 2500) {
        const on = run(mk(list, 7), [], t).on
        expect(on.filter((p) => p % 2).length).toBe(on.length / 2)
        expect(new Set(on).size).toBe(on.length)
      }
  })
  it('sự kiện tới trễ hay sai thứ tự vẫn ra cùng một sân', () => {
    const { evs, m, end } = play([0, 1, 2, 3, 4], 7)
    const all = run(m, evs, end)
    const r = rng(3)
    const s = new Sim(m)
    const come = evs.map((e) => ({ e, at: e.t + r() * 1500 })).sort((a, b) => a.at - b.at)
    const got: Ev[] = []
    for (let t = 0; t <= end + 2000; t += 50) {
      while (come[got.length]?.at <= t) {
        got.push(come[got.length].e)
        s.setEvents(got)
      }
      s.at(t)
    }
    expect(got.length).toBe(evs.length)
    expect(s.at(end + 2000)).toEqual(all)
  })
})

/** Cho máy tự đánh hết một trận; mỗi máy chỉ thấy người khác trễ lag ms */
function play(players: number[], seed: number, need = 5, lag = 0) {
  const rnd = rng(seed)
  const m = mk(players, need, Math.floor(rnd() * 1e9))
  const sim = new Sim(m)
  const evs: Ev[] = []
  const moves: Record<number, MoveMsg> = {}
  let t = 0
  let far = 0
  let sends = 0
  const pilots = Object.fromEntries(players.map((p) => [p, new Pilot(p, { x: 1, y: 5 }, -1)]))
  const brains = Object.fromEntries(players.map((p) => [p, new Brain(rnd)]))
  const past: Record<number, Pt[]> = Object.fromEntries(players.map((p) => [p, []]))
  const ctx: Ctx = {
    match: m,
    world: () => sim.at(t),
    emit: (e: NewEv) => {
      evs.push({ ...e, t: Math.floor(e.t), id: String(evs.length).padStart(6, '0') })
      sim.setEvents(evs)
    },
    send: (p, msg) => void ((moves[p] = msg), sends++),
    pos: (p) => past[p].at(-1 - Math.round(lag / 50)) ?? pilots[p].p,
    reaching: (p) => t < pilots[p].reachUntil,
  }
  for (t = 0; t < 900_000 && !sim.at(t).over; t += 50)
    for (const p of players) {
      brains[p].step(ctx, pilots[p], t, 50)
      const { x, y } = pilots[p].p
      past[p].push({ x, y })
      if (!(x >= 0 && x <= W && y >= 0 && y <= H)) throw new Error('ra khỏi sân')
      const w = sim.at(t)
      if (w.k === pilots[p].k && moves[p]?.k === w.k) {
        const g = predict(moves[p], t, m.team[p])
        far = Math.max(far, Math.hypot(g.x - x, g.y - y))
      }
    }
  return { evs, m, w: structuredClone(sim.at(t)), far, end: t, sends }
}

describe('cướp cờ: điều khiển và máy chơi', () => {
  it('máy chơi hết trận, giật cờ và bắt người đều có cửa thắng; máy khác đoán vị trí sát', () => {
    const sum = { home: 0, tag: 0, time: 0, throw: 0, dusty: 0, pass: 0, say: 0 }
    const wins = [0, 0]
    let ms = 0
    let rounds = 0
    let msgs = 0
    for (let i = 0; i < 24; i++) {
      const { w, far, end, sends, evs } = play([[0, 1], [0, 1, 2, 3], [0, 1, 2], [0, 1, 2, 3, 4, 5, 6, 7]][i % 4], 11 + i, 5, 100)
      expect(w.over).toBe(true)
      expect(far).toBeLessThan(1.3)
      for (const f of w.fx) if (f.type in sum) sum[f.type as 'home']++
      if (w.score[0] !== w.score[1]) wins[w.score[0] > w.score[1] ? 0 : 1]++
      ms += end
      rounds += w.k + 1
      msgs += sends + evs.length
    }
    if (process.env.SHOW) console.log(sum, wins, 'giây/trận', ms / 24000, 'giây/lượt', ms / rounds / 1000, 'tin/giây', (msgs / ms) * 1000)
    const share = sum.home / (sum.home + sum.tag)
    expect(share).toBeGreaterThan(0.3)
    expect(share).toBeLessThan(0.7)
    expect(sum.time).toBeLessThan((sum.home + sum.tag) * 0.2)
  })

  const solo = (evs: Ev[] = [], m = ONE) => {
    const sim = new Sim(m)
    sim.setEvents(evs)
    const box = { t: 0, evs }
    const ctx: Ctx = { match: m, world: () => sim.at(box.t), emit: (e) => (evs.push({ ...e, t: Math.floor(e.t), id: 'z' + n++ }), sim.setEvents(evs)), send: () => {}, pos: () => ({ x: 12, y: 5 }), reaching: () => false }
    return { ctx, box }
  }
  it('đè phím trước tiếng gọi thì bị khựng, nhấn đúng lúc thì chạy ngay', () => {
    const go = (from: number) => {
      const { ctx, box } = solo()
      const p = new Pilot(0, spawnOf(ONE, 0), 0)
      for (box.t = 0; box.t < S + 400; box.t += 50) p.step(ctx, box.t, 50, box.t >= from ? { x: 1, y: 0 } : null)
      return p.p.x - spawnOf(ONE, 0).x
    }
    expect(JAM_MS).toBeGreaterThan(400)
    expect(go(0)).toBe(0)
    expect(go(S)).toBeGreaterThan(1)
  })
  it('bao bột rơi trúng thì chạy chậm, né ra thì không sao', () => {
    const m = mk([0, 1, 2, 3])
    const w0 = run(m, [], 0)
    const [me] = w0.on.filter((p) => p % 2 === 0)
    const thrower = m.players.find((p) => p % 2 && !w0.on.includes(p))!
    const go = (x: number) => {
      const evs = [...Array.from({ length: POWER }, (_, i) => ev(thrower, w0.start + i * 50, 'c')), ev(thrower, w0.start + 250, 'r', { x, y: 5 })]
      const { ctx, box } = solo(evs, m)
      const p = new Pilot(me, { x: 5, y: 5 }, 0)
      const land = w0.start + 250 + LOB_MS
      for (box.t = w0.start + 300; box.t <= land; box.t += 50) p.step(ctx, box.t, 50, null)
      const from = p.p.x
      for (; box.t < land + DUST_MS - 50; box.t += 50) p.step(ctx, box.t, 50, { x: 1, y: 0 })
      return [p.p.x - from, evs.filter((e) => e.e === 'u').length]
    }
    const [slow, hit] = go(5.3)
    const [fast, miss] = go(7.5)
    expect([hit, miss]).toEqual([1, 0])
    expect(slow).toBeLessThan(fast * 0.5)
  })
  it('gần cờ thì giật, xa thì vọt, nhử không lấy cờ; đồng đội hò reo thì mau vọt lại', () => {
    const m = mk([0, 1, 2, 3])
    const w0 = run(m, [], 0)
    const me = w0.on[0]
    const pal = m.players.find((p) => p % 2 === me % 2 && p !== me)!
    const { ctx, box } = solo([], m)
    box.t = w0.start + 100
    const p = new Pilot(me, { x: 5, y: FLAG.y }, 0)
    const q = new Pilot(pal, spawnOf(m, pal), 0)
    expect(p.act(ctx, box.t)).toBe('dash')
    const ready = p.dashReady(ctx, box.t)
    expect(ready).toBe(box.t + DASH_WAIT)
    box.t += 100
    expect(p.act(ctx, box.t)).toBeNull()
    expect(q.act(ctx, box.t)).toBe('cheer')
    expect(p.dashReady(ctx, box.t)).toBe(ready - CHEER_CUT)
    p.p = { x: FLAG.x - 0.8, y: FLAG.y }
    expect(p.feint(ctx, box.t)).toBe(true)
    expect(ctx.world().holder).toBe(-1)
    expect(p.act(ctx, box.t)).toBe('grab')
    expect(ctx.world().holder).toBe(me)
  })
})

describe('cướp cờ: trạng thái phòng', () => {
  it('chia đội cân, chỉ chốt được khi đủ điểm, xếp hạng đúng, qua Firebase vẫn nguyên', () => {
    const s = CuopCo.newState([0, 2, 5], () => 0.5, { now: 1000, need: 5, bots: [5] })
    expect([s.team[0], s.team[2], s.team[5], s.need, s.bots]).toEqual([0, 0, 1, 5, [5]])
    expect(new Set(CuopCo.newState([0, 2], Math.random).team.filter((x) => x >= 0)).size).toBe(2)
    expect(matchOf(s).players).toEqual([0, 2, 5])
    const end = { t: 'end' as const, rid: s.rid, rounds: 5, score: [2, 5], flags: [0, 0, 2, 0, 0, 1], tags: [0, 0, 0, 0, 0, 2] }
    expect(CuopCo.apply(s, 0, { ...end, score: [2, 2] }, Math.random)).toBeNull()
    expect(CuopCo.apply(s, 0, { ...end, rid: 'khac' }, Math.random)).toBeNull()
    expect(CuopCo.apply(s, 1, end, Math.random)).toBeNull()
    const o = CuopCo.apply(s, 0, end, Math.random)!
    expect([CuopCo.result(o), winnerOf(o), CuopCo.turn(o)]).toEqual([[5, 2, 0], 1, -1])
    expect(CuopCo.apply(o, 0, end, Math.random)).toBeNull()
    expect(CuopCo.apply(s, 0, { ...end, score: [1, 1], rounds: maxRounds(5) }, Math.random)).not.toBeNull()
    const raw = JSON.parse(JSON.stringify({ ...o, bots: undefined, flags: { 2: 2, 5: 1 } }))
    expect(normalize(raw)).toEqual({ ...o, bots: [] } satisfies CCState)
    expect(normalize(null).tags.length).toBe(8)
  })
})
