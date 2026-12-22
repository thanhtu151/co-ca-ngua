// "Cầu Lông": đường bay của cầu và diễn biến trận dựng lại từ nhật ký cú đánh.
// Mỗi cú đánh là một sự kiện mang vị trí và vận tốc cầu, nên mọi máy tính ra cùng một đường bay, cùng một tỉ số.
// Chỉ dùng + − × ÷ và căn bậc hai trong phần tính chung, để máy nào cũng ra đúng từng số.

export const SEATS = 8
/** Nửa sân (m), lưới ở x = 0, đội 0 bên trái */
export const HALF = 5.2
export const NET = 1.55
/** Khoảng nghỉ giữa hai pha cầu */
export const PAUSE_MS = 2_300
/** Chờ tin đánh cầu tới trễ rồi mới báo điểm */
export const SHOW_MS = 350
/** Đầu pha cầu phải đợi chừng này mới được giao */
export const SERVE_WAIT = 600
export const SERVE_MS = 9_000
/** Đủ số cú đánh đúng điểm thì cú đập kế tiếp là đập lửa */
export const FULL_POWER = 4
const G = 9.81
const DRAG = G / (6.8 * 6.8)
const DT = 0.008
const MAX_STEPS = 700

/** Kiểu đánh, dùng trong sự kiện và để hiện chữ */
export const SHOT = { high: 0, short: 1, clear: 2, smash: 3, drive: 4, drop: 5, lob: 6, net: 7, fire: 8 } as const

/** Cú đánh: s ghế, t lúc chạm cầu, k pha cầu, n cú thứ mấy (0 = giao), x y chỗ chạm, u v vận tốc, c kiểu, q = 1 đúng điểm */
export interface Ev {
  id: string
  s: number
  t: number
  k: number
  n: number
  x: number
  y: number
  u: number
  v: number
  c: number
  q: number
}
/** Tương tác ngoài đường cầu: f kiểu (xem FUN), to = ghế bị ném hoặc đội được cổ vũ, -1 = không nhắm ai */
export interface Fun {
  id: string
  s: number
  t: number
  f: number
  to: number
}
/** 0..3 là cảm xúc */
export const FUN = { tomato: 4, flower: 5, cheer: 6 } as const
export interface Match {
  players: number[]
  team: number[] // đội của từng ghế
  target: number
  first: number // ghế giao cầu đầu tiên
  level: number
}

export interface Path {
  xs: number[]
  ys: number[]
  ms: number // bay bao lâu
  land: number // x chỗ rơi
  net: number // ms lúc mắc lưới, -1 = không
}

/** Tính trọn đường bay. free = bỏ qua lưới (để tìm lực đánh). */
export function fly(x: number, y: number, u: number, v: number, free = false): Path {
  const xs = [x]
  const ys = [y]
  let net = -1
  let met = free
  for (let i = 0; i < MAX_STEPS && y > 0; i++) {
    const s = Math.sqrt(u * u + v * v)
    u -= DRAG * s * u * DT
    v -= (G + DRAG * s * v) * DT
    const px = x
    const py = y
    x += u * DT
    y += v * DT
    if (!met && px !== 0 && px * x <= 0) {
      met = true
      const yc = py + ((y - py) * px) / (px - x)
      const side = px < 0 ? -1 : 1
      if (yc < NET - 0.06) {
        net = Math.round((i + 1) * DT * 1000)
        x = side * 0.07
        y = yc
        u = side * 0.35
        v = 0
      } else if (yc < NET + 0.03) {
        // cầu chạm mép lưới rồi lăn qua
        u *= 0.22
        v = 0.9
        y = NET + 0.04
      }
    }
    if (y <= 0) {
      x = px + ((x - px) * py) / (py - y)
      y = 0
    }
    xs.push(x)
    ys.push(y)
  }
  return { xs, ys, ms: Math.round((xs.length - 1) * DT * 1000), land: x, net }
}

