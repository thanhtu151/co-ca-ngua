import { describe, expect, it } from 'vitest'
import {
  BUS_FARE, LIMIT, REVIVE_CASH, SALARY, SETS_TO_WIN, START_CASH, TiPhu, alive, allKnow, allVisit, bot, visitKey, deadline, duelWinner, knowsKey, minBid, rentOf, result, setsOf, takePrice, waiting, worth,
  type TPAction, type TPState,
} from '../src/games/tiphu/logic'
import { N, WORLDS, groupTiles, worldOf } from '../src/games/tiphu/map'

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const TILES = worldOf(0).tiles
const BUS = 21
const T = 1_000_000
const fresh = (n = 3, rounds = 12) => TiPhu.newState(Array.from({ length: n }, (_, i) => i), rng(1), { now: T, rounds, fx: true })
/** Đi qua Firebase: bỏ mảng rỗng, mảng thành object */
function wire(x: unknown): unknown {
  if (Array.isArray(x)) return x.length ? Object.fromEntries(x.map((v, i) => [i, wire(v)])) : undefined
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, wire(v)]).filter(([, v]) => v !== undefined))
  return x
}
function must(s: TPState, seat: number, a: TPAction, rnd = rng(5)) {
  const n = TiPhu.apply(s, seat, a, rnd)
  expect(n, JSON.stringify(a) + ' ở pha ' + s.phase).not.toBeNull()
  return n!
}
function check(s: TPState) {
  const bad = (m: string) => {
    throw new Error(m + ' ' + JSON.stringify(s))
  }
  for (const p of s.order) {
    if (!(s.cash[p] >= 0 && Number.isInteger(s.cash[p]))) bad('tiền sai')
    if (!(s.pos[p] >= 0 && s.pos[p] < N)) bad('vị trí sai')
  }
  s.own.forEach((o, i) => {
    if (o >= 0 ? s.out[o] || !worldOf(s.map).tiles[i].price : s.lvl[i] !== 0) bad('đất sai ' + i)
  })
  if (s.phase !== 'over' && (!waiting(s).length || s.out[s.cur] || s.until <= 0)) bad('ván kẹt')
}
/** Máy chơi trọn ván theo nhịp 500ms như trên phòng thật */
export function playOut(n: number, seed: number, rounds = 12, lazy: number[] = [], map = 0) {
  const r = rng(seed)
  let s = TiPhu.newState(Array.from({ length: n }, (_, i) => i), r, { now: T, rounds, map, fx: seed % 7 !== 0, visit: seed % 3 !== 0 })
  let now = T
  let acts = 0
  while (s.phase !== 'over') {
    now += 500
    if (now > T + 3 * 3600_000) throw new Error('ván không kết thúc')
    for (const p of s.order) {
      if (lazy.includes(p)) continue
      const a = bot(s, p, r, now)
      if (a.t === 'tick') continue
      const x = TiPhu.apply(s, p, a, r)
      if (!x) throw new Error('máy đi sai: ' + JSON.stringify(a) + s.phase)
      s = TiPhu.normalize(wire(x))
      if (JSON.stringify(TiPhu.normalize(JSON.parse(JSON.stringify(x)))) !== JSON.stringify(s)) throw new Error('normalize sai')
      check(s)
      acts++
    }
    if (s.phase !== 'over' && now >= deadline(s)) {
      s = TiPhu.apply(s, s.cur, { t: 'tick', now }, r)!
      check(s)
    }
  }
  return { s, ms: now - T, acts }
}

