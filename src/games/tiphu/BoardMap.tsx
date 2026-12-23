// Bàn cờ: ô đất, nhà, quân chạy từng bước, máy quay bám theo quân trên màn hình nhỏ.
// Cố ý ít chi tiết: ô chỉ có tên và giá, giữa bàn để trống cho xúc xắc và thông báo, chỉ thứ đang diễn ra mới chuyển động.
import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { House, Landmark, SEAT_COLORS, Token } from './Art'
import { CH, COLS, CW, MID, ROWS, VIEW, cell, flat, inTile, standAt, stepTile, type Pt } from './geo'
import { EMOTES, JUMP_MS, fullGroup, rentOf, stepMs, type Move, type TPState } from './logic'
import { N, groupTiles, worldOf } from './map'
import './life.css'

const BUYABLE = '#FFF6E0'
const SPECIAL = '#DDE3EA'
const mixDark = (c: string) => `color-mix(in srgb, ${c} 68%, #3a2412)`
const tint = (c: string) => `color-mix(in srgb, ${c} 58%, #fffaf0)`

/** Một ô: đất chưa ai mua cùng một màu, có chủ thì cả ô mang màu chủ. Vùng và giá xây xem ở giấy tờ khi bấm vào ô */
const TileFace = memo(function TileFace({ map, i, owner, rent, pick, focus, mate, set, onTap }: { map: number; i: number; owner: number; rent: number; set: boolean; pick: boolean; focus: boolean; mate: boolean; onTap: (i: number) => void }) {
  const t = worldOf(map).tiles[i]
  const [x, y] = flat(...cell(i))
  const mid = x + CW / 2
  const c = owner >= 0 ? SEAT_COLORS[owner] : t.price ? '#D9BE8C' : '#A9B4C0'
  const box = { x: x + 2, width: CW - 4, rx: 10 }
  return (
    <g className={'tp-tile' + (pick ? ' tp-pick' : '') + (focus ? ' tp-focus' : '') + (mate ? ' tp-mate' : '')} onClick={() => onTap(i)} data-tile={i}>
      <rect {...box} y={y + 6} height={CH - 8} fill={mixDark(c)} />
      <rect {...box} className="tp-top" y={y + 2} height={CH - 11} fill={owner >= 0 ? tint(c) : t.price ? BUYABLE : SPECIAL} stroke={owner >= 0 ? mixDark(c) : c} strokeWidth={owner >= 0 ? 2.4 : 1.2} />
      <text className="tp-name" x={mid} y={y + (t.price ? 70 : 78)} style={{ fontSize: Math.min(17, 148 / t.name.length) }}>
        {t.name}
      </text>
      {t.price > 0 && (
        <text className="tp-price" x={mid} y={y + 86}>
          {owner >= 0 ? `Thuê ${rent}` : t.price}
        </text>
      )}
      {set && (
        <text className="tp-star" x={x + 14} y={y + 20}>
          ★
        </text>
      )}
      {pick && <rect {...box} className="tp-glow" y={y + 2} height={CH - 11} />}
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
  focus: number // ô cần chú ý: đang hỏi mua, đấu giá...
  look: number // ô đang xem giấy tờ, viền nhạt ô cùng vùng
  goal: number // ô quân đang tới hoặc đang đứng ở lượt này
  onTap: (i: number) => void
  /** true: khung hình thu gần và bám theo quân */
  follow: boolean
  narrow: boolean
  active: number
}

/** Nền giữa bàn: một màu êm với một mảng đồi, phố hoặc hành tinh ở mép dưới */
const SCENE = [
  { ground: '#D5E8BD', shade: '#C3DBA6', hills: 'M-373 483V430Q-290 360 -200 425Q-110 330 0 420Q110 360 200 430Q290 380 373 440V483Q373 497 359 497H-359Q-373 497 -373 483Z' },
  { ground: '#E3E0D3', shade: '#D3CFBF', hills: 'M-373 483V440H-320V400H-280V430H-230V370H-185V440H-120V410H-70V450H60V400H110V430H150V350H195V430H250V390H300V440H373V483Q373 497 359 497H-359Q-373 497 -373 483Z' },
  { ground: '#3B3A6B', shade: '#4A4A80', hills: 'M-373 483V470Q0 340 373 470V483Q373 497 359 497H-359Q-373 497 -373 483Z' },
]
const PHONE_RATIO = 0.85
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
  const f = Math.min(total, dt / stepMs(total))
  const i = Math.floor(f)
  const k = f - i
  const a = standAt(stepTile(mv.from, mv.dir, i)), b = standAt(stepTile(mv.from, mv.dir, Math.min(total, i + 1)))
  const e = ease(k)
  return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, Math.sin(Math.PI * k) * 20]
}
function moveMs(mv: Move) {
  const n = mv.dir > 0 ? (mv.to - mv.from + N) % N : (mv.from - mv.to + N) % N
  return mv.dir === 0 ? JUMP_MS : n * stepMs(n)
}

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

