// Giao diện "Bắn Bi": kéo lùi trên sân rồi thả như giàn thun; mọi máy tự chiếu lại đường lăn từ cùng một cú bắn.
import { SeatHead } from '../../look/Head'
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import type { BoardProps } from '../types'
import type { GSignal } from '../../net/groom'
import { sfx } from '../../sound'
import { EDGE, VIEW_H, VIEW_W, bossMarble, dust, ground, rock, smallMarble } from './art'
import { COLORS } from './look'
import { AIM_MS, AWAY_MS, COST, HIT, MAX_CHAIN, MAX_ROCKS, MISS, rockFits, freeX, placed, ranking, winners, type BBiAction, type BBiState, type Shot } from './logic'
import { CAT, HZ, LINE_MAX, LINE_MIN, ROCK_R, SHOOTER_R, STEEL, Sim, VALUE, VMAX, VMIN, firstHit, inRing, isBoss, isRock, makeBalls, shooterId, type Ball } from './sim'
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
const SEND_MS = 160

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
const isSlider = (t: EventTarget | null) => t instanceof HTMLInputElement && t.type === 'range'
/** Kéo xa chừng này (so với bề ngang sân) là hết lực */
const PULL = 0.34
const START = { a: -Math.PI / 2, pow: 0.7 }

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
  keys: boolean // đang ngắm bằng phím
}

const quantize = (v: number) => Math.round(v * 100) / 100

