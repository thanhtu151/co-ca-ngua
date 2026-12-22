// Luật game "Nhảy Bao Bố": nhấn giữ để lấy đà, thả ra để nhảy. Giữ quá tay thì ngã.
// Đường đua có vũng bùn và bẫy đấm phải nhảy qua, lò xo bắn đi xa, giỏ quà cho vật phẩm để phá nhau hoặc tăng tốc.
//
// Đồng bộ tiết kiệm: mỗi cú nhảy là một gói tin nhỏ (khoảng một gói mỗi giây), kết quả cú nhảy đã biết
// ngay lúc rời đất nên máy khác chỉ việc diễn lại. Máy (bot) là hàm của (seed, vật phẩm tác động lên nó), không cần gửi.
// Mọi mốc thời gian t trong gói tin tính bằng ms kể từ lúc xuất phát (s.t0).
import type { GameDef } from '../types'

export const MAX_SEATS = 8
export const READY_MS = 4_000
export const RESULT_MS = 7_000
/** Có người về đích thì những người còn lại có thêm chừng này để về */
export const LAST_MS = 12_000
export const MAX_MS = 80_000
/** Chờ gói tin cuối và cho xem cú về đích */
export const GRACE_MS = 1_500
export const TRACK = 60 // mét
export const DEFAULT_ROUNDS = 3

const REACH_MIN = 0.5
export const REACH_MAX = 3.2
const CHARGE_MS = 720 // giữ bao lâu thì đầy đà
/** Giữ quá mức này (1 = đầy đà) thì ngã */
export const OVER = 1.18
/** Nhấn lại sát lúc chạm đất trong khoảng này thì được tính "đúng nhịp" */
export const BEAT_MS = 170
export const MAX_COMBO = 5
const TOPPLE_MS = 1_300
const SLIP_MS = 1_500
const MUD_MS = 1_100
/** Đang ngã: mỗi lần nhấn thì vùng dậy sớm hơn, nhưng không dưới DOWN_MIN */
const WRIGGLE_MS = 220
const DOWN_MIN = 650
export const PEEL_R = 0.42
export const BASKET_R = 0.5
export const SPRING_R = 0.5
export const TRAP_R = 0.42
export const MAX_THROWS = 6
const SPRING_D = 4.6
/** Tầm bay xa nhất của lò xo và pháo */
export const FLING_MAX = 9
const PUNCH_BACK = 2.2
const PUNCH_MS = 1_000
const ROPE_BACK = 3
const ROPED_MS = 1_100
/** Dây kéo bay chừng này mới tới, đủ để thấy mà nhảy lên né */
export const ROPE_MS = 1_000
export const SHIELD_MS = 8_000

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
const r2 = (x: number) => Math.round(x * 100) / 100

// ---------------------------------------------------------------- đường đua

export interface Track {
  mud: [number, number][] // [mép gần, mép xa]
  baskets: number[]
  springs: number[]
  traps: number[] // bẫy đấm: đáp trúng thì bị đấm lùi lại
  classic?: boolean // luật cũ: chỉ có vũng bùn và vỏ chuối
}

/** Mỗi chặng một kiểu đường. Chữ trong plan là món đặt giữa hai vũng bùn: g giỏ, s lò xo, t bẫy, b giỏ sát bẫy */
export const THEMES = [
  { name: 'Vườn lò xo', plan: 'sgtsbgss' },
  { name: 'Bãi bẫy', plan: 'gtbsbtgt' },
  { name: 'Hỗn chiến', plan: 'gsbtgsbg' },
  { name: 'Mưa quà', plan: 'ggstgbgs' },
  { name: 'Sân đình', plan: 'gtsgtsgt' },
]
/** Đường theo luật cũ, xem BBState.fx */
export const CLASSIC = -1
/** Trận một chặng thì chơi luôn đường đủ món */
export const themeOf = (round: number, rounds: number) => (rounds === 1 ? 2 : (round - 1) % THEMES.length)

