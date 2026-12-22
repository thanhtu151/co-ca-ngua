// Kiểm thử luật "Ma Sói Công Sở" + fuzz
import { describe, expect, it } from 'vitest'
import {
  DAWN_MS, FEED_MAX, LOG_MAX, MaSoi, NIGHT_MS, NONE, ROLE_MS, ROLE_TABLE, SKIP, VERDICT_MS, VOTE_MS, WITCH_MS,
  aliveWith, apply, bot, checksOf, deadline, newState, normalize, result, rolesFor, turn, winnerOf,
  type MSAction, type MSState, type Role,
} from '../src/games/masoi/logic'

function mkRnd(seed: number) {
  let x = seed >>> 0 || 1
  return () => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0) / 0x100000000)
}
const T0 = 1_700_000_000_000

function firebaseify(x: unknown): unknown {
  // Firebase: mảng rỗng & chuỗi rỗng/undefined/null biến mất, một số mảng thành object {0:..}
  if (Array.isArray(x)) {
    if (!x.length) return undefined
    const items = x.map(firebaseify)
    if (x.length % 2 === 0) return Object.fromEntries(items.map((v, i) => [String(i), v]).filter(([, v]) => v !== undefined))
    return items
  }
  if (x && typeof x === 'object') {
    const o: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(x)) {
      const r = firebaseify(v)
      if (r !== undefined && r !== null && r !== '' && r !== false) o[k] = r
    }
    return Object.keys(o).length ? o : undefined
  }
  return x
}

/** Ván với vai cố định: roles[i] cho players[i] */
function fixed(roles: Role[], opts: Record<string, unknown> = {}): MSState {
  const players = roles.map((_, i) => i)
  const s = newState(players, mkRnd(1), { now: T0, ...opts })
  s.roles = s.roles.map((r, i) => (i < roles.length ? roles[i] : r))
  return s
}
const must = (s: MSState | null): MSState => {
  expect(s).not.toBeNull()
  return s!
}
const tickAt = (s: MSState, now: number, rnd = mkRnd(3)) => must(apply(s, s.players[0], { t: 'tick', now }, rnd))
/** Tới hạn pha hiện tại */
const expire = (s: MSState, rnd = mkRnd(3)) => tickAt(s, deadline(s), rnd)

// 0 sói, 1 tiên tri, 2 bảo vệ, 3..4 dân  (5 người)
const R5: Role[] = ['wolf', 'seer', 'guard', 'villager', 'villager']
// 0,1 sói, 2 tiên tri, 3 bảo vệ, 4 phù thuỷ, 5,6 dân  (7 người)
const R7: Role[] = ['wolf', 'wolf', 'seer', 'guard', 'witch', 'villager', 'villager']

function toNight(s: MSState) {
  s = expire(s)
  expect(s.phase).toBe('night')
  return s
}

describe('chia vai', () => {
  it('bảng vai theo số người', () => {
    const cnt = (n: number, r: Role) => ROLE_TABLE[n].filter((x) => x === r).length
    for (let n = 5; n <= 10; n++) {
      expect(ROLE_TABLE[n]).toHaveLength(n)
      expect(cnt(n, 'wolf')).toBe(n <= 6 ? 1 : n <= 9 ? 2 : 3)
      expect(cnt(n, 'seer')).toBe(1)
      expect(cnt(n, 'guard')).toBe(1)
      expect(cnt(n, 'witch')).toBe(n >= 7 ? 1 : 0)
      expect(cnt(n, 'villager')).toBe(n - cnt(n, 'wolf') - 2 - cnt(n, 'witch'))
    }
    expect(rolesFor(8)).toEqual(ROLE_TABLE[8])
  })
  it('newState gán đúng bộ vai cho đúng ghế, ghế trống không có vai', () => {
    for (let seed = 1; seed < 40; seed++) {
      const seats = [0, 2, 3, 5, 6, 7, 9].slice(0, 5 + (seed % 3))
      const s = newState(seats, mkRnd(seed), { now: T0 })
      const got = seats.map((p) => s.roles[p]).sort()
      expect(got).toEqual(rolesFor(seats.length).slice().sort())
      for (let p = 0; p < 10; p++) if (!seats.includes(p)) expect(s.roles[p]).toBe('')
      expect(s.phase).toBe('role')
      expect(s.dur).toBe(ROLE_MS)
      expect(seats.every((p) => s.alive[p] === 1)).toBe(true)
    }
  })
  it('tuỳ chọn thời gian thảo luận', () => {
    expect(newState([0, 1, 2, 3, 4], mkRnd(1), { daySeconds: 60 }).daySec).toBe(60)
    expect(newState([0, 1, 2, 3, 4], mkRnd(1), { daySeconds: 90 }).daySec).toBe(90)
    expect(newState([0, 1, 2, 3, 4], mkRnd(1), { daySeconds: 5 }).daySec).toBe(75)
  })
  it('xáo vai thật sự ngẫu nhiên theo seed', () => {
    const wolfSeats = new Set<number>()
    for (let seed = 1; seed < 60; seed++) wolfSeats.add(newState([0, 1, 2, 3, 4], mkRnd(seed)).roles.indexOf('wolf'))
    expect(wolfSeats.size).toBe(5)
  })
})

