// Bàn cờ nhìn chéo: ô đất, nhà, quân chạy từng bước, máy quay bám theo quân trên màn hình nhỏ
import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Countryside, House, Landmark, SEAT_COLORS, Token } from './Art'
import { DEEP, SIDE, VIEW, inTile, isCorner, iso, quad, sideOf, standAt, stepTile, strip, textMatrix, type Pt } from './geo'
import { EMOTES, JUMP_MS, STEP_MS, fullGroup, type Move, type TPState } from './logic'
import { GROUPS, N, TILES } from './map'
import { Life, Sea } from './Scenery'
import './life.css'

const TILE_Z = 7
const SLAB = 26
const BASE: Record<string, string> = {
  start: '#FFE08A', land: '#FFF8E6', stall: '#FFE9CF', card: '#FDE3E0', tax: '#ECE6DA', jam: '#E3E6EA', pot: '#FFD9D2', bus: '#D9F0DD',
}
const mixDark = (c: string) => `color-mix(in srgb, ${c} 68%, #3a2412)`
const tint = (c: string) => `color-mix(in srgb, ${c} 30%, #fffaf0)`

/** Một ô: mặt nổi lên khỏi đế, dải màu vùng ở phía trong, tên và giá nằm trên mặt ô */
const TileFace = memo(function TileFace({ i, owner, pick, focus, set, onTap }: { i: number; owner: number; set: boolean; pick: boolean; focus: boolean; onTap: (i: number) => void }) {
  const t = TILES[i]
  const corner = isCorner(i)
  const band = t.g >= 0 ? GROUPS[t.g].color : t.k === 'stall' ? '#E0803A' : null
  const top = owner >= 0 ? tint(SEAT_COLORS[owner]) : BASE[t.k]
  const edge = owner >= 0 ? SEAT_COLORS[owner] : '#D9BE8C'
  // chữ đọc xuôi: hai cạnh gần thì dòng sau ra mép ngoài, hai cạnh xa thì ngược lại
  const near = sideOf(i) % 3 === 0
  const size = Math.min(9.6, 78 / t.name.length)
  const all = strip(i, 0.02, 0.98)
  // hai mặt bên nhìn thấy được: phía +y và phía +x
  const xs = all.map((p) => p[0])
  const ys = all.map((p) => p[1])
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  const side = (a: Pt, b: Pt) => [iso(...a, 0), iso(...b, 0), iso(...b, TILE_Z), iso(...a, TILE_Z)].map((p) => p.join(',')).join(' ')
  return (
    <g className={'tp-tile' + (pick ? ' tp-pick' : '') + (focus ? ' tp-focus' : '') + (set ? ' tp-set' : '')} onClick={() => onTap(i)} data-tile={i}>
      <polygon points={side([x0, y1], [x1, y1])} fill={edge} />
      <polygon points={side([x1, y1], [x1, y0])} fill={mixDark(edge)} />
      <polygon className="tp-top" points={quad(all, TILE_Z)} fill={top} stroke={owner >= 0 ? SEAT_COLORS[owner] : '#CDB07A'} strokeWidth={owner >= 0 ? 2.4 : 1} />
      {band && <polygon className="tp-band" points={quad(strip(i, 0.05, 0.3, 0.05), TILE_Z)} fill={band} stroke="rgba(58,42,20,.35)" strokeWidth={0.8} />}
      <g transform={textMatrix(i, 0.5, near ? (corner ? 0.93 : 0.94) : corner ? 0.86 : 0.72, TILE_Z)} className="tp-name">
        {corner ? (
          <text className="big">{t.name}</text>
        ) : t.price ? (
          <>
            <text y={-9.5} style={{ fontSize: size }}>{t.name}</text>
            <text className="price">{t.price}</text>
          </>
        ) : (
          <text y={-5} style={{ fontSize: size }}>{t.name}</text>
        )}
      </g>
      {pick && <polygon className="tp-glow" points={quad(all, TILE_Z)} />}
    </g>
  )
})

