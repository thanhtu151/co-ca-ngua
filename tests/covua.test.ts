import { describe, expect, it } from 'vitest'
import { think } from '../src/games/covua/ai'
import { START, deadDraw, fromUci, legal, make, notation, parseFen, toFen, toUci, unmake, type Pos } from '../src/games/covua/engine'
import { CoVua, bot, clockOf, deadline, moveList, newState, turn, type CVAction, type CVState } from '../src/games/covua/logic'

function perft(p: Pos, d: number): number {
  const ms = legal(p)
  if (d === 1) return ms.length
  let n = 0
  for (const m of ms) {
    const u = make(p, m)
    n += perft(p, d - 1)
    unmake(p, m, u)
  }
  return n
}
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
}
const T = 1_000_000
const fresh = (o = {}) => newState([0, 1], () => 0.1, { host: 0, side: 'host', now: T, ...o })
const play = (s: CVState, ...ms: string[]) =>
  ms.reduce((x, m) => {
    const n = CoVua.apply(x, turn(x), { t: 'mv', m, now: x.t0 + 1000 }, Math.random)
    if (!n) throw new Error('nước sai: ' + m)
    return n
  }, s)
const firebase = (s: CVState): CVState => CoVua.normalize(JSON.parse(JSON.stringify(s, (_k, v) => (v === null || (Array.isArray(v) && !v.length) ? undefined : v))))

describe('cờ vua: luật đi quân', () => {
  // số nước chuẩn đã công bố của các thế thử thông dụng
  it.each([
    [START, 4, 197281],
    ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3, 97862],
    ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 5, 674624],
    ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 4, 422333],
    ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3, 62379],
  ])('đếm đúng số nước %s', (fen, d, n) => {
    const p = parseFen(fen)
    expect(perft(p, d)).toBe(n)
    expect(toFen(p)).toBe(fen) // lùi lại hết thì bàn cờ như cũ
  }, 60_000)
  it('ký hiệu nước đi', () => {
    expect(notation(parseFen(START), fromUci('g1f3'))).toBe('Mf3')
    expect(notation(parseFen('4k3/P7/8/8/8/8/8/4K2R w K - 0 1'), fromUci('a7a8q'))).toBe('a8=H+')
    expect(notation(parseFen('4k3/8/8/8/8/8/8/4K2R w K - 0 1'), fromUci('e1g1'))).toBe('O-O')
    expect(notation(parseFen('4k3/8/8/8/8/8/8/R2K3R w - - 0 1'), fromUci('h1e1'))).toBe('Xe1+')
    expect(notation(parseFen('4k3/8/8/8/8/2N3N1/8/4K3 w - - 0 1'), fromUci('c3e4'))).toBe('Mce4')
  })
  it('không đủ quân để chiếu hết', () => {
    expect(deadDraw(parseFen('4k3/8/8/8/8/8/8/4K1N1 w - - 0 1'))).toBe(true)
    expect(deadDraw(parseFen('4kb2/8/8/8/8/8/8/2B1K3 w - - 0 1'))).toBe(true)
    expect(deadDraw(parseFen('4kn2/8/8/8/8/8/8/2B1K3 w - - 0 1'))).toBe(false)
    expect(deadDraw(parseFen('4k3/8/8/8/8/8/P7/4K3 w - - 0 1'))).toBe(false)
  })
})