describe('đêm', () => {
  it('sói cắn, sáng công bố người chết kèm vai', () => {
    let s = toNight(fixed(R5))
    s = must(apply(s, 0, { t: 'night', target: 3, now: T0 + 9000 }, mkRnd(1)))
    s = must(apply(s, 1, { t: 'night', target: 0, now: T0 + 9100 }, mkRnd(1)))
    expect(checksOf(s, 1).get(0)).toBe(true) // tiên tri thấy ngay
    s = must(apply(s, 2, { t: 'night', target: 4, now: T0 + 9200 }, mkRnd(1)))
    // mọi người có việc đã làm xong → sang sáng sớm
    expect(s.phase).toBe('dawn')
    expect(s.t0).toBe(T0 + 9200)
    expect(s.dur).toBe(DAWN_MS)
    expect(s.deaths).toEqual([3])
    expect(s.alive[3]).toBe(0)
    expect(s.feed.at(-1)).toMatchObject({ k: 'death', seat: 3, role: 'villager' })
    s = expire(s)
    expect(s.phase).toBe('day')
  })
  it('bảo vệ cứu được nạn nhân → đêm bình yên', () => {
    let s = toNight(fixed(R5))
    s = must(apply(s, 0, { t: 'night', target: 3, now: T0 + 9000 }, mkRnd(1)))
    s = must(apply(s, 2, { t: 'night', target: 3, now: T0 + 9000 }, mkRnd(1)))
    s = expire(s)
    expect(s.phase).toBe('dawn')
    expect(s.deaths).toEqual([])
    expect(s.feed.at(-1)).toMatchObject({ k: 'peace' })
  })
  it('bảo vệ không được che cùng người hai đêm liền, được tự che', () => {
    let s = toNight(fixed(R5))
    s = must(apply(s, 2, { t: 'night', target: 2, now: T0 + 9000 }, mkRnd(1)))
    s = expire(s) // dawn
    s = expire(s) // day
    s = expire(s) // vote
    s = expire(s) // verdict (không ai bị loại)
    expect(s.out).toBe(-1)
    s = expire(s)
    expect(s.phase).toBe('night')
    expect(s.night).toBe(2)
    expect(apply(s, 2, { t: 'night', target: 2, now: s.t0 + 1 }, mkRnd(1))).toBeNull()
    expect(apply(s, 2, { t: 'night', target: 3, now: s.t0 + 1 }, mkRnd(1))).not.toBeNull()
  })
  it('đa số phiếu sói; hoà thì chọn ngẫu nhiên trong nhóm hoà', () => {
    const R8: Role[] = ['wolf', 'wolf', 'seer', 'guard', 'villager', 'villager', 'villager', 'villager']
    let s = toNight(fixed(R8))
    s = must(apply(s, 0, { t: 'night', target: 5, now: T0 + 9000 }, mkRnd(1)))
    s = must(apply(s, 1, { t: 'night', target: 5, now: T0 + 9000 }, mkRnd(1)))
    expect(expire(s).deaths).toEqual([5])
    s = must(apply(s, 1, { t: 'night', target: 6, now: T0 + 9100 }, mkRnd(1))) // đổi ý → hoà 5/6
    const got = new Set<number>()
    for (let seed = 1; seed < 40; seed++) got.add(expire(s, mkRnd(seed)).deaths[0])
    expect([...got].sort()).toEqual([5, 6])
  })
  it('sói không cắn sói, không bỏ phiếu cho người chết; dân không có hành động đêm', () => {
    const s = toNight(fixed(R7))
    expect(apply(s, 0, { t: 'night', target: 1, now: T0 + 9000 }, mkRnd(1))).toBeNull()
    expect(apply(s, 5, { t: 'night', target: 2, now: T0 + 9000 }, mkRnd(1))).toBeNull()
    expect(apply(s, 4, { t: 'night', target: 2, now: T0 + 9000 }, mkRnd(1))).toBeNull() // phù thuỷ chờ bước riêng
    expect(apply(s, 2, { t: 'night', target: 2, now: T0 + 9000 }, mkRnd(1))).toBeNull() // tiên tri không soi mình
    const s2 = must(apply(s, 2, { t: 'night', target: 5, now: T0 + 9000 }, mkRnd(1)))
    expect(apply(s2, 2, { t: 'night', target: 6, now: T0 + 9000 }, mkRnd(1))).toBeNull() // soi 1 lần/đêm
  })
  it('không sói nào chọn khi hết giờ → vẫn cắn ngẫu nhiên một người không phải sói', () => {
    const s = expire(toNight(fixed(R5)))
    expect(s.phase).toBe('dawn')
    expect(s.deaths).toHaveLength(1)
    expect(s.roles[s.deaths[0]]).not.toBe('wolf')
  })
  it('kết quả soi chỉ nằm trong ghi chú riêng của tiên tri', () => {
    let s = toNight(fixed(R7))
    s = must(apply(s, 2, { t: 'night', target: 5, now: T0 + 9000 }, mkRnd(1)))
    expect(checksOf(s, 2).get(5)).toBe(false)
    for (const p of [0, 1, 3, 4, 5, 6]) expect(checksOf(s, p).size).toBe(0)
    expect(JSON.stringify(s.feed)).not.toContain('check')
  })
})

