// Máy chơi "Vẽ Vời Đoán Ý".
// - Vẽ: phát lại nét tay của người thật (doodles.json, trích từ Google "Quick, Draw!", CC BY 4.0) theo nhịp tay người:
//   nghĩ một chút, nhấc bút giữa các nét, có lúc vẽ hụt rồi hoàn tác, đổ màu, không ai đoán ra thì xoá đi vẽ lại kiểu khác.
// - Đoán: máy KHÔNG nhìn được tranh. Nó được hẹn trước lúc nào đoán ra (hoặc không ra), và luôn nhường người chơi.
// Mọi quyết định suy ra từ t0 + ghế nên máy nào điều khiển cũng ra cùng kết quả, đổi máy giữa chừng vẫn vẽ tiếp được.
import { ALL_WORDS, levelOf } from './words'
import { hintSlots, isCorrect, isNear, revealedAt, type VDAction, type VDState } from './logic'
import { PALETTE, quantize, type Stroke } from './strokes'

/** s: các nét (toạ độ phẳng x,y trong 0..1000), f: điểm đổ màu nằm trong một vùng kín */
export interface Doodle {
  s: number[][]
  f?: number[]
}
/** c: màu (chỉ số PALETTE) hợp với vật được vẽ */
export type DoodleBook = Record<string, { c?: number; d: Doodle[] }>

let book: Promise<DoodleBook> | null = null
/** Tải kho tranh (một lần; lỗi mạng thì lần gọi sau thử lại) */
export function loadDoodles(): Promise<DoodleBook> {
  book ??= import('./doodles.json').then(
    (m) => m.default as DoodleBook,
    (e) => {
      book = null
      throw e
    },
  )
  return book
}

/** Bộ sinh số ngẫu nhiên có hạt giống (mulberry32) */
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const seedOf = (s: VDState, seat: number, salt: number) => Math.imul((s.t0 % 2147483647) + 1, 2654435761) ^ Math.imul(seat + 1, 40503) ^ Math.imul(salt + 1, 69069)

// ---------------------------------------------------------------- vẽ

/** Một thao tác của máy vẽ, tính từ lúc bắt đầu lượt vẽ (ms). undoAt: lúc nét này bị hoàn tác */
export interface ArtStep {
  at: number
  stroke: Stroke
  undoAt?: number
}

/** Mỗi mảnh nét gửi đi ứng với chừng này thời gian tay chạy (người thật cũng gửi mỗi ~90ms) */
const CHUNK_MS = 120
/** Tới mốc này mà chưa ai đoán ra thì xoá bảng vẽ lại kiểu khác */
export const REDO_AT = 0.55

/** Chia đoạn thẳng dài thành điểm dày, hơi run tay */
function handLine(pts: number[], rnd: () => number, shake: number): number[] {
  const out = [pts[0], pts[1]]
  for (let i = 2; i < pts.length; i += 2) {
    const [ax, ay, bx, by] = [pts[i - 2], pts[i - 1], pts[i], pts[i + 1]]
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 16))
    for (let k = 1; k <= n; k++) {
      const w = k === n ? 0 : shake
      out.push(ax + ((bx - ax) * k) / n + (rnd() - 0.5) * w, ay + ((by - ay) * k) / n + (rnd() - 0.5) * w)
    }
  }
  return out
}