interface Props {
  s: TPState // trạng thái đang hiển thị
  mv: Move
  emo: number[]
  emoAt: number[]
  getNow: () => number
  picks: Set<number>
  focus: number
  onTap: (i: number) => void
  /** true: khung hình thu gần và bám theo quân */
  follow: boolean
  active: number
}

const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2)

/** Vị trí quân lúc `now`: [x, y, độ cao] */
function walkAt(mv: Move, now: number): [number, number, number] {
  const dt = Math.max(0, now - mv.at)
  if (mv.dir === 0) {
    const k = Math.min(1, dt / JUMP_MS)
    const a = standAt(mv.from), b = standAt(mv.to)
    const e = ease(k)
    return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, Math.sin(Math.PI * k) * 130]
  }
  const total = mv.dir > 0 ? (mv.to - mv.from + N) % N : (mv.from - mv.to + N) % N
  const f = Math.min(total, dt / STEP_MS)
  const i = Math.floor(f)
  const k = f - i
  const a = standAt(stepTile(mv.from, mv.dir, i)), b = standAt(stepTile(mv.from, mv.dir, Math.min(total, i + 1)))
  const e = ease(k)
  return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, Math.sin(Math.PI * k) * 20]
}
const moveMs = (mv: Move) =>
  mv.dir === 0 ? JUMP_MS : (mv.dir > 0 ? (mv.to - mv.from + N) % N : (mv.from - mv.to + N) % N) * STEP_MS

/** Hình động riêng của vài địa danh */
const MOTION: Record<number, string> = { 1: 'tl-bob', 3: 'tl-bob', 5: 'tl-sway', 10: 'tl-sway', 13: 'tl-bob', 14: 'tl-jig', 17: 'tl-sway', 21: 'tl-jig', 22: 'tl-bob', 23: 'tl-bob' }

interface Fx {
  id: string
  k: 'coins' | 'burst' | 'poof' | 'land' | 'text'
  at: Pt // điểm trên màn hình
  to?: Pt
  c?: string
  n?: number
  text?: string
}
const spread = (n: number, r: number) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.283) * r, Math.sin((i / n) * 6.283) * r * 0.65 - 12] as Pt)
const vars = (d: Pt, delay = 0) => ({ ['--dx']: `${d[0].toFixed(1)}px`, ['--dy']: `${d[1].toFixed(1)}px`, animationDelay: `${delay}s` }) as CSSProperties

const FxArt = memo(function FxArt({ f }: { f: Fx }) {
  return (
    <g transform={`translate(${f.at[0].toFixed(1)} ${f.at[1].toFixed(1)})`}>
      {f.k === 'coins' && f.to &&
        Array.from({ length: f.n ?? 6 }, (_, i) => (
          <g key={i} className="tl-coin" style={vars([f.to![0] - f.at[0] + ((i * 7) % 13) - 6, f.to![1] - f.at[1] + ((i * 5) % 9) - 4], i * 0.07)}>
            <circle r={8} fill="#FFD54A" stroke="#A86F0C" strokeWidth={2} />
            <path d="M0 -4L4 0L0 4L-4 0Z" fill="#F2A81D" />
          </g>
        ))}
      {f.k === 'burst' &&
        spread(12, 52).map((d, i) => (
          <path key={i} className="tl-spark" style={vars(d)} d="M0 -8L2.4 -2.4L8 0L2.4 2.4L0 8L-2.4 2.4L-8 0L-2.4 -2.4Z" fill={i % 3 === 0 ? '#fff' : i % 3 === 1 ? '#FFD54A' : f.c} stroke="#3a2a14" strokeWidth={0.8} />
        ))}
      {f.k === 'poof' && spread(8, 30).map((d, i) => <circle key={i} className="tl-puff" style={vars(d)} r={9} fill="#EFE3CB" />)}
      {f.k === 'land' && <ellipse className="tl-land" rx={30} ry={17} fill="none" stroke={f.c} strokeWidth={5} />}
      {f.k === 'text' && <text className="tl-text" fill={f.c}>{f.text}</text>}
    </g>
  )
})