/** Dấu "trang này biết luật mới" mà mỗi người ghi vào tuỳ chọn phòng lúc ngồi vào ghế. Trang bản cũ không ghi, nhưng giữ nguyên dấu của người khác */
export const knowsKey = (uid: string) => 'bb2_' + uid.slice(0, 16)
/** Mọi người trong ván đều mở bản mới thì mới chơi luật mới; ghế máy thì không cần */
export const allKnow = (seats: ({ id: string; bot?: boolean } | null)[], opts: Record<string, unknown>) =>
  seats.every((q) => !q || (q.bot && q.id.startsWith('bot')) || opts[knowsKey(q.id)] === true)

/** Số giả ngẫu nhiên [0,1) cố định theo seed, giống nhau trên mọi máy */
export function hash(seed: number, i: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b)) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}

export function makeTrack(seed: number, theme = 2): Track {
  const mud: [number, number][] = []
  const baskets: number[] = []
  const springs: number[] = []
  const traps: number[] = []
  const classic = theme === CLASSIC
  const plan = classic ? '.g.' : THEMES[theme].plan
  let x = 6 + hash(seed, 1) * 1.5
  for (let i = 0; x < TRACK - 5; i++) {
    const w = 0.9 + hash(seed, 10 + i) * 1.1
    mud.push([r2(x), r2(x + w)])
    const gap = 3.4 + hash(seed, 50 + i) * 2.6
    const at = r2(x + w + gap * 0.5)
    const kind = plan[i % plan.length]
    if (classic) {
      if (kind === 'g' && baskets.length < 4) baskets.push(at)
    } else if (at < TRACK - 2) {
      if (kind === 's') springs.push(at)
      else if (kind === 't') traps.push(at)
      else if (baskets.length < MAX_THROWS - 1) {
        // giỏ sát bẫy: với tay quá đà là ăn đấm
        const bait = kind === 'b' && gap > 4.4
        baskets.push(bait ? r2(x + w + 1.3) : at)
        if (bait) traps.push(r2(x + w + 2.6))
      }
    }
    x += w + gap
  }
  return { mud, baskets, springs, traps, ...(classic ? { classic } : {}) }
}

/** Vật phẩm lấy từ giỏ quà */
export const BANANA = 0
export const ROPE = 1 // kéo lùi người khác
export const ROCKET = 2 // tự bay tới trước
export const SHIELD = 3 // bong bóng chắn vỏ chuối, bẫy, dây kéo

/** Một lần dùng vật phẩm */
export interface Peel {
  o: number // ghế chịu tác động (pháo, bong bóng: chính mình)
  x: number // vỏ chuối: chỗ rơi; pháo: quãng bay
  t: number
  w?: number // loại, không ghi = vỏ chuối
}

/** Món thứ j của ghế này, giống nhau trên mọi máy nên không phải gửi */
export function itemAt(track: Track, seed: number, seat: number, j: number): number {
  if (track.classic) return BANANA
  const v = hash(seed, 7_000 + seat * 20 + j)
  return v < 0.28 ? BANANA : v < 0.56 ? ROPE : v < 0.84 ? ROCKET : SHIELD
}
/** Món đang cầm; đã về đích thì chỉ còn đồ để phá người khác */
export function itemOf(track: Track, seed: number, seat: number, m: RunMsg): number {
  const it = itemAt(track, seed, seat, m.p?.length || 0)
  return m.o === FINISH && it > ROPE ? it - 2 : it
}
export const shielded = (lane: Peel[], t: number) => lane.some((q) => q.w === SHIELD && t >= q.t && t < q.t + SHIELD_MS)

/** Các đoạn chạm xuống là dính trên một làn */
export function hazards(track: Track, lane: Peel[]): [number, number][] {
  return [
    ...track.mud,
    ...track.traps.map((x): [number, number] => [x - TRAP_R, x + TRAP_R]),
    ...lane.filter((p) => !p.w).map((p): [number, number] => [p.x - PEEL_R, p.x + PEEL_R]),
  ].sort((a, b) => a[0] - b[0])
}