describe('cờ vua: ván đấu', () => {
  it('chiếu hết', () => {
    const s = play(fresh(), 'f2f3', 'e7e5', 'g2g4', 'd8h4')
    expect([s.end, s.win, turn(s)]).toEqual(['mate', 1, -1])
    expect(CoVua.apply(s, 0, { t: 'resign' }, Math.random)).toBeNull()
  })
  it('hết nước đi (pat)', () => {
    const s = play(fresh(), ...'e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6'.split(' '))
    expect([s.end, s.win]).toEqual(['stale', -1])
  })
  it('lặp thế ba lần thì hoà', () => {
    const loop = ['g1f3', 'g8f6', 'f3g1', 'f6g8']
    const s = play(fresh(), ...loop, ...loop.slice(0, 3))
    expect(s.end).toBe('')
    expect(play(s, loop[3]).end).toBe('repeat')
  })
  it('sai lượt, sai nước, người xem đều bị chặn', () => {
    const s = fresh()
    const mv = (m: string): CVAction => ({ t: 'mv', m, now: T })
    expect(CoVua.apply(s, 1, mv('e7e5'), Math.random)).toBeNull()
    expect(CoVua.apply(s, 0, mv('e2e5'), Math.random)).toBeNull()
    expect(CoVua.apply(s, -1, { t: 'resign' }, Math.random)).toBeNull()
  })
  it('đồng hồ: trừ giờ, cộng giờ, hết giờ thì thua', () => {
    const s = fresh({ time: '3+2' })
    const n = CoVua.apply(s, 0, { t: 'mv', m: 'e2e4', now: s.t0 + 10_000 }, Math.random)!
    expect(n.clk).toEqual([172_000, 180_000])
    expect(clockOf(n, -1, n.t0 + 5000)).toBe(175_000)
    expect(clockOf(n, 1, n.t0 + 5000)).toBe(172_000)
    expect(CoVua.apply(n, 1, { t: 'tick', now: deadline(n) - 1 }, Math.random)).toBeNull()
    expect(CoVua.apply(n, 1, { t: 'tick', now: deadline(n) }, Math.random)).toMatchObject({ end: 'time', win: 0 })
    expect(CoVua.apply(n, 1, { t: 'mv', m: 'e7e5', now: deadline(n) + 1 }, Math.random)).toMatchObject({ end: 'time', win: 0 })
    const bare = { ...n, fen: '4k3/8/8/8/8/8/P7/4K3 w - - 0 1' }
    expect(CoVua.apply(bare, 0, { t: 'tick', now: deadline(bare) }, Math.random)).toMatchObject({ end: 'timedead', win: -1 })
  })
  it('xin hoà, xin đi lại', () => {
    const s = play(fresh(), 'e2e4', 'e7e5')
    const ask = CoVua.apply(s, 0, { t: 'ask', what: 'undo' }, Math.random)!
    expect(CoVua.apply(ask, 0, { t: 'reply', ok: true, now: T }, Math.random)).toBeNull()
    const back = CoVua.apply(ask, 1, { t: 'reply', ok: true, now: ask.t0 + 500 }, Math.random)!
    expect(back.moves).toBe('')
    expect(back.fen).toBe(START)
    // người đã đi xong xin lại thì chỉ lùi một nước
    const one = CoVua.apply(CoVua.apply(s, 1, { t: 'ask', what: 'undo' }, Math.random)!, 0, { t: 'reply', ok: true, now: s.t0 }, Math.random)!
    expect(moveList(one)).toEqual(['e2e4'])
    const no = CoVua.apply(ask, 1, { t: 'reply', ok: false, now: T }, Math.random)!
    expect([no.no, no.ask]).toEqual([0, null])
    expect(CoVua.apply(no, 0, { t: 'ask', what: 'draw' }, Math.random)).toBeNull() // chưa đi nước mới
    const draw = CoVua.apply(s, 0, { t: 'ask', what: 'draw' }, Math.random)!
    expect(CoVua.apply(draw, 1, { t: 'reply', ok: true, now: T }, Math.random)!.end).toBe('agree')
    expect(play(draw, 'g1f3').ask).toEqual({ seat: 0, what: 'draw' })
    expect(play(draw, 'g1f3', 'b8c6').ask).toBeNull()
  })
  it('chọn bên theo cài đặt', () => {
    expect(newState([2, 5], () => 0.9, { host: 5, side: 'host' })).toMatchObject({ white: 5, black: 2 })
    expect(newState([2, 5], () => 0.1, { host: 5, side: 'guest' })).toMatchObject({ white: 2, black: 5 })
  })
  it('qua Firebase vẫn nguyên trạng thái', () => {
    let s = fresh()
    expect(firebase(s)).toEqual(s)
    s = CoVua.apply(play(s, 'e2e4'), 0, { t: 'emo', e: 2, now: T }, Math.random)!
    expect(firebase(s)).toEqual(s)
    expect(CoVua.apply(s, 0, { t: 'emo', e: 1, now: T + 100 }, Math.random)).toBeNull()
  })
})

