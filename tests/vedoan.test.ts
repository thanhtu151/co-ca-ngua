// Kiểm thử luật "Vẽ Vời Đoán Ý" + mô hình nét vẽ + fuzz
import { describe, expect, it } from 'vitest'
import {
  CHOOSE_MS, DRAWER_PTS, FEED_MAX, REVEAL_MS, VeDoan, apply, bot, deadline, editDistance, guessPoints, hintSlots,
  isCorrect, isNear, matchKey, newState, normText, normalize, result, revealedAt, turn,
  type VDAction, type VDState,
} from '../src/games/vedoan/logic'
import { ALL_WORDS, WORDS } from '../src/games/vedoan/words'
import {
  MAX_CHUNK_POINTS, chunkStroke, joinChunks, lastGroupOf, normalizeStroke, normalizeStrokes, simplify, strokeGroup,
  type Stroke,
} from '../src/games/vedoan/strokes'

function mkRnd(seed: number) {
  let x = seed >>> 0 || 1
  return () => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0) / 0x100000000)
}
const T0 = 1_700_000_000_000

/** Bắt đầu ván và chọn từ cho người vẽ đầu tiên; trả về trạng thái đang vẽ với từ cho trước */
function drawing(players: number[], word: string, opts: Record<string, unknown> = {}): VDState {
  const rnd = mkRnd(7)
  let s = newState(players, rnd, { now: T0, drawSeconds: 80, ...opts })
  s = { ...s, options: [word, ...s.options.slice(1)] }
  s = apply(s, s.drawer, { t: 'choose', i: 0, now: T0 + 1000 }, rnd)!
  expect(s.phase).toBe('draw')
  expect(s.word).toBe(word)
  return s
}

