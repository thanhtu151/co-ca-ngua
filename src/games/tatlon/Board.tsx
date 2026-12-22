// Giao diện "Tạt Lon": canvas chạy bằng requestAnimationFrame; chuột hoặc phím cho máy tính, cần gạt và nút dép cho điện thoại.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { BoardProps } from '../types'
import type { GArena } from '../../net/groom'
import { sfx } from '../../sound'
import { PAD, TOP, VIEW_H, VIEW_W, aimLine, burst, floatText, ground, kid, ping, puff, sandal, tag, tin } from './art'
import { COLORS, DEEP } from './look'
import { SETTLE_MS, matchOf, ranking, winnerOf, type TLAction, type TLState } from './logic'
import { Brain, DASH_WAIT, Pilot, angleOf, predict, type Ctx, type MoveMsg, type NewEv, type Pt } from './sim'
import { BORROW_MS, DOUBLE_MS, HOME, KEEP_MS, LINE, SEATS, SKID, SWITCH_MS, Sim, canPos, dist, handOf, hitAt, shoePos, spawnOf, type Ev, type World } from './world'
import './tatlon.css'

export type TatLonBoardProps = BoardProps<TLState, TLAction> & {
  now: number
  getNow(): number
  driver: boolean // máy này chơi hộ ghế máy, ghế mất kết nối và chốt trận
  absent: number[] // ghế người thật đang mất kết nối
  arena(rid: string): GArena<MoveMsg, NewEv>
  clearArenas(keep: string): void
}

const KEYS: Record<string, [number, number]> = {
  ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowLeft: [-1, 0], KeyW: [0, -1], KeyD: [1, 0], KeyS: [0, 1], KeyA: [-1, 0],
}
const STEP = 50
const ABSENT_MS = 3_000
/** Chỉnh hướng ngắm bằng phím (rad/giây) */
const NUDGE = 1.1
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

/** Mọi thứ đang diễn ra trong trận trên máy này */
interface Live {
  rid: string
  net: GArena<MoveMsg, NewEv>
  sim: Sim
  evs: Ev[]
  moves: Map<number, MoveMsg>
  pilots: Map<number, Pilot>
  brains: Map<number, Brain>
  shown: Map<number, { x: number; y: number; dir: number; walk: number; k: number }>
  heard: Set<string>
  born: number // lúc mở trận trên máy này
  simT: number
  shake: number
  endedAt: number
}

