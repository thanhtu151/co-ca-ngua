// Máy phải đi với nhịp như người: chờ xem xong nước trước, nghĩ một lúc, không lúc nào giống lúc nào
import { describe, expect, it } from 'vitest'
import { pace } from '../src/games/pace'
import { DEFAULT_SETTINGS, STEP_MS, doAuto, newGame, turnLimitMs, type Room } from '../src/game/engine'
import { stepsBetween } from '../src/game/board'
import { botWait as oqWait, oanquan, stepMs, traceMove } from '../src/games/oanquan/engine'
import { HoMot, botWait as hmWait } from '../src/games/homot'
import { CoVua, bot as cvBot, turn as cvTurn } from '../src/games/covua/logic'

const lcg = (seed: number) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296

describe('nhịp của máy', () => {
  it('nằm trong khoảng, hỏi lại vẫn vậy, khác lượt thì khác', () => {
    const xs = Array.from({ length: 500 }, (_, i) => pace(1000, 3000, 1_700_000_000_000 + i * 977, i % 8))
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(1000)
    expect(Math.max(...xs)).toBeLessThanOrEqual(3000)
    expect(new Set(xs).size).toBeGreaterThan(350)
    expect(pace(1000, 3000, 5, 2)).toBe(pace(1000, 3000, 5, 2))
    const mean = xs.reduce((a, x) => a + x, 0) / xs.length
    expect(mean).toBeGreaterThan(1600)
    expect(mean).toBeLessThan(2050)
  })

  it('cờ cá ngựa: ngựa chạy xong máy mới đi tiếp, ván vẫn kết thúc', () => {
    let total = 0
    let n = 0
    for (let g = 0; g < 10; g++) {
      const room = { seats: [0, 1, 2, 3].map((i) => ({ id: 'bot' + i, name: 'Máy', bot: true })), settings: { ...DEFAULT_SETTINGS }, hostId: 'a', status: 'playing' } as unknown as Room
      room.game = newGame(room, 1000)
      let now = 1000
      for (let i = 0; i < 20_000 && room.game.phase !== 'over'; i++) {
        const s = room.game
        const wait = turnLimitMs(room)
        const mv = s.lastMove
        if (mv?.seq === s.seq) expect(wait).toBeGreaterThan(STEP_MS * (stepsBetween(mv.from, mv.to).length + 1))
        expect(wait).toBeGreaterThanOrEqual(350)
        expect(wait).toBeLessThan(8000)
        const seq = s.seq
        doAuto(room, now + wait - 100, seq)
        expect(s.seq).toBe(seq) // chưa tới lúc thì chưa đi
        now += wait
        doAuto(room, now, seq)
        expect(s.seq).toBeGreaterThan(seq)
        total += wait
        n++
      }
      expect(room.game.phase).toBe('over')
    }
    console.log('cờ cá ngựa: trung bình mỗi bước của máy (giây)', (total / n / 1000).toFixed(2), 'mỗi ván 4 máy (phút)', (total / 10 / 60_000).toFixed(1))
  })

  it('ô ăn quan: máy chờ rải xong quân của nước trước', () => {
    const rnd = lcg(3)
    for (let g = 0; g < 20; g++) {
      let s = oanquan.newState([0, 1, 2, 3].slice(0, 2 + (g % 3)), rnd)
      for (let i = 0; i < 400 && oanquan.turn(s) >= 0; i++) {
        const seat = oanquan.turn(s)
        const a = oanquan.bot(s, seat, rnd)
        const frames = traceMove(s, a)
        const play = frames.reduce((x, f) => x + stepMs(frames.length) * (f.cap >= 0 ? 2.2 : 1), 0)
        s = oanquan.apply(s, seat, a, rnd)!
        if (oanquan.turn(s) < 0) break
        expect(oqWait(s, oanquan.turn(s))).toBeGreaterThan(play)
        expect(oqWait(s, oanquan.turn(s))).toBeLessThan(30_000)
      }
    }
  })

  it('bài: máy nhìn bài một lúc rồi mới đánh', () => {
    const rnd = lcg(8)
    let s = HoMot.newState([0, 1, 2, 3], rnd)
    for (let i = 0; i < 300 && HoMot.turn(s) >= 0; i++) {
      const seat = HoMot.turn(s)
      expect(hmWait(s, seat)).toBeGreaterThanOrEqual(900)
      expect(hmWait(s, seat)).toBeLessThanOrEqual(3400)
      s = HoMot.apply(s, seat, HoMot.bot(s, seat, rnd), rnd)!
    }
  })

  it('cờ vua: sắp hết giờ thì máy đi vội, không thì nghĩ hơn một giây', () => {
    const s = CoVua.newState([0, 1], lcg(1), { now: 0, bots: [0, 1], level: 'easy' })
    const me = cvTurn(s)
    expect(cvBot(s, me, lcg(1), s.t0 + 1000).t).toBe('tick')
    expect(cvBot(s, me, lcg(1), s.t0 + 2800).t).toBe('mv')
    expect(cvBot({ ...s, clk: [5000, 5000] }, me, lcg(1), s.t0 + 700).t).toBe('mv')
  })
})