const tilePt = (i: number, z = 0): Pt => flat(...standAt(i), z)
const housePt = (i: number): Pt => flat(...inTile(i, 0.72, 0.5))

/** So hai trạng thái liền nhau để biết cần diễn gì trên bàn */
function happenings(p: TPState, s: TPState): { fx: Fx[]; mood: Record<number, 'joy' | 'sad'> } {
  const fx: Fx[] = []
  const mood: Record<number, 'joy' | 'sad'> = {}
  const id = (x: string | number) => s.seq + ':' + x
  s.own.forEach((o, i) => {
    if (o >= 0 && o !== p.own[i]) fx.push({ id: id('b' + i), k: 'burst', at: housePt(i), c: SEAT_COLORS[o] })
    else if (s.lvl[i] !== p.lvl[i] || (o < 0 && p.own[i] >= 0)) fx.push({ id: id('d' + i), k: 'poof', at: housePt(i) })
  })
  const diff = s.order.map((q) => [q, s.cash[q] - p.cash[q]] as const).filter(([, d]) => d !== 0)
  const gain = diff.filter(([, d]) => d > 0)
  const lose = diff.filter(([, d]) => d < 0)
  const head = (q: number): Pt => tilePt(s.pos[q], 26)
  for (const [q, d] of diff) {
    fx.push({ id: id('t' + q), k: 'text', at: [head(q)[0], head(q)[1] - 34], text: (d > 0 ? '+' : '') + d.toLocaleString('vi-VN'), c: d > 0 ? '#1C7A3E' : '#C2321F' })
    if (Math.abs(d) >= 60) mood[q] = d > 0 ? 'joy' : 'sad'
  }
  const coins = (d: number) => Math.min(7, 2 + Math.round(Math.abs(d) / 60))
  // tiền chạy giữa hai người, từ trên trời rơi xuống, hoặc bỏ vào ô đất
  if (gain.length && lose.length)
    for (const [a, da] of lose) for (const [b, db] of gain) fx.push({ id: id(`c${a}-${b}`), k: 'coins', at: head(a), to: head(b), n: coins(Math.min(-da, db)) })
  else {
    for (const [b, d] of gain) fx.push({ id: id('g' + b), k: 'coins', at: [head(b)[0], head(b)[1] - 110], to: head(b), n: coins(d) })
    for (const [a, d] of lose) fx.push({ id: id('l' + a), k: 'coins', at: head(a), to: s.tile >= 0 ? housePt(s.tile) : tilePt(s.pos[a]), n: coins(d) })
  }
  return { fx, mood }
}