const tilePt = (i: number, z = TILE_Z): Pt => iso(...standAt(i), z)
const housePt = (i: number): Pt => iso(...inTile(i, 0.5, 0.17), TILE_Z + 14)

/** So hai trạng thái liền nhau để biết cần diễn gì trên bàn */
function happenings(p: TPState, s: TPState): { fx: Fx[]; mood: Record<number, 'joy' | 'sad'> } {
  const fx: Fx[] = []
  const mood: Record<number, 'joy' | 'sad'> = {}
  const id = (x: string | number) => s.seq + ':' + x
  s.own.forEach((o, i) => {
    if (o >= 0 && o !== p.own[i]) fx.push({ id: id('b' + i), k: 'burst', at: housePt(i), c: SEAT_COLORS[o] })
    else if (o >= 0 && s.lvl[i] > p.lvl[i]) fx.push({ id: id('u' + i), k: 'poof', at: housePt(i) }, { id: id('v' + i), k: 'burst', at: housePt(i), c: SEAT_COLORS[o] })
    else if (s.lvl[i] < p.lvl[i] || (o < 0 && p.own[i] >= 0)) fx.push({ id: id('d' + i), k: 'poof', at: housePt(i) })
  })
  const diff = s.order.map((q) => [q, s.cash[q] - p.cash[q]] as const).filter(([, d]) => d !== 0)
  const gain = diff.filter(([, d]) => d > 0)
  const lose = diff.filter(([, d]) => d < 0)
  const head = (q: number): Pt => tilePt(s.pos[q], TILE_Z + 26)
  for (const [q, d] of diff) {
    fx.push({ id: id('t' + q), k: 'text', at: [head(q)[0], head(q)[1] - 34], text: (d > 0 ? '+' : '') + d.toLocaleString('vi-VN'), c: d > 0 ? '#1C7A3E' : '#C2321F' })
    if (Math.abs(d) >= 60) mood[q] = d > 0 ? 'joy' : 'sad'
  }
  const coins = (d: number) => Math.min(12, 3 + Math.round(Math.abs(d) / 60))
  // tiền chạy giữa hai người, từ trên trời rơi xuống, hoặc bỏ vào ô đất
  if (gain.length && lose.length)
    for (const [a, da] of lose) for (const [b, db] of gain) fx.push({ id: id(`c${a}-${b}`), k: 'coins', at: head(a), to: head(b), n: coins(Math.min(-da, db)) })
  else {
    for (const [b, d] of gain) fx.push({ id: id('g' + b), k: 'coins', at: [head(b)[0], head(b)[1] - 110], to: head(b), n: coins(d) })
    for (const [a, d] of lose) fx.push({ id: id('l' + a), k: 'coins', at: head(a), to: s.tile >= 0 ? housePt(s.tile) : tilePt(s.pos[a]), n: coins(d) })
  }
  return { fx, mood }
}

