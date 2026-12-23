// Giao diện "Cướp Cờ": canvas chạy bằng requestAnimationFrame; phím cho máy tính, cần gạt và hai nút cho điện thoại.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { BoardProps } from '../types'
import type { GArena } from '../../net/groom'
import { sfx } from '../../sound'
import { burst, floatText, puff, tag } from '../tatlon/art'
import { CALLER, PAD, TOP, VIEW_H, VIEW_W, bag, caller, dust, flag, ground, hooray, mark, runner, speech, spot } from './art'
import { COLORS } from './look'
import { SETTLE_MS, TEAM_NAMES, matchOf, ranking, winnerOf, type CCAction, type CCState } from './logic'
import { angleOf, dist, type Pt } from '../../lib/motion'
import { Brain, DASH_WAIT, DUST_MS, Pilot, predict, type Ctx, type MoveMsg, type NewEv } from './sim'
import { FLAG, LINE, LOB_MS, POWER, SAYS, SEATS, Sim, W, mates, numbersOf, spawnOf, type Ev, type World } from './world'
import { shout } from './voice'
import './cuopco.css'

export type CuopCoBoardProps = BoardProps<CCState, CCAction> & {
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
const REACH_SHOW = 400
const PASS_SHOW = 240
const SAY_SHOW = 1_900
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
const list = (nums: number[]) => nums.join(' và ')

interface Shown {
  x: number
  y: number
  dir: number
  walk: number
  k: number
  back: boolean // đang chạy bộ về chỗ sau khi hết lượt
}
/** Mọi thứ đang diễn ra trong trận trên máy này */
interface Live {
  rid: string
  net: GArena<MoveMsg, NewEv>
  sim: Sim
  evs: Ev[]
  moves: Map<number, MoveMsg>
  pilots: Map<number, Pilot>
  brains: Map<number, Brain>
  shown: Map<number, Shown>
  heard: Set<string>
  born: number // lúc mở trận trên máy này
  simT: number
  shake: number
  endedAt: number
}

export function CuopCoBoard({ state: s, seats, mySeat, now, getNow, driver, absent, onAction, arena, clearArenas }: CuopCoBoardProps) {
  const me = s.players.includes(mySeat) ? mySeat : -1
  const playing = s.phase === 'play'
  const el = now - s.t0
  const name = (p: number) => (p === me ? 'Bạn' : seats[p]?.name || `Người chơi ${p + 1}`)

  const live = useRef<Live | null>(null)
  const keys = useRef<string[]>([])
  const pad = useRef<Pt | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const knob = useRef<HTMLElement>(null)
  const actBtn = useRef<HTMLButtonElement>(null)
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
  useEffect(() => {
    const net = arena(s.rid)
    const t = getNow() - s.t0
    const L: Live = {
      rid: s.rid, net, sim: new Sim(matchOf(cur.current.s)), evs: [], moves: new Map(), pilots: new Map(), brains: new Map(), shown: new Map(), heard: new Set(),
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
  }, [arena, getNow, s.rid, s.t0])
  useEffect(() => {
    if (driver) clearArenas(s.rid)
  }, [driver, clearArenas, s.rid])

  const where = useCallback((L: Live, w: World, p: number, t: number): Pt => {
    const own = L.pilots.get(p)
    if (own && own.k === w.k) return own.p
    const msg = L.moves.get(p)
    return msg && msg.k === w.k ? predict(msg, Math.min(t, w.overAt), L.sim.m.team[p]) : spawnOf(L.sim.m, p)
  }, [])
  const reaching = useCallback((L: Live, w: World, p: number, t: number) => {
    const own = L.pilots.get(p)
    if (own) return t < own.reachUntil
    const msg = L.moves.get(p)
    return !!msg && msg.k === w.k && msg.c === 1 && t < msg.t + REACH_SHOW
  }, [])

  const ctxAt = useCallback(
    (L: Live, t: number): Ctx => ({
      match: L.sim.m,
      world: () => L.sim.at(t),
      emit: (e) => L.net.emit({ ...e, t: Math.floor(e.t) }),
      send: (seat, m) => L.net.move(seat, m),
      pos: (p) => where(L, L.sim.at(t), p, t),
      reaching: (p) => reaching(L, L.sim.at(t), p, t),
    }),
    [where, reaching],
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
          if (p === me) pilot.step(ctx, t, dt, wish())
          else {
            let b = L.brains.get(p)
            if (!b) L.brains.set(p, (b = new Brain(Math.random)))
            b.step(ctx, pilot, t, dt)
          }
        }
      }
      if (L.simT < end) L.simT = end
    },
    [ctxAt, where],
  )

  // ---- nút chính (giật cờ, vọt, hò reo) và nút nhử
  const act = useCallback(() => {
    const L = live.current
    const { me, playing } = cur.current
    const pilot = L?.pilots.get(me)
    if (!L || !pilot || !playing) return
    const did = pilot.act(ctxAt(L, L.simT), L.simT)
    if (did === 'dash') sfx.whoosh()
  }, [ctxAt])
  const feint = useCallback(() => {
    const L = live.current
    const { me, playing } = cur.current
    const pilot = L?.pilots.get(me)
    if (L && pilot && playing && pilot.feint(ctxAt(L, L.simT), L.simT)) sfx.step()
  }, [ctxAt])

  const say = useCallback((i: number) => {
    const L = live.current
    const pilot = L?.pilots.get(cur.current.me)
    if (L && pilot && cur.current.playing) pilot.say(ctxAt(L, L.simT), L.simT, i)
  }, [ctxAt])

  // ---- phím
  useEffect(() => {
    if (me < 0) return
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return
      const main = e.code === 'Space'
      const trick = e.code === 'KeyF' || e.code === 'Enter'
      const word = /^Digit[1-5]$/.test(e.code) ? Number(e.code[5]) - 1 : -1
      if (!KEYS[e.code] && !main && !trick && word < 0) return
      // hết trận thì trả phím lại cho trang
      if (!cur.current.playing) return
      e.preventDefault()
      if (e.repeat) return
      if (main) act()
      else if (trick) feint()
      else if (word >= 0) say(word)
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
  }, [me, act, feint, say])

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
  }, [playing, s.rid, me])
  useEffect(() => {
    if (started && me >= 0 && typing(document.activeElement)) (document.activeElement as HTMLElement).blur()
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
      const m = L.sim.m
      const w = L.sim.at(t)
      const hot = t >= w.start && !w.over
      const g = cv.getContext('2d')!
      // tiếng: mỗi việc kêu một lần, kể cả khi tin tới trễ
      for (const f of w.fx) {
        if (L.heard.has(f.id) || f.t > t) continue
        L.heard.add(f.id)
        if (t - f.t > 1_200) continue
        if (f.type === 'call' || f.type === 'extra') {
          sfx.turn()
          shout(f.type === 'extra' ? w.nums.slice(-1) : w.nums, f.type === 'extra')
        } else if (f.type === 'grab') {
          L.shake = 0.7
          sfx.whoosh()
          sfx.plop()
        } else if (f.type === 'tag') {
          L.shake = 1
          sfx.kick()
        } else if (f.type === 'home') sfx.home()
        else if (f.type === 'time') sfx.plop()
        else if (f.type === 'cheer' || f.type === 'say') sfx.step()
        else if (f.type === 'throw' || f.type === 'pass') sfx.whoosh()
        else if (f.type === 'splat') sfx.plop()
        else if (f.type === 'dusty') sfx.splash()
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
      // vạch nhà của mình phát sáng khi đang cầm cờ
      if (w.holder >= 0 && w.holder === me && hot) {
        g.globalAlpha = 0.55 + Math.sin(pt / 110) * 0.3
        g.fillStyle = '#3fbf5c'
        g.fillRect((m.team[me] ? W - LINE : LINE) - 0.1, 0.4, 0.2, 12)
        g.globalAlpha = 1
      }

      // vật xếp theo chiều sâu để thứ phía trước che thứ phía sau
      const items: { y: number; fn: () => void }[] = []
      if (w.holder < 0) items.push({ y: FLAG.y, fn: () => put(FLAG.x, FLAG.y, () => flag(g, pt, hot)) })
      // bao bột: dấu chỗ rơi để người dưới kịp né, và bao bay theo vòng cung
      for (const b of w.bags) {
        if (t >= b.land || t < b.t) continue
        const p = (t - b.t) / LOB_MS
        const v = L.shown.get(b.s)
        put(b.x, b.y, () => mark(g, p, COLORS[m.team[b.s]]))
        if (v) items.push({ y: 30, fn: () => put(v.x + (b.x - v.x) * p, v.y - 0.7 + (b.y - v.y + 0.7) * p - Math.sin(p * Math.PI) * 2.2, () => bag(g, p * 9)) })
      }
      // cờ đang chuyền giữa hai người
      const flying = w.holder >= 0 && w.from >= 0 && t - w.grabAt < PASS_SHOW
      if (flying) {
        const a = L.shown.get(w.from)
        const b = L.shown.get(w.holder)
        const p = (t - w.grabAt) / PASS_SHOW
        if (a && b) items.push({ y: 30, fn: () => put(a.x + (b.x - a.x) * p, a.y + (b.y - a.y) * p - Math.sin(p * Math.PI) * 1.2, () => (g.rotate(p * 6), flag(g, pt))) })
      }
      const words = new Map<number, { i: number; t: number }>()
      const dusty = new Set<number>()
      for (const f of w.fx) {
        if (f.t > t) continue
        if (f.type === 'say' && t - f.t < SAY_SHOW) words.set(f.s, { i: f.i ?? 0, t: f.t })
        if (f.type === 'dusty' && t - f.t < DUST_MS) dusty.add(f.s)
      }
      const calling = playing && t >= w.hush && t < w.start
      const text = !playing || w.over || t < 0 ? '' : calling ? 'Số…' : !hot ? '' : w.fx.some((f) => f.id === 'x' + w.k) && t < w.start + 11_000 ? `THÊM SỐ ${w.nums.at(-1)}!` : `SỐ ${list(w.nums)}!`
      const called = w.fx.findLast((f) => f.type === 'call' || f.type === 'extra')
      const loud = called && hot ? Math.max(0, 1 - (t - called.t) / 350) : 0
      items.push({ y: CALLER.y, fn: () => put(CALLER.x, CALLER.y, () => caller(g, text, loud, pt)) })
      const win = s.phase === 'over' ? winnerOf(s) : -2
      for (const p of s.players) {
        const team = m.team[p]
        const goal = where(L, w, p, t)
        const own = L.pilots.get(p)
        const msg = L.moves.get(p)
        const inward = team ? Math.PI : 0
        let v = L.shown.get(p)
        if (!v) L.shown.set(p, (v = { ...goal, dir: inward, walk: 0, k: w.k, back: false }))
        if (v.k !== w.k) {
          v.k = w.k
          v.back = true
        }
        const on = hot && w.on.includes(p)
        const far = dist(goal, v)
        let moving = on && playing && (own ? own.a : msg && msg.k === w.k ? msg.a : -1) >= 0
        if (moving) v.dir = angleOf(own ? own.a : msg!.a)
        else v.dir = Math.atan2(FLAG.y - v.y, FLAG.x - v.x)
        if (v.back && (far < 0.08 || hot)) v.back = false
        if (v.back) {
          // chạy bộ về chỗ đứng
          const step = Math.min(far, dt * 6.5)
          v.dir = Math.atan2(goal.y - v.y, goal.x - v.x)
          v.x += Math.cos(v.dir) * step
          v.y += Math.sin(v.dir) * step
          moving = true
        } else {
          const k = own || far > 3 ? 1 : 1 - Math.exp(-dt * 16)
          v.x += (goal.x - v.x) * k
          v.y += (goal.y - v.y) * k
        }
        v.walk = moving ? v.walk + dt * 13 : 0
        const dash = own ? L.simT < own.dashUntil : !!msg && moving && !v.back && msg.v > 5
        const yell = w.cheers.some((c) => c.s === p && t - c.t < 600)
        const scored = !hot && !!w.last && w.last.team === team && t < w.hush
        const look = {
          dir: win === team ? Math.PI / 2 : v.dir, walk: v.walk, shoes: 0, aim: false, tin: false, bend: false, keeper: false,
          happy: win === team || yell || (scored && !v.back), dash, reach: on && reaching(L, w, p, t), flag: w.holder === p && !flying, dusty: dusty.has(p), nums: numbersOf(m, p).join('·'),
        }
        if (look.reach && !look.flag) look.dir = Math.atan2(FLAG.y - v.y, FLAG.x - v.x)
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
              if (on) spot(g, pt, COLORS[team])
              else if (p === me) {
                g.beginPath()
                g.ellipse(0, 0.02, 0.46, 0.2, 0, 0, Math.PI * 2)
                g.strokeStyle = '#fff'
                g.lineWidth = 0.07
                g.stroke()
              }
              runner(g, p, team, look, pt + p * 170)
            }),
        })
        const label = p === me ? (on && t < w.start + 1_200 ? 'TỚI BẠN!' : 'Bạn') : (names.current[p] || '').slice(0, 9)
        const word = words.get(p) ?? (dusty.has(p) ? { i: -1, t: t - 700 } : null)
        items.push({
          y: y + 40 + (p === me ? 1 : 0) + (word ? 20 : 0),
          fn: () =>
            put(x, y - 0.12, () =>
              word ? speech(g, SAYS[word.i] ?? 'Hắt xì! 🤧', COLORS[team], (t - word.t) / SAY_SHOW, x < 2 ? 2 - x : x > W - 2 ? W - 2 - x : 0) : tag(g, label, COLORS[team], p === me ? pt : 0),
            ),
        })
      }
      items.sort((a, b) => a.y - b.y).forEach((i) => i.fn())

      for (const f of w.fx) {
        const age = t - f.t
        if (age < 0 || age > 1_100) continue
        if (f.type === 'cheer') {
          const v = L.shown.get(f.s)
          if (v) put(v.x + (m.team[f.s] ? -0.5 : 0.5), v.y, () => hooray(g, age / 1_100, Math.floor(f.t) % 97))
          continue
        }
        put(f.x, f.y, () => {
          if ((f.type === 'tag' || f.type === 'home') && age < 500) burst(g, age / 500)
          if (f.type === 'grab' && age < 400) puff(g, age / 400)
          if (f.type === 'splat' && age < 700) dust(g, age / 700)
          const say = f.type === 'grab' ? 'GIẬT!' : f.type === 'tag' ? 'BẮT ĐƯỢC!' : f.type === 'home' ? '+1' : ''
          if (say) floatText(g, say, COLORS[m.team[f.s]] ?? '#3a2412', age / 1_100)
        })
      }

      // nút chính đổi mặt theo việc nó sẽ làm
      const pilot = L.pilots.get(me)
      if (actBtn.current && pilot) {
        const mode = !hot ? 'wait' : !w.on.includes(me) ? (w.power[me] >= POWER ? 'throw' : 'cheer') : w.holder === me ? (pilot.passTo(ctxAt(L, t), t) >= 0 ? 'pass' : 'hold') : pilot.canGrab(w) ? 'grab' : 'dash'
        if (actBtn.current.dataset.mode !== mode) actBtn.current.dataset.mode = mode
        const full = mode === 'cheer' ? w.power[me] / POWER : Math.min(1, Math.max(0, 1 - (pilot.dashReady(ctxAt(L, t), t) - t) / DASH_WAIT))
        if (dashBar.current) dashBar.current.style.transform = `scaleX(${full})`
      }
    }
    raf = requestAnimationFrame(frame)
    // thẻ bị ẩn thì requestAnimationFrame dừng, nhân vật vẫn phải chịu luật chơi
    const iv = setInterval(() => document.hidden && simulate(getNow()), 250)
    return () => {
      cancelAnimationFrame(raf)
      clearInterval(iv)
    }
  }, [getNow, simulate, where, reaching, ctxAt])

  // ---- chốt trận: máy điều khiển làm ngay, máy khác dự phòng
  useEffect(() => {
    const L = live.current
    if (!L || L.rid !== s.rid || !playing || (me < 0 && !driver)) return
    const w = L.sim.at(el)
    if (!w.over || el < w.overAt + SETTLE_MS + (driver ? 0 : 4_000) || now < L.endedAt + 1_500) return
    L.endedAt = now
    onAction({ t: 'end', rid: s.rid, rounds: w.k + 1, score: w.score, flags: w.flags, tags: w.tags })
  }, [now, el, s, me, playing, driver, onAction])

  // móc cho kiểm thử tự động
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>
    w.__ccnCo = () => {
      const L = live.current
      if (!L) return null
      const t = getNow() - s.t0
      const world = L.sim.at(t)
      return { t, rid: L.rid, evs: L.evs, world, pos: Object.fromEntries(s.players.map((p) => [p, where(L, world, p, t)])) }
    }
    return () => void delete w.__ccnCo
  }, [getNow, s, where])

  // ---- chữ. React vẽ lại 4 lần mỗi giây theo now nên đọc thẳng sân lúc này
  const blank = useMemo(() => new Sim(matchOf(s)).at(-1), [s])
  // eslint-disable-next-line react-hooks/refs
  const L = ready === s.rid ? live.current : null
  const m = matchOf(s)
  const w = L ? L.sim.at(el) : blank
  const score: number[] = playing ? w.score : s.score
  const team = me >= 0 ? s.team[me] : -1
  const nums = me >= 0 ? numbersOf(m, me) : []
  const going = playing && el >= w.start && !w.over
  const on = me >= 0 && w.on.includes(me)
  const win = s.phase === 'over' ? winnerOf(s) : -1

  let title = ''
  let sub = ''
  if (count > 0) {
    title = count > 3 ? (me >= 0 ? `Bạn là số ${list(nums)}, ${TEAM_NAMES[team]}` : 'Sắp bắt đầu!') : String(count)
    if (count > 3 && me >= 0) sub = 'Nghe gọi đúng số mới được chạy'
  } else if (s.phase === 'over') title = win < 0 ? 'Hoà nhau!' : `🏆 ${TEAM_NAMES[win as 0 | 1]} thắng!`
  else if (w.last && (w.over || el < w.hush - 150)) {
    const { type, team: t, s: p } = w.last
    title = type === 'time' ? 'Rình lâu quá, hết lượt!' : `${TEAM_NAMES[t]} được 1 điểm!`
    sub = type === 'home' ? `${name(p)} đem cờ về vạch` : type === 'tag' ? `${name(p)} chạm được người cầm cờ` : 'Không ai có điểm'
  }

  let hint = 'Bạn đang xem trận này.'
  if (me >= 0) {
    if (s.phase === 'over') hint = win === team ? 'Tay nhanh, chân cũng nhanh!' : win < 0 ? 'Ngang tài ngang sức, làm ván nữa nhé!' : 'Tiếc quá, ván sau gỡ nhé!'
    else if (!going) hint = `Bạn là số ${list(nums)}. Chờ quản trò gọi, đè phím chạy sớm là bị khựng.`
    else if (!on) hint = w.power[me] >= POWER ? 'Đủ hơi rồi! Ném bao bột cho bên kia hắt xì!' : `Chưa gọi tới bạn (số ${list(nums)}). Hò reo thêm ${POWER - w.power[me]} tiếng là được ném bao bột!`
    else if (w.holder === me && w.on.length > 2) hint = 'Chạy về vạch, sắp bị bắt thì chuyền cho đồng đội!'
    else if (w.holder === me) hint = `Chạy về vạch ${TEAM_NAMES[team]} ngay, đừng để bị chạm!`
    else if (w.holder >= 0) hint = s.team[w.holder] === team ? 'Đồng đội giật được cờ rồi, chạy song song để đón chuyền!' : 'Đuổi theo, chạm vào người cầm cờ!'
    else hint = 'Tới bạn! Lên rình, nhử cho bên kia vọt hụt rồi giật cờ.'
  }

  return (
    <div className="cc" ref={root}>
      <div className="cc-top">
        {[0, 1].map((t) => (
          <div key={t} className="cc-team" style={{ '--tc': COLORS[t], order: t * 2 } as CSSProperties}>
            <div>
              <b>{TEAM_NAMES[t]}</b>
              <span>{mates(m, t).sort((a, b) => Number(b === me) - Number(a === me)).map(name).join(', ')}</span>
            </div>
            <strong key={score[t]}>{score[t]}</strong>
          </div>
        ))}
        <div className="cc-mid" style={{ order: 1 }}>
          <span>
            Đủ {s.need}
            <br />
            điểm thắng
          </span>
        </div>
      </div>

      <div className="cc-field">
        <canvas ref={canvas} role="img" aria-label="Sân cướp cờ" style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}`, '--ar': VIEW_W / VIEW_H } as CSSProperties} />
        {title && (
          <div key={title} className={`cc-title ${count > 0 && count <= 3 ? 'cc-count' : ''}`} role="status">
            {title}
            {sub && <small>{sub}</small>}
          </div>
        )}
      </div>

      {s.phase === 'over' ? (
        <div className="cc-final">
          <p>{hint}</p>
          <ol>
            {ranking(s).map((p) => (
              <li key={p} style={{ '--tc': COLORS[s.team[p]] } as CSSProperties}>
                <b>{numbersOf(m, p)[0]}</b>
                <span>{name(p)}</span>
                <em>
                  {s.flags[p]} lần đem cờ về · {s.tags[p]} lần bắt được
                </em>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div className="cc-ctl">
          <p className={'cc-hint' + (going && on ? ' cc-hot' : '')}>{hint}</p>
          {me >= 0 && (
            <>
              <div className="cc-says" aria-label="Trêu nhau">
                {SAYS.map((x, i) => (
                  <button
                    key={x}
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault()
                      say(i)
                    }}
                    onContextMenu={(e) => e.preventDefault()}
                  >
                    {x}
                  </button>
                ))}
              </div>
              <p className="cc-kbd">
                <kbd>←</kbd> <kbd>↑</kbd> <kbd>↓</kbd> <kbd>→</kbd> hoặc <kbd>W A S D</kbd> để chạy. <kbd>Phím cách</kbd> để giật cờ, vọt, chuyền cờ; chưa tới số thì hò reo, ném bột. <kbd>F</kbd> hoặc <kbd>Enter</kbd> để
                nhử. <kbd>1</kbd> tới <kbd>5</kbd> để trêu.
              </p>
              <div className="cc-touch">
                <div
                  className="cc-pad"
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
                <div className="cc-btns">
                  <button
                    type="button"
                    className="cc-feint"
                    onPointerDown={(e) => {
                      e.preventDefault()
                      feint()
                    }}
                    onContextMenu={(e) => e.preventDefault()}
                  >
                    <span aria-hidden>🤏</span>
                    Nhử
                  </button>
                  <button
                    type="button"
                    ref={actBtn}
                    className="cc-act"
                    data-mode="wait"
                    style={{ '--tc': COLORS[team] } as CSSProperties}
                    onPointerDown={(e) => {
                      e.preventDefault()
                      act()
                    }}
                    onContextMenu={(e) => e.preventDefault()}
                  >
                    <span className="m-grab"><i>🚩</i>Giật cờ!</span>
                    <span className="m-dash"><i>💨</i>Vọt</span>
                    <span className="m-cheer"><i>📣</i>Hò reo</span>
                    <span className="m-throw"><i>🎯</i>Ném bột!</span>
                    <span className="m-pass"><i>🤝</i>Chuyền!</span>
                    <span className="m-hold"><i>🏃</i>Chạy về!</span>
                    <span className="m-wait"><i>👂</i>Chờ gọi</span>
                    <u aria-hidden>
                      <i ref={dashBar} />
                    </u>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