describe('cờ vua: khán đài', () => {
  const room = () => newState([0, 1, 2, 3], () => 0.1, { host: 0, side: 'host', now: T, bots: [1] })
  const act = (s: CVState, seat: number, a: CVAction) => CoVua.apply(s, seat, a, Math.random)
  it('người thật đánh trước, máy ngồi khán đài', () => {
    expect(room()).toMatchObject({ white: 0, black: 2, queue: [3, 1] })
  })
  it('đoán nước, chấm điểm, không chấm hai lần khi đi lại', () => {
    let s = act(room(), 3, { t: 'guess', m: 'e2e4' })!
    expect(act(s, 3, { t: 'guess', m: 'd2d4' })).toBeNull()
    expect(act(s, 1, { t: 'guess', m: 'e2e5' })).toBeNull()
    expect(act(s, 2, { t: 'guess', m: 'e2e4' })).toBeNull() // người đang đánh
    s = act(s, 1, { t: 'guess', m: 'e2e3' })!
    s = play(s, 'e2e4')
    expect(s.pts.slice(0, 4)).toEqual([0, 1, 0, 3])
    expect(firebase(s)).toEqual(s)
    s = act(act(s, 0, { t: 'ask', what: 'undo' })!, 2, { t: 'reply', ok: true, now: s.t0 })!
    s = play(act(s, 3, { t: 'guess', m: 'e2e4' })!, 'e2e4')
    expect(s.pts[3]).toBe(3)
  })
  it('hỏi khán đài tối đa hai lần', () => {
    let s = room()
    expect(act(s, 2, { t: 'help' })).toBeNull()
    for (const m of ['e2e4 e7e5', 'd2d4 d7d5']) {
      s = act(s, 0, { t: 'help' })!
      expect(act(s, 0, { t: 'help' })).toBeNull()
      expect(bot(s, 1, Math.random, s.t0 + 2000).t).toBe('guess')
      s = play(s, ...m.split(' '))
    }
    expect(act(s, 0, { t: 'help' })).toBeNull()
  })
  it('thắng ở lại, thua nhường ghế, cổ vũ đúng được điểm', () => {
    let s = act(room(), 3, { t: 'fan', side: -1 })!
    expect(act(s, 3, { t: 'fan', side: 1 })).toBeNull()
    expect(act(s, 0, { t: 'next', now: T, away: [] })).toBeNull()
    s = act(s, 0, { t: 'resign' })!
    expect(s.pts.slice(0, 4)).toEqual([0, 0, 10, 5])
    expect(act(s, 3, { t: 'next', now: T, away: [3] })).toMatchObject({ white: 1, black: 2, queue: [3, 0] })
    s = act(s, 3, { t: 'next', now: T, away: [] })!
    expect(s).toMatchObject({ white: 3, black: 2, queue: [1, 0], champ: 2, streak: 1, end: '', moves: '', fans: [0, 0, 0, 0, 0, 0, 0, 0] })
    s = act(s, 3, { t: 'resign' })!
    expect(s.streak).toBe(2)
    expect(firebase(s)).toEqual(s)
  })
  it('hai người thì đổi màu', () => {
    expect(act(act(fresh(), 0, { t: 'resign' })!, 0, { t: 'next', now: T, away: [] })).toMatchObject({ white: 1, black: 0, queue: [] })
  })
  it('ném đồ có giãn cách, không ném vào mình', () => {
    const s = act(room(), 3, { t: 'toss', k: 0, to: 0, now: T })!
    expect(act(s, 3, { t: 'emo', e: 0, now: T + 500 })).toBeNull()
    expect(act(s, 3, { t: 'toss', k: 0, to: 3, now: T + 9000 })).toBeNull()
    expect(act(s, 5, { t: 'toss', k: 0, to: 0, now: T })).toBeNull()
  })
})

describe('cờ vua: máy', () => {
  it('thấy chiếu hết trong một và hai nước', () => {
    for (const lv of ['easy', 'normal', 'hard'] as const) expect(toUci(think(parseFen('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1'), lv, rng(3))!)).toBe('a1a8')
    expect(toUci(think(parseFen('kbK5/pp6/1P6/8/8/8/8/R7 w - - 0 1'), 'hard', rng(3))!)).toBe('a1a6')
  })
  it('mức vừa không bỏ Hậu cho ăn', () => {
    const p = parseFen('rnbqkbnr/ppp1pppp/8/3p4/4Q3/8/PPPP1PPP/RNB1KBNR w KQkq - 0 1')
    for (let i = 0; i < 8; i++) expect(toUci(think(p, 'normal', rng(i))!).startsWith('e4')).toBe(true)
  })
  it('máy đấu máy luôn đi đúng luật và ván luôn kết thúc', () => {
    for (let g = 0; g < 6; g++) {
      const rnd = rng(g + 1)
      let s = newState([0, 1], rnd, { level: g % 2 ? 'normal' : 'easy', now: Date.now() - 3000 })
      let n = 0
      while (!s.end) {
        const next = CoVua.apply(s, turn(s), bot(s, turn(s), rnd, s.t0 + 5000), rnd)
        if (!next) throw new Error('máy đi sai ở ' + s.fen)
        s = firebase({ ...next, t0: Date.now() })
        if (++n > 1200) throw new Error('ván quá dài')
      }
      expect(n).toBeGreaterThan(8)
      expect(s.end).not.toBe('time')
    }
  }, 120_000)
  it('mức khó thắng mức dễ', () => {
    const rnd = rng(9)
    let s = newState([0, 1], rnd, { side: 'host', host: 0, now: Date.now() - 3000 })
    while (!s.end && moveList(s).length < 300) {
      const me = turn(s)
      const a = bot({ ...s, level: me === 1 ? 'hard' : 'easy' }, me, rnd, s.t0 + 5000)
      s = { ...CoVua.apply(s, me, a, rnd)!, t0: Date.now() }
    }
    expect([s.end, s.win]).toEqual(['mate', 1])
  }, 120_000)
})