/** Quãng bay của lò xo hoặc pháo từ x, kéo dài thêm nếu điểm rơi trúng chỗ dính */
export function glide(track: Track, lane: Peel[], x: number, d: number): number {
  let y = x + d
  for (const [a, b] of hazards(track, lane)) if (y > a - 0.15 && y < b + 0.15) y = b + 0.2
  return r2(clamp(y - x, 0, FLING_MAX))
}
/** Pháo: càng tụt lại xa thì bay càng xa */
export const rocketD = (gap: number) => 4.5 + clamp(gap * 0.2, 0, 3)

/** Mọi cụm chướng ngại đều nhảy qua được, và giữa hai cụm có chỗ đặt chân */
export function passable(hz: [number, number][]): boolean {
  let a = -9
  let b = -9
  for (const [x, y] of hz) {
    if (x - b < 0.6) b = Math.max(b, y)
    else [a, b] = [x, y]
    if (b - a > REACH_MAX - 0.7) return false
  }
  return true
}

/** Chỗ vỏ chuối rơi: phía trước điểm đáp x của người bị ném, luôn chừa đường nhảy qua. null = sát đích, không ném được */
export function dropSpot(track: Track, onLane: Peel[], x: number): number | null {
  for (let i = 0; i < 20; i++) {
    const c = r2(x + 2.4 + i * 0.2)
    if (c > TRACK - 1) return null
    if ([...track.baskets, ...track.springs].some((k) => Math.abs(k - c) < PEEL_R + 0.3)) continue
    if (passable(hazards(track, [...onLane, { o: 0, x: c, t: 0 }]))) return c
  }
  return null
}

// ---------------------------------------------------------------- một cú nhảy

/** Kết quả một gói tin */
export const HOP = 0
export const TOPPLE = 1 // giữ quá tay
export const MUD = 2
export const SLIP = 3
export const FINISH = 4
export const PUNCH = 5 // trúng bẫy đấm
export const ROPED = 6 // bị dây kéo lùi

export interface RunMsg {
  k: number // s.t0 của chặng
  n: number // số thứ tự
  t: number // lúc rời đất
  x: number
  d: number // tầm nhảy
  o: number
  c: number // nhịp liên tiếp
  i: number // số quà đã nhặt
  p?: Peel[] // các món đã dùng
  e?: number // cảm xúc gần nhất, xem emoteMsg
}

export const idle = (k: number): RunMsg => ({ k, n: 0, t: 0, x: 0, d: 0, o: HOP, c: 0, i: 0 })

export const reach = (p: number) => REACH_MIN + (REACH_MAX - REACH_MIN) * clamp(p, 0, 1)
export const airMs = (d: number) => (d > 0 ? 300 + 80 * d : 0)
/** Càng đúng nhịp, đà lên càng nhanh (và càng dễ lố tay) */
export const chargeMs = (combo: number) => CHARGE_MS * (1 - 0.06 * Math.min(combo, MAX_COMBO))

export function outcome(track: Track, lane: Peel[], x: number, d: number, at = 0): number {
  const y = x + d
  if (y >= TRACK) return FINISH
  if (track.mud.some(([a, b]) => y > a && y < b)) return MUD
  if (shielded(lane, at)) return HOP
  if (track.traps.some((p) => Math.abs(p - y) < TRAP_R)) return PUNCH
  if (lane.some((p) => !p.w && Math.abs(p.x - y) < PEEL_R)) return SLIP
  return HOP
}

const DOWN_MS: Record<number, number> = { [TOPPLE]: TOPPLE_MS, [SLIP]: SLIP_MS, [MUD]: MUD_MS, [PUNCH]: PUNCH_MS, [ROPED]: ROPED_MS }
export const landAt = (m: RunMsg) => m.t + airMs(m.d)
/** Lúc nhảy tiếp được */
export const readyAt = (m: RunMsg) => landAt(m) + (DOWN_MS[m.o] || 0)
/** Chỗ đứng để nhảy cú sau: sa vũng bùn thì bò lên bờ bên kia, trúng bẫy hoặc dây kéo thì lùi lại */
export function restX(track: Track, m: RunMsg): number {
  const y = m.x + m.d
  if (m.o === MUD) for (const [a, b] of track.mud) if (y > a && y < b) return r2(b + 0.1)
  if (m.o === PUNCH || m.o === ROPED) {
    let z = y - (m.o === PUNCH ? PUNCH_BACK : ROPE_BACK)
    for (const [a, b] of hazards(track, []).reverse()) if (z > a - 0.1 && z < b + 0.1) z = a - 0.15
    return r2(Math.max(0, z))
  }
  return r2(y)
}

