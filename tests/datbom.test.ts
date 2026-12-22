import { describe, expect, it } from 'vitest'
import { DatBom, GRACE_MS, READY_MS, RESULT_MS, matchWinner, normalize, spawnOf, verdict, type DBState } from '../src/games/datbom/logic'
import {
  CELLS, CHAIN_MS, CLOSE_AT, CLOSE_END, CLOSE_FROM, FLAME_MS, FUSE_MS, H, SPAWNS, W,
  bombCell, bombOn, bombPos, cellAt, derive, field, flameOn, isPillar, walled, xOf, yOf, type Ev,
} from '../src/games/datbom/world'
import { Brain, Pilot, cellXY, livePass, posOf, predict, walk, type Ctx, type MoveMsg, type Mv } from '../src/games/datbom/sim'

function lcg(seed: number) {
  let s = seed >>> 0
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}
const bomb = (id: string, s: number, t: number, c: number, r = 2): Ev => ({ id, s, t, y: 'b', c, r })
const still = (c: number): Mv => ({ x: xOf(c), y: yOf(c), d: -1, q: 0 })
/** Sân có sọt ở (2,0) hoặc trống, tuỳ nhu cầu */
const seedWhere = (f: (crates: boolean[]) => boolean) => {
  for (let i = 1; i < 5000; i++) if (f(field(i).crates)) return i
  throw new Error('không có sân phù hợp')
}

describe('sân chơi', () => {
  it('đối xứng, chừa góc xuất phát, gạch rơi lấp hết sân', () => {
    for (let seed = 1; seed < 60; seed++) {
      const { crates, hidden } = field(seed)
      for (let c = 0; c < CELLS; c++) {
        expect(crates[c]).toBe(crates[CELLS - 1 - c])
        if (crates[c]) expect(isPillar(c)).toBe(false)
        if (hidden[c]) expect(crates[c]).toBe(true)
      }
      for (const c of SPAWNS) {
        const x = xOf(c), y = yOf(c)
        for (const k of [c, cellAt(x ? x - 1 : 1, y), cellAt(x, y ? y - 1 : 1)]) expect(crates[k]).toBe(false)
      }
    }
    const open = CLOSE_AT.filter((x) => x > 0)
    expect(open.length).toBe(CELLS - 30)
    expect(Math.min(...open)).toBe(CLOSE_FROM)
    expect(new Set(open).size).toBe(open.length)
  })

  it('nổ sau FUSE_MS, trụ chắn nước, sọt vỡ rồi mới đi qua được', () => {
    const seed = seedWhere((c) => c[2])
    const w = derive(seed, [bomb('a', 0, 1000, 0)])
    expect(w.blasts).toHaveLength(1)
    expect(w.blasts[0].t).toBe(1000 + FUSE_MS)
    expect(w.blasts[0].cells).toContain(2)
    const T = 1000 + FUSE_MS
    expect(walled(w, 2, T - 1)).toBe(true)
    expect(walled(w, 2, T + 1)).toBe(false)
    expect(flameOn(w, 1, T + 1)).toBeTruthy()
    expect(flameOn(w, 1, T + FLAME_MS)).toBeUndefined()
    // bom cạnh trụ (1,1): đặt ở (1,0) không bắn xuống được
    expect(derive(seed, [bomb('a', 0, 0, 1)]).blasts[0].arms[2]).toBe(0)
  })

  it('bom nổ dây chuyền, không phụ thuộc thứ tự tin tới', () => {
    const seed = seedWhere((c) => !c[2] && !c[3] && !c[4])
    const evs = [bomb('a', 0, 0, 0), bomb('b', 1, 1500, 2), bomb('c', 0, 1900, 4, 3)]
    const w = derive(seed, evs)
    expect(w.blasts.map((b) => b.t)).toEqual([FUSE_MS, FUSE_MS + CHAIN_MS, FUSE_MS + 2 * CHAIN_MS])
    expect(derive(seed, [evs[2], evs[0], evs[1]])).toEqual(w)
  })

  it('một món đồ chỉ một người nhặt được; đồ lộ ra mà trúng nước dưa thì mất', () => {
    let seed = 1
    let c = -1
    for (; seed < 9000 && c < 0; seed++) if (field(seed).hidden[2]) { c = 2; break }
    const T = FUSE_MS + FLAME_MS
    const a: Ev = { id: 'p1', s: 1, t: T + 300, y: 'p', c: 2 }
    const b: Ev = { id: 'p0', s: 0, t: T + 200, y: 'p', c: 2 }
    const w = derive(seed, [bomb('a', 0, 0, 0), a, b])
    expect(w.drops[2]?.by).toBe(0)
    expect(w.drops[2]?.until).toBe(T + 200)
    const burnt = derive(seed, [bomb('a', 0, 0, 0), bomb('b', 0, 2300, 0), { ...a, t: 9000 }])
    expect(burnt.drops[2]?.until).toBe(2300 + FUSE_MS)
    expect(burnt.drops[2]?.by).toBe(-1)
  })

  it('đá bom: lăn tới ô mới rồi nổ ở đó', () => {
    const seed = seedWhere((c) => ![2, 3, 4, 5].some((i) => c[i]))
    const w = derive(seed, [bomb('a', 0, 0, 1), { id: 'k', s: 0, t: 500, y: 'k', c: 1, b: 'a', to: 5 }])
    expect(bombCell(w.bombs[0], 400)).toBe(1)
    expect(bombPos(w.bombs[0], 600).rolling).toBe(true)
    expect(w.blasts[0].c).toBe(5)
  })
})

