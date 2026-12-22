// "Năm Mười": diễn biến trận là hàm thuần của (trận, nhật ký sự kiện, thời điểm).
//
// Mỗi máy chỉ gửi vài sự kiện nhỏ (chỉ mặt, về gốc, gõ đồ…) rồi tự dựng lại cả trận bằng Sim, nên sự kiện tới trễ
// hay sai thứ tự thì mọi máy vẫn ra cùng một kết quả. Mọi mốc thời gian là ms tính từ lúc trận bắt đầu.
import { makeMap, type VMap } from './map'

export const SEATS = 8
/** Đếm từ năm tới một trăm */
export const COUNT_STEP = 600
export const COUNT_MS = COUNT_STEP * 20
export const SEEK_MS = 75_000
export const BREAK_MS = 6_000 // nghỉ giữa hai lượt, xem ai được bao nhiêu điểm
export const STUN_MS = 1_600 // chỉ nhầm đồ thật thì ngẩn ra
export const RATTLE_WAIT = 4_000

export const TAUNT_WAIT = 5_000
export const TAUNTS = 3 // mỗi lượt trêu được điểm nhiều nhất chừng này lần
export const TOMATO_WAIT = 8_000
export const SPLAT_MS = 2_200 // cà chua dính mắt người tìm
export const MOTE_WAIT = 1_000
export const MOTE_SHOW = 2_400
export const MOTES = ['😂', '🤫', '😱', '😜', '❤️', '😭']

/** save: về gốc lúc chưa bị thấy thì cứu các bạn đang bị bắt, người cứu và mỗi bạn được cứu đều có điểm */
export const PTS = { home: 3, hidden: 2, catch: 1, all: 2, taunt: 1, save: 1 }

export interface Ev {
  id: string
  s: number // ghế
  t: number
  k: number // lượt tìm thứ mấy
  /** p chỉ mặt, s thấy người đang chạy, h chạm gốc cây, r đom đóm gõ vào món đồ, u trêu người tìm, c đom đóm ném cà chua, m thả cảm xúc */
  e: 'p' | 's' | 'h' | 'r' | 'u' | 'c' | 'm'
  u?: number // p, s: ghế bị thấy (-1 = chỉ nhầm)
  i?: number // p: món đồ thật bị chỉ nhầm, r: món đồ bị gõ, m: cảm xúc nào
}

export type Status = 'hide' | 'seen' | 'safe' | 'caught'
export interface Fx {
  id: string
  k: number
  t: number
  type: 'spot' | 'wrong' | 'safe' | 'caught' | 'rattle' | 'end' | 'taunt' | 'tomato' | 'mote' | 'saved'
  s: number // người được hoặc bị
  i: number // món đồ hoặc cảm xúc, -1 nếu không có
}
export interface World {
  k: number
  seeker: number
  start: number // lúc bắt đầu đếm
  status: Status[] // [ghế]; người tìm và ghế trống luôn là 'hide'
  stun: number // người tìm đứng ngẩn tới lúc này
  checked: number[] // món đồ thật đã bị chỉ nhầm
  rattled: number[] // [ghế] lần gõ đồ gần nhất
  taunts: number[] // [ghế] số lần đã trêu trong lượt
  taunted: number[] // [ghế] lần trêu gần nhất
  thrown: number[] // [ghế] lần ném cà chua gần nhất
  moted: number[]
  score: number[]
  homes: number[]
  catches: number[]
  sought: number[]
  first: number // người bị bắt đầu tiên trong lượt, -1 = chưa ai
  last: { seeker: number; status: Status[] } | null // kết quả lượt vừa xong
  fx: Fx[]
  over: number // lúc hết trận, Infinity = chưa
}
export interface Match {
  players: number[]
  first: number // người tìm đầu tiên
  rounds: number
  seed: string
}