describe('phù thuỷ', () => {
  function witchStep(bite: number, guard = -1): MSState {
    let s = toNight(fixed(R7))
    s = must(apply(s, 0, { t: 'night', target: bite, now: T0 + 9000 }, mkRnd(1)))
    s = must(apply(s, 1, { t: 'night', target: bite, now: T0 + 9000 }, mkRnd(1)))
    s = must(apply(s, 2, { t: 'night', target: 0, now: T0 + 9000 }, mkRnd(1)))
    s = must(apply(s, 3, { t: 'night', target: guard >= 0 ? guard : 3, now: T0 + 9500 }, mkRnd(1)))
    expect(s.phase).toBe('witch')
    expect(s.dur).toBe(WITCH_MS)
    expect(s.t0).toBe(T0 + 9500)
    return s
  }
  it('thấy người sắp chết, cứu được', () => {
    let s = witchStep(5)
    expect(s.priv[4].at(-1)).toMatchObject({ k: 'victim', target: 5 })
    expect(s.priv[5]).toHaveLength(0)
    s = must(apply(s, 4, { t: 'witch', heal: true, now: T0 + 10_000 }, mkRnd(1)))
    expect(s.phase).toBe('dawn')
    expect(s.deaths).toEqual([])
    expect(s.healLeft).toBe(0)
  })
  it('bảo vệ đã cứu thì phù thuỷ thấy "không ai" và không cứu được', () => {
    const s = witchStep(5, 5)
    expect(s.victim).toBe(-1)
    expect(s.priv[4].at(-1)).toMatchObject({ k: 'victim', target: -1 })
    expect(apply(s, 4, { t: 'witch', heal: true, now: T0 + 10_000 }, mkRnd(1))).toBeNull()
  })
  it('đầu độc: chết thêm một người; mỗi bình chỉ một lần; không tự đầu độc', () => {
    let s = witchStep(5)
    expect(apply(s, 4, { t: 'witch', poison: 4, now: T0 + 10_000 }, mkRnd(1))).toBeNull()
    s = must(apply(s, 4, { t: 'witch', poison: 0, now: T0 + 10_000 }, mkRnd(1)))
    expect(s.deaths).toEqual([0, 5])
    expect(s.poisonLeft).toBe(0)
    expect(s.healLeft).toBe(1)
    // chạy tới đêm 2 và thử dùng lại bình độc
    while (s.phase !== 'witch' && s.phase !== 'over') s = expire(s)
    expect(s.phase).toBe('witch')
    expect(apply(s, 4, { t: 'witch', poison: 6, now: s.t0 + 1 }, mkRnd(1))).toBeNull()
  })
  it('dùng cả hai bình cùng đêm', () => {
    let s = witchStep(5)
    s = must(apply(s, 4, { t: 'witch', heal: true, poison: 1, now: T0 + 10_000 }, mkRnd(1)))
    expect(s.deaths).toEqual([1])
  })
  it('phù thuỷ chết thì bỏ bước phù thuỷ', () => {
    let s = toNight(fixed(R7))
    s.alive[4] = 0
    s = expire(s)
    expect(s.phase).toBe('dawn')
  })
})

