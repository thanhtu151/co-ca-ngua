// Bàn cờ: ô đất, nhà, quân chạy từng bước, máy quay bám theo quân trên màn hình nhỏ.
// Cố ý ít chi tiết: ô chỉ có tên và giá, giữa bàn để trống cho xúc xắc và thông báo, chỉ thứ đang diễn ra mới chuyển động.
import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { House, Landmark, SEAT_COLORS, Token } from './Art'
import { CH, COLS, CW, MID, ROWS, VIEW, cell, flat, inTile, type Pt } from './geo'
import type { BoardCam } from './camera'
import { EMOTES, fullGroup, rentOf } from './logic'
import { N, groupTiles, worldOf } from './map'
import { placeTokens, useFx, type Fx, type MapProps } from './motion'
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

/** Nền giữa bàn: một màu êm với một mảng đồi, phố hoặc hành tinh ở mép dưới */
const SCENE = [
  { ground: '#D5E8BD', shade: '#C3DBA6', hills: 'M-373 483V430Q-290 360 -200 425Q-110 330 0 420Q110 360 200 430Q290 380 373 440V483Q373 497 359 497H-359Q-373 497 -373 483Z' },
  { ground: '#E3E0D3', shade: '#D3CFBF', hills: 'M-373 483V440H-320V400H-280V430H-230V370H-185V440H-120V410H-70V450H60V400H110V430H150V350H195V430H250V390H300V440H373V483Q373 497 359 497H-359Q-373 497 -373 483Z' },
  { ground: '#3B3A6B', shade: '#4A4A80', hills: 'M-373 483V470Q0 340 373 470V483Q373 497 359 497H-359Q-373 497 -373 483Z' },
]
const PHONE_RATIO = 0.85
const spread = (n: number, r: number) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.283) * r, Math.sin((i / n) * 6.283) * r * 0.65 - 12] as Pt)
const vars = (d: Pt, delay = 0) => ({ ['--dx']: `${d[0].toFixed(1)}px`, ['--dy']: `${d[1].toFixed(1)}px`, animationDelay: `${delay}s` }) as CSSProperties

const FxArt = memo(function FxArt({ f }: { f: Fx }) {
  const at = flat(...f.at)
  const to = f.to && flat(...f.to)
  return (
    <g transform={`translate(${at[0].toFixed(1)} ${at[1].toFixed(1)})`}>
      {f.k === 'coins' && to &&
        Array.from({ length: f.n ?? 6 }, (_, i) => (
          <g key={i} className="tl-coin" style={vars([to[0] - at[0] + ((i * 7) % 13) - 6, to[1] - at[1] + ((i * 5) % 9) - 4], i * 0.07)}>
            <circle r={8} fill="#FFD54A" stroke="#A86F0C" strokeWidth={2} />
            <path d="M0 -4L4 0L0 4L-4 0Z" fill="#F2A81D" />
          </g>
        ))}
      {(f.k === 'burst' || f.k === 'build') &&
        spread(12, 52).map((d, i) => (
          <path key={i} className="tl-spark" style={vars(d)} d="M0 -8L2.4 -2.4L8 0L2.4 2.4L0 8L-2.4 2.4L-8 0L-2.4 -2.4Z" fill={i % 3 === 0 ? '#fff' : i % 3 === 1 ? '#FFD54A' : f.c} stroke="#3a2a14" strokeWidth={0.8} />
        ))}
      {f.k === 'poof' && spread(8, 30).map((d, i) => <circle key={i} className="tl-puff" style={vars(d)} r={9} fill="#EFE3CB" />)}
      {f.k === 'land' && <ellipse className="tl-land" rx={30} ry={17} fill="none" stroke={f.c} strokeWidth={5} />}
      {f.k === 'text' && <text className="tl-text" fill={f.c}>{f.text}</text>}
    </g>
  )
})

export function BoardMap({ s, mv, emo, emoAt, getNow, picks, focus, look, goal, onTap, narrow, active, cam: view }: MapProps & { cam: BoardCam }) {
  const [fx, setFx] = useState<Fx[]>([])
  const [mood, setMood] = useState<Record<number, 'joy' | 'sad'>>({})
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
  useFx(
    s,
    mv,
    getNow,
    (list) => {
      setFx((f) => [...f.slice(-24), ...list])
      later(() => setFx((f) => f.filter((x) => !list.includes(x))), 2300)
    },
    (m) => {
      setMood(m)
      later(() => setMood((x) => (x === m ? {} : x)), 1500)
    },
  )
  const svg = useRef<SVGSVGElement>(null)
  const refs = useRef<Record<number, SVGGElement | null>>({})
  const cam = useRef({ x: VIEW.x, y: VIEW.y, w: VIEW.w })
  const live = s.order.filter((p) => !s.out[p])

  const data = useRef({ s, mv, narrow, active })
  useEffect(() => {
    data.current = { s, mv, narrow, active }
  })

  useEffect(() => {
    let raf = 0
    let last = ''
    const tick = () => {
      raf = requestAnimationFrame(tick)
      const { s, mv, narrow, active } = data.current
      const now = getNow()
      const where = placeTokens(s, mv, now)
      const seats = s.order.filter((p) => !s.out[p])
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
      const v = view.aim(f)
      const w = VIEW.w / v.k
      const h = w * ratio
      const [fx0, fy0] = flat(v.x, v.y)
      const to = v.k === 1 ? { x: VIEW.x, y: VIEW.y - (h - VIEW.h) / 2, w } : { x: fx0 - w / 2, y: fy0 - h / 2, w }
      const px = Math.min(svg.current?.clientWidth || 1, (svg.current?.clientHeight || 1) / ratio)
      view.sees(w / CW / px, w / CH / px, v.k, px, px * ratio)
      const c = cam.current
      const k = view.held ? 0.6 : 0.12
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
  }, [getNow, view])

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
