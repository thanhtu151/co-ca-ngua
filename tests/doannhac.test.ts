// Kiểm thử "Đoán Bài Hát": kho bài, so khớp, điểm, chọn nhanh, và chơi ngẫu nhiên tới hết ván
import { describe, expect, it } from 'vitest'
import {
  CHOOSE_MS, DoanNhac, HOST_CHOOSE_MS, LISTEN_SONGS, LIVE, MAX_CLUE, PERFORMER_PTS, PICK_AT, PICK_PTS, REVEAL_MS,
  apply, bot, deadline, isCorrect, isNear, makeChoices, newState, normalize, pickOptions, result, revealedAt, songOf,
  type DNAction, type DNState,
} from '../src/games/doannhac/logic'
import { EMOJIS, EMOJI_KEYS, SONGS, TUNES, parseTune, songById } from '../src/games/doannhac/songs'
import { songTimes } from '../src/games/doannhac/synth'
import { normText } from '../src/games/vedoan/logic'

const T0 = 1_700_000_000_000
function mkRnd(seed: number) {
  let x = seed >>> 0 || 1
  return () => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0) / 0x100000000)
}
/** Giống Firebase: bỏ mảng rỗng, mảng thành object */
function fb(x: unknown): unknown {
  if (Array.isArray(x)) return x.length ? Object.fromEntries(x.map((v, i) => [i, fb(v)])) : undefined
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, fb(v)]).filter(([, v]) => v !== undefined))
  return x
}
/** Ván đang diễn một bài cho trước; ghế đầu làm nhạc công */
function playing(id: string, players = [0, 1, 2]): DNState {
  const s = { ...newState(players, mkRnd(3), { now: T0, playSeconds: 60, deck: 'tune' }), options: [id] }
  return apply(s, players[0], { t: 'choose', i: 0, now: T0 }, mkRnd(5))!
}

describe('kho bài', () => {
  it('id, tên và tên gọi khác không trùng giữa các bài', () => {
    expect(new Set(SONGS.map((s) => s.id)).size).toBe(SONGS.length)
    const owner = new Map<string, string>()
    for (const s of SONGS)
      for (const k of new Set([s.title, ...s.alias].map((x) => normText(x).replace(/ /g, '')))) {
        expect(k.length, s.title).toBeGreaterThan(1)
        expect(owner.get(k), `${s.title} trùng ${k}`).toBeUndefined()
        owner.set(k, s.id)
      }
  })
  it('bài đàn có nốt trong tầm nghe rõ, dài vừa phải; bài emoji có gợi ý hợp lệ', () => {
    for (const s of TUNES) {
      expect(s.notes.length, s.title).toBeGreaterThanOrEqual(12)
      for (const n of s.notes) expect(n.m >= 52 && n.m <= 86 && n.d > 0, `${s.title} ${n.m}`).toBe(true)
      expect(songTimes(s).total, s.title).toBeLessThan(45_000)
    }
    for (const s of EMOJIS) expect(s.emoji.length >= 2 && s.emoji.length <= MAX_CLUE && s.emoji.every((e) => EMOJI_KEYS.includes(e)), s.title).toBe(true)
    expect(() => parseTune('h4')).toThrow()
    expect(parseTune('c4 a4:.5 bb4')).toEqual([{ m: 60, d: 1 }, { m: 69, d: 0.5 }, { m: 70, d: 0.5 }])
  })
  it('mỗi kiểu bài cho 3 lựa chọn đúng loại, tránh bài đã dùng', () => {
    const kinds = (d: 'mix' | 'tune' | 'emoji') => pickOptions(d, [], mkRnd(9)).map((id) => songById(id)!.kind)
    expect(kinds('tune')).toEqual(['tune', 'tune', 'tune'])
    expect(kinds('emoji')).toEqual(['emoji', 'emoji', 'emoji'])
    expect(new Set(kinds('mix')).size).toBe(2)
    const used = TUNES.slice(0, 20).map((x) => x.id)
    for (let i = 1; i < 40; i++) expect(pickOptions('tune', used, mkRnd(i)).some((x) => used.includes(x))).toBe(false)
  })
  it('chọn nhanh: 4 bài khác nhau, có đáp án, cùng loại', () => {
    SONGS.forEach((s, i) => {
      const c = makeChoices(s, mkRnd(i + 1))
      expect(new Set(c).size).toBe(4)
      expect(c).toContain(s.id)
      expect(c.every((x) => songById(x)!.kind === s.kind)).toBe(true)
    })
  })
})

