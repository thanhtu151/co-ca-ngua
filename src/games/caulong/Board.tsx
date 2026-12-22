// Giao diện "Cầu Lông": canvas chạy bằng requestAnimationFrame; phím hoặc chuột cho máy tính, nút bấm cho điện thoại.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as PE } from 'react'
import type { BoardProps } from '../types'
import type { GArena } from '../../net/groom'
import { sfx } from '../../sound'
import { TEAM_NAMES } from '../keoco'
import { DOWN, UP, VIEW_H, VIEW_W, floatText, mark, net, player, scenery, shade, shuttle, skyArrow, spark, tag } from './art'
import { TEAM_COLORS } from './look'
import { SETTLE_MS, matchOf, winnerOf, type CLAction, type CLState } from './logic'
import { Brain, Pilot, jumpZ, predict, type Ctx, type MoveMsg, type NewEv } from './sim'
import { FULL_POWER, HALF, SEATS, SERVE_MS, SHOT, Sim, along, finished, sideOf, spawnX, type Ev, type World } from './world'
import './caulong.css'

export type CauLongBoardProps = BoardProps<CLState, CLAction> & {
  now: number
  getNow(): number
  driver: boolean // máy này chơi hộ ghế máy, ghế mất kết nối và chốt trận
  absent: number[] // ghế người thật đang mất kết nối
  arena(rid: string): GArena<MoveMsg, NewEv>
  clearArenas(keep: string): void
}

type Act = 'left' | 'right' | 'jump' | 'strong' | 'soft'
const KEYS: Record<string, Act> = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'jump', KeyW: 'jump', Space: 'strong', KeyJ: 'strong', KeyC: 'soft', KeyK: 'soft',
}
const SHOT_TEXT: Record<number, string> = { [SHOT.smash]: 'ĐẬP!', [SHOT.fire]: 'ĐẬP LỬA!', [SHOT.drop]: 'Bỏ nhỏ', [SHOT.net]: 'Gài lưới' }
const STEP = 16
const SWING = 380
const ABSENT_MS = 3_000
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
  shown: Map<number, { x: number; run: number; sw: number; high: boolean }>
  heard: Set<string>
  born: number // lúc mở trận trên máy này
  simT: number
  shake: number
  trail: { x: number; y: number }[]
  /** Cú đánh tới trễ thì cầu bay bù dần thay vì nhảy cóc */
  lag: number
  flying: string
  endedAt: number
}