describe('di chuyển', () => {
  const pass = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && !isPillar(cellAt(x, y))
  it('đi thẳng, rẽ ở ngã rẽ, dừng đúng ô, quay đầu giữa chừng', () => {
    const m = still(0)
    walk(m, 1.5, [1], pass)
    expect(posOf(m)).toEqual({ x: 1.5, y: 0 })
    walk(m, 0.25, [3], pass)
    expect(posOf(m).x).toBeCloseTo(1.25)
    walk(m, 5, [2, 1], pass) // giữ phải, bấm thêm xuống: rẽ ở cột 2
    expect(m.x).toBe(2)
    expect(m.y).toBeGreaterThan(0)
    walk(m, 3, [], pass)
    expect(m.d).toBe(-1)
  })
  it('máy khác đoán đúng đường đi từ các tin thưa thớt', () => {
    const rnd = lcg(7)
    const w = derive(3, [])
    const evs: Ev[] = []
    let msg: MoveMsg = { ...still(0), t: 0, n: 0, v: 0 }
    let sends = 0
    const ctx: Ctx = { world: () => w, emit: (e) => void evs.push({ ...e, id: 'x' }), send: (_, m) => ((msg = m), sends++), occupied: () => new Set(), ghosts: false }
    const p = new Pilot(0, still(0))
    let want: number[] = []
    let worst = 0
    for (let t = 0; t < 20_000; t += 16) {
      if (rnd() < 0.05) want = [Math.floor(rnd() * 4)]
      p.step(ctx, t, 16, want)
      const a = posOf(p.mv)
      const b = posOf(predict(msg, t, livePass(w, t)))
      worst = Math.max(worst, Math.abs(a.x - b.x) + Math.abs(a.y - b.y))
    }
    expect(worst).toBeLessThan(0.9)
    expect(sends / 20).toBeLessThan(8)
  })
  it('đứng trên bom vừa đặt thì đi ra được nhưng không quay lại được', () => {
    const seed = seedWhere(() => true)
    const w = derive(seed, [bomb('a', 0, 0, 0)])
    const m = still(0)
    walk(m, 1, [1], livePass(w, 10))
    expect(m.x).toBe(1)
    walk(m, 1, [3], livePass(w, 20))
    expect(m.x).toBe(1)
  })
})