describe('đoán', () => {
  it('không cần dấu, nhận tên gọi khác, báo gần đúng', () => {
    const s = songById('dem-thanh-vo-cung')!
    expect(isCorrect('dem thanh vo cung', s)).toBe(true)
    expect(isCorrect('Silent Night!', s)).toBe(true)
    expect(isNear('dem thanh vo cug', s)).toBe(true)
    expect(isCorrect('dem', s)).toBe(false)
    expect(isNear('jingle bells', s)).toBe(false)
  })
  it('đoán đúng được điểm cả hai bên; mọi người xong thì công bố', () => {
    let s = playing('trong-com')
    expect(apply(s, 0, { t: 'guess', text: 'trong com', now: T0 + 5 }, Math.random)).toBeNull()
    s = apply(s, 1, { t: 'guess', text: 'Tróng cờm', now: T0 + 1000 }, Math.random)!
    expect(s.scores[1]).toBeGreaterThan(90)
    expect(s.scores[0]).toBe(PERFORMER_PTS)
    expect(apply(s, 1, { t: 'guess', text: 'trong com', now: T0 + 2000 }, Math.random)).toBeNull()
    s = apply(s, 2, { t: 'guess', text: 'lac troi', now: T0 + 2000 }, Math.random)!
    expect(s.feed.at(-1)).toMatchObject({ k: 'say', text: 'lac troi' })
    s = apply(s, 2, { t: 'guess', text: 'trong com', now: T0 + 3000 }, Math.random)!
    expect(s.phase).toBe('reveal')
    expect(s.scores[1]).toBeGreaterThan(s.scores[2])
  })
  it('chọn nhanh chỉ mở cuối lượt, sai thì hết quyền đoán', () => {
    let s = playing('jingle-bells')
    const right = s.choices.indexOf('jingle-bells')
    const open = T0 + s.dur * PICK_AT
    expect(apply(s, 1, { t: 'pick', i: right, now: open - 10 }, Math.random)).toBeNull()
    s = apply(s, 1, { t: 'pick', i: (right + 1) % 4, now: open }, Math.random)!
    expect(apply(s, 1, { t: 'pick', i: right, now: open + 1 }, Math.random)).toBeNull()
    expect(apply(s, 1, { t: 'guess', text: 'jingle bells', now: open + 1 }, Math.random)).toBeNull()
    s = apply(s, 2, { t: 'pick', i: right, now: open + 5 }, Math.random)!
    expect(s.scores[2]).toBe(PICK_PTS)
    expect(s.phase).toBe('reveal')
  })
  it('chữ cái mở dần theo thời gian', () => {
    const s = playing('bac-kim-thang')
    expect(revealedAt(s, T0 + 1000)).toHaveLength(0)
    expect(revealedAt(s, T0 + s.dur * 0.9)).toHaveLength(3)
  })
  it('emoji: chỉ nhạc công, chỉ hình trong bảng, không gõ được chữ', () => {
    let s = playing('lac-troi')
    expect(apply(s, 1, { t: 'clue', list: ['🌊'], now: T0 + 1 }, Math.random)).toBeNull()
    expect(apply(s, 0, { t: 'clue', list: ['lạc trôi'], now: T0 + 1 }, Math.random)).toBeNull()
    expect(apply(s, 0, { t: 'clue', list: Array(MAX_CLUE + 1).fill('🌊'), now: T0 + 1 }, Math.random)).toBeNull()
    s = apply(s, 0, { t: 'clue', list: ['🛶', '🌊'], now: T0 + 1 }, Math.random)!
    expect(normalize(fb(s)).clue).toEqual(['🛶', '🌊'])
    expect(apply(playing('jingle-bells'), 0, { t: 'clue', list: ['🌊'], now: T0 + 1 }, Math.random)).toBeNull()
  })
})