/** Thời gian về đích, 0 nếu chưa */
export const finishMs = (m: RunMsg) => (m.o === FINISH && m.d > 0 ? Math.round(m.t + airMs(m.d) * clamp((TRACK - m.x) / m.d, 0, 1)) : 0)

export interface Pose {
  x: number
  u: number // 0..1 tiến trình cú nhảy, 1 = đã chạm đất
  st: 'stand' | 'air' | 'down' | 'mud' | 'done'
  since: number // ms kể từ khi chạm đất
}
export function poseAt(track: Track, m: RunMsg, el: number): Pose {
  const land = landAt(m)
  if (m.d > 0 && el < land) {
    const u = clamp((el - m.t) / airMs(m.d), 0, 1)
    return { x: m.x + m.d * u, u, st: 'air', since: 0 }
  }
  const since = el - land
  const y = m.x + m.d
  if (m.o === FINISH) return { x: y, u: 1, st: 'done', since }
  if (m.o !== HOP && el < readyAt(m)) {
    if (m.o === MUD) return { x: y + (restX(track, m) - y) * clamp((since - 400) / (MUD_MS - 400), 0, 1), u: 1, st: 'mud', since }
    return { x: y + (restX(track, m) - y) * clamp(since / 350, 0, 1), u: 1, st: 'down', since }
  }
  return { x: restX(track, m), u: 1, st: 'stand', since }
}

/** Có đáp trúng giỏ quà nào không (-1 nếu không) */
export function basketAt(track: Track, m: RunMsg): number {
  if (m.d <= 0 || m.o !== HOP) return -1
  const y = m.x + m.d
  return track.baskets.findIndex((b) => Math.abs(b - y) < BASKET_R && !(Math.abs(b - m.x) < BASKET_R))
}

/** Đáp trúng lò xo */
export const onSpring = (track: Track, m: RunMsg) => m.d > 0 && m.o === HOP && track.springs.some((p) => Math.abs(p - m.x - m.d) < SPRING_R)

/** Cú bay của lò xo hoặc pháo từ x */
function flung(track: Track, lane: Peel[], m: RunMsg, t: number, x: number, dist: number): RunMsg {
  const d = glide(track, lane, x, dist)
  const q: RunMsg = { ...m, n: m.n + 1, t: Math.round(t), x: r2(x), d, o: outcome(track, lane, x, d, t + airMs(d)) }
  if (basketAt(track, q) >= 0) q.i++
  return q
}

// ---------------------------------------------------------------- người chơi

export interface Runner {
  m: RunMsg // gói tin gần nhất
  ready: number // lúc nhảy tiếp được (đã trừ phần vùng dậy)
  held: number | null // lúc bắt đầu nhấn
}
export const newRunner = (k: number): Runner => ({ m: idle(k), ready: 0, held: null })

export const isDown = (r: Runner, el: number) => el >= landAt(r.m) && el < r.ready
const chargeFrom = (r: Runner) => Math.max(r.held ?? 0, r.ready)
/** Nhịp của lần lấy đà này: nhấn sát lúc chạm đất thì cộng dồn */
export function comboNow(r: Runner): number {
  if (r.held === null || r.m.n === 0 || r.m.o !== HOP) return 0
  return Math.abs(r.held - r.ready) <= BEAT_MS ? Math.min(MAX_COMBO, r.m.c + 1) : 0
}
/** Mức đà 0..OVER, -1 nếu không lấy đà */
export function charge(r: Runner, el: number): number {
  if (r.held === null || r.m.o === FINISH || el < chargeFrom(r) || el < 0) return -1
  return (el - chargeFrom(r)) / chargeMs(comboNow(r))
}

