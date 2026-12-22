// Giao diện "Bom Dưa Hấu": canvas chạy bằng requestAnimationFrame, phím cho máy tính, cần gạt và nút bom cho điện thoại.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { BoardProps } from '../types'
import type { GArena } from '../../net/groom'
import { sfx } from '../../sound'
import { PAD, VIEW_H, VIEW_W, brick, crate, critter, drop, ground, icon, melon, spook, splash, tag } from './art'
import { COLORS, ITEM_NAMES } from './look'
import { RESULT_MS, matchWinner, spawnOf, verdict, type DBAction, type DBState } from './logic'
import { Brain, INVULN_MS, Pilot, cellXY, ghostWait, livePass, posOf, predict, ringPass, type Ctx, type MoveMsg, type Mv, type NewEv } from './sim'
import {
  CELLS, CLOSE_AT, CLOSE_FROM, FLAME_MS, FUSE_MS, SEATS, TOSS_MS,
  bombPos, cellAt, derive, dropOn, isPillar, speedOf, xOf, yOf, type Ev, type Item, type World,
} from './world'
import './datbom.css'

export type DatBomBoardProps = BoardProps<DBState, DBAction> & {
  now: number
  getNow(): number
  driver: boolean // máy này chơi hộ ghế máy, ghế mất kết nối và chốt hiệp
  absent: number[] // ghế người thật đang mất kết nối
  arena(rid: string): GArena<MoveMsg, NewEv>
  clearArenas(keep: string): void
}

const KEYS: Record<string, number> = {
  ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3, KeyW: 0, KeyD: 1, KeyS: 2, KeyA: 3,
}
const STEP = 50
const ABSENT_MS = 3_000
/** Bấm bom sớm một chút (chưa đặt được) thì nhớ lại chừng này */
const BOMB_BUFFER = 220
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

/** Mọi thứ đang diễn ra trong một hiệp trên máy này */
interface Live {
  rid: string
  net: GArena<MoveMsg, NewEv>
  evs: Ev[]
  world: World
  moves: Map<number, MoveMsg>
  pilots: Map<number, Pilot>
  brains: Map<number, Brain>
  shown: Map<number, { x: number; y: number; dir: number; walk: number }>
  born: number // lúc mở hiệp trên máy này
  simT: number
  drawT: number
  shake: number
  bombAsk: number
  verdictAt: number
  endedAt: number
}

