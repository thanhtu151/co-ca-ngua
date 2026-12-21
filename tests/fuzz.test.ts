// Fuzz: hàng nghìn ván với nước đi NGẪU NHIÊN (không chỉ theo bot) trên mọi tổ hợp luật
import { describe, expect, it } from 'vitest'
import {
  CARDS, DEFAULT_SETTINGS, GATE, HORSES, STABLE, STAIR, canUseCard, cardTargets, choices, doAuto, doCard, doMove, doRoll, globalIndex, inStairs, legalMoves, newGame, normalizeRoom, serialize, type Room, type Settings,
} from '../src/game/engine'

function combos(): Settings[] {
  const out: Settings[] = []
  for (let m = 0; m < 128; m++)
    for (const winCount of [2, 3, 4])
      out.push({ ...DEFAULT_SETTINGS, exitOn1: !!(m & 1), noJump: !!(m & 2), strictHome: !!(m & 4), exactGate: !!(m & 8), safeStart: !!(m & 16), twoDice: !!(m & 32), items: !!(m & 64), winCount })
  return out
}

let seed = 12345
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)

function checkInvariants(r: Room) {
  const g = r.game!
  const loop = new Set<number>()
  g.horses.forEach((hs, s) => {
    expect(hs).toHaveLength(HORSES)
    const stairs = new Set<number>()
    for (const p of hs) {
      const valid = p === STABLE || (p >= 0 && p <= GATE) || (p > STAIR && p <= STAIR + 6)
      expect(valid).toBe(true)
      if (p >= 0 && p <= GATE) {
        const gi = globalIndex(s, p)
        expect(loop.has(gi)).toBe(false)
        loop.add(gi)
      }
      if (inStairs(p)) {
        expect(stairs.has(p)).toBe(false)
        stairs.add(p)
      }
    }
    if (!r.seats[s]) expect(hs.every((p) => p === STABLE)).toBe(true)
  })
  expect(r.seats[g.turn]).toBeTruthy()
  if (g.phase === 'move') expect(choices(g, g.turn, r.settings).length).toBeGreaterThan(0)
  if (g.phase === 'roll') expect(g.rem.length).toBe(0)
  g.hands.forEach((h) => expect(h.length).toBeLessThanOrEqual(3))
  if (!r.settings.items) g.hands.forEach((h) => expect(h.length).toBe(0))
}

