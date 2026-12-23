// Giao diện "Cầu Lông": canvas chạy bằng requestAnimationFrame; phím hoặc chuột cho máy tính, nút bấm cho điện thoại.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as PE } from 'react'
import type { BoardProps } from '../types'
import type { GArena } from '../../net/groom'
import { sfx } from '../../sound'
import { TEAM_NAMES } from '../keoco'
import { getItem, setItem } from '../../storage'
import { webglAvailable } from '../../board3d/webgl'
import { UP, VIEW_H, VIEW_W, scenery } from './art'
import { TEAM_COLORS } from './look'
import { KING, SETTLE_MS, lineup, matchOf, winnerOf, type CLAction, type CLState } from './logic'
import { flat, overlay } from './paint'
import type { Court3D, View } from './scene3d'
import { flatLane, type Actor, type Ball, type FunView, type Stage } from './stage'
import { Coach, Walker, spotOf, sweetIn, type Go } from './assist'
import { Brain, Pilot, gap, jumpZ, predictAt, reachOf, type ArenaEv, type Ctx, type MoveMsg } from './sim'
import { FULL_POWER, FUN, HALF, LONG2, SEATS, SERVE_MS, SERVE_WAIT, SHORT, SHOT, Sim, along, boxZ, finished, sideOf, spawnAt, spawnX, wideOf, type Ev, type Fun, type World } from './world'
import './caulong.css'

export type CauLongBoardProps = BoardProps<CLState, CLAction> & {
  now: number
  getNow(): number
  driver: boolean // máy này chơi hộ ghế máy, ghế mất kết nối và chốt trận
  absent: number[] // ghế người thật đang mất kết nối
  arena(rid: string): GArena<MoveMsg, ArenaEv>
  clearArenas(keep: string): void
}

type Act = 'left' | 'right' | 'up' | 'down' | 'jump' | 'strong' | 'soft'
const KEYS: Record<string, Act> = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'jump', KeyW: 'jump', Space: 'strong', KeyJ: 'strong', KeyC: 'soft', KeyK: 'soft',
}
/** Sân thật chạy bốn hướng nên phím lên, xuống để chạy, nhảy chuyển sang phím khác */
const KEYS4: Record<string, Act> = { ...KEYS, ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', KeyX: 'jump', KeyL: 'jump' }
const SHOT_TEXT: Record<number, string> = { [SHOT.smash]: 'ĐẬP!', [SHOT.fire]: 'ĐẬP LỬA!', [SHOT.drop]: 'Bỏ nhỏ', [SHOT.net]: 'Gài lưới' }
const EMOTES = ['😂', '👏', '😭', '🔥']
const FUN_GAP = 700
const FLY_MS = 550
const FUN_MS = 3_200
/** Chỗ người chờ sân đứng xem, sau sân */
const STANDS = [-4.55, 4.2, -2.5, 2.3, -1.05, 1.1]
const STEP = 16
const SWING = 380
const ABSENT_MS = 3_000
/** Cách xem sân: ba góc máy 3D, hoặc sân vẽ phẳng */
type Mode = 'mat' | 'vai' | 'rong' | '2d'
const MODES: [Mode, string][] = [['vai', 'Sau lưng'], ['mat', 'Góc nhìn thứ nhất'], ['rong', 'Toàn sân'], ['2d', 'Vẽ phẳng']]
const MODE_KEY = 'ccn_cau_view'
const AUTO_KEY = 'ccn_cau_tuchay'
/** Vuốt trên nút đánh: đi quá chừng này (px) là chọn góc, chờ tối đa chừng này rồi đánh thẳng */
const SWIPE_PX = 14
const SWIPE_MS = 150
/** Cầu đập tới nhanh thì không chờ lâu được */
const SWIPE_FAST_MS = 80
/** Hết giờ chờ mà ngón tay đã nhích chừng này thì vẫn tính là đang vuốt */
const SWIPE_MIN = 5
/** Vòng quanh nút đánh khép dần trong chừng này trước khi cầu vào đúng tâm vợt */
const RING_MS = 700
/** Người chơi chưa chọn thì máy quá yếu tự về sân phẳng, nhớ tới khi tải lại trang */
let tired = false
const isWeak = () => {
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }
  return { tiny: (n.deviceMemory ?? 8) <= 2 || !!n.connection?.saveData, phone: window.matchMedia('(pointer: coarse)').matches }
}
/** Góc máy thật sự dùng. Người đang xem và ván luật cũ (chỉ chạy trái phải) thì đứng chéo bên hông sân. */
const viewOf = (mode: Mode, real: boolean, me: number): View | '2d' => (mode === '2d' || mode === 'rong' ? mode : real && me >= 0 ? (mode === 'mat' ? 'mat' : 'lung') : 'vai')
/** Nhìn từ sau lưng hoặc từ mắt mình thì phím lên là chạy về phía lưới */
const ahead = (v: View | '2d') => v === 'mat' || v === 'lung'
/** Người chơi bật tự chạy đón cầu và chủ phòng có cho dùng */
const helped = (c: { s: CLState; auto: boolean }) => c.auto && !!c.s.real && !c.s.hand
function firstMode(): Mode {
  if (!webglAvailable()) return '2d'
  const saved = getItem(MODE_KEY)
  if (saved === 'mat' || saved === 'vai' || saved === 'rong' || saved === '2d') return saved
  return tired || isWeak().tiny ? '2d' : 'vai'
}
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

