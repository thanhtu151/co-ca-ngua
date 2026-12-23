// Giao diện "Năm Mười": canvas chạy bằng requestAnimationFrame, khung hình đi theo người chơi.
// Người tìm chỉ thấy trong tầm mắt; đồ thật và đồ giả đều hiện ra cùng lúc nên nhìn không phân biệt được.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { BoardProps } from '../types'
import type { GArena } from '../../net/groom'
import { sfx } from '../../sound'
import { floatText, kid, puff, tag } from '../tatlon/art'
import { Face, Stamp } from '../tatlon/Stamp'
import { COLORS } from '../tatlon/look'
import { VIEW_H, VIEW_W, aim, bubble, firefly, fog, ground, noiseRing, pointer, say, splat, thing, tick, tree } from './art'
import { SETTLE_MS, matchOf, ranking, winnerOf, type NMAction, type NMState } from './logic'
import { angleOf, dist, type Pt } from '../../lib/motion'
import { H, KINDS, NEAR, SCENES, THINGS, W, makeMap, sees, sight, thingName } from './map'
import { Brain, DASH_WAIT, EARS, EYES, Pilot, isFly, nearest, predict, spawnOf, timeLeft, type Ctx, type MoveMsg, type NewEv } from './sim'
import { COUNT_STEP, GIGGLE_SHOW, MOTES, MOTE_SHOW, PTS, RATTLE_WAIT, SPLAT_MS, TAUNTS, SEATS, Sim, giggleAt, openAt, stageOf, type Ev, type World } from './world'
import './nammuoi.css'

