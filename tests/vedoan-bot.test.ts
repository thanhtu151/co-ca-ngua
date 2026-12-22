import { describe, expect, it } from 'vitest'
import raw from '../src/games/vedoan/doodles.json'
import { DOODLE_WORDS } from '../src/games/vedoan/doodleWords'
import { YIELD_UNTIL, botMove, inkOf, planArt, seeded, type DoodleBook } from '../src/games/vedoan/bot'
import { ALL_WORDS, BOT_WRAP_MS, VeDoan, apply, deadline, isCorrect, isNear, newState, normalize, type VDState } from '../src/games/vedoan/logic'

const book = raw as DoodleBook
const T0 = 1_766_400_000_000
const start = (rnd: () => number, seats: number[], bots: number[], extra = {}) => newState(seats, rnd, { rounds: 2, drawSeconds: 80, now: T0, bots, host: seats[0], ...extra })

describe('kho tranh của máy', () => {
  it('khớp danh sách từ, toạ độ hợp lệ', () => {
    expect(Object.keys(book)).toEqual(DOODLE_WORDS)
    const known = new Set(ALL_WORDS)
    for (const w of DOODLE_WORDS) {
      expect(known.has(w), w).toBe(true)
      expect(book[w].d.length, w).toBeGreaterThanOrEqual(2)
      for (const d of book[w].d) for (const s of [...d.s, d.f ?? [0, 0]]) {
        expect(s.length % 2).toBe(0)
        for (const v of s) expect(v >= 0 && v <= 1000).toBe(true)
      }
    }
  })
})

describe('máy vẽ', () => {
  it('kịch bản vẽ: đúng giờ, hợp luật database, giống nhau trên mọi máy', () => {
    const spans: number[] = []
    let slips = 0
    DOODLE_WORDS.forEach((word, i) => {
      for (const drawSec of [60, 80, 100]) {
        const s: VDState = { ...start(seeded(i), [0, 1], [1]), phase: 'draw', drawer: 1, word, t0: T0 + i * 977, dur: drawSec * 1000, drawSec }
        const p = planArt(s, 1, book)!
        expect(planArt(s, 1, book)).toEqual(p)
        const all = [...p.first, ...p.again]
        expect(new Set(all.map((x) => x.stroke.id)).size).toBe(all.length)
        const end = p.first[p.first.length - 1].at
        spans.push(end)
        expect(p.first[0].at).toBeGreaterThan(1200)
        expect(end).toBeLessThan(p.redoAt)
        if (p.first.some((x) => x.undoAt)) slips++
        if (p.again.length) {
          expect(p.again[0].at).toBeGreaterThan(p.redoAt)
          expect(p.again[p.again.length - 1].at).toBeLessThan(s.dur)
          expect(p.again.every((x) => x.stroke.id.startsWith(p.prefix))).toBe(true)
          expect(p.first.some((x) => x.stroke.id.startsWith(p.prefix))).toBe(false)
        }
        let last = 0
        for (const { at, stroke, undoAt } of all) {
          expect(at).toBeGreaterThanOrEqual(last)
          last = at
          if (undoAt !== undefined) expect(undoAt).toBeGreaterThan(at)
          expect(stroke.id.length).toBeLessThanOrEqual(48)
          expect(stroke.pts.length).toBeGreaterThan(0)
          expect(stroke.pts.length).toBeLessThan(400)
          for (const v of stroke.pts) expect(Number.isInteger(v) && v >= 0 && v <= 1000).toBe(true)
        }
        expect(all.length).toBeLessThan(700)
      }
    })
    spans.sort((a, b) => a - b)
    console.log('vẽ xong sau (giây) p10/p50/p90:', [0.1, 0.5, 0.9].map((q) => Math.round(spans[Math.floor(spans.length * q)] / 1000)), 'vẽ hụt', slips, '/', spans.length)
    expect(spans[Math.floor(spans.length / 2)]).toBeGreaterThan(9000)
  })

  it('máy chỉ nhận từ có tranh và không lặp tới khi hết kho', () => {
    const rnd = seeded(5)
    const seen: string[] = []
    let used: string[] = []
    while (seen.length < DOODLE_WORDS.length) {
      let s = start(rnd, [0, 1], [0, 1], { rounds: 3, used })
      let now = T0
      while (s.phase !== 'over') {
        if (s.phase === 'choose') {
          expect(s.options.length).toBe(1)
          seen.push(s.options[0])
        }
        now = Math.max(now + 1, deadline(s))
        s = apply(s, -1, { t: 'tick', now }, rnd)!
      }
      used = s.used
    }
    const first = seen.slice(0, DOODLE_WORDS.length)
    expect(new Set(first).size).toBe(first.length)
    for (const w of seen) expect(DOODLE_WORDS).toContain(w)
  })
})

