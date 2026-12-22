import { describe, expect, it } from 'vitest'
import { evaluate, think } from '../src/games/cotuong/ai'
import { CoTuong, boardsOf, deadline, perMoveMs, plies, repetition, type CTAction, type CTState } from '../src/games/cotuong/logic'
import { advice, challenger, guessAt, normalizeFan, scoreGuess, type Fan } from '../src/games/cotuong/stands'
import { START, boardText, checkers, inCheck, legalMoves, moveName, packMove, parseBoard, play, type Board, type Side } from '../src/games/cotuong/rules'

const seeded = (n: number) => () => ((n = (n * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
const R = seeded(7)
const sq = (r: number, c: number) => r * 9 + c
/** Dựng bàn từ danh sách "chữ quân, hàng, cột" */
const setup = (...ps: [string, number, number][]): Board => {
  const a = Array(90).fill('.')
  for (const [p, r, c] of ps) a[sq(r, c)] = p
  return parseBoard(a.join(''))
}
const dests = (b: Board, side: Side, from: number) => legalMoves(b, side).filter((m) => m.from === from).map((m) => m.to).sort((x, y) => x - y)
const fresh = (o: Record<string, unknown> = {}) => CoTuong.newState([0, 1], R, { host: 0, first: 'host', minutes: 10, now: 1000, ...o })
const mv = (s: CTState, from: number, to: number, now?: number) => CoTuong.apply(s, s.players[s.cur], { t: 'move', from, to, now }, R)
const run = (s: CTState, ...ms: [number, number][]) => ms.reduce((x, [f, t]) => mv(x, f, t)!, s)
/** Ván ở một thế dựng sẵn (không có biên bản) */
const from = (b: Board, cur: Side = 0): CTState => ({ ...fresh({ minutes: 0 }), board: boardText(b), cur })

describe('cờ tướng: cách đi', () => {
  it('số nước từ thế đầu khớp số liệu chuẩn', () => {
    const count = (b: Board, s: Side, d: number): number => {
      const ms = legalMoves(b, s)
      return d === 1 ? ms.length : ms.reduce((n, m) => n + count(play(b, m), s ? 0 : 1, d - 1), 0)
    }
    expect([1, 2, 3].map((d) => count(parseBoard(START), 0, d))).toEqual([44, 1920, 79666])
  })
  it('mã bị cản chân, tượng bị cản mắt và không qua sông', () => {
    const b = setup(['K', 9, 4], ['k', 0, 3], ['H', 5, 4], ['p', 4, 4], ['E', 5, 2], ['P', 6, 3])
    expect(dests(b, 0, sq(5, 4))).toEqual([sq(4, 2), sq(4, 6), sq(6, 2), sq(6, 6), sq(7, 3), sq(7, 5)])
    expect(dests(b, 0, sq(5, 2))).toEqual([sq(7, 0)])
  })
  it('pháo ăn qua đúng một quân', () => {
    const b = setup(['K', 9, 4], ['k', 0, 3], ['C', 5, 0], ['p', 5, 3], ['h', 5, 6], ['r', 5, 8])
    expect(dests(b, 0, sq(5, 0)).filter((x) => Math.floor(x / 9) === 5)).toEqual([sq(5, 1), sq(5, 2), sq(5, 6)])
  })
  it('tốt qua sông mới được đi ngang, không đi lùi', () => {
    const b = setup(['K', 9, 4], ['k', 0, 3], ['P', 5, 0], ['P', 4, 6], ['p', 5, 8])
    expect(dests(b, 0, sq(5, 0))).toEqual([sq(4, 0)])
    expect(dests(b, 0, sq(4, 6))).toEqual([sq(3, 6), sq(4, 5), sq(4, 7)])
    expect(dests(b, 1, sq(5, 8))).toEqual([sq(5, 7), sq(6, 8)])
  })
  it('hai tướng không được thấy mặt nhau', () => {
    const b = setup(['K', 9, 4], ['k', 0, 4], ['R', 5, 4])
    expect(dests(b, 0, sq(5, 4)).every((x) => x % 9 === 4)).toBe(true)
    expect(dests(setup(['K', 9, 4], ['k', 0, 3]), 0, sq(9, 4))).not.toContain(sq(9, 3))
  })
  it('nhận ra mọi kiểu chiếu', () => {
    const k: [string, number, number] = ['k', 0, 4]
    const chk = (...ps: [string, number, number][]) => checkers(setup(k, ['K', 9, 3], ...ps), 1)
    expect(chk(['R', 6, 4])).toEqual([sq(6, 4)])
    expect(chk(['C', 6, 4])).toEqual([])
    expect(chk(['C', 6, 4], ['e', 2, 4])).toEqual([sq(6, 4)])
    expect(chk(['H', 2, 3])).toEqual([sq(2, 3)])
    expect(chk(['H', 2, 3], ['a', 1, 3])).toEqual([])
    expect(chk(['P', 0, 5])).toEqual([sq(0, 5)])
    expect(chk(['P', 1, 4])).toEqual([sq(1, 4)])
  })
  it('biên bản kiểu Việt Nam', () => {
    const b = parseBoard(START)
    expect(moveName(b, { from: sq(7, 7), to: sq(7, 4) })).toBe('Pháo 2 bình 5')
    expect(moveName(b, { from: sq(9, 7), to: sq(7, 6) })).toBe('Mã 2 tiến 3')
    expect(moveName(b, { from: sq(0, 7), to: sq(2, 6) })).toBe('Mã 8 tiến 7')
    expect(moveName(b, { from: sq(0, 0), to: sq(1, 0) })).toBe('Xe 1 tiến 1')
    const two = setup(['K', 9, 4], ['k', 0, 3], ['R', 5, 0], ['R', 7, 0])
    expect(moveName(two, { from: sq(5, 0), to: sq(2, 0) })).toBe('Xe trước tiến 3')
    expect(moveName(two, { from: sq(7, 0), to: sq(8, 0) })).toBe('Xe sau thoái 1')
  })
})

describe('cờ tướng: ván cờ', () => {
  it('chỉ người tới lượt mới đi được, và không sửa trạng thái cũ', () => {
    const s = fresh()
    const copy = JSON.stringify(s)
    expect(CoTuong.apply(s, 1, { t: 'move', from: 19, to: 22 }, R)).toBeNull()
    expect(CoTuong.apply(s, 5, { t: 'move', from: 64, to: 67 }, R)).toBeNull()
    expect(mv(s, 64, 19)).toBeNull()
    const n = mv(s, 64, 67)!
    expect(JSON.stringify(s)).toBe(copy)
    expect(CoTuong.turn(n)).toBe(1)
    expect(CoTuong.apply(n, 1, { t: 'move', from: 1, to: 20, ply: 0 }, R)).toBeNull() // nước tính cho thế cũ
  })
  it('chiếu hết, hết nước đi', () => {
    const mate = mv(from(setup(['K', 9, 4], ['k', 0, 3], ['R', 1, 8], ['R', 5, 7])), sq(5, 7), sq(0, 7))!
    expect([mate.over, mate.why, CoTuong.result(mate)]).toEqual([true, 'mate', [0, 1]])
    const stuck = mv(from(setup(['K', 9, 4], ['k', 0, 3], ['R', 5, 8])), sq(5, 8), sq(1, 8))!
    expect([stuck.why, stuck.winner]).toEqual(['stuck', 0])
  })
  it('hết quân tấn công thì hoà', () => {
    const b = mv(from(setup(['K', 9, 3], ['k', 0, 4], ['r', 8, 3])), sq(9, 3), sq(8, 3))!
    expect([b.why, b.winner]).toEqual(['bare', -1])
  })
  it('lặp thế 3 lần thì hoà', () => {
    const shuffle: [number, number][] = [[81, 72], [0, 9], [72, 81], [9, 0]]
    const s = run(fresh(), ...shuffle, ...shuffle.slice(0, 3))
    expect([s.over, repetition(boardsOf(s.moves), s.cur).times]).toEqual([false, 2])
    const e = mv(s, 9, 0)!
    expect([e.why, e.winner, CoTuong.result(e)]).toEqual(['repeat', -1, [0, 1]])
  })
  it('nhận ra bên chiếu liên tục để lặp thế', () => {
    // xe Đỏ chiếu qua lại hai hàng, tướng Đen chạy lên xuống
    const b = setup(['K', 9, 4], ['k', 0, 3], ['R', 0, 8], ['p', 3, 0])
    const boards = [b]
    const cyc: [number, number][] = [[sq(0, 3), sq(1, 3)], [sq(0, 8), sq(1, 8)], [sq(1, 3), sq(0, 3)], [sq(1, 8), sq(0, 8)]]
    for (let i = 0; i < 8; i++) {
      const [f, t] = cyc[i % 4]
      const m = legalMoves(boards.at(-1)!, i % 2 ? 0 : 1).find((x) => x.from === f && x.to === t)
      expect(m).toBeTruthy()
      boards.push(play(boards.at(-1)!, m!))
    }
    expect(boardText(boards[4])).toBe(boardText(b))
    for (const i of [2, 4, 6, 8]) expect(inCheck(boards[i], 1)).toBe(true)
    expect(repetition(boards, 1)).toEqual({ times: 3, chaser: 0 })
  })
  it('đồng hồ: trừ giờ, giới hạn mỗi nước, hết giờ thì thua', () => {
    const s = fresh({ minutes: 5 })
    expect(deadline(s)).toBe(1000 + perMoveMs(5))
    const n = mv(s, 64, 67, 11_000)!
    expect(n.clocks).toEqual([290_000, 300_000])
    expect(CoTuong.apply(n, 1, { t: 'tick', now: 12_000 }, R)).toBeNull()
    const over = CoTuong.apply(n, 1, { t: 'tick', now: 11_000 + 60_000 }, R)!
    expect([over.why, over.winner]).toEqual(['time', 0])
    expect(mv(n, 1, 20, 11_000 + 70_000)!.why).toBe('time')
    expect(deadline(fresh({ minutes: 0 }))).toBe(0)
    expect(deadline(fresh({ bots: [1] }))).toBe(0)
  })
  it('xin đi lại và cầu hoà với người', () => {
    let s = run(fresh(), [64, 67], [1, 20])
    s = CoTuong.apply(s, 0, { t: 'ask', what: 'undo' }, R)!
    expect(CoTuong.apply(s, 0, { t: 'answer', ok: true }, R)).toBeNull()
    const no = CoTuong.apply(s, 1, { t: 'answer', ok: false }, R)!
    expect([plies(no), no.ask, no.note?.t]).toEqual([2, null, 'refused'])
    const yes = CoTuong.apply(s, 1, { t: 'answer', ok: true, now: 5 }, R)!
    expect([yes.moves, yes.board, yes.cur, yes.t0]).toEqual(['', START, 0, 5])
    // đối thủ chưa kịp đi thì chỉ lùi một nước của mình
    const one = CoTuong.apply(CoTuong.apply(run(fresh(), [64, 67]), 0, { t: 'ask', what: 'undo' }, R)!, 1, { t: 'answer', ok: true }, R)!
    expect([plies(one), one.cur]).toEqual([0, 0])
    const mid = run(fresh(), [81, 72], [0, 9], [82, 63], [1, 18], [54, 45], [27, 36], [56, 47], [29, 38], [60, 51], [33, 42])
    const ask = CoTuong.apply(mid, 1, { t: 'ask', what: 'draw' }, R)!
    expect(CoTuong.apply(ask, 0, { t: 'answer', ok: true }, R)!.why).toBe('agree')
    const refused = CoTuong.apply(ask, 0, { t: 'answer', ok: false }, R)!
    expect(CoTuong.apply(refused, 1, { t: 'ask', what: 'draw' }, R)).toBeNull()
  })
  it('với máy: đi lại được ngay', () => {
    const s = run(fresh({ bots: [1] }), [64, 67], [1, 20])
    expect(CoTuong.apply(s, 0, { t: 'ask', what: 'undo' }, R)!.moves).toBe('')
  })
  it('xin thua', () => {
    const s = CoTuong.apply(fresh(), 1, { t: 'resign' }, R)!
    expect([s.over, s.winner, s.why]).toEqual([true, 0, 'resign'])
    expect(CoTuong.apply(s, 0, { t: 'resign' }, R)).toBeNull()
  })
})

describe('cờ tướng: khán đài', () => {
  const fan = (id: string, o: Partial<Fan> = {}): Fan => ({ ...normalizeFan(id, { n: id })!, ...o })
  it('hỏi khán đài: chỉ lúc tới lượt, 3 lần mỗi ván, mỗi lượt một lần', () => {
    let s = fresh({ minutes: 0 })
    expect(CoTuong.apply(s, 1, { t: 'help' }, R)).toBeNull()
    s = CoTuong.apply(s, 0, { t: 'help' }, R)!
    expect([s.helpPly, s.helps]).toEqual([0, [2, 3]])
    expect(CoTuong.apply(s, 0, { t: 'help' }, R)).toBeNull()
    expect(mv(s, 64, 67)!.helpPly).toBe(-1)
    expect(CoTuong.apply({ ...s, helpPly: -1, helps: [0, 3] }, 0, { t: 'help' }, R)).toBeNull()
  })
  it('chấm điểm và gom lời mách, bỏ lời đoán cũ hoặc của ván khác', () => {
    const s = fresh({ now: 77 })
    const a = { g: 77, k: 0, f: 64, t: 67 }
    expect(guessAt(fan('x', { ...a, k: 1 }), s, 0)).toBeNull()
    expect(guessAt(fan('x', { ...a, g: 5 }), s, 0)).toBeNull()
    expect([scoreGuess({ from: 64, to: 67 }, { from: 64, to: 67 }), scoreGuess({ from: 64, to: 65 }, { from: 64, to: 67 }), scoreGuess(null, { from: 64, to: 67 })]).toEqual([3, 1, 0])
    const tips = advice([fan('x', { ...a, t: 65 }), fan('y', a), fan('z', a), fan('cũ', { ...a, g: 1 })], s)
    expect(tips.map((t) => t.names)).toEqual([['y', 'z'], ['x']])
    expect(challenger([fan('x', { w: 9 }), fan('y', { w: 4 }), fan('z')])?.id).toBe('y')
    expect(normalizeFan('x', { s: 1 })).toBeNull()
  })
  it('ván đấu lại chỉ định được ai cầm Đỏ', () => {
    expect(fresh({ first: 'random', red: 1 }).players).toEqual([1, 0])
    expect(fresh({ first: 'random', red: 0 }).players).toEqual([0, 1])
  })
})

describe('cờ tướng: máy chơi', () => {
  it('thấy chiếu hết một nước, ở cả ba mức', () => {
    // ván thật, Đỏ sắp đi và có nước chiếu hết
    const moves = '826502228163072483670826564703136548293847380112382933422920191020112588898800031110121948370339372039407016405862535849883426081011040364372441111203041607190237010219'
    for (const level of [1, 2, 3]) {
      const b = play(boardsOf(moves).at(-1)!, think(moves, level, R, true).move!)
      expect([inCheck(b, 1), legalMoves(b, 1).length]).toEqual([true, 0])
    }
  })
  it('điểm cân bằng ở thế đầu, đối xứng hai phe', () => {
    expect(evaluate(parseBoard(START))).toBe(0)
  })
  it('máy đấu máy: luôn đi đúng luật, ván nào cũng có kết thúc, qua được Firebase', () => {
    for (let g = 0; g < 10; g++) {
      const rnd = seeded(100 + g)
      let s = CoTuong.newState([2, 5], rnd, { bots: [2, 5], level: (g % 2) + 1, now: 0 })
      for (let i = 0; !s.over; i++) {
        expect(i).toBeLessThan(700)
        const a = CoTuong.bot(s, CoTuong.turn(s), rnd) as CTAction
        const n = CoTuong.apply(s, CoTuong.turn(s), a, rnd)
        expect(n).not.toBeNull()
        // Firebase bỏ null và mảng rỗng, mảng có thể thành object
        const raw = JSON.parse(JSON.stringify(n, (_k, v) => (v === null || (Array.isArray(v) && !v.length) ? undefined : Array.isArray(v) ? { ...v } : v)))
        expect(CoTuong.normalize(raw)).toEqual(n)
        s = n!
      }
      expect(boardText(boardsOf(s.moves).at(-1)!)).toBe(s.board)
      expect(CoTuong.result(s)).toHaveLength(2)
    }
  })
  it('gói nước đi thành 4 chữ số', () => {
    expect(packMove({ from: 4, to: 89 })).toBe('0489')
  })
})
