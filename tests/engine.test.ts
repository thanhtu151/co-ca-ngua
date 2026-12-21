import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SETTINGS, GATE, STABLE, STAIR, doAuto, doMove, doRoll, globalIndex, legalMoves, newGame, normalizeRoom, serialize, type Room,
} from '../src/game/engine'
import { LOOP_CELLS, cellOf } from '../src/game/board'

function mkRoom(n = 4, settings = {}): Room {
  return {
    code: 'T', hostId: 'a', createdAt: 0, status: 'playing',
    settings: { ...DEFAULT_SETTINGS, twoDice: false, items: false, ...settings },
    seats: [0, 1, 2, 3].map((i) => (i < n ? { id: 'b' + i, name: 'B' + i, bot: true } : null)),
  }
}

describe('board', () => {
  it('loop cells are unique and adjacent', () => {
    const keys = new Set(LOOP_CELLS.map((c) => c.r + ',' + c.c))
    expect(keys.size).toBe(60)
    for (let i = 0; i < 60; i++) {
      const a = LOOP_CELLS[i], b = LOOP_CELLS[(i + 1) % 60]
      expect(Math.max(Math.abs(a.r - b.r), Math.abs(a.c - b.c))).toBe(1)
    }
  })
  it('gate is the star at end of own arm, stairs lead to center', () => {
    expect(cellOf(0, 0, GATE)).toEqual({ r: 8, c: 0 })
    expect(cellOf(1, 0, GATE)).toEqual({ r: 0, c: 8 })
    expect(cellOf(2, 0, GATE)).toEqual({ r: 8, c: 16 })
    expect(cellOf(3, 0, GATE)).toEqual({ r: 16, c: 8 })
    expect(cellOf(0, 0, STAIR + 6)).toEqual({ r: 8, c: 6 })
    expect(cellOf(2, 0, STAIR + 6)).toEqual({ r: 8, c: 10 })
  })
})

describe('rules', () => {
  it('needs 6 to exit, 1 when enabled', () => {
    const r = mkRoom(); r.game = newGame(r, 0)
    expect(legalMoves(r.game, 0, 3, r.settings)).toHaveLength(0)
    expect(legalMoves(r.game, 0, 6, r.settings)).toHaveLength(4)
    expect(legalMoves(r.game, 0, 1, { ...r.settings, exitOn1: true })).toHaveLength(4)
  })
  it('kicks opponent on exact landing, blocks jumping', () => {
    const r = mkRoom(); r.game = newGame(r, 0); const g = r.game
    g.horses[0][0] = 10
    // seat 1 horse at global of seat0 rel 13
    g.horses[1][0] = (globalIndex(0, 13) - 15 + 60) % 60
    const m3 = legalMoves(g, 0, 3, r.settings)
    expect(m3[0].kick).toEqual({ seat: 1, horse: 0 })
    expect(legalMoves(g, 0, 5, r.settings)).toHaveLength(0) // phải nhảy qua
    expect(legalMoves(g, 0, 5, { ...r.settings, noJump: false })).toHaveLength(1)
    g.turn = 0; g.phase = 'move'; g.rem = [3]
    doMove(r, 0, 1)
    expect(g.horses[1][0]).toBe(STABLE)
    expect(g.turn).not.toBe(0)
  })
  it('must stop exactly at gate, then enter stairs', () => {
    const r = mkRoom(4, { exactGate: true }); r.game = newGame(r, 0); const g = r.game
    g.horses[0][0] = 55
    expect(legalMoves(g, 0, 4, r.settings)).toHaveLength(0)
    expect(legalMoves(g, 0, 4, { ...r.settings, exactGate: false })[0].to).toBe(STAIR + 1)
    expect(legalMoves(g, 0, 3, r.settings)[0].to).toBe(GATE)
    g.horses[0][0] = GATE
    expect(legalMoves(g, 0, 5, r.settings)[0].to).toBe(STAIR + 5)
    g.horses[0][1] = STAIR + 3
    expect(legalMoves(g, 0, 5, r.settings).find((m) => m.horse === 0)).toBeUndefined()
  })
  it('strict home: next step needs exact number', () => {
    const r = mkRoom(2, { strictHome: true }); r.game = newGame(r, 0); const g = r.game
    g.horses[0][0] = STAIR + 2
    expect(legalMoves(g, 0, 3, r.settings)[0].to).toBe(STAIR + 3)
    expect(legalMoves(g, 0, 2, r.settings)).toHaveLength(0)
  })
  it('serialize/normalize round trip survives Firebase-like data', () => {
    const r = mkRoom(2); r.game = newGame(r, 0)
    const back = normalizeRoom(JSON.parse(JSON.stringify(serialize(r))))!
    expect(back.seats[2]).toBeNull()
    expect(back.game!.horses).toEqual(r.game.horses)
  })
})

describe('simulation', () => {
  for (const settings of [{}, { strictHome: true }, { noJump: false, exitOn1: true }]) {
    it('bot games always finish ' + JSON.stringify(settings), () => {
      let total = 0
      for (let n = 2; n <= 4; n++) {
        for (let k = 0; k < 40; k++) {
          const r = mkRoom(n, settings); let now = 0
          r.game = newGame(r, now)
          let steps = 0
          while (r.game.phase !== 'over' && steps < 20000) {
            now += 5000
            doAuto(r, now, r.game.seq)
            steps++
            // invariant: no two horses share a loop cell
            const seen = new Set<number>()
            r.game.horses.forEach((hs, s) => hs.forEach((p) => {
              if (p >= 0 && p <= GATE) { const gi = globalIndex(s, p); expect(seen.has(gi)).toBe(false); seen.add(gi) }
            }))
          }
          total += steps
          expect(r.game.phase).toBe('over')
          expect(r.status).toBe('over')
        }
      }
      console.log('avg actions/game', JSON.stringify(settings), Math.round(total / 120))
    }, 120000)
  }
  it('doRoll with no moves passes turn', () => {
    const r = mkRoom(2); r.game = newGame(r, 0); r.game.turn = 0
    doRoll(r, 2, 1)
    expect(r.game.turn).toBe(1)
  })
})