export type NamMuoiBoardProps = BoardProps<NMState, NMAction> & {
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
/** Nền vẽ sẵn không rộng quá chừng này để máy yếu khỏi tốn bộ nhớ */
const BASE_MAX = 2_400
const TENS = ['', 'mười', 'hai mươi', 'ba mươi', 'bốn mươi', 'năm mươi', 'sáu mươi', 'bảy mươi', 'tám mươi', 'chín mươi', 'một trăm']
const COUNT_WORDS = Array.from({ length: 20 }, (_, i) => {
  const n = (i + 1) * 5
  const w = n === 5 ? 'năm' : TENS[Math.floor(n / 10)] + (n % 10 ? ' lăm' : '')
  return w[0].toUpperCase() + w.slice(1)
})
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/** Mọi thứ đang diễn ra trong trận trên máy này */
interface Live {
  rid: string
  net: GArena<MoveMsg, NewEv>
  sim: Sim
  evs: Ev[]
  moves: Map<number, MoveMsg>
  pilots: Map<number, Pilot>
  brains: Map<number, Brain>
  shown: Map<number, { x: number; y: number; dir: number; walk: number; k: number; form: number; turnedAt: number }>
  heard: Set<string>
  born: number // lúc mở trận trên máy này
  simT: number
  endedAt: number
}

export function NamMuoiBoard({ state: s, seats, mySeat, now, getNow, driver, absent, onAction, arena, clearArenas }: NamMuoiBoardProps) {
  const me = s.players.includes(mySeat) ? mySeat : -1
  const playing = s.phase === 'play'
  const el = now - s.t0
  const name = (p: number) => (p === me ? 'Bạn' : seats[p]?.name || `Người chơi ${p + 1}`)

  const live = useRef<Live | null>(null)
  const keys = useRef<string[]>([])
  const pad = useRef<Pt | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const cam = useRef<Pt>({ x: 0, y: 0 })
  const knob = useRef<HTMLElement>(null)
  const dashBar = useRef<HTMLElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const away = useRef(new Map<number, number>()) // ghế mất kết nối từ lúc nào
  const [ready, setReady] = useState('') // trận nào đã mở đường tin
  const [pick, setPick] = useState(0) // dáng tự chọn, 0 = theo món đồ gần nhất
  const [face, setFace] = useState(false) // bảng cảm xúc đang mở trên điện thoại
  const names = useRef<string[]>([])

  // giá trị mới nhất cho vòng lặp, để vòng lặp không phải dựng lại mỗi lần React vẽ
  const cur = useRef({ s, me, driver, playing, pick })
  useEffect(() => {
    cur.current = { s, me, driver, playing, pick }
    names.current = seats.map((x) => x?.name || '')
  })
  useEffect(() => {
    for (const p of away.current.keys()) if (!absent.includes(p)) away.current.delete(p)
    for (const p of absent) if (!away.current.has(p)) away.current.set(p, now)
  }, [absent, now])

  // ---- mở đường riêng của trận
  const roster = s.players.join()
  useEffect(() => {
    const net = arena(s.rid)
    const t = getNow() - s.t0
    const L: Live = {
      rid: s.rid, net, sim: new Sim(matchOf(cur.current.s)), evs: [], moves: new Map(), pilots: new Map(), brains: new Map(), shown: new Map(), heard: new Set(),
      born: t, simT: Math.max(0, t), endedAt: 0,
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
  }, [arena, getNow, s.rid, s.t0, s.rounds, s.first, roster])
  useEffect(() => {
    if (driver) clearArenas(s.rid)
  }, [driver, clearArenas, s.rid])

  const where = useCallback((L: Live, w: World, p: number, t: number): Pt => {
    const own = L.pilots.get(p)
    if (own && own.k === w.k) return own.p
    const msg = L.moves.get(p)
    return msg && msg.k === w.k ? predict(L.sim.map(w.k), msg, Math.min(t, w.over), isFly(w, p)) : spawnOf(L.sim.map(w.k), L.sim.m, w, p)
  }, [])
  /** Dáng đang giả, 0 nếu là người */
  const formOf = useCallback((L: Live, w: World, p: number): number => {
    if (w.status[p] !== 'hide' || p === w.seeker || w.over < Infinity) return 0
    const own = L.pilots.get(p)
    if (own && own.k === w.k) return own.form
    const msg = L.moves.get(p)
    return msg && msg.k === w.k && msg.c <= KINDS ? msg.c : 0
  }, [])

  const ctxAt = useCallback(
    (L: Live, t: number): Ctx => ({
      match: L.sim.m,
      world: () => L.sim.at(t),
      map: (k) => L.sim.map(k),
      emit: (e) => L.net.emit({ ...e, t: Math.floor(e.t) }),
      send: (seat, m) => L.net.move(seat, m),
      pos: (p) => where(L, L.sim.at(t), p, t),
      form: (p) => formOf(L, L.sim.at(t), p),
    }),
    [where, formOf],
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
      const end = at - s.t0
      let guard = 0
      while (L.simT < end && guard++ < 600) {
        const dt = Math.min(STEP, end - L.simT)
        const t = L.simT + dt
        L.simT = t
        const ctx = ctxAt(L, t)
        if (ctx.world().over <= t) break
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
          if (!pilot) L.pilots.set(p, (pilot = new Pilot(p, where(L, ctx.world(), p, t), ctx.world().k, formOf(L, ctx.world(), p))))
          if (p !== me) {
            let b = L.brains.get(p)
            if (!b) L.brains.set(p, (b = new Brain(Math.random)))
            b.step(ctx, pilot, t, dt)
          } else pilot.step(ctx, t, dt, wish())
        }
      }
      L.simT = Math.max(L.simT, end)
    },
    [ctxAt, where, formOf],
  )

  /** Dáng sẽ giả khi bấm nút */
  const formFor = (L: Live, w: World, p: Pt, pick: number) => pick || L.sim.map(w.k).props[nearest(L.sim.map(w.k), p, 4)]?.kind || 1

  // ---- nút hành động: người tìm chỉ mặt, người trốn giả dạng, đom đóm gõ đồ
  const press = useCallback(
    (at?: Pt) => {
      const L = live.current
      const { me, playing, pick } = cur.current
      const pilot = L?.pilots.get(me)
      if (!L || !pilot || !playing) return
      const t = L.simT
      const w = L.sim.at(t)
      if (w.seeker === me) {
        const q = pilot.target(ctxAt(L, t), t, at)
        if (q) pilot.point(ctxAt(L, t), t, q)
      } else if (isFly(w, me)) {
        if (pilot.toss(ctxAt(L, t), t)) sfx.whoosh()
        else if (pilot.rattle(ctxAt(L, t), t)) sfx.step()
      } else if (at) return
      else if (pilot.form) {
        pilot.disguise(L.sim.map(w.k), w, t, 0)
        sfx.plop()
      } else if (w.status[me] === 'seen') {
        if (pilot.dash(w, t)) sfx.turn()
      } else if (pilot.disguise(L.sim.map(w.k), w, t, formFor(L, w, pilot.p, pick))) sfx.plop()
    },
    [ctxAt],
  )
  const dash = useCallback(() => {
    const L = live.current
    const pilot = L?.pilots.get(cur.current.me)
    if (!L || !pilot || !cur.current.playing) return
    // đang giả dạng thì nút này là trêu người tìm
    if (pilot.form) pilot.taunt(ctxAt(L, L.simT), L.simT)
    else if (pilot.dash(L.sim.at(L.simT), L.simT)) sfx.turn()
  }, [ctxAt])
  const mote = (i: number) => {
    const L = live.current
    L?.pilots.get(me)?.mote(ctxAt(L, L.simT), L.simT, i)
    setFace(false)
  }
  const choose = useCallback((form: number) => {
    setPick(form)
    const L = live.current
    const pilot = L?.pilots.get(cur.current.me)
    // đang giả dạng thì đổi luôn sang dáng mới
    if (L && pilot?.form && pilot.disguise(L.sim.map(pilot.k), L.sim.at(L.simT), L.simT, form)) sfx.plop()
  }, [])

  // ---- phím
  useEffect(() => {
    if (me < 0) return
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return
      const act = e.code === 'Space' || e.code === 'Enter'
      const fast = e.code === 'ShiftLeft' || e.code === 'ShiftRight'
      const num = /^(Digit|Numpad)[1-9]$/.test(e.code) ? Number(e.code.slice(-1)) : 0
      if (!KEYS[e.code] && !act && !fast && !(num && num <= KINDS)) return
      // hết trận thì trả phím lại cho trang
      if (!cur.current.playing) return
      e.preventDefault()
      if (e.repeat) return
      if (act) press()
      else if (fast) dash()
      else if (num) choose(num)
      else if (!keys.current.includes(e.code)) keys.current.push(e.code)
    }
    const up = (e: KeyboardEvent) => {
      keys.current = keys.current.filter((k) => k !== e.code)
    }
    const off = () => {
      keys.current = []
      pad.current = null
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', off)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', off)
    }
  }, [me, press, dash, choose])

  // ---- cần gạt trên điện thoại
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

  // ---- vào giờ chơi: rời ô chat để phím không gõ vào đó, cuộn cho thấy cả sân
  const started = playing && el >= 0
  useEffect(() => {
    if (!playing) return
    root.current?.scrollIntoView({ block: 'nearest' })
    if (me >= 0 && typing(document.activeElement)) (document.activeElement as HTMLElement).blur()
  }, [playing, s.rid, me, started])
  useEffect(() => {
    if (s.phase === 'over') sfx.win()
  }, [s.phase])

  // ---- vẽ
  useEffect(() => {
    let raf = 0
    let prev = performance.now()
    let base: { px: number; k: number; rid: string; c: HTMLCanvasElement; u: number } | null = null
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
      const t = at - s.t0
      const w = L.sim.at(t)
      const map = L.sim.map(w.k)
      const POST = map.post
      const stage = stageOf(w, t)
      if (base?.px !== px || base.k !== w.k || base.rid !== s.rid) {
        const c = base?.c ?? document.createElement('canvas')
        const bu = Math.min(u, BASE_MAX / W)
        c.width = Math.round(bu * W)
        c.height = Math.round(bu * H)
        const bg = c.getContext('2d')!
        bg.scale(bu, bu)
        ground(bg, map)
        base = { px, k: w.k, rid: s.rid, c, u: bu }
      }
      const seeking = me >= 0 && me === w.seeker && playing
      const mine = where(L, w, me >= 0 ? me : w.seeker, t)
      const eyes = seeking && stage === 'seek' ? mine : null
      const vis = (p: Pt) => !eyes || sees(map, eyes, p, EYES)
      const ears = me >= 0 ? mine : where(L, w, w.seeker, t)

      // tiếng: mỗi việc kêu một lần, kể cả khi tin tới trễ
      const once = (id: string, from: number, fn: () => void, late = 1_200) => {
        if (from > t || L.heard.has(id)) return
        L.heard.add(id)
        if (t - from <= late) fn()
      }
      for (const f of w.fx)
        once(f.id, f.t, () => {
          if (f.type === 'spot') sfx.kick()
          else if (f.type === 'wrong') sfx.clank(0.5)
          else if (f.type === 'safe') sfx.home()
          else if (f.type === 'caught') sfx.splash()
          else if (f.type === 'saved') sfx.turn()
          else if (f.type === 'tomato') sfx.splash()
          else if (f.type === 'mote') sfx.plop()
          else if (f.type === 'taunt' && dist(where(L, w, f.s, t), ears) < EARS) sfx.giggle(1.5)
          else if (f.type === 'rattle' && dist(map.props[f.i] ?? map.post, ears) < EARS) sfx.giggle(0.8)
        })
      if (stage === 'count') {
        const n = Math.floor((t - w.start) / COUNT_STEP)
        once(`c${w.k}-${n}`, w.start + n * COUNT_STEP, () => sfx.step(), COUNT_STEP)
      } else if (stage === 'seek') once('open' + w.k, openAt(w), () => sfx.turn())

      // ---- khung hình theo người
      const goal = { x: clamp(mine.x - VIEW_W / 2, 0, W - VIEW_W), y: clamp(mine.y - 0.4 - VIEW_H / 2, 0, H - VIEW_H) }
      const jump = dist(goal, cam.current) > 5
      const ease = jump ? 1 : 1 - Math.exp(-dt * 9)
      cam.current = { x: cam.current.x + (goal.x - cam.current.x) * ease, y: cam.current.y + (goal.y - cam.current.y) * ease }
      const { x: cx, y: cy } = cam.current
      const g = cv.getContext('2d')!
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.drawImage(base.c, cx * base.u, cy * base.u, VIEW_W * base.u, VIEW_H * base.u, 0, 0, cv.width, cv.height)
      g.setTransform(u, 0, 0, u, -cx * u, -cy * u)
      const put = (x: number, y: number, fn: () => void) => {
        g.save()
        g.translate(x, y)
        fn()
        g.restore()
      }
      const near = (p: Pt) => p.x > cx - 1.5 && p.x < cx + VIEW_W + 1.5 && p.y > cy - 1 && p.y < cy + VIEW_H + 2
      const shake = (age: number) => (age >= 0 && age < GIGGLE_SHOW ? Math.sin(age / 42) * 0.13 * (1 - age / GIGGLE_SHOW) : 0)
      const rings: { p: Pt; age: number; color: string }[] = []

      // người trốn thấy được vùng người tìm đang nhìn
      const sk = where(L, w, w.seeker, t)
      if (!seeking && stage === 'seek' && playing) {
        g.beginPath()
        for (const q of sight(map, sk, EYES)) g.lineTo(q.x, q.y)
        g.closePath()
        g.fillStyle = 'rgba(255,240,120,.2)'
        g.fill()
        g.strokeStyle = 'rgba(226,72,61,.55)'
        g.lineWidth = 0.06
        g.setLineDash([0.25, 0.2])
        g.stroke()
        g.setLineDash([])
      }
      // vòng sát gốc cây: vào đây thì không giả dạng được
      if (me >= 0 && !seeking && stage !== 'break' && w.status[me] === 'hide' && dist(mine, POST) < NEAR + 1.5) {
        g.setLineDash([0.18, 0.22])
        g.beginPath()
        g.arc(POST.x, POST.y, NEAR, 0, Math.PI * 2)
        g.strokeStyle = 'rgba(255,255,255,.75)'
        g.lineWidth = 0.05
        g.stroke()
        g.setLineDash([])
      }

      // vật xếp theo chiều sâu để thứ phía trước che thứ phía sau
      const items: { y: number; fn: () => void }[] = []
      const target = seeking ? L.pilots.get(me)?.target(ctxAt(L, t), t) : null
      if (!seeking || stage === 'seek' || stage === 'over')
        map.props.forEach((q, i) => {
          if (!near(q)) return
          const r = w.fx.findLast((f) => f.type === 'rattle' && f.i === i && f.k === w.k)
          const age = r ? t - r.t : Infinity
          if (!vis(q)) {
            if (eyes && age >= 0 && age < GIGGLE_SHOW && dist(q, eyes) < EARS) rings.push({ p: q, age, color: '#ffe58a' })
            return
          }
          items.push({
            y: q.y,
            fn: () =>
              put(q.x, q.y, () => {
                if (target?.i === i) aim(g, pt)
                thing(g, map.kinds[q.kind - 1], i, calm ? shake(age) * 0.5 : shake(age))
                if (w.checked.includes(i)) tick(g)
              }),
          })
        })
      const latest = (type: string, p: number) => w.fx.findLast((f) => f.type === type && f.s === p && f.k === w.k && f.t <= t)
      const win = s.phase === 'over' ? winnerOf(s) : -2
      for (const p of s.players) {
        const goal = where(L, w, p, t)
        const own = L.pilots.get(p)
        const msg = L.moves.get(p)
        const fly = isFly(w, p) && stage === 'seek'
        const form = formOf(L, w, p)
        let v = L.shown.get(p)
        if (!v || v.k !== w.k) L.shown.set(p, (v = { ...goal, dir: Math.PI / 2, walk: 0, k: w.k, form: 0, turnedAt: -Infinity }))
        if (v.form !== form) {
          v.form = form
          v.turnedAt = t
        }
        const a = stage === 'break' || stage === 'over' ? -1 : own ? own.a : msg && msg.k === w.k ? msg.a : -1
        const far = dist(goal, v)
        const k = own || far > 3 ? 1 : 1 - Math.exp(-dt * 16)
        v.x += (goal.x - v.x) * k
        v.y += (goal.y - v.y) * k
        const moving = a >= 0 && playing
        if (moving) v.dir = angleOf(a)
        v.walk = moving ? v.walk + dt * 13 : 0
        const { x, y, dir, turnedAt } = v
        const friend = !seeking && p !== me
        const m = latest('mote', p)
        // cảm xúc của người đang trốn: người tìm chỉ thấy ở hàng tên phía trên, không thấy chỗ nấp
        if (m && t - m.t < MOTE_SHOW && near(v) && (!seeking || p === me || (w.status[p] === 'seen' && vis(goal))))
          items.push({ y: y + 60, fn: () => put(x, y, () => bubble(g, MOTES[m.i], (t - m.t) / MOTE_SHOW, fly ? -1.5 : form ? -1.35 : -2.05)) })
        // đom đóm: người tìm không được thấy, kẻo lộ chỗ
        if (fly) {
          if (!seeking && near(v))
            items.push({ y: y + 0.5, fn: () => put(x, y, () => (firefly(g, pt + p * 300, COLORS[p]), p === me && say(g, 'Bạn', -1.35, '#fff', COLORS[p]))) })
          continue
        }
        const tease = latest('taunt', p)
        const teased = form && tease ? t - tease.t : Infinity
        const laugh = form && stage === 'seek' ? Math.min(teased, t - giggleAt(w, p, t)) : Infinity
        if (laugh < GIGGLE_SHOW && laugh !== teased && dist(goal, ears) < EARS) once(`g${w.k}-${p}-${Math.round(t - laugh)}`, t - laugh, () => sfx.giggle(0.8))
        if (p !== me && !vis(goal)) {
          if (eyes && dist(goal, eyes) < EARS) {
            if (laugh < GIGGLE_SHOW) rings.push({ p: goal, age: laugh, color: laugh === teased ? '#ff9ed0' : '#ffe58a' })
            else if (!form && moving) rings.push({ p: { x: goal.x, y: goal.y - 0.1 }, age: ((t + p * 170) % 600) * 1.8, color: '#fff' })
          }
          continue
        }
        if (!near(v)) continue
        const popped = t - turnedAt
        if (form) {
          items.push({
            y,
            fn: () =>
              put(x, y, () => {
                if (target?.u === p) aim(g, pt)
                thing(g, map.kinds[form - 1], p, shake(laugh) + (moving ? Math.sin(pt / 70) * 0.07 : 0))
                if (popped >= 0 && popped < 350) puff(g, popped / 350)
              }),
          })
        } else {
          const hiding = seeking && stage !== 'seek'
          const pose = {
            dir: win === p || (stage === 'break' && playing) ? Math.PI / 2 : p === w.seeker && stage === 'count' ? -Math.PI / 2 : dir, walk: v.walk, shoes: 2, aim: false, tin: false, bend: false,
            keeper: p === w.seeker, happy: win === p, dash: !!own && L.simT < own.dashUntil,
          }
          if (!hiding || p === me)
            items.push({
              y: y + 0.02,
              fn: () =>
                put(x, y, () => {
                  if (target?.u === p) aim(g, pt)
                  kid(g, p, pose, pt)
                  if (w.status[p] === 'seen' && playing) say(g, '!', -1.95 + Math.sin(pt / 90) * 0.06, '#ff5a4d', '#fff')
                  if (p === w.seeker && t < w.stun) say(g, '? ? ?', -1.95, '#ffd23f')
                  if (popped >= 0 && popped < 350) puff(g, popped / 350)
                }),
            })
        }
        const label = p === w.seeker ? (p === me ? 'Bạn tìm' : 'Đi tìm') : p === me ? 'Bạn' : (names.current[p] || '').slice(0, 9)
        const shown = stage === 'break' || p === me || friend || w.status[p] === 'seen' || stage === 'over'
        if (shown && !(eyes && p === me) && !(seeking && p !== me && stage === 'count')) items.push({ y: y + 40 + (p === me ? 1 : 0), fn: () => put(x, y, () => tag(g, label, COLORS[p], p === me ? pt : 0)) })
      }
      // cây ở giữa: mờ đi khi có người đứng khuất sau tán
      const behind = Math.abs(mine.x - POST.x) < 2 && mine.y < POST.y && mine.y > POST.y - 3.8
      if (near(POST) || near({ x: POST.x, y: POST.y - 3 })) items.push({ y: POST.y + 0.1, fn: () => put(POST.x, POST.y, () => tree(g, map.scene, calm ? 0 : pt, behind ? 0.35 : 0.96)) })
      items.sort((a, b) => a.y - b.y).forEach((i) => i.fn())

      if (eyes) {
        fog(g, sight(map, eyes, EYES))
        put(eyes.x, eyes.y, () => tag(g, 'Bạn tìm', COLORS[me], pt))
      }
      for (const r of rings) put(r.p.x, r.p.y - 0.3, () => noiseRing(g, clamp(r.age / GIGGLE_SHOW, 0, 1), r.color))
      for (const f of w.fx) {
        const age = t - f.t
        if (age < 0 || age > 1_300 || f.k !== w.k) continue
        const text = f.type === 'spot' ? 'Thấy rồi!' : f.type === 'wrong' ? 'Nhầm!' : f.type === 'safe' ? `+${PTS.home}` : f.type === 'saved' ? 'Được cứu!' : f.type === 'taunt' && !seeking ? `Ú òa! +${PTS.taunt}` : f.type === 'caught' ? 'Bắt!' : ''
        const spot = f.type === 'spot' || f.type === 'taunt' ? where(L, w, f.s, t) : f.type === 'wrong' ? map.props[f.i] : { x: POST.x + (f.s % 2 ? 0.8 : -0.8), y: POST.y + (f.type === 'saved' ? 0.7 + (f.s % 3) * 0.6 : 0) }
        if (text && spot) put(spot.x, spot.y, () => floatText(g, text, f.type === 'spot' || f.type === 'wrong' ? '#d92f45' : COLORS[f.s], age / 1_300))
      }
      // cà chua: người khác thấy dính trên đầu người tìm, còn người tìm thì bị che màn hình
      const hit = w.fx.findLast((f) => f.type === 'tomato' && f.k === w.k && t >= f.t && t - f.t < SPLAT_MS)
      if (hit && !seeking) put(sk.x, sk.y, () => say(g, '🍅', -1.25))
      else if (hit) put(cx, cy, () => splat(g, (t - hit.t) / SPLAT_MS, hit.s * 17 + 3))
      // mũi tên mép khung: gốc cây, và người tìm nếu ở gần
      if (me >= 0 && playing && stage === 'seek') {
        const edge = (p: Pt, color: string, icon: string) => {
          const x = clamp(p.x, cx + 0.55, cx + VIEW_W - 0.55)
          const y = clamp(p.y, cy + 0.55, cy + VIEW_H - 0.55)
          if (Math.abs(x - p.x) > 0.2 || Math.abs(y - p.y) > 0.2) pointer(g, x, y, Math.atan2(p.y - y, p.x - x), color, icon)
        }
        if (!isFly(w, me)) edge(POST, '#4c9a4a', '🌳')
        if (!seeking && dist(sk, mine) < EARS + 1) edge(sk, '#e2483d', '👀')
      }
      const pilot = L.pilots.get(me)
      if (dashBar.current) dashBar.current.style.transform = `scaleX(${pilot ? clamp(1 - (pilot.dashReady - L.simT) / DASH_WAIT, 0, 1) : 1})`
    }
    raf = requestAnimationFrame(frame)
    // thẻ bị ẩn thì requestAnimationFrame dừng, nhân vật vẫn phải chịu luật chơi
    const iv = setInterval(() => document.hidden && simulate(getNow()), 250)
    return () => {
      cancelAnimationFrame(raf)
      clearInterval(iv)
    }
  }, [getNow, simulate, where, formOf, ctxAt])

  // ---- chốt trận: máy điều khiển làm ngay, máy khác dự phòng
  useEffect(() => {
    const L = live.current
    if (!L || L.rid !== s.rid || !playing || (me < 0 && !driver)) return
    const w = L.sim.at(el)
    if (el < w.over + SETTLE_MS + (driver ? 0 : 4_000) || now < L.endedAt + 1_500) return
    L.endedAt = now
    onAction({ t: 'end', rid: s.rid, now, score: w.score, homes: w.homes, catches: w.catches })
  }, [now, el, s, me, playing, driver, onAction])

  // móc cho kiểm thử tự động
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>
    w.__ccnHide = () => {
      const L = live.current
      if (!L) return null
      const t = getNow() - s.t0
      const world = L.sim.at(t)
      return {
        t, rid: L.rid, evs: L.evs, world, stage: stageOf(world, t), props: L.sim.map(world.k).props,
        pos: Object.fromEntries(s.players.map((p) => [p, where(L, world, p, t)])),
        form: Object.fromEntries(s.players.map((p) => [p, formOf(L, world, p)])),
      }
    }
    return () => void delete w.__ccnHide
  }, [getNow, s, where, formOf])

  // ---- chữ. React vẽ lại 4 lần mỗi giây theo now nên đọc thẳng trận lúc này
  const blank = useMemo(() => new Sim({ players: roster.split(',').map(Number), first: s.first, rounds: s.rounds, seed: s.rid }).at(-1), [roster, s.first, s.rounds, s.rid])
  // eslint-disable-next-line react-hooks/refs
  const L = ready === s.rid ? live.current : null
  const w = L ? L.sim.at(el) : blank
  const stage = stageOf(w, el)
  const map = useMemo(() => makeMap(s.rid, w.k), [s.rid, w.k])
  const score = playing ? w.score : s.score
  const myPos = L && me >= 0 ? where(L, w, me, el) : null
  const seeking = me >= 0 && me === w.seeker
  const flying = me >= 0 && isFly(w, me)
  const form = L && me >= 0 ? formOf(L, w, me) : 0
  const tease = !!L && !!form && !!L.pilots.get(me)?.canTaunt(ctxAt(L, el), el)
  const splatNow = flying && !!L?.pilots.get(me)?.canThrow(ctxAt(L, el), el)
  const prisoners = s.players.filter((p) => w.status[p] === 'caught').length
  const target = seeking && L ? L.pilots.get(me)?.target(ctxAt(L, el), el) : null
  const nextForm = L && myPos ? formFor(L, w, myPos, pick) : pick || 1
  const tooNear = !!myPos && dist(myPos, map.post) <= NEAR
  const left = timeLeft(w, el)
  const win = s.phase === 'over' ? winnerOf(s) : -1
  const board = ranking({ players: s.players, score, homes: s.homes, catches: s.catches })
  const word = stage === 'count' ? COUNT_WORDS[clamp(Math.floor((el - w.start) / COUNT_STEP), 0, 19)] : ''
  const fresh = stage === 'seek' && el - openAt(w) < 1_500
  useEffect(() => setPick(0), [w.k, s.rid])

  let title = ''
  if (s.phase === 'over') title = win < 0 ? 'Hoà điểm nhau!' : `🏆 ${name(win)} thắng!`
  else if (stage === 'over') title = 'Hết trận!'
  else if (stage === 'count') title = seeking ? '' : `${word}…`
  else if (stage === 'seek' && w.fx.some((f) => f.type === 'saved' && f.k === w.k && el - f.t < 2_000)) title = '🎉 Cứu được bạn rồi!'
  else if (fresh) title = 'Mở mắt đi tìm!'

  let hint = 'Bạn đang xem trận này.'
  if (me >= 0) {
    const status = w.status[me]
    if (s.phase === 'over') hint = win === me ? 'Trùm trốn tìm của xóm là đây!' : 'Tiếc quá, ván sau gỡ nhé!'
    else if (stage === 'break') hint = seeking ? 'Tới bạn đi tìm: úp mặt vào gốc cây đếm tới một trăm.' : 'Sắp trốn: chạy ra xa gốc cây rồi giả làm một món đồ.'
    else if (seeking) {
      if (stage === 'count') hint = 'Đang úp mặt đếm, không được nhìn nhé.'
      else if (el < w.stun) hint = 'Nhầm rồi, đồ thật đó! Ngẩn ra một chút.'
      else if (s.players.some((p) => w.status[p] === 'seen')) hint = 'Thấy rồi! Chạy về chạm gốc cây trước họ.'
      else hint = target ? 'Nghi món này? Chỉ mặt thử xem.' : 'Lại gần món đồ khả nghi. Để ý món nào rung, chỗ nào có tiếng cười.'
    } else if (flying) hint = (status === 'safe' ? 'Bạn về gốc an toàn!' : 'Bạn bị bắt rồi.') + ' Giờ làm đom đóm: gõ đồ để lừa, bay sát người tìm thì ném cà chua.'
    else if (status === 'seen') hint = 'Bị thấy rồi! Chạy về chạm gốc cây trước người tìm!'
    else if (form) hint = `Đang giả làm ${thingName(map, form)}. ${stage === 'count' ? 'Đứng yên nhé.' : tease ? `Người tìm ở gần: dám trêu không? Còn ${TAUNTS - w.taunts[me]} lần.` : prisoners ? `Lẻn về gốc để cứu ${prisoners} bạn đang bị bắt!` : 'Người tìm đi xa thì chạy về gốc lấy 3 điểm.'}`
    else if (stage === 'count') hint = tooNear ? 'Chạy ra khỏi vòng quanh gốc cây rồi mới giả dạng được.' : `Đứng cạnh vài món đồ rồi bấm nút để giả làm ${thingName(map, nextForm)}.`
    else hint = 'Chạy về gốc cây, hoặc giả dạng lại nếu người tìm tới gần.'
  }

  const canHide = me >= 0 && !seeking && !flying && w.status[me] === 'hide' && (stage === 'count' || stage === 'seek') && playing
  const act = seeking
    ? { icon: <span aria-hidden>👉</span>, text: 'Chỉ mặt', off: !target }
    : flying
      ? splatNow ? { icon: <span aria-hidden>🍅</span>, text: 'Ném mặt', off: false } : { icon: <span aria-hidden>✨</span>, text: 'Gõ đồ', off: el < w.rattled[me] + RATTLE_WAIT }
      : me >= 0 && w.status[me] === 'seen'
        ? { icon: <span aria-hidden>💨</span>, text: 'Chạy vọt', off: false }
        : form
          ? { icon: <span aria-hidden>🙋</span>, text: 'Hiện hình', off: false }
          : { icon: <ThingIcon art={map.kinds[nextForm - 1]} size={58} />, text: 'Giả dạng', off: !canHide || tooNear }

  const moteOf = (p: number) => {
    const m = playing && w.fx.findLast((f) => f.type === 'mote' && f.s === p && f.k === w.k)
    return m && el - m.t < MOTE_SHOW ? <i key={m.id} className="nm-mote">{MOTES[m.i]}</i> : null
  }

  const statusOf = (p: number) => {
    if (!playing) return ''
    if (p === w.seeker) return 'Đi tìm'
    if (stage === 'break') return 'Sắp trốn'
    return { hide: 'Đang trốn', seen: 'Bị thấy!', safe: 'Về gốc', caught: 'Bị bắt' }[w.status[p]]
  }

  return (
    <div className="nm" ref={root}>
      <div className="nm-top" style={{ '--n': Math.min(4, s.players.length), '--m': s.players.length > 4 ? 4 : s.players.length } as CSSProperties}>
        {s.players.map((p) => (
          <div key={p} className={`nm-who ${p === w.seeker && playing ? 'nm-seeker' : ''} ${playing && stage !== 'break' ? 'nm-' + w.status[p] : ''}`} style={{ '--tc': COLORS[p] } as CSSProperties}>
            <Face seat={p} />
            <div>
              <b>{name(p)}</b>
              <span className="nm-sub">{statusOf(p)}</span>
            </div>
            <strong key={score[p]}>{score[p]}</strong>
            {moteOf(p)}
          </div>
        ))}
      </div>

      <div className="nm-field">
        <canvas
          ref={canvas}
          role="img"
          aria-label="Xóm chơi trốn tìm"
          style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}`, '--ar': VIEW_W / VIEW_H } as CSSProperties}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            press({ x: cam.current.x + ((e.clientX - r.left) / r.width) * VIEW_W, y: cam.current.y + ((e.clientY - r.top) / r.height) * VIEW_H })
          }}
        />
        {seeking && playing && stage === 'count' && (
          <div className="nm-dark" role="status">
            <Peek seat={me} />
            <strong key={word}>{word}…</strong>
            <span>Cả xóm đang trốn</span>
          </div>
        )}
        {playing && (stage === 'seek' || stage === 'count') && (
          <div className={`nm-clock ${stage === 'seek' && left <= 20 ? 'nm-warn' : ''}`} role="timer">
            <small>
              Lượt {w.k + 1}/{s.rounds}
            </small>{' '}
            {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
          </div>
        )}
        {title && (
          <div key={stage === 'count' ? 'count' : title} className={`nm-title ${stage === 'count' || stage === 'seek' ? 'nm-say' : ''}`} role={stage === 'count' ? undefined : 'status'}>
            {title}
          </div>
        )}
        {playing && stage === 'break' && (
          <div className="nm-card" role="status">
            {w.last && (
              <>
                <b>Xong lượt {w.k}</b>
                <ul>
                  {s.players.map((p) => {
                    if (p === w.last!.seeker) return null
                    const st = w.last!.status[p]
                    return (
                      <li key={p} style={{ '--tc': COLORS[p] } as CSSProperties}>
                        <span>{name(p)}</span>
                        <em>{st === 'caught' ? 'bị bắt' : st === 'safe' ? `về gốc +${PTS.home}` : `trốn tới cùng +${PTS.hidden}`}</em>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
            <p>
              {w.k ? 'Lượt tới' : 'Mở màn'}: <b>{seeking ? 'bạn' : name(w.seeker)}</b> đi tìm
            </p>
            <p className="nm-scene">
              {SCENES[map.scene].name}
              <span>
                {map.kinds.map((art) => (
                  <ThingIcon key={art} art={art} size={30} />
                ))}
              </span>
            </p>
          </div>
        )}
        {canHide && (
          <div className="nm-pick" role="group" aria-label="Chọn món đồ để giả làm">
            {map.kinds.map((art, i) => (
              <button key={art} type="button" title={`${THINGS[art]} (phím ${i + 1})`} aria-label={THINGS[art]} aria-pressed={(form || nextForm) === i + 1} onClick={() => choose(i + 1)}>
                <ThingIcon art={art} size={36} />
              </button>
            ))}
          </div>
        )}
      </div>

      {s.phase === 'over' ? (
        <div className="nm-final">
          <p>{hint}</p>
          <ol>
            {board.map((p, i) => (
              <li key={p} style={{ '--tc': COLORS[p] } as CSSProperties}>
                <b>{i + 1}</b>
                <Face seat={p} />
                <span>{name(p)}</span>
                <em>
                  về gốc {s.homes[p]} lần, bắt được {s.catches[p]} người
                </em>
                <strong>{s.score[p]}</strong>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div className="nm-ctl">
          <p className="nm-hint">{hint}</p>
          {me >= 0 && (
            <>
              <p className="nm-kbd">
                <kbd>←</kbd> <kbd>↑</kbd> <kbd>↓</kbd> <kbd>→</kbd> hoặc <kbd>W A S D</kbd> để đi. <kbd>Phím cách</kbd> {seeking ? 'hoặc bấm chuột vào món đồ để chỉ mặt' : flying ? 'để gõ đồ, hoặc ném cà chua khi ở sát người tìm' : 'để giả dạng, hiện hình'}.{' '}
                {!flying && (
                  <>
                    <kbd>Shift</kbd> để {form ? 'trêu người tìm' : 'chạy vọt'}.{' '}
                  </>
                )}
                {canHide && (
                  <>
                    <kbd>1</kbd>–<kbd>5</kbd> chọn món đồ.
                  </>
                )}
              </p>
              <div className={`nm-emotes ${face ? 'nm-on' : ''}`} role="group" aria-label="Thả cảm xúc cho cả phòng">
                {MOTES.map((m, i) => (
                  <button key={m} type="button" aria-label={`Thả ${m}`} onClick={() => mote(i)}>
                    {m}
                  </button>
                ))}
              </div>
              <div className="nm-touch">
                <div
                  className="nm-pad"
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
                <div className="nm-mid">
                <button type="button" className="nm-smile" aria-label="Mở bảng cảm xúc" aria-expanded={face} onClick={() => setFace(!face)}>
                  😀
                </button>
                <button
                  type="button"
                  className={`nm-dash ${tease ? 'nm-hot' : ''}`}
                  aria-label={form ? 'Trêu người tìm' : 'Chạy vọt'}
                  disabled={flying || (!!form && !tease)}
                  onPointerDown={(e) => {
                    e.preventDefault()
                    dash()
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  <span aria-hidden>{form ? '😜' : '💨'}</span>
                  {form ? (
                    'Trêu'
                  ) : (
                    <u aria-hidden>
                      <i ref={dashBar} />
                    </u>
                  )}
                </button>
                </div>
                <button
                  type="button"
                  className="nm-act"
                  aria-disabled={act.off}
                  style={{ '--tc': COLORS[me] } as CSSProperties}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return
                    e.preventDefault()
                    press()
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  {act.icon}
                  {act.text}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function ThingIcon({ art, size }: { art: number; size: number }) {
  return (
    <Stamp
      w={size}
      h={size}
      id={'t' + art}
      draw={(g) => {
        g.translate(size / 2, size * 0.84)
        g.scale(size * 0.7, size * 0.7)
        thing(g, art, 0)
      }}
    />
  )
}
/** Người tìm úp mặt vào gốc cây */
function Peek({ seat }: { seat: number }) {
  return (
    <Stamp
      w={150}
      h={130}
      id={'p' + seat}
      draw={(g) => {
        g.translate(75, 78)
        g.scale(40, 40)
        g.save()
        g.beginPath()
        g.rect(-1.9, -2, 3.8, 3.4)
        g.clip()
        g.translate(0, -0.1)
        g.scale(1.3, 1.3)
        tree(g, 0, 0, 0)
        g.restore()
        g.translate(0, 1)
        g.scale(1.25, 1.25)
        kid(g, seat, { dir: -Math.PI / 2, walk: 0, shoes: 2, aim: false, tin: false, bend: false, keeper: true }, 700)
      }}
    />
  )
}
