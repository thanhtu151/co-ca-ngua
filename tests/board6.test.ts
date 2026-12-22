// Bàn 6 người: hình học, luật, đổi bàn trong phòng chờ, và bàn 4 người không bị ảnh hưởng
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SETTINGS, SPEC6, STABLE, STAIR, canUseCard, cardTargets, choices, doCard, doMove, doRoll, globalIndex, hasWon, inStairs, newGame, normalizeRoom, onPath, serialize, setBoardSize,
  type Room, type Seat, type Settings,
} from '../src/game/engine'
import { gateOwner6, loopPoint, pointOf6, stairPoint, startOwner6 } from '../src/game/board6'

const P = (i: number): Seat => ({ id: 'p' + i, name: 'P' + i })
const bot = (i: number): Seat => ({ id: 'bot' + i, name: 'Máy', bot: true })
const room = (seats: (Seat | null)[], st: Partial<Settings> = {}): Room => ({ code: 'H', hostId: 'p0', createdAt: 0, status: 'playing', settings: { ...DEFAULT_SETTINGS, big: true, winCount: 1, ...st }, seats })
let seed = 99
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
const die = () => 1 + Math.floor(rnd() * 6)
const trip = (r: Room) => normalizeRoom(JSON.parse(JSON.stringify(serialize(r))))!

describe('hình học bàn 6 người', () => {
  it('các ô kề cách nhau đúng 1, không ô nào chồng nhau', () => {
    for (const rot of [60, 90, 30, -210]) {
      const pts = Array.from({ length: 90 }, (_, g) => loopPoint(g, rot))
      pts.forEach((p, i) => expect(Math.hypot(p.x - pts[(i + 1) % 90].x, p.y - pts[(i + 1) % 90].y)).toBeCloseTo(1, 6))
      for (let s = 0; s < 6; s++) for (let k = 1; k <= 6; k++) pts.push(stairPoint(s, k, rot))
      for (let i = 0; i < pts.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y)).toBeGreaterThan(0.999)
    }
  })
  it('ô xuất phát, ô sao và bậc 1 khớp với luật', () => {
    for (let s = 0; s < 6; s++) {
      expect(startOwner6(globalIndex(s, 0, 90))).toBe(s)
      expect(gateOwner6(globalIndex(s, SPEC6.gate, 90))).toBe(s)
      const a = pointOf6(s, 0, SPEC6.gate, 90), b = pointOf6(s, 0, STAIR + 1, 90)
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeCloseTo(1, 6)
    }
  })
})

describe('luật bàn 6 người', () => {
  it('chơi ngẫu nhiên mọi tổ hợp luật với 2–6 người đều kết thúc, trạng thái luôn hợp lệ', () => {
    for (let m = 0; m < 128; m++)
      for (const winCount of [1, 2]) {
        const st = { exitOn1: !!(m & 1), noJump: !!(m & 2), strictHome: !!(m & 4), exactGate: !!(m & 8), safeStart: !!(m & 16), twoDice: !!(m & 32), items: !!(m & 64), winCount }
        const mask = [0b000011, 0b110000, 0b101010, 0b111111][m % 4]
        let r = room([0, 1, 2, 3, 4, 5].map((i) => (mask & (1 << i) ? P(i) : null)), st)
        r.game = newGame(r, 0)
        let n = 0
        while (r.game!.phase !== 'over' && n < 60000) {
          const g = r.game!
          const c = g.hands[g.turn].find((x) => canUseCard(r, g.turn, x))
          if (c && rnd() < 0.3) {
            const t = cardTargets(r, g.turn, c)
            doCard(r, g.turn, c, n, t.length ? t[Math.floor(rnd() * t.length)].horse : undefined)
          } else if (g.phase === 'roll') doRoll(r, [die(), die()], n)
          else {
            const ms = choices(g, g.turn, r.settings)
            expect(ms.length).toBeGreaterThan(0)
            const mv = ms[Math.floor(rnd() * ms.length)]
            doMove(r, mv.horse, n, mv.die === -1 ? -1 : g.rem.indexOf(mv.value))
          }
          if (++n % 11 === 0) {
            const seen = new Set<number>()
            r.game!.horses.forEach((hs, s) => {
              expect(hs).toHaveLength(2)
              hs.forEach((p) => {
                expect(p === STABLE || (p >= 0 && p <= 88) || (p > 100 && p <= 106)).toBe(true)
                if (!r.seats[s]) expect(p).toBe(STABLE)
                if (onPath(p)) {
                  const gi = globalIndex(s, p, 90)
                  expect(seen.has(gi)).toBe(false)
                  seen.add(gi)
                }
              })
            })
          }
          if (n % 101 === 0) {
            const t = trip(r)
            expect(t.game).toEqual(JSON.parse(JSON.stringify(r.game)))
            r = t
          }
        }
        expect(r.game!.phase).toBe('over')
        expect(r.game!.horses[r.game!.winner].filter(inStairs).length).toBeGreaterThanOrEqual(winCount)
      }
  }, 120000)
  it('mặc định về 1 ngựa là thắng', () => {
    expect(hasWon([STABLE, 101], { ...DEFAULT_SETTINGS, big: true, winCount: 1 })).toBe(true)
    expect(hasWon([STABLE, 101], { ...DEFAULT_SETTINGS, big: true, winCount: 2 })).toBe(false)
  })
})

describe('đổi bàn trong phòng chờ', () => {
  it('4 → 6 giữ nguyên ghế, đặt mặc định 1 ngựa và 20 giây; 6 → 4 dồn người lại', () => {
    const r = room([P(0), null, P(2), null], { big: false, winCount: 3 })
    expect(setBoardSize(r, true)).toBe(true)
    expect(r.seats).toEqual([P(0), null, P(2), null, null, null])
    expect(r.settings).toMatchObject({ big: true, winCount: 1, turnSeconds: 20 })
    r.seats[4] = bot(4)
    r.seats[5] = P(5)
    r.seats[1] = bot(1)
    r.seats[3] = bot(3)
    expect(setBoardSize(r, false)).toBe(true)
    expect(r.seats).toHaveLength(4)
    expect(r.seats.filter((s) => s && !s.bot).map((s) => s!.id).sort()).toEqual(['p0', 'p2', 'p5'])
    expect(r.settings).toMatchObject({ big: false, winCount: 3, turnSeconds: 25 })
  })
  it('quá 4 người thật thì không cho về bàn 4 và không đổi gì', () => {
    const r = room([P(0), P(1), P(2), P(3), P(4), null])
    const before = JSON.stringify(r)
    expect(setBoardSize(r, false)).toBe(false)
    expect(JSON.stringify(r)).toBe(before)
  })
  it('phòng cũ không có trường big vẫn là bàn 4 người', () => {
    const r = room([P(0), P(1), null, null], { big: false })
    r.game = newGame(r, 0)
    const raw = JSON.parse(JSON.stringify(serialize(r)))
    delete raw.settings.big
    const n = normalizeRoom(raw)!
    expect(n.settings.big).toBe(false)
    expect(n.seats).toHaveLength(4)
    expect(n.game!.horses.map((h) => h.length)).toEqual([4, 4, 4, 4])
  })
})