/** Mọi thứ đang diễn ra trong trận trên máy này */
interface Live {
  rid: string
  net: GArena<MoveMsg, ArenaEv>
  sim: Sim
  evs: Ev[]
  funs: Fun[]
  /** Lúc máy này thấy từng tương tác, để tin tới trễ vẫn hiện đủ */
  seen: Map<string, number>
  /** Hẹn giờ ghế máy đang chờ sân cổ vũ */
  fanAt: Map<number, number>
  moves: Map<number, MoveMsg>
  pilots: Map<number, Pilot>
  brains: Map<number, Brain>
  walker: Walker
  coach: Coach
  shown: Map<number, { x: number; z: number; run: number; sw: number; high: boolean }>
  heard: Set<string>
  born: number // lúc mở trận trên máy này
  simT: number
  shake: number
  trail: { x: number; y: number; z: number }[]
  /** Cú đánh tới trễ thì cầu bay bù dần thay vì nhảy cóc */
  lag: number
  flying: string
  endedAt: number
}

export function CauLongBoard({ state: s, seats, mySeat, now, getNow, driver, absent, onAction, arena, clearArenas }: CauLongBoardProps) {
  const me = s.players.includes(mySeat) ? mySeat : -1
  const here = me >= 0 || s.queue.includes(mySeat) // có ghế, dù đang chờ sân
  const playing = s.phase === 'play'
  const el = now - s.t0
  const name = (p: number) => (p === mySeat ? 'Bạn' : seats[p]?.name || `Người chơi ${p + 1}`)
  const mates = (team: number) => s.players.filter((p) => s.team[p] === team)
  const solo = s.players.length === 2
  const teamName = (team: number) => (solo ? name(mates(team)[0]) : TEAM_NAMES[team])

  const live = useRef<Live | null>(null)
  const held = useRef<Act[]>([])
  const pad = useRef({ x: 0, y: 0 })
  const swipe = useRef({ z: 0, until: 0 }) // góc vừa vuốt trên nút đánh
  const acts = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const glHost = useRef<HTMLDivElement>(null)
  const court = useRef<Court3D | null>(null)
  const [mode, setMode] = useState<Mode>(firstMode)
  const [auto, setAuto] = useState(() => getItem(AUTO_KEY) !== '0')
  const flipAuto = useCallback(() => {
    const on = getItem(AUTO_KEY) !== '0'
    setItem(AUTO_KEY, on ? '0' : '1')
    setAuto(!on)
  }, [])
  const away = useRef(new Map<number, number>()) // ghế mất kết nối từ lúc nào
  const [ready, setReady] = useState('') // trận nào đã mở đường tin
  const names = useRef<string[]>([])

  // giá trị mới nhất cho vòng lặp, để vòng lặp không phải dựng lại mỗi lần React vẽ
  const cur = useRef({ s, me, mySeat, driver, playing, mode, auto })
  useEffect(() => {
    cur.current = { s, me, mySeat, driver, playing, mode, auto }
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
      rid: s.rid, net, sim: new Sim(matchOf(cur.current.s)), evs: [], funs: [], seen: new Map(), fanAt: new Map(), moves: new Map(), pilots: new Map(), brains: new Map(), walker: new Walker(), coach: new Coach(), shown: new Map(), heard: new Set(),
      born: t, simT: Math.max(0, t), shake: 0, trail: [], lag: 0, flying: '', endedAt: 0,
    }
    live.current = L
    const offE = net.onEvents((all) => {
      const evs: Ev[] = []
      const funs: Fun[] = []
      for (const e of all) {
        if (!e || !(e.s >= 0 && e.s < SEATS)) continue
        if ('f' in e) {
          if ([e.t, e.f, e.to].every(Number.isFinite)) funs.push(e)
        } else if ([e.t, e.k, e.n, e.x, e.y, e.u, e.v].every(Number.isFinite)) evs.push(e)
      }
      const at = getNow() - cur.current.s.t0
      for (const f of funs) if (!L.seen.has(f.id)) L.seen.set(f.id, at - f.t > 2_500 ? -1e9 : at)
      L.evs = evs
      L.funs = funs
      L.sim.setEvents(evs, funs)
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

  const where = useCallback((L: Live, w: World, p: number, t: number): { x: number; z: number } => {
    const own = L.pilots.get(p)
    if (own && own.k === w.k) return { x: own.x, z: own.lane }
    const msg = L.moves.get(p)
    if (msg && msg.k === w.k) return predictAt(L.sim.m, p, msg, t)
    return L.sim.m.real ? spawnAt(L.sim.m, w, p) : { x: spawnX(L.sim.m, w.k, w.server, p), z: 0 }
  }, [])

  const ctxAt = useCallback(
    (L: Live, t: number): Ctx => ({
      match: L.sim.m,
      world: () => L.sim.at(t),
      emit: (e) => L.net.emit(e),
      send: (seat, m) => L.net.move(seat, m),
      pos: (p) => where(L, L.sim.at(t), p, t).x,
      lane: (p) => where(L, L.sim.at(t), p, t).z,
    }),
    [where],
  )

  /** Hướng theo màn hình (x sang phải, y lên trên) đổi ra hướng trên sân */
  const onCourt = useCallback((x: number, y: number): Go => {
    const { s, me, mode } = cur.current
    if (!ahead(viewOf(mode, true, me))) return { x, z: -y }
    const f = -sideOf(s.team[me])
    return { x: f * y, z: f * x }
  }, [])

  /** Hướng đang bấm bằng phím hoặc cần chạy */
  const wish = useCallback((): { x: number; z: number } => {
    const { s } = cur.current
    const on = (a: Act) => Number(held.current.includes(a))
    const x = pad.current.x || on('right') - on('left')
    const y = pad.current.y || on('up') - on('down')
    return s.real ? onCourt(x, y) : { x, z: 0 }
  }, [onCourt])

  const spotFor = useCallback(
    (L: Live, w: World, p: number, t: number): Go | null => {
      const pilot = L.pilots.get(p)
      return pilot ? spotOf(L.sim.m, w, pilot, t, (q) => where(L, w, q, t)) : null
    },
    [where],
  )

  // ---- bước mô phỏng cho các ghế do máy này điều khiển
  const simulate = useCallback(
    (at: number) => {
      const L = live.current
      const { s, me, driver, playing } = cur.current
      if (!L || L.rid !== s.rid || !playing) return
      const end = at - s.t0
      const s0 = L.sim.m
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
          if (!pilot) L.pilots.set(p, (pilot = new Pilot(p, where(L, ctx.world(), p, t).x, ctx.world().k, where(L, ctx.world(), p, t).z)))
          if (p === me) {
            const key = wish()
            const world = ctx.world()
            const spot = spotFor(L, world, p, t)
            pilot.aim = key.z || (swipe.current.until > at ? swipe.current.z : 0)
            const go = L.walker.step(s0, world, pilot, t, key, spot, helped(cur.current))
            L.coach.watch(s0, world, pilot, t, spot)
            pilot.step(ctx, t, dt, go.x, Math.random, go.z)
          }
          else {
            let b = L.brains.get(p)
            if (!b) L.brains.set(p, (b = new Brain(Math.random)))
            b.step(ctx, pilot, t, dt)
          }
        }
      }
      if (L.simT < end) L.simT = end
      // ghế máy đang chờ sân cũng cổ vũ, trêu người trên sân
      if (driver && end > 0)
        for (const p of s.queue) {
          if (!s.bots.includes(p)) continue
          const due = L.fanAt.get(p)
          if (due !== undefined && end < due) continue
          L.fanAt.set(p, end + 5_000 + Math.random() * 9_000)
          if (due === undefined) continue
          const r = Math.random()
          const f = r < 0.45 ? FUN.cheer : r < 0.6 ? FUN.tomato : r < 0.72 ? FUN.flower : Math.floor(Math.random() * EMOTES.length)
          const to = f === FUN.cheer ? Math.floor(Math.random() * 2) : f >= FUN.tomato ? s.players[Math.floor(Math.random() * s.players.length)] : -1
          L.net.emit({ s: p, t: Math.floor(end), f, to })
        }
    },
    [ctxAt, where, wish, spotFor],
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

  // ---- cảm xúc, cổ vũ, ném đồ
  const funAt = useRef(0)
  const [cheer, setCheer] = useState({ k: -1, rid: '', team: -1 })
  const play = (f: number, to = -1) => {
    const L = live.current
    const at = getNow()
    const t = at - s.t0
    if (!L || L.rid !== s.rid || !here || t < 0 || at - funAt.current < FUN_GAP) return
    funAt.current = at
    L.net.emit({ s: mySeat, t: Math.floor(t), f, to })
    if (f === FUN.cheer) setCheer({ k: L.sim.at(t).k, rid: s.rid, team: to })
  }

  // ---- phím
  useEffect(() => {
    if (!here) return
    let busy = 0
    const down = (e: KeyboardEvent) => {
      const { s: st, me: seat, playing: on } = cur.current
      if (e.code === 'KeyR' && st.real && !st.hand && on && seat >= 0 && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !typing(e.target)) return flipAuto()
      const a = (cur.current.s.real ? KEYS4 : KEYS)[e.code]
      if (!a || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return
      // hết buổi thì trả phím lại cho trang, trừ lúc tay còn đang bấm dở; nút đang được chọn thì để phím cách bấm nút đó
      const { s, me, playing } = cur.current
      if (playing) busy = performance.now()
      if (s.phase === 'over' && performance.now() - busy > 2_500) return
      if (!(playing && me >= 0) && e.target instanceof HTMLButtonElement) return
      e.preventDefault()
      if (e.repeat || !playing || me < 0) return
      if (a === 'left' || a === 'right' || a === 'up' || a === 'down') held.current = [...held.current.filter((x) => x !== a), a]
      else act(a)
    }
    const up = (e: KeyboardEvent) => {
      held.current = held.current.filter((x) => x !== KEYS4[e.code])
    }
    const off = () => {
      held.current = []
      pad.current = { x: 0, y: 0 }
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
  }, [me, here, act, flipAuto])

  // ---- nút trên điện thoại: miết ngón tay giữa hai nửa để đổi hướng
  const padEl = useRef<HTMLDivElement>(null)
  const steer = (e: PE<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const [dx, dy] = [e.clientX - r.left - r.width / 2, r.top + r.height / 2 - e.clientY]
    if (!s.real) pad.current = { x: dx < 0 ? -1 : 1, y: 0 }
    else if (Math.hypot(dx, dy) < 10) pad.current = { x: 0, y: 0 }
    else {
      const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
      pad.current = { x: Math.round(Math.cos(a)), y: Math.round(Math.sin(a)) }
    }
    e.currentTarget.dataset.go = String(pad.current.x)
    e.currentTarget.dataset.up = String(pad.current.y)
  }
  const letGo = () => {
    pad.current = { x: 0, y: 0 }
    if (padEl.current) Object.assign(padEl.current.dataset, { go: '0', up: '0' })
  }
  /** Luật sân thật: chờ xem ngón tay có vuốt không rồi mới đánh, để kịp chọn góc */
  const press = useRef<{ a: Act; id: number; x: number; y: number; dx: number; dy: number; timer: number } | null>(null)
  const fire = () => {
    const p = press.current
    if (!p) return
    press.current = null
    clearTimeout(p.timer)
    const { z } = onCourt(p.dx, p.dy)
    if (Math.abs(z) >= SWIPE_MIN && Math.abs(z) >= Math.hypot(p.dx, p.dy) * 0.6) swipe.current = { z: Math.sign(z), until: getNow() + 260 }
    act(p.a)
  }
  useEffect(() => () => clearTimeout(press.current?.timer), [])
  const button = (a: Act, cls: string, label: string, sub: string) => (
    <button
      type="button"
      className={'cl-btn ' + cls}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        if (!s.real || a === 'jump') return act(a)
        fire() // ngón trước còn chờ thì đánh luôn
        const shot = live.current?.sim.at(getNow() - s.t0).flight?.e.c
        const wait = shot === SHOT.smash || shot === SHOT.fire ? SWIPE_FAST_MS : SWIPE_MS
        press.current = { a, id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, timer: window.setTimeout(fire, wait) }
      }}
      onPointerMove={(e) => {
        const p = press.current
        if (!p || p.id !== e.pointerId) return
        p.dx = e.clientX - p.x
        p.dy = p.y - e.clientY
        if (Math.hypot(p.dx, p.dy) >= SWIPE_PX) fire()
      }}
      onPointerUp={(e) => press.current?.id === e.pointerId && fire()}
      onPointerCancel={(e) => press.current?.id === e.pointerId && fire()}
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

  // ---- sân 3D: tải riêng sau khi vào game, trong lúc chờ hoặc nếu hỏng thì vẫn có sân phẳng
  const is3d = mode !== '2d'
  useEffect(() => {
    const host = glHost.current
    if (!is3d || !host) return
    let gone = false
    const back = () => {
      if (gone) return
      tired = true
      setMode('2d')
    }
    import('./scene3d')
      .then((m) => {
        if (gone) return
        court.current = new m.Court3D(host, isWeak().phone, () => !getItem(MODE_KEY) && back(), back)
      })
      .catch(back)
    return () => {
      gone = true
      court.current?.dispose()
      court.current = null
      host.replaceChildren()
    }
  }, [is3d])
  const nextMode = MODES[(MODES.findIndex((m) => m[0] === mode) + 1) % MODES.length]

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
      const { s, me, mySeat, mode, playing } = cur.current
      if (!cv || !L || L.rid !== s.rid) return
      const px = Math.round(cv.clientWidth * Math.min(2, window.devicePixelRatio || 1))
      if (!px) return
      const u = px / VIEW_W
      const h = Math.round(u * VIEW_H)
      if (cv.width !== px || cv.height !== h) {
        cv.width = px
        cv.height = h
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

      const small = cv.clientWidth < 520
      const view = viewOf(mode, !!s.real, me)
      const since = (id: string) => t - (L.seen.get(id) ?? -1e9)
      const label = (p: number, n: number) => (p === mySeat ? 'Bạn' : (names.current[p] || '').slice(0, n))

      // người chờ sân đứng sau sân, đội mình cổ vũ ghi điểm thì nhảy lên
      const fans = s.queue.map((p, i): Actor => {
        const x = STANDS[i % STANDS.length]
        const c = L.funs.filter((c) => c.s === p && c.f === FUN.cheer).pop()
        const team = c ? c.to : -1
        const glad = w.done ? w.done.team === team && t - w.done.t < 1_700 : !!c && since(c.id) < 900
        return {
          p, team: team < 0 ? 2 : team, x, up: 0, lane: 0, z: 0, face: x < 0 ? 1 : -1, run: 0, swing: -1, high: true, hold: false, mood: glad ? 'win' : 'play', fire: false,
          me: false, label: label(p, 8), tint: p === mySeat ? '#3a2412' : '#8a7a66', raise: false, splat: -1,
        }
      })

      // cầu
      let ball: Ball | null = null
      let stuck = -1
      if (f) {
        if (L.flying !== f.e.id) {
          L.flying = f.e.id
          L.trail = []
          L.lag = L.pilots.has(f.e.s) ? 0 : Math.min(300, Math.max(0, t - f.t0))
        }
        L.lag = Math.max(0, L.lag - dt * 550)
        const ms = Math.min(f.path.ms, Math.max(0, t - f.t0 - L.lag))
        const { x, y, z } = along(f.path, ms)
        const a = along(f.path, Math.max(0, ms - 16))
        const b = along(f.path, ms + 1)
        const moving = ms < f.path.ms
        if (moving) {
          L.trail.push({ x, y, z })
          if (L.trail.length > 12) L.trail.shift()
        } else L.trail.shift()
        if (f.path.net >= 0) stuck = ms - f.path.net
        const hot = f.e.c === SHOT.fire
        ball = {
          id: f.e.id, by: f.e.s, x, y, z, ang: moving ? Math.atan2(-(b.y - a.y), b.x - a.x) : f.e.u > 0 ? 0.5 : Math.PI - 0.5, q: ms / Math.max(1, f.path.ms), moving,
          hot, smash: hot || f.e.c === SHOT.smash, x0: f.e.x, y0: f.e.y, z0: f.e.z ?? 0, age: t - f.t0, text: SHOT_TEXT[f.e.c] ?? '', land: f.path.land, side: f.path.side,
        }
      }

      // người
      const crowd = s.players.length > 2
      const order = [...s.players].sort((a, b) => Number(a === me) - Number(b === me))
      const winner = s.phase !== 'play' ? winnerOf(s) : w.over >= 0 ? (w.score[1] > w.score[0] ? 1 : 0) : -1
      const actors = order.map((p): Actor => {
        const team = s.team[p]
        const goal = where(L, w, p, t)
        const own = L.pilots.get(p)
        const msg = L.moves.get(p)
        const fresh = msg && msg.k === w.k ? msg : null
        let v = L.shown.get(p)
        if (!v) L.shown.set(p, (v = { ...goal, run: 0, sw: -1, high: true }))
        const [old, oldZ] = [v.x, v.z]
        // đầu pha cầu mọi người đi về chỗ chứ không nhảy cóc
        const far = goal.x - v.x
        const farZ = goal.z - v.z
        const max = dt * (t - w.start < 900 ? 7 : own ? 60 : 9)
        v.x += Math.abs(far) <= max ? far : Math.sign(far) * max
        v.z += Math.abs(farZ) <= max ? farZ : Math.sign(farZ) * max
        const x = v.x
        const speed = Math.hypot(x - old, v.z - oldZ) / Math.max(0.001, dt)
        v.run = speed > 0.6 ? v.run + dt * 13 : 0
        const up = own ? own.z(t) : fresh ? jumpZ(fresh.j, t) : 0
        const sw = Math.max(own ? own.w : fresh ? fresh.w : -1, f && f.e.s === p ? f.t0 : -1)
        if (sw >= 0 && sw !== v.sw && sw > v.sw - 200) {
          const y = f && f.e.s === p && f.t0 >= sw - 250 ? f.e.y : ball ? ball.y : 0
          if (sw > v.sw + 200) v.high = y > 1.35 + up
          v.sw = sw
        }
        const upset = w.done && t - w.done.t < 1_700 ? w.done.team !== team : false
        const cheer = winner === team || (w.done && w.done.team === team && t - w.done.t < 1_700)
        const tomato = L.funs.filter((c) => c.f === FUN.tomato && c.to === p && since(c.id) > FLY_MS && since(c.id) < FLY_MS + FUN_MS).pop()
        return {
          p, team, x, up, z: v.z, lane: s.real ? flatLane(v.z) : crowd ? (s.players.filter((q) => s.team[q] === team)[0] === p ? 0.12 : -0.12) : 0, face: -sideOf(team), run: v.run,
          swing: v.sw >= 0 && t - v.sw < SWING && t >= v.sw ? (t - v.sw) / SWING : -1, high: v.high, hold: !w.n && w.server === p && playing,
          mood: cheer && !v.run ? 'win' : winner >= 0 || upset ? 'sad' : 'play', fire: w.power[p] >= FULL_POWER, me: p === me, label: label(p, 10), tint: p === me ? '#3a2412' : TEAM_COLORS[team],
          // hai người cùng đội đứng sát nhau thì xếp tên so le
          raise: s.players.some((q) => q < p && s.team[q] === team && Math.abs((L.shown.get(q)?.x ?? 99) - x) < 1.3 && !ahead(view)),
          splat: tomato ? (since(tomato.id) - FLY_MS) / FUN_MS : -1,
        }
      })

      // đồ ném, bong bóng cảm xúc
      const funs: FunView[] = []
      const show = (c: Fun, kind: FunView['kind'], p: number, text = '', color = '') => funs.push({ id: c.id, kind, from: c.s, to: c.to, text, color, flower: c.f === FUN.flower, p })
      for (const c of L.funs) {
        const age = since(c.id)
        if (age < 0 || age > FLY_MS + FUN_MS) continue
        if (c.f < EMOTES.length) {
          const later = L.funs.some((q) => q.s === c.s && q.f < EMOTES.length && since(q.id) < age)
          if (age < 2_200 && !later) show(c, 'emote', age / 2_200, EMOTES[c.f])
        } else if (c.f === FUN.cheer) {
          if (age < 1_100) show(c, 'cheer', age / 1_100, 'Cố lên!', TEAM_COLORS[c.to] ?? '#3a2412')
        } else if (age < FLY_MS) show(c, 'throw', age / FLY_MS)
        else {
          if (!L.heard.has('x' + c.id)) {
            L.heard.add('x' + c.id)
            if (c.f === FUN.flower) sfx.home()
            else sfx.splash()
          }
          if (c.f === FUN.flower && age < FLY_MS + 1_100) show(c, 'thanks', (age - FLY_MS) / 1_100, '🌹 Hay quá!', '#d6336c')
        }
      }

      const m = L.sim.m
      const mine = me >= 0 ? L.pilots.get(me) : undefined
      let guide: Stage['guide'] = null
      const spot = mine && s.real ? spotFor(L, w, me, t) : null
      if (mine && spot && f) {
        const [dx, dz] = [spot.x - mine.x, spot.z - mine.lane]
        const q = ahead(view) ? -sideOf(s.team[me]) : 0
        const c = along(f.path, t - f.t0)
        const near = helped(cur.current) || Math.hypot(dx, dz) < 0.5
        const wait = sweetIn(m, w, me, near ? spot.x : mine.x, near ? spot.z : mine.lane, t)
        guide = { at: view === 'lung' ? -2.1 : 0, x: q ? q * dz : dx, y: q ? q * dx : -dz, hit: c.x * sideOf(s.team[me]) > 0.03 && gap(m, me, mine.x, mine.z(t), c, c.z - mine.lane) < reachOf(m) - 0.1, ring: wait < 0 || wait > RING_MS ? -1 : wait / RING_MS }
      }
      // nút đánh sáng khi đánh được, vòng quanh nút khép dần tới đúng nhịp
      const bt = acts.current
      if (bt) {
        const go = s.real && playing && ((!w.n && w.server === me && t >= w.start + SERVE_WAIT) || guide?.hit)
        bt.dataset.hit = go ? '1' : '0'
        bt.style.setProperty('--ring', String(guide && guide.ring >= 0 ? guide.ring : 2))
      }
      let box: Stage['box'] = null
      if (s.real && playing && !w.n) {
        const [q, z] = [-sideOf(s.team[w.server]), -boxZ(m, w, w.server) * wideOf(m)]
        const [a, b] = [q * SHORT, q * (crowd ? LONG2 : HALF)]
        box = { x: [Math.min(a, b), Math.max(a, b)], z: [Math.min(0, z), Math.max(0, z)] }
      }
      const stage: Stage = {
        real: !!s.real, wide: s.real ? wideOf(m) : 0, box, guide, map: view === 'mat',
        pt, dt, small, calm, shake: L.shake, mySide: me >= 0 ? sideOf(s.team[me]) : 0, actors, fans, ball, trail: L.trail, funs, winner,
        net: f && stuck >= 0 && stuck < 700 ? Math.sin(stuck / 45) * 0.14 * (1 - stuck / 700) * Math.sign(f.e.u) : 0,
        mark: f && !w.done && f.path.net < 0 ? { x: f.path.land, z: f.path.side, color: TEAM_COLORS[s.team[f.e.s]] } : null,
        joy: w.done ? Math.max(0, 1 - (t - w.done.t) / 1_700) : 0,
      }
      const c3 = court.current
      g.setTransform(1, 0, 0, 1, 0, 0)
      if (c3 && view !== '2d') {
        c3.render(stage, view, cv.clientWidth, cv.clientHeight)
        g.clearRect(0, 0, px, h)
        g.setTransform(u, 0, 0, u, (VIEW_W / 2) * u, UP * u)
        overlay(g, stage, c3.place(stage), c3.hit(stage))
        return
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
      g.drawImage(base.c, 0, 0)
      const sh = calm ? 0 : L.shake * 0.06
      g.setTransform(u, 0, 0, u, (VIEW_W / 2 + Math.sin(pt / 17) * sh) * u, (UP + Math.cos(pt / 13) * sh) * u)
      flat(g, stage)
    }
    raf = requestAnimationFrame(frame)
    // thẻ bị ẩn thì requestAnimationFrame dừng, nhân vật vẫn phải chịu luật chơi
    const iv = setInterval(() => document.hidden && simulate(getNow()), 100)
    return () => {
      cancelAnimationFrame(raf)
      clearInterval(iv)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getNow, simulate, where, spotFor])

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
      return { t, rid: L.rid, evs: L.evs, funs: L.funs, view: court.current?.info() ?? null, world: { ...world, flight: f && { s: f.e.s, t0: f.t0, end: f.end, land: f.path.land, side: f.path.side } }, real: !!s.real, ball: f && along(f.path, t - f.t0), stats: L.sim.stats(), pos: Object.fromEntries(s.players.map((p) => [p, where(L, world, p, t).x])), lanes: Object.fromEntries(s.players.map((p) => [p, where(L, world, p, t).z])) }
    }
    return () => void delete w.__ccnCau
  }, [getNow, s, where])

  // ---- chữ. React vẽ lại 4 lần mỗi giây theo now nên đọc thẳng sân lúc này
  const blank = useMemo(() => new Sim({ players: roster.split(',').map(Number), team: Array.from({ length: SEATS }, (_, i) => i % 2), target: s.target, first: s.first, level: 1 }).at(-1), [roster, s.first, s.target])
  // eslint-disable-next-line react-hooks/refs
  const L = ready === s.rid ? live.current : null
  const w = L ? L.sim.at(el) : blank
  const score = playing ? w.score : s.score
  const over = !playing
  const next = s.phase === 'rest' ? lineup(s) : null
  const kings = s.phase === 'over' ? [...s.players, ...s.queue].filter((p) => s.crown[p] >= KING) : []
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
    sub = w.done.why === 'in' ? 'Cầu chạm sân' : w.done.why === 'serve' ? 'Giao cầu sai ô' : w.done.why === 'out' ? 'Cầu ra ngoài' : 'Cầu mắc lưới'
    const tip = L && me >= 0 ? L.coach.tip(L.sim.m, w, me, ahead(viewOf(mode, !!s.real, me))) : ''
    if (tip) sub = tip
    else if (w.n >= 8) sub += `, pha cầu ${w.n} cú`
  } else if (started && !w.n && w.boost >= 0 && el - w.start < 1_300) title = `📣 Khán giả tiếp lực ${teamName(w.boost)}!`
  else if (started && !w.n && (near[0] || near[1]) && el - w.start < 1_800) title = 'Điểm quyết định!'

  let hint = 'Bạn đang xem trận này.'
  if (next) {
    const sides = [0, 1].map((k) => next.players.filter((p) => next.team[p] === k).map(name).join(' + '))
    hint = `Trận sau: ${sides.join(' đấu ')}. Bắt đầu sau ${Math.max(0, Math.ceil((s.until - now) / 1000))} giây.`
  } else if (here && me < 0) {
    const ahead = s.queue.indexOf(mySeat)
    hint = over ? 'Hết buổi rồi, cảm ơn khán giả nhiệt tình!' : (ahead ? `Còn ${ahead} người chờ trước bạn.` : 'Bạn đứng đầu hàng chờ.') + ' Chọn đội để cổ vũ tiếp lực nhé!'
  } else if (me >= 0) {
    if (over) hint = win === myTeam ? 'Tay vợt số một xóm là đây!' : 'Tiếc quá, ván sau gỡ nhé!'
    else if (el < 0) hint = s.real ? (ahead(viewOf(mode, true, me)) ? 'Đối thủ ở bên kia lưới. Chạy theo mũi tên, thấy chữ Đánh! thì vung vợt.' : `Sân của bạn ở bên ${myTeam ? 'phải' : 'trái'}. Chạy theo mũi tên, thấy Đánh! thì vung vợt.`) : `Sân của bạn ở bên ${myTeam ? 'phải' : 'trái'}. Chạy tới vòng tròn, chờ cầu vào tầm vợt rồi đánh.`
    else if (!w.n && w.server === me) hint = `${s.real ? `Điểm ${score[myTeam] % 2 ? 'lẻ nên giao từ ô trái' : 'chẵn nên giao từ ô phải'}, chéo vào ô vàng.` : 'Bạn giao cầu.'} Mạnh là sâu, Nhẹ là ngắn (còn ${Math.max(0, Math.ceil((w.start + SERVE_MS - el) / 1000))} giây).`
    else if (s.real && !w.n && w.receiver === me) hint = 'Đối thủ giao chéo sang ô của bạn. Đứng trong ô chờ cầu.'
    else if (s.real && !w.n && w.k > 0 && s.team[w.server] === myTeam && L?.sim.rallies[w.k - 1]?.server === w.server) hint = 'Đội mình ghi điểm khi đang giao nên hai người đổi ô.'
    else if (s.real && w.n === 1 && w.flight && s.team[w.flight.e.s] !== myTeam && w.receiver !== me) hint = 'Cú giao này đồng đội bạn phải đỡ.'
    else if (w.power[me] >= FULL_POWER) hint = 'Đầy lực rồi! Nhảy lên đánh Mạnh để đập lửa.'
    else if (w.flight && !w.done && s.team[w.flight.e.s] !== myTeam && (Math.abs(w.flight.path.land) > HALF - 0.3 || (s.real && Math.abs(w.flight.path.side) > wideOf(L!.sim.m) - 0.2))) hint = 'Cầu bay sát vạch, ra ngoài thì cứ để rơi!'
    else if (s.real && helped({ s, auto })) hint = 'Nhân vật tự chạy. Báo sáng thì đánh, giữ hướng ngang hoặc vuốt trên nút để chọn góc.'
    else if (s.real) hint = 'Giữ hướng ngang lúc đánh để lái cầu. Nhảy rồi đánh Mạnh là đập cầu.'
    else hint = 'Nhảy rồi đánh Mạnh là đập cầu. Đối thủ đứng xa lưới thì đánh Nhẹ để bỏ nhỏ.'
  }

  const cheered = cheer.rid === s.rid && cheer.k === w.k ? cheer.team : -1
  const funBar = here && el >= 0 && (
    <div className="cl-fun">
      {me < 0 && playing && (
        <div className="cl-cheer">
          {[0, 1].map((team) => (
            <button key={team} type="button" className={cheered === team ? 'on' : ''} style={{ '--tc': TEAM_COLORS[team] } as CSSProperties} onClick={() => play(FUN.cheer, team)}>
              📣 {teamName(team)}
            </button>
          ))}
        </div>
      )}
      <div className="cl-emo">
        {EMOTES.map((x, i) => (
          <button key={x} type="button" aria-label={`Thả cảm xúc ${x}`} onClick={() => play(i)}>
            {x}
          </button>
        ))}
      </div>
      {(me < 0 || over) && (
        <div className="cl-throw">
          {s.players
            .filter((p) => p !== mySeat)
            .map((p) => (
              <span key={p} style={{ '--tc': TEAM_COLORS[s.team[p]] } as CSSProperties}>
                <b>{name(p)}</b>
                <button type="button" aria-label={`Ném cà chua vào ${name(p)}`} onClick={() => play(FUN.tomato, p)}>
                  🍅
                </button>
                <button type="button" aria-label={`Tặng hoa cho ${name(p)}`} onClick={() => play(FUN.flower, p)}>
                  🌹
                </button>
              </span>
            ))}
        </div>
      )}
    </div>
  )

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
        <div ref={glHost} className="cl-gl" aria-hidden="true" />
        <canvas
          ref={canvas}
          role="img"
          aria-label="Sân cầu lông"
          style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}`, '--ar': VIEW_W / VIEW_H } as CSSProperties}
          onPointerDown={(e) => {
            if (e.pointerType !== 'mouse' || me < 0 || !playing || e.button === 1) return
            e.preventDefault()
            if (typing(document.activeElement)) (document.activeElement as HTMLElement).blur()
            act(e.button === 2 ? 'soft' : 'strong')
          }}
          onContextMenu={(e) => me >= 0 && playing && e.preventDefault()}
        />
        {webglAvailable() && (
          <button
            type="button"
            className="cl-view"
            title={`Đổi sang: ${nextMode[1]}`}
            onClick={(e) => {
              setItem(MODE_KEY, nextMode[0])
              setMode(nextMode[0])
              e.currentTarget.blur() // để phím cách lại là đánh cầu
            }}
          >
            🎥 {MODES.find((m) => m[0] === mode)![1]}
          </button>
        )}
        {me >= 0 && playing && s.real && !s.hand && (
          <button
            type="button"
            className="cl-view cl-auto"
            aria-pressed={auto}
            title="Nhân vật tự chạy tới chỗ đón cầu (phím R)"
            onClick={(e) => {
              flipAuto()
              e.currentTarget.blur()
            }}
          >
            🏃 Tự chạy: {auto ? 'bật' : 'tắt'}
          </button>
        )}
        {title && (
          <div key={title} className={`cl-title ${count > 0 && count <= 3 ? 'cl-count' : over ? '' : 'cl-low'}`} role="status">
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
          {(next || kings.length > 0) && (
            <p className="cl-long">
              {kings.length > 0 && <b>👑 Vua sân: {kings.map(name).join(' + ')}. </b>}
              Số trận thắng: {[...s.players, ...s.queue].sort((a, b) => s.crown[b] - s.crown[a]).map((p) => `${name(p)} ${s.crown[p]}`).join(', ')}
            </p>
          )}
          {funBar}
        </div>
      ) : (
        <div className="cl-ctl">
          <p className="cl-hint">{hint}</p>
          {me >= 0 && (
            <>
              {s.real ? (
                <p className="cl-kbd">
                  <kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd> hoặc <kbd>A</kbd> <kbd>D</kbd> <kbd>W</kbd> <kbd>S</kbd> chạy theo hướng nhìn. <kbd>Phím cách</kbd> hoặc <kbd>J</kbd> đánh mạnh, <kbd>C</kbd> hoặc <kbd>K</kbd> đánh nhẹ, <kbd>X</kbd> hoặc <kbd>L</kbd> nhảy{s.hand ? '' : <>, <kbd>R</kbd> bật tắt tự chạy</>}.
                </p>
              ) : <p className="cl-kbd">
                <kbd>←</kbd> <kbd>→</kbd> chạy, <kbd>↑</kbd> nhảy (hoặc <kbd>A</kbd> <kbd>D</kbd> <kbd>W</kbd>). <kbd>Phím cách</kbd> hoặc <kbd>J</kbd> đánh mạnh, <kbd>C</kbd> hoặc <kbd>K</kbd> đánh nhẹ. Chuột trái, chuột phải cũng được.
              </p>}
              <div className="cl-touch">
                <div
                  ref={padEl}
                  className={`cl-pad ${s.real ? 'cl-pad4' : ''}`}
                  aria-label={s.real ? 'Chạy bốn hướng' : 'Chạy trái, phải'}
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
                  {s.real && (
                    <>
                      <i>▲</i>
                      <i>▼</i>
                    </>
                  )}
                </div>
                <div className="cl-acts" ref={acts}>
                  {button('jump', 'cl-jump', 'Nhảy', '')}
                  {button('soft', 'cl-soft', 'Nhẹ', 'bỏ nhỏ')}
                  {button('strong', 'cl-strong', 'Mạnh', 'sâu, đập')}
                </div>
              </div>
            </>
          )}
          {funBar}
        </div>
      )}
    </div>
  )
}