describe('bỏ phiếu ban ngày', () => {
  function toVote(roles = R7): MSState {
    let s = toNight(fixed(roles))
    s = must(apply(s, 3, { t: 'night', target: 2, now: T0 + 9000 }, mkRnd(1)))
    s = must(apply(s, 0, { t: 'night', target: 6, now: T0 + 9000 }, mkRnd(1)))
    s = must(apply(s, 1, { t: 'night', target: 6, now: T0 + 9000 }, mkRnd(1)))
    s = expire(s) // → witch hoặc dawn
    while (s.phase !== 'vote') s = expire(s)
    return s
  }
  const allVote = (s: MSState, votes: Record<number, number>) => {
    for (const [p, t] of Object.entries(votes)) s = must(apply(s, +p, { t: 'vote', target: t, now: s.t0 + 100 }, mkRnd(1)))
    return s
  }
  it('đa số bị loại, công bố vai', () => {
    let s = toVote()
    expect(s.dur).toBe(VOTE_MS)
    s = allVote(s, { 0: 5, 1: 5, 2: 0, 3: 0, 4: 0, 5: 0 })
    expect(s.phase).toBe('verdict') // tất cả người sống đã bỏ phiếu → kết thúc sớm
    expect(s.dur).toBe(VERDICT_MS)
    expect(s.out).toBe(0)
    expect(s.alive[0]).toBe(0)
    expect(s.tally[0]).toBe(4)
    expect(s.feed.at(-1)).toMatchObject({ k: 'out', seat: 0, role: 'wolf', votes: 4 })
  })
  it('hoà → không ai bị loại; bỏ qua nhiều hơn → không ai', () => {
    let s = toVote()
    s = allVote(s, { 0: 5, 1: 5, 2: 0, 3: 0, 4: SKIP, 5: SKIP })
    expect(s.out).toBe(-1)
    expect(s.feed.at(-1)).toMatchObject({ k: 'noout' })
    s = toVote()
    s = allVote(s, { 0: 5, 1: SKIP, 2: SKIP })
    s = expire(s)
    expect(s.out).toBe(-1)
    s = toVote()
    s = allVote(s, { 0: 5, 1: 5, 2: SKIP })
    s = expire(s)
    expect(s.out).toBe(5)
  })
  it('không tự bầu mình, không bầu người chết; người chết không hành động', () => {
    const s = toVote()
    expect(apply(s, 0, { t: 'vote', target: 0, now: s.t0 + 1 }, mkRnd(1))).toBeNull()
    expect(apply(s, 0, { t: 'vote', target: 6, now: s.t0 + 1 }, mkRnd(1))).toBeNull()
    expect(apply(s, 6, { t: 'vote', target: 0, now: s.t0 + 1 }, mkRnd(1))).toBeNull()
    expect(apply(s, 6, { t: 'ready', now: s.t0 + 1 }, mkRnd(1))).toBeNull()
    expect(apply(s, 0, { t: 'vote', target: 9, now: s.t0 + 1 }, mkRnd(1))).toBeNull()
  })
  it('đổi phiếu được, phiếu sau cùng được tính', () => {
    let s = toVote()
    s = allVote(s, { 0: 5 })
    s = allVote(s, { 0: 2 })
    expect(s.pick[0]).toBe(2)
    expect(apply(s, 0, { t: 'vote', target: 2, now: s.t0 + 1 }, mkRnd(1))).toBeNull()
  })
})