export function DatBomBoard({ state: s, seats, mySeat, now, getNow, driver, absent, onAction, arena, clearArenas }: DatBomBoardProps) {
  const me = s.players.includes(mySeat) ? mySeat : -1
  const playing = s.phase === 'play'
  const el = now - s.t0
  const ghosts = s.players.length > 2
  const name = (p: number) => (p === me ? 'Bạn' : seats[p]?.name || `Người chơi ${p + 1}`)

  const live = useRef<Live | null>(null)
  const keys = useRef<{ id: string; d: number }[]>([]) // phím đang giữ, mới nhất đứng đầu
  const pad = useRef<number[]>([])
  const canvas = useRef<HTMLCanvasElement>(null)
  const knob = useRef<HTMLElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const away = useRef(new Map<number, number>()) // ghế mất kết nối từ lúc nào
  // bản sân cho phần chữ và bảng điểm (canvas đọc thẳng live)
  const [snap, setSnap] = useState<{ rid: string; world: World } | null>(null)

  // giá trị mới nhất cho vòng lặp, để vòng lặp không phải dựng lại mỗi lần React vẽ
  const cur = useRef({ s, me, driver, ghosts, playing })
  useEffect(() => {
    cur.current = { s, me, driver, ghosts, playing }
  })
  useEffect(() => {
    for (const p of away.current.keys()) if (!absent.includes(p)) away.current.delete(p)
    for (const p of absent) if (!away.current.has(p)) away.current.set(p, now)
  }, [absent, now])

  // ---- mở đường riêng của hiệp
  useEffect(() => {
    const net = arena(s.rid)
    const t = getNow() - s.t0
    const L: Live = {
      rid: s.rid, net, evs: [], world: derive(s.seed, []), moves: new Map(), pilots: new Map(), brains: new Map(), shown: new Map(),
      born: t, simT: Math.max(0, t), drawT: t, shake: 0, bombAsk: -1, verdictAt: 0, endedAt: 0,
    }
    live.current = L
    const offE = net.onEvents((all) => {
      L.evs = all.filter((e) => e && e.s >= 0 && e.s < SEATS && e.c >= 0 && e.c < CELLS)
      L.world = derive(s.seed, L.evs)
      setSnap({ rid: s.rid, world: L.world })
    })
    const offM = net.onMoves((seat, m) => void L.moves.set(seat, m))
    return () => {
      offE()
      offM()
    }
  }, [arena, getNow, s.rid, s.seed, s.t0])
  useEffect(() => {
    if (driver) clearArenas(s.rid)
  }, [driver, clearArenas, s.rid])

  const passFor = (L: Live, p: number, t: number) => (cur.current.ghosts && L.world.stats[p].dead < t ? ringPass : livePass(L.world, t))
  const spawn = useCallback((p: number): Mv => ({ x: xOf(spawnOf(cur.current.s, p)), y: yOf(spawnOf(cur.current.s, p)), d: -1, q: 0 }), [])
  const where = useCallback(
    (L: Live, p: number, t: number): Mv => {
      const own = L.pilots.get(p)
      if (own) return own.mv
      const msg = L.moves.get(p)
      return msg ? predict(msg, t, passFor(L, p, t)) : spawn(p)
    },
    [spawn],
  )

  // ---- bước mô phỏng cho các ghế do máy này điều khiển
  const simulate = useCallback(
    (at: number) => {
      const L = live.current
      const { s, me, driver, ghosts, playing } = cur.current
      if (!L || L.rid !== s.rid || !playing) return
      const end = at - s.t0
      const cell = (p: number, t: number) => {
        const c = cellXY(where(L, p, t))
        return cellAt(c.x, c.y)
      }
      let guard = 0
      while (L.simT < end && guard++ < 600) {
        const dt = Math.min(STEP, end - L.simT)
        const t = L.simT + dt
        L.simT = t
        const alive = (p: number) => L.world.stats[p].dead > t
        const ctx: Ctx = {
          world: () => L.world,
          emit: (e) => L.net.emit({ ...e, t: Math.round(e.t) }),
          send: (seat, m) => L.net.move(seat, m),
          occupied: (x) => new Set(s.players.filter((p) => p !== x && alive(p)).map((p) => cell(p, t))),
          ghosts,
        }
        for (const p of s.players) {
          const isBot = s.bots.includes(p)
          const gone = (away.current.get(p) ?? Infinity) + ABSENT_MS < at
          // mở lại trang giữa hiệp: chờ tin cũ của mình về rồi mới chơi tiếp từ chỗ đó
          const back = L.born <= 0 || L.moves.has(p) || t > L.born + 1_500
          if (!(p === me ? back : driver && back && (isBot || gone))) {
            L.pilots.delete(p)
            continue
          }
          let pilot = L.pilots.get(p)
          if (!pilot) {
            pilot = new Pilot(p, where(L, p, t))
            pilot.auto = isBot
            // vào lại khi đã là hồn ma
            pilot.ghost = ghosts && L.world.stats[p].dead + 900 < t && ringPass(pilot.mv.x, pilot.mv.y)
            L.pilots.set(p, pilot)
          }
          if (isBot) {
            let b = L.brains.get(p)
            if (!b) L.brains.set(p, (b = new Brain(Math.random)))
            b.step(ctx, pilot, s.seed, L.evs, t, dt, new Set(s.players.filter((q) => q !== p && alive(q)).map((q) => cell(q, t))))
          } else {
            pilot.step(ctx, t, dt, p === me ? [...keys.current.map((k) => k.d), ...pad.current] : [])
            if (p === me && L.bombAsk >= 0) {
              if (pilot.bomb(ctx, t) || t - L.bombAsk > BOMB_BUFFER) L.bombAsk = -1
            }
          }
        }
      }
      if (L.simT < end) L.simT = end
    },
    [where],
  )

  const askBomb = useCallback(() => {
    const L = live.current
    if (L) L.bombAsk = Math.max(0, L.simT)
  }, [])

  // ---- phím
  useEffect(() => {
    if (me < 0) return
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return
      const d = KEYS[e.code]
      const bomb = e.code === 'Space' || e.code === 'Enter'
      if (d === undefined && !bomb) return
      // hết trận thì trả phím lại cho trang
      if (!cur.current.playing && bomb && e.target instanceof HTMLElement && e.target.closest('button, a, summary')) return
      if (cur.current.s.phase === 'over') return
      e.preventDefault()
      if (e.repeat || !cur.current.playing) return
      if (bomb) askBomb()
      else keys.current = [{ id: e.code, d }, ...keys.current.filter((k) => k.id !== e.code)]
    }
    const up = (e: KeyboardEvent) => {
      keys.current = keys.current.filter((k) => k.id !== e.code)
    }
    const off = () => {
      keys.current = []
      pad.current = []
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', off)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', off)
    }
  }, [me, askBomb])

  // ---- cần gạt cảm ứng: trượt ngón tay để đổi hướng, chéo thì ưu tiên trục lệch nhiều hơn
  const steer = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - r.left - r.width / 2
    const y = e.clientY - r.top - r.height / 2
    const len = Math.hypot(x, y)
    const k = Math.min(1, (r.width * 0.28) / (len || 1))
    if (knob.current) knob.current.style.transform = `translate(${x * k}px, ${y * k}px)`
    if (len < 12) return void (pad.current = [])
    const h = x > 0 ? 1 : 3
    const v = y > 0 ? 2 : 0
    const [a, b, ratio] = Math.abs(x) > Math.abs(y) ? [h, v, Math.abs(y / x)] : [v, h, Math.abs(x / y)]
    pad.current = ratio > 0.45 ? [a, b] : [a]
  }
  const letGo = () => {
    pad.current = []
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
    if (!started) return
    sfx.turn()
    if (me >= 0 && typing(document.activeElement)) (document.activeElement as HTMLElement).blur()
  }, [started, me])
  const count = playing && el < 0 ? Math.ceil(-el / 1000) : 0
  useEffect(() => {
    if (count > 0 && count <= 3) sfx.step()
  }, [count])
  useEffect(() => {
    if (s.phase === 'play') return
    if (s.winner === me || me < 0) sfx.win()
    else sfx.kick()
  }, [s.phase, s.round, s.winner, me])

  // ---- vẽ
  useEffect(() => {
    let raf = 0
    let prev = performance.now()
    let base: { key: string; floor: HTMLCanvasElement; box: HTMLCanvasElement } | null = null
    const layer = (w: number, h: number, u: number, fn: (g: CanvasRenderingContext2D) => void) => {
      const c = document.createElement('canvas')
      c.width = Math.ceil(w * u)
      c.height = Math.ceil(h * u)
      const g = c.getContext('2d')!
      g.scale(u, u)
      fn(g)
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
      const { s, me, ghosts, playing } = cur.current
      if (!cv || !L || L.rid !== s.rid) return
      const px = Math.round(cv.clientWidth * Math.min(2, window.devicePixelRatio || 1))
      if (!px) return
      const u = px / VIEW_W
      if (cv.width !== px) {
        cv.width = px
        cv.height = Math.round(u * VIEW_H)
      }
      if (base?.key !== String(px)) base = { key: String(px), floor: layer(VIEW_W, VIEW_H, u, ground), box: layer(1.1, 1.1, u, (g) => (g.translate(0.05, 0.05), crate(g))) }
      const t = at - s.t0
      // hiệp xong thì gạch ngừng rơi, để người thắng còn chỗ ăn mừng
      const tc = playing ? t : Math.min(t, s.doneAt - s.t0)
      const w = L.world
      const g = cv.getContext('2d')!
      // tiếng và rung khi có quả vừa nổ, vừa đặt
      for (const b of w.blasts) if (b.t > L.drawT && b.t <= t) {
        L.shake = 1
        sfx.splash()
      }
      for (const b of w.bombs) if (b.from > L.drawT && b.from <= t) sfx.plop()
      for (const e of L.evs) if (e.y === 'p' && e.s === me && e.t > L.drawT && e.t <= t) sfx.home()
      L.drawT = t
      L.shake = Math.max(0, L.shake - dt * 4)
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const sh = calm ? 0 : L.shake * 0.06

      g.setTransform(1, 0, 0, 1, 0, 0)
      g.drawImage(base.floor, 0, 0)
      g.setTransform(u, 0, 0, u, (PAD + Math.sin(pt / 17) * sh) * u, (PAD + Math.cos(pt / 13) * sh) * u)
      const put = (x: number, y: number, fn: () => void) => {
        g.save()
        g.translate(x, y)
        fn()
        g.restore()
      }
      // bóng gạch sắp rơi
      for (let c = 0; c < CELLS; c++) {
        const left = CLOSE_AT[c] - tc
        if (left > 0 && left < 1_600) {
          g.fillStyle = `rgba(90,30,10,${0.55 - left / 3_200})`
          g.fillRect(xOf(c), yOf(c), 1, 1)
        }
      }
      for (let c = 0; c < CELLS; c++) {
        const d = dropOn(w, c, t)
        if (d) put(xOf(c) + 0.5, yOf(c) + 0.5, () => drop(g, d.item, pt + c * 90))
      }
      for (const b of w.blasts) if (t >= b.t && t < b.t + FLAME_MS) put(xOf(b.c) + 0.5, yOf(b.c) + 0.5, () => splash(g, b, t - b.t))

      // từ đây vẽ theo hàng để vật phía trước che vật phía sau
      const items: { y: number; fn: () => void }[] = []
      for (let c = 0; c < CELLS; c++) {
        if (isPillar(c)) continue
        const x = xOf(c)
        const y = yOf(c)
        if ((w.crate[c] === CLOSE_AT[c] ? tc : t) < w.crate[c]) items.push({ y, fn: () => g.drawImage(base!.box, x - 0.05, y - 0.05, 1.1, 1.1) })
        else if (w.crate[c] > 0 && w.crate[c] < CLOSE_AT[c] && t < w.crate[c] + 260) {
          const k = (t - w.crate[c]) / 260
          items.push({ y, fn: () => ((g.globalAlpha = 1 - k), g.drawImage(base!.box, x - 0.05 - k * 0.2, y - 0.05 - k * 0.3, 1.1 + k * 0.4, 1.1 + k * 0.4), (g.globalAlpha = 1)) })
        }
        const fall = tc - (CLOSE_AT[c] - 260)
        if (fall >= 0) items.push({ y: y + 0.01, fn: () => put(x, y - (fall < 260 ? ((260 - fall) / 260) * 5 : 0), () => brick(g)) })
      }
      for (const b of w.bombs) {
        if (t < b.from - TOSS_MS || t >= b.at) continue
        const p = bombPos(b, t)
        const air = Math.max(0, (b.from - t) / TOSS_MS)
        items.push({
          y: p.y - 0.01 + (air ? 20 : 0),
          fn: () =>
            put(p.x + 0.5, p.y + 0.5 - Math.sin(air * Math.PI * 0.5) * 2.2, () => {
              if (p.rolling) g.rotate(Math.sin(pt / 40) * 0.5)
              melon(g, pt, (b.at - t) / FUSE_MS, COLORS[b.s])
            }),
        })
      }
      for (const p of s.players) {
        const st = w.stats[p]
        const mv = where(L, p, t)
        const goal = posOf(mv)
        const own = L.pilots.has(p)
        let v = L.shown.get(p)
        if (!v) L.shown.set(p, (v = { ...goal, dir: 2, walk: 0 }))
        if (mv.d >= 0) v.dir = mv.d
        const dead = st.dead <= t
        const ko = dead ? (t - st.dead) / 900 : 0
        if (!(ko > 0 && ko < 1)) {
          const far = Math.abs(goal.x - v.x) + Math.abs(goal.y - v.y)
          const k = own || far > 2.5 ? 1 : 1 - Math.exp(-dt * 16)
          v.x += (goal.x - v.x) * k
          v.y += (goal.y - v.y) * k
        }
        v.walk = mv.d >= 0 && playing ? v.walk + dt * 9 * (speedOf(st) / 3) : 0
        const { x, y } = v
        const pose = { dir: v.dir, walk: v.walk, hat: st.shield > 0, blink: t < st.hitAt + INVULN_MS, ko: 0, happy: !playing && s.winner === p }
        const mine = p === me
        if (dead && ko >= 1) {
          if (ghosts && (x < 0 || y < 0 || x > 12 || y > 10)) items.push({ y: y + 30, fn: () => put(x + 0.5, y + 0.5, () => spook(g, p, pt, ghostWait(w, p, t) <= 0)) })
          continue
        }
        items.push({
          y: y + 0.02,
          fn: () =>
            put(x + 0.5, y + 0.42, () => {
              critter(g, p, { ...pose, dir: pose.happy ? 2 : pose.dir, ko: Math.min(1, ko) }, pt)
              if (mine && t < 2_500 && !dead) tag(g, 'Bạn', COLORS[p], pt)
            }),
        })
        // mũi tên nhỏ để luôn tìm ra mình
        if (mine && t >= 2_500 && !dead) items.push({ y: 40, fn: () => put(x + 0.5, y - 0.42 + Math.sin(pt / 170) * 0.05, () => arrow(g, COLORS[p])) })
      }
      items.sort((a, b) => a.y - b.y).forEach((i) => i.fn())
    }
    raf = requestAnimationFrame(frame)
    // thẻ bị ẩn thì requestAnimationFrame dừng, nhân vật vẫn phải chịu luật chơi
    const iv = setInterval(() => document.hidden && simulate(getNow()), 250)
    return () => {
      cancelAnimationFrame(raf)
      clearInterval(iv)
    }
  }, [getNow, simulate, where])

  // ---- chốt hiệp: máy điều khiển làm ngay, máy khác dự phòng
  useEffect(() => {
    const L = live.current
    if (!L || L.rid !== s.rid || !playing || (me < 0 && !driver)) return
    const v = verdict(s, L.world, now - s.t0)
    if (!v) return void (L.verdictAt = 0)
    if (!L.verdictAt) L.verdictAt = now
    if (now < L.verdictAt + (driver ? 0 : 4_000) || now < L.endedAt + 1_500) return
    L.endedAt = now
    onAction({ t: 'end', rid: s.rid, now, winner: v.winner, kills: v.kills })
  }, [now, s, me, playing, driver, onAction])

  // móc cho kiểm thử tự động
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>
    w.__ccnBom = () => {
      const L = live.current
      if (!L) return null
      const t = getNow() - s.t0
      return { t, rid: L.rid, evs: L.evs, world: L.world, pos: Object.fromEntries(s.players.map((p) => [p, posOf(where(L, p, t))])) }
    }
    return () => void delete w.__ccnBom
  }, [getNow, s, where])

  // ---- chữ
  const W0 = useMemo(() => (snap?.rid === s.rid ? snap.world : derive(s.seed, [])), [snap, s.rid, s.seed])
  const stat = (p: number) => W0.stats[p]
  const isDead = (p: number) => stat(p).dead < Infinity && (!playing || stat(p).dead <= el)
  const win = s.phase === 'over' ? matchWinner(s) : s.winner
  const secs = Math.max(0, Math.ceil((CLOSE_FROM - Math.max(0, el)) / 1000))
  let title = ''
  if (count > 0) title = count > 3 ? `Hiệp ${s.round}` : String(count)
  else if (playing && el < 900) title = 'CHẠY!'
  else if (playing && el > CLOSE_FROM - 3_000 && el < CLOSE_FROM + 1_500) title = 'Gạch rơi! Chạy vào giữa!'
  else if (s.phase === 'result') title = win < 0 ? 'Hiệp này hoà!' : `${name(win)} thắng hiệp ${s.round}`
  else if (s.phase === 'over') title = win < 0 ? 'Cả trận hoà nhau!' : `🏆 ${name(win)} thắng cả trận!`

  const news = s.players
    .filter((p) => isDead(p) && playing && el - stat(p).dead < 3_000)
    .sort((a, b) => stat(b).dead - stat(a).dead)
    .map((p) => {
      const by = stat(p).by
      return by < 0 ? `${name(p)} bị gạch rơi trúng` : by === p ? `${name(p)} dính bom của chính mình` : `${name(p)} dính bom của ${by === me ? 'bạn' : name(by)}`
    })[0]
  const iAmGhost = me >= 0 && isDead(me) && playing
  const wait = iAmGhost ? ghostWait(W0, me, el) : 0
  let hint = 'Bạn đang xem trận này.'
  if (me >= 0) {
    if (s.phase === 'result') hint = `Hiệp sau bắt đầu sau ${Math.max(0, Math.ceil((s.doneAt + RESULT_MS - now) / 1000))} giây`
    else if (s.phase === 'over') hint = win === me ? 'Vua dưa hấu là đây!' : 'Tiếc quá, ván sau gỡ nhé!'
    else if (iAmGhost) hint = !ghosts ? 'Bạn dính bom rồi.' : wait > 0 ? `Hồn ma: chạy quanh sân, ${Math.ceil(wait / 1000)} giây nữa ném được bom` : 'Hồn ma: bấm nút bom để ném vào sân!'
    else hint = 'Phá sọt lấy đồ, đặt bom rồi núp sau góc.'
  }
  const ranking = [...s.players].sort((a, b) => s.wins[b] - s.wins[a] || s.kills[b] - s.kills[a] || a - b)

  return (
    <div className="db" ref={root}>
      <div className="db-top" style={{ '--n': s.players.length } as CSSProperties}>
        {s.players.map((p) => {
          const st = stat(p)
          return (
            <div key={p} className={`db-who ${isDead(p) ? 'db-dead' : ''}`} style={{ '--tc': COLORS[p] } as CSSProperties}>
              <Face seat={p} />
              <div>
                <b>{name(p)}</b>
                <span className="db-pips" aria-label={`Thắng ${s.wins[p]} hiệp`}>
                  {Array.from({ length: s.need }, (_, i) => (
                    <i key={i} className={i < s.wins[p] ? 'db-on' : ''} />
                  ))}
                </span>
              </div>
              <span className="db-stat">
                <Pic item="b" n={st.bombs} />
                <Pic item="r" n={st.range} />
                <Pic item="v" n={st.shoes} />
                {st.shield > 0 && <Pic item="s" n={st.shield} />}
                {st.kick && <Pic item="k" n={1} />}
              </span>
            </div>
          )
        })}
      </div>

      <div className="db-field">
        <canvas ref={canvas} role="img" aria-label="Sân đặt bom" style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}`, '--ar': VIEW_W / VIEW_H } as CSSProperties} />
        {started && (
          <div className={`db-clock ${secs <= 10 ? 'db-warn' : ''}`} role="timer">
            {secs > 0 ? secs : 'Gạch rơi!'}
          </div>
        )}
        {title && (
          <div key={title} className={`db-title ${count > 0 && count <= 3 ? 'db-count' : ''}`} role="status">
            {title}
          </div>
        )}
        {news && !title && (
          <div key={news} className="db-news" role="status">
            {news}
          </div>
        )}
      </div>

      {s.phase === 'over' ? (
        <div className="db-final">
          <p>{hint}</p>
          <ol>
            {ranking.map((p, i) => (
              <li key={p} style={{ '--tc': COLORS[p] } as CSSProperties}>
                <b>{i === 0 ? '🍉' : i + 1}</b>
                <span>{name(p)}</span>
                <em>
                  {s.wins[p]} hiệp · hạ {s.kills[p]} người
                </em>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div className="db-ctl">
          <p className="db-hint">{hint}</p>
          {me >= 0 && (
            <>
              <p className="db-kbd">
                <kbd>←</kbd> <kbd>↑</kbd> <kbd>↓</kbd> <kbd>→</kbd> hoặc <kbd>W A S D</kbd> để chạy, <kbd>Phím cách</kbd> để đặt bom
              </p>
              <div className="db-touch">
                <div
                  className="db-pad"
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
                  <span aria-hidden>▲</span>
                  <span aria-hidden>▶</span>
                  <span aria-hidden>▼</span>
                  <span aria-hidden>◀</span>
                  <i ref={knob} />
                </div>
                <button
                  type="button"
                  className="db-bomb"
                  style={{ '--tc': COLORS[me] } as CSSProperties}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return
                    e.preventDefault()
                    askBomb()
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  <span aria-hidden>🍉</span>
                  {iAmGhost && ghosts ? 'Ném' : 'Đặt bom'}
                </button>
              </div>
              <div className="db-items">
                {(Object.keys(ITEM_NAMES) as Item[]).map((k) => (
                  <span key={k}>
                    <Pic item={k} /> {ITEM_NAMES[k]}
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function arrow(g: CanvasRenderingContext2D, color: string) {
  g.beginPath()
  g.moveTo(-0.17, -0.12)
  g.lineTo(0.17, -0.12)
  g.lineTo(0, 0.1)
  g.closePath()
  g.fillStyle = color
  g.strokeStyle = '#3a2412'
  g.lineWidth = 0.05
  g.lineJoin = 'round'
  g.fill()
  g.stroke()
}

/** Hình nhỏ vẽ bằng đúng nét vẽ trên sân */
function Stamp({ size, draw, label }: { size: number; draw: (g: CanvasRenderingContext2D) => void; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const g = ref.current?.getContext('2d')
    if (!g) return
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, size * 2, size * 2)
    draw(g)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, label])
  return <canvas ref={ref} width={size * 2} height={size * 2} style={{ width: size, height: size }} aria-hidden />
}
function Face({ seat }: { seat: number }) {
  return (
    <Stamp
      size={36}
      label={'f' + seat}
      draw={(g) => {
        g.scale(66, 66)
        g.translate(0.545, 0.72)
        critter(g, seat, { dir: 2, walk: 0, hat: false, blink: false, ko: 0 }, 700)
      }}
    />
  )
}
function Pic({ item, n }: { item: Item; n?: number }) {
  return (
    <span className="db-pic" title={ITEM_NAMES[item]}>
      <Stamp
        size={22}
        label={item}
        draw={(g) => {
          g.scale(66, 66)
          g.translate(0.33, 0.33)
          icon(g, item)
        }}
      />
      {n !== undefined && n}
    </span>
  )
}
