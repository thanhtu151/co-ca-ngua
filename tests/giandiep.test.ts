import { describe, expect, it } from 'vitest'
import {
  GianDiep, MAX_ROUNDS, apply, alivePlayers, bot, clueProblem, deadline, isSpy, mentions, newState, normalize, rememberPair, result, spyCount, wordOf,
  type GDAction, type GDState,
} from '../src/games/giandiep/logic'
import { PAIRS, TOPICS, VAGUE } from '../src/games/giandiep/words'

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}
const start = (n = 4, seed = 1, o = {}) => newState([...Array(n).keys()], rng(seed), { now: 1000, ...o })
const must = (s: GDState, seat: number, a: GDAction) => {
  const n = apply(s, seat, a)
  expect(n).not.toBeNull()
  return n!
}
/** Hết giờ pha hiện tại */
const skip = (s: GDState) => apply(s, 0, { t: 'tick', now: deadline(s) })!
const toVote = (s: GDState) => {
  while (s.phase !== 'vote') s = skip(s)
  return s
}
const voteOut = (s: GDState, x: number) => {
  s = toVote(s)
  for (const p of alivePlayers(s)) s = must(s, p, { t: 'vote', target: p === x ? alivePlayers(s).find((q) => q !== x)! : x, now: s.t0 + 1 })
  expect(s.phase).toBe('reveal')
  expect(s.out).toBe(x)
  return skip(s)
}

describe('bộ từ', () => {
  it('đủ dữ liệu, không trùng, gợi ý máy không nhắc thẳng từ', () => {
    const seen = new Set<string>()
    for (const p of PAIRS) {
      expect(TOPICS.some((t) => t.id === p.topic)).toBe(true)
      const key = [...p.words].sort().join('|')
      expect(seen.has(key)).toBe(false)
      seen.add(key)
      expect(p.words[0]).not.toBe(p.words[1])
      expect(p.both.length).toBeGreaterThanOrEqual(3)
      for (const k of [0, 1] as const) {
        expect(p.own[k].length).toBeGreaterThanOrEqual(2)
        for (const h of [...p.both, ...p.own[k], ...VAGUE]) {
          expect(h.length).toBeLessThanOrEqual(40)
          expect(mentions(h, p.words[k]), `${p.words[k]}: ${h}`).toBe(false)
        }
      }
    }
    for (const t of TOPICS) expect(PAIRS.filter((p) => p.topic === t.id).length).toBeGreaterThan(12)
  })
  it('nhận ra câu nhắc thẳng từ', () => {
    expect(mentions('Con CHÓ nhà mình', 'Chó')).toBe(true)
    expect(mentions('con cho', 'Chó')).toBe(true)
    expect(mentions('cho mình một ly nhé', 'Chó')).toBe(false)
    expect(mentions('tra sua', 'Trà sữa')).toBe(true)
    expect(mentions('ngang ngược', 'Gà')).toBe(false)
    expect(mentions('trà-sữa!', 'Trà sữa')).toBe(true)
  })
})

