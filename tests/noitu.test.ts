import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { DICT_VERSION, bare, getDict, parseDict, setDict, sylKey } from '../src/games/noitu/dict'
import {
  GRACE_MS, LOCK_FROM, MAX_TURNS, NoiTu, PAUSE_MS, READY_MS, REVIVE_WORDS, SEEDS, VOTE_MS,
  alive, bot, canUse, code, deadline, newState, normalize, options, resolve, usedSet,
  type NTAction, type NTState,
} from '../src/games/noitu/logic'

function lcg(seed: number) {
  let x = seed
  return () => ((x = (x * 16807) % 2147483647) / 2147483647)
}
const T0 = 1_000_000
const start = (seats: number[], o: Record<string, unknown> = {}) => newState(seats, lcg(7), { now: T0, ...o })
const put = (s: NTState, o: Partial<NTState>): NTState => ({ ...s, ...o })
const act = (s: NTState, seat: number, a: NTAction) => NoiTu.apply(s, seat, a, lcg(3))
const word = (s: NTState, text: string, dt = 5_000) => act(s, s.turn, { t: 'word', k: s.k, now: s.t0 + dt, text })
const tick = (s: NTState) => act(s, s.turn, { t: 'tick', k: s.k, now: deadline(s) })
const none = new Set<number>()

beforeAll(() => setDict(parseDict(readFileSync('public/tu-dien/noi-tu.txt', 'utf8'))))

describe('nối từ: từ điển', () => {
  it('mọi dòng là từ hai tiếng, không trùng, đủ mã 3 ký tự', () => {
    const d = getDict()!
    expect(d.words.length).toBeGreaterThan(40_000)
    expect(d.ends.length).toBe(DICT_VERSION + 1)
    expect(d.words.some((w) => w.includes('*'))).toBe(false)
    expect(d.words.every((w) => w.split(' ').length === 2 && w === w.normalize('NFC').toLowerCase())).toBe(true)
    expect(new Set(d.words.map((w) => w.split(' ').map(sylKey).join(' '))).size).toBe(d.words.length)
  })
  it('coi hai cách bỏ dấu và i/y là một', () => {
    for (const [a, b] of [['hoà', 'hòa'], ['thuỷ', 'thủy'], ['kỹ', 'kĩ'], ['lý', 'lí'], ['khoẻ', 'khỏe'], ['quý', 'quí']]) expect(sylKey(a)).toBe(sylKey(b))
    for (const [a, b] of [['tai', 'tay'], ['mèo', 'méo'], ['ma', 'mà'], ['thúi', 'thúy']]) expect(sylKey(a)).not.toBe(sylKey(b))
    expect(bare('Đường')).toBe('duong')
  })
  it('từ mở đầu nào cũng dễ nối', () => {
    const d = getDict()!
    for (const w of SEEDS) {
      const o = options(d, w.split(' ')[1], none)
      expect(o.filter((i) => d.common[i] && options(d, d.words[i].split(' ')[1], none).length > 1).length, w).toBeGreaterThanOrEqual(8)
    }
  })
})

describe('nối từ: đọc chữ người chơi gõ', () => {
  const ok = (need: string, text: string) => {
    const r = resolve(need, text, none)
    return r.ok ? r.w : r.why
  }
  it('gõ tiếng sau, gõ cả từ, viết hoa, không dấu đều được', () => {
    expect(ok('điện', 'thoại')).toBe('điện thoại')
    expect(ok('điện', ' Điện  THOẠI. ')).toBe('điện thoại')
    expect(ok('điện', 'thoai')).toBe('điện thoại')
    expect(ok('điện', 'dien thoai')).toBe('điện thoại')
    expect(ok('điện', 'thoại'.normalize('NFD'))).toBe('điện thoại')
  })
  it('báo đúng lý do khi sai', () => {
    expect(ok('điện', '')).toBe('empty')
    expect(ok('điện', 'máy bay')).toBe('head')
    expect(ok('điện', 'xyz')).toBe('unknown')
    const r = resolve('điện', 'thoại', none)
    expect(r.ok && resolve('điện', 'thoại', new Set([r.i]))).toMatchObject({ ok: false, why: 'used' })
  })
})

