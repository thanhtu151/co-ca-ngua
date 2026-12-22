// Giao diện "Nhảy Bao Bố": đường đua vẽ bằng canvas, một nút nhảy (nhấn giữ rồi thả) và một nút ném vỏ chuối.
// Vòng lặp requestAnimationFrame đọc thẳng các ref, React chỉ vẽ phần chữ và nút.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { BoardProps } from '../types'
import { sfx } from '../../sound'
import { INK, SEAT_COLORS, backdrop, basket, critter, gate, head, mudPatch, peel, star, type CritterPose } from './art'
import {
  FINISH, GRACE_MS, LAST_MS, MAX_MS, MAX_SEATS, MUD, OVER, RESULT_MS, SLIP, TOPPLE, TRACK,
  bananas, basketAt, botRun, charge, closeAt, comboNow, deadline, dropSpot, finishMs, hash, hazards, idle, isDown, landAt, makeTrack, msgAt, newRunner, outcome, overheld,
  poseAt, press, reach, readyAt, release, restX, standings, throwTarget,
  type BBAction, type BBState, type Peel, type Pose, type RunMsg, type Runner,
} from './logic'
import './baobo.css'

export type BaoBoBoardProps = BoardProps<BBState, BBAction> & {
  now: number
  getNow(): number
  driver: boolean // máy này chốt chặng và ném thay ghế máy
  absent: number[] // ghế người thật đang mất kết nối
  onRuns(cb: (r: Record<number, RunMsg>) => void): () => void
  sendRun(seat: number, m: RunMsg): void
}

const JUMP = new Set(['Space', 'ArrowUp', 'KeyW'])
const THROW = new Set(['ArrowRight', 'KeyD', 'KeyX', 'Enter'])
/** Diễn các cú nhảy của người khác trễ chừng này để gói tin kịp tới, đỡ giật */
const LAG = 200
const FLY_MS = 650
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
const secs = (ms: number) => (ms / 1000).toFixed(1).replace('.', ',') + ' giây'

interface Pop {
  text: string
  seat: number
  color: string
  at: number
}
interface Dust {
  x: number // mét
  seat: number
  vx: number
  vy: number
  at: number
  mud: boolean
}