describe('thắng thua', () => {
  it('dân thắng khi loại hết sói', () => {
    let s = toNight(fixed(R5))
    s = must(apply(s, 0, { t: 'night', target: 3, now: T0 + 9000 }, mkRnd(1)))
    s = expire(s)
    while (s.phase !== 'vote') s = expire(s)
    for (const p of [1, 2, 4]) s = must(apply(s, p, { t: 'vote', target: 0, now: s.t0 + 10 }, mkRnd(1)))
    s = must(apply(s, 0, { t: 'vote', target: 1, now: s.t0 + 10 }, mkRnd(1)))
    expect(s.phase).toBe('verdict')
    expect(result(s)).toBeNull() // còn đang công bố
    s = expire(s)
    expect(s.phase).toBe('over')
    expect(s.winner).toBe('village')
    expect(result(s)).toEqual([1, 2, 3, 4, 0])
    expect(turn(s)).toBe(-1)
    expect(apply(s, 1, { t: 'ready', now: s.t0 + 1 }, mkRnd(1))).toBeNull()
    expect(tickAt(s, s.t0 + 99_999)).toBe(s)
  })
  it('sói thắng khi số sói ≥ số người còn lại', () => {
    let s = toNight(fixed(R5))
    s = must(apply(s, 0, { t: 'night', target: 3, now: T0 + 9000 }, mkRnd(1)))
    s = expire(s)
    while (s.phase !== 'vote') s = expire(s)
    for (const p of [0, 1, 2]) s = must(apply(s, p, { t: 'vote', target: 4, now: s.t0 + 10 }, mkRnd(1)))
    s = expire(expire(s)) // verdict → night 2
    expect(s.phase).toBe('night')
    s = must(apply(s, 0, { t: 'night', target: 1, now: s.t0 + 10 }, mkRnd(1)))
    s = expire(s)
    expect(s.deaths).toEqual([1])
    expect(winnerOf(s)).toBe('wolf')
    s = expire(s)
    expect(s.phase).toBe('over')
    expect(s.winner).toBe('wolf')
    expect(result(s)![0]).toBe(0)
    expect(s.feed.at(-1)).toMatchObject({ k: 'win', team: 'wolf' })
  })
})

describe('đồng hồ & sẵn sàng', () => {
  it('tick trước hạn không đổi gì (trả lại đúng object); tick lặp lại idempotent', () => {
    const s = fixed(R5)
    expect(tickAt(s, T0 + 100)).toBe(s)
    const a = tickAt(s, T0 + ROLE_MS)
    expect(a.phase).toBe('night')
    expect(a.dur).toBe(NIGHT_MS)
    expect(tickAt(a, T0 + ROLE_MS)).toBe(a)
    expect(tickAt(a, T0 + ROLE_MS + 5)).toBe(a)
  })
  it('đồng hồ bắt đầu ở hành động đầu tiên khi newState không có now', () => {
    const s = newState([0, 1, 2, 3, 4], mkRnd(1))
    expect(s.t0).toBe(0)
    const a = tickAt(s, T0)
    expect(a.t0).toBe(T0)
    expect(a.phase).toBe('role')
  })
  it('mọi người sẵn sàng → kết thúc sớm pha xem vai và pha thảo luận', () => {
    let s = fixed(R5)
    for (const p of [0, 1, 2, 3]) s = must(apply(s, p, { t: 'ready', now: T0 + 1000 }, mkRnd(1)))
    expect(s.phase).toBe('role')
    expect(apply(s, 0, { t: 'ready', now: T0 + 1000 }, mkRnd(1))).toBeNull()
    s = must(apply(s, 4, { t: 'ready', now: T0 + 2000 }, mkRnd(1)))
    expect(s.phase).toBe('night')
    expect(s.t0).toBe(T0 + 2000)
    s = must(apply(s, 0, { t: 'night', target: 3, now: T0 + 3000 }, mkRnd(1)))
    s = expire(expire(s))
    expect(s.phase).toBe('day')
    for (const p of [0, 1, 2]) s = must(apply(s, p, { t: 'ready', now: s.t0 + 10 }, mkRnd(1)))
    expect(s.phase).toBe('day')
    s = must(apply(s, 4, { t: 'ready', now: s.t0 + 10 }, mkRnd(1)))
    expect(s.phase).toBe('vote') // người chết (3) không cần sẵn sàng
  })
  it('hành động sai loại / thiếu now bị từ chối', () => {
    const s = fixed(R5)
    expect(apply(s, 0, { t: 'ready' } as unknown as MSAction, mkRnd(1))).toBeNull()
    expect(apply(s, 0, { t: 'night', target: 1, now: T0 + 1 }, mkRnd(1))).toBeNull()
    expect(apply(s, 0, { t: 'vote', target: 1, now: T0 + 1 }, mkRnd(1))).toBeNull()
    expect(apply(s, 7, { t: 'ready', now: T0 + 1 }, mkRnd(1))).toBeNull()
    expect(apply(s, 0, { t: 'zzz', now: T0 + 1 } as unknown as MSAction, mkRnd(1))).toBeNull()
  })
  it('apply không sửa trạng thái cũ', () => {
    const s = toNight(fixed(R5))
    const snap = JSON.stringify(s)
    apply(s, 0, { t: 'night', target: 3, now: T0 + 9000 }, mkRnd(1))
    expect(JSON.stringify(s)).toBe(snap)
  })
})