describe('nối từ: lượt chính', () => {
  it('nối đúng thì sang người kế, tiếng cuối thành tiếng phải nối', () => {
    const s = put(start([0, 2, 5]), { turn: 2, need: 'điện' })
    const n = word(s, 'thoai')!
    expect([n.turn, n.need, n.chain, n.k, n.words[2]]).toEqual([5, 'thoại', 1, 2, 1])
    expect(usedSet(n.used).size).toBe(1)
    expect(act(n, 2, { t: 'word', k: n.k, now: n.t0, text: 'thoai' })).toBeNull()
  })
  it('hết giờ mất tim, không nhận từ quá hạn hay lệnh hết giờ của lượt cũ', () => {
    const s = put(start([0, 1, 2]), { turn: 0, need: 'điện' })
    expect(word(s, 'thoai', s.limit + GRACE_MS + 1)).toBeNull()
    expect(act(s, 0, { t: 'tick', k: s.k, now: deadline(s) - 1 })).toBeNull()
    const n = tick(s)!
    expect([n.hearts[0], n.turn, n.t0]).toEqual([1, 1, deadline(s) + PAUSE_MS])
    expect(n.ev.at(-1)).toMatchObject({ t: 'miss', by: 0 })
    expect(act(n, 0, { t: 'tick', k: s.k, now: deadline(n) + 99_999 })).toBeNull()
  })
  it('khiên đỡ một lần', () => {
    const s = put(start([0, 1]), { turn: 0, shield: [1, 0, 0, 0, 0, 0, 0, 0] })
    const n = tick(s)!
    expect([n.hearts[0], n.shield[0]]).toEqual([2, 0])
  })
  it('chữ bí: đầu chuỗi không cho, về sau thì người kế mất tim', () => {
    const d = getDict()!
    const i = d.words.findIndex((w, j) => d.common[j] && !options(d, w.split(' ')[1], none).length && options(d, w.split(' ')[0], none).length > 8)
    const [a, b] = d.words[i].split(' ')
    const s = put(start([0, 1, 2]), { turn: 0, need: a, chain: 0 })
    expect(word(s, b)).toBeNull()
    const n = word(put(s, { chain: LOCK_FROM }), b)!
    expect([n.hearts[0], n.hearts[1], n.turn, n.chain]).toEqual([2, 1, 2, 0])
  })
  it('còn một người thì hết ván, xếp hạng theo thứ tự bị loại', () => {
    let s: NTState = put(start([0, 1, 2], { hearts: 1 }), { turn: 1 })
    s = tick(s)!
    expect(s.out).toEqual([1])
    s = tick(s)!
    expect(s.phase).toBe('over')
    expect(NoiTu.result(s)).toEqual([0, 2, 1])
    expect(NoiTu.turn(s)).toBe(-1)
  })
})

