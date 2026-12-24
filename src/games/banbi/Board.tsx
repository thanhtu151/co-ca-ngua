// Giao diện "Bắn Bi": kéo lùi trên sân rồi thả như giàn thun; mọi máy tự chiếu lại đường bi từ cùng một cú bắn.
// Sân vẽ bằng scene3d.ts, máy yếu hoặc không có 3D thì vẽ bằng flat.ts.
import { SeatHead } from '../../look/Head'
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import type { BoardProps } from '../types'
import type { GSignal } from '../../net/groom'
import { sfx } from '../../sound'
import { webglAvailable } from '../../board3d/webgl'
import { getItem, setItem } from '../../storage'
import { bossMarble, smallMarble } from './art'
import { FlatView } from './flat'
import { COLORS } from './look'
import { AIM_MS, AWAY_MS, CHASE_MODE, COST, HIT, HOLE_COUNT, HOLE_MODE, MAX_CHAIN, MAX_ROCKS, MISS, RING_MODE, holesOf, hunts, rockFits, freeX, placed, ranking, winners, type BBiAction, type BBiState, type Shot } from './logic'
import { CAT, HOLES, HZ, LAND, LINE_MAX, LINE_MIN, LOB, RING, ROLL_SHOT, SINK, STEEL, Sim, THROW, VALUE, VMAX, VMIN, inRing, isBoss, isRock, makeBalls, shooterId, trace, type Ball } from './sim'
import type { Frame, Guide, View } from './view'
import './banbi.css'

export type BanBiBoardProps = BoardProps<BBiState, BBiAction> & {
  now: number
  getNow(): number
  driver: boolean // máy này bắn hộ người vắng mặt
  absent: number[]
  onSignals(cb: (all: Record<number, GSignal>) => void): () => void
  sendSignal(seat: number, m: GSignal): void
}

/** Cảm xúc ném vào sân; thứ tự là mã gửi đi, chỉ được thêm vào cuối */
const FEELS = ['👏', '😂', '😱', '🍅', '❤️', '🔥']
const FEEL_MS = 2200
/** Báo hướng ngắm thưa thôi, máy xem tự làm mượt; mỗi tin là một lần tính tiền ở máy chủ */
const SEND_MS = 330

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
const isSlider = (t: EventTarget | null) => t instanceof HTMLInputElement && t.type === 'range'
/** Kéo xa chừng này (so với bề ngang sân) là hết lực */
const PULL = 0.34
const START = { a: -Math.PI / 2, pow: 0.7 }
const FLAT_KEY = 'ccn_bi_flat'
/** Máy này từng vẽ 3D không nổi: ván sau khỏi thử lại */
let weak = false
const SHOTS = [[ROLL_SHOT, 'Lăn', 'M3 17H17', 21], [THROW, 'Ném', 'M3 17Q10 6 17 17', 21], [LOB, 'Thả bổng', 'M4 17Q10 -7 16 17', 21]] as const
/** Trong góc nhìn sau lưng bi, kéo lệch ít thì xoay ít để ngắm được kỹ, kéo hẳn ra sau thì vẫn quay đủ vòng */
const soften = (a: number) => a * (0.55 + 0.45 * Math.abs(a / Math.PI))
/** Cách bắn đi kèm trong phần nghìn của lực, khỏi thêm trường mới vào luật máy chủ */
const packPow = (pow: number, k: number) => (pow > 0 ? Math.max(0.01, Math.min(0.99, Math.round(pow * 100) / 100)) + k / 1000 : 0)
const unpackPow = (p: number) => ({ pow: Math.floor(p * 100 + 0.01) / 100, k: Math.round(p * 1000) % 10 })

/** Hướng nên nhìn khi tới lượt: vào vòng, vào lỗ kế tiếp hoặc vào bi gần nhất */
function facing(s: BBiState, p: number, x: number, y: number): number {
  let to: [number, number] = [RING.x, RING.y]
  if (s.mode === HOLE_MODE && !hunts(s, p)) to = [HOLES[s.next[p] * 2], HOLES[s.next[p] * 2 + 1]]
  else if (s.mode !== RING_MODE) {
    let best = Infinity
    for (const q of s.order) {
      if (q === p || s.sh[q * 2] < 0 || (s.mode === CHASE_MODE && !s.pts[q])) continue
      const d = (s.sh[q * 2] - x) ** 2 + (s.sh[q * 2 + 1] - y) ** 2
      if (d < best) [best, to] = [d, [s.sh[q * 2], s.sh[q * 2 + 1]]]
    }
  }
  return Math.atan2(to[1] - y, to[0] - x)
}

interface Roll {
  key: string
  shot: Shot
  sim: Sim
  from: number // giờ bắt đầu chiếu trên máy này
  heard: number
  told: boolean
}
interface Float {
  x: number
  y: number
  text: string
  color: string
  at: number
}
interface Flying {
  seat: number
  e: number
  at: number
  dx: number
  dy: number
}
interface Aim {
  a: number
  pow: number
  drag: { x: number; y: number } | null
  turn: { x: number; yaw: number } | null // đang kéo phần trên để xoay góc nhìn
  yaw: number // hướng máy quay
  k: number // lăn, ném hay thả bổng
  keys: boolean // đang ngắm bằng phím
}

const quantize = (v: number) => Math.round(v * 100) / 100