export function press(r: Runner, el: number): 'charge' | 'wriggle' | 'early' {
  r.held = el
  if (isDown(r, el)) {
    r.ready = Math.max(landAt(r.m) + DOWN_MIN, r.ready - WRIGGLE_MS)
    return 'wriggle'
  }
  return el >= r.ready && el >= 0 ? 'charge' : 'early'
}

function next(r: Runner, track: Track, peels: Peel[], t: number, d: number): RunMsg {
  const x = restX(track, r.m)
  const m: RunMsg = { ...r.m, n: r.m.n + 1, t: Math.round(t), x, d: r2(d), o: d > 0 ? outcome(track, peels, x, r2(d), t + airMs(d)) : TOPPLE, c: d > 0 ? comboNow(r) : 0 }
  // về đích được thêm một món để phá những người còn lại
  if (basketAt(track, m) >= 0 || (m.o === FINISH && !track.classic)) m.i++
  r.m = m
  r.ready = readyAt(m)
  r.held = null
  return m
}

/** Thả phím: trả gói tin của cú nhảy, null nếu chưa lấy đà */
export function release(r: Runner, el: number, track: Track, peels: Peel[]): RunMsg | null {
  const p = charge(r, el)
  if (p < 0) {
    r.held = null
    return null
  }
  return next(r, track, peels, el, p >= OVER ? 0 : reach(p))
}

/** Gọi mỗi khung hình: giữ quá tay thì ngã */
export function overheld(r: Runner, el: number, track: Track, peels: Peel[]): RunMsg | null {
  return charge(r, el) >= OVER ? next(r, track, peels, el, 0) : null
}

/** Gọi mỗi khung hình: vừa đáp lò xo thì bật đi ngay. Đang giữ phím thì vẫn giữ tiếp tới lúc chạm đất */
export function bounce(r: Runner, el: number, track: Track, lane: Peel[]): RunMsg | null {
  if (!onSpring(track, r.m) || el < landAt(r.m)) return null
  return fly(r, flung(track, lane, r.m, landAt(r.m), restX(track, r.m), SPRING_D))
}
/** Đốt pháo: bay ngay từ chỗ đang đứng, đang ngã hoặc đang bay */
export function rocket(r: Runner, el: number, track: Track, lane: Peel[], dist: number): RunMsg {
  return fly(r, flung(track, lane, r.m, el, poseAt(track, r.m, el).x, dist))
}
function fly(r: Runner, m: RunMsg): RunMsg {
  if (m.o === FINISH) m.i++
  r.m = m
  r.ready = readyAt(m)
  return m
}
/** Dây kéo tới nơi: đang bay, đang ngã, đã về đích hoặc có bong bóng thì không sao */
export function roped(r: Runner, el: number, lane: Peel[], track: Track): RunMsg | null {
  if (r.m.o === FINISH || el < r.ready || onSpring(track, r.m) || shielded(lane, el)) return null
  r.m = { ...r.m, n: r.m.n + 1, t: Math.round(el), x: restX(track, r.m), d: 0, o: ROPED, c: 0 }
  r.ready = readyAt(r.m)
  r.held = null
  return r.m
}

/** Số món đang có */
export const ammo = (m: RunMsg) => Math.min(m.i, MAX_THROWS) - (m.p?.length || 0)

// ---------------------------------------------------------------- cảm xúc

export const EMOTES = ['😆', '😭', '😡', '👏']
const EMOTE_MS = 2_000
export const emoteMsg = (id: number, el: number) => Math.round(clamp(el, 0, 99_000) / 100) * 10 + id
/** Cảm xúc đang hiện, '' nếu không */
export function emoteAt(e: number | undefined, el: number): string {
  if (!e) return ''
  const age = el - Math.floor(e / 10) * 100
  return age > -400 && age < EMOTE_MS ? EMOTES[e % 10] || '' : ''
}

// ---------------------------------------------------------------- máy