export function along(p: Path, ms: number): { x: number; y: number } {
  const i = Math.max(0, ms / 1000 / DT)
  const a = Math.min(p.xs.length - 1, Math.floor(i))
  const b = Math.min(p.xs.length - 1, a + 1)
  const f = Math.min(1, i - a)
  return { x: p.xs[a] + (p.xs[b] - p.xs[a]) * f, y: p.ys[a] + (p.ys[b] - p.ys[a]) * f }
}

export interface Flight {
  e: Ev
  path: Path
  t0: number
  end: number
}
export interface Rally {
  k: number
  start: number
  server: number
  score: [number, number] // trước pha cầu
  power: number[][] // sau từng cú đánh
  power0: number[]
  flights: Flight[]
  done: Done | null
  boost: number // đội được khán giả tiếp lực đầu pha này, -1 = không
}
export interface Done {
  t: number
  team: number // đội được điểm
  why: 'in' | 'out' | 'net'
  by: number // người đánh cú cuối
}
export interface World {
  k: number
  start: number
  server: number
  score: [number, number]
  power: number[]
  flight: Flight | null
  boost: number
  n: number // số cú đã đánh trong pha
  done: Done | null // chỉ có khi đã báo điểm
  over: number // lúc hết trận, -1 = chưa
}

const CAP: Record<number, number> = { 5: 7, 11: 15, 21: 30 }
/** Chạm mốc và hơn 2 điểm thì thắng, có mức trần để trận không kéo dài mãi */
export function finished([a, b]: readonly number[], target: number): boolean {
  const hi = Math.max(a, b)
  return hi >= target && (Math.abs(a - b) >= 2 || hi >= (CAP[target] ?? target + 4))
}

export const sideOf = (team: number) => (team === 0 ? -1 : 1)
const matesOf = (m: Match, team: number) => m.players.filter((p) => m.team[p] === team)

/** Chỗ đứng đầu pha cầu */
export function spawnX(m: Match, k: number, server: number, seat: number): number {
  const team = m.team[seat]
  const mates = matesOf(m, team)
  let far = 2.9
  if (seat === server) far = 2.3
  else if (mates.length > 1) far = m.team[server] === team ? 4.1 : (mates.indexOf(seat) + k) % 2 ? 1.9 : 4
  return sideOf(team) * far
}

const cache = new Map<string, Path>()
function pathOf(e: Ev): Path {
  const key = `${e.x},${e.y},${e.u},${e.v}`
  let p = cache.get(key)
  if (!p) {
    if (cache.size > 800) cache.clear()
    cache.set(key, (p = fly(e.x, e.y, e.u, e.v)))
  }
  return p
}
const before = (a: Ev, b: Ev) => a.t - b.t || (a.id < b.id ? -1 : 1)

export class Sim {
  m: Match
  rallies: Rally[] = []
  over = -1
  constructor(m: Match) {
    this.m = m
    this.setEvents([])
  }

  /** Người chờ sân cổ vũ đội nào trong khoảng (from, to]: mỗi người tính lần chọn cuối, đội đông hơn thì thắng */
  private cheered(funs: Fun[], from: number, to: number): number {
    const pick = new Map<number, Fun>()
    for (const c of funs) {
      if (c.f !== FUN.cheer || c.t <= from || c.t > to || this.m.players.includes(c.s) || (c.to !== 0 && c.to !== 1)) continue
      const old = pick.get(c.s)
      if (!old || old.t < c.t || (old.t === c.t && old.id < c.id)) pick.set(c.s, c)
    }
    let d = 0
    for (const c of pick.values()) d += c.to ? 1 : -1
    return d > 0 ? 1 : d < 0 ? 0 : -1
  }