describe('luật', () => {
  it('chia gián điệp theo số người', () => {
    expect([4, 5, 6, 7, 8].map((n) => spyCount(n))).toEqual([1, 1, 1, 2, 2])
    expect(spyCount(5, 2)).toBe(1)
    expect(spyCount(6, 2)).toBe(2)
    expect(spyCount(8, 1)).toBe(1)
    const s = start(8)
    expect(s.spies.length).toBe(2)
    for (const p of s.players) expect(wordOf(s, p)).toBe(s.words[isSpy(s, p) ? 1 : 0])
  })
  it('chủ đề và danh sách vừa chơi được tôn trọng', () => {
    let recent = ''
    const got: number[] = []
    for (let i = 0; i < 12; i++) {
      const s = start(4, i + 1, { topic: 'work', recent })
      expect(PAIRS[s.pair].topic).toBe('work')
      got.push(s.pair)
      recent = rememberPair(recent, s.pair)
      expect(recent.length).toBeLessThanOrEqual(40)
    }
    expect(new Set(got).size).toBe(12)
  })
  it('gợi ý giấu tới khi đủ người, rồi công bố cùng lúc', () => {
    let s = start()
    for (const p of s.players) s = must(s, p, { t: 'ready', now: 2000 })
    expect(s.phase).toBe('clue')
    expect(apply(s, 0, { t: 'clue', text: wordOf(s, 0), now: 2100 })).toBeNull()
    expect(apply(s, 0, { t: 'clue', text: '  ', now: 2100 })).toBeNull()
    for (const p of [0, 1, 2]) s = must(s, p, { t: 'clue', text: 'ý ' + p, now: 2200 })
    expect(s.clues.length).toBe(0)
    s = must(s, 0, { t: 'clue', text: 'đổi ý', now: 2300 })
    s = must(s, 3, { t: 'clue', text: 'ý 3', now: 2400 })
    expect(s.phase).toBe('talk')
    expect(s.clues.map((c) => c.text)).toEqual(['đổi ý', 'ý 1', 'ý 2', 'ý 3'])
    expect(clueProblem(s, 1, 'Đổi ý!')).not.toBe('')
  })
  it('dây nghi ngờ đổi và gỡ được, không tự nghi mình', () => {
    let s = skip(skip(start()))
    expect(s.phase).toBe('talk')
    expect(apply(s, 0, { t: 'sus', target: 0, now: 5 })).toBeNull()
    s = must(s, 0, { t: 'sus', target: 2, now: 5 })
    s = must(s, 0, { t: 'sus', target: -1, now: 5 })
    expect(s.sus[0]).toBe(-1)
  })
  it('hoà phiếu thì bầu lại trong nhóm hoà, vẫn hoà thì không ai bị loại', () => {
    let s = toVote(start())
    for (const [p, t] of [[0, 1], [1, 0], [2, 0], [3, 1]]) s = must(s, p, { t: 'vote', target: t, now: s.t0 + 1 })
    expect([s.phase, s.out, s.cand]).toEqual(['reveal', -1, [0, 1]])
    s = skip(s)
    expect([s.phase, s.again]).toEqual(['vote', 1])
    expect(apply(s, 0, { t: 'vote', target: 2, now: s.t0 + 1 })).toBeNull()
    for (const [p, t] of [[0, 1], [1, 0], [2, 0], [3, 1]]) s = must(s, p, { t: 'vote', target: t, now: s.t0 + 1 })
    s = skip(s)
    expect([s.phase, s.round, alivePlayers(s).length]).toEqual(['clue', 2, 4])
  })
  it('loại gián điệp rồi đoán sai thì dân thắng', () => {
    let s = start()
    s = voteOut(s, s.spies[0])
    expect(s.phase).toBe('guess')
    const other = s.players.find((p) => p !== s.out)!
    expect(apply(s, other, { t: 'guess', text: s.words[0], now: s.t0 + 1 })).toBeNull()
    s = must(s, s.out, { t: 'guess', text: 'không biết', now: s.t0 + 1 })
    expect([s.phase, s.winner, s.how]).toEqual(['over', 'town', 'found'])
    expect(result(s)!.at(-1)).toBe(s.spies[0])
  })
  it('gián điệp đoán trúng từ (không cần dấu) thì lật kèo', () => {
    let s = voteOut(start(4, 9), start(4, 9).spies[0])
    s = must(s, s.out, { t: 'guess', text: s.words[0].normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toUpperCase(), now: s.t0 + 1 })
    expect([s.winner, s.how]).toEqual(['spy', 'guess'])
    expect(result(s)![0]).toBe(s.spies[0])
  })
  it('loại nhầm hai người trong phòng 4 thì gián điệp thắng', () => {
    let s = start()
    const town = s.players.filter((p) => !isSpy(s, p))
    s = voteOut(s, town[0])
    expect(s.phase).toBe('clue')
    expect(apply(s, town[0], { t: 'clue', text: 'ma', now: s.t0 + 1 })).toBeNull()
    s = must(s, town[0], { t: 'throw', e: 0, to: town[1], now: s.t0 + 1 })
    expect(s.thr[town[0]]).toEqual({ n: 1, e: 0, to: town[1] })
    s = voteOut(s, town[1])
    expect([s.phase, s.winner, s.how]).toEqual(['over', 'spy', 'last'])
  })
  it('cả phòng bỏ đi thì ván vẫn tự kết thúc', () => {
    let s = start()
    for (let i = 0; i < 100 && s.phase !== 'over'; i++) s = skip(s)
    expect([s.winner, s.how, s.round]).toEqual(['spy', 'rounds', MAX_ROUNDS])
  })
  it('tick trước hạn không đổi gì', () => {
    const s = start()
    expect(apply(s, 0, { t: 'tick', now: s.t0 + 5 })).toBe(s)
  })
})

/** Mô phỏng Firebase: bỏ null và mảng rỗng, mảng thưa thành object */
function firebase(x: unknown): unknown {
  if (Array.isArray(x)) return x.length ? Object.fromEntries(x.map((v, i) => [i, firebase(v)])) : undefined
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, firebase(v)]).filter(([, v]) => v !== undefined))
  return x
}

describe('máy chơi hết ván', () => {
  it('500 ván ngẫu nhiên kết thúc, trạng thái sống qua Firebase', () => {
    const wins = { town: 0, spy: 0 }
    for (let g = 0; g < 500; g++) {
      const rnd = rng(g * 7 + 1)
      let s = GianDiep.newState([...Array(4 + (g % 5)).keys()], rnd, { now: 1000 })
      let now = 1000
      for (let i = 0; i < 4000 && s.phase !== 'over'; i++) {
        now += 500
        const before = s
        for (const p of s.players) {
          const a = bot(s, p, rnd, now)
          if (a.t === 'tick') continue
          const n = apply(s, p, a)
          if (n) s = n
        }
        if (now >= deadline(s)) s = apply(s, 0, bot(s, 0, rnd))!
        if (s !== before && i % 9 === 0) expect(normalize(JSON.parse(JSON.stringify(firebase(s))))).toEqual(s)
      }
      expect(s.phase).toBe('over')
      wins[s.winner as 'town' | 'spy']++
      expect(result(s)!.length).toBe(s.players.length)
      expect(JSON.stringify(s).length).toBeLessThan(9000)
    }
    expect(wins.town).toBeGreaterThan(80)
    expect(wins.spy).toBeGreaterThan(80)
  })
})