describe('nối từ: dây phụ, vật phẩm, hồn ma', () => {
  const side = (s: NTState, p: number, seed = 3) => {
    const d = getDict()!
    const i = options(d, s.side[p], usedSet(s.sideUsed[p]))[0]
    return NoiTu.apply(s, p, { t: 'side', now: T0, text: d.words[i] }, lcg(seed))!
  }
  it('đủ 3 từ được một vật phẩm; người đang tới lượt không dùng dây phụ', () => {
    let s = put(start([0, 1]), { turn: 0 })
    expect(act(s, 0, { t: 'side', now: T0, text: 'x' })).toBeNull()
    for (let i = 0; i < 3; i++) s = side(s, 1)
    expect([s.sideN[1], s.energy[1], s.items[1].length]).toEqual([3, 0, 1])
  })
  it('từng vật phẩm có tác dụng đúng', () => {
    const items = Array(8).fill('tsdgrc')
    const s = put(start([0, 1]), { turn: 0, items, need: 'điện' })
    const now = s.t0 + 1_000
    const use = (p: number, i: 't' | 's' | 'd' | 'g' | 'r' | 'c') => act(s, p, { t: 'item', i, k: s.k, now })
    expect(use(0, 't')!.limit).toBe(s.limit + 5_000)
    expect(use(1, 't')).toBeNull()
    expect(use(1, 's')!.shield[1]).toBe(1)
    expect(use(0, 'd')!.need).not.toBe('điện')
    expect(use(0, 'g')!.hint).toBeGreaterThanOrEqual(0)
    expect(use(1, 'r')!.limit).toBe(s.limit - 3_000)
    expect(use(0, 'r')).toBeNull()
    expect(use(1, 'c')!.ev.at(-1)).toMatchObject({ t: 'item', by: 1, to: 0, x: 'c' })
    expect(use(1, 'c')!.items[1]).toBe('tsdgr')
    // hối thúc luôn chừa ít nhất 4 giây
    expect(canUse(s, 1, 'r', s.t0 + s.limit - 4_000)).toBe(false)
  })
  it('hồn ma nối đủ từ thì hồi sinh, chỉ một lần', () => {
    let s = put(start([0, 1, 2]), { turn: 0 })
    s = { ...s, hearts: s.hearts.map((h, i) => (i === 1 ? 0 : h)), out: [1] }
    for (let i = 0; i < REVIVE_WORDS; i++) s = side(s, 1, i + 1)
    expect([s.hearts[1], s.revived[1], s.out.length]).toEqual([1, 1, 0])
    s = { ...s, hearts: s.hearts.map((h, i) => (i === 1 ? 0 : h)), out: [1] }
    for (let i = 0; i < REVIVE_WORDS; i++) s = side(s, 1, i + 1)
    expect(s.hearts[1]).toBe(0)
  })
})

describe('nối từ: cả bàn duyệt từ lạ', () => {
  const s = () => put(start([0, 1, 2]), { turn: 0, need: 'điện' })
  const ask = (x: NTState, text: string) => act(x, 0, { t: 'ask', k: x.k, now: x.t0 + 2_000, text })
  const vote = (x: NTState, p: number, yes: boolean) => act(x, p, { t: 'vote', k: x.k, now: x.t0 + 1_000, yes })
  it('chỉ xin được từ chưa có trong từ điển', () => {
    expect(ask(s(), 'thoại')).toBeNull()
    expect(ask(s(), 'máy bay')).toBeNull()
    expect(ask(s(), '<b>')).toBeNull()
    expect(ask(s(), 'nhà')?.phase).toBe('vote')
    expect(ask(put(s(), { bots: [1, 2] }), 'nhà')).toBeNull()
  })
  it('đa số đồng ý thì tính, hoà hoặc không ai bỏ phiếu thì không', () => {
    const v = ask(s(), 'nhà')!
    expect(vote(v, 0, true)).toBeNull()
    const yes = vote(vote(v, 1, true)!, 2, true)!
    expect([yes.phase, yes.turn, yes.need, yes.words[0]]).toEqual(['play', 1, 'nhà', 1])
    const tie = vote(vote(v, 1, true)!, 2, false)!
    expect([tie.phase, tie.turn, tie.need, tie.limit]).toEqual(['play', 0, 'điện', 10_000])
    expect(ask(tie, 'nhà')).toBeNull()
    const idle = act(v, 1, { t: 'tick', k: v.k, now: v.t0 + VOTE_MS })!
    expect([idle.phase, idle.turn]).toEqual(['play', 0])
  })
})

describe('nối từ: chạy cả ván', () => {
  it('ván toàn máy luôn kết thúc, trạng thái sống sót qua Firebase', () => {
    for (let seed = 1; seed <= 24; seed++) {
      const rnd = lcg(seed * 97)
      const seats = [0, 1, 2, 3, 4, 5, 6, 7].slice(0, 2 + (seed % 7))
      let s = newState(seats, rnd, { now: T0, bots: seats, hearts: 1 + (seed % 3), seconds: [8, 12, 16][seed % 3] })
      let now = T0 + READY_MS
      let size = 0
      while (s.phase !== 'over') {
        now += 500
        expect(now - T0).toBeLessThan(40 * 60_000)
        for (const p of seats) {
          const a = bot(s, p, rnd, now)
          if (a.t !== 'tick') s = NoiTu.apply(s, p, a, rnd) ?? s
        }
        if (s.phase !== 'over' && now >= deadline(s)) s = NoiTu.apply(s, s.turn, bot(s, s.turn, rnd), rnd) ?? s
        const raw = JSON.parse(JSON.stringify(s), (_, v) => (Array.isArray(v) ? (v.length ? { ...v } : undefined) : v))
        expect(normalize(raw)).toEqual(s)
        size = Math.max(size, JSON.stringify(s).length)
        expect(s.hearts.every((h) => h >= 0 && h <= 3)).toBe(true)
      }
      expect(s.k).toBeLessThanOrEqual(MAX_TURNS + 1)
      expect([...NoiTu.result(s)!].sort()).toEqual(seats)
      expect(alive(s).length).toBeGreaterThanOrEqual(1)
      expect(size).toBeLessThan(5_000)
    }
  })
})