export function BaoBoBoard({ state: s, seats, mySeat, now, getNow, driver, absent, onAction, onRuns, sendRun }: BaoBoBoardProps) {
  const me = s.players.includes(mySeat) ? mySeat : -1
  const live = s.phase === 'race'
  const k = live ? s.t0 : s.last.k
  const el = now - s.t0
  const racing = live && el >= 0
  // seats là mảng mới sau mỗi lần phòng vẽ lại (4 lần mỗi giây), nên chỉ theo dõi các tên bên trong
  const namesKey = JSON.stringify(seats.map((q) => q?.name || ''))
  const name = useMemo(() => {
    const names: string[] = JSON.parse(namesKey)
    return (p: number) => (p === me ? 'Bạn' : names[p] || `Người chơi ${p + 1}`)
  }, [me, namesKey])
  const track = useMemo(() => makeTrack(s.seed), [s.seed])
  // giữ nguyên mảng khi danh sách không đổi, để phòng cập nhật giữa chặng không làm lại cú nhảy đang dở
  const playersKey = s.players.join()
  const botsKey = s.bots.join()
  const players = useMemo(() => playersKey.split(',').map(Number), [playersKey])
  const bots = useMemo(() => (botsKey ? botsKey.split(',').map(Number) : []), [botsKey])

  // ---- dữ liệu của chặng
  const mine = useRef<Runner>(newRunner(k))
  const hist = useRef<Record<number, RunMsg[]>>({}) // vài gói tin gần nhất của từng ghế
  const runs = useRef<Record<number, RunMsg[]>>({}) // các cú nhảy của ghế máy
  const down = useRef(new Set<string>())
  const pops = useRef<Pop[]>([])
  const dust = useRef<Dust[]>([])
  const [ver, setVer] = useState(0) // đổi khi vẽ lại phần chữ
  const bump = useCallback(() => setVer((v) => v + 1), [])

  const last = useCallback((p: number): RunMsg => (p === me ? mine.current.m : hist.current[p]?.at(-1)) || idle(k), [me, k])
  /** Vỏ chuối trên làn của ghế o */
  const laneOf = useCallback(
    (o: number): (Peel & { by: number })[] => players.flatMap((p) => (last(p).k === k ? last(p).p || [] : []).filter((q) => q.o === o).map((q) => ({ ...q, by: p }))),
    [players, last, k],
  )
  const rerun = useCallback(() => {
    for (const b of bots) runs.current[b] = botRun(s.seed, b, track, laneOf(b), k)
  }, [bots, s.seed, track, laneOf, k])

  useEffect(() => {
    mine.current = newRunner(k)
    if (down.current.size) mine.current.held = -1
    hist.current = {}
    runs.current = {}
    pops.current = []
    dust.current = []
    rerun()
    const off = onRuns((all) => {
      for (const [key, m] of Object.entries(all)) {
        const p = +key
        if (m.k !== k || !players.includes(p)) continue
        const h = (hist.current[p] ||= [])
        const old = h.at(-1)
        if (!old || m.n > old.n) h.push(m)
        else if (m.n === old.n) h[h.length - 1] = m
        if (h.length > 5) h.shift()
        // mở lại trang giữa chặng: chạy tiếp từ cú nhảy cuối đã gửi
        if (p === me && m.n > mine.current.m.n) mine.current = { m, ready: readyAt(m), held: null }
      }
      rerun()
      bump()
    })
    return off
  }, [k, me, players, onRuns, rerun, bump])

  /** Gói tin của ghế p đang diễn ra lúc e; người khác được diễn trễ một chút */
  const showing = useCallback(
    (p: number, e: number): { m: RunMsg; e: number } => {
      if (p === me) return { m: mine.current.m, e }
      if (bots.includes(p)) return { m: msgAt(runs.current[p] || [idle(k)], e), e }
      const h = hist.current[p]
      if (!h?.length) return { m: idle(k), e }
      return { m: h[0].t > e - LAG ? { ...idle(k), x: h[0].x } : msgAt(h, e - LAG), e: e - LAG }
    },
    [me, bots, k],
  )
  /** Lúc của chặng đang vẽ; chặng đã chốt thì dừng ở lúc chốt */
  const clock = useCallback(() => (live ? getNow() - k : s.t0 - k), [live, getNow, k, s.t0])

  const say = useCallback((seat: number, text: string, color = '#fff') => {
    const list = pops.current.filter((q) => q.seat !== seat)
    pops.current = [...list, { seat, text, color, at: performance.now() }]
  }, [])

  // ---- điều khiển
  const amOut = me >= 0 && live && racing && last(me).o === FINISH
  const commit = useCallback(
    (m: RunMsg | null) => {
      if (!m || me < 0) return
      sendRun(me, m)
      if (m.o === TOPPLE) {
        sfx.kick()
        say(me, 'Quá đà!', '#ffb3a7')
      } else {
        sfx.plop()
        if (m.c === 2 || m.c === 5) say(me, `Đúng nhịp ×${m.c}`, '#ffe07a')
      }
      bump()
    },
    [me, sendRun, say, bump],
  )
  const hold = useCallback(
    (id: string) => {
      if (down.current.has(id)) return
      down.current.add(id)
      if (!live || me < 0) return
      if (press(mine.current, getNow() - k) === 'wriggle') sfx.step()
    },
    [live, me, getNow, k],
  )
  const let_ = useCallback(
    (id: string) => {
      if (!down.current.delete(id) || down.current.size || !live || me < 0) return
      commit(release(mine.current, getNow() - k, track, laneOf(me)))
    },
    [live, me, getNow, k, track, laneOf, commit],
  )
  /** Mất cửa sổ giữa lúc lấy đà: bỏ, không nhảy */
  const cancel = useCallback((id?: string) => {
    if (id && !down.current.has(id)) return
    if (id) down.current.delete(id)
    else down.current.clear()
    if (!down.current.size) mine.current.held = null
  }, [])

  const spots = useCallback(
    (e: number) => new Map(players.map((p) => [p, finishMs(showing(p, e).m) ? TRACK + 9 : poseAt(track, showing(p, e).m, showing(p, e).e).x])),
    [players, showing, track],
  )
  /** Ném từ ghế p: trả vỏ chuối mới, null nếu không có ai để ném */
  const aim = useCallback(
    (p: number, e: number): Peel | null => {
      const xs = spots(e)
      for (;;) {
        const o = throwTarget(p, xs)
        if (o < 0) return null
        const m = bots.includes(o) ? showing(o, e).m : last(o)
        const x = m.o === FINISH ? null : dropSpot(track, laneOf(o), m.x + m.d)
        if (x !== null) return { o, x, t: Math.round(e) }
        xs.delete(o)
      }
    },
    [spots, bots, showing, last, track, laneOf],
  )
  const toss = useCallback(() => {
    if (!live || me < 0) return
    const e = getNow() - k
    const r = mine.current
    if (e < 0 || bananas(r.m) < 1) return
    const q = aim(me, e)
    if (!q) return say(me, 'Không còn ai để ném')
    r.m = { ...r.m, p: [...(r.m.p || []), q] }
    sendRun(me, r.m)
    sfx.roll()
    rerun()
    bump()
  }, [live, me, getNow, k, aim, sendRun, rerun, bump, say])

  useEffect(() => {
    if (me < 0) return
    const kd = (e: KeyboardEvent) => {
      const jump = JUMP.has(e.code)
      if ((!jump && !THROW.has(e.code)) || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return
      if (!live) {
        // giữa hai chặng nhiều người còn đang nhấn phím: chặn cuộn trang, trừ khi đang chọn một nút
        if (jump && !(e.target instanceof HTMLElement && e.target.closest('button, a, summary'))) e.preventDefault()
        return
      }
      e.preventDefault()
      if (e.repeat) return
      if (jump) hold(e.code)
      else toss()
    }
    const ku = (e: KeyboardEvent) => {
      if (!down.current.has(e.code)) return
      e.preventDefault() // phím cách không được bấm nhầm nút đang được chọn
      let_(e.code)
    }
    const off = () => cancel()
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    window.addEventListener('blur', off)
    return () => {
      window.removeEventListener('keydown', kd)
      window.removeEventListener('keyup', ku)
      window.removeEventListener('blur', off)
    }
  }, [me, live, hold, let_, toss, cancel])

  const pad = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (live) pad.current?.scrollIntoView({ block: 'nearest' })
  }, [live, s.t0])
  // sắp xuất phát: rời ô chat để phím cách không gõ vào đó
  const soon = live && el > -1200
  useEffect(() => {
    if (soon && me >= 0 && typing(document.activeElement)) (document.activeElement as HTMLElement).blur()
  }, [soon, me])
  const count = live && el < 0 ? Math.ceil(-el / 1000) : 0
  useEffect(() => {
    if (count > 0 && count <= 3) sfx.step()
  }, [count])
  useEffect(() => {
    if (racing) sfx.turn()
  }, [racing])
  const myRank = me >= 0 ? s.last.rank.indexOf(me) : -1
  useEffect(() => {
    if (s.phase === 'race') return
    if (myRank < 0 || myRank < Math.max(1, players.length / 2)) sfx.win()
    else sfx.home()
  }, [s.phase, s.round, myRank, players.length])

  // ---- vẽ
  const cv = useRef<HTMLCanvasElement>(null)
  const camera = useRef(NaN) // mét ở mép trái khung hình
  const jumpBtn = useRef<HTMLButtonElement>(null)
  const prog = useRef<(HTMLElement | null)[]>([])
  useEffect(() => {
    const canvas = cv.current
    const c = canvas?.getContext('2d')
    if (!canvas || !c) return
    let raf = 0
    let W = 0
    let H = 0
    const size = () => {
      const r = canvas.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      W = r.width
      H = r.height
      // gán lại kích thước là xoá trắng khung vẽ, nên chỉ gán khi đổi thật
      const w = Math.round(W * dpr)
      const h = Math.round(H * dpr)
      const same = canvas.width === w && canvas.height === h
      if (!same) {
        canvas.width = w
        canvas.height = h
      }
      c.setTransform(dpr, 0, 0, dpr, 0, 0)
      return !same
    }
    size()
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    // làn của mình nằm gần người xem nhất
    const lanes = [...players.filter((p) => p !== me), ...(me >= 0 ? [me] : [])]
    const seen: Record<number, number> = {} // cú đáp đã làm hiệu ứng của từng ghế
    let prev = performance.now()

    const land = (p: number, m: RunMsg) => {
      const x = m.x + m.d
      const n = m.o === MUD ? 12 : 6
      for (let i = 0; i < n; i++) dust.current.push({ x, seat: p, vx: (Math.random() - 0.5) * 3, vy: 1 + Math.random() * (m.o === MUD ? 3.2 : 1.4), at: performance.now(), mud: m.o === MUD })
      if (m.o === MUD) say(p, 'Tõm!', '#e7c39c')
      if (m.o === SLIP) say(p, 'Trượt vỏ chuối!', '#ffe07a')
      if (m.o === TOPPLE && p !== me) say(p, 'Quá đà!', '#ffb3a7')
      if (basketAt(track, m) >= 0) say(p, p === me ? 'Được vỏ chuối!' : '+1 vỏ chuối', '#ffe07a')
      if (m.o === FINISH) say(p, 'Về đích!', '#c9f7b8')
      if (p !== me) return
      if (m.o === MUD || m.o === SLIP) sfx.splash()
      else if (m.o === FINISH) sfx.win()
      else if (basketAt(track, m) >= 0) sfx.home()
      else sfx.step()
      bump()
    }

    const draw = (pt: number) => {
      const dt = Math.min(0.1, Math.max(0, (pt - prev) / 1000))
      prev = pt
      const e = clock()
      const r = mine.current
      if (live && me >= 0) {
        const fell = overheld(r, e, track, laneOf(me))
        if (fell) commit(fell)
      }
      const show = new Map<number, { m: RunMsg; pose: Pose }>()
      for (const p of players) {
        const v = showing(p, e)
        show.set(p, { m: v.m, pose: poseAt(track, v.m, v.e) })
        if (!(p in seen)) seen[p] = v.m.n
        if (v.m.n > seen[p] && v.e >= landAt(v.m)) {
          seen[p] = v.m.n
          land(p, v.m)
        }
      }

      const m = Math.max(36, Math.min(78, W / 11)) // px mỗi mét
      const n = lanes.length
      const g = H * (n > 5 ? 0.3 : 0.36)
      const bottom = H - Math.max(14, H * 0.05)
      const laneH = Math.min(H * 0.17, (bottom - g - 8) / n)
      const top = bottom - laneH * n
      const feet = (i: number) => top + laneH * (i + 0.72)
      const K = Math.min(1, m / 70)
      const size = (i: number) => K * (n > 1 ? 0.78 + (0.22 * i) / (n - 1) : 1)

      // máy quay bám theo mình; người xem thì bám người dẫn đầu
      const lead = me >= 0 ? show.get(me)!.pose.x : Math.max(...[...show.values()].map((v) => v.pose.x))
      const view = W / m
      const want = Math.min(lead - view * 0.27, TRACK + 3.4 - view)
      const old = camera.current
      const cam = Number.isNaN(old) || Math.abs(want - old) > 12 ? want : old + (want - old) * (1 - Math.exp(-dt * 6))
      camera.current = cam
      const X = (x: number) => (x - cam) * m

      const cheer = [...show.values()].some((v) => v.m.o === FINISH) ? 1 : 0
      backdrop(c, W, top - 4, cam, m, calm ? 0 : pt, cheer)
      // đường đua
      c.fillStyle = '#79b95a'
      c.fillRect(0, top - 5, W, H)
      c.fillStyle = '#e8c48c'
      c.fillRect(0, top, W, bottom - top)
      if (me >= 0) {
        c.fillStyle = '#f3d7a4'
        c.fillRect(0, top + laneH * (n - 1), W, laneH)
      }
      c.strokeStyle = 'rgba(255,255,255,.85)'
      c.lineWidth = 2.5
      for (let i = 0; i <= n; i++) {
        c.beginPath()
        c.moveTo(0, top + laneH * i)
        c.lineTo(W, top + laneH * i)
        c.stroke()
      }
      // sỏi và mốc mét
      c.fillStyle = 'rgba(122,78,34,.3)'
      for (let i = Math.floor(cam * 2); i < (cam + view) * 2 + 1; i++) {
        const y = top + hash(7, i + 500) * (bottom - top)
        c.fillRect(X(i / 2), y, 4, 2)
      }
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      for (let q = 10; q < TRACK; q += 10) {
        c.strokeStyle = 'rgba(255,255,255,.6)'
        c.setLineDash([6, 6])
        c.beginPath()
        c.moveTo(X(q), top)
        c.lineTo(X(q), bottom)
        c.stroke()
        c.setLineDash([])
        c.fillStyle = '#fff'
        c.font = `800 ${Math.max(11, 13 * K)}px 'Be Vietnam Pro', system-ui, sans-serif`
        c.fillText(`${q} m`, X(q), (bottom + H) / 2)
      }
      // vạch xuất phát và ô cờ đích
      c.fillStyle = '#fff'
      c.fillRect(X(0) + 20 * K, top, 5, bottom - top)
      const sq = m * 0.16
      for (let i = 0; i < 3; i++)
        for (let j = 0; j * sq < bottom - top; j++) {
          c.fillStyle = (i + j) % 2 ? '#fff' : INK
          c.fillRect(X(TRACK) + i * sq, top + j * sq, sq, Math.min(sq, bottom - top - j * sq))
        }
      if (X(0) > -90) gate(c, X(0) + 24 * K, top, bottom, 'XUẤT PHÁT', '#2d8fd5', K * 0.95, false)
      if (X(TRACK) < W + 90) gate(c, X(TRACK) + sq * 1.5, top, bottom, 'ĐÍCH', '#d9342b', K * 0.95, false)

      const inView = (x: number, pad = 2) => x > cam - pad && x < cam + view + pad
      lanes.forEach((_, i) => {
        const y = feet(i)
        track.mud.forEach(([a, b], j) => {
          if (!inView((a + b) / 2)) return
          c.save()
          c.translate(X((a + b) / 2), y)
          mudPatch(c, (b - a) * m, laneH * 0.27, calm ? 0 : pt, i + j)
          c.restore()
        })
      })

      // điểm sẽ đáp của mình
      const pw = live && me >= 0 ? charge(r, e) : -1
      if (pw >= 0) {
        const from = restX(track, r.m)
        const d = reach(pw)
        const o = outcome(track, laneOf(me), from, d)
        const over = pw > 1.02
        const color = over || o === MUD || o === SLIP ? '#e2341f' : track.baskets.some((b) => Math.abs(b - from - d) < 0.5) ? '#f0a500' : '#1f9a4c'
        const y = feet(n - 1)
        c.strokeStyle = color
        c.lineWidth = 3
        c.setLineDash([5, 7])
        c.beginPath()
        c.moveTo(X(from), y)
        c.quadraticCurveTo(X(from + d / 2), y - (50 + 22 * d) * K, X(from + d), y)
        c.stroke()
        c.setLineDash([])
        c.fillStyle = color
        c.globalAlpha = 0.35
        c.beginPath()
        c.ellipse(X(from + d), y, 19 * K, 8 * K, 0, 0, 7)
        c.fill()
        c.globalAlpha = 1
        c.stroke()
      }

      const flying: [Peel & { by: number }, number, number][] = []
      lanes.forEach((p, i) => {
        const y = feet(i)
        const k2 = size(i)
        const { m: msg, pose } = show.get(p)!
        const x0 = pose.x
        for (const b of track.baskets) {
          if (!inView(b) || b < x0 - 0.4) continue
          c.save()
          c.translate(X(b), y)
          basket(c, k2 * 0.95, calm ? 0 : pt)
          c.restore()
        }
        for (const q of laneOf(p)) {
          const age = e - q.t
          if (age < FLY_MS) {
            if (age >= 0) flying.push([q, i, age / FLY_MS])
          } else if (inView(q.x) && q.x > x0 - 0.5) {
            c.fillStyle = 'rgba(58,36,18,.2)'
            c.beginPath()
            c.ellipse(X(q.x), y + 2, 20 * k2, 5 * k2, 0, 0, 7)
            c.fill()
            peel(c, k2 * 0.95, X(q.x), y - 2)
          }
        }
        for (const q of dust.current) {
          if (q.seat !== p) continue
          const a = (pt - q.at) / 1000
          const life = q.mud ? 0.7 : 0.45
          if (a > life) continue
          c.globalAlpha = 1 - a / life
          c.fillStyle = q.mud ? '#7b4e2b' : '#fff3d9'
          c.beginPath()
          c.arc(X(q.x + q.vx * a * 0.5), y - (q.vy * a - 4 * a * a) * 46 * k2, (q.mud ? 4.5 : 5 + a * 12) * k2, 0, 7)
          c.fill()
          c.globalAlpha = 1
        }

        const px = X(x0)
        const place = s.last.rank.indexOf(p)
        const h = pose.st === 'air' ? 4 * pose.u * (1 - pose.u) * (26 + 15 * msg.d) * k2 : 0
        const cp: CritterPose = { squash: 0, tilt: 0, face: 'ok', flap: 0, t: pt }
        let sink = 0
        if (pose.st === 'air') {
          cp.squash = -0.28 * Math.sin(pose.u * Math.PI)
          cp.tilt = 0.16 * (1 - 2 * pose.u) * -1
          cp.flap = 0.5 * (1 - 2 * pose.u)
          cp.face = 'effort'
        } else if (pose.st === 'down') {
          const f = Math.min(1, pose.since / 220)
          const stop = p === me ? r.ready - landAt(r.m) : readyAt(msg) - landAt(msg)
          const up = Math.max(0, 1 - (stop - pose.since) / 200)
          cp.tilt = 1.45 * f * (1 - up) + (p === me && down.current.size ? Math.sin(pt / 40) * 0.1 : 0)
          cp.face = 'dizzy'
        } else if (pose.st === 'mud') {
          sink = 1
          cp.squash = 0.25 + Math.sin(pose.since / 90) * 0.12
          cp.face = 'dizzy'
        } else if (!live) {
          const win = place === 0 || (s.phase === 'over' && standings(s)[0] === p)
          cp.face = win ? 'happy' : s.last.f[p] ? 'ok' : 'sad'
          if (win) sink = -Math.abs(Math.sin(pt / 170)) * 0.6
        } else if (pose.st === 'done') {
          cp.face = 'happy'
          sink = -Math.abs(Math.sin(pose.since / 170)) * 0.5
        } else {
          // vừa chạm đất thì lún, rồi thu mình lấy đà
          const bounce = pose.since < 160 && msg.d ? 0.5 * Math.sin((pose.since / 160) * Math.PI) : 0
          const wind = p === me ? Math.max(0, Math.min(1, pw)) : msg.d && e >= 0 ? Math.min(1, pose.since / 750) * 0.85 : 0
          cp.squash = Math.max(bounce, wind)
          if (e < 0) cp.squash = 0.12 + 0.12 * Math.sin(pt / 260 + i)
          if (p === me && pw > 1) cp.tilt = Math.sin(pt / 22) * 0.12
          if (wind > 0.5) cp.face = 'effort'
        }
        c.fillStyle = 'rgba(58,36,18,.24)'
        c.beginPath()
        c.ellipse(px, y + 2, Math.max(0, 27 - h * 0.12) * k2, 6.5 * k2, 0, 0, 7)
        c.fill()
        c.save()
        c.globalAlpha = live && absent.includes(p) ? 0.4 : 1
        if (sink > 0) {
          c.beginPath()
          c.rect(px - 80, y - 200, 160, 200 + 3 * k2)
          c.clip()
        }
        c.translate(px, y - h + sink * (sink > 0 ? 20 : 40) * k2)
        c.scale(k2, k2)
        critter(c, p, cp)
        c.restore()

        // tên trên đầu
        if (inView(x0, 0.5)) {
          const label = name(p)
          const fs = Math.max(10, 13 * k2)
          c.font = `800 ${fs}px 'Be Vietnam Pro', system-ui, sans-serif`
          const tw = c.measureText(label).width + 12
          const ly = y - h - (sink > 0 ? 92 : pose.st === 'down' ? 62 : 126) * k2 + (sink < 0 ? sink * 40 * k2 : 0)
          c.fillStyle = SEAT_COLORS[p]
          c.strokeStyle = INK
          c.lineWidth = 1.8
          c.beginPath()
          c.roundRect(px - tw / 2, ly - fs * 0.75, tw, fs * 1.5, fs * 0.75)
          c.fill()
          c.stroke()
          c.fillStyle = '#fff'
          c.fillText(label, px, ly + 0.5)
        } else if (live && e > 0) {
          // ngoài khung hình: mũi tên kèm khoảng cách
          const right = x0 > cam
          const gap = Math.round(Math.abs(x0 - lead))
          const tx = right ? W - 34 : 34
          c.fillStyle = SEAT_COLORS[p]
          c.strokeStyle = INK
          c.lineWidth = 1.8
          c.beginPath()
          c.roundRect(tx - 28, y - 20, 56, 20, 10)
          c.fill()
          c.stroke()
          c.fillStyle = '#fff'
          c.font = "800 12px 'Be Vietnam Pro', system-ui, sans-serif"
          c.fillText(right ? `${gap} m ▸` : `◂ ${gap} m`, tx, y - 9.5)
        }
      })

      // vỏ chuối đang bay
      for (const [q, i, u] of flying) {
        const j = lanes.indexOf(q.by)
        const from = show.get(q.by)!.pose.x
        const x = X(from + (q.x - from) * u)
        const y = feet(j) + (feet(i) - feet(j)) * u - 60 * K * (1 - u) - 4 * u * (1 - u) * 70 * K
        peel(c, K * 1.15, x, y, u * 9)
      }

      // thanh đà cạnh mình
      if (pw >= 0) {
        const bh = 84 * K
        const bx = X(show.get(me)!.pose.x) - 52 * K
        const by = feet(n - 1) - 6 * K
        c.fillStyle = '#fff'
        c.strokeStyle = INK
        c.lineWidth = 2.5
        c.beginPath()
        c.roundRect(bx - 8 * K, by - bh, 16 * K, bh, 8 * K)
        c.fill()
        c.save()
        c.clip()
        c.fillStyle = '#bfe8b0'
        c.fillRect(bx - 9 * K, by - bh / OVER, 18 * K, (bh * 0.2) / OVER)
        c.fillStyle = '#f7b8ae'
        c.fillRect(bx - 9 * K, by - bh, 18 * K, bh - bh / OVER)
        c.fillStyle = pw > 1 ? '#e2341f' : pw > 0.8 ? '#1f9a4c' : '#f59e2b'
        c.fillRect(bx - 9 * K, by - (bh * pw) / OVER, 18 * K, bh)
        c.restore()
        c.beginPath()
        c.roundRect(bx - 8 * K, by - bh, 16 * K, bh, 8 * K)
        c.stroke()
        const cb = comboNow(r)
        for (let i = 0; i < cb; i++) star(c, bx - 17 * K, by - (8 + i * 15) * K, 6.5 * K)
      }

      // chữ bật lên
      for (const q of pops.current) {
        const a = (pt - q.at) / 1100
        const i = lanes.indexOf(q.seat)
        const v = show.get(q.seat)
        if (a > 1 || i < 0 || !v || !inView(v.pose.x, 0)) continue
        c.globalAlpha = a > 0.7 ? (1 - a) / 0.3 : 1
        c.font = `800 ${(q.seat === me ? 21 : 15) * Math.max(0.75, K)}px 'Be Vietnam Pro', system-ui, sans-serif`
        const tw = c.measureText(q.text).width / 2 + 4
        const tx = Math.min(W - tw, Math.max(tw, X(v.pose.x)))
        const ty = Math.max(16, feet(i) - (146 + 22 * a) * size(i))
        c.lineWidth = 5
        c.lineJoin = 'round'
        c.strokeStyle = INK
        c.strokeText(q.text, tx, ty)
        c.fillStyle = q.color
        c.fillText(q.text, tx, ty)
        c.globalAlpha = 1
      }
      dust.current = dust.current.filter((q) => pt - q.at < 700)

      for (const p of players) {
        const dot = prog.current[p]
        if (dot) dot.style.left = `${Math.min(100, (show.get(p)!.pose.x / TRACK) * 100).toFixed(2)}%`
      }
      jumpBtn.current?.style.setProperty('--p', Math.min(1, Math.max(0, pw / OVER)).toFixed(3))
      jumpBtn.current?.setAttribute('data-zone', pw > 1 ? 'over' : pw > 0.8 ? 'good' : '')
    }
    const loop = (pt: number) => {
      raf = requestAnimationFrame(loop)
      draw(pt)
    }
    raf = requestAnimationFrame(loop)
    // đổi cỡ thì vẽ lại ngay trong khung hình đó, không để lộ khung trắng
    const ro = new ResizeObserver(() => {
      if (size()) draw(performance.now())
    })
    ro.observe(canvas)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [s, live, me, track, clock, showing, laneOf, commit, say, bump, name, absent])

  // ---- máy điều khiển: ném thay ghế máy
  useEffect(() => {
    if (!live || !driver || el < 0) return
    for (const b of bots) {
      const cur = msgAt(runs.current[b] || [idle(k)], el)
      const sent = hist.current[b]?.at(-1)
      const thrown = sent?.p || []
      if (cur.o === FINISH || thrown.length >= cur.i) continue
      const got = runs.current[b].find((m) => m.i > thrown.length)!
      if (el < landAt(got) + 1200 + hash(s.seed, 700 + b * 9 + thrown.length) * 3500) continue
      const q = aim(b, el)
      if (!q) continue
      const m: RunMsg = { ...idle(k), n: thrown.length + 1, p: [...thrown, q] }
      ;(hist.current[b] ||= []).push(m)
      sendRun(b, m)
      rerun()
    }
  }, [now, live, driver, el, bots, s.seed, k, aim, sendRun, rerun])

  // ---- chốt chặng: máy điều khiển làm ngay, máy khác dự phòng sau vài giây
  const ended = useRef(0)
  useEffect(() => {
    if (!live || el < 0 || now - ended.current < 1500) return
    const f = Array(MAX_SEATS).fill(0)
    const x = Array(MAX_SEATS).fill(0)
    const seen = Array(MAX_SEATS).fill(0)
    for (const p of players) {
      const v = bots.includes(p) ? showing(p, el).m : last(p)
      seen[p] = finishMs(v) <= el ? finishMs(v) : 0
      x[p] = poseAt(track, v, el).x
      f[p] = seen[p]
    }
    if (el < closeAt(s, seen, absent) + (driver ? 0 : 4000)) return
    // ghế máy đang nhảy dở: tính theo giờ nó sẽ về, miễn là còn trong thời gian chờ
    const cut = Math.min(MAX_MS, Math.min(...seen.filter((v) => v > 0), MAX_MS) + LAST_MS + GRACE_MS)
    for (const b of bots) {
      const t = finishMs(runs.current[b].at(-1)!)
      if (t && t <= cut) f[b] = t
    }
    ended.current = now
    onAction({ t: 'end', k: s.t0, now, f, x, out: absent })
  }, [now, live, el, s, driver, absent, showing, last, track, onAction])

  // móc cho kiểm thử tự động
  useEffect(() => {
    ;(window as unknown as Record<string, unknown>).__ccnRace = () => {
      const e = clock()
      const lane = me >= 0 ? laneOf(me) : []
      return {
        el: e, track, k, x: Object.fromEntries(players.map((p) => [p, poseAt(track, showing(p, e).m, showing(p, e).e).x])),
        m: Object.fromEntries(players.map((p) => [p, bots.includes(p) ? showing(p, e).m : last(p)])),
        ready: mine.current.ready, from: restX(track, mine.current.m), hz: hazards(track, lane), charge: charge(mine.current, e), lane,
      }
    }
  }, [clock, laneOf, me, track, k, players, bots, showing, last])

  // ---- chữ
  void ver
  const myMsg = me >= 0 ? mine.current.m : null
  const ammo = myMsg && live ? bananas(myMsg) : 0
  const target = ammo > 0 && racing ? aim(me, el)?.o ?? -1 : -1
  const firstIn = live ? Math.min(...players.map((p) => finishMs(bots.includes(p) ? showing(p, el).m : last(p))).filter((v) => v > 0 && v <= el), Infinity) : Infinity
  const left = Number.isFinite(firstIn) ? Math.max(0, Math.ceil((firstIn + LAST_MS - el) / 1000)) : -1
  let title = ''
  if (count > 0) title = count > 3 ? `Chặng ${s.round}/${s.rounds}` : String(count)
  else if (racing && el < 900) title = 'NHẢY!'
  else if (racing && left >= 0 && !amOut && me >= 0) title = `Còn ${left} giây để về đích!`
  const table = s.phase === 'over' ? standings(s) : s.last.rank
  const champ = table[0]

  let hint = 'Bạn đang xem trận này.'
  if (me >= 0) {
    if (amOut) hint = `Bạn về đích sau ${secs(finishMs(myMsg!))}! Chờ mọi người một chút nhé.`
    else if (racing && isDown(mine.current, el)) hint = 'Nhấn liên tiếp vài cái để vùng dậy nhanh hơn!'
    else if (ammo > 0) hint = target >= 0 ? `Có vỏ chuối! Ném xuống trước mặt ${name(target)} đi.` : 'Có vỏ chuối, chờ có người để ném.'
    else hint = 'Vòng tròn là chỗ sẽ đáp xuống. Xanh: an toàn. Đỏ: sa bùn, trượt hoặc quá đà.'
  }

  return (
    <div className={live ? 'bb' : 'bb bb-rest'}>
      <div className="bb-top">
        <b>
          Chặng {s.round}/{s.rounds}
        </b>
        <div className="bb-prog" aria-hidden>
          {track.mud.map(([a, b]) => (
            <i key={a} className="bb-mud" style={{ left: `${(a / TRACK) * 100}%`, width: `${((b - a) / TRACK) * 100}%` }} />
          ))}
          {[...players.filter((p) => p !== me), ...(me >= 0 ? [me] : [])].map((p) => (
            <span key={p} ref={(n) => void (prog.current[p] = n)} className={p === me ? 'bb-mine' : ''} style={{ '--sc': SEAT_COLORS[p] } as CSSProperties}>
              <Face seat={p} />
            </span>
          ))}
          <em>🏁</em>
        </div>
        <b className="bb-time" role="timer">
          {live ? (racing ? Math.floor(el / 1000) + 's' : '0s') : '–'}
        </b>
      </div>

      <div className="bb-field">
        <canvas
          ref={cv}
          role="img"
          aria-label="Đường đua nhảy bao bố"
          onPointerDown={(e) => {
            // chuột: giữ ngay trên đường đua cũng nhảy được; cảm ứng thì để yên cho cuộn trang
            if (e.pointerType !== 'mouse' || e.button !== 0 || me < 0 || !live) return
            e.currentTarget.setPointerCapture(e.pointerId)
            hold('m' + e.pointerId)
          }}
          onPointerUp={(e) => let_('m' + e.pointerId)}
          onLostPointerCapture={(e) => cancel('m' + e.pointerId)}
        />
        {title && (
          <div key={title} className={`bb-title ${count > 0 && count <= 3 ? 'bb-count' : ''}`} role="status">
            {title}
          </div>
        )}
        {!live && (
          <div className="bb-card" role="status">
            <h2>
              {s.phase === 'over' ? `🏆 ${name(champ)} ${champ === me ? 'vô địch!' : 'vô địch'}` : s.last.f[champ] ? `${name(champ)} về nhất chặng ${s.round}` : `Chặng ${s.round}: chưa ai về đích`}
            </h2>
            <ol>
              {table.map((p, i) => (
                <li key={p} className={p === me ? 'bb-me' : ''} style={{ '--sc': SEAT_COLORS[p] } as CSSProperties}>
                  <b>{['🥇', '🥈', '🥉'][i] || i + 1}</b>
                  <Face seat={p} />
                  <span>{name(p)}</span>
                  <small>{s.last.f[p] ? secs(s.last.f[p]) : `tới ${Math.min(TRACK, Math.floor(s.last.x[p]))} m`}</small>
                  <em>
                    {s.phase === 'result' && s.last.g[p] > 0 && <i>+{s.last.g[p]}</i>}
                    {s.pts[p]} điểm
                  </em>
                </li>
              ))}
            </ol>
            {s.phase === 'result' && <p>Chặng sau bắt đầu sau {Math.min(RESULT_MS / 1000, Math.max(0, Math.ceil((deadline(s) - now) / 1000)))} giây</p>}
          </div>
        )}
      </div>

      {(live || me < 0) && s.phase !== 'over' && (
        <div className="bb-ctl">
          <p className={`bb-hint ${ammo > 0 && target >= 0 ? 'bb-hot' : ''}`}>{hint}</p>
          {me >= 0 && (
            <div ref={pad} className="bb-pad" style={{ '--sc': SEAT_COLORS[me] } as CSSProperties}>
              <button
                ref={jumpBtn}
                type="button"
                className="bb-jump"
                disabled={!live || amOut}
                onPointerDown={(e) => {
                  if (e.button !== 0) return
                  e.preventDefault()
                  // thả tay ngoài nút vẫn nhận được pointerup
                  e.currentTarget.setPointerCapture(e.pointerId)
                  hold('b' + e.pointerId)
                }}
                onPointerUp={(e) => let_('b' + e.pointerId)}
                onPointerCancel={(e) => cancel('b' + e.pointerId)}
                onLostPointerCapture={(e) => cancel('b' + e.pointerId)}
                onContextMenu={(e) => e.preventDefault()}
              >
                <span>
                  Giữ lấy đà, thả để nhảy
                  <small className="bb-kbd">phím cách</small>
                </span>
              </button>
              <button
                type="button"
                className="bb-throw"
                disabled={target < 0}
                aria-label={target >= 0 ? `Ném vỏ chuối vào ${name(target)}` : 'Ném vỏ chuối'}
                onPointerDown={(e) => {
                  if (e.button !== 0) return
                  e.preventDefault()
                  toss()
                }}
                onContextMenu={(e) => e.preventDefault()}
              >
                <span>
                  🍌 {ammo > 1 && `×${ammo}`}
                  <small>{target >= 0 ? `ném ${name(target)}` : 'nhặt ở giỏ'}</small>
                  <small className="bb-kbd">phím →</small>
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** Mặt thú nhỏ, vẽ một lần */
function Face({ seat }: { seat: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current?.getContext('2d')
    if (!c) return
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, 72, 72)
    c.setTransform(0.92, 0, 0, 0.92, 36, 107)
    c.translate(0, -2)
    head(c, seat, 'ok')
  }, [seat])
  return <canvas ref={ref} width={72} height={72} className="bb-face" aria-hidden />
}