function planOne(word: string, entry: DoodleBook[string], pick: number, seat: number, tag: string, start: number, room: number, rnd: () => number): ArtStep[] {
  const doodle = entry.d[pick % entry.d.length]
  // mỗi lần vẽ to nhỏ, lệch chỗ khác nhau một chút
  const k = 0.86 + rnd() * 0.24
  const dx = (rnd() - 0.5) * 90
  const dy = (rnd() - 0.5) * 90
  const place = (p: number[]) => p.map((v, i) => 500 + (v - 500) * k + (i % 2 ? dy : dx))
  const size = 8 + Math.floor(rnd() * 6)
  const main = entry.c
  const bold = main !== undefined && [1, 2, 4, 5].includes(main) && !doodle.f && rnd() < 0.5
  const ink = PALETTE[bold ? main : 0]
  const rainbow = word === 'cầu vồng'
  const slipAt = doodle.s.length > 3 && rnd() < 0.4 ? 1 + Math.floor(rnd() * (doodle.s.length - 2)) : -1

  const out: ArtStep[] = []
  let t = 0
  let n = 0
  const speed = 430 + rnd() * 230 // đơn vị khung vẽ mỗi giây
  const draw = (pts: number[], color: string, name: string): ArtStep[] => {
    const p = handLine(pts, rnd, 3).map(quantize)
    const mine: ArtStep[] = []
    const mk = (seg: number[]) => mine.push({ at: t, stroke: { id: `${tag}${name}.${mine.length}`, seat, color, size, tool: 'pen', pts: seg } })
    if (p.length <= 2) {
      t += 90
      mk(p.slice(0, 2))
    }
    const total = p.length / 2
    let from = 0
    let ms = 0
    for (let i = 1; i < total; i++) {
      // tay chạy chậm lúc đặt bút và lúc sắp nhấc bút
      const edge = Math.min(i, total - i) < 3 ? 1.7 : 1
      ms += (Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]) / speed) * 1000 * edge
      if (ms >= CHUNK_MS || i === total - 1) {
        t += ms
        mk(p.slice(from * 2, (i + 1) * 2))
        from = i
        ms = 0
      }
    }
    out.push(...mine)
    return mine
  }

  doodle.s.forEach((raw, i) => {
    const pts = place(raw)
    const color = rainbow ? PALETTE[1 + (i % 5)] : ink
    if (i === slipAt && pts.length > 4) {
      // vẽ hụt: đi được nửa nét thì chệch tay, khựng lại rồi hoàn tác
      const half = pts.slice(0, Math.max(4, Math.ceil(pts.length / 4) * 2))
      const a = rnd() * Math.PI * 2
      const slip = half.map((v, j) => v + ((j >> 1) / (half.length / 2)) * 85 * (j % 2 ? Math.sin(a) : Math.cos(a)))
      const wrong = draw(slip, color, 'x')
      t += 450 + rnd() * 500
      for (const w of wrong) w.undoAt = t
      t += 350 + rnd() * 300
    }
    draw(pts, color, String(n++))
    t += 260 + rnd() * 520
    if (rnd() < 0.14) t += 700 + rnd() * 1100 // ngắm lại tranh
  })
  if (doodle.f && main !== undefined) {
    t += 900 + rnd() * 900 // đổi sang xô màu, chọn màu
    out.push({ at: t, stroke: { id: `${tag}f.0`, seat, color: PALETTE[main], size, tool: 'fill', pts: place(doodle.f).map(quantize) } })
  }
  // tranh nhiều nét thì vẽ nhanh tay hơn cho kịp giờ
  const q = Math.min(1, room / t)
  return out.map((o) => ({ ...o, at: start + o.at * q, ...(o.undoAt ? { undoAt: start + o.undoAt * q } : {}) }))
}

export interface ArtPlan {
  first: ArtStep[]
  again: ArtStep[] // dùng khi tới redoAt mà chưa ai đoán ra
  redoAt: number
  prefix: string // đầu id của các nét lần vẽ lại
}

/** Kịch bản vẽ của máy cho lượt này; null nếu kho tranh không có từ này */
export function planArt(s: VDState, seat: number, b: DoodleBook): ArtPlan | null {
  const entry = b[s.word]
  if (!entry?.d.length) return null
  const rnd = seeded(seedOf(s, seat, 1))
  const dur = s.drawSec * 1000
  const pick = Math.floor(rnd() * entry.d.length)
  const base = `b${seat}-${s.t0.toString(36)}`
  const redoAt = dur * REDO_AT
  const start = 1300 + rnd() * 1500
  const first = planOne(s.word, entry, pick, seat, `${base}a`, start, dur * 0.48 - start, rnd)
  const again = entry.d.length > 1 ? planOne(s.word, entry, pick + 1, seat, `${base}b`, redoAt + 1300, dur * 0.33, rnd) : []
  return { first, again, redoAt, prefix: `${base}b` }
}

// ---------------------------------------------------------------- đoán

/** Tổng độ dài nét đang có trên bảng: tranh còn trống thì máy chưa đoán */
export function inkOf(strokes: Stroke[]): number {
  let n = 0
  for (const s of strokes) {
    if (s.tool === 'eraser') continue
    for (let i = 2; i < s.pts.length; i += 2) n += Math.hypot(s.pts[i] - s.pts[i - 2], s.pts[i + 1] - s.pts[i - 1])
  }
  return n
}
const MIN_INK = 500

/** Người thật còn phải đoán ở lượt này (không tính máy và người vẽ) */
export function humanGuessers(s: VDState): number[] {
  return s.players.filter((p) => p !== s.drawer && !s.bots.includes(p))
}

export interface GuessMood {
  knows: boolean // lượt này máy có đoán ra không
  at: number // phần thời gian (0..1) máy nghĩ ra đáp án
  typo: boolean // gõ nhầm một lần trước khi đúng
  wrongAt: number[] // các mốc máy đoán bừa
}