describe('nhân vật', () => {
  /** Chạy một nhân vật với nhật ký cho trước */
  function solo(seed: number, evs: Ev[], from: number, t0: number, ms: number, want: number[], ghosts = false) {
    let w = derive(seed, evs)
    const ctx: Ctx = {
      world: () => w,
      emit(e) {
        evs.push({ ...e, id: 'z' + String(evs.length).padStart(3, '0') })
        w = derive(seed, evs)
      },
      send: () => {},
      occupied: () => new Set([6]),
      ghosts,
    }
    const p = new Pilot(0, still(from))
    for (let t = t0; t <= t0 + ms; t += 20) p.step(ctx, t, 20, want)
    return { p, ctx, evs, w: () => w }
  }
  const row = seedWhere((c) => ![1, 2, 3, 4, 5, 6].some((i) => c[i]))
  /** Sân có món đồ cho trước ở ô 2, ô 3 đến 6 trống */
  const withItem = (item: string) => {
    for (let i = 1; i < 200_000; i++) if (field(i).hidden[2] === item && ![3, 4, 5, 6].some((c) => field(i).crates[c])) return i
    throw new Error('không có')
  }
  it('đi qua đồ thì nhặt đúng một lần', () => {
    const r = solo(withItem('b'), [bomb('a', 1, 0, 0)], 1, FUSE_MS + FLAME_MS + 50, 900, [1])
    expect(r.evs.filter((e) => e.y === 'p')).toHaveLength(1)
    expect(r.w().stats[0].bombs).toBe(3)
  })
  it('có giày đá: đi vào bom thì bom lăn tới sát người đứng chắn', () => {
    const T = FUSE_MS + FLAME_MS
    // nhặt giày ở ô 2 rồi quay sang đá quả ở ô 4 về phía người ở ô 6
    const r = solo(withItem('k'), [bomb('a', 1, 0, 0), bomb('b', 1, T + 200, 4)], 1, T + 50, 900, [1])
    const k = r.evs.filter((e) => e.y === 'k')
    expect(k).toHaveLength(1)
    expect([k[0].c, k[0].to]).toEqual([4, 5])
  })
  it('nón lá đỡ một lần rồi mới bị loại', () => {
    const T = FUSE_MS + FLAME_MS
    const r = solo(withItem('s'), [bomb('a', 1, 0, 0), { id: 'p', s: 0, t: T + 10, y: 'p', c: 2 }, bomb('b', 1, T + 100, 4)], 3, T + 200, 6000, [])
    expect(r.evs.filter((e) => e.y === 'h')).toHaveLength(1)
    expect(r.w().stats[0].dead).toBe(Infinity)
    const r2 = solo(row, [bomb('b', 1, 0, 4)], 3, 0, 3000, [])
    expect(r2.w().stats[0].by).toBe(1)
    expect(r2.evs.filter((e) => e.y === 'd')).toHaveLength(1)
  })
  it('gạch rơi trúng thì bị loại; hồn ma chỉ chạy ở mép và phải chờ mới ném tiếp được', () => {
    const r = solo(row, [], 0, CLOSE_FROM - 100, 6000, [1], true)
    expect(r.w().stats[0].by).toBe(-1)
    expect(r.p.ghost).toBe(true)
    const at = cellXY(r.p.mv)
    expect(at.x < 0 || at.y < 0 || at.x >= W || at.y >= H).toBe(true)
    const t = CLOSE_FROM + 6000
    expect(r.p.bomb(r.ctx, t)).toBe(true)
    expect(r.p.bomb(r.ctx, t + 500)).toBe(false)
    expect(r.evs.at(-1)).toMatchObject({ y: 'b', g: 1 })
  })
})

/** Chơi cả hiệp bằng máy, trả về nhật ký */
function playBots(s: DBState, rnd: () => number) {
  const evs: Ev[] = []
  let w = derive(s.seed, evs)
  let sends = 0
  const pilots = s.players.map((p) => Object.assign(new Pilot(p, still(spawnOf(s, p))), { auto: true }))
  const at = (p: Pilot) => cellAt(cellXY(p.mv).x, cellXY(p.mv).y)
  const ctx: Ctx = {
    world: () => w,
    emit(e) {
      evs.push({ ...e, id: 'e' + String(evs.length).padStart(4, '0') })
      w = derive(s.seed, evs)
    },
    send: () => void sends++,
    occupied: (x) => new Set(pilots.filter((p) => p.seat !== x && !p.ghost).map(at)),
    ghosts: s.players.length > 2,
  }
  const brains = pilots.map(() => new Brain(rnd))
  let t = 0
  for (; t < CLOSE_END + 5000; t += 33) {
    pilots.forEach((p, i) => {
      const foes = new Set(pilots.filter((q) => q !== p && w.stats[q.seat].dead > t).map(at))
      brains[i].step(ctx, p, s.seed, evs, t, 33, foes)
    })
    const v = verdict(s, w, t)
    if (v) return { v, t, evs, sends, w }
  }
  throw new Error('hiệp không kết thúc')
}