export function TatLonBoard({ state: s, seats, mySeat, now, getNow, driver, absent, onAction, arena, clearArenas }: TatLonBoardProps) {
  const me = s.players.includes(mySeat) ? mySeat : -1
  const playing = s.phase === 'play'
  const el = now - s.t0
  const name = (p: number) => (p === me ? 'Bạn' : seats[p]?.name || `Người chơi ${p + 1}`)

  const live = useRef<Live | null>(null)
  const keys = useRef<string[]>([])
  const pad = useRef<Pt | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const knob = useRef<HTMLElement>(null)
  const dashBar = useRef<HTMLElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const away = useRef(new Map<number, number>()) // ghế mất kết nối từ lúc nào
  const [ready, setReady] = useState('') // trận nào đã mở đường tin
  const names = useRef<string[]>([])

  // giá trị mới nhất cho vòng lặp, để vòng lặp không phải dựng lại mỗi lần React vẽ
  const cur = useRef({ s, me, driver, playing })
  useEffect(() => {
    cur.current = { s, me, driver, playing }
    names.current = seats.map((x) => x?.name || '')
  })
  useEffect(() => {
    for (const p of away.current.keys()) if (!absent.includes(p)) away.current.delete(p)
    for (const p of absent) if (!away.current.has(p)) away.current.set(p, now)
  }, [absent, now])

  // ---- mở đường riêng của trận
  const roster = s.players.join()
  useEffect(() => {
    const m = matchOf(cur.current.s)
    const net = arena(s.rid)
    const t = getNow() - s.t0
    const L: Live = {
      rid: s.rid, net, sim: new Sim(m), evs: [], moves: new Map(), pilots: new Map(), brains: new Map(), shown: new Map(), heard: new Set(),
      born: t, simT: Math.max(0, t), shake: 0, endedAt: 0,
    }
    live.current = L
    const offE = net.onEvents((all) => {
      L.evs = all.filter((e) => e && e.s >= 0 && e.s < SEATS && Number.isFinite(e.t))
      L.sim.setEvents(L.evs)
    })
    const offM = net.onMoves((seat, m) => void L.moves.set(seat, m))
    setReady(s.rid)
    return () => {
      offE()
      offM()
    }
  }, [arena, getNow, s.rid, s.t0, s.dur, s.first, roster])
  useEffect(() => {
    if (driver) clearArenas(s.rid)
  }, [driver, clearArenas, s.rid])

  const where = useCallback((L: Live, w: World, p: number, t: number): Pt => {
    const own = L.pilots.get(p)
    if (own && own.k === w.k) return own.p
    const msg = L.moves.get(p)
    return msg && msg.k === w.k ? predict(msg, Math.min(t, L.sim.m.dur), p === w.keeper) : spawnOf(L.sim.m, w, p)
  }, [])

  const ctxAt = useCallback(
    (L: Live, t: number): Ctx => ({
      match: L.sim.m,
      world: () => L.sim.at(t),
      emit: (e) => L.net.emit({ ...e, t: Math.floor(e.t) }),
      send: (seat, m) => L.net.move(seat, m),
      pos: (p) => where(L, L.sim.at(t), p, t),
    }),
    [where],
  )

  /** Hướng đang giữ trên phím hoặc cần gạt */
  const wish = (): Pt | null => {
    if (pad.current) return pad.current
    let x = 0
    let y = 0
    for (const k of keys.current) {
      x += KEYS[k][0]
      y += KEYS[k][1]
    }
    return x || y ? { x: Math.sign(x), y: Math.sign(y) } : null
  }

  // ---- bước mô phỏng cho các ghế do máy này điều khiển
  const simulate = useCallback(
    (at: number) => {
      const L = live.current
      const { s, me, driver, playing } = cur.current
      if (!L || L.rid !== s.rid || !playing) return
      const end = Math.min(at - s.t0, s.dur)
      let guard = 0
      while (L.simT < end && guard++ < 600) {
        const dt = Math.min(STEP, end - L.simT)
        const t = L.simT + dt
        L.simT = t
        const ctx = ctxAt(L, t)
        for (const p of s.players) {
          const isBot = s.bots.includes(p)
          const gone = (away.current.get(p) ?? Infinity) + ABSENT_MS < at
          // mở lại trang giữa trận: chờ tin cũ của mình về rồi mới chơi tiếp từ chỗ đó
          const back = L.born <= 0 || L.moves.has(p) || t > L.born + 1_500
          if (!(p === me ? back : driver && back && (isBot || gone))) {
            L.pilots.delete(p)
            L.brains.delete(p)
            continue
          }
          let pilot = L.pilots.get(p)
          if (!pilot) L.pilots.set(p, (pilot = new Pilot(p, where(L, ctx.world(), p, t), ctx.world().k)))
          if (p !== me) {
            let b = L.brains.get(p)
            if (!b) L.brains.set(p, (b = new Brain(Math.random)))
            b.step(ctx, pilot, t, dt)
          } else {
            const go = wish()
            // đang ngắm thì phím trái phải chỉnh hướng
            if (pilot.charge >= 0 && go && !pad.current) pilot.aim += (go.x * NUDGE * dt) / 1000
            pilot.step(ctx, t, dt, go)
          }
        }
      }
      if (L.simT < end) L.simT = end
    },
    [ctxAt, where],
  )

  // ---- nút hành động: còn dép và đứng sau vạch thì ngắm ném, không thì vọt
  const press = useCallback((aim?: Pt) => {
    const L = live.current
    const { me, playing } = cur.current
    const pilot = L?.pilots.get(me)
    if (!L || !pilot || !playing) return
    const w = L.sim.at(L.simT)
    if (pilot.hold(w, L.simT, Math.random)) {
      if (aim) pilot.aim = Math.atan2(aim.y - pilot.p.y, aim.x - pilot.p.x)
      sfx.step()
    } else if (pilot.dash(w, L.simT)) sfx.turn()
  }, [])
  const letFly = useCallback(() => {
    const L = live.current
    const pilot = L?.pilots.get(cur.current.me)
    if (L && pilot && cur.current.playing) pilot.release(ctxAt(L, L.simT), L.simT)
  }, [ctxAt])
  const steerAim = (f: (p: Pilot) => number | null) => {
    const pilot = live.current?.pilots.get(me)
    if (!pilot || pilot.charge < 0) return
    const a = f(pilot)
    if (a !== null) pilot.aim = a
  }
  const cancel = useCallback(() => {
    const pilot = live.current?.pilots.get(cur.current.me)
    if (pilot) pilot.charge = -1
  }, [])

  // ---- phím
  useEffect(() => {
    if (me < 0) return
    let fire = ''
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return
      const act = e.code === 'Space' || e.code === 'Enter'
      if (!KEYS[e.code] && !act) return
      // hết trận thì trả phím lại cho trang
      if (!cur.current.playing) return
      e.preventDefault()
      if (e.repeat) return
      if (act) {
        if (fire) return
        fire = e.code
        press()
      } else if (!keys.current.includes(e.code)) keys.current.push(e.code)
    }
    const up = (e: KeyboardEvent) => {
      keys.current = keys.current.filter((k) => k !== e.code)
      if (e.code === fire) {
        fire = ''
        letFly()
      }
    }
    const off = () => {
      keys.current = []
      pad.current = null
      fire = ''
      cancel()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', off)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', off)
    }
  }, [me, press, letFly, cancel])

  // ---- chuột trên sân: rê để ngắm, giữ lấy lực, thả để ném
  const spot = (e: React.PointerEvent): Pt => {
    const r = canvas.current!.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * VIEW_W - PAD, y: ((e.clientY - r.top) / r.height) * VIEW_H - TOP }
  }

  // ---- cần gạt và nút dép trên điện thoại
  const steer = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - r.left - r.width / 2
    const y = e.clientY - r.top - r.height / 2
    const len = Math.hypot(x, y)
    const k = Math.min(1, (r.width * 0.28) / (len || 1))
    if (knob.current) knob.current.style.transform = `translate(${x * k}px, ${y * k}px)`
    pad.current = len < 12 ? null : { x: x / len, y: y / len }
  }
  const letGo = () => {
    pad.current = null
    if (knob.current) knob.current.style.transform = ''
  }
  const from = useRef<Pt>({ x: 0, y: 0 })

  // ---- vào giờ chơi: rời ô chat để phím không gõ vào đó, cuộn cho thấy cả sân
  const started = playing && el >= 0
  useEffect(() => {
    if (!playing) return
    root.current?.scrollIntoView({ block: 'nearest' })
    if (me >= 0 && typing(document.activeElement)) (document.activeElement as HTMLElement).blur()
  }, [playing, s.rid, me])
  useEffect(() => {
    if (!started) return
    sfx.turn()
    if (me >= 0 && typing(document.activeElement)) (document.activeElement as HTMLElement).blur()
  }, [started, me])
  const count = playing && el < 0 ? Math.ceil(-el / 1000) : 0
  useEffect(() => {
    if (count > 0 && count <= 3) sfx.step()
  }, [count])
  useEffect(() => {
    if (s.phase === 'over') sfx.win()
  }, [s.phase])

  // ---- vẽ
  useEffect(() => {
    let raf = 0
    let prev = performance.now()
    let base: { px: number; c: HTMLCanvasElement } | null = null
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const frame = (pt: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.1, (pt - prev) / 1000)
      prev = pt
      const at = getNow()
      simulate(at)
      const cv = canvas.current
      const L = live.current
      const { s, me, playing } = cur.current
      if (!cv || !L || L.rid !== s.rid) return
      const px = Math.round(cv.clientWidth * Math.min(2, window.devicePixelRatio || 1))
      if (!px) return
      const u = px / VIEW_W
      if (cv.width !== px) {
        cv.width = px
        cv.height = Math.round(u * VIEW_H)
      }
      if (base?.px !== px) {
        const c = document.createElement('canvas')
        c.width = px
        c.height = Math.round(u * VIEW_H)
        const bg = c.getContext('2d')!
        bg.scale(u, u)
        ground(bg)
        base = { px, c }
      }
      const t = at - s.t0
      const w = L.sim.at(t)
      const g = cv.getContext('2d')!
      // tiếng: mỗi việc kêu một lần, kể cả khi tin tới trễ
      for (const f of w.fx) {
        if (L.heard.has(f.id) || f.t > t) continue
        L.heard.add(f.id)
        if (t - f.t > 1_200) continue
        if (f.type === 'hit') {
          L.shake = 1
          sfx.clank()
        } else if (f.type === 'kick') sfx.clank(0.5)
        else if (f.type === 'tag') sfx.kick()
        else if (f.type === 'throw') sfx.whoosh()
        else if (f.type === 'time') sfx.turn()
        else if (f.type === 'back' && f.s === me) sfx.home()
        else if (f.type === 'up') sfx.plop()
        else if ((f.type === 'pick' || f.type === 'borrow') && f.s === me) sfx.step()
      }
      L.shake = Math.max(0, L.shake - dt * 4)
      const sh = calm ? 0 : L.shake * 0.07

      g.setTransform(1, 0, 0, 1, 0, 0)
      g.drawImage(base.c, 0, 0)
      g.setTransform(u, 0, 0, u, (PAD + Math.sin(pt / 17) * sh) * u, (TOP + Math.cos(pt / 13) * sh) * u)
      const put = (x: number, y: number, fn: () => void) => {
        g.save()
        g.translate(x, y)
        fn()
        g.restore()
      }
      const c = w.can
      const cp = canPos(c, t)
      const mine = me >= 0 && me !== w.keeper
      // vạch phát sáng: xanh là lon đang đổ, lên được; đỏ là đang ở ngoài mà lon đã dựng
      const pilot = L.pilots.get(me)
      const risky = mine && !!pilot && pilot.p.y < LINE && c.up
      if (playing && t >= w.start && (risky || (mine && !c.up))) {
        g.globalAlpha = 0.55 + Math.sin(pt / 130) * 0.25
        g.fillStyle = risky ? '#f2475a' : '#3fbf5c'
        g.fillRect(-PAD, LINE - 0.08, VIEW_W, 0.16)
        g.globalAlpha = 1
      }

      // vật xếp theo chiều sâu để thứ phía trước che thứ phía sau
      const items: { y: number; fn: () => void }[] = []
      for (const p of s.players)
        w.shoes[p].forEach((h, i) => {
          if (!h.out || t < h.t0) return
          const q = shoePos(h, t)
          items.push({
            y: q.flying ? q.y + 0.3 : q.y - 0.4,
            fn: () => {
              put(q.x, q.y, () => {
                g.beginPath()
                g.ellipse(0, 0.08, 0.2, 0.1, 0, 0, Math.PI * 2)
                g.fillStyle = 'rgba(58,36,18,.25)'
                g.fill()
                if (p === me && !q.flying) ping(g, pt, COLORS[p])
              })
              put(q.x, q.y - q.z, () => {
                g.rotate(q.flying ? (Math.min(t, h.t2) - h.t0) / 60 : (h.t2 - h.t0) / 60 + i)
                g.scale(0.95, 0.95)
                sandal(g, COLORS[p], DEEP[p])
              })
            },
          })
        })
      if (c.holder < 0)
        items.push({
          y: cp.y,
          fn: () => {
            put(cp.x, cp.y, () => {
              g.beginPath()
              g.ellipse(0, 0, 0.27, 0.11, 0, 0, Math.PI * 2)
              g.fillStyle = 'rgba(58,36,18,.28)'
              g.fill()
              if (!c.up && !cp.flying && me === w.keeper) ping(g, pt, '#fff')
            })
            put(cp.x, cp.y - cp.z, () => tin(g, c.up ? 0 : cp.flying ? (t - c.t0) / 55 : Math.PI / 2))
          },
        })
      const win = s.phase === 'over' ? winnerOf(s) : -2
      for (const p of s.players) {
        const goal = where(L, w, p, t)
        const own = L.pilots.get(p)
        const msg = L.moves.get(p)
        let v = L.shown.get(p)
        if (!v || v.k !== w.k) L.shown.set(p, (v = { ...goal, dir: p === w.keeper ? Math.PI / 2 : -Math.PI / 2, walk: 0, k: w.k }))
        const a = own ? own.a : msg && msg.k === w.k ? msg.a : -1
        const charging = own ? own.charge >= 0 : !!msg && msg.k === w.k && msg.c === 1
        const far = dist(goal.x, goal.y, v.x, v.y)
        const k = own || far > 3 ? 1 : 1 - Math.exp(-dt * 16)
        v.x += (goal.x - v.x) * k
        v.y += (goal.y - v.y) * k
        const moving = a >= 0 && playing && t < s.dur
        if (moving) v.dir = angleOf(a)
        else if (charging) v.dir = own ? own.aim : -Math.PI / 2
        v.walk = moving ? v.walk + dt * 13 : 0
        const dash = own ? L.simT < own.dashUntil : !!msg && moving && msg.v > 7
        const holds = c.holder === p
        const pose = {
          dir: win === p ? Math.PI / 2 : v.dir, walk: v.walk, shoes: p === w.keeper ? 2 : handOf(w, p), aim: charging, tin: holds && dist(v.x, v.y, HOME.x, HOME.y) > 0.7,
          bend: holds && dist(v.x, v.y, HOME.x, HOME.y) <= 0.7, keeper: p === w.keeper, happy: win === p, dash,
        }
        const { x, y, dir } = v
        items.push({
          y: y + 0.02,
          fn: () =>
            put(x, y, () => {
              if (dash && !calm) for (let i = 1; i < 4; i++) {
                g.globalAlpha = 0.5 - i * 0.12
                g.beginPath()
                g.ellipse(-Math.cos(dir) * i * 0.35, -Math.sin(dir) * i * 0.35 - 0.1, 0.16, 0.1, 0, 0, Math.PI * 2)
                g.fillStyle = '#fff6e2'
                g.fill()
                g.globalAlpha = 1
              }
              if (p === me) {
                g.beginPath()
                g.ellipse(0, 0.02, 0.44, 0.19, 0, 0, Math.PI * 2)
                g.strokeStyle = '#fff'
                g.lineWidth = 0.07
                g.stroke()
              }
              kid(g, p, pose, pt)
              if (pose.bend) put(0, 0.12, () => tin(g, Math.PI / 5))
            }),
        })
        const label = p === w.keeper ? (p === me ? 'Bạn canh lon' : 'Canh lon') : p === me ? 'Bạn' : (names.current[p] || '').slice(0, 9)
        items.push({ y: y + 40 + (p === me ? 1 : 0), fn: () => put(x, y, () => tag(g, label, COLORS[p], p === me ? pt : 0)) })
      }
      items.sort((a, b) => a.y - b.y).forEach((i) => i.fn())

      if (pilot && pilot.charge >= 0) {
        const m = pilot.mark(L.simT)
        aimLine(g, pilot.p.x, pilot.p.y - 0.2, m.ang, m.far, SKID, c.up && !!hitAt(pilot.p.x, pilot.p.y, m.u, m.v))
      }
      for (const f of w.fx) {
        const age = t - f.t
        if (age < 0 || age > 1_100) continue
        put(f.x, f.y, () => {
          if (f.type === 'hit' && age < 500) burst(g, age / 500)
          if ((f.type === 'kick' || f.type === 'up' || f.type === 'tag') && age < 400) puff(g, age / 400)
          const text = f.type === 'hit' ? `KENG! +${f.pts}` : f.type === 'tag' ? `BẮT! +${f.pts}` : f.type === 'back' ? `+${f.pts}` : f.type === 'borrow' ? 'Mượn dép' : ''
          if (text) floatText(g, text, COLORS[f.s], age / 1_100)
        })
      }
      if (dashBar.current) dashBar.current.style.transform = `scaleX(${pilot ? Math.min(1, Math.max(0, 1 - (pilot.dashReady - L.simT) / DASH_WAIT)) : 1})`
    }
    raf = requestAnimationFrame(frame)
    // thẻ bị ẩn thì requestAnimationFrame dừng, nhân vật vẫn phải chịu luật chơi
    const iv = setInterval(() => document.hidden && simulate(getNow()), 250)
    return () => {
      cancelAnimationFrame(raf)
      clearInterval(iv)
    }
  }, [getNow, simulate, where])

  // ---- chốt trận: máy điều khiển làm ngay, máy khác dự phòng
  useEffect(() => {
    const L = live.current
    if (!L || L.rid !== s.rid || !playing || (me < 0 && !driver)) return
    if (el < s.dur + SETTLE_MS + (driver ? 0 : 4_000) || now < L.endedAt + 1_500) return
    L.endedAt = now
    const w = L.sim.at(s.dur)
    onAction({ t: 'end', rid: s.rid, now, score: w.score, hits: w.hits, tags: w.tags })
  }, [now, el, s, me, playing, driver, onAction])

  // móc cho kiểm thử tự động
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>
    w.__ccnLon = () => {
      const L = live.current
      if (!L) return null
      const t = getNow() - s.t0
      const world = L.sim.at(t)
      return { t, rid: L.rid, evs: L.evs, world, pos: Object.fromEntries(s.players.map((p) => [p, where(L, world, p, t)])) }
    }
    return () => void delete w.__ccnLon
  }, [getNow, s, where])

  // ---- chữ. React vẽ lại 4 lần mỗi giây theo now nên đọc thẳng sân lúc này
  const blank = useMemo(() => new Sim({ players: roster.split(',').map(Number), first: s.first, dur: s.dur }).at(-1), [roster, s.first, s.dur])
  // eslint-disable-next-line react-hooks/refs
  const L = ready === s.rid ? live.current : null
  const w = L ? L.sim.at(Math.min(el, s.dur)) : blank
  const score = playing ? w.score : s.score
  const myPos = L && me >= 0 ? where(L, w, me, el) : null
  const keeping = me === w.keeper
  const hands = me >= 0 ? handOf(w, me) : 0
  const canThrow = me >= 0 && !keeping && hands > 0 && !!myPos && myPos.y >= LINE
  const pause = w.start - el
  const left = Math.max(0, Math.ceil((s.dur - Math.max(0, el)) / 1000))
  const win = s.phase === 'over' ? winnerOf(s) : -1
  const board = ranking({ players: s.players, score, hits: s.hits, tags: s.tags })

  let title = ''
  if (count > 0) title = count > 3 ? `${name(w.keeper)} canh lon trước!` : String(count)
  else if (s.phase === 'over') title = win < 0 ? 'Hoà điểm nhau!' : `🏆 ${name(win)} thắng!`
  else if (left === 0) title = 'Hết giờ!'
  else if (w.k > 0 && pause > 0) title = w.why === 'tag' ? `${name(w.prev)} bắt được ${w.keeper === me ? 'bạn' : name(w.keeper)}!` : `Đổi người: ${w.keeper === me ? 'bạn' : name(w.keeper)} canh lon!`
  else if (el < 900) title = 'TẠT!'
  else if (left <= DOUBLE_MS / 1000 && left > DOUBLE_MS / 1000 - 2) title = '30 giây cuối, nhân đôi điểm!'

  let hint = 'Bạn đang xem trận này.'
  if (me >= 0) {
    const loose = w.shoes[me].some((h) => h.out)
    if (s.phase === 'over') hint = win === me ? 'Tay ném số một xóm là đây!' : 'Tiếc quá, ván sau gỡ nhé!'
    else if (el < 0 || pause > 0) hint = keeping ? 'Bạn canh lon: ai vượt vạch lúc lon đang dựng thì chạy tới bắt.' : 'Đứng sau vạch, ném dép cho lon đổ rồi chạy lên nhặt dép.'
    else if (keeping) hint = w.can.up ? 'Lon đang dựng: đuổi bắt ai vượt vạch!' : w.can.holder === me ? 'Đem lon về vòng phấn, đứng yên một chút để dựng.' : 'Lon đổ rồi! Chạy tới nhặt lon.'
    else if (w.loot[me]) hint = `Đang cầm ${w.loot[me]} chiếc dép: chạy về sau vạch để ghi điểm!`
    else if (myPos && myPos.y < LINE) hint = w.can.up ? 'Lon dựng rồi, coi chừng bị bắt!' : 'Lon đang đổ, nhặt dép nhanh lên!'
    else if (!w.can.up && loose) hint = 'Lon đổ rồi, chạy lên nhặt dép!'
    else if (hands) hint = 'Giữ để lấy lực, thả tay lúc dấu ✕ xanh ở ngay lon.'
    else hint = `Hết dép: lén chạy lên nhặt, hoặc chờ ${Math.max(0, Math.ceil((w.emptyAt[me] + BORROW_MS - el) / 1000))} giây để mượn một chiếc.`
  }

  return (
    <div className="tl" ref={root}>
      <div className="tl-top" style={{ '--n': s.players.length, '--m': s.players.length > 4 ? 3 : s.players.length } as CSSProperties}>
        {s.players.map((p) => (
          <div key={p} className={`tl-who ${p === w.keeper && playing ? 'tl-keeper' : ''}`} style={{ '--tc': COLORS[p] } as CSSProperties}>
            <Face seat={p} />
            <div>
              <b>{name(p)}</b>
              <span className="tl-sub">{p === w.keeper ? 'Canh lon' : <span aria-label={`Còn ${handOf(w, p)} chiếc dép`}>{[0, 1].map((i) => <Slipper key={i} seat={p} on={i < handOf(w, p)} />)}</span>}</span>
            </div>
            <strong key={score[p]}>{score[p]}</strong>
          </div>
        ))}
      </div>

      <div className="tl-field">
        <canvas
          ref={canvas}
          role="img"
          aria-label="Sân tạt lon"
          style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}`, '--ar': VIEW_W / VIEW_H } as CSSProperties}
          onPointerDown={(e) => {
            if (e.pointerType !== 'mouse' || e.button !== 0 || me < 0 || !playing) return
            e.preventDefault()
            if (typing(document.activeElement)) (document.activeElement as HTMLElement).blur()
            e.currentTarget.setPointerCapture(e.pointerId)
            press(spot(e))
          }}
          onPointerMove={(e) => {
            if (e.pointerType !== 'mouse' || !e.currentTarget.hasPointerCapture(e.pointerId)) return
            const q = spot(e)
            steerAim((p) => Math.atan2(q.y - p.p.y, q.x - p.p.x))
          }}
          onPointerUp={(e) => e.pointerType === 'mouse' && letFly()}
          onPointerCancel={cancel}
        />
        {started && (
          <div className={`tl-clock ${left <= 30 ? 'tl-warn' : ''}`} role="timer">
            {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
            {left <= 30 && left > 0 && <small> x2</small>}
          </div>
        )}
        {started && pause <= 0 && left > 0 && (
          <div className="tl-keep" title="Hết thanh này thì đổi người canh lon">
            <i style={{ width: `${Math.max(0, 1 - (el - w.start) / KEEP_MS) * 100}%`, background: COLORS[w.keeper] }} />
          </div>
        )}
        {title && (
          <div key={title} className={`tl-title ${count > 0 && count <= 3 ? 'tl-count' : ''}`} role="status">
            {title}
          </div>
        )}
        {w.k > 0 && playing && pause > 0 && pause < SWITCH_MS - 900 && <div className="tl-next">{keeping ? 'Tới bạn canh lon!' : `${name(w.keeper)} canh lon`}</div>}
      </div>

      {s.phase === 'over' ? (
        <div className="tl-final">
          <p>{hint}</p>
          <ol>
            {board.map((p, i) => (
              <li key={p} style={{ '--tc': COLORS[p] } as CSSProperties}>
                <b>{i === 0 ? '🏆' : i + 1}</b>
                <span>{name(p)}</span>
                <em>
                  {s.hits[p]} lần trúng lon · bắt {s.tags[p]} người
                </em>
                <strong>{s.score[p]}</strong>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div className="tl-ctl">
          <p className="tl-hint">{hint}</p>
          {me >= 0 && (
            <>
              <p className="tl-kbd">
                <kbd>←</kbd> <kbd>↑</kbd> <kbd>↓</kbd> <kbd>→</kbd> hoặc <kbd>W A S D</kbd> để chạy. Giữ <b>chuột</b> hoặc <kbd>Phím cách</kbd> để ngắm, thả ra để ném. Không ném được thì nút đó là chạy vọt.
              </p>
              <div className="tl-touch">
                <div
                  className="tl-pad"
                  aria-label="Cần gạt di chuyển"
                  onPointerDown={(e) => {
                    e.preventDefault()
                    e.currentTarget.setPointerCapture(e.pointerId)
                    steer(e)
                  }}
                  onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && steer(e)}
                  onPointerUp={letGo}
                  onPointerCancel={letGo}
                  onLostPointerCapture={letGo}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  <i ref={knob} />
                </div>
                <button
                  type="button"
                  className={`tl-act ${canThrow ? '' : 'tl-dash'}`}
                  style={{ '--tc': COLORS[me] } as CSSProperties}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return
                    e.preventDefault()
                    e.currentTarget.setPointerCapture(e.pointerId)
                    from.current = { x: e.clientX, y: e.clientY }
                    press()
                  }}
                  onPointerMove={(e) => {
                    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
                    const x = e.clientX - from.current.x
                    const y = e.clientY - from.current.y
                    if (Math.hypot(x, y) > 14) steerAim(() => Math.atan2(y, x))
                  }}
                  onPointerUp={letFly}
                  onPointerCancel={cancel}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  {canThrow ? <Slipper seat={me} on big /> : <span aria-hidden>💨</span>}
                  {canThrow ? 'Giữ để ngắm' : 'Chạy vọt'}
                  {!canThrow && (
                    <u aria-hidden>
                      <i ref={dashBar} />
                    </u>
                  )}
                </button>
              </div>
              <p className="tl-tip">Giữ nút dép rồi kéo ngón tay để đổi hướng ném.</p>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** Hình nhỏ vẽ bằng đúng nét vẽ trên sân */
function Stamp({ w, h, draw, id }: { w: number; h: number; draw: (g: CanvasRenderingContext2D) => void; id: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const g = ref.current?.getContext('2d')
    if (!g) return
    g.setTransform(2, 0, 0, 2, 0, 0)
    g.clearRect(0, 0, w, h)
    draw(g)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, h, id])
  return <canvas ref={ref} width={w * 2} height={h * 2} style={{ width: w, height: h }} aria-hidden />
}
function Face({ seat }: { seat: number }) {
  return (
    <Stamp
      w={38}
      h={42}
      id={'f' + seat}
      draw={(g) => {
        g.translate(19, 38)
        g.scale(32, 32)
        kid(g, seat, { dir: Math.PI / 2, walk: 0, shoes: 2, aim: false, tin: false, bend: false, keeper: false }, 700)
      }}
    />
  )
}
function Slipper({ seat, on, big }: { seat: number; on: boolean; big?: boolean }) {
  const k = big ? 3 : 1
  return (
    <Stamp
      w={11 * k}
      h={18 * k}
      id={`s${seat}${on}`}
      draw={(g) => {
        g.globalAlpha = on ? 1 : 0.22
        g.translate(5.5 * k, 8.7 * k)
        g.scale(22 * k, 22 * k)
        sandal(g, COLORS[seat], DEEP[seat])
      }}
    />
  )
}