/** Toàn bộ các cú nhảy của một ghế máy. lane = mọi vật phẩm tác động lên ghế này; mỗi món chỉ đổi những gì xảy ra sau lúc dùng. */
export function botRun(seed: number, seat: number, track: Track, lane: Peel[], k = 0): RunMsg[] {
  const out: RunMsg[] = [idle(k)]
  const skill = hash(seed, 900 + seat) // 0 = vụng, 1 = khéo
  const spent = new Set<Peel>()
  const ropes = lane.filter((q) => q.w === ROPE).sort((a, b) => a.t - b.t)
  let m = out[0]
  for (let n = 1; n < 200 && m.o !== FINISH; n++) {
    if (onSpring(track, m)) {
      const t = landAt(m)
      out.push((m = flung(track, lane.filter((p) => p.t <= t), m, t, restX(track, m), SPRING_D)))
      continue
    }
    const h = (j: number) => hash(seed, 10_000 + seat * 5_000 + n * 10 + j)
    const lag = (n === 1 ? 320 : 90) + h(0) * (420 - 150 * skill)
    const from = readyAt(m) + lag
    const x = restX(track, m)
    const peels = lane.filter((p) => p.t <= from)
    const hz = hazards(track, peels)
    const c = m.o === HOP && m.n > 0 && lag <= BEAT_MS ? Math.min(MAX_COMBO, m.c + 1) : 0
    let y = x + reach(0.72 + h(1) * 0.24)
    const gift = [...track.springs, ...track.baskets].find((b) => b > x + 0.8 && b < x + 3)
    if (gift && h(2) < 0.75) y = gift
    // tránh chỗ dính: nhảy qua luôn nếu với tới, không thì đáp sát mép gần
    for (let j = 0; j < 4; j++) {
      const hit = hz.find(([a, b]) => y > a - 0.22 && y < b + 0.22)
      if (!hit) break
      if (hit[1] + 0.3 <= x + REACH_MAX - 0.05) y = hit[1] + 0.3
      else {
        y = Math.max(x + REACH_MIN, hit[0] - 0.35)
        break
      }
    }
    y += (h(3) + h(4) - 1) * (0.55 - 0.3 * skill)
    const d = r2(clamp(y - x, REACH_MIN, REACH_MAX))
    const hold = ((d - REACH_MIN) / (REACH_MAX - REACH_MIN)) * chargeMs(c)
    const fell = h(5) < 0.045 - 0.03 * skill
    let next: RunMsg = {
      k, n, x, c: fell ? 0 : c, i: m.i,
      t: Math.round(from + (fell ? OVER * chargeMs(c) : hold)),
      d: fell ? 0 : d,
      o: HOP,
    }
    next.o = fell ? TOPPLE : outcome(track, peels, x, d, landAt(next))
    if (basketAt(track, next) >= 0) next.i++
    const boost = lane.find((q) => q.w === ROCKET && q.t <= from && !spent.has(q))
    if (boost) next = flung(track, peels, { ...m, c: 0 }, from + 200, x, boost.x)
    // dây kéo tới lúc đang đứng dưới đất thì dính
    const rope = ropes.find((q) => q.t + ROPE_MS >= readyAt(m) && q.t + ROPE_MS < next.t && !shielded(lane, q.t + ROPE_MS))
    if (rope) next = { ...m, n, t: rope.t + ROPE_MS, x, d: 0, o: ROPED, c: 0 }
    else if (boost) spent.add(boost)
    out.push((m = next))
  }
  return out
}

/** Gói tin đang diễn ra lúc el */
export function msgAt(run: RunMsg[], el: number): RunMsg {
  let m = run[0]
  for (const x of run) {
    if (x.t > el) break
    m = x
  }
  return m
}

/** Nhắm ai: người ngay phía trước mình; đang dẫn đầu thì ném người bám sát nhất. -1 nếu không còn ai */
export function throwTarget(seat: number, xs: Map<number, number>): number {
  const me = xs.get(seat) ?? 0
  let best = -1
  let score = Infinity
  for (const [p, x] of xs) {
    if (p === seat || x >= TRACK) continue
    const v = x >= me ? x - me : 1000 + me - x
    if (v < score) [best, score] = [p, v]
  }
  return best
}