export function moodOf(s: VDState, seat: number): GuessMood {
  const rnd = seeded(seedOf(s, seat, 2))
  const lv = levelOf(s.word)
  const alone = humanGuessers(s).length === 0 // người vẽ, chỉ có máy đoán: máy cố hơn cho đỡ chán
  const knows = rnd() < (alone ? [0.92, 0.82, 0.7] : [0.8, 0.65, 0.5])[lv]
  const at = (alone ? 0.26 : 0.44) + lv * 0.05 + rnd() * 0.4
  const typo = rnd() < 0.25
  const wrongAt: number[] = []
  for (let f = 0.14 + rnd() * 0.16; wrongAt.length < 4 && f < 0.93; f += 0.13 + rnd() * 0.17) wrongAt.push(f)
  return { knows, at, typo, wrongAt }
}

/** Chừa mốc này cho người: trước đó máy không bao giờ là người đoán đúng đầu tiên */
export const YIELD_UNTIL = 0.8

/** Đoán bừa: từ khác trong kho khớp số ô chữ và các chữ đã mở, không gần đáp án (kẻo thành gợi ý) */
function wrongWord(s: VDState, now: number, rnd: () => number): string | null {
  const slots = hintSlots(s.word, revealedAt(s, now))
  const said = new Set(s.feed.map((f) => f.text))
  const fit = (w: string, exact: boolean) => {
    const o = hintSlots(w, [...w].map((_, i) => i))
    return o.length === slots.length && o.every((p, i) => (exact ? p.length === slots[i].length && p.every((c, j) => !slots[i][j] || slots[i][j] === c) : Math.abs(p.length - slots[i].length) <= 1))
  }
  const ok = ALL_WORDS.filter((w) => !said.has(w) && !isCorrect(w, s.word) && !isNear(w, s.word))
  let pool = ok.filter((w) => fit(w, true))
  if (pool.length < 3) pool = ok.filter((w) => fit(w, false))
  return pool.length ? pool[Math.floor(rnd() * pool.length)] : null
}

/** Gõ nhầm một phím: vẫn "gần đúng" nên cả phòng chỉ thấy "đang rất gần" chứ không thấy chữ */
function typoOf(word: string, rnd: () => number): string | null {
  const ch = [...word]
  const at = ch.map((c, i) => (/\p{L}/u.test(c) ? i : -1)).filter((i) => i > 0)
  if (at.length < 3) return null
  ch.splice(at[Math.floor(rnd() * at.length)], 1)
  const t = ch.join('')
  return isNear(t, word) ? t : null
}

/** Việc của ghế máy lúc now. ink: lượng nét trên bảng */
export function botMove(s: VDState, seat: number, rnd: () => number, now: number, ink: number): VDAction {
  const idle: VDAction = { t: 'tick', now }
  if (!s.t0 || !s.players.includes(seat)) return idle
  if (s.phase === 'choose' && seat === s.drawer) {
    const think = 1800 + seeded(seedOf(s, seat, 0))() * 2600
    return now - s.t0 >= think && s.options.length ? { t: 'choose', i: Math.floor(rnd() * s.options.length), now } : idle
  }
  if (s.phase !== 'draw' || seat === s.drawer || s.guessedBy[seat] > 0 || now >= s.t0 + s.dur || ink < MIN_INK) return idle

  const m = moodOf(s, seat)
  const f = (now - s.t0) / (s.drawSec * 1000)
  const people = humanGuessers(s)
  const done = people.filter((p) => s.guessedBy[p] > 0).length
  // mọi người đoán xong cả rồi: máy nào biết thì chốt nốt trong vài giây cuối
  if (people.length && done === people.length) return m.knows && rnd() < 0.35 ? { t: 'guess', text: s.word, now } : idle

  let turnAt = -1
  s.feed.forEach((x, i) => x.sys === 'turn' && (turnAt = i))
  if (turnAt < 0) return idle // khung chat đã trôi hết: thôi không góp thêm
  const mine = s.feed.slice(turnAt + 1).filter((x) => x.seat === seat && !x.sys)
  const slipped = mine.some((x) => x.near)

  if (m.knows && f >= m.at && (!people.length || done > 0 || f >= YIELD_UNTIL)) {
    if (m.typo && !slipped) {
      const text = typoOf(s.word, seeded(seedOf(s, seat, 3)))
      if (text) return { t: 'guess', text, now }
    }
    // sửa lại chỗ gõ nhầm cũng mất một hai giây
    return slipped && rnd() < 0.55 ? idle : { t: 'guess', text: s.word, now }
  }
  const n = mine.length
  if (n < m.wrongAt.length && f >= m.wrongAt[n]) {
    const text = wrongWord(s, now, seeded(seedOf(s, seat, 10 + n)))
    if (text) return { t: 'guess', text, now }
  }
  return idle
}