describe('từ điển dạng CRLF', () => {
  it('file bị đổi sang CRLF (git trên Windows) vẫn đọc đúng', () => {
    const lf = readFileSync('public/tu-dien/noi-tu.txt', 'utf8')
    const crlf = parseDict(lf.replace(/\n/g, '\r\n'))
    const ok = parseDict(lf)
    expect(crlf.words.length).toBe(ok.words.length)
    expect(crlf.words.slice(0, 50)).toEqual(ok.words.slice(0, 50))
    expect(crlf.words.some((w) => w.includes('\r'))).toBe(false)
  })
})

describe('từ điển thêm theo đợt', () => {
  const raw = () => readFileSync('public/tu-dien/noi-tu.txt', 'utf8')
  // trang cũ chỉ đọc hai phần đầu của file
  const oldWords = () => raw().split('\n#\n').slice(0, 2).flatMap((p) => p.split('\n').filter(Boolean))

  it('danh sách gốc giữ nguyên số thứ tự, trang cũ đọc được như trước', () => {
    const d = getDict()!
    expect(oldWords().length).toBe(45_067)
    expect(d.ends[0]).toBe(45_067)
    expect(d.words.slice(0, d.ends[0])).toEqual(oldWords())
    expect(d.ends[1]).toBe(49_131)
  })
  it('mọi số thứ tự đều ghi bằng 3 ký tự và đọc lại đúng', () => {
    const all = getDict()!.words.map((_, i) => i)
    const s = all.map(code).join('')
    expect(s.length).toBe(all.length * 3)
    expect([...usedSet(s)]).toEqual(all)
  })
  it('có "cầu cúng", không có "cầu cung": gõ "cung" được hiểu là gõ không dấu', () => {
    expect(resolve('cầu', 'cúng', none)).toMatchObject({ ok: true, w: 'cầu cúng' })
    expect(getDict()!.words).not.toContain('cầu cung')
    expect(resolve('cầu', 'cung', none)).toMatchObject({ ok: true, w: 'cầu cúng' })
  })
  it('ván của đợt trước không dùng từ của đợt sau; trang chỉ biết đợt trước vẫn đọc được từ dài hơn', () => {
    const s = put(start([0, 1]), { need: 'cầu' })
    expect(word(s, 'dừa')!.need).toBe('dừa')
    expect(word({ ...s, dv: 1 }, 'dừa')).toBeNull()
    expect(word({ ...s, dv: 1 }, 'cúng')!.need).toBe('cúng')
    expect(normalize({ ...s, dv: DICT_VERSION + 1 }).dv).toBe(DICT_VERSION)
  })
  it('phòng có trang cũ (mất dv) chỉ dùng danh sách gốc', () => {
    const s = put(start([0, 1]), { need: 'cầu' })
    expect(s.dv).toBe(DICT_VERSION)
    expect(word(s, 'cúng')!.need).toBe('cúng')
    const { dv: _, ...raw } = s
    const old = normalize(JSON.parse(JSON.stringify(raw)))
    expect(old.dv).toBe(0)
    expect(word(old, 'cúng')).toBeNull()
    expect(word(old, 'thang')!.need).toBe('thang')
  })
  it('phòng về danh sách gốc khi đang phải nối tiếng chỉ có ở đợt sau thì vẫn nối được', () => {
    expect(word(put(start([0, 1]), { dv: 0, need: 'miến' }), 'gà')!.need).toBe('gà')
  })
})