// ---------------------------------------------------------------- GameDef

export interface BBState {
  v: 1
  /** 1 = luật mới (lò xo, bẫy, vật phẩm). Không có = luật cũ: ván mở từ trước, hoặc trong ván có người còn mở trang bản cũ */
  fx?: 1
  players: number[]
  bots: number[]
  rounds: number
  round: number
  phase: 'race' | 'result' | 'over'
  t0: number // race: lúc xuất phát (đếm ngược khi now < t0); result: lúc chốt chặng
  seed: number
  pts: number[] // [8] điểm cả trận
  time: number[] // [8] tổng thời gian, để phân hạng khi bằng điểm
  /** Chặng vừa xong: k = lúc xuất phát, rank = ghế theo thứ hạng, f = thời gian về đích (0 = chưa về), x = tới đâu, g = điểm được */
  last: { k: number; rank: number[]; f: number[]; x: number[]; g: number[] }
  seq: number
}

export type BBAction =
  | { t: 'tick'; now: number }
  | { t: 'end'; k: number; now: number; f: number[]; x: number[]; out: number[] }

const zeros = (n = MAX_SEATS): number[] => Array(n).fill(0)
const newSeed = (rnd: () => number) => 1 + Math.floor(rnd() * 1e9)

export function newState(seats: number[], rnd: () => number, options?: Record<string, unknown>): BBState {
  const players = [...new Set(seats.filter((x) => Number.isInteger(x) && x >= 0 && x < MAX_SEATS))]
  const rounds = Number(options?.rounds)
  const bots = Array.isArray(options?.bots) ? (options.bots as unknown[]).map(Number) : []
  return {
    v: 1,
    ...(options?.fx ? { fx: 1 as const } : {}),
    players,
    bots: bots.filter((b) => players.includes(b)),
    rounds: [1, 3, 5].includes(rounds) ? rounds : DEFAULT_ROUNDS,
    round: 1,
    phase: 'race',
    t0: (Number(options?.now) || Date.now()) + READY_MS,
    seed: newSeed(rnd),
    pts: zeros(),
    time: zeros(),
    last: { k: 0, rank: [], f: zeros(), x: zeros(), g: zeros() },
    seq: 0,
  }
}

function num(x: unknown, d = 0): number {
  return typeof x === 'number' && Number.isFinite(x) ? x : d
}
/** Mảng độ dài cố định từ dữ liệu Firebase (có thể thành object có lỗ) */
function dense(x: unknown): number[] {
  const out = zeros()
  if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (/^\d+$/.test(k) && +k < MAX_SEATS) out[+k] = num(v)
  return out
}
function seatList(x: unknown): number[] {
  if (!x || typeof x !== 'object') return []
  return [...new Set(Object.values(x).filter((v): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < MAX_SEATS))]
}

export function normalize(raw: unknown): BBState {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const l = (o.last && typeof o.last === 'object' ? o.last : {}) as Record<string, unknown>
  const players = seatList(o.players)
  return {
    v: 1,
    ...(o.fx === 1 ? { fx: 1 as const } : {}),
    players,
    bots: seatList(o.bots).filter((b) => players.includes(b)),
    rounds: Math.max(1, num(o.rounds, DEFAULT_ROUNDS)),
    round: Math.max(1, num(o.round, 1)),
    phase: o.phase === 'result' || o.phase === 'over' ? o.phase : 'race',
    t0: num(o.t0),
    seed: num(o.seed, 1),
    pts: dense(o.pts),
    time: dense(o.time),
    last: { k: num(l.k), rank: seatList(l.rank), f: dense(l.f), x: dense(l.x), g: dense(l.g) },
    seq: num(o.seq),
  }
}