describe('fuzz', () => {
  it('random play on all 384 rule combos (incl. 2 dice + cards) × 2-4 players finishes with valid state', () => {
    let games = 0
    let cardsUsed = 0
    for (const st of combos()) {
      for (const seatsMask of [0b0011, 0b0101, 0b0111, 0b1111, 0b1010, 0b1101]) {
        const r: Room = {
          code: 'F', hostId: 'h', createdAt: 0, status: 'playing', settings: st,
          seats: [0, 1, 2, 3].map((i) => (seatsMask & (1 << i) ? { id: 'p' + i, name: 'P' + i } : null)),
        }
        r.game = newGame(r, 0)
        let n = 0
        while (r.game.phase !== 'over' && n < 60000) {
          const g = r.game
          const hand = g.hands[g.turn]
          const usable = hand.filter((c) => canUseCard(r, g.turn, c))
          if (usable.length && rnd() < 0.35) {
            const c = usable[Math.floor(rnd() * usable.length)]
            const t = cardTargets(r, g.turn, c)
            const before = g.seq
            doCard(r, g.turn, c, n, t.length ? t[Math.floor(rnd() * t.length)].horse : undefined)
            expect(r.game!.seq).toBe(before + 1)
            cardsUsed++
          } else if (g.phase === 'roll') doRoll(r, st.twoDice ? [1 + Math.floor(rnd() * 6), 1 + Math.floor(rnd() * 6)] : [1 + Math.floor(rnd() * 6)], n)
          else {
            const ms = choices(g, g.turn, st)
            const m = ms[Math.floor(rnd() * ms.length)]
            const dieIdx = m.die === -1 ? -1 : g.rem.indexOf(m.value)
            const before = g.seq
            doMove(r, m.horse, n, dieIdx)
            expect(r.game!.seq).toBe(before + 1)
          }
          n++
          if (n % 7 === 0) checkInvariants(r)
          // vòng qua Firebase định kỳ
          if (n % 101 === 0) Object.assign(r, normalizeRoom(JSON.parse(JSON.stringify(serialize(r))))!)
        }
        expect(r.game.phase).toBe('over')
        expect(r.seats[r.game.winner]).toBeTruthy()
        expect(r.game.horses[r.game.winner].filter(inStairs).length).toBeGreaterThanOrEqual(st.winCount)
        games++
      }
    }
    expect(games).toBe(2304)
    expect(cardsUsed).toBeGreaterThan(1000)
  }, 600000)

  it('rejects illegal actions', () => {
    const r: Room = { code: 'F', hostId: 'h', createdAt: 0, status: 'playing', settings: DEFAULT_SETTINGS, seats: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, null, null] }
    r.settings = { ...DEFAULT_SETTINGS, twoDice: false, items: false }
    r.game = newGame(r, 0)
    r.game.turn = 0
    const before = JSON.stringify(r)
    doMove(r, 0, 1) // chưa gieo
    expect(JSON.stringify(r)).toBe(before)
    doRoll(r, 6, 1)
    const afterRoll = JSON.stringify(r)
    doRoll(r, 6, 1) // gieo 2 lần
    expect(JSON.stringify(r)).toBe(afterRoll)
    doMove(r, 0, 1)
    expect(r.game.horses[0][0]).toBe(0)
    expect(r.game.turn).toBe(0) // gieo 6 được thêm lượt
  })

  it('timeout auto only fires after limit and for the current seq', () => {
    const r: Room = { code: 'F', hostId: 'h', createdAt: 0, status: 'playing', settings: { ...DEFAULT_SETTINGS, turnSeconds: 10, twoDice: false }, seats: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, null, null] }
    r.game = newGame(r, 0)
    const seq = r.game.seq
    doAuto(r, 5000, seq)
    expect(r.game.seq).toBe(seq)
    doAuto(r, 10000, seq - 1)
    expect(r.game.seq).toBe(seq)
    doAuto(r, 10000, seq)
    expect(r.game.seq).toBe(seq + 1)
  })
})