export function CauLongBoard({ state: s, seats, mySeat, now, getNow, driver, absent, onAction, arena, clearArenas }: CauLongBoardProps) {
  const me = s.players.includes(mySeat) ? mySeat : -1
  const playing = s.phase === 'play'
  const el = now - s.t0
  const name = (p: number) => (p === me ? 'Bạn' : seats[p]?.name || `Người chơi ${p + 1}`)
  const mates = (team: number) => s.players.filter((p) => s.team[p] === team)
  const solo = s.players.length === 2
  const teamName = (team: number) => (solo ? name(mates(team)[0]) : TEAM_NAMES[team])

  const live = useRef<Live | null>(null)
  const held = useRef<Act[]>([])
  const pad = useRef(0)
  const canvas = useRef<HTMLCanvasElement>(null)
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
    const net = arena(s.rid)
    const t = getNow() - s.t0
    const L: Live = {
      rid: s.rid, net, sim: new Sim(matchOf(cur.current.s)), evs: [], moves: new Map(), pilots: new Map(), brains: new Map(), shown: new Map(), heard: new Set(),
      born: t, simT: Math.max(0, t), shake: 0, trail: [], lag: 0, flying: '', endedAt: 0,
    }
    live.current = L
    const offE = net.onEvents((all) => {
      L.evs = all.filter((e) => e && e.s >= 0 && e.s < SEATS && [e.t, e.k, e.n, e.x, e.y, e.u, e.v].every(Number.isFinite))
      L.sim.setEvents(L.evs)
    })
    const offM = net.onMoves((seat, m) => void L.moves.set(seat, m))
    setReady(s.rid)
    return () => {
      offE()
      offM()
    }
  }, [arena, getNow, s.rid, s.t0, s.target, s.first, roster])
  useEffect(() => {
    if (driver) clearArenas(s.rid)
  }, [driver, clearArenas, s.rid])

  const where = useCallback((L: Live, w: World, p: number, t: number): number => {
    const own = L.pilots.get(p)
    if (own && own.k === w.k) return own.x
    const msg = L.moves.get(p)
    return msg && msg.k === w.k ? predict(L.sim.m, p, msg, t) : spawnX(L.sim.m, w.k, w.server, p)
  }, [])

  const ctxAt = useCallback(
    (L: Live, t: number): Ctx => ({
      match: L.sim.m,
      world: () => L.sim.at(t),
      emit: (e) => L.net.emit(e),
      send: (seat, m) => L.net.move(seat, m),
      pos: (p) => where(L, L.sim.at(t), p, t),
    }),
    [where],
  )

  const wish = () => pad.current || Number(held.current.includes('right')) - Number(held.current.includes('left'))

  // ---- bước mô phỏng cho các ghế do máy này điều khiển
  const simulate = useCallback(
    (at: number) => {
      const L = live.current
      const { s, me, driver, playing } = cur.current
      if (!L || L.rid !== s.rid || !playing) return
      const end = at - s.t0
      let guard = 0
      while (L.simT < end && guard++ < 400) {
        const dt = Math.min(STEP, end - L.simT)
        const t = L.simT + dt
        L.simT = t
        const ctx = ctxAt(L, t)
        for (const p of s.players) {
          const isBot = s.bots.includes(p)
          const gone = (away.current.get(p) ?? Infinity) + ABSENT_MS < at
          // mở lại trang giữa trận: chờ tin cũ về rồi mới chơi tiếp
          const back = L.born <= 0 || t > L.born + 1_200
          if (!(back && (p === me || (driver && (isBot || gone))))) {
            L.pilots.delete(p)
            L.brains.delete(p)
            continue
          }
          let pilot = L.pilots.get(p)
          if (!pilot) L.pilots.set(p, (pilot = new Pilot(p, where(L, ctx.world(), p, t), ctx.world().k)))
          if (p === me) pilot.step(ctx, t, dt, wish(), Math.random)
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

  const act = useCallback(
    (a: Act) => {
      const L = live.current
      const { me, playing } = cur.current
      const pilot = L?.pilots.get(me)
      if (!L || !pilot || !playing) return
      simulate(getNow())
      const ctx = ctxAt(L, L.simT)
      if (a === 'jump') pilot.jump(ctx.world(), L.simT)
      else if (pilot.swing(ctx, L.simT, a === 'strong', Math.random)) sfx.whoosh()
    },
    [ctxAt, getNow, simulate],
  )

  // ---- phím
  useEffect(() => {
    if (me < 0) return
    const down = (e: KeyboardEvent) => {
      const a = KEYS[e.code]
      // hết trận thì trả phím lại cho trang
      if (!a || e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || !cur.current.playing) return
      e.preventDefault()
      if (e.repeat) return
      if (a === 'left' || a === 'right') held.current = [...held.current.filter((x) => x !== a), a]
      else act(a)
    }
    const up = (e: KeyboardEvent) => {
      held.current = held.current.filter((x) => x !== KEYS[e.code])
    }
    const off = () => {
      held.current = []
      pad.current = 0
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
  }, [me, act])

  // ---- nút trên điện thoại: miết ngón tay giữa hai nửa để đổi hướng
  const padEl = useRef<HTMLDivElement>(null)
  const steer = (e: PE<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    pad.current = e.clientX < r.left + r.width / 2 ? -1 : 1
    e.currentTarget.dataset.go = String(pad.current)
  }
  const letGo = () => {
    pad.current = 0
    if (padEl.current) padEl.current.dataset.go = '0'
  }
  const button = (a: Act, cls: string, label: string, sub: string) => (
    <button
      type="button"
      className={'cl-btn ' + cls}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        act(a)
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {label}
      <small>{sub}</small>
    </button>
  )

  // ---- vào giờ chơi: rời ô chat để phím không gõ vào đó, cuộn cho thấy cả sân
  const started = playing && el >= 0
  useEffect(() => {
    if (!playing) return
    root.current?.scrollIntoView({ block: 'nearest' })
  }, [playing, s.rid])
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
      const { s, me } = cur.current
      if (!cv || !L || L.rid !== s.rid) return
      const px = Math.round(cv.clientWidth * Math.min(2, window.devicePixelRatio || 1))
      if (!px) return
      const u = px / VIEW_W
      const h = Math.round(u * VIEW_H)
      if (cv.width !== px || cv.height !== h) {
        cv.width = px
        cv.height = h
      }
      if (base?.px !== px) {
        const c = document.createElement('canvas')
        c.width = px
        c.height = h
        const bg = c.getContext('2d')!
        bg.setTransform(u, 0, 0, u, (VIEW_W / 2) * u, UP * u)
        scenery(bg)
        base = { px, c }
      }
      const t = at - s.t0
      const w = L.sim.at(t)
      const g = cv.getContext('2d')!
      const f = w.flight

      // tiếng: mỗi cú đánh kêu một lần, kể cả khi tin tới trễ
      if (f && !L.heard.has(f.e.id)) {
        L.heard.add(f.e.id)
        if (t - f.t0 < 1_200) {
          const hard = f.e.c === SHOT.fire ? 1 : f.e.c === SHOT.smash ? 0.85 : f.e.c === SHOT.drop || f.e.c === SHOT.net || f.e.c === SHOT.short ? 0.1 : 0.45
          sfx.pock(hard)
          if (hard > 0.8) L.shake = f.e.c === SHOT.fire ? 1 : 0.5
        }
      }
      if (w.done && !L.heard.has('d' + w.k)) {
        L.heard.add('d' + w.k)
        if (t - w.done.t < 1_200) {
          if (me >= 0 && s.team[me] !== w.done.team) sfx.plop()
          else sfx.home()
        }
      }
      L.shake = Math.max(0, L.shake - dt * 4)
      const sh = calm ? 0 : L.shake * 0.06

      g.setTransform(1, 0, 0, 1, 0, 0)
      g.drawImage(base.c, 0, 0)
      g.setTransform(u, 0, 0, u, (VIEW_W / 2 + Math.sin(pt / 17) * sh) * u, (UP + Math.cos(pt / 13) * sh) * u)
      const put = (x: number, y: number, fn: () => void) => {
        g.save()
        g.translate(x, y)
        fn()
        g.restore()
      }

      // cầu
      const hot = f?.e.c === SHOT.fire
      let ball: { x: number; y: number } | null = null
      let ang = 0
      if (f) {
        if (L.flying !== f.e.id) {
          L.flying = f.e.id
          L.trail = []
          L.lag = L.pilots.has(f.e.s) ? 0 : Math.min(300, Math.max(0, t - f.t0))
        }
        L.lag = Math.max(0, L.lag - dt * 550)
        const ms = Math.min(f.path.ms, Math.max(0, t - f.t0 - L.lag))
        ball = along(f.path, ms)
        const a = along(f.path, Math.max(0, ms - 16))
        const b = along(f.path, ms + 1)
        ang = ms >= f.path.ms ? (f.e.u > 0 ? 0.5 : Math.PI - 0.5) : Math.atan2(-(b.y - a.y), b.x - a.x)
        if (ms < f.path.ms) {
          L.trail.push(ball)
          if (L.trail.length > 12) L.trail.shift()
        } else L.trail.shift()
        const stuck = f.path.net >= 0 ? ms - f.path.net : -1
        net(g, stuck >= 0 && stuck < 700 ? Math.sin(stuck / 45) * 0.14 * (1 - stuck / 700) * Math.sign(f.e.u) : 0)
        shade(g, ball.x, Math.max(0.07, 0.17 - ball.y * 0.02))
        if (!w.done && f.path.net < 0) mark(g, f.path.land, TEAM_COLORS[s.team[f.e.s]], pt)
      } else net(g, 0)

      // người
      const crowd = s.players.length > 2
      // màn hình nhỏ thì vẽ người và cầu to hơn cho dễ nhìn
      const big = cv.clientWidth < 520 ? 1.28 : 1
      const order = [...s.players].sort((a, b) => Number(a === me) - Number(b === me))
      const winner = s.phase === 'over' ? winnerOf(s) : w.over >= 0 ? (w.score[1] > w.score[0] ? 1 : 0) : -1
      const labels: (() => void)[] = []
      for (const p of order) {
        const team = s.team[p]
        const goal = where(L, w, p, t)
        const own = L.pilots.get(p)
        const msg = L.moves.get(p)
        const fresh = msg && msg.k === w.k ? msg : null
        let v = L.shown.get(p)
        if (!v) L.shown.set(p, (v = { x: goal, run: 0, sw: -1, high: true }))
        const old = v.x
        // đầu pha cầu mọi người đi về chỗ chứ không nhảy cóc
        const far = goal - v.x
        const max = dt * (t - w.start < 900 ? 7 : own ? 60 : 9)
        v.x += Math.abs(far) <= max ? far : Math.sign(far) * max
        const speed = Math.abs(v.x - old) / Math.max(0.001, dt)
        v.run = speed > 0.6 ? v.run + dt * 13 : 0
        const z = own ? own.z(t) : fresh ? jumpZ(fresh.j, t) : 0
        const sw = Math.max(own ? own.w : fresh ? fresh.w : -1, f && f.e.s === p ? f.t0 : -1)
        if (sw >= 0 && sw !== v.sw && sw > v.sw - 200) {
          const y = f && f.e.s === p && f.t0 >= sw - 250 ? f.e.y : ball ? ball.y : 0
          if (sw > v.sw + 200) v.high = y > 1.35 + z
          v.sw = sw
        }
        const swing = v.sw >= 0 && t - v.sw < SWING && t >= v.sw ? (t - v.sw) / SWING : -1
        const hold = !w.n && w.server === p && playing
        const upset = w.done && t - w.done.t < 1_700 ? w.done.team !== team : false
        const cheer = winner === team || (w.done && w.done.team === team && t - w.done.t < 1_700)
        const lane = crowd ? (s.players.filter((q) => s.team[q] === team)[0] === p ? 0.12 : -0.12) : 0
        const x = v.x
        shade(g, x, 0.3 - z * 0.1)
        put(x, lane - z, () => {
          g.scale(big, big)
          player(g, p, team, { face: -sideOf(team), run: v.run, air: z > 0.05, swing, high: v.high, hold, mood: cheer && !v.run ? 'win' : winner >= 0 || upset ? 'sad' : 'play', fire: w.power[p] >= FULL_POWER }, pt + p * 370)
        })
        // hai người cùng đội đứng sát nhau thì xếp tên so le
        const up = s.players.some((q) => q < p && s.team[q] === team && Math.abs((L.shown.get(q)?.x ?? 99) - x) < 1.3) ? 0.38 : 0
        labels.push(() => put(x, lane - z - up, () => tag(g, p === me ? 'Bạn' : (names.current[p] || '').slice(0, 10), p === me ? '#3a2412' : TEAM_COLORS[team], -1.78 * big)))
        if (hold) {
          const q = -sideOf(team)
          put(x + q * 0.4 * big, lane - 0.72 * big, () => shuttle(g, Math.PI / 2, false))
        }
      }
      labels.forEach((fn) => fn())

      if (ball) {
        const smash = hot || f!.e.c === SHOT.smash
        L.trail.forEach((q, i) => {
          const n = L.trail[i + 1]
          if (!n) return
          g.beginPath()
          g.moveTo(q.x, -q.y)
          g.lineTo(n.x, -n.y)
          g.lineCap = 'round'
          g.lineWidth = (smash ? 0.24 : 0.11) * ((i + 1) / L.trail.length)
          g.strokeStyle = hot ? `rgba(255,${110 + i * 8},30,.85)` : `rgba(255,255,255,${smash ? 0.8 : 0.55})`
          g.stroke()
        })
        const { x, y } = ball
        if (y > UP - 0.25) skyArrow(g, x)
        put(x, -y, () => {
          g.scale(1.12 * big, 1.12 * big)
          shuttle(g, ang, hot)
        })
        const age = t - f!.t0
        if (age < 260) put(f!.e.x, -f!.e.y, () => spark(g, Math.max(0, age) / 260, smash))
        const text = SHOT_TEXT[f!.e.c]
        if (text && age < 800) put(f!.e.x, -f!.e.y, () => floatText(g, text, smash ? '#e2483d' : '#1f7a4a', Math.max(0, age) / 800))
      }
    }
    raf = requestAnimationFrame(frame)
    // thẻ bị ẩn thì requestAnimationFrame dừng, nhân vật vẫn phải chịu luật chơi
    const iv = setInterval(() => document.hidden && simulate(getNow()), 100)
    return () => {
      cancelAnimationFrame(raf)
      clearInterval(iv)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getNow, simulate, where])

  // ---- chốt trận: máy điều khiển làm ngay, máy khác dự phòng
  useEffect(() => {
    const L = live.current
    if (!L || L.rid !== s.rid || !playing || (me < 0 && !driver) || L.sim.over < 0) return
    if (el < L.sim.over + SETTLE_MS + (driver ? 0 : 4_000) || now < L.endedAt + 1_500) return
    L.endedAt = now
    onAction({ t: 'end', rid: s.rid, now, ...L.sim.stats() })
  }, [now, el, s, me, playing, driver, onAction])

  // móc cho kiểm thử tự động
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>
    w.__ccnCau = () => {
      const L = live.current
      if (!L) return null
      const t = getNow() - s.t0
      const world = L.sim.at(t)
      const f = world.flight
      return { t, rid: L.rid, evs: L.evs, world: { ...world, flight: f && { s: f.e.s, t0: f.t0, end: f.end, land: f.path.land } }, ball: f && along(f.path, t - f.t0), stats: L.sim.stats(), pos: Object.fromEntries(s.players.map((p) => [p, where(L, world, p, t)])) }
    }
    return () => void delete w.__ccnCau
  }, [getNow, s, where])

  // ---- chữ. React vẽ lại 4 lần mỗi giây theo now nên đọc thẳng sân lúc này
  const blank = useMemo(() => new Sim({ players: roster.split(',').map(Number), team: [0, 1, 0, 1], target: s.target, first: s.first, level: 1 }).at(-1), [roster, s.first, s.target])
  // eslint-disable-next-line react-hooks/refs
  const L = ready === s.rid ? live.current : null
  const w = L ? L.sim.at(el) : blank
  const score = playing ? w.score : s.score
  const over = s.phase === 'over'
  const win = over ? winnerOf(s) : -1
  const myTeam = me >= 0 ? s.team[me] : -1
  // còn một điểm là thắng
  const near = [0, 1].map((k) => finished(k ? [score[0], score[1] + 1] : [score[0] + 1, score[1]], s.target))
  const names2 = (team: number) => mates(team).map(name).join(' + ')

  let title = ''
  let sub = ''
  if (count > 0) title = count > 3 ? `${name(w.server)} giao cầu trước!` : String(count)
  else if (over) title = `🏆 ${teamName(win)} thắng!`
  else if (w.done) {
    title = w.over >= 0 ? `🏆 ${teamName(w.done.team)} thắng!` : `${teamName(w.done.team)} được điểm!`
    sub = w.done.why === 'in' ? 'Cầu chạm sân' : w.done.why === 'out' ? 'Cầu ra ngoài' : 'Cầu mắc lưới'
    if (w.n >= 8) sub += `, pha cầu ${w.n} cú`
  } else if (started && !w.n && (near[0] || near[1]) && el - w.start < 1_800) title = 'Điểm quyết định!'

  let hint = 'Bạn đang xem trận này.'
  if (me >= 0) {
    if (over) hint = win === myTeam ? 'Tay vợt số một xóm là đây!' : 'Tiếc quá, ván sau gỡ nhé!'
    else if (el < 0) hint = `Sân của bạn ở bên ${myTeam ? 'phải' : 'trái'}. Chạy tới vòng tròn, chờ cầu vào tầm vợt rồi đánh.`
    else if (!w.n && w.server === me) hint = `Bạn giao cầu: Mạnh để giao sâu, Nhẹ để giao ngắn (tự giao sau ${Math.max(0, Math.ceil((w.start + SERVE_MS - el) / 1000))} giây).`
    else if (w.power[me] >= FULL_POWER) hint = 'Đầy lực rồi! Nhảy lên đánh Mạnh để đập lửa.'
    else if (w.flight && !w.done && s.team[w.flight.e.s] !== myTeam && Math.abs(w.flight.path.land) > HALF - 0.3) hint = 'Cầu bay rất sâu, ra ngoài vạch thì cứ để rơi!'
    else hint = 'Nhảy rồi đánh Mạnh là đập cầu. Đối thủ đứng xa lưới thì đánh Nhẹ để bỏ nhỏ.'
  }

  return (
    <div className="cl" ref={root}>
      <div className="cl-top">
        {[0, 1].map((team) => (
          <div key={team} className={`cl-team ${team ? 'cl-right' : ''}`} style={{ '--tc': TEAM_COLORS[team] } as CSSProperties}>
            <div className="cl-who">
              {mates(team).map((p) => (
                <span key={p}>
                  <b>{name(p)}</b>
                  {playing && w.server === p && <i title="Đang giao cầu">🏸</i>}
                  <em className={w.power[p] >= FULL_POWER ? 'cl-full' : ''} aria-label={`Lực ${w.power[p]} trên ${FULL_POWER}`}>
                    {Array.from({ length: FULL_POWER }, (_, i) => (
                      <u key={i} className={i < w.power[p] ? 'on' : ''} />
                    ))}
                  </em>
                </span>
              ))}
            </div>
            <strong key={score[team]}>{score[team]}</strong>
          </div>
        ))}
        <div className="cl-goal">chạm {s.target}</div>
      </div>

      <div className="cl-field">
        <canvas
          ref={canvas}
          role="img"
          aria-label="Sân cầu lông"
          style={{ aspectRatio: `${VIEW_W} / ${UP + DOWN}`, '--ar': VIEW_W / VIEW_H } as CSSProperties}
          onPointerDown={(e) => {
            if (e.pointerType !== 'mouse' || me < 0 || !playing || e.button === 1) return
            e.preventDefault()
            if (typing(document.activeElement)) (document.activeElement as HTMLElement).blur()
            act(e.button === 2 ? 'soft' : 'strong')
          }}
          onContextMenu={(e) => me >= 0 && playing && e.preventDefault()}
        />
        {title && (
          <div key={title} className={`cl-title ${count > 0 && count <= 3 ? 'cl-count' : ''}`} role="status">
            {title}
            {sub && <small>{sub}</small>}
          </div>
        )}
      </div>

      {over ? (
        <div className="cl-final">
          <p>{hint}</p>
          <ol>
            {[win, 1 - win].map((team, i) => (
              <li key={team} style={{ '--tc': TEAM_COLORS[team] } as CSSProperties}>
                <b>{i ? '🥈' : '🏆'}</b>
                <span>{names2(team)}</span>
                <em>{mates(team).map((p) => `${solo ? '' : name(p) + ' '}ghi ${s.wins[p]} điểm`).join(', ')}</em>
                <strong>{s.score[team]}</strong>
              </li>
            ))}
          </ol>
          <p className="cl-long">Pha cầu dài nhất: {s.longest} cú đánh</p>
        </div>
      ) : (
        <div className="cl-ctl">
          <p className="cl-hint">{hint}</p>
          {me >= 0 && (
            <>
              <p className="cl-kbd">
                <kbd>←</kbd> <kbd>→</kbd> chạy, <kbd>↑</kbd> nhảy (hoặc <kbd>A</kbd> <kbd>D</kbd> <kbd>W</kbd>). <kbd>Phím cách</kbd> hoặc <kbd>J</kbd> đánh mạnh, <kbd>C</kbd> hoặc <kbd>K</kbd> đánh nhẹ. Chuột trái, chuột phải cũng được.
              </p>
              <div className="cl-touch">
                <div
                  ref={padEl}
                  className="cl-pad"
                  aria-label="Chạy trái, phải"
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
                  <i>◀</i>
                  <i>▶</i>
                </div>
                <div className="cl-acts">
                  {button('jump', 'cl-jump', 'Nhảy', '')}
                  {button('soft', 'cl-soft', 'Nhẹ', 'bỏ nhỏ')}
                  {button('strong', 'cl-strong', 'Mạnh', 'sâu, đập')}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