export function BanBiBoard({ state: s, seats, mySeat, now, getNow, driver, absent, onSignals, sendSignal, onAction }: BanBiBoardProps) {
  const me = s.order.includes(mySeat) ? mySeat : -1
  const name = (p: number) => (p === me ? 'Bạn' : seats[p]?.name || `Người chơi ${p + 1}`)
  const [spotX, setSpotX] = useState(50)
  const [sent, setSent] = useState(-1) // đã gửi cú bắn của lượt nào
  const [kind, setKind] = useState(ROLL_SHOT)
  const [flat, setFlat] = useState(() => !webglAvailable() || getItem(FLAT_KEY) === '1' || (weak && getItem(FLAT_KEY) !== '0'))
  const [above, setAbove] = useState(false)
  const field = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null) // lớp chữ và cảm xúc phủ lên sân
  const view = useRef<View | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const roll = useRef<Roll | null>(null)
  const floats = useRef<Float[]>([])
  const aim = useRef<Aim>({ ...START, yaw: START.a, k: ROLL_SHOT, drag: null, turn: null, keys: false })
  const held = useRef(new Set<string>())
  const signals = useRef<Record<number, GSignal>>({})
  const flying = useRef<Flying[]>([])
  const shownAim = useRef({ a: 0, p: 0, k: 0, seq: -1 }) // hướng ngắm của người khác, đuổi theo cho mượt
  const out = useRef({ key: '', at: 0, e: 0, n: 0 })
  const moved = useRef(false) // vừa đổi chỗ đặt bi
  const [placing, setPlacing] = useState(-1) // đang chọn chỗ thả sỏi cho cú nào
  const [badSpot, setBadSpot] = useState(false)

  const rolling = !!s.last && now < s.t0
  const canAim = s.phase === 'aim' && s.cur === me && now >= s.t0 && sent !== s.seq
  const waiting = me >= 0 && s.phase === 'aim' && s.cur !== me && now >= s.t0
  const power = me >= 0 ? s.power[me] : 0
  const picking = waiting && placing === s.seq && power >= COST.rock && s.rocks.length < MAX_ROCKS * 3
  const inHand = me >= 0 && s.sh[me * 2] < 0

  const names = seats.map((q, p) => (p === me ? 'Bạn' : q?.name || ''))
  const cur = useRef({ s, me, canAim, spotX, top: false, names })
  useEffect(() => {
    cur.current = { s, me, canAim, spotX, top: above || picking, names }
    aim.current.k = s.fx ? kind : ROLL_SHOT
  })

  // ---- sân 3D tải riêng; trong lúc chờ hoặc nếu hỏng thì có sân phẳng
  useEffect(() => {
    const el = host.current
    if (!el) return
    let gone = false
    view.current = new FlatView(el)
    if (!flat)
      import('./scene3d')
        .then((m) => {
          if (gone) return
          const next = new m.MarbleScene(el, () => !gone && setFlat(true), () => {
            // máy quá yếu thì tự về sân phẳng, trừ khi người chơi đã tự bật 3D
            if (gone || getItem(FLAT_KEY) === '0') return
            weak = true
            setFlat(true)
          })
          view.current = next
        })
        .catch(() => !gone && setFlat(true))
    return () => {
      gone = true
      view.current?.dispose()
      view.current = null
    }
  }, [flat])

  // ---- cảm xúc và hướng ngắm của mọi người
  const fling = useCallback((seat: number, e: number) => {
    const at = getNow()
    flying.current = [...flying.current.filter((f) => at - f.at < FEEL_MS), { seat, e, at, dx: (Math.random() - 0.5) * 12, dy: (Math.random() - 0.5) * 9 }].slice(-24)
  }, [getNow])
  useEffect(() => {
    let first = true
    return onSignals((all) => {
      for (const [k, m] of Object.entries(all)) {
        const seat = Number(k)
        const old = signals.current[seat]
        if (seat === cur.current.me) out.current.n = Math.max(out.current.n, m.n)
        else if (!first && m.n > (old?.n ?? 0) && FEELS[m.e]) {
          fling(seat, m.e)
          sfx.plop()
        }
      }
      signals.current = all
      first = false
    })
  }, [onSignals, fling])
  const lastFeel = useRef(0)
  const feel = (e: number) => {
    const at = performance.now()
    if (me < 0 || at - lastFeel.current < 350) return
    lastFeel.current = at
    out.current.e = e
    out.current.n++
    out.current.key = ''
    fling(me, e)
    sfx.plop()
    const a = aim.current
    sendSignal(me, { k: s.seq, a: quantize(Math.atan2(Math.sin(a.a), Math.cos(a.a))), p: canAim && (a.drag || a.keys) ? packPow(a.pow, a.k) : 0, x: spotX, e, n: out.current.n })
  }
  // máy cũng biết hò reo: máy điều khiển gửi thay sau mỗi cú bắn
  const cheered = useRef(s.seq)
  useEffect(() => {
    if (!driver || !s.last || cheered.current === s.seq || now < s.last.at + s.last.dur) return
    cheered.current = s.seq
    const crowd = s.bots.filter((p) => p !== s.last!.seat)
    if (!crowd.length || Math.random() > 0.5) return
    const p = crowd[Math.floor(Math.random() * crowd.length)]
    const pick = s.last.got.length > 1 ? [0, 2, 5] : s.last.got.length ? [0, 4] : [1, 3]
    const e = pick[Math.floor(Math.random() * pick.length)]
    fling(p, e)
    sendSignal(p, { k: s.seq, a: 0, p: 0, x: 50, e, n: (signals.current[p]?.n ?? 0) + 1 })
  }, [driver, s, now, fling, sendSignal])

  // người đang tới lượt vắng mặt: máy điều khiển bắn thay
  const gone = driver && s.phase === 'aim' && absent.includes(s.cur) && now >= s.t0 + AWAY_MS
  const goneRef = useRef(-1)
  useEffect(() => {
    if (!gone || goneRef.current === s.seq) return
    goneRef.current = s.seq
    onAction({ t: 'tick', now: getNow(), away: true })
  }, [gone, s.seq, onAction, getNow])

  const fire = useCallback(() => {
    const { s, canAim, spotX } = cur.current
    const { a, pow, k } = aim.current
    aim.current.drag = null
    aim.current.keys = false
    if (!canAim) return
    const v = VMIN + (VMAX - VMIN) * pow
    setSent(s.seq)
    cur.current.canAim = false
    onAction({ t: 'shoot', vx: quantize(Math.cos(a) * v), vy: quantize(Math.sin(a) * v), x: spotX, k, now: getNow() })
  }, [onAction, getNow])
  // gửi hỏng (rớt mạng) thì cho bắn lại
  useEffect(() => {
    if (sent !== s.seq) return
    const t = setTimeout(() => setSent(-1), 4000)
    return () => clearTimeout(t)
  }, [sent, s.seq])

  // ---- tới lượt mình
  useEffect(() => {
    if (!canAim) return
    const { s: g, me: p, spotX: x } = cur.current
    const sh = placed(g, p, x)
    const yaw = facing(g, p, sh[p * 2], sh[p * 2 + 1])
    aim.current = { ...aim.current, pow: START.pow, a: yaw, yaw, drag: null, turn: null, keys: false }
    sfx.turn()
    const el = document.activeElement
    if (typing(el) && !(el as HTMLInputElement).value) (el as HTMLElement).blur()
  }, [canAim, s.seq])
  useEffect(() => {
    root.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  const over = s.phase === 'over' && now >= s.t0
  useEffect(() => {
    if (over) sfx.win()
  }, [over])

  // ---- phím: mũi tên để ngắm, phím cách để bắn
  useEffect(() => {
    const keys = held.current
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (typing(e.target) && !isSlider(e.target)) || !cur.current.canAim) return
      const arrow = /^Arrow(Left|Right|Up|Down)$/.test(e.code)
      if (!arrow && e.code !== 'Space' && e.code !== 'Enter') return
      if (arrow && isSlider(e.target)) return
      if (!arrow && e.target instanceof HTMLButtonElement) return
      e.preventDefault()
      if (arrow) {
        keys.add(e.code)
        aim.current.keys = true
      } else if (!e.repeat) {
        if (aim.current.keys) fire()
        else aim.current.keys = true
      }
    }
    const up = (e: KeyboardEvent) => keys.delete(e.code)
    const off = () => keys.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', off)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', off)
    }
  }, [fire])

  // ---- vẽ
  useEffect(() => {
    let raf = 0
    let prev = performance.now()
    let face = { key: '', a: START.a }
    const frame = (pt: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.1, (pt - prev) / 1000)
      prev = pt
      const V = view.current
      if (!V) return
      const { s, me, canAim, spotX, top } = cur.current
      const t = getNow()
      const holes = holesOf(s)

      // cú bắn mới: chiếu lại từ đầu, trừ khi mở trang giữa chừng
      const L = s.last
      // so cả cú bắn chứ không chỉ số thứ tự: hai máy cùng gửi thì cú tới sau có thể thay cú đang chiếu
      const key = L ? [s.seq, L.at, L.vx, L.vy, L.k, ...L.rocks].join() : ''
      if (L && roll.current?.key !== key) {
        const late = t - L.at
        roll.current = { key, shot: L, sim: new Sim(makeBalls(L.ring, L.sh, L.rocks), shooterId(L.seat), L.vx, L.vy, L.k, holes), from: late < 900 ? t : L.at, heard: 0, told: late > L.dur + 1500 }
        if (late < 900) sfx.whoosh()
      }
      const R = L ? roll.current : null
      if (R) {
        const want = ((t - R.from) / 1000) * HZ
        let guard = 0
        while (!R.sim.done && R.sim.step < want && guard++ < 2000) R.sim.tick()
        for (; R.heard < R.sim.hits.length; R.heard++) {
          const h = R.sim.hits[R.heard]
          if (h.v < 6 || want - h.step > HZ / 4) continue
          if (h.b === LAND) {
            V.puff(h.x, h.y, h.v)
            if (h.v > 30) sfx.plop()
          } else if (h.b === SINK) {
            sfx.home()
            floats.current.push({ x: h.x, y: h.y, text: 'Lọt lỗ!', color: '#ffd84d', at: t })
          } else if (h.b === -1 || isRock(h.b)) sfx.plop()
          else sfx.marble(Math.min(1, h.v / 80))
          if (isBoss(h.a) && isBoss(h.b) && (h.a === shooterId(R.shot.seat) || h.b === shooterId(R.shot.seat))) floats.current.push({ x: h.x, y: h.y - 4, text: 'Chọi trúng!', color: '#fff', at: t })
        }
        if (R.sim.done && !R.told) {
          R.told = true
          const S = R.shot
          const boss = R.sim.balls.find((b) => b.id === shooterId(S.seat))
          for (const b of R.sim.balls)
            if (b.id < 100 && !inRing(quantize(b.x), quantize(b.y))) floats.current.push({ x: b.x, y: b.y - 3, text: '+' + VALUE[S.ring[b.id * 3 + 2]], color: COLORS[S.seat], at: t })
          for (const q of S.sunk) floats.current.push({ x: S.sh[q * 2] < 0 ? 50 : R.sim.balls.find((b) => b.id === shooterId(q))!.x, y: R.sim.balls.find((b) => b.id === shooterId(q))!.y - 4, text: '+1', color: COLORS[q], at: t })
          for (const q of S.robbed) floats.current.push({ x: S.sh[q * 2], y: S.sh[q * 2 + 1] - 4, text: '-1', color: COLORS[q], at: t })
          if (S.stuck && boss) floats.current.push({ x: boss.x, y: boss.y - 5, text: S.paid ? 'Mắc vòng, trả 1' : 'Mắc vòng', color: '#fff', at: t })
          if (S.got.length || S.win > 0) sfx.home()
          else if (S.stuck) sfx.plop()
        }
      }
      // bi dừng thì để yên một nhịp cho thấy viên nào văng, rồi mới dọn sân
      const replay = !!R && (!R.sim.done || t < R.from + R.shot.dur + 700)
      const fade = R && R.sim.done ? Math.min(1, Math.max(0, (t - R.from - R.shot.dur) / 650)) : 0
      const turnOn = s.phase === 'aim' && !replay
      const sh = turnOn ? placed(s, s.cur, s.cur === me ? spotX : signals.current[s.cur]?.k === s.seq ? signals.current[s.cur].x : 50) : s.sh
      const balls: Ball[] = replay ? R!.sim.balls : makeBalls(s.ring, sh, s.rocks)
      const kinds = replay ? R!.shot.ring : s.ring

      const boss = turnOn ? (balls.find((b) => b.id === shooterId(s.cur)) ?? null) : null
      let guide: Guide | null = null
      const sight = (boss: Ball, a: number, pow: number, k: number, full: boolean): Guide => {
        const v = VMIN + (VMAX - VMIN) * pow
        return { a, pow, color: `hsl(${Math.round(130 - pow * 130)} 75% 42%)`, path: full ? trace(balls, boss.id, Math.cos(a) * v, Math.sin(a) * v, k, holes, 16 + pow * 44) : null }
      }
      if (boss && canAim) {
        const A = aim.current
        const keys = held.current
        if (A.keys && !A.drag) {
          A.a += ((keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0)) * dt * 0.7
          if (keys.size) A.yaw = A.a
          A.pow = Math.min(1, Math.max(0, A.pow + ((keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0)) * dt * 0.6))
        }
        const pow = (A.drag && A.pow > 0) || (A.keys && !A.drag) ? A.pow : 0
        // cho cả phòng xem mình đang ngắm, chỉ gửi khi có thay đổi
        const now = performance.now()
        const a = quantize(Math.atan2(Math.sin(A.a), Math.cos(A.a)))
        const p = packPow(pow, A.k)
        const said = [s.seq, p ? a : 0, p, spotX].join()
        if (said !== out.current.key && now - out.current.at > SEND_MS) {
          out.current.key = said
          out.current.at = now
          sendSignal(me, { k: s.seq, a, p, x: spotX, e: out.current.e, n: out.current.n })
        }
        if (pow > 0) guide = sight(boss, A.a, pow, A.k, s.dust < 0)
      } else if (boss && s.cur !== me) {
        const m = signals.current[s.cur]
        const v = shownAim.current
        if (m?.k === s.seq && m.p > 0) {
          const near = v.seq === s.seq ? Math.min(1, dt * 9) : 1
          const turn = Math.atan2(Math.sin(m.a - v.a), Math.cos(m.a - v.a))
          v.a += turn * near
          const { pow, k } = unpackPow(m.p)
          v.p += (pow - v.p) * near
          v.k = k
          v.seq = s.seq
          guide = sight(boss, v.a, v.p, k, true)
        } else v.seq = -1
      }

      // máy quay: sau lưng người đang ngắm, chạy theo bi vừa bắn, hoặc nhìn từ trên
      const shot = R ? R.sim.balls.find((b) => b.id === shooterId(R.shot.seat)) : undefined
      let cam: Frame['cam'] = { kind: 'top', x: 50, y: 54, a: START.a }
      if (!top && boss) {
        const key = [s.seq, s.cur, boss.x, boss.y].join()
        if (face.key !== key) face = { key, a: facing(s, s.cur, boss.x, boss.y) }
        // đổi chỗ đặt bi trên vạch thì hướng nhìn đổi theo
        if (canAim && !aim.current.drag && !aim.current.keys && !aim.current.turn && moved.current) {
          moved.current = false
          aim.current.a = aim.current.yaw = face.a
        }
        cam = { kind: 'aim', x: boss.x, y: boss.y, a: canAim ? aim.current.yaw : guide ? guide.a : face.a }
      } else if (!top && replay && shot) cam = { kind: 'roll', x: shot.x, y: shot.y, a: Math.atan2(R!.shot.vy, R!.shot.vx) }
      V.draw({
        t, dt, mode: s.mode, balls, kinds, boss, guide, dust: turnOn && s.dust >= 0, cam, pad: s.fx ? 66 : 0,
        size: (b) => (replay && s.mode === RING_MODE && b.id < 100 && !inRing(quantize(b.x), quantize(b.y)) ? 1 - fade * fade : 1),
      })

      // ---- lớp chữ phủ lên sân, tính bằng px CSS
      const cv = canvas.current
      const g = cv?.getContext('2d')
      if (!cv || !g) return
      const w = cv.clientWidth
      const h = cv.clientHeight
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      // chỉ gán cỡ khi đổi thật, gán lại là canvas bị xoá trắng
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr)
        cv.height = Math.round(h * dpr)
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, w, h)
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineJoin = 'round'
      const u = Math.min(1.25, Math.max(0.8, w / 560))
      for (let i = 0; i < holes.length / 2; i++) {
        const q = V.at(holes[i * 2], holes[i * 2 + 1] - 8, 3)
        if (!q || q.y < -20 || q.y > h + 20) continue
        const goal = s.phase === 'aim' && s.next[s.cur] === i
        const r = Math.min(17, Math.max(9, q.k * 2.2)) * (goal ? 1.15 + Math.sin(t / 240) * 0.09 : 0.9)
        g.beginPath()
        g.arc(q.x, q.y, r, 0, Math.PI * 2)
        g.fillStyle = goal ? '#ffd84d' : 'rgba(255,250,240,.86)'
        g.fill()
        g.strokeStyle = '#3a2412'
        g.lineWidth = 2
        g.stroke()
        g.fillStyle = '#3a2412'
        g.font = `800 ${Math.round(r * 1.25)}px "Be Vietnam Pro", system-ui, sans-serif`
        g.fillText(String(i + 1), q.x, q.y + 1)
      }
      for (const b of balls) {
        if (!isBoss(b.id) || b.hole >= 0) continue
        const p = b.id - 100
        const q = V.at(b.x, b.y, b.z + b.r)
        const name = cur.current.names[p]
        if (!q || !name || (p === me && !top)) continue
        q.y -= b.r * q.k + 13 * u
        if (q.y < 8 || q.y > h) continue
        const text = (s.mode === HOLE_MODE && s.next[p] >= HOLE_COUNT ? '🐯 ' : '') + (name.length > 10 ? name.slice(0, 9) + '…' : name)
        g.font = `700 ${Math.round(12 * u)}px "Be Vietnam Pro", system-ui, sans-serif`
        const half = g.measureText(text).width / 2 + 7
        g.beginPath()
        g.roundRect(q.x - half, q.y - 9 * u, half * 2, 18 * u, 9 * u)
        g.fillStyle = 'rgba(43,26,14,.78)'
        g.fill()
        g.strokeStyle = COLORS[p]
        g.lineWidth = 1.5
        g.stroke()
        g.fillStyle = '#fff'
        g.fillText(text, q.x, q.y + 0.5)
      }
      // cảm xúc bay từ thẻ tên của người gửi tới bi đang được chú ý
      const mark = boss ?? shot
      const spot = (mark && V.at(mark.x, mark.y, mark.z)) || { x: w / 2, y: h / 2, k: 5 }
      const row = [...s.order].sort((a, b) => a - b)
      flying.current = flying.current.filter((f) => t - f.at < FEEL_MS)
      const R0 = 21 * u
      for (const f of flying.current) {
        const q = Math.min(1, Math.max(0, (t - f.at) / 520))
        const sx = ((row.indexOf(f.seat) + 0.5) / row.length) * w
        const ex = Math.min(w - R0, Math.max(R0, spot.x + f.dx * 11 * u))
        const ey = Math.min(h - R0, Math.max(R0, spot.y - 62 * u + f.dy * 9 * u))
        const rest = Math.max(0, (t - f.at - 520) / (FEEL_MS - 520))
        g.globalAlpha = 1 - rest * rest
        g.save()
        g.translate(sx + (ex - sx) * q, ey * q - Math.sin(q * Math.PI) * 24 - rest * 22)
        g.rotate((1 - q) * 5)
        g.beginPath()
        g.arc(0, 0, R0, 0, Math.PI * 2)
        g.fillStyle = COLORS[f.seat]
        g.fill()
        g.strokeStyle = '#3a2412'
        g.lineWidth = 2.5
        g.stroke()
        g.fillStyle = '#000'
        g.font = `${Math.round(R0 * 1.22)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`
        g.fillText(FEELS[f.e], 0, 2)
        g.restore()
      }
      g.globalAlpha = 1

      floats.current = floats.current.filter((f) => t - f.at < 1300 && t >= f.at - 1000)
      for (const f of floats.current) {
        const at = V.at(f.x, f.y, 5)
        if (!at) continue
        const q = (t - f.at) / 1300
        g.globalAlpha = Math.max(0, Math.min(1, 3 - q * 3))
        g.font = `800 ${Math.round(24 * u)}px "Be Vietnam Pro", system-ui, sans-serif`
        const half = g.measureText(f.text).width / 2 + 5
        const x = Math.min(w - half, Math.max(half, at.x))
        const y = Math.max(24, at.y - q * 34)
        g.strokeStyle = '#3a2412'
        g.lineWidth = 6
        g.strokeText(f.text, x, y)
        g.fillStyle = f.color
        g.fillText(f.text, x, y)
      }
      g.globalAlpha = 1
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [getNow, sendSignal])

  // ---- kéo thả
  const pull = (e: React.PointerEvent<HTMLDivElement>) => {
    const A = aim.current
    const box = e.currentTarget
    if (A.turn) {
      A.yaw = A.turn.yaw - ((e.clientX - A.turn.x) / box.clientWidth) * 2.6
      A.a = A.yaw
      return
    }
    const d = A.drag
    if (!d) return
    const x = d.x - e.clientX
    const y = d.y - e.clientY
    const len = Math.hypot(x, y)
    const full = Math.max(110, Math.min(260, Math.min(box.clientWidth, box.clientHeight) * PULL * 1.25))
    const map = view.current?.flat || cur.current.top
    if (len > 10) A.a = map ? Math.atan2(y, x) : A.yaw + soften(Math.atan2(x, -y))
    A.pow = len < 14 ? 0 : Math.min(1, Math.max(0.001, (len - 14) / (full - 14)))
  }

  // móc cho kiểm thử tự động
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>
    w.__ccnBi = () => ({ flying: flying.current.map((f) => ({ seat: f.seat, e: f.e })), signals: signals.current, key: roll.current?.key ?? '', aim: { ...aim.current }, flat: view.current?.flat, spot: (() => { const { s, me, spotX } = cur.current; if (me < 0) return null; const sh = placed(s, me, spotX); return view.current?.at(sh[me * 2], sh[me * 2 + 1], 3) ?? null })(), canAim: cur.current.canAim, rolling: !!roll.current && !roll.current.sim.done, balls: roll.current?.sim.balls ?? [], t: getNow() })
    w.__ccnBiAt = (x: number, y: number) => view.current?.at(x, y, 0) ?? null
    return () => {
      delete w.__ccnBi
      delete w.__ccnBiAt
    }
  }, [getNow])

  // ---- chữ
  const pts = rolling ? s.last!.pts : s.pts
  const left = Math.max(0, Math.ceil((s.until - now) / 1000))
  const L = s.last
  const wins = winners(s)
  const turnNo = Math.min(s.turns, s.used[s.cur] + 1)
  const worth = L ? L.got.reduce((a, k) => a + VALUE[k], 0) : 0
  const tiger = (p: number) => s.mode === HOLE_MODE && hunts(s, p)

  let title = ''
  if (over) title = wins.length > 1 ? 'Hoà điểm nhau!' : wins[0] === me ? '🏆 Bạn thắng!' : `🏆 ${name(wins[0])} thắng!`
  else if (!rolling && now < s.t0) title = `${name(s.cur)} bắn trước!`
  else if (rolling && L && now > L.at + L.dur) {
    if (L.fresh) title = 'Sạch vòng! Rải mẻ mới'
    else if (L.sunk.includes(L.seat) && tiger(L.seat)) title = L.seat === me ? '🐯 Bạn thành cọp!' : `🐯 ${name(L.seat)} thành cọp!`
    else if (L.got.length > 2) title = `${name(L.seat)} hốt ${L.got.length} viên!`
    else if (L.again) title = L.seat === me ? 'Bắn tiếp!' : ''
  }

  let hint = ''
  if (over) hint = me < 0 ? 'Hết ván rồi.' : wins.includes(me) ? 'Tay bắn bi số một xóm là đây!' : 'Tiếc quá, ván sau gỡ nhé!'
  else if (rolling && L) {
    if (now < L.at + L.dur) hint = L.seat === me ? L.k === ROLL_SHOT ? 'Bi đang lăn…' : 'Bi đang bay…' : `${name(L.seat)} vừa bắn…`
    else if (L.got.length) hint = `${name(L.seat)} được ${worth} điểm${L.again ? ', bắn tiếp cú nữa' : ''}.`
    else if (L.stuck) hint = `${name(L.seat)} mắc bi trong vòng${L.paid ? ', phải trả 1 điểm' : ''}.`
    else if (L.sunk.includes(L.seat)) hint = `${name(L.seat)} vào lỗ, được 1 điểm${L.again ? ', bắn tiếp cú nữa' : ''}.`
    else if (L.sunk.length) hint = `${name(L.sunk[0])} được đẩy xuống lỗ, được 1 điểm!`
    else if (L.robbed.length) hint = `${name(L.seat)} chọi trúng bi của ${L.robbed.map((q) => (q === me ? 'bạn' : name(q))).join(', ')}, lấy ${L.robbed.length} điểm${L.again ? ', bắn tiếp cú nữa' : ''}.`
    else if (L.win > 0) hint = `${name(L.seat)} bắt được mồi, thêm ${L.win} điểm${L.again ? ', bắn tiếp cú nữa' : ''}.`
    else hint = `${name(L.seat)} bắn trượt.`
  } else if (s.cur === me) hint = s.chain ? `Cú thứ ${s.chain + 1} trong tối đa ${MAX_CHAIN} cú. Kéo lùi rồi thả!` : s.mode === CHASE_MODE ? 'Tới bạn! Nhắm bi người khác, kéo lùi rồi thả.' : tiger(me) ? 'Bạn là cọp! Bắn trúng bi ai cũng được điểm.' : s.mode === HOLE_MODE ? `Tới bạn! Bắn vào lỗ số ${s.next[me] + 1}. Kéo lùi rồi thả.` : 'Tới bạn! Kéo lùi trên sân rồi thả để bắn.'
  else if (picking) hint = badSpot ? 'Chỗ này không thả được, chọn chỗ trống khác.' : 'Chạm vào chỗ trống trên sân để thả sỏi.'
  else hint = me >= 0 && !s.bets[me] ? `${name(s.cur)} đang ngắm. Trúng hay trượt?` : `${name(s.cur)} đang ngắm bắn…`
  if (!over && s.cur === me && !rolling && s.dust >= 0) hint = `${name(s.dust)} thổi bụi mù mịt, mất đường ngắm rồi!`
  if (rolling && L && now >= L.at + L.dur && me >= 0 && L.right.includes(me)) hint += ' Bạn đoán đúng, +1 ⚡'

  return (
    <div className="bi" ref={root}>
      <div className="bi-top" style={{ '--n': s.order.length, '--m': s.order.length > 4 ? 3 : s.order.length === 4 ? 2 : s.order.length } as CSSProperties}>
        {[...s.order].sort((a, b) => a - b).map((p) => (
          <div key={p} className={`bi-who ${p === s.cur && !over && !rolling ? 'bi-on' : ''}`} style={{ '--sc': COLORS[p] } as CSSProperties}>
            <Boss seat={p} />
            <SeatHead seat={p} accent={COLORS[p]} size={28} />
            <b>{name(p)}</b>
            {s.bets[p] > 0 && <span title={s.bets[p] === HIT ? 'Đoán trúng' : 'Đoán trượt'}>{s.bets[p] === HIT ? '🎯' : '💨'}</span>}
            {s.mode === HOLE_MODE && <Dots n={rolling && s.last!.sunk.includes(p) ? s.next[p] - 1 : s.next[p]} />}
            <strong key={pts[p]}>{pts[p]}</strong>
          </div>
        ))}
      </div>
      <div
        ref={field}
        role="img"
        aria-label={s.mode === RING_MODE ? `Sân bi, còn ${s.ring.length / 3} viên trong vòng` : 'Sân bi'}
        className={`bi-field ${canAim ? 'bi-ready' : picking ? 'bi-pick' : ''}`}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return
          const r = e.currentTarget.getBoundingClientRect()
          if (picking && e.button === 0) {
            const at = view.current?.ground(e.clientX - r.left, e.clientY - r.top)
            const ok = !!at && rockFits(s, quantize(at.x), quantize(at.y))
            setBadSpot(!ok)
            if (!at || !ok) return
            setPlacing(-1)
            onAction({ t: 'rock', n: s.seq, x: at.x, y: at.y })
            return
          }
          if (!canAim || e.button !== 0 || aim.current.drag || aim.current.turn) return
          e.preventDefault()
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
          e.currentTarget.setPointerCapture(e.pointerId)
          aim.current.keys = false
          // sân 3D: kéo ở phần trên là xoay góc nhìn, kéo từ viên bi trở xuống là bắn
          if (!view.current?.flat && !above && e.clientY - r.top < r.height * 0.36) aim.current.turn = { x: e.clientX, yaw: aim.current.yaw }
          else {
            aim.current.drag = { x: e.clientX, y: e.clientY }
            aim.current.pow = 0
          }
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && pull(e)}
        onPointerUp={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
          aim.current.turn = null
          if (!aim.current.drag) return
          pull(e)
          if (aim.current.pow > 0) fire()
          else aim.current.drag = null
        }}
        onPointerCancel={() => (aim.current.drag = aim.current.turn = null)}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div ref={host} className="bi-view" />
        <canvas ref={canvas} aria-hidden />
        {!over && (
          <button type="button" className="bi-eye" aria-pressed={above} aria-label={above ? 'Nhìn sau viên bi' : 'Nhìn từ trên'} title={above ? 'Nhìn sau viên bi' : 'Nhìn từ trên'} hidden={flat} onClick={() => setAbove(!above)}>
            {above ? '🔮' : '🗺️'}
          </button>
        )}
        {s.fx && s.cur === me && !rolling && !over && (
          <div className="bi-shots" role="group" aria-label="Cách bắn">
            {SHOTS.map(([k, text, d]) => (
              <button key={k} type="button" aria-pressed={kind === k} disabled={!canAim} onClick={() => setKind(k)}>
                <svg viewBox="0 0 24 20" width="30" height="25" aria-hidden>
                  <path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeDasharray="1.6 2.4" strokeLinecap="round" />
                  <circle cx="19" cy="15.6" r="3.2" fill="currentColor" />
                </svg>
                {text}
              </button>
            ))}
          </div>
        )}
        <div className="bi-round">Lượt {turnNo}/{s.turns}</div>
        {!over && !rolling && now >= s.t0 && <div className={`bi-clock ${left <= 5 ? 'bi-warn' : ''}`} role="timer" aria-label={`Còn ${left} giây trong ${AIM_MS / 1000} giây`}>{left}</div>}
        {title && <div key={title} className="bi-title" role="status">{title}</div>}
      </div>
      {over ? (
        <div className="bi-final">
          <p>{hint}</p>
          <ol>
            {ranking(s).map((p) => (
              <li key={p} style={{ '--sc': COLORS[p] } as CSSProperties}>
                <b>{wins.includes(p) ? '🏆' : 1 + s.order.filter((q) => s.pts[q] > s.pts[p]).length}</b>
                <Boss seat={p} />
                <span>{name(p)}</span>
                <strong>{s.pts[p]} điểm</strong>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div className="bi-ctl">
          <p className={`bi-hint ${canAim ? 'bi-mine' : ''}`} aria-live="polite">{hint}</p>
          {me >= 0 && (
            <>
              <div className="bi-act">
                {s.cur === me && !rolling ? (
                  <>
                    <label className={`bi-spot ${canAim && inHand ? '' : 'bi-hide'}`}>
                      Chỗ đặt bi
                      <input type="range" min={LINE_MIN} max={LINE_MAX} step={1} value={spotX} disabled={!canAim || !inHand} onChange={(e) => {
                          moved.current = true
                          setSpotX(freeX(s, Number(e.target.value)))
                        }} />
                    </label>
                    {s.dust >= 0 && (
                      <button type="button" disabled={!canAim || power < COST.wipe} onClick={() => onAction({ t: 'wipe', n: s.seq })}>
                        Lau bụi <small>🧹 {COST.wipe} ⚡</small>
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    {([[HIT, 'Trúng', '🎯'], [MISS, 'Trượt', '💨']] as const).map(([v, text, icon]) => (
                      <button key={v} type="button" className={s.bets[me] === v ? 'bi-chosen' : ''} disabled={!waiting || s.bets[me] > 0} onClick={() => onAction({ t: 'bet', v, n: s.seq })}>
                        {text} <small>{icon} +1 ⚡</small>
                      </button>
                    ))}
                    <button type="button" className="bi-prank" disabled={!waiting || power < COST.dust || s.dust >= 0} onClick={() => onAction({ t: 'dust', n: s.seq })}>
                      Thổi bụi <small>🌪️ {COST.dust} ⚡</small>
                    </button>
                    <button
                      type="button"
                      className={`bi-prank ${picking ? 'bi-chosen' : ''}`}
                      disabled={!waiting || power < COST.rock || s.rocks.length >= MAX_ROCKS * 3}
                      onClick={() => {
                        setBadSpot(false)
                        setPlacing(picking ? -1 : s.seq)
                      }}
                    >
                      Thả sỏi <small>🪨 {COST.rock} ⚡</small>
                    </button>
                  </>
                )}
              </div>
              <div className="bi-feel">
                <b title="Năng lượng để phá nhau">{power} ⚡</b>
                {FEELS.map((f, i) => (
                  <button key={f} type="button" aria-label={`Ném ${f} vào sân`} onClick={() => feel(i)}>
                    {f}
                  </button>
                ))}
              </div>
            </>
          )}
          {s.mode === RING_MODE && <div className="bi-key">
            <span><Kind kind={0} /> 1 điểm</span>
            <span><Kind kind={STEEL} /> bi sắt 2 điểm</span>
            <span><Kind kind={CAT} /> mắt mèo 3 điểm</span>
          </div>}
          {me >= 0 && (
            <p className="bi-kbd">
              {webglAvailable() && (
                <button type="button" className="bi-mode" onClick={() => {
                  setItem(FLAT_KEY, flat ? '0' : '1')
                  setFlat(!flat)
                }}>
                  {flat ? 'Bật sân 3D' : 'Tắt sân 3D'}
                </button>
              )}
              <span>
              Dùng phím: <kbd>←</kbd> <kbd>→</kbd> xoay hướng, <kbd>↑</kbd> <kbd>↓</kbd> chỉnh lực, <kbd>Phím cách</kbd> để bắn.
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  )
}

/** Bắn lỗ: đã vào mấy lỗ, đủ ba thì thành cọp */
const Dots = ({ n }: { n: number }) => (
  <span className="bi-dots" title={n >= HOLE_COUNT ? 'Cọp' : `Đã vào ${n} lỗ`}>
    {n >= HOLE_COUNT ? '🐯' : Array.from({ length: HOLE_COUNT }, (_, i) => <i key={i} className={i < n ? 'bi-in' : ''} />)}
  </span>
)

/** Viên bi nhỏ vẽ bằng đúng nét vẽ trên sân */
function Stamp({ size, id, draw }: { size: number; id: string; draw: (g: CanvasRenderingContext2D) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const g = ref.current?.getContext('2d')
    if (!g) return
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, size * 2, size * 2)
    g.translate(size, size)
    g.scale(size * 0.9, size * 0.9)
    draw(g)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, id])
  return <canvas ref={ref} width={size * 2} height={size * 2} style={{ width: size, height: size }} aria-hidden />
}
const Boss = ({ seat }: { seat: number }) => <Stamp size={26} id={'p' + seat} draw={(g) => bossMarble(g, seat, 0.5)} />
const Kind = ({ kind }: { kind: number }) => <Stamp size={20} id={'k' + kind} draw={(g) => smallMarble(g, kind, 0.3)} />