export const openAt = (w: World) => w.start + COUNT_MS
export const limitOf = (w: World) => openAt(w) + SEEK_MS
export type Stage = 'break' | 'count' | 'seek' | 'over'
export const stageOf = (w: World, t: number): Stage => (t >= w.over ? 'over' : t < w.start ? 'break' : t < openAt(w) ? 'count' : 'seek')
export const hidersOf = (m: Match, w: World) => m.players.filter((p) => p !== w.seeker)

const zeros = () => Array(SEATS).fill(0) as number[]

/** Gọi at(t) với t tăng dần; có sự kiện chen vào quá khứ thì tự dựng lại từ đầu. */
export class Sim {
  readonly m: Match
  private evs: Ev[] = []
  private w!: World
  private done = -Infinity
  private next = 0
  private maps: VMap[] = []

  constructor(m: Match) {
    this.m = m
    this.reset()
  }

  /** Xóm của lượt k */
  map(k: number): VMap {
    return (this.maps[k] ??= makeMap(this.m.seed + '/' + k))
  }

  private reset() {
    this.w = {
      k: 0, seeker: this.m.first, start: 0, status: [], stun: 0, checked: [], rattled: [], taunts: [], taunted: [], thrown: [], moted: [], score: zeros(), homes: zeros(), catches: zeros(), sought: zeros(),
      first: -1, last: null, fx: [], over: Infinity,
    }
    this.deal()
    this.done = -Infinity
    this.next = 0
  }

  private deal() {
    const w = this.w
    w.status = Array(SEATS).fill('hide')
    w.stun = 0
    w.checked = []
    w.taunts = zeros()
    w.rattled = Array(SEATS).fill(-Infinity)
    w.taunted = [...w.rattled]
    w.thrown = [...w.rattled]
    w.moted = [...w.rattled]
    w.first = -1
    w.sought[w.seeker]++
  }

  setEvents(all: Ev[]) {
    const evs = [...all].sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    // phần đã chạy qua không đổi thì chạy tiếp, khỏi dựng lại
    let same = evs.length >= this.next
    for (let i = 0; same && i < this.next; i++) same = evs[i].id === this.evs[i].id
    if (same && evs.length > this.next && evs[this.next].t <= this.done) same = false
    this.evs = evs
    if (!same) {
      const t = this.done
      this.reset()
      this.at(t)
    }
  }

  at(t: number): World {
    while (this.w.over === Infinity) {
      const e = this.evs[this.next]
      const limit = limitOf(this.w)
      const at = Math.min(e ? e.t : Infinity, limit)
      if (at > t) break
      if (limit === at) this.finish(at)
      else {
        this.next++
        this.apply(e)
      }
    }
    this.done = Math.max(this.done, t)
    return this.w
  }

  private say(id: string, t: number, type: Fx['type'], s: number, i = -1) {
    this.w.fx.push({ id, k: this.w.k, t, type, s, i })
  }

