// Giao diện "Bắn Súng Nước": canvas chạy bằng requestAnimationFrame, máy quay đi theo nhân vật của mình.
// Máy tính: phím để chạy, chuột để ngắm và bắn. Điện thoại: hai cần gạt.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { BoardProps } from '../types'
import type { GArena } from '../../net/groom'
import { sfx } from '../../sound'
import { GRASS, PAD, solidsOf, balloon, bubble, bush, edge, floatText, ground, item, jar, jet, kid, miniMap, oval, pointer, puddle, raincoat, shield, sight, splash, tag, target, type G } from './art'
import { Brain } from './brain'
import { COLORS, DEEP, TEAMS, TEAM_COLORS, TEAM_DEEP } from './look'
import { SETTLE_MS, matchOf, ranking, teamGame, teamScore, winTeam, winners, type SNAction, type SNState } from './logic'
import { angleOf, bearing, dist, type Pt } from '../../lib/motion'
import { H, MAPS, W, type Field } from './map'
import { AIMS, Pilot, GIFT_BELOW, RANGE, Spray, assist, hiddenFrom, predict, spraying, type Ctx, type Input, type MoveMsg, type NewEv } from './sim'
import { MAX_BALLOONS, MOODS, MOOD_MS, SEATS, SPLASH_R, Sim, THROW_R, foes, isSafe, isUp, itemAt, type Ev, type World } from './world'
import './sungnuoc.css'

export type SungNuocBoardProps = BoardProps<SNState, SNAction> & {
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
const SLACK = 1.6
const ABSENT_MS = 3_000
/** Súng cầm cao hơn mặt đất chừng này, nên tia nước vẽ cao hơn chỗ nó đang bay qua */
const GUN_H = 0.42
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
  spray: Spray
  shown: Map<number, { x: number; y: number; walk: number; k: number }>
  heard: Set<string>
  born: number // lúc mở trận trên máy này
  simT: number
  shake: number
  endedAt: number
  cam: { x: number; y: number; w: number; h: number } | null
  tick: number // tiếng xịt nước gần nhất
}