export function BanBiBoard({ state: s, seats, mySeat, now, getNow, driver, absent, onSignals, sendSignal, onAction }: BanBiBoardProps) {
  const me = s.order.includes(mySeat) ? mySeat : -1
  const name = (p: number) => (p === me ? 'Bạn' : seats[p]?.name || `Người chơi ${p + 1}`)
  const [spotX, setSpotX] = useState(50)
  const [sent, setSent] = useState(-1) // đã gửi cú bắn của lượt nào
  const canvas = useRef<HTMLCanvasElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const roll = useRef<Roll | null>(null)
  const floats = useRef<Float[]>([])
  const aim = useRef<Aim>({ ...START, drag: null, keys: false })
  const held = useRef(new Set<string>())
  const signals = useRef<Record<number, GSignal>>({})
  const flying = useRef<Flying[]>([])
  const shownAim = useRef({ a: 0, p: 0, seq: -1 }) // hướng ngắm của người khác, đuổi theo cho mượt
  const out = useRef({ key: '', at: 0, e: 0, n: 0 })
  const [placing, setPlacing] = useState(-1) // đang chọn chỗ thả sỏi cho cú nào
  const [badSpot, setBadSpot] = useState(false)

  const rolling = !!s.last && now < s.t0
  const canAim = s.phase === 'aim' && s.cur === me && now >= s.t0 && sent !== s.seq
  const waiting = me >= 0 && s.phase === 'aim' && s.cur !== me && now >= s.t0
  const power = me >= 0 ? s.power[me] : 0
  const picking = waiting && placing === s.seq && power >= COST.rock && s.rocks.length < MAX_ROCKS * 3
  const inHand = me >= 0 && s.sh[me * 2] < 0

  const cur = useRef({ s, me, canAim, spotX })
  useEffect(() => {
    cur.current = { s, me, canAim, spotX }
  })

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
    sendSignal(me, { k: s.seq, a: quantize(Math.atan2(Math.sin(a.a), Math.cos(a.a))), p: canAim && (a.drag || a.keys) ? quantize(a.pow) : 0, x: spotX, e, n: out.current.n })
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
    const { a, pow } = aim.current
    aim.current.drag = null
    aim.current.keys = false
    if (!canAim) return
    const v = VMIN + (VMAX - VMIN) * pow
    setSent(s.seq)
    cur.current.canAim = false
    onAction({ t: 'shoot', vx: quantize(Math.cos(a) * v), vy: quantize(Math.sin(a) * v), x: spotX, now: getNow() })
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
    aim.current = { ...START, drag: null, keys: false }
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
    let base: HTMLCanvasElement | null = null
    const frame = (pt: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.1, (pt - prev) / 1000)
      prev = pt
      const cv = canvas.current
      const g = cv?.getContext('2d')
      if (!cv || !g) return
      const { s, me, canAim, spotX } = cur.current
      const t = getNow()
      // chỉ gán cỡ khi đổi thật, gán lại là canvas bị xoá trắng
      const px = Math.max(1, Math.round(cv.clientWidth * Math.min(2, window.devicePixelRatio || 1)))
      const py = Math.round((px * VIEW_H) / VIEW_W)
      if (cv.width !== px || cv.height !== py) {
        cv.width = px
        cv.height = py
      }
      const k = px / VIEW_W
      if (!base || base.width !== px) {
        base = document.createElement('canvas')
        base.width = px
        base.height = py
        const b = base.getContext('2d')!
        b.scale(k, k)
        ground(b)
      }

      // cú bắn mới: chiếu lại từ đầu, trừ khi mở trang giữa chừng
      const L = s.last
      // so cả cú bắn chứ không chỉ số thứ tự: hai máy cùng gửi thì cú tới sau có thể thay cú đang chiếu
      const key = L ? [s.seq, L.at, L.vx, L.vy, ...L.rocks].join() : ''
      if (L && roll.current?.key !== key) {
        const late = t - L.at
        roll.current = { key, shot: L, sim: new Sim(makeBalls(L.ring, L.sh, L.rocks), shooterId(L.seat), L.vx, L.vy), from: late < 900 ? t : L.at, heard: 0, told: late > L.dur + 1500 }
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
          if (h.b === -1 || isRock(h.b)) sfx.plop()
          else sfx.marble(Math.min(1, h.v / 80))
          if (isBoss(h.a) && isBoss(h.b)) floats.current.push({ x: h.x, y: h.y - 4, text: 'Chọi trúng!', color: '#fff', at: t })
        }
        if (R.sim.done && !R.told) {
          R.told = true
          const S = R.shot
          const boss = R.sim.balls.find((b) => b.id === shooterId(S.seat))
          for (const b of R.sim.balls)
            if (b.id < 100 && !inRing(quantize(b.x), quantize(b.y))) floats.current.push({ x: b.x, y: b.y - 3, text: '+' + VALUE[S.ring[b.id * 3 + 2]], color: COLORS[S.seat], at: t })
          for (const q of S.robbed) floats.current.push({ x: S.sh[q * 2], y: S.sh[q * 2 + 1] - 4, text: '-1', color: COLORS[q], at: t })
          if (S.stuck && boss) floats.current.push({ x: boss.x, y: boss.y - 5, text: S.paid ? 'Mắc vòng, trả 1' : 'Mắc vòng', color: '#fff', at: t })
          if (S.got.length) sfx.home()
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

      g.setTransform(1, 0, 0, 1, 0, 0)
      g.drawImage(base, 0, 0)
      g.setTransform(k, 0, 0, k, EDGE * k, EDGE * k)
      for (const b of balls) {
        g.beginPath()
        g.ellipse(b.x + 0.9, b.y + 1.2, b.r * 1.02, b.r * 0.9, 0, 0, Math.PI * 2)
        g.fillStyle = 'rgba(70,38,14,.32)'
        g.fill()
      }
      // vòng sáng quanh bi của người đang tới lượt
      const boss = turnOn ? balls.find((b) => b.id === shooterId(s.cur)) : undefined
      if (boss) {
        const beat = 1 + Math.sin(t / 220) * 0.12
        g.beginPath()
        g.arc(boss.x, boss.y, boss.r * 1.75 * beat, 0, Math.PI * 2)
        g.strokeStyle = '#fff'
        g.lineWidth = 0.7
        g.stroke()
      }

      /** Dây thun và đường ngắm; bị thổi bụi thì chỉ còn dây thun */
      const guide = (boss: Ball, a: number, pow: number, full: boolean) => {
        const dx = Math.cos(a)
        const dy = Math.sin(a)
        const see = firstHit(balls, boss.id, dx, dy, 16 + pow * 44)
        const hot = `hsl(${Math.round(130 - pow * 130)} 75% 42%)`
        // dây thun kéo lùi
        const back = boss.r + 2 + pow * 13
        g.lineCap = 'round'
        for (const [c, lw] of [['#3a2412', 3], [hot, 1.8]] as const) {
          g.beginPath()
          g.moveTo(boss.x - dx * boss.r, boss.y - dy * boss.r)
          g.lineTo(boss.x - dx * back, boss.y - dy * back)
          g.strokeStyle = c
          g.lineWidth = lw
          g.stroke()
        }
        if (!full) return
        g.fillStyle = '#fff'
        g.strokeStyle = 'rgba(58,36,18,.7)'
        g.lineWidth = 0.3
        for (let d = boss.r + 2.5; d < see.d; d += 3.4) {
          g.beginPath()
          g.arc(boss.x + dx * d, boss.y + dy * d, 0.72, 0, Math.PI * 2)
          g.fill()
          g.stroke()
        }
        if (see.ball) {
          const hx = boss.x + dx * see.d
          const hy = boss.y + dy * see.d
          g.beginPath()
          g.arc(hx, hy, SHOOTER_R, 0, Math.PI * 2)
          g.setLineDash([1.3, 1])
          g.strokeStyle = '#fff'
          g.lineWidth = 0.6
          g.stroke()
          g.setLineDash([])
          const far = see.ball.r + SHOOTER_R
          const ux = (see.ball.x - hx) / far
          const uy = (see.ball.y - hy) / far
          g.beginPath()
          g.moveTo(see.ball.x + ux * see.ball.r, see.ball.y + uy * see.ball.r)
          g.lineTo(see.ball.x + ux * (see.ball.r + 6), see.ball.y + uy * (see.ball.r + 6))
          g.lineWidth = 0.9
          g.stroke()
        }
      }
      if (boss && canAim) {
        const A = aim.current
        const keys = held.current
        if (A.keys && !A.drag) {
          A.a += ((keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0)) * dt * 0.7
          A.pow = Math.min(1, Math.max(0, A.pow + ((keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0)) * dt * 0.6))
        }
        const pow = (A.drag && A.pow > 0) || (A.keys && !A.drag) ? A.pow : 0
        // cho cả phòng xem mình đang ngắm, chỉ gửi khi có thay đổi
        const now = performance.now()
        const a = quantize(Math.atan2(Math.sin(A.a), Math.cos(A.a)))
        const said = [s.seq, a, quantize(pow), spotX].join()
        if (said !== out.current.key && now - out.current.at > SEND_MS) {
          out.current.key = said
          out.current.at = now
          sendSignal(me, { k: s.seq, a, p: quantize(pow), x: spotX, e: out.current.e, n: out.current.n })
        }
        if (pow > 0) guide(boss, A.a, pow, s.dust < 0)
      } else if (boss && s.cur !== me) {
        const m = signals.current[s.cur]
        const v = shownAim.current
        if (m?.k === s.seq && m.p > 0) {
          const near = v.seq === s.seq ? Math.min(1, dt * 14) : 1
          const turn = Math.atan2(Math.sin(m.a - v.a), Math.cos(m.a - v.a))
          v.a += turn * near
          v.p += (m.p - v.p) * near
          v.seq = s.seq
          guide(boss, v.a, v.p, true)
        } else v.seq = -1
      }

      for (const b of balls) {
        if (isRock(b.id)) {
          rock(g, b.x, b.y, ROCK_R)
          continue
        }
        const out = replay && b.id < 100 && !inRing(quantize(b.x), quantize(b.y))
        g.save()
        g.translate(b.x, b.y)
        const z = out ? 1 - fade * fade : 1
        g.scale(b.r * z, b.r * z)
        if (b.id >= 100) bossMarble(g, b.id - 100, b.roll / b.r)
        else smallMarble(g, kinds[b.id * 3 + 2], b.roll / b.r + b.id)
        g.restore()
      }

      if (turnOn && s.dust >= 0 && boss) dust(g, boss.x, boss.y, t)
      // cảm xúc bay từ thẻ tên của người gửi tới bi đang được chú ý
      const mark = boss ?? (R && replay ? R.sim.balls.find((b) => b.id === shooterId(R.shot.seat)) : undefined)
      const row = [...s.order].sort((a, b) => a - b)
      flying.current = flying.current.filter((f) => t - f.at < FEEL_MS)
      for (const f of flying.current) {
        const q = Math.min(1, Math.max(0, (t - f.at) / 520))
        const sx = ((row.indexOf(f.seat) + 0.5) / row.length) * 100
        const ex = Math.min(94, Math.max(6, (mark?.x ?? 50) + f.dx))
        const ey = Math.min(100, Math.max(12, (mark?.y ?? 42) - 9 + f.dy))
        const rest = Math.max(0, (t - f.at - 520) / (FEEL_MS - 520))
        g.globalAlpha = 1 - rest * rest
        g.save()
        g.translate(sx + (ex - sx) * q, ey * q - Math.sin(q * Math.PI) * 6 - rest * 5)
        g.rotate((1 - q) * 5)
        g.beginPath()
        g.arc(0, 0, 5.2, 0, Math.PI * 2)
        g.fillStyle = COLORS[f.seat]
        g.fill()
        g.strokeStyle = '#3a2412'
        g.lineWidth = 0.6
        g.stroke()
        g.fillStyle = '#000'
        g.font = '6.4px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif'
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.fillText(FEELS[f.e], 0, 0.5)
        g.restore()
      }
      g.globalAlpha = 1

      floats.current = floats.current.filter((f) => t - f.at < 1300 && t >= f.at - 1000)
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineJoin = 'round'
      for (const f of floats.current) {
        const q = (t - f.at) / 1300
        g.globalAlpha = Math.min(1, 3 - q * 3)
        g.font = '800 6px "Be Vietnam Pro", system-ui, sans-serif'
        const half = g.measureText(f.text).width / 2 + 1
        const x = Math.min(100 - half, Math.max(half, f.x))
        const y = Math.max(5, f.y - q * 7)
        g.strokeStyle = '#3a2412'
        g.lineWidth = 1.7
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
  const pull = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = aim.current.drag
    if (!d) return
    const x = d.x - e.clientX
    const y = d.y - e.clientY
    const len = Math.hypot(x, y)
    const full = e.currentTarget.clientWidth * PULL
    if (len > 10) aim.current.a = Math.atan2(y, x)
    aim.current.pow = len < 14 ? 0 : Math.min(1, Math.max(0.001, (len - 14) / (full - 14)))
  }

  // móc cho kiểm thử tự động
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>
    w.__ccnBi = () => ({ flying: flying.current.map((f) => ({ seat: f.seat, e: f.e })), signals: signals.current, key: roll.current?.key ?? '', aim: { ...aim.current }, canAim: cur.current.canAim, rolling: !!roll.current && !roll.current.sim.done, balls: roll.current?.sim.balls ?? [], t: getNow() })
    return () => void delete w.__ccnBi
  }, [getNow])

  // ---- chữ
  const pts = rolling ? s.last!.pts : s.pts
  const left = Math.max(0, Math.ceil((s.until - now) / 1000))
  const L = s.last
  const wins = winners(s)
  const turnNo = Math.min(s.turns, s.used[s.cur] + 1)
  const worth = L ? L.got.reduce((a, k) => a + VALUE[k], 0) : 0

  let title = ''
  if (over) title = wins.length > 1 ? 'Hoà điểm nhau!' : wins[0] === me ? '🏆 Bạn thắng!' : `🏆 ${name(wins[0])} thắng!`
  else if (!rolling && now < s.t0) title = `${name(s.cur)} bắn trước!`
  else if (rolling && L && now > L.at + L.dur) {
    if (L.fresh) title = 'Sạch vòng! Rải mẻ mới'
    else if (L.got.length > 2) title = `${name(L.seat)} hốt ${L.got.length} viên!`
    else if (L.again) title = L.seat === me ? 'Bắn tiếp!' : ''
  }

  let hint = ''
  if (over) hint = me < 0 ? 'Hết ván rồi.' : wins.includes(me) ? 'Tay bắn bi số một xóm là đây!' : 'Tiếc quá, ván sau gỡ nhé!'
  else if (rolling && L) {
    if (now < L.at + L.dur) hint = L.seat === me ? 'Bi đang lăn…' : `${name(L.seat)} vừa bắn…`
    else if (L.got.length) hint = `${name(L.seat)} được ${worth} điểm${L.again ? ', bắn tiếp cú nữa' : ''}.`
    else if (L.stuck) hint = `${name(L.seat)} mắc bi trong vòng${L.paid ? ', phải trả 1 điểm' : ''}.`
    else if (L.robbed.length) hint = `${name(L.seat)} chọi trúng bi cái của ${name(L.robbed[0]).replace('Bạn', 'bạn')}, lấy 1 điểm.`
    else hint = `${name(L.seat)} bắn trượt.`
  } else if (s.cur === me) hint = s.chain ? `Cú thứ ${s.chain + 1} trong tối đa ${MAX_CHAIN} cú. Kéo lùi rồi thả!` : 'Tới bạn! Kéo lùi trên sân rồi thả để bắn.'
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
            <strong key={pts[p]}>{pts[p]}</strong>
          </div>
        ))}
      </div>
      <div className="bi-field">
        <canvas
          ref={canvas}
          role="img"
          aria-label={`Sân bi, còn ${s.ring.length / 3} viên trong vòng`}
          className={canAim ? 'bi-ready' : picking ? 'bi-pick' : ''}
          style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}`, '--ar': VIEW_W / VIEW_H } as CSSProperties}
          onPointerDown={(e) => {
            if (picking && e.button === 0) {
              const r = e.currentTarget.getBoundingClientRect()
              const x = ((e.clientX - r.left) / r.width) * VIEW_W - EDGE
              const y = ((e.clientY - r.top) / r.height) * VIEW_H - EDGE
              const ok = rockFits(s, quantize(x), quantize(y))
              setBadSpot(!ok)
              if (!ok) return
              setPlacing(-1)
              onAction({ t: 'rock', n: s.seq, x, y })
              return
            }
            if (!canAim || e.button !== 0 || aim.current.drag) return
            e.preventDefault()
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
            e.currentTarget.setPointerCapture(e.pointerId)
            aim.current.drag = { x: e.clientX, y: e.clientY }
            aim.current.pow = 0
            aim.current.keys = false
          }}
          onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && pull(e)}
          onPointerUp={(e) => {
            if (!aim.current.drag || !e.currentTarget.hasPointerCapture(e.pointerId)) return
            pull(e)
            if (aim.current.pow > 0) fire()
            else aim.current.drag = null
          }}
          onPointerCancel={() => (aim.current.drag = null)}
          onContextMenu={(e) => e.preventDefault()}
        />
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
                      <input type="range" min={LINE_MIN} max={LINE_MAX} step={1} value={spotX} disabled={!canAim || !inHand} onChange={(e) => setSpotX(freeX(s, Number(e.target.value)))} />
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
          <div className="bi-key">
            <span><Kind kind={0} /> 1 điểm</span>
            <span><Kind kind={STEEL} /> bi sắt 2 điểm</span>
            <span><Kind kind={CAT} /> mắt mèo 3 điểm</span>
          </div>
          {me >= 0 && (
            <p className="bi-kbd">
              Dùng phím: <kbd>←</kbd> <kbd>→</kbd> xoay hướng, <kbd>↑</kbd> <kbd>↓</kbd> chỉnh lực, <kbd>Phím cách</kbd> để bắn.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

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