  private apply(e: Ev) {
    const w = this.w
    const { s, t } = e
    // tin của lượt khác tới trễ, hoặc tới lúc đang đếm thì bỏ
    if (e.k !== w.k || !this.m.players.includes(s)) return
    if (e.e === 'm') {
      if (!MOTES[e.i ?? -1] || t < w.moted[s] + MOTE_WAIT) return
      w.moted[s] = t
      this.say(e.id, t, 'mote', s, e.i)
      return
    }
    if (t < openAt(w)) return
    const u = e.u ?? -1
    if (s === w.seeker) {
      if (t < w.stun) return
      if (e.e === 'p' && u < 0) {
        const i = e.i ?? -1
        if (!this.map(w.k).props[i] || w.checked.includes(i)) return
        w.checked.push(i)
        w.stun = t + STUN_MS
        this.say(e.id, t, 'wrong', s, i)
      } else if ((e.e === 'p' || e.e === 's') && u !== s && this.m.players.includes(u) && w.status[u] === 'hide') {
        w.status[u] = 'seen'
        this.say(e.id, t, 'spot', u)
      } else if (e.e === 'h') {
        for (const p of hidersOf(this.m, w)) {
          if (w.status[p] !== 'seen') continue
          w.status[p] = 'caught'
          w.score[s] += PTS.catch
          w.catches[s]++
          if (w.first < 0) w.first = p
          this.say(e.id + p, t, 'caught', p)
        }
      }
    } else if (e.e === 'h' && (w.status[s] === 'hide' || w.status[s] === 'seen')) {
      // chưa ai thấy mà về được gốc thì cứu luôn các bạn đang bị bắt
      if (w.status[s] === 'hide')
        for (const p of hidersOf(this.m, w)) {
          if (w.status[p] !== 'caught') continue
          w.status[p] = 'safe'
          w.score[p] += PTS.save
          w.score[s] += PTS.save
          this.say(e.id + p, t, 'saved', p)
        }
      w.status[s] = 'safe'
      w.score[s] += PTS.home
      w.homes[s]++
      this.say(e.id, t, 'safe', s)
    } else if (e.e === 'u' && w.status[s] === 'hide' && w.taunts[s] < TAUNTS && t >= w.taunted[s] + TAUNT_WAIT) {
      w.taunts[s]++
      w.taunted[s] = t
      w.score[s] += PTS.taunt
      this.say(e.id, t, 'taunt', s)
    } else if (e.e === 'c' && (w.status[s] === 'safe' || w.status[s] === 'caught') && t >= w.thrown[s] + TOMATO_WAIT) {
      w.thrown[s] = t
      this.say(e.id, t, 'tomato', s)
    } else if (e.e === 'r' && (w.status[s] === 'safe' || w.status[s] === 'caught') && t >= w.rattled[s] + RATTLE_WAIT && this.map(w.k).props[e.i ?? -1]) {
      w.rattled[s] = t
      this.say(e.id, t, 'rattle', s, e.i)
    }
    if (hidersOf(this.m, w).every((p) => w.status[p] === 'safe' || w.status[p] === 'caught')) this.finish(t)
  }

  private finish(t: number) {
    const w = this.w
    const rest = hidersOf(this.m, w)
    for (const p of rest) if (w.status[p] === 'hide' || w.status[p] === 'seen') w.score[p] += PTS.hidden
    if (rest.every((p) => w.status[p] === 'caught')) w.score[w.seeker] += PTS.all
    w.last = { seeker: w.seeker, status: [...w.status] }
    this.say('end' + w.k, t, 'end', w.seeker)
    if (w.k + 1 >= this.m.rounds) {
      w.over = t
      return
    }
    // ai cũng tới lượt tìm: chọn trong nhóm tìm ít nhất, ưu tiên người bị bắt đầu tiên rồi tới người ngồi kế
    const i = this.m.players.indexOf(w.seeker)
    const order = this.m.players.map((_, n) => this.m.players[(i + 1 + n) % this.m.players.length])
    const least = Math.min(...order.map((p) => w.sought[p]))
    const pool = order.filter((p) => w.sought[p] === least)
    w.seeker = pool.includes(w.first) ? w.first : pool[0]
    w.k++
    w.start = Math.ceil(t) + BREAK_MS
    this.deal()
  }
}

// ---- người trốn nhịn cười không nổi: lâu lâu món đồ giả lại rung và khúc khích, cuối giờ càng dày
const GIGGLE = 13_000
const GIGGLE_LATE = 6_000
const LATE_MS = 25_000
/** Lần khúc khích gần nhất của ghế s tính tới lúc t, -Infinity nếu chưa có */
export function giggleAt(w: World, s: number, t: number): number {
  const from = openAt(w)
  const late = limitOf(w) - LATE_MS
  const shift = ((s * 7 + w.k * 3) % 8) / 8
  const last = (start: number, gap: number, now: number) => {
    const n = Math.floor((now - start) / gap - shift - 0.4)
    return n < 0 ? -Infinity : start + (n + shift + 0.4) * gap
  }
  return Math.max(last(from, GIGGLE, Math.min(t, late)), last(late, GIGGLE_LATE, t))
}
export const GIGGLE_SHOW = 1_100
