import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { NamMuoi, VIEWERS_UNTIL, allNewMaps, mapMark, markMaps, matchOf, normalize, winnerOf, type NMState } from '../src/games/nammuoi/logic'
import { dist } from '../src/lib/motion'
import { BODY, H, KINDS, NEAR, Paths, SCENES, THINGS, W, blocked, makeMap, newMap, oldMap, sees, settle } from '../src/games/nammuoi/map'
import { Brain, EYES, Pilot, predict, spawnOf, type Ctx, type MoveMsg, type NewEv } from '../src/games/nammuoi/sim'
import { BREAK_MS, COUNT_MS, PTS, SEATS, SEEK_MS, STUN_MS, TAUNTS, Sim, giggleAt, limitOf, openAt, type Ev, type Match } from '../src/games/nammuoi/world'

function rng(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
let n = 0
const ev = (e: Ev['e'], s: number, t: number, more: Partial<Ev> = {}): Ev => ({ id: 'e' + String(n++).padStart(5, '0'), s, t, k: 0, e, ...more })
const M: Match = { players: [0, 1, 2], first: 0, rounds: 3, seed: 'v2thu' }
const T = COUNT_MS

describe('năm mười: cái xóm', () => {
  it('cùng tên trận thì ra cùng một nơi; chỗ nào cũng đi tới được, đồ vật không kẹt trong nhà', () => {
    expect(newMap('a', 1)).toEqual(newMap('a', 1))
    for (let i = 0; i < 120; i++) {
      const m = newMap('xom' + i, i % 8)
      expect(m.props.length).toBe(44)
      for (let k = 1; k <= KINDS; k++) expect(m.props.filter((p) => p.kind === k).length).toBeGreaterThan(1)
      expect(new Set(m.kinds).size).toBe(KINDS)
      expect(m.kinds.every((a) => THINGS[a] && SCENES[m.scene].things.includes(a))).toBe(true)
      expect(m.blocks.length).toBeGreaterThan(6)
      const paths = new Paths(m)
      for (const p of m.props) {
        expect(blocked(m, p)).toBe(false)
        expect(dist(p, m.post)).toBeGreaterThan(NEAR)
      }
      for (let x = 0.25; x < W; x += 0.5) for (let y = 0.25; y < H; y += 0.5) if (!blocked(m, { x, y }) && !(paths.far({ x, y }, m.post) < 40)) throw new Error(`kẹt ở ${x},${y} xóm ${i}`)
    }
  })
  it('không học thuộc được: năm lượt liền là năm bối cảnh, gốc cây, nhà và đồ đều đổi chỗ', () => {
    for (let i = 0; i < 20; i++) {
      const maps = Array.from({ length: 8 }, (_, k) => newMap('tran' + i, k))
      expect(new Set(maps.slice(0, 5).map((m) => m.scene)).size).toBe(5)
      for (let k = 1; k < 8; k++) expect(maps[k].scene).not.toBe(maps[k - 1].scene)
      // lượt 1 và lượt 6 cùng bối cảnh nhưng xếp khác hẳn
      const [a, b] = [maps[0], maps[5]]
      expect(b.scene).toBe(a.scene)
      expect(dist(a.post, b.post)).toBeGreaterThan(0)
      expect(b.blocks.filter((x) => a.blocks.some((y) => Math.hypot(x.x - y.x, x.y - y.y) < 0.5)).length).toBeLessThan(4)
      expect(b.props.filter((x) => a.props.some((y) => x.kind === y.kind && dist(x, y) < 0.3)).length).toBeLessThan(6)
    }
  })
  it('nhà và rào chặn đường, che mắt; ao chỉ chặn đường', () => {
    const m = newMap('nha', 0)
    const r = rng(3)
    for (let i = 0; i < 500; i++) {
      const p = settle(m, { x: r() * W, y: r() * H })
      expect(blocked(m, p, BODY - 0.01)).toBe(false)
    }
    for (const b of m.blocks) {
      const y = b.y + b.h / 2
      expect(sees(m, { x: b.x - 0.4, y }, { x: b.x + b.w + 0.4, y }, 9)).toBe(b.type === 'pond')
    }
  })
})

describe('năm mười: luật', () => {
  const run = (evs: Ev[], t: number, m = M) => {
    const sim = new Sim(m)
    sim.setEvents(evs)
    return sim.at(t)
  }
  it('bị chỉ mặt rồi người tìm chạm gốc trước thì bị bắt', () => {
    const w = run([ev('p', 0, T + 1000, { u: 1 }), ev('h', 0, T + 3000), ev('h', 1, T + 3100)], T + 4000)
    expect(w.status.slice(1, 3)).toEqual(['caught', 'hide'])
    expect(w.score.slice(0, 3)).toEqual([PTS.catch, 0, 0])
  })
  it('bị thấy mà về gốc trước thì thoát, chưa bị thấy cũng về được', () => {
    const w = run([ev('s', 0, T + 1000, { u: 1 }), ev('h', 1, T + 2900), ev('h', 0, T + 3000)], T + 4000)
    expect(w.status[1]).toBe('safe')
    expect(w.score.slice(0, 3)).toEqual([0, PTS.home, 0])
    expect(run([ev('h', 2, T + 500)], T + 600).status[2]).toBe('safe')
  })
  it('đang đếm thì chưa bắt, chưa về gốc được', () => {
    const w = run([ev('p', 0, T - 1, { u: 1 }), ev('h', 1, T - 1)], T + 10)
    expect(w.status[1]).toBe('hide')
  })
  it('chỉ nhầm đồ thật thì đứng ngẩn, không chỉ lại món đó', () => {
    const w = run([ev('p', 0, T + 100, { u: -1, i: 3 }), ev('p', 0, T + 200, { u: 1 }), ev('p', 0, T + 100 + STUN_MS, { u: 2 })], T + 5000)
    expect(w.checked).toEqual([3])
    expect(w.status.slice(1, 3)).toEqual(['hide', 'seen'])
  })
  it('hết giờ: ai còn trốn được điểm; bắt hết cả nhóm được thưởng', () => {
    const late = run([], T + SEEK_MS)
    expect(late.score.slice(0, 3)).toEqual([0, PTS.hidden, PTS.hidden])
    expect([late.k, late.start]).toEqual([1, T + SEEK_MS + BREAK_MS])
    const all = run([ev('p', 0, T + 10, { u: 1 }), ev('p', 0, T + 20, { u: 2 }), ev('h', 0, T + 900)], T + 1000)
    expect(all.score[0]).toBe(2 * PTS.catch + PTS.all)
    expect(all.k).toBe(1)
  })
  it('ai cũng tới lượt tìm, người bị bắt đầu tiên đi tìm trước', () => {
    const w = run([ev('p', 0, T + 10, { u: 2 }), ev('h', 0, T + 20)], T + SEEK_MS)
    expect(w.seeker).toBe(2)
    const end = run([], 9e6)
    expect(end.sought.slice(0, 3)).toEqual([1, 1, 1])
    expect(end.over).toBeLessThan(Infinity)
  })
  it('về gốc lúc chưa bị thấy thì cứu các bạn đang bị bắt; bị thấy rồi mới về thì không cứu được', () => {
    const m: Match = { ...M, players: [0, 1, 2, 3] }
    const jail = [ev('p', 0, T + 10, { u: 1 }), ev('h', 0, T + 900)]
    const w = run([...jail, ev('h', 2, T + 2000)], T + 2100, m)
    expect(w.status.slice(1, 4)).toEqual(['safe', 'safe', 'hide'])
    expect(w.score.slice(0, 4)).toEqual([PTS.catch, PTS.save, PTS.home + PTS.save, 0])
    expect(run([...jail, ev('s', 0, T + 1500, { u: 2 }), ev('h', 2, T + 2000)], T + 2100, m).status[1]).toBe('caught')
  })
  it('trêu có giãn cách, tối đa 3 lần, đã bị thấy thì không trêu được nữa', () => {
    const many = Array.from({ length: 12 }, (_, i) => ev('u', 1, T + 100 + i * 2600))
    expect(run(many, T + 40_000).score[1]).toBe(TAUNTS * PTS.taunt)
    expect(run([ev('s', 0, T + 10, { u: 1 }), ev('u', 1, T + 100)], T + 200).score[1]).toBe(0)
  })
  it('cà chua chỉ đom đóm ném được; cảm xúc thả được cả lúc đang đếm', () => {
    const w = run([ev('m', 0, 500, { i: 0 }), ev('m', 0, 600, { i: 1 }), ev('m', 1, 700, { i: 99 }), ev('c', 1, T + 5), ev('h', 1, T + 10), ev('c', 1, T + 20), ev('c', 1, T + 90)], T + 100)
    expect(w.fx.map((f) => f.type)).toEqual(['mote', 'safe', 'tomato'])
  })
  it('đom đóm gõ đồ có giãn cách, người đang trốn không gõ được', () => {
    const w = run([ev('h', 1, T + 10), ev('r', 1, T + 100, { i: 2 }), ev('r', 1, T + 500, { i: 2 }), ev('r', 2, T + 600, { i: 2 })], T + 900)
    expect(w.fx.filter((f) => f.type === 'rattle').length).toBe(1)
  })
  it('tin tới trễ hay sai thứ tự vẫn ra cùng kết quả', () => {
    const evs = [ev('s', 0, T + 1000, { u: 1 }), ev('h', 1, T + 2900), ev('p', 0, T + 3000, { u: 2 }), ev('h', 0, T + 5000), ev('h', 0, T + 7000, { k: 1 })]
    const want = run(evs, 60_000)
    const r = rng(9)
    for (let i = 0; i < 20; i++) {
      const sim = new Sim(M)
      const got: Ev[] = []
      for (const e of [...evs].sort(() => r() - 0.5)) {
        got.push(e)
        sim.setEvents(got)
        sim.at(r() * 60_000)
      }
      expect(sim.at(60_000)).toEqual(want)
    }
  })
  it('khúc khích đều đặn, cuối giờ dày hơn', () => {
    const w = new Sim(M).at(0)
    const times = new Set<number>()
    for (let t = openAt(w); t < limitOf(w); t += 100) times.add(giggleAt(w, 1, t))
    const real = [...times].filter(Number.isFinite)
    expect(real.length).toBeGreaterThan(4)
    expect(real.every((t) => t > openAt(w) + 4000 && t < limitOf(w))).toBe(true)
  })
})

/** Cho máy đánh cả trận, trả về điểm và vài số đo */
export function play(count: number, seed: number, rounds = 3) {
  const rnd = rng(seed)
  const m: Match = { players: [...Array(count).keys()], first: 0, rounds, seed: 'v2' + seed }
  const sim = new Sim(m)
  const evs: Ev[] = []
  const moves: Record<number, MoveMsg> = {}
  let t = 0
  let far = 0
  let sent = 0
  const pilots = m.players.map((p) => new Pilot(p, { x: 6, y: 9 }, -1))
  const brains = m.players.map(() => new Brain(rnd))
  const ctx: Ctx = {
    match: m,
    world: () => sim.at(t),
    map: (k) => sim.map(k),
    emit: (e: NewEv) => {
      evs.push({ ...e, t: Math.floor(e.t), id: String(evs.length).padStart(6, '0') })
      sim.setEvents(evs)
    },
    send: (p, msg) => void ((moves[p] = msg), sent++),
    pos: (p) => (pilots[p].k === sim.at(t).k ? pilots[p].p : spawnOf(sim.map(sim.at(t).k), m, sim.at(t), p)),
    form: (p) => (pilots[p].k === sim.at(t).k ? pilots[p].form : 0),
  }
  for (t = 0; sim.at(t).over > t; t += 50)
    for (const p of m.players) {
      brains[p].step(ctx, pilots[p], t, 50)
      const { x, y } = pilots[p].p
      if (!(x >= 0 && x <= W && y >= 0 && y <= H)) throw new Error('ra khỏi xóm')
      const w = sim.at(t)
      if (w.k === pilots[p].k && moves[p]?.k === w.k) {
        const g = predict(sim.map(w.k), moves[p], t, w.status[p] === 'safe' || w.status[p] === 'caught')
        far = Math.max(far, Math.hypot(g.x - x, g.y - y))
      }
    }
  return { w: sim.at(t), evs, far, sent, t }
}

describe('năm mười: máy chơi', () => {
  it('máy chơi hết trận: có người bị bắt, có người về gốc; máy khác đoán vị trí sát', () => {
    const c = { caught: 0, safe: 0, spot: 0, wrong: 0, rattle: 0, end: 0, taunt: 0, tomato: 0, mote: 0, saved: 0 }
    let hid = 0
    for (let i = 0; i < 8; i++) {
      const { w, far, evs, sent, t } = play(i % 2 ? 4 : 6, 20 + i)
      for (const f of w.fx) c[f.type]++
      hid += 3 * (i % 2 ? 3 : 5)
      expect(far).toBeLessThan(1.4)
      expect(evs.length).toBeLessThan(300)
      if (process.env.SHOW) console.log(i, w.score.join(), 'sự kiện', evs.length, 'tin/giây', ((sent / t) * 1000).toFixed(1), Math.round(t / 1000) + 's')
    }
    if (process.env.SHOW) console.log(hid, c)
    expect(c.caught / hid).toBeGreaterThan(0.2)
    expect(c.caught / hid).toBeLessThan(0.75)
    expect(c.safe / hid).toBeGreaterThan(0.1)
    expect(c.wrong).toBeGreaterThan(0)
    for (const k of ['taunt', 'tomato', 'mote', 'saved'] as const) expect(c[k]).toBeGreaterThan(0)
  })
})

describe('năm mười: điều khiển', () => {
  it('giả dạng: không làm được sát gốc cây, đang giả thì nhích chậm, bị thấy thì hiện hình', () => {
    const sim = new Sim(M)
    let t = 3000
    const evs: Ev[] = []
    const ctx: Ctx = { match: M, world: () => sim.at(t), map: (k) => sim.map(k), emit: () => {}, send: () => {}, pos: () => sim.map(0).post, form: () => 0 }
    const p = new Pilot(1, { x: sim.map(0).post.x, y: sim.map(0).post.y + 2 }, 0)
    expect(p.disguise(sim.map(0), sim.at(t), t, 2)).toBe(false)
    const o = sim.map(0).props[0]
    p.p = { x: o.x, y: o.y }
    expect(p.disguise(sim.map(0), sim.at(t), t, 2)).toBe(true)
    p.step(ctx, t, 50, { x: 1, y: 0 })
    expect(dist(p.p, o)).toBeLessThan(0.07)
    evs.push(ev('p', 0, T + 10, { u: 1 }))
    sim.setEvents(evs)
    t = T + 100
    p.step(ctx, t, 50, null)
    expect(p.form).toBe(0)
    expect(p.canDisguise(sim.map(0), sim.at(t), t)).toBe(false)
  })
  it('người tìm chỉ với tới thứ ở gần và không bị tường che', () => {
    const sim = new Sim(M)
    const t = T + 100
    const o = sim.map(0).props[5]
    const got: NewEv[] = []
    const ctx: Ctx = { match: M, world: () => sim.at(t), map: (k) => sim.map(k), emit: (e) => got.push(e), send: () => {}, pos: () => ({ x: o.x + 0.3, y: o.y }), form: () => 1 }
    const p = new Pilot(0, { x: o.x + 0.9, y: o.y }, 0)
    expect(p.target(ctx, t, { x: o.x + 0.35, y: o.y })?.u).toBe(1)
    expect(p.target(ctx, t, { x: o.x - 0.5, y: o.y })?.i).toBe(5)
    p.p = { x: o.x + EYES, y: o.y }
    expect(p.target(ctx, t, o)?.i).not.toBe(5)
  })
})

describe('năm mười: trạng thái phòng', () => {
  it('chỉ chốt được khi đủ lượt, xếp hạng đúng, qua máy chủ vẫn nguyên', () => {
    const s = NamMuoi.newState([0, 2, 7], () => 0.5, { now: 1000, rounds: 2, bots: [7] })
    expect([s.first, s.rounds, s.bots]).toEqual([2, 2, [7]])
    expect(matchOf(s).players).toEqual([0, 2, 7])
    const end = { t: 'end' as const, rid: s.rid, now: s.t0 + 2 * COUNT_MS, score: [4, 0, 9, 0, 0, 0, 0, 9], homes: [1], catches: [0, 0, 1, 0, 0, 0, 0, 2] }
    expect(NamMuoi.apply(s, 0, { ...end, now: s.t0 + 5 }, Math.random)).toBeNull()
    expect(NamMuoi.apply(s, 0, { ...end, rid: 'khac' }, Math.random)).toBeNull()
    expect(NamMuoi.apply(s, 1, end, Math.random)).toBeNull()
    const o = NamMuoi.apply(s, 0, end, Math.random)!
    expect(NamMuoi.result(o)).toEqual([7, 2, 0])
    expect(winnerOf(o)).toBe(-1)
    expect(NamMuoi.turn(o)).toBe(-1)
    const raw = JSON.parse(JSON.stringify({ ...o, bots: undefined, score: { 2: 9, 7: 9, 0: 4 } }))
    expect(normalize(raw)).toEqual({ ...o, bots: [] } satisfies NMState)
    expect(normalize(null).score.length).toBe(SEATS)
  })
})

describe('trang cũ và trang mới chung phòng', () => {
  const uid = (c: string) => c.repeat(28)
  const seat = (c: string, bot = false) => ({ id: uid(c), name: c, ...(bot ? { bot } : {}) })
  const room = (marks: string) => ({ hostId: uid('a'), seats: [seat('a'), seat('b'), { id: 'bot1', name: 'x', bot: true }, null], opts: Object.fromEntries([...marks].map((c) => [mapMark(uid(c)), true])) as Record<string, number | boolean | string> })

  it('xóm kiểu cũ giữ y nguyên như bản đang chạy', () => {
    // số lấy từ map.ts trước khi có bản đồ mới (commit b63f53c)
    const sum = (seed: string) => createHash('sha1').update(JSON.stringify([oldMap(seed).blocks, oldMap(seed).props])).digest('hex').slice(0, 12)
    expect(['r1a2b3c/0', 'r1a2b3c/1', 'rzz9/7'].map(sum)).toEqual(['abb157290c98', '7e4038ed02e9', '75b09ca29ca6'])
    expect(makeMap('r1a2b3c', 1)).toEqual(oldMap('r1a2b3c/1'))
  })
  it('chỉ dùng bản đồ mới khi mọi người trong phòng đều có dấu', () => {
    const here = [uid('a'), uid('b')]
    expect(allNewMaps(room('ab'), here, 0)).toBe(true)
    expect(allNewMaps(room('a'), here, 0)).toBe(false)
    expect(allNewMaps(room('b'), here, 0)).toBe(false)
    expect(allNewMaps(room('a'), [], 0)).toBe(false) // người vắng còn giữ ghế có thể quay lại bằng trang cũ
    expect(allNewMaps(room('ab'), [...here, uid('c')], 0)).toBe(false) // người xem chưa có dấu
    expect(allNewMaps(room('ab'), [...here, uid('c')], VIEWERS_UNTIL)).toBe(true)
    expect(allNewMaps(room('a'), here, VIEWERS_UNTIL)).toBe(false)
  })
  it('tên trận quyết định kiểu bản đồ, trang cũ ghi lại trận cũng không mất', () => {
    const at = (newMaps?: boolean) => normalize(JSON.parse(JSON.stringify(NamMuoi.newState([0, 1], rng(3), { now: 1, newMaps })))).rid
    expect(at()).toMatch(/^r/)
    expect(at(true)).toMatch(/^v2/)
    expect(at(true).length).toBeLessThanOrEqual(16)
    expect(makeMap(at(true), 0)).toEqual(newMap(at(true), 0))
  })
  it('ghi dấu một lần, dọn dấu của người đã rời ghế, giữ cài đặt khác', () => {
    const r = room('az')
    r.opts.rounds = 5
    expect(markMaps(r, uid('a'))).toBeNull()
    expect(markMaps(r, uid('b'))).toEqual({ rounds: 5, [mapMark(uid('a'))]: true, [mapMark(uid('b'))]: true })
    expect(mapMark(uid('a')).length).toBeLessThanOrEqual(24)
  })
})