describe('quản trò mở nhạc', () => {
  const start = (title: string) => apply(newState([0, 1, 2], mkRnd(3), { now: T0, deck: 'host' }), 0, { t: 'host', title, now: T0 + 10 }, mkRnd(4))
  it('chỉ quản trò, đúng chế độ, tên phải có chữ', () => {
    const s = newState([0, 1], mkRnd(3), { now: T0, deck: 'host' })
    expect(s.dur).toBe(HOST_CHOOSE_MS)
    expect(apply(s, 1, { t: 'host', title: 'Bài A', now: T0 }, Math.random)).toBeNull()
    expect(apply(s, 0, { t: 'host', title: ' !! ', now: T0 }, Math.random)).toBeNull()
    expect(apply(newState([0, 1], mkRnd(3), { now: T0, deck: 'tune' }), 0, { t: 'host', title: 'Bài A', now: T0 }, Math.random)).toBeNull()
  })
  it('bỏ qua phần trong ngoặc, ft. và tên ca sĩ; 4 đáp án khác nhau', () => {
    for (const t of ['Trời Xanh (Remix)', 'Trời Xanh ft. Ai Đó', 'Trời Xanh - Ai Đó']) {
      const s = start(t)!
      expect(isCorrect('troi xanh', songOf(s)!), t).toBe(true)
      expect(s.choices).toContain(LIVE)
      expect(new Set(s.choices).size).toBe(4)
      expect(normalize(fb(s))).toEqual(s)
    }
    // trùng bài trong kho thì không có hai đáp án giống nhau
    for (let i = 0; i < 40; i++) expect(start('lac troi')!.choices).not.toContain('lac-troi')
  })
  it('chấm tay: chỉ cho người đã gõ đáp án trong lượt này, mỗi người một lần', () => {
    let s = start('Trời Xanh')!
    expect(apply(s, 0, { t: 'accept', seat: 1, now: T0 + 20 }, Math.random)).toBeNull()
    s = apply(s, 1, { t: 'guess', text: 'blue sky', now: T0 + 20 }, Math.random)!
    expect(apply(s, 2, { t: 'accept', seat: 1, now: T0 + 30 }, Math.random)).toBeNull()
    s = apply(s, 0, { t: 'accept', seat: 1, now: T0 + 30 }, Math.random)!
    expect([s.got[1] > 0, s.scores[0]]).toEqual([true, PERFORMER_PTS])
    expect(apply(s, 0, { t: 'accept', seat: 1, now: T0 + 40 }, Math.random)).toBeNull()
  })
  it('hết giờ chọn thì rơi về bài có giai điệu', () => {
    const s = apply(newState([0, 1], mkRnd(3), { now: T0, deck: 'host' }), 1, { t: 'tick', now: T0 + HOST_CHOOSE_MS }, mkRnd(1))!
    expect(songOf(s)!.kind).toBe('tune')
  })
})

describe('nghe và đoán', () => {
  it('mặc định: vào là phát nhạc, ai cũng đoán được, không ai ăn điểm nhạc công', () => {
    let s = newState([2, 5], mkRnd(3), { now: T0, rounds: 1, host: 5 })
    expect([s.deck, s.phase, s.performer, songOf(s)!.kind]).toEqual(['listen', 'play', -1, 'tune'])
    s = apply(s, 2, { t: 'guess', text: songOf(s)!.title, now: T0 + 3000 }, mkRnd(1))!
    expect(s.scores.filter((x) => x > 0)).toHaveLength(1)
    expect(apply(s, 2, { t: 'skip', now: T0 + 3500 }, mkRnd(1))).toBeNull()
    s = apply(s, 5, { t: 'guess', text: songOf(s)!.title, now: T0 + 4000 }, mkRnd(1))!
    expect(s.phase).toBe('reveal')
    s = apply(s, 5, { t: 'skip', now: T0 + 5000 }, mkRnd(1))!
    expect([s.phase, s.idx]).toEqual(['play', 1])
  })
})