describe('máy', () => {
  it('ghế máy nghĩ một lúc rồi mới hành động, mỗi máy một lúc khác nhau', () => {
    let s = newState([0, 1, 2, 3, 4], mkRnd(5), { now: T0, bots: [1, 2, 3, 4] })
    const at = [1, 2, 3, 4].map((p) => {
      expect(bot(s, p, mkRnd(1), T0 + 1000).t).toBe('tick')
      let t = T0
      while (bot(s, p, mkRnd(1), t).t === 'tick') t += 100
      s = must(apply(s, p, bot(s, p, mkRnd(1), t), mkRnd(1)))
      return t - T0
    })
    expect(Math.max(...at)).toBeLessThan(6000)
    expect(new Set(at).size).toBeGreaterThan(1)
    s = must(apply(s, 0, { t: 'ready', now: T0 + 500 }, mkRnd(1)))
    expect(s.night).toBe(1)
    if (s.phase === 'night') for (const p of [1, 2, 3, 4]) {
      const r = s.roles[p]
      if (r !== 'wolf' && r !== 'seer' && r !== 'guard') continue
      expect(s.pick[p]).toBe(NONE)
      expect(bot(s, p, mkRnd(1), s.t0 + 3000).t).toBe('tick')
      expect(bot(s, p, mkRnd(1), s.t0 + 12_500).t).toBe('night')
    }
  })
  it('hết giờ cho người thật luôn là tick tại hạn; truyền now thì máy đi thay', () => {
    const s = toNight(fixed(R5))
    expect(bot(s, 0, mkRnd(1))).toEqual({ t: 'tick', now: deadline(s) })
    const a = bot(s, 0, mkRnd(1), s.t0 + 13_000)
    expect(a.t).toBe('night')
    const n = must(apply(s, 0, a, mkRnd(1)))
    expect(n.roles[n.pick[0]]).not.toBe('wolf')
    const v = bot(s, 3, mkRnd(1), s.t0 + 13_000) // dân: không có việc ban đêm
    expect(v.t).toBe('tick')
  })
  it('tiên tri máy bầu người đã soi ra sói', () => {
    let s = toNight(fixed(R5))
    s = must(apply(s, 1, { t: 'night', target: 0, now: T0 + 9000 }, mkRnd(1)))
    s = must(apply(s, 0, { t: 'night', target: 3, now: T0 + 9000 }, mkRnd(1)))
    while (s.phase !== 'vote') s = expire(s)
    for (let i = 0; i < 10; i++) expect(bot(s, 1, mkRnd(i), s.t0 + 14_000)).toMatchObject({ t: 'vote', target: 0 })
  })
})

describe('normalize', () => {
  it('khứ hồi qua dữ liệu kiểu Firebase', () => {
    let s = newState([0, 1, 3, 4, 6, 7, 8], mkRnd(9), { now: T0 })
    const rnd = mkRnd(11)
    for (let i = 0; i < 25 && s.phase !== 'over'; i++) {
      const fb = JSON.parse(JSON.stringify(firebaseify(s) ?? {}))
      expect(normalize(fb)).toEqual(s)
      for (const p of s.players) {
        const a = bot(s, p, rnd, (s.t0 || T0) + 50)
        s = apply(s, p, a, rnd) ?? s
      }
      s = apply(s, 0, bot(s, 0, rnd), rnd) ?? s
    }
    expect(normalize(JSON.parse(JSON.stringify(firebaseify(s) ?? {})))).toEqual(s)
  })
  it('dữ liệu rác không làm sập', () => {
    for (const raw of [null, undefined, 3, 'x', [], {}, { players: { 0: 1, 1: 'a' }, phase: 'zzz', priv: { 3: { 0: { k: 'check' } } } }]) {
      const s = normalize(raw)
      expect(s.roles).toHaveLength(10)
      expect(s.priv).toHaveLength(10)
      expect(turn(s)).toBeLessThan(10)
    }
  })
})