export function BoardMap({ s, mv, emo, emoAt, getNow, picks, focus, look, goal, onTap, follow, narrow, active }: Props) {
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

  const data = useRef({ s, mv, follow, narrow, active })
  useEffect(() => {
    data.current = { s, mv, follow, narrow, active }
  })

  useEffect(() => {
    let raf = 0
    let last = ''
    const tick = () => {
      raf = requestAnimationFrame(tick)
      const { s, mv, follow, narrow, active } = data.current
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
        const [x, y] = flat(w[0], w[1], w[2])
        const [, gy] = flat(w[0], w[1])
        const tr = `translate(${x.toFixed(1)} ${y.toFixed(1)})`
        if (el.getAttribute('transform') !== tr) {
          el.setAttribute('transform', tr)
          el.querySelector('.tp-shadow')?.setAttribute('transform', `translate(0 ${(gy - y).toFixed(1)})`)
        }
      }
      // máy quay
      const f = where[active]
      // điện thoại: khung cao hơn bàn cờ, chừa chỗ trên dưới cho nút
      const ratio = Math.max(VIEW.h / VIEW.w, narrow ? PHONE_RATIO : 0)
      let to = { x: VIEW.x, y: VIEW.y - (VIEW.w * ratio - VIEW.h) / 2, w: VIEW.w }
      if (follow && f) {
        const w = VIEW.w / 1.75
        const h = w * ratio
        const [x, y] = flat(f[0], f[1])
        to = {
          x: Math.min(VIEW.x + VIEW.w - w, Math.max(VIEW.x, x - w / 2)),
          y: Math.min(VIEW.y + VIEW.h + 40 - h, Math.max(VIEW.y - 40, y - h * 0.6)),
          w,
        }
      }
      const c = cam.current
      const k = 0.1
      c.x += (to.x - c.x) * k
      c.y += (to.y - c.y) * k
      c.w += (to.w - c.w) * k
      const vb = `${c.x.toFixed(1)} ${c.y.toFixed(1)} ${c.w.toFixed(1)} ${(c.w * ratio).toFixed(1)}`
      if (vb !== last) {
        last = vb
        svg.current?.setAttribute('viewBox', vb)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [getNow])

  const map = s.map
  const ground = useMemo(() => {
    const [x, y] = flat(0, 0)
    const [w, h] = [COLS * CW, ROWS * CH]
    return (
      <g pointerEvents="none">
        <rect x={x - 8} y={y - 8} width={w + 16} height={h + 24} rx={18} fill="#9A7B55" />
        <rect x={x - 8} y={y - 8} width={w + 16} height={h + 14} rx={18} fill="#C9AA7E" />
        <rect x={MID.x + 3} y={MID.y + 3} width={MID.w - 6} height={MID.h - 6} rx={14} fill={SCENE[map].ground} />
        <path d={SCENE[map].hills} fill={SCENE[map].shade} />
      </g>
    )
  }, [map])

  const tiles = worldOf(s.map).tiles
  const busy = new Set(live.map((p) => s.pos[p])) // có quân đứng thì cất hình địa danh cho đỡ chồng nhau
  const mates = look >= 0 ? groupTiles(s.map, tiles[look].g).filter((i) => i !== look) : []
  const order = useMemo(() => Array.from({ length: N }, (_, i) => i).sort((a, b) => cell(a)[1] - cell(b)[1]), [])

  return (
    <svg ref={svg} className="tp-map" viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`} role="img" aria-label="Bàn cờ Tỉ Phú Xuyên Việt">
      {ground}
      {tiles.map((_, i) => (
        <TileFace key={i} map={s.map} i={i} owner={s.own[i]} rent={rentOf(s, i)} set={s.own[i] >= 0 && fullGroup(s, s.own[i], tiles[i].g)} mate={mates.includes(i)} pick={picks.has(i)} focus={focus === i || goal === i} onTap={onTap} />
      ))}
      <g pointerEvents="none">
        {order.map((i) => {
          const mine = s.own[i] >= 0
          const [x, y] = flat(...inTile(i, 0.5, 0.49))
          return (
            <g key={i} transform={`translate(${x} ${y}) scale(${mine ? 0.62 : 0.8})`}>
              {mine ? (
                <g key={s.own[i] + '-' + s.lvl[i]} className="tp-rise">
                  <House lvl={tiles[i].k === 'land' ? s.lvl[i] : 0} seat={s.own[i]} />
                </g>
              ) : (
                !busy.has(i) && <Landmark map={s.map} tile={i} />
              )}
            </g>
          )
        })}
        {live.map((p) => (
          <g key={p} ref={(el) => void (refs.current[p] = el)} style={{ ['--c']: SEAT_COLORS[p] } as CSSProperties}>
            <g className="tp-shadow">
              <ellipse rx={15} ry={7} fill="rgba(40,25,5,.3)" />
              {p === active && <ellipse className="tp-ring" rx={20} ry={11} />}
            </g>
            <g key={mood[p] ?? ''} className={mood[p] ? 'tl-' + mood[p] : p === active ? 'tp-bob' : ''}>
              <g transform={p === active ? 'scale(1.18)' : 'scale(.92)'}>
                <Token seat={p} />
              </g>
            </g>
            {emo[p] >= 0 && getNow() < emoAt[p] + 3000 && (
              <text key={emoAt[p]} className="tl-say" y={-56}>
                {EMOTES[emo[p]]}
              </text>
            )}
          </g>
        ))}
        {fx.map((f) => (
          <FxArt key={f.id} f={f} />
        ))}
      </g>
    </svg>
  )
}