describe('máy đoán', () => {
  /** Mô phỏng cả ván theo nhịp thật (700ms). human: phần thời gian người đoán đúng, null = không ra */
  function sim(seed: number, seats: number[], bots: number[], human: (r: () => number) => number | null, ink = 5000) {
    const rnd = seeded(seed)
    let s = start(rnd, seats, bots)
    let now = T0
    let plan: Record<number, number | null> = {}
    let key = ''
    const turns: { drawerBot: boolean; firstBot: boolean; firstAt: number; got: number; botGot: number; wrong: number; waitAfterHumans: number }[] = []
    let cur = { firstAt: 0, wrong: 0, humansAt: 0 }
    for (let guard = 0; s.phase !== 'over' && guard < 20000; guard++) {
      now += 700
      const people = s.players.filter((p) => !bots.includes(p) && p !== s.drawer)
      if (s.phase === 'draw' && key !== `${s.round}.${s.idx}`) {
        key = `${s.round}.${s.idx}`
        plan = Object.fromEntries(people.map((p) => [p, human(rnd)]))
        cur = { firstAt: 0, wrong: 0, humansAt: 0 }
      }
      if (now >= deadline(s)) {
        const was = s
        s = VeDoan.normalize(JSON.parse(JSON.stringify(apply(s, -1, { t: 'tick', now }, rnd)!)))
        if (was.phase === 'draw') note(was)
        continue
      }
      if (s.phase === 'choose' && !bots.includes(s.drawer)) s = apply(s, s.drawer, { t: 'choose', i: 0, now }, rnd)!
      if (s.phase === 'draw')
        for (const p of people) {
          const f = plan[p]
          if (s.phase === 'draw' && f !== null && f !== undefined && !s.guessedBy[p] && now - s.t0 >= f * s.drawSec * 1000) {
            const n = apply(s, p, { t: 'guess', text: s.word, now }, rnd)
            if (n) step(n)
          }
        }
      const snap = s
      for (const b of bots) {
        const a = botMove(snap, b, rnd, now, ink)
        if (a.t === 'tick') continue
        if (a.t === 'guess' && !isCorrect(a.text, snap.word)) {
          cur.wrong++
          // đoán sai công khai không được gần đáp án
          const n = apply(s, b, a, rnd)
          if (n && !isNear(a.text, snap.word)) expect(n.feed[n.feed.length - 1].text).toBe(a.text)
          if (n) step(n)
          continue
        }
        const n = apply(s, b, a, rnd)
        if (n) step(n)
      }
    }
    function step(n: VDState) {
      if (n.gotOrder.length > s.gotOrder.length) {
        if (!s.gotOrder.length) cur.firstAt = (now - s.t0) / (s.drawSec * 1000)
        const people = n.players.filter((p) => !bots.includes(p) && p !== n.drawer)
        if (people.length && !cur.humansAt && people.every((p) => n.guessedBy[p] > 0)) cur.humansAt = now
      }
      const was = s
      s = n
      if (was.phase === 'draw' && n.phase === 'reveal') note(n)
    }
    function note(d: VDState) {
      turns.push({
        drawerBot: bots.includes(d.drawer), firstBot: d.gotOrder.length > 0 && bots.includes(d.gotOrder[0]), firstAt: cur.firstAt, got: d.gotOrder.length,
        botGot: d.gotOrder.filter((p) => bots.includes(p)).length, wrong: cur.wrong, waitAfterHumans: cur.humansAt ? now - cur.humansAt : 0,
      })
    }
    return { s, turns }
  }

  it('nhường người: trước 80% thời gian không bao giờ đoán đúng đầu tiên; xong thì không bắt chờ', () => {
    let wins = 0
    const all = Array.from({ length: 50 }, (_, i) => sim(i + 1, [0, 1, 2, 3], [2, 3], (r) => (r() < 0.75 ? 0.15 + r() * 0.6 : null)))
    for (const { s, turns } of all) {
      expect(turns.length).toBe(8)
      for (const t of turns) {
        if (t.firstBot) expect(t.firstAt).toBeGreaterThanOrEqual(YIELD_UNTIL)
        expect(t.waitAfterHumans).toBeLessThanOrEqual(BOT_WRAP_MS + 700)
        expect(t.wrong).toBeLessThanOrEqual(2 * 5)
      }
      if (![2, 3].includes(VeDoan.result(s)![0])) wins++
    }
    console.log('người thắng', wins, '/ 50 ván (2 người, 2 máy)')
    expect(wins).toBeGreaterThan(37)
  })

  it('một người vẽ cho toàn máy đoán: đa số lượt có máy đoán ra, nhưng không đoán ngay', () => {
    const t = Array.from({ length: 40 }, (_, i) => sim(900 + i, [0, 1, 2], [1, 2], () => 0.4).turns).flat().filter((x) => !x.drawerBot)
    const got = t.filter((x) => x.got > 0)
    console.log('người vẽ một mình: có máy đoán ra', got.length, '/', t.length, 'sớm nhất', Math.min(...got.map((x) => x.firstAt)).toFixed(2))
    expect(got.length / t.length).toBeGreaterThan(0.8)
    for (const x of got) expect(x.firstAt).toBeGreaterThan(0.25)
  })

  it('bảng còn trống thì máy không đoán', () => {
    const { turns } = sim(3, [0, 1, 2], [1, 2], () => null, 0)
    expect(turns.every((t) => t.botGot === 0 && t.wrong === 0)).toBe(true)
    expect(inkOf([{ id: 'a.0', seat: 0, color: '#000000', size: 5, tool: 'pen', pts: [0, 0, 300, 400] }])).toBe(500)
  })

  it('lệnh trùng của máy bị bỏ qua, người vẫn được gõ lại', () => {
    const rnd = seeded(8)
    let s = start(rnd, [0, 1, 2], [2])
    s = apply(s, 0, { t: 'choose', i: 0, now: T0 + 10 }, rnd)!
    s = apply(s, 2, { t: 'guess', text: 'xyzxyzxyz', now: T0 + 20 }, rnd)!
    expect(apply(s, 2, { t: 'guess', text: 'xyzxyzxyz', now: T0 + 30 }, rnd)).toBeNull()
    s = apply(s, 1, { t: 'guess', text: 'xyzxyzxyz', now: T0 + 30 }, rnd)!
    expect(apply(s, 1, { t: 'guess', text: 'xyzxyzxyz', now: T0 + 40 }, rnd)).not.toBeNull()
  })

  it('phòng cũ chưa có trường bots vẫn chạy', () => {
    const s = start(seeded(1), [0, 1], [])
    const { bots: _, ...old } = s
    expect(normalize(old).bots).toEqual([])
  })
})