describe('máy chọn bài', () => {
  it('máy ưu tiên bài có giai điệu ', () => {
    for (let i = 1; i < 60; i++) {
      const s = newState([0, 1], mkRnd(i), { now: T0, deck: 'mix' })
      const a = bot(s, 0, mkRnd(i * 7), T0 + 1)
      expect(a.t === 'choose' && songById(s.options[a.i])!.kind).toBe('tune')
    }
  })
})

describe('hết giờ và cả ván', () => {
  it('tick chỉ có tác dụng khi hết hạn', () => {
    let s = newState([0, 1], mkRnd(1), { now: T0, rounds: 1, deck: 'tune' })
    expect(apply(s, 0, { t: 'tick', now: T0 + CHOOSE_MS - 1 }, mkRnd(1))).toBeNull()
    s = apply(s, 0, { t: 'tick', now: T0 + CHOOSE_MS }, mkRnd(1))!
    expect(s.phase).toBe('play')
    s = apply(s, 0, { t: 'tick', now: deadline(s) }, mkRnd(1))!
    expect(s.phase).toBe('reveal')
    s = apply(s, 0, { t: 'tick', now: s.t0 + REVEAL_MS }, mkRnd(1))!
    expect([s.phase, s.performer]).toEqual(['choose', 1])
  })
  it('ngẫu nhiên: 200 ván đều kết thúc, qua Firebase vẫn nguyên trạng thái', () => {
    for (let g = 1; g <= 200; g++) {
      const rnd = mkRnd(g)
      const players = [0, 1, 2, 3, 4, 5, 6, 7].filter(() => rnd() < 0.6)
      if (players.length < 2) players.splice(0, players.length, 2, 6)
      let s = newState(players, rnd, { now: T0, rounds: 1 + (g % 3), deck: ['mix', 'tune', 'emoji', 'host', 'listen'][g % 5], host: players[0] })
      let now = T0
      const turns = new Map<number, number>()
      let steps = 0
      while (!result(s)) {
        expect(++steps).toBeLessThan(5000)
        now += Math.floor(rnd() * 6000)
        const seat = players[Math.floor(rnd() * players.length)]
        const wild: DNAction[] = [
          { t: 'guess', text: rnd() < 0.3 ? songOf(s)?.title || 'x' : 'sai rồi', now },
          { t: 'pick', i: Math.floor(rnd() * 5), now },
          { t: 'choose', i: Math.floor(rnd() * 4), now },
          { t: 'clue', list: ['❤️'], now },
          { t: 'host', title: 'Bài Thử (Remix)', now },
          { t: 'accept', seat: players[0], now },
          bot(s, seat, rnd, now),
          { t: 'tick', now },
        ]
        const before = JSON.stringify(s)
        const n = apply(s, seat, wild[Math.floor(rnd() * wild.length)], rnd)
        expect(JSON.stringify(s)).toBe(before)
        if (!n) continue
        if (n.phase === 'play' && s.phase === 'choose') turns.set(n.performer, (turns.get(n.performer) || 0) + 1)
        expect(normalize(fb(n))).toEqual(n)
        s = n
      }
      if (s.deck === 'listen') expect(new Set(s.used).size).toBe(s.rounds * LISTEN_SONGS)
      else for (const p of players) expect(turns.get(p)).toBe(s.rounds)
      expect([...result(s)!].sort()).toEqual([...players].sort())
    }
  })
  it('hành động hết giờ của máy luôn hợp lệ', () => {
    let s = newState([1, 4], mkRnd(2), { now: T0 })
    for (let i = 0; !result(s); i++) {
      expect(i).toBeLessThan(50)
      const n = apply(s, DoanNhac.turn(s), bot(s, DoanNhac.turn(s), mkRnd(i + 1)), mkRnd(i + 1))
      expect(n).not.toBeNull()
      s = n!
    }
  })
})