describe('máy chơi với nhau', () => {
  it('hiệp nào cũng kết thúc, ghi ít', () => {
    const rnd = lcg(11)
    const len: number[] = []
    const why = { self: 0, foe: 0, wall: 0 }
    for (const n of [2, 3, 4, 4, 4, 4, 3, 2, 4, 4, 2, 2]) {
      const s = DatBom.newState([0, 1, 2, 3].slice(0, n), rnd, { now: 1000 })
      const r = playBots(s, rnd)
      len.push(Math.round(r.t / 1000))
      for (const p of s.players) if (r.w.stats[p].dead < Infinity) why[r.w.stats[p].by < 0 ? 'wall' : r.w.stats[p].by === p ? 'self' : 'foe']++
      expect(r.sends / n / (r.t / 1000)).toBeLessThan(6)
      expect(r.evs.length).toBeLessThan(500)
      expect(derive(s.seed, [...r.evs].reverse())).toEqual(derive(s.seed, r.evs))
    }
    if (process.env.SHOW) console.log('giây mỗi hiệp', len, why)
  }, 60_000)
})

describe('trận nhiều hiệp', () => {
  const rnd = lcg(5)
  const s0 = DatBom.newState([0, 2], rnd, { now: 10_000, need: 2, bots: [2] })
  it('dựng lại được sau khi qua Firebase', () => {
    const raw = JSON.parse(JSON.stringify(s0))
    raw.wins = { 0: 0, 2: 0 }
    delete raw.bots
    expect(normalize(raw)).toEqual({ ...s0, bots: [] })
    expect(normalize(null).players).toEqual([])
  })
  it('chốt hiệp một lần, đủ hiệp thì xong trận', () => {
    const end = (s: DBState, winner: number) => DatBom.apply(s, 0, { t: 'end', rid: s.rid, now: s.t0 + 9000, winner, kills: [1, 0, 0, 0] }, rnd)!
    const a = end(s0, 0)
    expect(a.phase).toBe('result')
    expect(DatBom.apply(a, 0, { t: 'end', rid: s0.rid, now: a.doneAt, winner: 0, kills: [] }, rnd)).toBeNull()
    expect(DatBom.apply(a, 0, { t: 'tick', now: a.doneAt + 10 }, rnd)).toBeNull()
    const b = DatBom.apply(a, 0, DatBom.bot(a, 0, rnd), rnd)!
    expect(a.t0).toBe(s0.t0)
    expect(b.t0).toBe(a.doneAt + RESULT_MS + READY_MS)
    expect(b.rid).not.toBe(a.rid)
    expect(DatBom.apply(b, 0, { t: 'end', rid: s0.rid, now: b.t0 + 1, winner: 0, kills: [] }, rnd)).toBeNull()
    const c = end(b, 0)
    expect(c.phase).toBe('over')
    expect(DatBom.result(c)).toEqual([0, 2])
    expect(matchWinner(c)).toBe(0)
    expect(DatBom.turn(c)).toBe(-1)
  })
  it('trúng gần như cùng lúc là hoà, còn một người thì chờ chút rồi xử thắng', () => {
    const d = (s: number, t: number, by: number): Ev => ({ id: 'd' + s, s, t, y: 'd', c: 0, by })
    expect(verdict(s0, derive(1, [d(0, 5000, 2)]), 5000 + GRACE_MS - 1)).toBeNull()
    expect(verdict(s0, derive(1, [d(0, 5000, 2)]), 5000 + GRACE_MS)).toEqual({ winner: 2, kills: [0, 0, 1, 0] })
    expect(verdict(s0, derive(1, [d(0, 5000, 2), d(2, 5050, 2)]), 9000)?.winner).toBe(-1)
    expect(verdict(s0, derive(1, [d(0, 5000, 2), d(2, 5500, 0)]), 9000)?.winner).toBe(2)
  })
  it('đồ nhặt được cộng đúng, nón lá đỡ một lần', () => {
    const w = derive(1, [{ id: 'h', s: 0, t: 100, y: 'h', c: 0 }])
    expect(w.stats[0].shield).toBe(0)
    expect(w.stats[0].hitAt).toBe(100)
    expect(bombOn(w, 0, 0)).toBeUndefined()
  })
})