  setEvents(evs: Ev[], funs: Fun[] = []) {
    const m = this.m
    const by = new Map<string, Ev[]>()
    for (const e of evs) {
      if (!m.players.includes(e.s)) continue
      const key = e.k + ':' + e.n
      const list = by.get(key)
      if (list) list.push(e)
      else by.set(key, [e])
    }
    for (const l of by.values()) l.sort(before)
    const out: Rally[] = []
    let start = 0
    let server = m.first
    let score: [number, number] = [0, 0]
    let power = Array(SEATS).fill(0) as number[]
    const turn = [0, 1].map((t) => Math.max(0, matesOf(m, t).indexOf(m.first)))
    this.over = -1
    let last0 = 0
    for (let k = 0; ; k++) {
      const boost = k ? this.cheered(funs, last0, start) : -1
      if (boost >= 0) power = power.map((v, p) => (m.players.includes(p) && m.team[p] === boost ? Math.min(FULL_POWER, v + 1) : v))
      last0 = start
      const r: Rally = { k, start, server, score, power0: power, power: [], flights: [], done: null, boost }
      out.push(r)
      let e = by.get(k + ':0')?.find((x) => x.s === server && x.t >= start + SERVE_WAIT)
      while (e) {
        const path = pathOf(e)
        const f: Flight = { e, path, t0: e.t, end: e.t + path.ms }
        r.flights.push(f)
        power = [...power]
        if (e.c === SHOT.fire) power[e.s] = 0
        else if (e.q) power[e.s] = Math.min(FULL_POWER, power[e.s] + 1)
        r.power.push(power)
        const side = sideOf(m.team[e.s])
        e = by.get(k + ':' + r.flights.length)?.find((x) => {
          if (m.team[x.s] === m.team[f.e.s] || x.t < f.t0 + 60 || x.t > f.end) return false
          const p = along(path, x.t - f.t0)
          // cầu đã sang bên người đỡ và đúng chỗ người đó chạm vợt
          return p.x * side < 0.05 && Math.abs(p.x - x.x) < 0.5 && Math.abs(p.y - x.y) < 0.5
        })
      }
      const last = r.flights[r.flights.length - 1]
      if (!last) break
      const team = m.team[last.e.s]
      const inside = last.path.net < 0 && last.path.land * sideOf(team) < 0 && Math.abs(last.path.land) <= HALF
      r.done = { t: last.end, team: inside ? team : 1 - team, why: inside ? 'in' : last.path.net >= 0 || last.path.land * sideOf(team) >= 0 ? 'net' : 'out', by: last.e.s }
      score = r.done.team === 0 ? [score[0] + 1, score[1]] : [score[0], score[1] + 1]
      if (finished(score, m.target)) {
        this.over = last.end
        break
      }
      // được điểm thì giao cầu; giành lại quyền giao thì tới lượt người kế trong đội
      if (r.done.team !== m.team[server]) {
        const mates = matesOf(m, r.done.team)
        if (k > 0) turn[r.done.team]++
        server = mates[turn[r.done.team] % mates.length]
      }
      start = last.end + PAUSE_MS
    }
    this.rallies = out
  }

  at(t: number): World {
    let i = this.rallies.length - 1
    while (i > 0 && this.rallies[i].start > t) i--
    const r = this.rallies[i]
    let n = r.flights.length
    while (n > 0 && r.flights[n - 1].t0 > t) n--
    const done = r.done && t >= r.done.t + SHOW_MS ? r.done : null
    const score: [number, number] = [...r.score]
    if (done) score[done.team]++
    return {
      k: r.k, boost: r.boost, start: r.start, server: r.server, score, n, done,
      power: n ? r.power[n - 1] : r.power0,
      flight: n ? r.flights[n - 1] : null,
      over: this.over >= 0 && t >= this.over + SHOW_MS ? this.over : -1,
    }
  }

  /** Số liệu cả trận: điểm mỗi ghế tự ghi, pha cầu dài nhất */
  stats(): { score: [number, number]; wins: number[]; longest: number } {
    const wins = Array(SEATS).fill(0) as number[]
    let longest = 0
    let score: [number, number] = [0, 0]
    for (const r of this.rallies) {
      score = [...r.score]
      if (!r.done) continue
      score[r.done.team]++
      if (r.done.why === 'in') wins[r.done.by]++
      longest = Math.max(longest, r.flights.length)
    }
    return { score, wins, longest }
  }
}
