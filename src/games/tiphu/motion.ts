// Chuyển động dùng chung cho bàn phẳng và bàn 3D: quân đi từng bước, tiền bay, chuyện gì vừa xảy ra
import { useEffect, useRef, useState } from 'react'
import { SEAT_COLORS } from './Art'
import { inTile, standAt, stepTile } from './geo'
import { JUMP_MS, stepMs, type Move, type TPState } from './logic'
import { N } from './map'

/** Toạ độ bàn (đơn vị ô) và độ cao (đơn vị bản vẽ phẳng, 94 = bề ngang một ô) */
export type Spot3 = [number, number, number]

export interface MapProps {
  s: TPState // trạng thái đang hiển thị
  mv: Move
  emo: number[]
  emoAt: number[]
  getNow: () => number
  picks: Set<number>
  focus: number // ô cần chú ý: đang hỏi mua, đấu giá...
  look: number // ô đang xem giấy tờ, viền nhạt ô cùng vùng
  goal: number // ô quân đang tới hoặc đang đứng ở lượt này
  onTap: (i: number) => void
  narrow: boolean
  active: number
}

const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2)

/** Vị trí quân lúc `now`: [x, y, độ cao] */
export function walkAt(mv: Move, now: number): [number, number, number] {
  const dt = Math.max(0, now - mv.at)
  if (mv.dir === 0) {
    const k = Math.min(1, dt / JUMP_MS)
    const a = standAt(mv.from), b = standAt(mv.to)
    const e = ease(k)
    return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, Math.sin(Math.PI * k) * 130]
  }
  const total = mv.dir > 0 ? (mv.to - mv.from + N) % N : (mv.from - mv.to + N) % N
  const f = Math.min(total, dt / stepMs(total))
  const i = Math.floor(f)
  const k = f - i
  const a = standAt(stepTile(mv.from, mv.dir, i)), b = standAt(stepTile(mv.from, mv.dir, Math.min(total, i + 1)))
  const e = ease(k)
  return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, Math.sin(Math.PI * k) * 20]
}
export function moveMs(mv: Move) {
  const n = mv.dir > 0 ? (mv.to - mv.from + N) % N : (mv.from - mv.to + N) % N
  return mv.dir === 0 ? JUMP_MS : n * stepMs(n)
}

export interface Fx {
  id: string
  k: 'coins' | 'burst' | 'build' | 'poof' | 'land' | 'text'
  at: Spot3
  to?: Spot3
  c?: string
  n?: number
  text?: string
}
export const tilePt = (i: number, z = 0): Spot3 => [...standAt(i), z]
const housePt = (i: number): Spot3 => [...inTile(i, 0.5, 0.45), 0]

/** So hai trạng thái liền nhau để biết cần diễn gì trên bàn */
export function happenings(p: TPState, s: TPState): { fx: Fx[]; mood: Record<number, 'joy' | 'sad'> } {
  const fx: Fx[] = []
  const mood: Record<number, 'joy' | 'sad'> = {}
  const id = (x: string | number) => s.seq + ':' + x
  s.own.forEach((o, i) => {
    if (o >= 0 && o !== p.own[i]) fx.push({ id: id('b' + i), k: 'burst', at: housePt(i), c: SEAT_COLORS[o] })
    else if (o >= 0 && s.lvl[i] > p.lvl[i]) fx.push({ id: id('u' + i), k: 'build', at: housePt(i), c: SEAT_COLORS[o] })
    else if (s.lvl[i] !== p.lvl[i] || (o < 0 && p.own[i] >= 0)) fx.push({ id: id('d' + i), k: 'poof', at: housePt(i) })
  })
  for (const q of s.order) if (s.out[q] && !p.out[q]) fx.push({ id: id('x' + q), k: 'poof', at: tilePt(p.pos[q]) })
  const diff = s.order.map((q) => [q, s.cash[q] - p.cash[q]] as const).filter(([, d]) => d !== 0)
  const gain = diff.filter(([, d]) => d > 0)
  const lose = diff.filter(([, d]) => d < 0)
  const head = (q: number) => tilePt(s.pos[q], 26)
  for (const [q, d] of diff) {
    fx.push({ id: id('t' + q), k: 'text', at: tilePt(s.pos[q], 60), text: (d > 0 ? '+' : '') + d.toLocaleString('vi-VN'), c: d > 0 ? '#1C7A3E' : '#C2321F' })
    if (Math.abs(d) >= 60) mood[q] = d > 0 ? 'joy' : 'sad'
  }
  const coins = (d: number) => Math.min(7, 2 + Math.round(Math.abs(d) / 60))
  // tiền chạy giữa hai người, từ trên trời rơi xuống, hoặc bỏ vào ô đất
  if (gain.length && lose.length)
    for (const [a, da] of lose) for (const [b, db] of gain) fx.push({ id: id(`c${a}-${b}`), k: 'coins', at: head(a), to: head(b), n: coins(Math.min(-da, db)) })
  else {
    for (const [b, d] of gain) fx.push({ id: id('g' + b), k: 'coins', at: tilePt(s.pos[b], 136), to: head(b), n: coins(d) })
    for (const [a, d] of lose) fx.push({ id: id('l' + a), k: 'coins', at: head(a), to: s.tile >= 0 ? housePt(s.tile) : tilePt(s.pos[a]), n: coins(d) })
  }
  return { fx, mood }
}


/** Diễn các hiệu ứng khi trạng thái đổi và khi quân đáp xuống ô; dùng chung cho bàn phẳng và bàn 3D */
export function useFx(s: TPState, mv: Move, getNow: () => number, play: (list: Fx[]) => void, feel: (m: Record<number, 'joy' | 'sad'>) => void) {
  const [calm] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const seen = useRef(s)
  const out = useRef({ play, feel })
  useEffect(() => {
    out.current = { play, feel }
  })
  useEffect(() => {
    const p = seen.current
    seen.current = s
    // người mới vào hoặc ván mới thì không diễn lại
    if (p === s || calm || document.hidden || s.seq <= p.seq || s.seq - p.seq > 12) return
    const h = happenings(p, s)
    if (h.fx.length) out.current.play(h.fx)
    if (Object.keys(h.mood).length) out.current.feel(h.mood)
  }, [s, calm])
  const mvKey = mv.seq + ':' + mv.at
  useEffect(() => {
    const wait = mv.at + moveMs(mv) - getNow()
    if (mv.seat < 0 || wait <= 0 || calm) return
    const t = setTimeout(() => out.current.play([{ id: 'land' + mvKey, k: 'land', at: tilePt(mv.to), c: SEAT_COLORS[mv.seat] }]), wait)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mvKey])
}

/** Chỗ của từng quân lúc này: đang đi thì theo bước, đứng chung ô thì xếp cạnh nhau */
export function placeTokens(s: TPState, mv: Move, now: number): Record<number, Spot3> {
  const walking = mv.seat >= 0 && now < mv.at + moveMs(mv)
  const where: Record<number, Spot3> = {}
  const crowd: Record<number, number[]> = {}
  const seats = s.order.filter((p) => !s.out[p])
  for (const p of seats) if (!(walking && p === mv.seat)) (crowd[p === mv.seat ? mv.to : s.pos[p]] ??= []).push(p)
  for (const [tile, list] of Object.entries(crowd))
    list.forEach((p, k) => {
      where[p] = [...standAt(Number(tile), k, list.length), 0]
    })
  if (walking && !s.out[mv.seat]) where[mv.seat] = walkAt(mv, now)
  return where
}