export function BoardMap({ s, mv, emo, emoAt, getNow, picks, focus, onTap, follow, active }: Props) {
  const [fx, setFx] = useState<Fx[]>([])
  const [mood, setMood] = useState<Record<number, 'joy' | 'sad'>>({})
  const [calm] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const seen = useRef(s)
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
  useEffect(() => {
    const all = timers.current
    return () => all.forEach(clearTimeout)
  }, [])
  const later = (fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      timers.current.delete(t)
      fn()
    }, ms)
    timers.current.add(t)
  }
  const play = (list: Fx[]) => {
    if (!list.length || document.hidden) return
    setFx((f) => [...f.slice(-24), ...list])
    later(() => setFx((f) => f.filter((x) => !list.includes(x))), 2300)
  }
  useEffect(() => {
    const p = seen.current
    seen.current = s
    // người mới vào hoặc ván mới thì không diễn lại
    if (p === s || calm || s.seq <= p.seq || s.seq - p.seq > 12) return
    const h = happenings(p, s)
    play(h.fx)
    if (Object.keys(h.mood).length) {
      setMood(h.mood)
      later(() => setMood((m) => (m === h.mood ? {} : m)), 1500)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, calm])
  // quân đáp xuống ô cuối
  const mvKey = mv.seq + ':' + mv.at
  useEffect(() => {
    const wait = mv.at + moveMs(mv) - getNow()
    if (mv.seat < 0 || wait <= 0 || calm) return
    later(() => play([{ id: 'land' + mvKey, k: 'land', at: tilePt(mv.to), c: SEAT_COLORS[mv.seat] }]), wait)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mvKey])
  const svg = useRef<SVGSVGElement>(null)
  const refs = useRef<Record<number, SVGGElement | null>>({})
  const cam = useRef({ x: VIEW.x, y: VIEW.y, w: VIEW.w })
  const live = s.order.filter((p) => !s.out[p])

  const data = useRef({ s, mv, follow, active })
  useEffect(() => {
    data.current = { s, mv, follow, active }
  })

  useEffect(() => {
    let raf = 0
    let last = ''
    const tick = () => {
      raf = requestAnimationFrame(tick)
      const { s, mv, follow, active } = data.current
      const now = getNow()
      const walking = mv.seat >= 0 && now < mv.at + moveMs(mv)
      const where: Record<number, [number, number, number]> = {}
      const crowd: Record<number, number[]> = {}
      const seats = s.order.filter((p) => !s.out[p])
      for (const p of seats) if (!(walking && p === mv.seat)) (crowd[p === mv.seat ? mv.to : s.pos[p]] ??= []).push(p)
      for (const [tile, list] of Object.entries(crowd))
        list.forEach((p, k) => {
          const [x, y] = standAt(Number(tile), k, list.length)
          where[p] = [x, y, 0]
        })
      if (walking) where[mv.seat] = walkAt(mv, now)
      for (const p of seats) {
        const el = refs.current[p]
        const w = where[p]
        if (!el || !w) continue
        const [x, y] = iso(w[0], w[1], TILE_Z + w[2])
        const [, gy] = iso(w[0], w[1], TILE_Z)
        const tr = `translate(${x.toFixed(1)} ${y.toFixed(1)})`
        if (el.getAttribute('transform') !== tr) {
          el.setAttribute('transform', tr)
          el.querySelector('.tp-shadow')?.setAttribute('transform', `translate(0 ${(gy - y).toFixed(1)})`)
        }
      }
      // máy quay
      const f = where[active]
      let to = { x: VIEW.x, y: VIEW.y, w: VIEW.w }
      if (follow && f) {
        const w = VIEW.w / 1.75
        const h = VIEW.h / 1.75
        const [x, y] = iso(f[0], f[1])
        to = {
          x: Math.min(VIEW.x + VIEW.w - w, Math.max(VIEW.x, x - w / 2)),
          y: Math.min(VIEW.y + VIEW.h - h, Math.max(VIEW.y, y - h * 0.6)),
          w,
        }
      }
      const c = cam.current
      const k = 0.1
      c.x += (to.x - c.x) * k
      c.y += (to.y - c.y) * k
      c.w += (to.w - c.w) * k
      const vb = `${c.x.toFixed(1)} ${c.y.toFixed(1)} ${c.w.toFixed(1)} ${((c.w * VIEW.h) / VIEW.w).toFixed(1)}`
      if (vb !== last) {
        last = vb
        svg.current?.setAttribute('viewBox', vb)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [getNow])

  const ground = useMemo(() => {
    const L: Pt = [0, SIDE], F: Pt = [SIDE, SIDE], R: Pt = [SIDE, 0]
    const e = 0.14
    const face = (a: Pt, b: Pt) => [iso(...a, 0), iso(...b, 0), iso(...b, -SLAB), iso(...a, -SLAB)].map((p) => p.join(',')).join(' ')
    const l: Pt = [L[0] - e, L[1] + e], f: Pt = [F[0] + e, F[1] + e], r: Pt = [R[0] + e, R[1] - e]
    return (
      <g pointerEvents="none">
        <polygon points={quad([[-e, -e], r, f, l], -SLAB - 16)} fill="rgba(20,70,90,.28)" />
        <polygon points={face(l, f)} fill="#B9762F" />
        <polygon points={face(f, r)} fill="#8F5820" />
        <polygon points={quad([[-e, -e], r, f, l])} fill="#D79A4B" stroke="#8F5820" strokeWidth={1.5} />
        <polygon points={quad([[DEEP, DEEP], [SIDE - DEEP, DEEP], [SIDE - DEEP, SIDE - DEEP], [DEEP, SIDE - DEEP]])} fill="#A9D66B" stroke="#6E9A32" strokeWidth={3} />
        <Countryside />
        <Life calm={calm} />
      </g>
    )
  }, [calm])

  const order = useMemo(() => TILES.map((_, i) => i).sort((a, b) => iso(...inTile(a, 0.5, 0.5))[1] - iso(...inTile(b, 0.5, 0.5))[1]), [])

  return (
    <svg ref={svg} className="tp-map" viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`} role="img" aria-label="Bàn cờ Tỉ Phú Xuyên Việt">
      <Sea />
      {ground}
      {TILES.map((_, i) => (
        <TileFace key={i} i={i} owner={s.own[i]} set={s.own[i] >= 0 && fullGroup(s, s.own[i], TILES[i].g)} pick={picks.has(i)} focus={focus === i} onTap={onTap} />
      ))}
      <g pointerEvents="none">
        {order.map((i) => {
          const [ax, ay] = iso(...inTile(i, i === 14 ? 0.32 : i === 7 ? 0.6 : 0.5, i === 7 || i === 14 ? 0.27 : isCorner(i) ? 0.48 : sideOf(i) % 3 === 0 ? 0.56 : 0.46), TILE_Z)
          const [hx, hy] = iso(...inTile(i, 0.5, 0.17), TILE_Z)
          const house = s.own[i] >= 0 && (
            <g transform={`translate(${hx} ${hy}) scale(.82)`}>
              <g key={s.own[i] + '-' + s.lvl[i]} className="tp-rise">
                <House lvl={TILES[i].k === 'land' ? s.lvl[i] : 0} seat={s.own[i]} />
              </g>
            </g>
          )
          const art = (
            <g transform={`translate(${ax} ${ay}) scale(${isCorner(i) ? 1.15 : 0.8})`}>
              <g className={MOTION[i]}>
                <Landmark tile={i} />
              </g>
            </g>
          )
          // vật ở xa vẽ trước
          return (
            <g key={i}>
              {hy < ay ? house : art}
              {hy < ay ? art : house}
            </g>
          )
        })}
        {live.map((p) => (
          <g key={p} ref={(el) => void (refs.current[p] = el)} style={{ ['--c']: SEAT_COLORS[p] } as CSSProperties}>
            <g className="tp-shadow">
              <ellipse rx={15} ry={7} fill="rgba(40,25,5,.3)" />
              {p === active && <ellipse className="tp-ring" rx={20} ry={11} />}
            </g>
            <g key={mood[p] ?? ''} className={mood[p] ? 'tl-' + mood[p] : p === active ? 'tp-bob' : 'tl-idle'}>
              <Token seat={p} />
            </g>
            {emo[p] >= 0 && getNow() < emoAt[p] + 3000 && (
              <text key={emoAt[p]} className="tl-say" y={-56}>
                {EMOTES[emo[p]]}
              </text>
            )}
          </g>
        ))}
        <rect className="tl-shade" x={VIEW.x * 3} y={-1000} width={VIEW.w * 3} height={2600} />
        {fx.map((f) => (
          <FxArt key={f.id} f={f} />
        ))}
      </g>
    </svg>
  )
}