describe('two dice + cards', () => {
  const base = (): Room => {
    const r: Room = { code: 'D', hostId: 'h', createdAt: 0, status: 'playing', settings: { ...DEFAULT_SETTINGS, twoDice: true, items: true, noJump: false }, seats: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, null, null] }
    r.game = newGame(r, 0)
    r.game.turn = 0
    return r
  }
  it('split dice across two horses, then turn passes', () => {
    const r = base(); const g = r.game!
    g.horses[0][0] = 5; g.horses[0][1] = 20
    doRoll(r, [2, 3], 0)
    expect(g.phase).toBe('move')
    doMove(r, 0, 0, 0) // horse 0 +2
    expect(g.horses[0][0]).toBe(7)
    expect(g.rem).toEqual([3])
    expect(g.turn).toBe(0)
    doMove(r, 1, 0, 0) // horse 1 +3
    expect(g.horses[0][1]).toBe(23)
    expect(g.turn).toBe(1)
  })
  it('sum moves one horse; doubles give another roll', () => {
    const r = base(); const g = r.game!
    g.horses[0][0] = 5
    doRoll(r, [4, 4], 0)
    doMove(r, 0, 0, -1)
    expect(g.horses[0][0]).toBe(13)
    expect(g.turn).toBe(0)
    expect(g.phase).toBe('roll')
  })
  it('exit needs a single 6, sum of 6 does not exit', () => {
    const r = base(); const g = r.game!
    doRoll(r, [2, 4], 0)
    expect(g.phase).toBe('roll')
    expect(g.turn).toBe(1)
  })
  it('gift square gives a card; shield blocks kicks until own next turn', () => {
    const r = base(); const g = r.game!
    g.horses[0][0] = 2 // gift at global 4 for seat 0
    doRoll(r, [2, 5], 0)
    doMove(r, 0, 0, 0)
    expect(g.hands[0]).toHaveLength(1)
    g.hands[0] = ['shield']
    g.horses[1][0] = 38 // global (38+15)%60 = 53 ; seat0 horse at rel 4 global 4
    doCard(r, 0, 'shield', 0)
    expect(g.shields[0]).toBe(true)
    // seat 1 cannot land on shielded horse
    const kicks = legalMoves(g, 1, 11, r.settings).filter((m) => m.kick)
    expect(kicks).toHaveLength(0)
  })
  it('swap and boost cards move horses correctly', () => {
    const r: Room = { ...base(), seats: [{ id: 'a', name: 'A' }, null, { id: 'c', name: 'C' }, null] }
    r.game = newGame(r, 0); r.game.turn = 0
    const g = r.game
    g.horses[0][0] = 10
    g.horses[2][0] = (globalIndex(0, 15) - 30 + 60) % 60 // ngựa ghế 2 ở trước 5 ô
    g.hands[0] = ['swap', 'boost']
    const op = g.horses[2][0]
    doCard(r, 0, 'swap', 0, 0)
    expect(g.horses[0][0]).toBe(15)
    expect(g.horses[2][0]).toBe(op - 5)
    doCard(r, 0, 'boost', 0, 0)
    expect(g.horses[0][0]).toBe(17)
    expect(g.hands[0]).toHaveLength(0)
  })
  it('cards are refused outside your turn', () => {
    const r = base(); const g = r.game!
    g.hands[1] = ['shield']
    const seq = g.seq
    doCard(r, 1, 'shield', 0)
    expect(g.seq).toBe(seq)
    expect(CARDS).toHaveLength(4)
  })
  it('bots with cards and two dice always finish', () => {
    for (let k = 0; k < 60; k++) {
      const r: Room = { code: 'B', hostId: 'h', createdAt: 0, status: 'playing', settings: { ...DEFAULT_SETTINGS }, seats: [0, 1, 2, 3].map((i) => ({ id: 'b' + i, name: 'B' + i, bot: true })) }
      r.game = newGame(r, 0)
      let now = 0, n = 0
      while (r.game.phase !== 'over' && n < 20000) { now += 5000; doAuto(r, now, r.game.seq); n++ }
      expect(r.game.phase).toBe('over')
    }
  }, 120000)
})

describe('tương thích phòng tạo từ bản cũ', () => {
  it('ván cũ đang chờ đi (dice) vẫn đi tiếp được với luật 1 xúc xắc', () => {
    const old = {
      code: 'OLD', hostId: 'a', createdAt: 0, status: 'playing',
      settings: { exitOn1: false, noJump: true, strictHome: false, exactGate: false, safeStart: true, winCount: 3, turnSeconds: 25 },
      seats: { 0: { id: 'a', name: 'A' }, 1: { id: 'b', name: 'B' }, 2: false, 3: false },
      game: { horses: [[-1, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1]], turn: 0, phase: 'move', dice: 6, winner: -1, seq: 5, turnStartedAt: 0, log: ['x'], kicks: [0, 0, 0, 0] },
    }
    const r = normalizeRoom(JSON.parse(JSON.stringify(old)))!
    expect(r.settings.twoDice).toBe(false)
    expect(r.settings.items).toBe(false)
    expect(r.game!.rem).toEqual([6])
    doMove(r, 0, 1)
    expect(r.game!.horses[0][0]).toBe(0)
    expect(r.game!.phase).toBe('roll')
    expect(r.game!.turn).toBe(0) // gieo 6 được thêm lượt
    doRoll(r, 3, 2)
    expect(r.game!.lastRoll!.value2).toBeUndefined()
  })
  it('trạng thái kẹt (phase move mà không có nước) tự gỡ khi hết giờ', () => {
    const r: Room = { code: 'S', hostId: 'h', createdAt: 0, status: 'playing', settings: { ...DEFAULT_SETTINGS }, seats: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, null, null] }
    r.game = newGame(r, 0); r.game.turn = 0; r.game.phase = 'move'; r.game.rem = []
    doAuto(r, 100000, r.game.seq)
    expect(r.game.phase).toBe('roll')
    expect(r.game.turn).toBe(1)
  })
})