export function SungNuocBoard({ state: s, seats, mySeat, now, getNow, driver, absent, onAction, arena, clearArenas }: SungNuocBoardProps) {
  const me = s.players.includes(mySeat) ? mySeat : -1
  const playing = s.phase === 'play'
  const el = now - s.t0
  const teams = teamGame(s)
  const name = (p: number) => (p === me ? 'Bạn' : seats[p]?.name || `Người chơi ${p + 1}`)
  const color = (p: number) => (s.team[p] >= 0 ? TEAM_COLORS[s.team[p]] : COLORS[p])

  const live = useRef<Live | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const goKnob = useRef<HTMLElement>(null)
  const aimKnob = useRef<HTMLElement>(null)
  const tank = useRef<HTMLElement>(null)
  const gear = useRef<HTMLDivElement>(null)
  const away = useRef(new Map<number, number>()) // ghế mất kết nối từ lúc nào
  const names = useRef<string[]>([])
  const [ready, setReady] = useState('') // trận nào đã mở đường tin

  // những gì người chơi đang giữ
  const keys = useRef<string[]>([])
  const go = useRef<Pt | null>(null) // cần gạt trái
  const stick = useRef<{ ang: number | null } | null>(null) // cần gạt phải: ang = null là chỉ chạm, tự ngắm
  const mouse = useRef<{ x: number; y: number; down: boolean } | null>(null) // theo tỉ lệ khung hình
  const space = useRef(false)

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
  const map = MAPS[s.map]
  const roster = s.players.join() + '|' + s.team.join() + '|' + s.map
  useEffect(() => {
    const net = arena(s.rid)
    const t = getNow() - s.t0
    const L: Live = {
      rid: s.rid, net, sim: new Sim(matchOf(cur.current.s)), evs: [], moves: new Map(), pilots: new Map(), brains: new Map(), spray: new Spray(), shown: new Map(),
      heard: new Set(), born: t, simT: Math.max(0, t), shake: 0, endedAt: 0, cam: null, tick: 0,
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
  }, [arena, getNow, s.rid, s.t0, s.dur, roster])
  useEffect(() => {
    if (driver) clearArenas(s.rid)
  }, [driver, clearArenas, s.rid])

  const where = useCallback((L: Live, w: World, p: number, t: number): Pt => {
    const own = L.pilots.get(p)
    if (own && own.k === w.downs[p]) return own.p
    const msg = L.moves.get(p)
    return msg && msg.k === w.downs[p] ? predict(L.sim.m.map, msg, Math.min(t, L.sim.m.dur)) : L.sim.m.map.spawns[w.spawn[p]]
  }, [])
  /** Súng, độ ướt của một ghế lúc này */
  const lookOf = useCallback((L: Live, w: World, p: number, t: number) => {
    const own = L.pilots.get(p)
    if (own && own.k === w.downs[p]) return { a: own.a, aim: own.aim, fire: own.firing, wet: own.wet, water: own.water }
    const m = L.moves.get(p)
    if (m && m.k === w.downs[p]) return { a: m.a, aim: angleOf(m.f, AIMS), fire: spraying(m, t), wet: m.h, water: m.w }
    return { a: -1, aim: Math.PI / 2, fire: false, wet: 0, water: 100 }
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

  /** Đối thủ mình đang nhìn thấy và làm ướt được */
  const targets = useCallback(
    (L: Live, w: World, seat: number, t: number, from: Pt) =>
      L.sim.m.players
        .filter((p) => foes(L.sim.m, seat, p) && isUp(w, p, t) && !isSafe(w, p, t))
        .map((p) => ({ q: where(L, w, p, t), fire: lookOf(L, w, p, t).fire }))
        .filter(({ q, fire }) => !hiddenFrom(L.sim.m.map, from, q, fire))
        .map(({ q }) => q),
    [where, lookOf],
  )
  /** Điểm trên mặt đất mà con trỏ đang chỉ */
  const cursor = (L: Live): Pt | null => {
    const m = mouse.current
    return m && L.cam ? { x: L.cam.x + m.x * L.cam.w, y: L.cam.y + m.y * L.cam.h + GUN_H } : null
  }

  const read = useCallback(
    (L: Live, w: World, pilot: Pilot, t: number): Input => {
      let dir = go.current
      if (!dir) {
        let x = 0
        let y = 0
        for (const k of keys.current) {
          x += KEYS[k][0]
          y += KEYS[k][1]
        }
        if (x || y) dir = { x: Math.sign(x), y: Math.sign(y) }
      }
      const facing = dir ? Math.atan2(dir.y, dir.x) : pilot.aim
      const st = stick.current
      if (st) {
        const seen = targets(L, w, pilot.seat, t, pilot.p)
        const aim = st.ang === null ? (assist(pilot.p, facing, 7, seen) ?? facing) : (assist(pilot.p, st.ang, 0.26, seen) ?? st.ang)
        return { go: dir, aim, fire: true }
      }
      const c = cursor(L)
      if (c && !space.current) return { go: dir, aim: bearing(pilot.p, c), fire: !!mouse.current?.down }
      if (space.current) return { go: dir, aim: assist(pilot.p, facing, 0.6, targets(L, w, pilot.seat, t, pilot.p)) ?? facing, fire: true }
      return { go: dir, aim: null, fire: false }
    },
    [targets],
  )

  // ---- bước mô phỏng: nhân vật do máy này điều khiển, rồi tới mọi tia nước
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
          if (!pilot) L.pilots.set(p, (pilot = new Pilot(p, where(L, ctx.world(), p, t), ctx.world().downs[p], L.moves.get(p))))
          if (p === me) pilot.step(ctx, t, dt, read(L, ctx.world(), pilot, t))
          else {
            let b = L.brains.get(p)
            if (!b) L.brains.set(p, (b = new Brain(Math.random)))
            b.step(ctx, pilot, t, dt, (q) => lookOf(L, ctx.world(), q, t).fire)
          }
        }
        const w = ctx.world()
        const up = s.players.filter((p) => isUp(w, p, t)).map((p) => {
          const look = lookOf(L, w, p, t)
          return { s: p, p: where(L, w, p, t), ...look, thirsty: s.team[p] >= 0 && !look.fire && look.water < GIFT_BELOW }
        })
        L.spray.step(L.sim.m, t, dt, up.filter((o) => o.fire), up, (d, p) => {
          const own = L.pilots.get(p)
          if (own?.splat(ctx, t, d) && p === me) L.shake = Math.max(L.shake, 0.35)
        })
      }
      if (L.simT < end) L.simT = end
    },
    [ctxAt, where, lookOf, read],
  )

  /** Ném bóng nước: tới con trỏ, không có chuột thì tới người gần nhất, không thấy ai thì ném tới trước */
  const toss = useCallback(() => {
    const L = live.current
    const { me, playing } = cur.current
    const pilot = L?.pilots.get(me)
    if (!L || !pilot || !playing) return
    const t = L.simT
    const w = L.sim.at(t)
    let to = stick.current || space.current ? null : cursor(L)
    if (!to) to = targets(L, w, me, t, pilot.p).filter((q) => dist(q, pilot.p) < THROW_R + 0.5).sort((a, b) => dist(a, pilot.p) - dist(b, pilot.p))[0] ?? null
    if (!to) to = { x: pilot.p.x + Math.cos(pilot.aim) * 4.5, y: pilot.p.y + Math.sin(pilot.aim) * 4.5 }
    if (pilot.throwAt(ctxAt(L, t), t, to)) sfx.whoosh()
  }, [ctxAt, targets])

  const cheer = useCallback((i: number) => {
    const L = live.current
    const { me, playing } = cur.current
    if (L && playing && L.pilots.get(me)?.cheer(ctxAt(L, L.simT), L.simT, i)) sfx.step()
  }, [ctxAt])

  // ---- phím
  useEffect(() => {
    if (me < 0) return
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return
      const mood = /^(Digit|Numpad)[1-6]$/.test(e.code) ? +e.code.slice(-1) : 0
      const act = e.code === 'Space' || e.code === 'KeyE' || mood > 0
      // hết trận thì trả phím lại cho trang
      if ((!KEYS[e.code] && !act) || !cur.current.playing) return
      e.preventDefault()
      if (e.repeat) return
      if (e.code === 'Space') space.current = true
      else if (mood) cheer(mood - 1)
      else if (act) toss()
      else if (!keys.current.includes(e.code)) keys.current.push(e.code)
    }
    const up = (e: KeyboardEvent) => {
      keys.current = keys.current.filter((k) => k !== e.code)
      if (e.code === 'Space') space.current = false
    }
    const off = () => {
      keys.current = []
      go.current = null
      stick.current = null
      space.current = false
      if (mouse.current) mouse.current.down = false
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', off)
    return () => {
      off()
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', off)
    }
  }, [me, toss, cheer])

  // ---- hai cần gạt trên điện thoại
  const pull = (e: React.PointerEvent<HTMLDivElement>, knob: HTMLElement | null): Pt | null => {
    const r = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - r.left - r.width / 2
    const y = e.clientY - r.top - r.height / 2
    const len = Math.hypot(x, y)
    const k = Math.min(1, (r.width * 0.28) / (len || 1))
    if (knob) knob.style.transform = `translate(${x * k}px, ${y * k}px)`
    return len < 13 ? null : { x: x / len, y: y / len }
  }
  const padProps = (move: (q: Pt | null) => void, end: () => void, knob: React.RefObject<HTMLElement | null>) => {
    const stop = () => {
      end()
      if (knob.current) knob.current.style.transform = ''
    }
    return {
      onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        move(pull(e, knob.current))
      },
      onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) move(pull(e, knob.current))
      },
      onPointerUp: stop,
      onPointerCancel: stop,
      onLostPointerCapture: stop,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    }
  }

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
    let art: { u: number; map: Field; list: ReturnType<typeof solidsOf>; k: number; base: HTMLCanvasElement; solids: HTMLCanvasElement[]; mini: HTMLCanvasElement } | null = null
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const sheet = (w: number, h: number, k: number, draw: (g: G) => void) => {
      const c = document.createElement('canvas')
      c.width = Math.ceil(w * k)
      c.height = Math.ceil(h * k)
      const g = c.getContext('2d')!
      g.scale(k, k)
      draw(g)
      return c
    }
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
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const px = Math.round(cv.clientWidth * dpr)
      const py = Math.round(cv.clientHeight * dpr)
      if (!px || !py) return
      // chỉ gán cỡ khi đổi thật, gán lại là khung hình bị xoá trắng
      if (cv.width !== px || cv.height !== py) {
        cv.width = px
        cv.height = py
      }
      const t = at - s.t0
      const w = L.sim.at(t)
      const m = L.sim.m
      const { map } = m
      const pilot = L.pilots.get(me)
      const eye = me >= 0 ? where(L, w, me, t) : null
      const dead = me >= 0 && playing && !isUp(w, me, t)

      // máy quay: theo mình; người xem thì thấy cả xóm
      const fullW = W + PAD * 2
      const fullH = H + PAD * 2
      let vw = cv.clientWidth < 560 ? 10.5 : 15
      let vh = (vw * py) / px
      if (!eye) {
        vh = Math.max(fullH, (fullW * py) / px)
        vw = (vh * px) / py
      }
      // hết trận thì quay sang người thắng
      const winning = s.phase === 'over' ? winners(s) : []
      const star = [...winning].sort((a, b) => s.score[b] - s.score[a])[0]
      const focus = eye && star !== undefined ? where(L, w, star, t) : eye ? (dead && t < w.bornAt[me] - 1_200 ? w.diedAt[me] : eye) : { x: W / 2, y: H / 2 }
      const fit = (c: number, v: number, full: number) => (v >= full ? full / 2 - PAD - v / 2 : Math.min(full - PAD - v, Math.max(-PAD, c - v / 2)))
      const tx = fit(focus.x, vw, fullW)
      // chừa thêm cỏ ở trên và dưới để bản đồ nhỏ, bình nước không che mất người đứng sát rìa
      const ty = eye ? Math.min(H + PAD + SLACK - vh, Math.max(-PAD - SLACK, focus.y - 0.3 - vh / 2)) : fit(focus.y, vh, fullH)
      if (!L.cam || Math.abs(L.cam.w - vw) > 0.01 || calm) L.cam = { x: tx, y: ty, w: vw, h: vh }
      const ease = 1 - Math.exp(-dt * 11)
      L.cam = { x: L.cam.x + (tx - L.cam.x) * ease, y: L.cam.y + (ty - L.cam.y) * ease, w: vw, h: vh }
      const cam = L.cam

      const u = px / vw
      if (art?.u !== u || art.map !== map) {
        const k = Math.min(u, 84)
        const list = solidsOf(map)
        art = {
          u, k, map, list,
          base: sheet(fullW, fullH, k, (g) => ground(g, map)),
          solids: list.map((o) => sheet(o.w, o.h, u, o.draw)),
          mini: sheet(W + 2, H + 2, u * 0.12, (g) => {
            g.translate(1, 1)
            miniMap(g, map)
          }),
        }
      }
      const { base, k, list, solids, mini } = art

      // tiếng: mỗi việc kêu một lần, kể cả khi tin tới trễ
      for (const f of w.fx) {
        if (L.heard.has(f.id) || f.t > t) continue
        L.heard.add(f.id)
        if (t - f.t > 1_200) continue
        if (f.type === 'soak') {
          if (f.to === me) {
            sfx.kick()
            L.shake = 1
          } else if (f.s === me) sfx.home()
          else sfx.plop()
        } else if (f.s === me) sfx.turn()
      }
      for (const h of w.shots) {
        if (L.heard.has(h.id) || t < h.t1) continue
        L.heard.add(h.id)
        if (t - h.t1 > 1_200) continue
        if (!eye || dist(eye, h) < 9) sfx.gush()
        if (eye && dist(eye, h) < 3) L.shake = Math.max(L.shake, 0.7)
      }
      if (playing && pilot && pt - L.tick > (pilot.filling ? 260 : 115) && (pilot.firing || pilot.filling)) {
        L.tick = pt
        if (pilot.firing) sfx.spray()
        else sfx.plop()
      }

      L.shake = Math.max(0, L.shake - dt * 4)
      const sh = calm ? 0 : L.shake * 0.08
      const ox = cam.x + Math.sin(pt / 17) * sh
      const oy = cam.y + Math.cos(pt / 13) * sh
      const g = cv.getContext('2d')!
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.fillStyle = GRASS[map.theme]
      g.fillRect(0, 0, px, py)
      g.setTransform(u, 0, 0, u, -ox * u, -oy * u)
      g.drawImage(base, -PAD, -PAD, base.width / k, base.height / k)
      const seen = (x: number, y: number, r = 1.5) => x > ox - r && x < ox + vw + r && y > oy - r && y < oy + vh + r + 1
      const put = (x: number, y: number, fn: () => void) => {
        g.save()
        g.translate(x, y)
        fn()
        g.restore()
      }
      edge(g)
      for (const f of w.fx) if (f.type === 'soak' && t >= f.t && t - f.t < 6_000 && seen(f.x, f.y)) put(f.x, f.y, () => puddle(g, (t - f.t) / 6_000))
      // chỗ bóng nước sắp rơi
      for (const h of w.shots)
        if (t >= h.t0 && t < h.t1) {
          const danger = me >= 0 && foes(m, h.s, me)
          oval(g, h.x, h.y, SPLASH_R, SPLASH_R * 0.8, danger ? 'rgba(226,72,61,.22)' : 'rgba(79,180,234,.25)', danger ? '#e2483d' : '#2d9cdb', 0.06)
        }
      if (playing) map.spots.forEach((q, i) => {
        const kind = itemAt(m, w, i, Math.max(0, t))
        if (kind && seen(q.x, q.y)) put(q.x, q.y, () => item(g, kind, pt + i * 300))
      })

      // vật xếp theo chiều sâu để thứ phía trước che thứ phía sau
      const items: { y: number; fn: () => void }[] = []
      const tags: (() => void)[] = []
      list.forEach((o, i) => {
        if (seen(o.x0 + o.w / 2, o.y0 + o.h / 2, 4)) items.push({ y: o.y, fn: () => g.drawImage(solids[i], o.x0, o.y0, solids[i].width / u, solids[i].height / u) })
      })
      const thirsty = !!pilot && pilot.water < 25 && playing
      for (const j of map.jars) if (seen(j.x, j.y)) items.push({ y: j.y + 0.4, fn: () => put(j.x, j.y, () => jar(g, pt, thirsty)) })
      const inBush = eye && !dead ? map.bushAt(eye) : -1
      const shaking = new Set<number>()
      const far: { p: number; x: number; y: number }[] = []
      const dots: { p: number; x: number; y: number }[] = []
      for (const p of s.players) {
        if (playing && !isUp(w, p, t)) {
          // đang thay áo vẫn nói vọng ra được
          const q = w.diedAt[p]
          if (t - w.mood[p].t < MOOD_MS && seen(q.x, q.y)) tags.push(() => put(q.x, q.y + 1, () => bubble(g, MOODS[w.mood[p].i], (t - w.mood[p].t) / MOOD_MS)))
          continue
        }
        const goal = where(L, w, p, t)
        const look = lookOf(L, w, p, t)
        let v = L.shown.get(p)
        if (!v || v.k !== w.downs[p]) L.shown.set(p, (v = { ...goal, walk: 0, k: w.downs[p] }))
        const own = L.pilots.has(p)
        const e = own || dist(goal, v) > 3 ? 1 : 1 - Math.exp(-dt * 16)
        v.x += (goal.x - v.x) * e
        v.y += (goal.y - v.y) * e
        const moving = look.a >= 0 && playing && t < s.dur
        v.walk = moving ? v.walk + dt * 13 : 0
        const { x, y, walk } = v
        const b = map.bushAt(goal)
        if (b >= 0 && moving) shaking.add(b)
        const friend = me >= 0 && !foes(m, me, p)
        if (playing && !friend && !dead && hiddenFrom(map, eye, goal, look.fire)) continue
        if (p !== me) {
          dots.push({ p, x, y })
          if (eye && !seen(x, y - 0.5, -0.1)) far.push({ p, x, y })
        } else dots.push({ p, x, y })
        if (!seen(x, y)) continue
        const main = s.team[p] >= 0 ? TEAM_COLORS[s.team[p]] : COLORS[p]
        const deep = s.team[p] >= 0 ? TEAM_DEEP[s.team[p]] : DEEP[p]
        const happy = winning.includes(p)
        items.push({
          y,
          fn: () =>
            put(x, y, () => {
              if (p === me) oval(g, 0, 0.02, 0.44, 0.19, undefined, '#fff', 0.07)
              else if (playing && me >= 0 && w.grudge[me] === p) target(g, pt)
              kid(g, p, { dir: happy ? Math.PI / 2 : look.aim, walk, wet: look.wet, main, deep, coat: w.coat[p] > t, fire: look.fire, crown: w.crown === p, happy, gun: !happy }, pt)
              if (playing && t >= 0 && isSafe(w, p, t)) shield(g, pt)
            }),
        })
        const label = p === me ? 'Bạn' : (names.current[p] || '').slice(0, 9)
        tags.push(() => put(x, y - (w.crown === p ? 0.22 : 0), () => tag(g, label, main, playing ? look.wet : 0, p === me)))
        if (t >= w.mood[p].t && t - w.mood[p].t < MOOD_MS) tags.push(() => put(x, y, () => bubble(g, MOODS[w.mood[p].i], (t - w.mood[p].t) / MOOD_MS)))
      }
      map.bushes.forEach((b, i) => {
        if (!seen(b.x, b.y)) return
        items.push({
          y: b.y + b.r * 0.6,
          fn: () =>
            put(b.x, b.y, () => {
              g.globalAlpha = inBush === i || me < 0 ? 0.6 : 1
              bush(g, map.theme, b.r, pt, shaking.has(i) && !calm)
              g.globalAlpha = 1
            }),
        })
      })
      // giọt nước bay tiếp giữa hai bước mô phỏng cho mượt
      const ahead = playing ? Math.max(0, Math.min(STEP, t - L.simT)) / 1000 : 0
      for (const d of playing ? L.spray.drops : []) {
        const x = d.x + d.vx * ahead
        const y = d.y + d.vy * ahead
        if (d.d < 0.5 || !seen(x, y)) continue
        const h = GUN_H * (1 - (d.d / RANGE) ** 3)
        items.push({ y: y + 0.05, fn: () => jet(g, x, y, d.vx, d.vy, h, Math.min(0.95, d.d - 0.4)) })
      }
      items.sort((a, b) => a.y - b.y).forEach((i) => i.fn())

      for (const f of L.spray.splashes) if (L.simT - f.t < 300 && seen(f.x, f.y)) put(f.x, f.y - (f.hit >= 0 ? 0.45 : 0.15), () => splash(g, (L.simT - f.t) / 300, f.hit >= 0 ? 0.75 : 0.5))
      for (const h of w.shots) {
        if (t >= h.t0 && t < h.t1) {
          const q = (t - h.t0) / (h.t1 - h.t0)
          put(h.x0 + (h.x - h.x0) * q, h.y0 + (h.y - h.y0) * q - 0.4 - Math.sin(q * Math.PI) * 1.9, () => {
            g.rotate(t / 90)
            g.scale(1.2, 1.2)
            balloon(g, s.team[h.s] >= 0 ? TEAM_COLORS[s.team[h.s]] : COLORS[h.s])
          })
        } else if (t >= h.t1 && t - h.t1 < 550) put(h.x, h.y, () => splash(g, (t - h.t1) / 550, SPLASH_R * 1.25))
      }
      tags.forEach((f) => f())
      if (pilot && playing && !dead && t >= 0 && (mouse.current || stick.current || pilot.firing)) sight(g, pilot.p.x, pilot.p.y - GUN_H + 0.1, pilot.aim, RANGE)
      for (const f of w.fx) {
        const age = t - f.t
        if (age < 0 || age > 1_100) continue
        if (f.type === 'soak') {
          if (age < 450) put(f.x, f.y - 0.4, () => splash(g, age / 450, 1.7))
          put(f.x, f.y, () => floatText(g, f.s === me ? `${f.revenge ? 'TRẢ THÙ!' : 'ƯỚT SŨNG!'} +${f.pts}` : 'ƯỚT SŨNG!', f.s === me ? '#1b6a99' : '#5a4632', age / 1_100, f.s === me ? 0.62 : 0.45))
        } else if (f.s === me) put(f.x, f.y, () => floatText(g, f.item === 'coat' ? 'Áo mưa!' : '+1 bóng nước', '#1b6a99', age / 1_100, 0.45))
      }

      // mũi tên ở mép và bản đồ nhỏ
      if (playing && eye) {
        for (const q of far) {
          const cx = ox + vw / 2
          const cy = oy + vh / 2
          const dx = q.x - cx
          const dy = q.y - cy
          const e = Math.min((vw / 2 - 0.55) / Math.abs(dx || 1e-6), (vh / 2 - 0.55) / Math.abs(dy || 1e-6))
          g.globalAlpha = 0.9
          put(cx + dx * e, cy + dy * e, () => pointer(g, Math.atan2(dy, dx), s.team[q.p] >= 0 ? TEAM_COLORS[s.team[q.p]] : COLORS[q.p], w.crown === q.p))
          g.globalAlpha = 1
        }
        const z = 0.12
        put(ox + vw - (W + 1.6) * z - 0.1, oy + 0.18 + z, () => {
          g.globalAlpha = 0.9
          g.drawImage(mini, -z, -z, mini.width / u, mini.height / u)
          g.globalAlpha = 1
          g.scale(z, z)
          for (const d of dots) oval(g, d.x, d.y, d.p === me ? 1.25 : 1.05, d.p === me ? 1.25 : 1.05, s.team[d.p] >= 0 ? TEAM_COLORS[s.team[d.p]] : COLORS[d.p], d.p === me ? '#fff' : '#3a2412', d.p === me ? 0.55 : 0.3)
        })
      }
      if (pilot && tank.current) {
        tank.current.style.transform = `scaleX(${pilot.water / 100})`
        gear.current?.classList.toggle('sn-low', pilot.water < 18)
      }
    }
    raf = requestAnimationFrame(frame)
    // thẻ bị ẩn thì requestAnimationFrame dừng, nhân vật vẫn phải chịu luật chơi
    const iv = setInterval(() => document.hidden && simulate(getNow()), 250)
    return () => {
      cancelAnimationFrame(raf)
      clearInterval(iv)
    }
  }, [getNow, simulate, where, lookOf])

  // ---- chốt trận: máy điều khiển làm ngay, máy khác dự phòng
  useEffect(() => {
    const L = live.current
    if (!L || L.rid !== s.rid || !playing || (me < 0 && !driver)) return
    if (el < s.dur + SETTLE_MS + (driver ? 0 : 4_000) || now < L.endedAt + 1_500) return
    L.endedAt = now
    const w = L.sim.at(s.dur)
    onAction({ t: 'end', rid: s.rid, now, score: w.score, downs: w.downs })
  }, [now, el, s, me, playing, driver, onAction])

  // móc cho kiểm thử tự động
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>
    w.__ccnNuoc = () => {
      const L = live.current
      if (!L) return null
      const t = getNow() - s.t0
      const world = L.sim.at(t)
      return {
        t, rid: L.rid, map: s.map, taps: MAPS[s.map].taps, evs: L.evs, world, cam: L.cam, pos: Object.fromEntries(s.players.map((p) => [p, where(L, world, p, t)])),
        look: Object.fromEntries(s.players.map((p) => [p, lookOf(L, world, p, t)])),
      }
    }
    return () => void delete w.__ccnNuoc
  }, [getNow, s, where, lookOf])

  // ---- chữ. React vẽ lại 4 lần mỗi giây theo now nên đọc thẳng trận lúc này
  const blank = useMemo(() => {
    const [a, b] = roster.split('|').map((x) => x.split(',').map(Number))
    return new Sim({ players: a, team: b, dur: s.dur, rid: s.rid, map }).at(-1)
  }, [roster, s.dur, s.rid, map])
  // eslint-disable-next-line react-hooks/refs
  const L = ready === s.rid ? live.current : null
  const w = L ? L.sim.at(Math.min(el, s.dur)) : blank
  const score = playing ? w.score : s.score
  const left = Math.max(0, Math.ceil((s.dur - Math.max(0, el)) / 1000))
  const order = ranking({ players: s.players, team: s.team, score: s.score, downs: s.downs })
  const won = s.phase === 'over' ? winners(s) : []
  const down = me >= 0 && playing && el >= 0 && !isUp(w, me, el)
  const mine = L && me >= 0 ? { p: where(L, w, me, el), ...lookOf(L, w, me, el) } : null
  const bag = me >= 0 ? w.balloons[me] : 0
  const feed = playing ? w.fx.filter((f) => f.type === 'soak' && f.t <= el && el - f.t < 4_500).slice(-3) : []

  const hot = w.fx.filter((f) => f.type === 'soak' && (f.streak === 3 || f.streak === 5 || f.streak === 8) && f.t <= el && el - f.t < 1_800).pop()

  let title = ''
  if (count > 0) title = count > 3 ? `📍 ${map.name}` : String(count)
  else if (s.phase === 'over') title = !won.length ? 'Hoà nhau!' : `🏆 ${teams ? TEAMS[winTeam(s)] : name(won[0])} thắng!`
  else if (left === 0) title = 'Hết giờ!'
  else if (down) title = `Ướt sũng! Thay áo ${Math.ceil((w.bornAt[me] - el) / 1000)}`
  else if (el < 900) title = 'BẮN!'
  else if (left <= 30 && left > 28) title = '30 giây cuối!'

  else if (hot && playing) title = `🔥 ${name(hot.s)} hạ liền ${hot.streak} người!`

  let hint = 'Bạn đang xem trận này.'
  if (s.phase === 'over') hint = me < 0 || !won.length ? 'Cả xóm ướt như chuột lột!' : won.includes(me) ? 'Trùm súng nước cả xóm là đây!' : 'Thay áo khô rồi phục thù nhé!'
  else if (mine) {
    if (down) hint = w.grudge[me] >= 0 ? `${name(w.grudge[me])} vừa hạ bạn. Hạ lại để trả thù, được thêm 1 điểm!` : 'Đang về thay áo khô, sắp ra lại rồi.'
    else if (el < 0) hint = teams ? `Bạn ở ${TEAMS[s.team[me]]}. Bắn vào đồng đội là tiếp nước cho họ. ${map.tip}` : map.tip
    else if (mine.water < 100 && map.nearWater(mine.p) && !mine.fire) hint = 'Đang múc nước…'
    else if (L && el - (L.pilots.get(me)?.gifted ?? -Infinity) < 900) hint = 'Đồng đội đang tiếp nước cho bạn!'
    else if (mine.water < 15) hint = `Hết nước rồi! Chạy về ${map.theme === 'ao' ? 'bờ ao hoặc lu' : 'lu'} gần nhất, thả cò để múc.`
    else if (mine.wet > 70) hint = 'Sắp ướt sũng! Lánh đi vài giây cho áo khô.'
    else if (w.coat[me] > el) hint = 'Áo mưa: chỉ ướt một nửa.'
    else if (w.crown === me) hint = 'Bạn dẫn đầu, ai hạ được bạn sẽ được 2 điểm!'
    else if (map.bushAt(mine.p) >= 0 && !mine.fire) hint = `Đang núp trong ${map.theme === 'dong' ? 'lúa' : 'bụi'}, ở xa không thấy bạn.`
    else if (w.grudge[me] >= 0) hint = `🎯 Trả thù ${name(w.grudge[me])} để được thêm 1 điểm.`
    else hint = w.crown >= 0 && (!teams || s.team[w.crown] !== s.team[me]) ? `Hạ ${name(w.crown)} (đội vương miện) được 2 điểm.` : 'Bắn ướt người khác, coi chừng cạn nước!'
  }

  return (
    <div className="sn" ref={root}>
      {teams && (
        <div className="sn-teams">
          {[0, 1].map((k) => (
            <span key={k} style={{ '--tc': TEAM_COLORS[k] } as CSSProperties}>
              {k ? `${teamScore({ ...s, score }, 1)} ${TEAMS[1]}` : `${TEAMS[0]} ${teamScore({ ...s, score }, 0)}`}
            </span>
          ))}
        </div>
      )}
      <div className="sn-top" style={{ '--n': s.players.length, '--m': s.players.length > 4 ? Math.ceil(s.players.length / 2) : s.players.length } as CSSProperties}>
        {(teams ? [...s.players].sort((a, b) => s.team[a] - s.team[b] || a - b) : s.players).map((p) => (
          <div key={p} className={`sn-who ${playing && el >= 0 && !isUp(w, p, el) ? 'sn-out' : ''}`} style={{ '--tc': color(p) } as CSSProperties}>
            {s.players.length < 7 && <Face seat={p} team={s.team[p]} />}
            {playing && el >= w.mood[p].t && el - w.mood[p].t < MOOD_MS && <i className="sn-pop">{MOODS[w.mood[p].i].split(' ')[0]}</i>}
            <b>
              {w.crown === p && playing && '👑 '}
              {name(p)}
            </b>
            <strong key={score[p]}>{score[p]}</strong>
          </div>
        ))}
      </div>

      <div className="sn-field">
        <canvas
          ref={canvas}
          role="img"
          aria-label="Xóm bắn súng nước"
          onPointerDown={(e) => {
            if (e.pointerType !== 'mouse' || me < 0 || !playing) return
            e.preventDefault()
            if (typing(document.activeElement)) (document.activeElement as HTMLElement).blur()
            const r = e.currentTarget.getBoundingClientRect()
            mouse.current = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, down: mouse.current?.down || e.button === 0 }
            if (e.button === 0) e.currentTarget.setPointerCapture(e.pointerId)
            else if (e.button === 2) toss()
          }}
          onPointerMove={(e) => {
            if (e.pointerType !== 'mouse') return
            const r = e.currentTarget.getBoundingClientRect()
            // đang giữ chuột trái mà bấm thêm chuột phải thì trình duyệt chỉ báo bằng sự kiện này
            if (e.button === 2 && e.buttons & 2) toss()
            mouse.current = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, down: (e.buttons & 1) === 1 }
          }}
          onPointerUp={() => mouse.current && (mouse.current.down = false)}
          onPointerCancel={() => (mouse.current = null)}
          onPointerLeave={(e) => !e.currentTarget.hasPointerCapture(e.pointerId) && (mouse.current = null)}
          onContextMenu={(e) => e.preventDefault()}
        />
        {started && (
          <div className={`sn-clock ${left <= 30 ? 'sn-warn' : ''}`} role="timer">
            {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
          </div>
        )}
        {feed.length > 0 && (
          <ul className="sn-feed">
            {feed.map((f) => (
              <li key={f.id}>
                <span style={{ color: color(f.s) }}>{name(f.s)}</span> {f.revenge ? '🎯' : '💦'} <span style={{ color: color(f.to) }}>{f.to === me ? 'bạn' : name(f.to)}</span>
              </li>
            ))}
          </ul>
        )}
        {title && (
          <div key={down ? 'down' : title} className={`sn-title ${count > 0 && count <= 3 ? 'sn-count' : ''}`} role="status">
            {title}
          </div>
        )}
        {me >= 0 && playing && (
          <div className="sn-gear" ref={gear}>
            Nước
            <div className="sn-tank">
              <i ref={tank} />
            </div>
            <span className="sn-bag" aria-label={`Còn ${bag} bóng nước`}>
              {Array.from({ length: MAX_BALLOONS }, (_, i) => (
                <Icon key={i} kind="balloon" on={i < bag} size={22} />
              ))}
              {w.coat[me] > el && <Icon kind="coat" on size={22} />}
            </span>
          </div>
        )}
        {me >= 0 && playing && (
          <div className="sn-moods">
            {MOODS.map((x, i) => (
              <button key={x} type="button" title={x} aria-label={x} onClick={(e) => (cheer(i), e.currentTarget.blur())}>
                {x.split(' ')[0]}
              </button>
            ))}
          </div>
        )}
      </div>

      {s.phase === 'over' ? (
        <div className="sn-final">
          <p>{hint}</p>
          <ol>
            {order.map((p, i) => (
              <li key={p} style={{ '--tc': color(p) } as CSSProperties}>
                <b>{won.includes(p) ? '🏆' : i + 1}</b>
                <span>{name(p)}</span>
                <em>bị ướt sũng {s.downs[p]} lần</em>
                <strong>{s.score[p]}</strong>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div className="sn-ctl">
          <p className="sn-hint">{hint}</p>
          {me >= 0 && (
            <>
              <p className="sn-kbd">
                <kbd>W A S D</kbd> hoặc <kbd>← ↑ ↓ →</kbd> để chạy. Rê <b>chuột</b> để ngắm, giữ chuột trái để bắn, chuột phải hoặc <kbd>E</kbd> để ném bóng nước. Không có chuột thì giữ <kbd>Phím cách</kbd> để bắn. Phím <kbd>1</kbd> tới <kbd>6</kbd> để trêu nhau.
              </p>
              <div className="sn-touch">
                <div className="sn-pad" aria-label="Cần gạt di chuyển" {...padProps((q) => (go.current = q), () => (go.current = null), goKnob)}>
                  <i ref={goKnob}>🏃</i>
                </div>
                <button
                  type="button"
                  className="sn-throw"
                  aria-disabled={!bag || down}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return
                    e.preventDefault()
                    toss()
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  <Icon kind="balloon" on size={30} />
                  Ném {bag}
                </button>
                <div className="sn-pad sn-shoot" aria-label="Cần gạt bắn nước" {...padProps((q) => (stick.current = { ang: q ? Math.atan2(q.y, q.x) : null }), () => (stick.current = null), aimKnob)}>
                  <i ref={aimKnob}>🔫</i>
                </div>
              </div>
              <p className="sn-tip">Cần phải: kéo để ngắm và bắn, chạm giữ thì súng tự ngắm người gần nhất.</p>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** Hình nhỏ vẽ bằng đúng nét vẽ trên sân */
function Stamp({ w, h, draw, id }: { w: number; h: number; draw: (g: G) => void; id: string }) {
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
function Face({ seat, team }: { seat: number; team: number }) {
  return (
    <Stamp
      w={36}
      h={38}
      id={`${seat},${team}`}
      draw={(g) => {
        g.translate(18, 35)
        g.scale(29, 29)
        kid(g, seat, { dir: Math.PI / 2, walk: 0, wet: 0, main: team >= 0 ? TEAM_COLORS[team] : COLORS[seat], deep: team >= 0 ? TEAM_DEEP[team] : DEEP[seat], coat: false, fire: false, gun: false }, 700)
      }}
    />
  )
}
function Icon({ kind, on, size }: { kind: 'balloon' | 'coat'; on: boolean; size: number }) {
  return (
    <Stamp
      w={size}
      h={size}
      id={kind + on}
      draw={(g) => {
        g.globalAlpha = on ? 1 : 0.2
        g.translate(size / 2, size / 2)
        g.scale(size * 1.5, size * 1.5)
        if (kind === 'coat') raincoat(g)
        else balloon(g)
      }}
    />
  )
}