describe('Tỉ Phú Xuyên Việt', () => {
  it('bản đồ nào cũng 28 ô, 8 vùng mỗi vùng 2 ô, 3 hàng rong, đủ ô đặc biệt', () => {
    WORLDS.forEach((w, m) => {
      expect(w.tiles).toHaveLength(N)
      expect(w.zones).toHaveLength(8)
      for (let g = 0; g < 8; g++) expect(groupTiles(m, g)).toHaveLength(2)
      expect(new Set(w.tiles.filter((t) => t.price).map((t) => t.name)).size).toBe(19)
      expect(w.tiles[0].k).toBe('start')
      for (const k of ['jam', 'pot', 'bus', 'tax']) expect(w.tiles.filter((t) => t.k === k)).toHaveLength(1)
    })
    expect(TiPhu.newState([0, 1], rng(1), { map: 2, fx: true }).map).toBe(2)
    expect(TiPhu.newState([0, 1], rng(1), { map: 9, fx: true }).map).toBe(0)
  })

  it('hàng trăm ván máy chơi đều kết thúc, trạng thái luôn hợp lệ', () => {
    for (let seed = 0; seed < 150; seed++) {
      const n = 2 + (seed % 5)
      const { s } = playOut(n, seed, 12, [], seed % WORLDS.length)
      const rank = result(s)!
      expect([...rank].sort()).toEqual([...s.order].sort())
      expect(s.round).toBeLessThanOrEqual(12)
      if (s.why === 'sets') expect(setsOf(s, s.winner)).toBeGreaterThanOrEqual(SETS_TO_WIN)
      if (s.why === 'rounds') for (const p of alive(s)) expect(worth(s, rank[0])).toBeGreaterThanOrEqual(worth(s, p))
    }
  }, 60_000)

  it('còn người mở trang bản cũ thì cả ván giữ luật cũ', () => {
    const seats = [{ id: 'an' }, { id: 'bot-1', bot: true }, null, { id: 'binh' }]
    expect(allKnow(seats, { [knowsKey('an')]: true })).toBe(false)
    expect(allKnow(seats, { [knowsKey('an')]: true, [knowsKey('binh')]: true })).toBe(true)
    // ván đang dở từ bản cũ không ghi fx: tiền thuê, vốn, chuyến xe y như lúc vào ván
    const { fx: _fx, map: _map, ...old } = TiPhu.newState([0, 1], rng(1), { now: T, map: 2 })
    const s = TiPhu.normalize(wire(old))
    expect([s.fx, s.map, s.cash[0]]).toEqual([false, 0, 1200])
    s.own[27] = 1
    expect([0, 1, 2, 3].map((l) => rentOf({ ...s, lvl: s.lvl.map((x, i) => (i === 27 ? l : x)) }, 27))).toEqual([180, 450, 860, 1350])
    Object.assign(s, { phase: 'bus', tile: BUS, until: T + 9000 })
    s.pos[s.cur] = BUS
    const a = must(s, s.cur, { t: 'go', tile: 10, now: T })
    expect([a.cash[s.cur], a.mv.dir]).toEqual([1200 - BUS_FARE, 0])
  })

  it('chỉ xây được khi dừng ở đất của mình; phòng còn tab bản trước thì giữ luật cũ', () => {
    const seats = [{ id: 'an' }, { id: 'bot-1', bot: true }, { id: 'binh' }]
    const opts = { [knowsKey('an')]: true, [knowsKey('binh')]: true, [visitKey('an')]: true }
    expect([allKnow(seats, opts), allVisit(seats, opts)]).toEqual([true, false])
    expect(allVisit(seats, { ...opts, [visitKey('binh')]: true })).toBe(true)

    const make = (visit: boolean) => {
      const s = TiPhu.newState([0, 1], rng(1), { now: T, fx: true, visit })
      s.own[1] = s.cur
      return s
    }
    const old = must(make(false), make(false).cur, { t: 'build', tile: 1, now: T })
    expect(old.lvl[1]).toBe(1)
    const s = TiPhu.normalize(wire(make(true)))
    expect(s.visit).toBe(true)
    expect(TiPhu.apply(s, s.cur, { t: 'build', tile: 1, now: T }, rng(1))).toBeNull()
    Object.assign(s, { phase: 'up', tile: 1 })
    expect(TiPhu.apply(s, s.cur, { t: 'yes', n: 4, now: T }, rng(1))).toBeNull()
    const a = must(s, s.cur, { t: 'yes', n: 2, now: T })
    expect([a.lvl[1], a.cash[s.cur]]).toEqual([2, START_CASH - 100])
    expect(TiPhu.apply({ ...s, visit: false }, s.cur, { t: 'yes', n: 2, now: T }, rng(1))).toBeNull()
  })

  it('người bỏ máy không làm ván đứng', () => {
    for (let seed = 0; seed < 8; seed++) expect(playOut(3, seed, 8, [0, 1]).s.phase).toBe('over')
    const s = fresh(2)
    s.idle[s.cur] = 2
    const n = must({ ...s, until: T }, s.cur, { t: 'tick', now: T + 1 })
    expect(n.phase).not.toBe('over')
  })

  it('không đi được khi chưa tới lượt hoặc sai pha', () => {
    const s = fresh()
    const other = s.order[1]
    expect(TiPhu.apply(s, other, { t: 'roll', now: T }, rng(1))).toBeNull()
    expect(TiPhu.apply(s, s.cur, { t: 'yes', now: T }, rng(1))).toBeNull()
    expect(TiPhu.apply(s, s.cur, { t: 'tick', now: s.until - 1 }, rng(1))).toBeNull()
    expect(TiPhu.apply(s, 5, { t: 'guess', g: 1, now: T }, rng(1))).toBeNull()
    expect(TiPhu.apply(s, s.cur, { t: 'guess', g: 1, now: T }, rng(1))).toBeNull()
  })

  const at = (phase: TPState['phase'], tile: number, n = 3): TPState => {
    const s = fresh(n)
    s.phase = phase
    s.tile = tile
    s.pos[s.cur] = tile
    s.t0 = T
    s.until = T + LIMIT[phase]
    return s
  }

  it('mua đất, từ chối thì đấu giá cho cả phòng', () => {
    const s = at('buy', 1)
    const a = must(s, s.cur, { t: 'yes', now: T })
    expect(a.own[1]).toBe(s.cur)
    expect(a.cash[s.cur]).toBe(START_CASH - 100)

    let b = must(s, s.cur, { t: 'no', now: T })
    expect(b.phase).toBe('auction')
    const [p, q, r] = s.order
    expect(TiPhu.apply(b, q, { t: 'bid', amt: minBid(b) - 10, now: T }, rng(1))).toBeNull()
    b = must(b, q, { t: 'bid', amt: minBid(b), now: T })
    expect(TiPhu.apply(b, q, { t: 'bid', amt: minBid(b), now: T }, rng(1))).toBeNull()
    b = must(b, r, { t: 'bid', amt: 90, now: T })
    b = must(b, p, { t: 'pass', now: T })
    b = must(b, q, { t: 'pass', now: T })
    expect(b.own[1]).toBe(r)
    expect(b.cash[r]).toBe(START_CASH - 90)
    expect(b.phase).toBe('roll')
  })

  it('oẳn tù tì đổi tiền thuê, rồi được mua lại đất', () => {
    expect(duelWinner(1, 0)).toBe(1) // búa thắng kéo
    expect(duelWinner(2, 1)).toBe(1) // bao thắng búa
    expect(duelWinner(0, 2)).toBe(1) // kéo thắng bao
    expect(duelWinner(0, 1)).toBe(-1)
    expect(duelWinner(-1, 1)).toBe(-1)
    expect(duelWinner(-1, -1)).toBe(0)
    const s = at('duel', 10)
    const [p, q] = s.order
    s.own[10] = q
    const base = rentOf(s, 10)
    for (const [h, mul] of [[1, 0.5], [0, 1], [2, 1.5]] as const) {
      let a = must(s, q, { t: 'hand', h: 0, now: T })
      expect(a.phase).toBe('duel')
      expect(TiPhu.apply(a, q, { t: 'hand', h: 1, now: T }, rng(1))).toBeNull()
      a = must(a, p, { t: 'hand', h, now: T })
      expect(START_CASH - a.cash[p]).toBe(Math.round((base * mul) / 10) * 10)
      expect(a.phase).toBe('take')
      const cost = takePrice(a, 10)
      const b = must(a, p, { t: 'yes', now: T })
      expect(b.own[10]).toBe(p)
      expect(b.cash[p]).toBe(a.cash[p] - cost)
    }
  })

  it('thiếu tiền thì bán nhà đất, không đủ nữa thì phá sản', () => {
    const s = at('duel', 27)
    const [p, q] = s.order
    s.own[27] = q
    s.lvl[27] = 3
    s.own[1] = p
    s.own[26] = p
    s.lvl[26] = 3
    s.cash[p] = 700
    let a = must(s, q, { t: 'hand', h: 0, now: T })
    a = must(a, p, { t: 'hand', h: 0, now: T })
    expect(a.phase).toBe('debt')
    expect(a.debt).toBe(720)
    while (a.phase === 'debt') a = must(a, p, { t: 'sell', tile: a.own[26] === p ? 26 : 1, now: T })
    expect(a.cash[q]).toBe(START_CASH + 720)
    // hết giờ thì tự bán
    let b = must(s, s.cur, { t: 'tick', now: s.until })
    expect(b.phase).toBe('debt')
    b = must(b, p, { t: 'tick', now: b.until })
    expect(b.cash[q]).toBe(START_CASH + 720)
    s.own[26] = -1
    s.lvl[26] = 0
    s.cash[p] = 50
    const c = must(s, s.cur, { t: 'tick', now: s.until })
    expect(c.out[p]).toBe(true)
    expect(c.own.includes(p)).toBe(false)
    expect(c.cash[q]).toBe(START_CASH + 50 + 70)
  })

  it('người phá sản đoán trúng đủ thì làm lại từ đầu, chỉ một lần', () => {
    const s = fresh()
    const [, q] = s.order
    s.out[q] = true
    s.gone = [q]
    s.cash[q] = 0
    s.luck[q] = 2
    let hit = false
    for (let k = 0; k < 60 && !hit; k++) {
      const a = must(must(s, q, { t: 'guess', g: 3, now: T }), s.cur, { t: 'roll', now: T }, rng(k))
      if (a.dice[0] + a.dice[1] <= 7) {
        expect(a.out[q]).toBe(true)
        continue
      }
      hit = true
      expect(a.out[q]).toBe(false)
      expect(a.cash[q]).toBe(REVIVE_CASH)
      expect(a.gone).toEqual([])
      a.out[q] = true
      expect(TiPhu.apply(a, q, { t: 'guess', g: 1, now: T }, rng(1))).toBeNull()
    }
    expect(hit).toBe(true)
  })

  it('bến xe mất tiền vé, gom đủ 3 vùng thì thắng ngay', () => {
    const s = at('bus', BUS)
    const p = s.cur
    const a = must(s, p, { t: 'go', tile: 27, now: T })
    expect(a.cash[p]).toBe(START_CASH - BUS_FARE)
    expect(a.phase).toBe('buy')
    for (const i of [1, 3, 5, 6, 26]) a.own[i] = p
    const b = must(a, p, { t: 'yes', now: T })
    expect(b.phase).toBe('over')
    expect(b.why).toBe('sets')
    expect(result(b)![0]).toBe(p)
  })

  it('3 vòng cuối tiền thuê nhân đôi; thả cảm xúc không ảnh hưởng ván', () => {
    const s = fresh()
    s.own[10] = s.order[1]
    const base = rentOf(s, 10)
    expect(rentOf({ ...s, round: 9 }, 10)).toBe(base)
    expect(rentOf({ ...s, round: 10 }, 10)).toBe(base * 2)
    const a = must(s, s.order[2], { t: 'emote', e: 3, now: T })
    expect(a.emo[s.order[2]]).toBe(3)
    expect([a.phase, a.until, a.cur]).toEqual([s.phase, s.until, s.cur])
    expect(TiPhu.apply(a, s.order[2], { t: 'emote', e: 1, now: T + 100 }, rng(1))).toBeNull()
    expect(TiPhu.apply(s, 5, { t: 'emote', e: 1, now: T }, rng(1))).toBeNull()
  })

  it('xúc xắc ngẫu nhiên đều, người chơi không can thiệp được', () => {
    const r = rng(9)
    const seen = Array(13).fill(0)
    for (let k = 0; k < 6000; k++) {
      const [a, b] = TiPhu.apply(fresh(), fresh().cur, { t: 'roll', aim: 2, now: T } as TPAction, r)!.dice
      seen[a + b]++
    }
    for (let sum = 2; sum <= 12; sum++) expect(Math.abs(seen[sum] / 6000 - (6 - Math.abs(7 - sum)) / 36)).toBeLessThan(0.02)
  })

  it('đi xe chạy theo chiều bàn cờ, qua Xuất Phát có lương; bay thì không', () => {
    const s = at('bus', BUS)
    const p = s.cur
    const a = must(s, p, { t: 'go', tile: 10, now: T })
    expect(a.cash[p]).toBe(START_CASH - BUS_FARE + SALARY)
    expect([a.mv.dir, a.mv.to]).toEqual([1, 10])
    const fly = at('bus', 16)
    const b = must(fly, p, { t: 'go', tile: 10, now: T })
    expect(b.cash[p]).toBe(START_CASH)
    expect(b.mv.dir).toBe(0)
  })
})
