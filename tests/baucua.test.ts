// Kiểm thử luật "Bầu Cua Tết" + fuzz
import { describe, expect, it } from 'vitest'
import {
  AUTO_OPEN_MS, BET_MS, BauCua, CHIPS, CLAIM_MS, EMOTE_GAP, MIN_BANKER, OPEN_MS, RESCUE, RESULT_MS, ROLL_MS, SHAKE_WAIT_MS, START_BAL, STREAK_BONUS, SYMBOLS,
  apply, available, bot, botMove, deadline, newState, normalize, payout, result, settleSeat, stakedOf, turn,
  type BCAction, type BCState,
} from '../src/games/baucua/logic'

function mkRnd(seed: number) {
  let x = seed >>> 0 || 1
  return () => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0) / 0x100000000)
}
/** rnd trả lần lượt các giá trị cho trước (rồi lặp lại) */
function seqRnd(vals: number[]) {
  let i = 0
  return () => vals[i++ % vals.length]
}
/** giá trị rnd cho chỉ số linh vật k */
const R = (k: number) => (k + 0.5) / SYMBOLS
const T0 = 1_700_000_000_000

function firebaseify(x: unknown): unknown {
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

function must(s: BCState | null): BCState {
  expect(s).not.toBeNull()
  return s!
}
function bet(s: BCState, seat: number, sym: number, amt: number, now = s.t0 + 100) {
  return must(apply(s, seat, { t: 'bet', sym, amt, now }, mkRnd(1)))
}
/** Kết thúc pha đặt cược với 3 hột cho trước */
function rollWith(s: BCState, dice: number[]) {
  if (s.phase === 'bet') s = apply(s, -1, { t: 'tick', now: deadline(s) }, mkRnd(9))!
  expect(s.phase).toBe('open')
  const n = apply(s, -1, { t: 'tick', now: deadline(s) }, seqRnd(dice.map(R)))!
  expect(n.phase).toBe('roll')
  expect(n.last.dice).toEqual(dice)
  return n
}
/** Nhà cái xoay vòng tự lắc rồi mời đặt; giành cái thì để hết giờ (không ai giành) */
function toBet(s: BCState) {
  if (s.phase === 'shake') {
    s = must(apply(s, s.banker, { t: 'shake', now: s.t0 + 10 }, mkRnd(1)))
    s = must(apply(s, s.banker, { t: 'done', now: s.t0 + 20 }, mkRnd(1)))
  } else if (s.phase === 'claim') s = apply(s, -1, { t: 'tick', now: deadline(s) }, mkRnd(1))!
  expect(s.phase).toBe('bet')
  return s
}
/** roll → result → ván mới (lucky do rnd) */
function toNextBet(s: BCState, lucky = 0) {
  s = apply(s, -1, { t: 'tick', now: deadline(s) }, mkRnd(2))!
  expect(s.phase).toBe('result')
  s = apply(s, -1, { t: 'tick', now: deadline(s) }, seqRnd([R(lucky)]))!
  return s.phase === 'over' ? s : toBet(s)
}
function start(players: number[], opts: Record<string, unknown> = {}, lucky = 5) {
  const s = newState(players, seqRnd([R(lucky)]), { now: T0, ...opts })
  return s.phase === 'shake' ? toBet(s) : s
}

describe('trả thưởng', () => {
  it('payout cơ bản', () => {
    expect(payout(100, 0, false)).toBe(-100)
    expect(payout(100, 1, false)).toBe(100)
    expect(payout(100, 2, false)).toBe(200)
    expect(payout(100, 3, false)).toBe(300)
    expect(payout(100, 2, true)).toBe(400)
    expect(payout(100, 0, true)).toBe(-100)
    expect(payout(0, 3, true)).toBe(0)
    const b = [100, 50, 0, 0, 0, 10]
    expect(settleSeat(b, [0, 0, 5], 3)).toBe(200 - 50 + 10)
  })

  it('đặt nhiều cửa, trúng nhiều hột', () => {
    let s = start([0, 1], {}, 5) // lucky = Nai
    s = bet(s, 0, 1, 100) // Cua
    s = bet(s, 0, 2, 50) // Tôm
    s = bet(s, 1, 3, 200) // Cá
    s = rollWith(s, [1, 1, 3])
    expect(s.last.delta[0]).toBe(200 - 50)
    expect(s.last.delta[1]).toBe(200)
    expect(s.bal[0]).toBe(START_BAL + 150)
    expect(s.bal[1]).toBe(START_BAL + 200)
    expect(s.last.staked[0]).toBe(150)
  })

  it('lì xì x2 khi trúng linh vật may mắn', () => {
    let s = start([0, 1], {}, 4) // lucky = Gà
    expect(s.lucky).toBe(4)
    s = bet(s, 0, 4, 100)
    s = bet(s, 1, 4, 50)
    s = bet(s, 1, 0, 50)
    s = rollWith(s, [4, 4, 2])
    expect(s.last.delta[0]).toBe(400)
    expect(s.last.delta[1]).toBe(200 - 50)
  })

  it('chế độ nhà cái: tổng thay đổi bằng 0, nhà cái có thể âm', () => {
    let s = start([0, 2, 5], { banker: true }, 0)
    expect(s.bankerMode).toBe('rotate')
    expect(s.banker).toBe(0)
    expect(apply(s, 0, { t: 'bet', sym: 0, amt: 10, now: T0 + 5 }, mkRnd(1))).toBeNull() // nhà cái không đặt
    for (let i = 0; i < 5; i++) s = bet(s, 2, 0, 200)
    s = bet(s, 5, 0, 200)
    s = rollWith(s, [0, 0, 0]) // Bầu x3, lì xì x2
    expect(s.last.delta[2]).toBe(1000 * 3 * 2)
    expect(s.last.delta[5]).toBe(200 * 6)
    expect(s.last.delta[0]).toBe(-7200)
    expect(s.bal[0]).toBe(START_BAL - 7200)
    expect(s.last.delta.reduce((a, b) => a + b, 0)).toBe(0)
    s = toNextBet(s)
    expect(s.banker).toBe(2) // nhà cái xoay vòng
  })
})

describe('đặt cược', () => {
  it('không đặt quá số xu, chip hợp lệ, xoá & bỏ cửa', () => {
    let s = start([0, 1])
    for (let i = 0; i < 5; i++) s = bet(s, 0, i % SYMBOLS, 200)
    expect(available(s, 0)).toBe(0)
    expect(apply(s, 0, { t: 'bet', sym: 0, amt: 10, now: T0 + 10 }, mkRnd(1))).toBeNull()
    expect(apply(s, 1, { t: 'bet', sym: 0, amt: 30, now: T0 + 10 }, mkRnd(1))).toBeNull()
    expect(apply(s, 1, { t: 'bet', sym: 6, amt: 10, now: T0 + 10 }, mkRnd(1))).toBeNull()
    expect(apply(s, 7, { t: 'bet', sym: 0, amt: 10, now: T0 + 10 }, mkRnd(1))).toBeNull() // không ngồi
    expect(apply(s, 1, { t: 'bet', sym: 0, amt: 10, now: deadline(s) }, mkRnd(1))).toBeNull() // hết giờ
    s = must(apply(s, 0, { t: 'unbet', sym: 0, now: T0 + 20 }, mkRnd(1)))
    expect(stakedOf(s, 0)).toBe(800)
    s = must(apply(s, 0, { t: 'clear', now: T0 + 30 }, mkRnd(1)))
    expect(stakedOf(s, 0)).toBe(0)
    expect(apply(s, 0, { t: 'clear', now: T0 + 30 }, mkRnd(1))).toBeNull()
  })

  it('mọi người chốt sớm → mở bát ngay', () => {
    let s = start([1, 3, 4])
    s = must(apply(s, 1, { t: 'ready', now: T0 + 1000 }, mkRnd(1)))
    expect(apply(s, 1, { t: 'bet', sym: 0, amt: 10, now: T0 + 1100 }, mkRnd(1))).toBeNull() // đã chốt
    s = must(apply(s, 3, { t: 'ready', now: T0 + 1200 }, mkRnd(1)))
    expect(s.phase).toBe('bet')
    s = must(apply(s, 4, { t: 'ready', now: T0 + 1500 }, mkRnd(3)))
    expect(s.phase).toBe('open')
    expect(s.opener).toBe(-1) // không ai đặt → tự mở
    expect(s.t0).toBe(T0 + 1500)
    expect(deadline(s)).toBe(T0 + 1500 + AUTO_OPEN_MS)
  })

  it('tick không đổi gì thì trả đúng object cũ', () => {
    const s = start([0, 1])
    expect(apply(s, 0, { t: 'tick', now: T0 + 5 }, mkRnd(1))).toBe(s)
    expect(apply(s, 0, { t: 'tick', now: T0 + BET_MS - 1 }, mkRnd(1))).toBe(s)
    const r = apply(s, 0, { t: 'tick', now: T0 + BET_MS }, mkRnd(1))!
    expect(r.phase).toBe('open')
    expect(apply(r, 0, { t: 'tick', now: T0 + BET_MS + 10 }, mkRnd(1))).toBe(r)
    expect(r.seq).toBe(s.seq + 1)
    // đồng hồ chưa chạy → tick đầu tiên chỉ đặt t0
    const z = newState([0, 1], mkRnd(1))
    expect(z.t0).toBe(0)
    const z1 = apply(z, 0, { t: 'tick', now: T0 }, mkRnd(1))!
    expect(z1.t0).toBe(T0)
    expect(apply(z1, 0, { t: 'tick', now: T0 + 1 }, mkRnd(1))).toBe(z1)
    expect(apply(s, 0, { t: 'tick', now: 0 }, mkRnd(1))).toBeNull()
  })
})

describe('mừng tuổi & chuỗi thắng', () => {
  it('cháy túi được mừng tuổi đúng một lần', () => {
    let s = start([0, 1], {}, 5)
    for (let i = 0; i < 5; i++) s = bet(s, 0, 0, 200)
    s = rollWith(s, [1, 2, 3])
    expect(s.bal[0]).toBe(0)
    s = toNextBet(s)
    expect(s.gift[0]).toBe(RESCUE)
    expect(s.bal[0]).toBe(RESCUE)
    expect(s.rescued[0]).toBe(1)
    s = bet(s, 0, 0, 200)
    s = rollWith(s, [1, 2, 3])
    s = toNextBet(s)
    expect(s.bal[0]).toBe(0)
    expect(s.gift[0]).toBe(0)
  })

  it('nhà cái mừng tuổi trong chế độ nhà cái', () => {
    let s = start([0, 1, 2], { banker: true }, 5)
    for (let i = 0; i < 5; i++) s = bet(s, 1, 0, 200)
    s = rollWith(s, [1, 2, 3])
    s = toNextBet(s) // nhà cái là ghế 1 → không cần mừng tuổi
    expect(s.banker).toBe(1)
    expect(s.gift[1]).toBe(0)
    s = toNextBet(rollWith(s, [1, 2, 3])) // ván 3: nhà cái là ghế 2, ghế 1 cháy túi
    expect(s.banker).toBe(2)
    expect(s.gift[1]).toBe(RESCUE)
    expect(s.bal[0] + s.bal[1] + s.bal[2]).toBe(3 * START_BAL)
  })

  it('thắng 3 ván liên tiếp được thưởng', () => {
    let s = start([0, 1], {}, 5)
    for (let r = 0; r < 3; r++) {
      s = bet(s, 0, 0, 10)
      s = rollWith(s, [0, 1, 2])
      if (r < 2) {
        expect(s.last.bonus[0]).toBe(0)
        s = toNextBet(s, 5)
      }
    }
    expect(s.last.bonus[0]).toBe(STREAK_BONUS)
    expect(s.last.delta[0]).toBe(10 + STREAK_BONUS)
    expect(s.streak[0]).toBe(0)
    // không đặt → chuỗi bị ngắt
    s = toNextBet(s, 5)
    s = bet(s, 0, 0, 10)
    s = rollWith(s, [0, 1, 2])
    s = toNextBet(s, 5)
    s = rollWith(s, [0, 1, 2])
    expect(s.streak[0]).toBe(0)
  })
})

describe('kết thúc ván', () => {
  it('hết số ván → xếp hạng theo xu', () => {
    let s = start([0, 1, 2], { rounds: 5 })
    expect(s.rounds).toBe(5)
    expect(turn(s)).toBe(0)
    for (let r = 1; r <= 5; r++) {
      expect(s.round).toBe(r)
      if (r === 1) {
        s = bet(s, 2, 0, 100)
        s = bet(s, 1, 3, 50)
      }
      s = rollWith(s, [0, 0, 1])
      s = toNextBet(s)
    }
    expect(s.phase).toBe('over')
    expect(turn(s)).toBe(-1)
    expect(deadline(s)).toBe(0)
    expect(result(s)).toEqual([2, 0, 1])
    expect(apply(s, 0, { t: 'tick', now: T0 + 1e9 }, mkRnd(1))).toBe(s)
    expect(apply(s, 0, { t: 'bet', sym: 0, amt: 10, now: T0 + 1e9 }, mkRnd(1))).toBeNull()
  })

  it('normalize giữ nguyên trạng thái qua Firebase', () => {
    let s = start([0, 3, 6], { banker: true, rounds: 15 })
    s = bet(s, 3, 2, 50)
    s = rollWith(s, [2, 2, 5])
    for (const x of [newState([1, 2], mkRnd(4), { now: T0 }), s, toNextBet(s)]) {
      const back = normalize(JSON.parse(JSON.stringify(firebaseify(x) ?? null)))
      expect(back).toEqual(x)
    }
    const junk = normalize(null)
    expect(junk.players).toEqual([])
    expect(turn(junk)).toBe(-1)
    expect(junk.bal.length).toBe(8)
    expect(normalize({ players: { 0: 2, 1: 5 }, phase: 'roll', bets: { 13: 50 } }).bets[13]).toBe(50)
  })

  it('bot đặt cược rồi chốt, ghế người chỉ tick', () => {
    const rnd = mkRnd(9)
    let s = start([0, 1, 2], { bots: [1, 2, 7] })
    expect(s.bots).toEqual([1, 2])
    expect(bot(s, 0, rnd)).toEqual({ t: 'tick', now: deadline(s) })
    let guard = 0
    while (!(s.ready[1] && s.ready[2]) && guard++ < 50) {
      const p = s.ready[1] ? 2 : 1
      s = must(apply(s, p, bot(s, p, rnd), rnd))
    }
    expect(s.ready[1] && s.ready[2]).toBe(1)
    s = must(apply(s, 0, { t: 'ready', now: T0 + 50 }, rnd))
    expect(s.phase).toBe('open')
  })
})

describe('fuzz', () => {
  it('1.200 ván ngẫu nhiên giữ bất biến', () => {
    const rnd = mkRnd(20261221)
    let games = 0
    for (let g = 0; g < 1200; g++) {
      const n = 2 + Math.floor(rnd() * 7)
      const all = [0, 1, 2, 3, 4, 5, 6, 7].sort(() => rnd() - 0.5).slice(0, n)
      const bankerMode = (['none', 'rotate', 'claim', true] as const)[Math.floor(rnd() * 4)]
      const opts = { now: T0, rounds: [5, 10, 15][g % 3], banker: bankerMode, bots: all.filter(() => rnd() < 0.5) }
      let s = BauCua.newState(all, rnd, opts)
      let now = T0
      let steps = 0
      const total = () => s.players.reduce((a, p) => a + s.bal[p], 0)
      expect(total()).toBe(n * START_BAL)
      while (!BauCua.result(s)) {
        expect(++steps).toBeLessThan(20000)
        now += Math.floor(rnd() * 1500)
        const seat = rnd() < 0.1 ? 7 : s.players[Math.floor(rnd() * s.players.length)]
        const r = rnd()
        let a: BCAction
        if (r < 0.45) a = { t: 'bet', sym: Math.floor(rnd() * 7) - (rnd() < 0.05 ? 1 : 0), amt: rnd() < 0.05 ? 7 : CHIPS[Math.floor(rnd() * 4)], now }
        else if (r < 0.5) a = { t: 'clear', now }
        else if (r < 0.53) a = { t: 'unbet', sym: Math.floor(rnd() * 6), now }
        else if (r < 0.6) a = { t: 'ready', now }
        else if (r < 0.63) a = { t: 'claim', now }
        else if (r < 0.66) a = { t: rnd() < 0.6 ? 'shake' : 'done', now }
        else if (r < 0.68) a = { t: 'open', now }
        else if (r < 0.7) a = { t: 'emote', e: Math.floor(rnd() * 9), now }
        else if (r < 0.75) a = rnd() < 0.5 ? BauCua.bot(s, seat, rnd) : (BauCua.bot as (s: BCState, p: number, r: () => number, n?: number) => BCAction)(s, seat, rnd, now)
        else a = { t: 'tick', now }
        const before = s
        const beforeTotal = total()
        const next = BauCua.apply(s, seat, a, rnd)
        if (rnd() < 0.05) expect(BauCua.normalize(JSON.parse(JSON.stringify(firebaseify(before) ?? null)))).toEqual(before)
        if (!next) continue
        if (next === before) {
          expect(a.t).toBe('tick')
          continue
        }
        s = next
        expect(s.seq).toBe(before.seq + 1)
        // bất biến
        for (const p of s.players) {
          if (s.phase === 'bet' && p !== s.banker) expect(stakedOf(s, p)).toBeLessThanOrEqual(Math.max(0, s.bal[p]))
          if (s.bankerMode === 'none') expect(s.bal[p]).toBeGreaterThanOrEqual(0)
          expect(Number.isInteger(s.bal[p])).toBe(true)
        }
        for (let p = 0; p < 8; p++) if (!s.players.includes(p)) expect(stakedOf(s, p)).toBe(0)
        if (s.banker >= 0) expect(stakedOf(s, s.banker)).toBe(0)
        if (s.bankerMode === 'rotate') expect(total()).toBe(n * START_BAL)
        if (s.phase === 'roll' && before.phase === 'open') {
          const sum = s.last.delta.reduce((x, y) => x + y, 0)
          if (s.last.banker >= 0) expect(sum).toBe(0)
          expect(total() - beforeTotal).toBe(sum)
        }
        if (s.phase === 'shake') expect(s.players).toContain(s.banker)
        if (s.phase === 'claim' || (s.phase === 'bet' && s.bankerMode === 'none')) expect(s.banker).toBe(-1)
        if (s.phase === 'open' && s.opener >= 0) expect(s.players).toContain(s.opener)
        expect(s.last.dice.length === 0 || s.last.dice.length === 3).toBe(true)
        expect(s.log.length).toBeLessThanOrEqual(30)
        expect(s.round).toBeLessThanOrEqual(s.rounds)
        if (s.phase === 'roll') expect(s.last.round).toBe(s.round)
        if (s.phase !== 'over') expect(turn(s)).toBe(Math.min(...s.players))
        // phase transitions only forward
        const order = ['claim', 'shake', 'bet', 'open', 'roll', 'result', 'over']
        if (s.round === before.round) expect(order.indexOf(s.phase)).toBeGreaterThanOrEqual(order.indexOf(before.phase))
        expect(s.rescued.every((x) => x === 0 || x === 1)).toBe(true)
      }
      const res = BauCua.result(s)!
      expect([...res].sort()).toEqual([...s.players].sort())
      for (let i = 1; i < res.length; i++) expect(s.bal[res[i - 1]]).toBeGreaterThanOrEqual(s.bal[res[i]])
      expect(s.round).toBe(s.rounds)
      games++
    }
    expect(games).toBe(1200)
  })

  it('botMove luôn hợp lệ trong pha đặt cược', () => {
    const rnd = mkRnd(5)
    for (let g = 0; g < 200; g++) {
      let s = start([0, 1, 2, 3])
      for (let i = 0; i < 40 && s.phase === 'bet'; i++) {
        const p = [0, 1, 2, 3].find((x) => !s.ready[x])!
        const a = botMove(s, p, rnd, T0 + 11_000 + i)
        s = must(apply(s, p, a, rnd))
      }
      expect(s.phase).toBe('open')
    }
  })
})

describe('thời gian', () => {
  it('đủ các pha với thời lượng chuẩn', () => {
    let s = start([0, 1])
    expect(deadline(s)).toBe(T0 + BET_MS)
    s = bet(s, 1, 0, 10)
    s = apply(s, 0, { t: 'tick', now: deadline(s) }, mkRnd(1))!
    expect(s.phase).toBe('open')
    expect(s.opener).toBe(1)
    expect(deadline(s)).toBe(T0 + BET_MS + OPEN_MS)
    s = apply(s, 0, { t: 'tick', now: deadline(s) }, mkRnd(1))!
    expect(s.phase).toBe('roll')
    const t = T0 + BET_MS + OPEN_MS
    expect(deadline(s)).toBe(t + ROLL_MS)
    s = apply(s, 0, { t: 'tick', now: deadline(s) }, mkRnd(1))!
    expect(s.phase).toBe('result')
    expect(deadline(s)).toBe(t + ROLL_MS + RESULT_MS)
    s = apply(s, 0, { t: 'tick', now: deadline(s) }, mkRnd(1))!
    expect(s.phase).toBe('bet')
    expect(s.round).toBe(2)
  })
})

describe('người chơi tự tay', () => {
  it('giành cái: ai bấm trước người đó làm cái, đủ xu mới được giành', () => {
    let s = newState([0, 1, 2], seqRnd([R(5)]), { now: T0, banker: 'claim' })
    expect(s.phase).toBe('claim')
    expect(deadline(s)).toBe(T0 + CLAIM_MS)
    const poor = normalize({ ...s, bal: [MIN_BANKER - 1, 1000, 1000] })
    expect(apply(poor, 0, { t: 'claim', now: T0 + 5 }, mkRnd(1))).toBeNull()
    expect(apply(s, 7, { t: 'claim', now: T0 + 5 }, mkRnd(1))).toBeNull() // không ngồi
    expect(apply(s, 2, { t: 'claim', now: T0 + CLAIM_MS }, mkRnd(1))).toBeNull() // hết giờ
    s = must(apply(s, 2, { t: 'claim', now: T0 + 500 }, mkRnd(1)))
    expect(s.banker).toBe(2)
    expect(s.phase).toBe('shake')
    expect(apply(s, 1, { t: 'claim', now: T0 + 600 }, mkRnd(1))).toBeNull() // đã có người giành
    // không ai giành → nhà chung trả
    let z = newState([0, 1], mkRnd(3), { now: T0, banker: 'claim' })
    z = apply(z, -1, { t: 'tick', now: T0 + CLAIM_MS }, mkRnd(1))!
    expect(z.phase).toBe('bet')
    expect(z.banker).toBe(-1)
  })

  it('nhà cái tự lắc, mời đặt; vắng thì máy lắc hộ', () => {
    let s = newState([0, 1, 2], seqRnd([R(5)]), { now: T0, banker: 'rotate' })
    expect(s.phase).toBe('shake')
    expect(s.banker).toBe(0)
    expect(apply(s, 1, { t: 'shake', now: T0 + 5 }, mkRnd(1))).toBeNull() // chỉ nhà cái
    expect(apply(s, 0, { t: 'done', now: T0 + 5 }, mkRnd(1))).toBeNull() // chưa lắc
    s = must(apply(s, 0, { t: 'shake', now: T0 + 100 }, mkRnd(1)))
    s = must(apply(s, 0, { t: 'shake', now: T0 + 300 }, mkRnd(1)))
    expect(s.shakes).toBe(2)
    s = must(apply(s, 0, { t: 'done', now: T0 + 900 }, mkRnd(1)))
    expect(s.phase).toBe('bet')
    expect(s.t0).toBe(T0 + 900)
    let z = newState([0, 1], mkRnd(3), { now: T0, banker: 'rotate' })
    z = apply(z, -1, { t: 'tick', now: T0 + SHAKE_WAIT_MS }, mkRnd(1))!
    expect(z.phase).toBe('bet')
    expect(z.shakes).toBe(1)
  })

  it('chỉ người được mở bát mới mở; hột ra lúc mở bát', () => {
    let s = start([0, 1, 2])
    s = bet(s, 0, 0, 10)
    s = bet(s, 2, 1, 200)
    s = apply(s, -1, { t: 'tick', now: deadline(s) }, mkRnd(1))!
    expect(s.phase).toBe('open')
    expect(s.opener).toBe(2) // đặt nhiều nhất
    expect(s.last.round).toBe(0)
    expect(apply(s, 0, { t: 'open', now: s.t0 + 10 }, mkRnd(1))).toBeNull()
    s = must(apply(s, 2, { t: 'open', now: s.t0 + 10 }, seqRnd([R(1), R(1), R(4)])))
    expect(s.phase).toBe('roll')
    expect(s.last.dice).toEqual([1, 1, 4])
    expect(s.last.delta[2]).toBe(400)
  })

  it('thả cảm xúc ở mọi pha, có giãn cách', () => {
    let s = start([0, 1])
    s = must(apply(s, 1, { t: 'emote', e: 3, now: T0 + 100 }, mkRnd(1)))
    expect(s.emo[1]).toBe(4)
    expect(s.emoT[1]).toBe(T0 + 100)
    expect(apply(s, 1, { t: 'emote', e: 2, now: T0 + 100 + EMOTE_GAP - 1 }, mkRnd(1))).toBeNull()
    expect(apply(s, 1, { t: 'emote', e: 99, now: T0 + 5000 }, mkRnd(1))).toBeNull()
    expect(apply(s, 6, { t: 'emote', e: 1, now: T0 + 5000 }, mkRnd(1))).toBeNull()
    s = must(apply(s, 1, { t: 'emote', e: 0, now: T0 + 100 + EMOTE_GAP }, mkRnd(1)))
    expect(s.phase).toBe('bet')
    expect(s.t0).toBe(T0)
  })

  it('máy tự giành cái, tự lắc, tự mở bát; cả ván không kẹt', () => {
    const rnd = mkRnd(77)
    let s = newState([0, 1, 2], rnd, { now: T0, banker: 'claim', bots: [0, 1, 2], rounds: 5 })
    let now = T0
    const seen = new Set<string>()
    for (let i = 0; i < 5000 && s.phase !== 'over'; i++) {
      now += 400
      for (const p of s.players) {
        const a = (bot as (s: BCState, p: number, r: () => number, n?: number) => BCAction)(s, p, rnd, now)
        seen.add(a.t)
        if (a.t === 'tick' && now < deadline(s)) continue // như máy chủ sảnh: chỉ tick khi tới hạn
        const n = apply(s, p, a, rnd)
        if (n) s = n
      }
    }
    expect(s.phase).toBe('over')
    for (const t of ['claim', 'shake', 'done', 'bet', 'ready', 'open', 'tick']) expect(seen).toContain(t)
  })

  it('tuỳ chọn nhà cái kiểu cũ vẫn đọc được', () => {
    expect(normalize({ bankerMode: true }).bankerMode).toBe('rotate')
    expect(normalize({ bankerMode: false }).bankerMode).toBe('none')
    expect(newState([0, 1], mkRnd(1), { now: T0 }).bankerMode).toBe('none')
    expect(newState([0], mkRnd(1), { now: T0, banker: 'claim' }).bankerMode).toBe('none')
  })
})