/** Gói tin từ Firebase; null nếu hỏng */
export function normalizeMsg(raw: unknown): RunMsg | null {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  if (typeof o.k !== 'number' || typeof o.x !== 'number') return null
  const p = Object.values((o.p || {}) as Record<string, Partial<Peel>>).flatMap((q) =>
    q && Number.isInteger(q.o) && Number.isFinite(q.x) ? [{ o: q.o!, x: q.x!, t: num(q.t), ...(q.w ? { w: num(q.w) } : {}) }] : [],
  )
  return { k: o.k, n: num(o.n), t: num(o.t), x: o.x, d: num(o.d), o: num(o.o), c: num(o.c), i: num(o.i), ...(p.length ? { p } : {}), ...(o.e ? { e: num(o.e) } : {}) }
}

/** Lúc chốt chặng (ms từ lúc xuất phát), theo thời gian về đích đã biết. Máy không làm người chơi phải chờ. */
export function closeAt(s: BBState, f: number[], out: number[]): number {
  const people = s.players.filter((p) => !s.bots.includes(p) && !out.includes(p))
  if (people.length && people.every((p) => f[p] > 0)) return Math.max(...people.map((p) => f[p])) + GRACE_MS
  const done = s.players.map((p) => f[p]).filter((v) => v > 0)
  return Math.min(MAX_MS, done.length ? Math.min(...done) + LAST_MS + GRACE_MS : MAX_MS)
}

export function deadline(s: BBState): number {
  return s.phase === 'result' ? s.t0 + RESULT_MS : 0
}

export function turn(s: BBState): number {
  return s.phase === 'over' || !s.players.length ? -1 : Math.min(...s.players)
}

export function apply(s: BBState, seat: number, a: BBAction, rnd: () => number): BBState | null {
  if (!a || !Number.isFinite(a.now) || !s.players.includes(seat)) return null
  if (a.t === 'tick') {
    if (s.phase !== 'result' || a.now < s.t0 + RESULT_MS) return null
    return { ...s, phase: 'race', round: s.round + 1, t0: a.now + READY_MS, seed: newSeed(rnd), seq: s.seq + 1 }
  }
  if (a.t !== 'end' || s.phase !== 'race' || a.k !== s.t0) return null
  const el = a.now - s.t0
  const f = zeros()
  const x = zeros()
  for (const p of s.players) {
    const v = Math.round(num(a.f?.[p]))
    // máy chưa về tới nơi vẫn tính theo thời gian nó sẽ về
    if (v > 0 && (v <= el || (s.bots.includes(p) && v <= MAX_MS))) f[p] = v
    x[p] = r2(clamp(num(a.x?.[p]), 0, TRACK + REACH_MAX))
  }
  const seen = f.map((v) => (v <= el ? v : 0))
  if (el < closeAt(s, seen, a.out || [])) return null
  // cùng chưa về thì hiệu là NaN, rơi xuống so quãng đường
  const rank = [...s.players].sort((p, q) => (f[p] || Infinity) - (f[q] || Infinity) || x[q] - x[p] || p - q)
  const g = zeros()
  rank.forEach((p, i) => (g[p] = f[p] ? s.players.length - i : 0))
  return {
    ...s,
    phase: s.round >= s.rounds ? 'over' : 'result',
    t0: a.now,
    pts: s.pts.map((v, i) => v + g[i]),
    time: s.time.map((v, i) => v + (s.players.includes(i) ? f[i] || MAX_MS : 0)),
    last: { k: s.t0, rank, f, x, g },
    seq: s.seq + 1,
  }
}

/** Máy nhảy theo botRun nên không cần nước đi; chỉ còn việc chuyển chặng */
export function bot(s: BBState): BBAction {
  return { t: 'tick', now: s.t0 + RESULT_MS }
}

export function standings(s: BBState): number[] {
  return [...s.players].sort((a, b) => s.pts[b] - s.pts[a] || s.time[a] - s.time[b] || a - b)
}

export function result(s: BBState): number[] | null {
  return s.phase === 'over' ? standings(s) : null
}

export const BaoBo: GameDef<BBState, BBAction> = {
  id: 'baobo',
  name: 'Nhảy Bao Bố',
  minPlayers: 2,
  maxPlayers: MAX_SEATS,
  newState,
  normalize,
  turn,
  apply,
  bot,
  result,
}