describe('fuzz', () => {
  it('1.500 ván 5–10 người luôn kết thúc, bất biến luôn đúng', () => {
    let wolfWins = 0
    let villageWins = 0
    for (let g = 0; g < 1500; g++) {
      const rnd = mkRnd(1000 + g)
      const n = 5 + (g % 6)
      const all = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
      const seats = all.filter(() => rnd() < 0.8).concat(all).filter((v, i, a) => a.indexOf(v) === i).slice(0, n).sort((a, b) => a - b)
      const bots = seats.filter(() => rnd() < 0.5)
      let s = newState(seats, rnd, { now: T0, bots, daySeconds: [60, 75, 90][g % 3] })
      let now = T0
      const wolves0 = seats.filter((p) => s.roles[p] === 'wolf').length
      let steps = 0
      while (s.phase !== 'over') {
        steps++
        expect(steps).toBeLessThan(4000)
        const prevSeq = s.seq
        const prevAlive = s.alive.slice()
        const r = rnd()
        now += Math.floor(rnd() * 4000)
        if (r < 0.35) {
          // người chơi ngẫu nhiên làm hành động ngẫu nhiên (có thể sai luật)
          const p = Math.floor(rnd() * 10)
          const kinds: MSAction[] = [
            { t: 'night', target: Math.floor(rnd() * 11) - 1, now },
            { t: 'witch', heal: rnd() < 0.5, poison: rnd() < 0.3 ? Math.floor(rnd() * 10) : undefined, now },
            { t: 'vote', target: Math.floor(rnd() * 11) - 1, now },
            { t: 'ready', now },
          ]
          const a = kinds[Math.floor(rnd() * kinds.length)]
          const n2 = apply(s, p, a, rnd)
          if (n2) {
            expect(s.alive[p]).toBe(1) // chỉ người sống mới hành động được
            s = n2
          }
        } else if (r < 0.7) {
          const p = s.players[Math.floor(rnd() * s.players.length)]
          s = apply(s, p, bot(s, p, rnd, now), rnd) ?? s
        } else {
          const dl = deadline(s)
          if (dl > now) now = r < 0.85 ? dl : now
          const t = turn(s)
          s = apply(s, t, bot(s, t, rnd), rnd) ?? s // hết giờ
          s = apply(s, t, { t: 'tick', now }, rnd) ?? s
        }
        // bất biến
        const s2 = normalize(JSON.parse(JSON.stringify(s)))
        expect(s2).toEqual(s)
        expect(s.seq).toBeGreaterThanOrEqual(prevSeq)
        for (const p of seats) if (prevAlive[p] === 0) expect(s.alive[p]).toBe(0) // không ai sống lại
        expect(s.feed.length).toBeLessThanOrEqual(FEED_MAX)
        expect(s.log.length).toBeLessThanOrEqual(LOG_MAX)
        expect(aliveWith(s, 'wolf').length).toBeLessThanOrEqual(wolves0)
        expect(s.healLeft + s.poisonLeft).toBeLessThanOrEqual(2)
        if (s.phase !== 'over') {
          expect(winnerOf(s) === '' || s.phase === 'dawn' || s.phase === 'verdict').toBe(true)
          expect(turn(s)).toBeGreaterThanOrEqual(0)
        }
      }
      const res = result(s)!
      expect(res.slice().sort((a, b) => a - b)).toEqual(seats)
      expect(winnerOf(s) || 'wolf').toBe(s.winner) // hoặc quá số đêm tối đa (sói thắng)
      if (s.winner === 'wolf') wolfWins++
      else villageWins++
    }
    expect(wolfWins).toBeGreaterThan(50)
    expect(villageWins).toBeGreaterThan(50)
  }, 120_000)
  it('def gọn', () => {
    expect(MaSoi.id).toBe('masoi')
    expect(MaSoi.minPlayers).toBe(5)
    expect(MaSoi.maxPlayers).toBe(10)
  })
})