function firebaseify(x: unknown): unknown {
  // Firebase: mảng rỗng & chuỗi rỗng/undefined/null biến mất, một số mảng thành object {0:..}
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

describe('so khớp chữ', () => {
  it('bỏ dấu, hoa thường, khoảng trắng', () => {
    expect(normText('  Cà   PHÊ  sữa đá! ')).toBe('ca phe sua da')
    expect(isCorrect('ca phe sua da', 'cà phê sữa đá')).toBe(true)
    expect(isCorrect('CA PHE  SUA DA', 'cà phê sữa đá')).toBe(true)
    expect(isCorrect('caphesuada', 'cà phê sữa đá')).toBe(true)
    expect(isCorrect('Đồng hồ', 'đồng hồ')).toBe(true)
    expect(isCorrect('dong ho', 'đồng hồ')).toBe(true)
    expect(isCorrect('pho', 'phở')).toBe(true)
    expect(isCorrect('ca phe', 'cà phê sữa đá')).toBe(false)
    expect(isCorrect('', 'phở')).toBe(false)
  })
  it('bỏ loại từ đứng đầu', () => {
    expect(isCorrect('mèo', 'con mèo')).toBe(true)
    expect(isCorrect('con meo', 'mèo')).toBe(true)
    expect(isCorrect('cái kéo', 'cái kéo')).toBe(true)
    expect(isCorrect('keo', 'cái kéo')).toBe(true)
    expect(matchKey('con')).toBe('con')
  })
  it('gần đúng', () => {
    expect(editDistance('kitten', 'sitting')).toBe(3)
    expect(isNear('banh chung', 'bánh chưng')).toBe(false) // đúng hẳn, không phải gần đúng
    expect(isNear('banh chun', 'bánh chưng')).toBe(true)
    expect(isNear('may pha ca phe', 'máy pha cà phê')).toBe(false)
    expect(isNear('may pha caf', 'máy pha cà phê')).toBe(true) // ≥ 70% giống
    expect(isNear('sep', 'sếp')).toBe(false)
    expect(isNear('sem', 'sếp')).toBe(true)
    expect(isNear('ga', 'phở')).toBe(false)
    expect(isNear('deadlne', 'deadline')).toBe(true)
  })
})

describe('kho từ', () => {
  it('≥ 250 từ, không trùng sau bỏ dấu, đủ 3 mức', () => {
    expect(ALL_WORDS.length).toBeGreaterThanOrEqual(250)
    const keys = ALL_WORDS.map(matchKey)
    expect(new Set(keys).size).toBe(keys.length)
    for (const lv of WORDS) expect(lv.length).toBeGreaterThan(40)
    for (const w of ['phở', 'bánh chưng', 'cà phê sữa đá', 'deadline', 'họp online', 'sếp', 'máy pha cà phê', 'bàn phím']) {
      expect(ALL_WORDS).toContain(w)
    }
  })
})

describe('luật', () => {
  it('khởi tạo và chọn từ', () => {
    const rnd = mkRnd(1)
    const s = newState([0, 2, 5], rnd, { rounds: 3, drawSeconds: 100, now: T0 })
    expect(s.phase).toBe('choose')
    expect(s.drawer).toBe(0)
    expect(turn(s)).toBe(0)
    expect(s.options).toHaveLength(3)
    expect(new Set(s.options).size).toBe(3)
    expect(s.rounds).toBe(3)
    expect(s.drawSec).toBe(100)
    expect(apply(s, 2, { t: 'choose', i: 0, now: T0 + 5 }, rnd)).toBeNull()
    expect(apply(s, 0, { t: 'choose', i: 3, now: T0 + 5 }, rnd)).toBeNull()
    const d = apply(s, 0, { t: 'choose', i: 1, now: T0 + 5 }, rnd)!
    expect(d.phase).toBe('draw')
    expect(d.word).toBe(s.options[1])
    expect(d.dur).toBe(100_000)
    expect(s.phase).toBe('choose') // không sửa trạng thái cũ
  })

  it('tuỳ chọn sai → mặc định', () => {
    const s = newState([0, 1], mkRnd(1), { rounds: 9, drawSeconds: 7 })
    expect(s.rounds).toBe(2)
    expect(s.drawSec).toBe(80)
    expect(s.t0).toBe(0)
    // tick đầu tiên chỉ bật đồng hồ
    const t = apply(s, 1, { t: 'tick', now: T0 }, mkRnd(1))!
    expect(t.t0).toBe(T0)
    expect(t.phase).toBe('choose')
    expect(apply(t, 1, { t: 'tick', now: T0 }, mkRnd(1))).toBe(t)
  })

  it('người vẽ không được đoán, người đã đúng không đoán lại, khán giả không đoán', () => {
    const s = drawing([0, 1, 2], 'phở')
    const rnd = mkRnd(2)
    expect(apply(s, 0, { t: 'guess', text: 'phở', now: T0 + 2000 }, rnd)).toBeNull()
    expect(apply(s, 5, { t: 'guess', text: 'phở', now: T0 + 2000 }, rnd)).toBeNull()
    const a = apply(s, 1, { t: 'guess', text: 'pho', now: T0 + 2000 }, rnd)!
    expect(a.guessedBy[1]).toBeGreaterThan(0)
    expect(apply(a, 1, { t: 'guess', text: 'phở', now: T0 + 3000 }, rnd)).toBeNull()
    expect(apply(a, 1, { t: 'guess', text: 'xin chào', now: T0 + 3000 }, rnd)).toBeNull()
    expect(apply(a, 2, { t: 'guess', text: '   ', now: T0 + 3000 }, rnd)).toBeNull()
    expect(apply(a, 2, { t: 'guess', text: 'pho', now: NaN }, rnd)).toBeNull()
  })

  it('không lộ đáp án trong feed; đoán sai hiện công khai, cắt 60 ký tự; gần đúng ẩn chữ', () => {
    const s = drawing([0, 1, 2], 'bánh chưng')
    const rnd = mkRnd(2)
    const a = apply(s, 1, { t: 'guess', text: 'Bánh Chưng', now: T0 + 2000 }, rnd)!
    expect(a.feed.at(-1)).toEqual({ seat: 1, ok: true })
    expect(JSON.stringify(a.feed)).not.toMatch(/chưng|chung/i)
    const long = 'x'.repeat(100)
    const b = apply(a, 2, { t: 'guess', text: long, now: T0 + 3000 }, rnd)!
    expect(b.feed.at(-1)).toEqual({ seat: 2, text: 'x'.repeat(60) })
    const c = apply(b, 2, { t: 'guess', text: 'banh chun', now: T0 + 3000 }, rnd)!
    expect(c.feed.at(-1)).toEqual({ seat: 2, near: true })
    expect(c.guessedBy[2]).toBe(0)
  })

  it('điểm theo thời gian và thứ tự, người vẽ nhận điểm mỗi người đúng', () => {
    expect(guessPoints(80_000, 80_000, 0)).toBe(110)
    expect(guessPoints(0, 80_000, 5)).toBe(40)
    expect(guessPoints(40_000, 80_000, 1)).toBe(76)
    const s = drawing([0, 1, 2, 3], 'mèo')
    const rnd = mkRnd(3)
    const start = s.t0
    const a = apply(s, 1, { t: 'guess', text: 'meo', now: start + 8_000 }, rnd)! // 90% thời gian còn
    const b = apply(a, 2, { t: 'guess', text: 'mèo', now: start + 60_000 }, rnd)! // 25%
    expect(a.scores[1]).toBe(Math.round(40 + 60 * 0.9) + 10)
    expect(b.scores[2]).toBe(Math.round(40 + 60 * 0.25) + 6)
    expect(b.scores[1]).toBeGreaterThan(b.scores[2])
    expect(b.scores[0]).toBe(2 * DRAWER_PTS)
    expect(b.gained[0]).toBe(2 * DRAWER_PTS)
    expect(b.gotOrder).toEqual([1, 2])
    expect(b.phase).toBe('draw')
  })

  it('đoán sau khi hết giờ bị từ chối', () => {
    const s = drawing([0, 1], 'mèo')
    expect(apply(s, 1, { t: 'guess', text: 'meo', now: deadline(s) }, mkRnd(1))).toBeNull()
  })

  it('kết thúc sớm khi mọi người đã đoán đúng', () => {
    const s = drawing([0, 1, 2], 'phở')
    const rnd = mkRnd(4)
    const a = apply(s, 1, { t: 'guess', text: 'pho', now: T0 + 5000 }, rnd)!
    expect(a.phase).toBe('draw')
    const b = apply(a, 2, { t: 'guess', text: 'Phở', now: T0 + 6000 }, rnd)!
    expect(b.phase).toBe('reveal')
    expect(b.t0).toBe(T0 + 6000)
    expect(b.dur).toBe(REVEAL_MS)
    expect(b.feed.at(-1)).toEqual({ seat: -1, sys: 'reveal', text: 'phở' })
  })

  it('tick bất biến khi gọi lặp lại', () => {
    const s = drawing([0, 1, 2], 'bàn phím')
    const rnd = mkRnd(5)
    const mid = s.t0 + s.dur * 0.6
    const a = apply(s, 1, { t: 'tick', now: mid }, rnd)!
    expect(a.hints).toBe(1)
    expect(apply(a, 2, { t: 'tick', now: mid }, rnd)).toBe(a)
    expect(apply(a, 0, { t: 'tick', now: mid + 10 }, rnd)).toBe(a)
    const end = apply(a, 1, { t: 'tick', now: deadline(a) + 5 }, rnd)!
    expect(end.phase).toBe('reveal')
    const again = apply(end, 2, { t: 'tick', now: deadline(a) + 5 }, rnd)!
    expect(again).toBe(end)
    // một tick muộn chỉ tiến 1 pha
    const late = apply(end, 1, { t: 'tick', now: deadline(end) + 600_000 }, rnd)!
    expect(late.phase).toBe('choose')
    expect(late.drawer).toBe(1)
  })

  it('gợi ý mở ở 50% và 75%', () => {
    const s = drawing([0, 1], 'máy pha cà phê')
    expect(s.hintIdx).toHaveLength(2)
    for (const i of s.hintIdx) expect([...s.word][i]).not.toBe(' ')
    const rnd = mkRnd(1)
    expect(revealedAt(s, s.t0 + s.dur * 0.4)).toEqual([])
    expect(revealedAt(s, s.t0 + s.dur * 0.5)).toEqual([s.hintIdx[0]])
    expect(revealedAt(s, s.t0 + s.dur * 0.8)).toEqual(s.hintIdx)
    const a = apply(s, 1, { t: 'tick', now: s.t0 + s.dur * 0.49 }, rnd)!
    expect(a).toBe(s)
    const b = apply(s, 1, { t: 'tick', now: s.t0 + s.dur * 0.76 }, rnd)!
    expect(b.hints).toBe(2)
    const slots = hintSlots(s.word, [])
    expect(slots.map((w) => w.length)).toEqual([3, 3, 2, 3])
    expect(slots.flat().every((c) => c === null)).toBe(true)
    const open = hintSlots(s.word, s.hintIdx).flat().filter(Boolean)
    expect(open).toHaveLength(2)
    expect(hintSlots('Ctrl Z', [0]).map((w) => w.join(''))).toEqual(['C', ''])
    // từ ngắn: ít gợi ý
    expect(drawing([0, 1], 'gà').hintIdx).toHaveLength(0)
    expect(drawing([0, 1], 'sếp').hintIdx).toHaveLength(1)
  })

  it('hết giờ chọn: bot chọn từ ngẫu nhiên tại deadline', () => {
    const rnd = mkRnd(9)
    const s = newState([3, 4], rnd, { now: T0 })
    const a = bot(s, 3, rnd)
    expect(a.t).toBe('choose')
    expect(a.now).toBe(T0 + CHOOSE_MS)
    const next = apply(s, 3, a, rnd)!
    expect(next.phase).toBe('draw')
    expect(s.options).toContain(next.word)
    // tick sau deadline cũng tự chọn
    const viaTick = apply(s, 4, { t: 'tick', now: T0 + CHOOSE_MS }, rnd)!
    expect(viaTick.phase).toBe('draw')
    // bot của người không vẽ chỉ là tick
    expect(bot(s, 4, rnd).t).toBe('tick')
  })

  it('bỏ qua lượt: chỉ chủ phòng hoặc người vẽ', () => {
    const s = drawing([0, 1, 2], 'phở', { host: 2 })
    const rnd = mkRnd(1)
    expect(apply(s, 1, { t: 'skip', now: T0 + 3000 }, rnd)).toBeNull()
    const a = apply(s, 0, { t: 'skip', now: T0 + 3000 }, rnd)!
    expect(a.phase).toBe('reveal')
    expect(apply(a, 0, { t: 'skip', now: T0 + 3500 }, rnd)).toBeNull() // reveal: chỉ chủ phòng
    const b = apply(a, 2, { t: 'skip', now: T0 + 3500 }, rnd)!
    expect(b.phase).toBe('choose')
    expect(b.drawer).toBe(1)
    const c = apply(b, 2, { t: 'skip', now: T0 + 4000 }, rnd)! // bỏ khi đang chọn
    expect(c.phase).toBe('reveal')
    expect(c.word).toBe('')
  })

  it('vòng & lượt, hết ván, xếp hạng', () => {
    const rnd = mkRnd(11)
    let s = newState([1, 4, 6], rnd, { rounds: 2, now: T0 })
    let now = T0
    const drawers: number[] = []
    let guard = 0
    while (turn(s) >= 0 && guard++ < 100) {
      if (s.phase === 'choose') drawers.push(s.drawer)
      if (s.phase === 'draw' && s.drawer === 4 && !s.guessedBy[1]) {
        // ghế 1 đoán đúng mọi lượt của ghế 4
        s = apply(s, 1, { t: 'guess', text: s.word, now: now + 1 }, rnd)!
        now += 1
        continue
      }
      now = deadline(s)
      s = apply(s, s.drawer, bot(s, s.drawer, rnd), rnd)!
    }
    expect(drawers).toEqual([1, 4, 6, 1, 4, 6])
    expect(s.phase).toBe('over')
    expect(turn(s)).toBe(-1)
    expect(s.round).toBe(2)
    const r = result(s)!
    expect(r[0]).toBe(1)
    expect(r[1]).toBe(4)
    expect(r).toHaveLength(3)
    expect(apply(s, 1, { t: 'guess', text: 'x', now: now + 1 }, rnd)).toBeNull()
    expect(apply(s, 1, { t: 'tick', now: now + 1 }, rnd)).toBe(s)
    expect(result(newState([0, 1], rnd))).toBeNull()
  })

  it('normalize chịu được dữ liệu Firebase', () => {
    const rnd = mkRnd(3)
    let s = drawing([0, 3, 7], 'phở')
    s = apply(s, 3, { t: 'guess', text: 'bún', now: T0 + 3000 }, rnd)!
    s = apply(s, 7, { t: 'guess', text: 'pho', now: T0 + 4000 }, rnd)!
    const round = normalize(JSON.parse(JSON.stringify(firebaseify(s))))
    expect(round).toEqual(s)
    // trạng thái mới tinh (nhiều mảng rỗng, t0 = 0)
    const fresh = newState([0, 1], rnd)
    expect(normalize(firebaseify(fresh))).toEqual(fresh)
    // rác
    const junk = normalize(null)
    expect(junk.players).toEqual([])
    expect(junk.scores).toHaveLength(8)
    expect(normalize({ scores: { 3: 40 }, phase: 'nope' }).scores[3]).toBe(40)
  })

  it('GameDef đầy đủ', () => {
    expect(VeDoan.id).toBe('vedoan')
    expect(VeDoan.minPlayers).toBe(2)
    expect(VeDoan.maxPlayers).toBe(8)
  })
})

describe('fuzz', () => {
  it('1500 ván ngẫu nhiên 2–8 người: điểm không giảm, ván kết thúc, bot luôn hợp lệ', () => {
    const rnd = mkRnd(2024)
    let totalTurns = 0
    for (let g = 0; g < 1500; g++) {
      const n = 2 + Math.floor(rnd() * 7)
      const all = [0, 1, 2, 3, 4, 5, 6, 7].sort(() => rnd() - 0.5)
      const players = all.slice(0, n)
      let now = T0 + Math.floor(rnd() * 1e6)
      let s = newState(players, rnd, { rounds: 1 + Math.floor(rnd() * 3), drawSeconds: [60, 80, 100][g % 3], now, host: players[0] })
      let steps = 0
      while (turn(s) >= 0) {
        if (++steps > 5000) throw new Error('ván không kết thúc')
        const prevScores = s.scores.slice()
        const prevSeq = s.seq
        const r = rnd()
        let next: VDState | null
        if (r < 0.45 && s.phase === 'draw') {
          // đoán: đúng/sai/gần đúng/rác
          const p = players[Math.floor(rnd() * n)]
          const k = rnd()
          const text = k < 0.3 ? s.word : k < 0.5 ? s.word.slice(1) : k < 0.9 ? ALL_WORDS[Math.floor(rnd() * ALL_WORDS.length)] : '!!!'
          now += Math.floor(rnd() * 4000)
          next = apply(s, p, { t: 'guess', text, now }, rnd)
          if (p === s.drawer || s.guessedBy[p] > 0) expect(next).toBeNull()
        } else if (r < 0.55) {
          now += Math.floor(rnd() * 3000)
          next = apply(s, players[Math.floor(rnd() * n)], { t: 'tick', now }, rnd)
          expect(next).not.toBeNull()
        } else if (r < 0.57) {
          next = apply(s, s.host, { t: 'skip', now: ++now }, rnd)
          expect(next).not.toBeNull()
        } else {
          // hết giờ: dùng bot
          const seat = turn(s)
          const a: VDAction = bot(s, seat, rnd)
          next = apply(s, seat, a, rnd)
          expect(next).not.toBeNull()
          now = Math.max(now, a.now)
        }
        if (!next) continue
        for (let i = 0; i < 8; i++) expect(next.scores[i]).toBeGreaterThanOrEqual(prevScores[i])
        for (let i = 0; i < 8; i++) if (!players.includes(i)) expect(next.scores[i]).toBe(0)
        expect(next.seq).toBeGreaterThanOrEqual(prevSeq)
        expect(next.feed.length).toBeLessThanOrEqual(FEED_MAX)
        if (next.phase === 'draw') expect(next.options).toContain(next.word)
        if (next.phase !== 'over') expect(players).toContain(next.drawer)
        expect(next.guessedBy[next.drawer] ?? 0).toBe(0)
        if (next.phase === 'draw') {
          const lastTurn = next.feed.map((f) => f.sys).lastIndexOf('turn')
          const cur = lastTurn >= 0 ? next.feed.slice(lastTurn + 1) : next.feed
          for (const f of cur) if (f.text !== undefined) expect(isCorrect(f.text, next.word)).toBe(false)
        }
        if (next.phase !== s.phase && next.phase === 'choose') totalTurns++
        s = next
      }
      expect(result(s)!.slice().sort()).toEqual(players.slice().sort())
      const sum = s.scores.reduce((a, b) => a + b, 0)
      expect(sum).toBeGreaterThanOrEqual(0)
      if (g % 50 === 0) expect(normalize(JSON.parse(JSON.stringify(firebaseify(s))))).toEqual(s)
    }
    expect(totalTurns).toBeGreaterThan(1500)
  }, 120_000)
})

describe('nét vẽ', () => {
  const line = (n: number) => Array.from({ length: n }, (_, i) => [i * 3, Math.round(500 + 200 * Math.sin(i / 7))]).flat()

  it('simplify giữ điểm đầu/cuối và rút gọn đường thẳng', () => {
    const straight = Array.from({ length: 50 }, (_, i) => [i * 10, i * 5]).flat()
    const s = simplify(straight, 1)
    expect(s).toEqual([0, 0, 490, 245])
    const wavy = line(300)
    const w = simplify(wavy, 1.5)
    expect(w.slice(0, 2)).toEqual(wavy.slice(0, 2))
    expect(w.slice(-2)).toEqual(wavy.slice(-2))
    expect(w.length).toBeLessThan(wavy.length)
    expect(simplify([5, 5], 1)).toEqual([5, 5])
    expect(simplify([], 1)).toEqual([])
  })

  it('chia mảnh ≤ 200 điểm, ghép lại đúng như cũ', () => {
    const pts = line(1234)
    const st: Stroke = { id: 'g1', seat: 2, color: '#e2483d', size: 10, tool: 'pen', pts }
    const parts = chunkStroke(st)
    expect(parts.length).toBe(7)
    for (const p of parts) {
      expect(p.pts.length / 2).toBeLessThanOrEqual(MAX_CHUNK_POINTS)
      expect(strokeGroup(p.id)).toBe('g1')
      expect(p.color).toBe('#e2483d')
    }
    expect(joinChunks(parts)).toEqual(pts)
    expect(chunkStroke({ ...st, pts: [1, 2] })).toHaveLength(1)
    expect(joinChunks(chunkStroke({ ...st, pts: line(200) }))).toEqual(line(200))
    expect(joinChunks(chunkStroke({ ...st, pts: line(201) }))).toEqual(line(201))
    expect(JSON.stringify(parts[0]).length).toBeLessThan(2500)
  })

  it('hoàn tác bỏ cả nhóm của đúng người', () => {
    const mk = (id: string, seat: number): Stroke => ({ id, seat, color: '#000000', size: 4, tool: 'pen', pts: [0, 0] })
    const list = [mk('a.0', 1), mk('b.0', 1), mk('b.1', 1), mk('c.0', 2)]
    expect(lastGroupOf(list, 1)).toEqual(['b.0', 'b.1'])
    expect(lastGroupOf(list, 2)).toEqual(['c.0'])
    expect(lastGroupOf(list, 3)).toEqual([])
  })

  it('normalizeStroke chịu dữ liệu Firebase', () => {
    expect(normalizeStroke({ id: 'x.0', seat: 1, color: '#ABCDEF', size: 10, tool: 'fill', pts: { 0: 10.4, 1: 2000 } }))
      .toEqual({ id: 'x.0', seat: 1, color: '#ABCDEF', size: 10, tool: 'fill', pts: [10, 1000] })
    expect(normalizeStroke({ pts: [] })).toBeNull()
    expect(normalizeStroke({ pts: [1, 2, 3], color: 'red', tool: 'laser' })).toEqual({ id: '', seat: 0, color: '#3a2a14', size: 10, tool: 'pen', pts: [1, 2] })
    expect(normalizeStrokes({ k2: { id: 'b', pts: [1, 1] }, k1: { id: 'a', pts: [0, 0] }, bad: 5 }).map((s) => s.id)).toEqual(['a', 'b'])
  })
})

describe('không lặp từ', () => {
  /** chơi hết ván bằng máy (chọn từ đầu tiên, hết giờ thì sang lượt), trả về các từ đã vẽ */
  function playAll(s: VDState, rnd: () => number): { s: VDState; drawn: string[]; offered: string[] } {
    const drawn: string[] = []
    const offered: string[] = []
    let now = s.t0 || T0
    for (let i = 0; i < 2000 && s.phase !== 'over'; i++) {
      if (s.phase === 'choose') {
        offered.push(...s.options)
        s = apply(s, s.drawer, { t: 'choose', i: 0, now: now + 1 }, rnd)!
        drawn.push(s.word)
      }
      now = Math.max(now + 1, deadline(s))
      s = apply(s, -1, { t: 'tick', now }, rnd)!
    }
    return { s, drawn, offered }
  }

  it('một ván dài không ra lại từ đã gợi ý', () => {
    const rnd = mkRnd(42)
    const { offered } = playAll(newState([0, 1, 2, 3, 4, 5, 6, 7], rnd, { rounds: 3, now: T0 }), rnd)
    expect(offered.length).toBe(8 * 3 * 3)
    expect(new Set(offered).size).toBe(offered.length)
  })

  it('các ván nối tiếp (truyền used) không lặp tới khi gần hết kho', () => {
    const rnd = mkRnd(7)
    let used: string[] = []
    const all: string[] = []
    // mỗi lượt lấy 1 từ mỗi mức → mức Khó (ít từ nhất) quyết định số lượt không lặp
    const turns = Math.floor(Math.min(...WORDS.map((l) => l.length)) / 6) * 6
    while (all.length < turns * 3) {
      const r = playAll(newState([0, 1, 2], rnd, { rounds: 2, now: T0, used }), rnd)
      all.push(...r.offered)
      used = r.s.used
    }
    const first = all.slice(0, turns * 3)
    expect(new Set(first).size).toBe(first.length)
  })

  it('hết kho thì quay lại từ đã lâu chưa ra, không kẹt', () => {
    const rnd = mkRnd(9)
    const used = [...ALL_WORDS]
    const s = newState([0, 1], rnd, { now: T0, used })
    const recent = new Set(ALL_WORDS.slice(-60))
    expect(s.options.length).toBe(3)
    for (const w of s.options) expect(recent.has(w)).toBe(false)
  })

  it('used rác từ ngoài vào bị lọc', () => {
    const s = newState([0, 1], mkRnd(1), { now: T0, used: ['không có trong kho', 5, null, ALL_WORDS[0]] })
    expect(s.used.includes('không có trong kho')).toBe(false)
  })
})
