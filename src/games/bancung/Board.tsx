// Giao diện "Bắn Cung": nhìn từ sau cây cung. Nhấn giữ để kéo dây, rê để ngắm, thả ra để bắn.
// Vòng lặp vẽ chỉ chạy một lần khi mở bàn và đọc mọi thứ qua ref, nên phòng cập nhật không làm nháy khung hình.
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react'
import type { BoardProps } from '../types'
import { sfx } from '../../sound'
import { head } from '../baobo/art'
import { SEAT_COLORS, bow, flag, flying, hen, scenery, sight, stuck, target } from './art'
import {
  ARROWS, DRAW_MS, HEN_MS, SHOOT_MS, SHOW_MS, SPLIT_BONUS,
  hash, henOn, impact, perfectAim, pointsOf, ringOf, stageOf, standings, sway, targetAt, windAt,
  type BNAction, type BNState, type Shot,
} from './logic'
import './bancung.css'

export type BanCungBoardProps = BoardProps<BNState, BNAction> & { now: number; getNow(): number }

/** Rê tay 1 px thì điểm ngắm đi chừng này px, để ngón tay không cần chính xác tới từng điểm */
const GAIN = 0.75
/** Thả ra sớm hơn chừng này thì coi như chạm nhầm */
const TAP_MS = 220
/** Giữ quá lâu thì tay tự buông */
const HOLD_MAX = 6_500
const FACE: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] }
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

interface Draw {
  id: number | 'key'
  k: number
  n: number
  at: number // giờ phòng lúc bắt đầu kéo
  px: number
  py: number
  x: number
  y: number
}
interface Seen {
  at: number // giờ máy lúc thấy mũi tên lần đầu
  hit: boolean
}
interface Pop {
  text: string
  color: string
  x: number
  y: number
  at: number
  big: boolean
}

const shotKey = (k: number, p: number, n: number) => `${k}:${p}:${n}`
const say = (st: { mult: number }, q: Shot) => (q.s === 0 ? 'Trượt' : (q.c ? 'Chẻ tên! ' : q.s === 10 ? 'Hồng tâm! ' : '') + '+' + (q.s * st.mult + (q.c ? SPLIT_BONUS : 0)))

export function BanCungBoard({ state: s, seats, mySeat, now, getNow, onAction }: BanCungBoardProps) {
  const me = s.players.includes(mySeat) ? mySeat : -1
  const st = stageOf(s)
  const el = now - s.t0
  const mine = me >= 0 ? s.shots[me] : []
  const left = ARROWS - mine.length
  const canShoot = me >= 0 && s.phase === 'shoot' && el >= 0 && el < SHOOT_MS && left > 0
  const name = (p: number) => (p === me ? 'Bạn' : seats[p]?.name || `Người chơi ${p + 1}`)

  const live = useRef({ s, me, getNow, onAction, names: [] as string[] })
  useEffect(() => {
    live.current = { s, me, getNow, onAction, names: seats.map((q) => q?.name || '') }
  })

  const cv = useRef<HTMLCanvasElement>(null)
  const draw = useRef<Draw | null>(null)
  const seen = useRef(new Map<string, Seen>())
  const pops = useRef<Pop[]>([])
  const sent = useRef({ key: '', at: 0 }) // phát đã gửi, chờ phòng ghi nhận
  const shooed = useRef('') // con gà đã đuổi
  const keys = useRef(new Set<string>())
  const view = useRef({ W: 1, H: 1, u: 1, cy: 0 })
  const henBox = useRef<{ x: number; y: number; r: number } | null>(null)
  const [, redraw] = useState(0)

  /** Con gà đang quấy mình, null nếu không có hoặc đã đuổi */
  const pest = useCallback((e: number) => {
    const { s: q, me: m } = live.current
    const h = m >= 0 && q.phase === 'shoot' ? henOn(q, m, e) : null
    return h && shooed.current !== `${q.t0}:${h.e}` ? h : null
  }, [])
  const shoo = useCallback(() => {
    const { s: q, getNow: clock } = live.current
    const h = pest(clock() - q.t0)
    if (!h) return false
    shooed.current = `${q.t0}:${h.e}`
    sfx.whoosh()
    return true
  }, [pest])

  /** Điểm ngắm hiện tại, đã tính tay rung */
  const aimNow = useCallback(
    (d: Draw, t: number) => {
      const e = t - d.k
      const w = sway(t - d.at, hash(d.k, d.n + 9) * 6.28, !!pest(e))
      return { x: d.x + w.x, y: d.y + w.y }
    },
    [pest],
  )

  const begin = useCallback((id: number | 'key', px: number, py: number) => {
    const { s: q, me: m, getNow: clock } = live.current
    const t = clock()
    if (draw.current || m < 0 || q.phase !== 'shoot' || t < q.t0 || t >= q.t0 + SHOOT_MS) return
    const n = q.shots[m].length
    if (n >= ARROWS || (sent.current.key === shotKey(q.t0, m, n) && performance.now() - sent.current.at < 2500)) return
    // mỗi mũi bắt đầu ngắm từ một chỗ khác, nên lần nào cũng phải tự rê
    const seed = q.seed + m * 31 + n * 7
    draw.current = { id, k: q.t0, n, at: t, px, py, x: (hash(seed, 5) - 0.5) * 2.4, y: 0.9 + hash(seed, 6) * 0.7 }
    sfx.step()
    redraw((v) => v + 1)
  }, [])
  const loose = useCallback(() => {
    const d = draw.current
    if (!d) return
    draw.current = null
    redraw((v) => v + 1)
    const { s: q, me: m, getNow: clock, onAction: act } = live.current
    const t = Math.min(clock(), q.t0 + SHOOT_MS)
    const held = t - d.at
    if (q.t0 !== d.k || q.phase !== 'shoot' || held < TAP_MS) return
    const a = aimNow(d, t)
    sent.current = { key: shotKey(d.k, m, d.n), at: performance.now() }
    sfx.whoosh()
    act({ t: 'shoot', k: d.k, n: d.n, e: t - d.k, x: a.x, y: a.y, p: Math.min(1, held / DRAW_MS) })
  }, [aimNow])
  const cancel = useCallback(() => {
    if (!draw.current) return
    draw.current = null
    redraw((v) => v + 1)
  }, [])

  // ---- chuột và ngón tay
  const down = (ev: RPointerEvent<HTMLCanvasElement>) => {
    if (ev.button > 0) return cancel()
    const r = ev.currentTarget.getBoundingClientRect()
    const b = henBox.current
    if (b && Math.hypot(ev.clientX - r.left - b.x, ev.clientY - r.top - b.y) < b.r && shoo()) return
    try {
      ev.currentTarget.setPointerCapture(ev.pointerId)
    } catch {
      /* con trỏ đã nhả */
    }
    begin(ev.pointerId, ev.clientX, ev.clientY)
  }
  const move = (ev: RPointerEvent) => {
    const d = draw.current
    if (!d || d.id !== ev.pointerId) return
    const k = GAIN / view.current.u
    d.x = Math.max(-3.4, Math.min(3.4, d.x + (ev.clientX - d.px) * k))
    d.y = Math.max(-3, Math.min(2.6, d.y + (ev.clientY - d.py) * k))
    d.px = ev.clientX
    d.py = ev.clientY
  }
  const up = (ev: RPointerEvent) => {
    if (draw.current?.id === ev.pointerId) loose()
  }

  // ---- bàn phím
  useEffect(() => {
    if (me < 0) return
    const held = keys.current
    const onButton = (e: KeyboardEvent) => e.target instanceof HTMLElement && !!e.target.closest('button, a, summary')
    const kd = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return
      if (e.code === 'Escape') return cancel()
      if (e.code === 'KeyX') return void shoo()
      if (e.code === 'Space' && !onButton(e)) {
        e.preventDefault()
        if (!e.repeat) begin('key', 0, 0)
      } else if (FACE[e.code] && draw.current) {
        e.preventDefault()
        held.add(e.code)
      }
    }
    const ku = (e: KeyboardEvent) => {
      held.delete(e.code)
      if (e.code === 'Space' && draw.current?.id === 'key') {
        e.preventDefault()
        loose()
      }
    }
    const off = () => {
      held.clear()
      cancel()
    }
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    window.addEventListener('blur', off)
    return () => {
      window.removeEventListener('keydown', kd)
      window.removeEventListener('keyup', ku)
      window.removeEventListener('blur', off)
    }
  }, [me, begin, loose, cancel, shoo])

  // ---- vẽ
  useEffect(() => {
    const canvas = cv.current
    const c = canvas?.getContext('2d')
    if (!canvas || !c) return
    const back = document.createElement('canvas')
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    let backKey = ''
    let raf = 0
    let prev = performance.now()
    const frame = (pt: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.1, Math.max(0, (pt - prev) / 1000))
      prev = pt
      const { s: q, me: m, getNow: clock, names } = live.current
      const stage = stageOf(q)
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const W = canvas.clientWidth
      const H = canvas.clientHeight
      if (!W || !H) return
      const cw = Math.round(W * dpr)
      const ch = Math.round(H * dpr)
      // gán kích thước là xoá trắng khung vẽ, nên chỉ gán khi đổi thật
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw
        canvas.height = ch
      }
      const u = Math.min(H / 5.6, W / 5.9)
      const cy = H * 0.41
      const cx = W / 2
      const gy = cy + u * 0.75
      view.current = { W, H, u, cy }
      const bk = `${cw}x${ch}:${stage.id}`
      if (bk !== backKey) {
        backKey = bk
        back.width = cw
        back.height = ch
        const b = back.getContext('2d')!
        b.setTransform(dpr, 0, 0, dpr, 0, 0)
        scenery(b, W, H, gy, stage.id)
      }
      c.setTransform(1, 0, 0, 1, 0, 0)
      c.drawImage(back, 0, 0)
      c.setTransform(dpr, 0, 0, dpr, 0, 0)

      const t = clock()
      // hết vòng thì bia đứng lại ở chỗ của lúc chốt
      const e = Math.max(0, (q.phase === 'shoot' ? t : Math.min(t, q.end)) - q.t0)
      const wind = windAt(stage, q.seed, e)
      const calmT = calm ? 0 : pt
      const legs = gy + u * 0.72
      flag(c, cx - Math.min(W * 0.36, u * 3.1), legs, u / 78, wind, calmT)
      const tp = targetAt(stage, q.seed, e)
      const tx = cx + tp.x * u
      const ty = cy + tp.y * u
      const R = stage.r * u
      target(c, stage.id, tx, ty, R, legs, W, calmT)

      // ---- mũi tên của cả phòng
      const air: (() => void)[] = []
      const ground: (() => void)[] = []
      const order = q.players.filter((p) => p !== m).concat(m >= 0 ? [m] : [])
      for (const p of order) {
        q.shots[p].forEach((shot, n) => {
          const key = shotKey(q.t0, p, n)
          let v = seen.current.get(key)
          if (!v) {
            // mở lại trang giữa vòng: mũi tên cũ thì cắm sẵn, không bay lại
            const old = t - q.t0 - shot.e > 2500
            v = { at: old ? 0 : pt, hit: old }
            seen.current.set(key, v)
          }
          const color = SEAT_COLORS[p]
          const f = (pt - v.at) / stage.flight
          const hx = tx + shot.x * R
          const hy = ty + shot.y * R
          if (f < 1) {
            const side = p === m ? 0 : ((p * 37) % 9) / 4 - 1
            const sx = cx + side * W * 0.42
            const sy = H * (p === m ? 0.82 : 1.05)
            const x = sx + (hx - sx) * f
            const lift = u * 0.5
            const y = sy + (hy - sy) * f - Math.sin(f * Math.PI) * lift
            const ang = Math.atan2(hy - sy - Math.cos(f * Math.PI) * Math.PI * lift, hx - sx)
            air.push(() => flying(c, x, y, ang, (p === m ? 1.1 : 0.8) * (1 - f * 0.72) * (u / 78), color))
            return
          }
          if (!v.hit) {
            v.hit = true
            pops.current.push({ text: (p === m ? '' : (names[p] || '') + ' ') + say(stage, shot), color, x: shot.x * stage.r, y: shot.y * stage.r, at: pt, big: p === m })
            if (p === m) {
              if (shot.c) sfx.clank()
              else if (shot.s >= 9) sfx.home()
              else if (shot.s) sfx.plop()
              else sfx.kick()
            } else if (shot.s) sfx.step()
            redraw((x) => x + 1)
          }
          if (shot.s) stuck(c, hx, hy, color, p === m, !!shot.c, ((p * 29) % 11) / 8 - 0.6, u)
          else {
            // trượt: cắm xuống ruộng sau bia
            const gx = cx + Math.max(-3.2, Math.min(3.2, tp.x + shot.x * stage.r)) * u
            ground.push(() => {
              c.globalAlpha = Math.max(0.35, 1 - (f - 1) / 4)
              stuck(c, gx, legs + 8 + p * 3, color, false, false, 0.4, u)
              c.globalAlpha = 1
            })
          }
        })
      }
      ground.forEach((f) => f())

      // ---- cung của mình
      const d = draw.current
      if (d && (d.k !== q.t0 || q.phase !== 'shoot')) draw.current = null
      const now2 = draw.current
      const held = now2 ? t - now2.at : 0
      if (now2) {
        for (const k of keys.current) {
          now2.x = Math.max(-3.4, Math.min(3.4, now2.x + FACE[k][0] * dt * 1.5))
          now2.y = Math.max(-3, Math.min(2.6, now2.y + FACE[k][1] * dt * 1.5))
        }
      }
      const aim = now2 ? aimNow(now2, t) : { x: 0, y: 0.6 }
      const ax = cx + aim.x * u
      const ay = cy + aim.y * u
      if (stage.id === 'night') {
        // đèn soi theo điểm ngắm; chưa kéo cung thì tối om. Hết vòng thì sáng lại.
        const lit = q.phase !== 'shoot' || t < q.t0
        const r = lit ? W : now2 ? u * 1.15 : u * 0.01
        const g = c.createRadialGradient(ax, ay, r * 0.35, ax, ay, Math.max(1, r))
        g.addColorStop(0, 'rgba(8,12,34,0)')
        g.addColorStop(1, lit ? 'rgba(8,12,34,.25)' : 'rgba(8,12,34,.93)')
        c.fillStyle = g
        c.fillRect(0, 0, W, H)
      }
      air.forEach((f) => f())
      if (m >= 0 && q.phase === 'shoot') {
        const n = q.shots[m].length
        const waiting = sent.current.key === shotKey(q.t0, m, n) && pt - sent.current.at < 2500
        const bx = cx + (now2 ? aim.x * u * 0.3 : 0)
        const by = H * 0.83
        bow(c, bx, by, now2 ? Math.atan2(ax - bx, by - ay) : 0, now2 ? Math.min(1, held / DRAW_MS) : 0, Math.min(1, (u / 78) * 0.9), SEAT_COLORS[m], n < ARROWS && !waiting)
        if (now2) sight(c, ax, ay, u, Math.min(1, held / DRAW_MS), held >= DRAW_MS && held < 2_800, held > 4_000)
        if (now2 && (held > HOLD_MAX || t >= q.t0 + SHOOT_MS)) loose()
      }

      // ---- gà quấy rối
      const h = pest(t - q.t0)
      henBox.current = null
      if (h) {
        const f = (t - q.t0 - h.e) / HEN_MS
        const w = Math.sin(f * Math.PI * 5)
        const hx = cx + w * u * 1.7
        const hy = cy + Math.sin(f * 17) * u * 0.55 + (f < 0.1 ? (1 - f / 0.1) * H : 0)
        const k = (u / 78) * 1.25
        hen(c, hx, hy, k, pt, Math.cos(f * Math.PI * 5) < 0)
        henBox.current = { x: hx, y: hy, r: 68 * k }
      }

      // ---- chữ điểm bay lên
      pops.current = pops.current.filter((o) => pt - o.at < 1500)
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.lineJoin = 'round'
      for (const o of pops.current) {
        const f = (pt - o.at) / 1500
        c.globalAlpha = Math.min(1, (1 - f) * 2.5)
        c.font = `800 ${o.big ? 26 : 15}px "Baloo 2", system-ui, sans-serif`
        const half = c.measureText(o.text).width / 2 + 6
        const x = Math.max(half, Math.min(W - half, tx + o.x * u))
        const y = Math.max(20, ty + o.y * u - 22 - f * 34)
        c.lineWidth = o.big ? 7 : 5
        c.strokeStyle = o.big ? '#3a2412' : '#fff'
        c.strokeText(o.text, x, y)
        c.fillStyle = o.big ? '#ffe07a' : o.color
        c.fillText(o.text, x, y)
      }
      c.globalAlpha = 1
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [aimNow, loose, pest])

  // ---- âm thanh theo vòng
  const count = s.phase === 'shoot' && el < 0 ? Math.ceil(-el / 1000) : 0
  useEffect(() => {
    if (count > 0 && count <= 3) sfx.step()
  }, [count])
  const open = s.phase === 'shoot' && el >= 0
  useEffect(() => {
    if (open) sfx.turn()
  }, [open])
  useEffect(() => {
    // vòng mới: quên mũi tên của vòng trước
    for (const k of seen.current.keys()) if (!k.startsWith(s.t0 + ':')) seen.current.delete(k)
    draw.current = null
  }, [s.t0])
  // sắp bắn: rời ô chat để phím cách không gõ vào đó
  const soon = s.phase === 'shoot' && el > -1000
  useEffect(() => {
    if (soon && me >= 0 && typing(document.activeElement)) (document.activeElement as HTMLElement).blur()
  }, [soon, me])
  const over = s.phase === 'over'
  useEffect(() => {
    if (over) sfx.win()
  }, [over])
  const pestNow = me >= 0 && s.phase === 'shoot' ? henOn(s, me, el) : null
  const pestAt = pestNow ? pestNow.e : -1
  useEffect(() => {
    if (pestAt >= 0) sfx.kick()
  }, [pestAt])

  // móc cho kiểm thử tự động, chỉ có trong bản chạy với máy chủ giả lập
  useEffect(() => {
    if (!import.meta.env.VITE_FIREBASE_EMULATOR) return
    const w = window as unknown as Record<string, unknown>
    w.__ccnAim = () => {
      const { s: q, getNow: clock } = live.current
      const d = draw.current
      if (!d) return null
      const t = clock()
      const stage = stageOf(q)
      const a = aimNow(d, t)
      const p = perfectAim(stage, q.seed, t - q.t0)
      const hit = impact(stage, q.seed, t - q.t0, a.x, a.y, (t - d.at) / DRAW_MS)
      const k = view.current.u / GAIN
      return { held: t - d.at, dx: (p.x - a.x) * k, dy: (p.y - a.y) * k, ring: ringOf(hit.x, hit.y) }
    }
    return () => {
      delete w.__ccnAim
    }
  }, [aimNow])

  // ---- phần chữ
  /** Mũi tên chưa tới bia thì chưa lộ điểm */
  const landed = (p: number, n: number) => s.phase === 'over' || (s.phase === 'show' && now > s.end + 400) || !!seen.current.get(shotKey(s.t0, p, n))?.hit
  const gain = (p: number) => s.shots[p].reduce((a, q) => a + pointsOf(st, q), 0)
  const hidden = (p: number) => s.shots[p].reduce((a, q, n) => a + (landed(p, n) ? 0 : pointsOf(st, q)), 0)
  const ranks = standings(s)
  const wind = windAt(st, s.seed, Math.max(0, Math.min(el, SHOOT_MS)))
  const w1 = Math.round(Math.abs(wind) * 10) / 10
  const showCard = s.phase === 'show' && now > s.end + 900
  // gà vừa kiếm được chỉ hiện sau khi mũi tên cắm vào bia
  const stock = me >= 0 && mine.every((_, n) => landed(me, n)) ? s.stock[me] : 0
  const shooting = s.phase === 'shoot' && el >= 0
  const chick = pestNow && shooed.current !== `${s.t0}:${pestNow.e}`

  let hint: string
  if (over) hint = 'Hết trận.'
  else if (s.phase === 'show') hint = s.round < s.rounds ? `Vòng kế tiếp bắt đầu sau ${Math.max(0, Math.ceil((s.end + SHOW_MS - now) / 1000))} giây` : 'Đang tổng kết…'
  else if (me < 0) hint = 'Bạn đang xem trận này.'
  else if (el < 0) hint = st.tip
  else if (chick) hint = `${name(pestNow.by)} thả gà vào bạn! Chạm vào gà để đuổi`
  else if (left <= 0) hint = stock ? 'Bạn bắn xong rồi. Còn gà thì thả vào người đang bắn đi!' : 'Bạn bắn xong rồi, chờ mọi người.'
  else if (draw.current) hint = 'Rê để ngắm, thả ra lúc vòng ngắm chuyển xanh'
  else if (stock) hint = 'Bạn có gà! Bấm nút 🐔 cạnh tên người muốn phá'
  else hint = st.wind[1] ? st.tip : 'Nhấn giữ vào sân để kéo cung, rê để ngắm, thả ra để bắn'

  return (
    <div className="bn">
      <div className="bn-top">
        <b>
          Vòng {s.round}/{s.rounds}
        </b>
        <span className="bn-stage">
          {st.name}
          {st.mult > 1 && ' ×' + st.mult}
        </span>
        <span className="bn-wind" title="Gió">
          {st.wind[1] === 0 || w1 < 0.1 ? 'Lặng gió' : wind < 0 ? `← Gió ${String(w1).replace('.', ',')}` : `Gió ${String(w1).replace('.', ',')} →`}
        </span>
        <span className={'bn-time' + (shooting && SHOOT_MS - el < 6000 ? ' bn-hurry' : '')}>{shooting ? Math.max(0, Math.ceil((SHOOT_MS - el) / 1000)) + ' giây' : ''}</span>
      </div>
      <div className="bn-field">
        <canvas
          ref={cv}
          className={canShoot ? 'bn-can' : ''}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={cancel}
          onContextMenu={(e) => e.preventDefault()}
          role="img"
          aria-label="Bãi bắn cung"
        />
        {count > 0 && (
          <div className="bn-intro">
            <b>{st.name}</b>
            <span>{st.tip}</span>
            <em>{count}</em>
          </div>
        )}
        {canShoot && (
          <div className="bn-quiver" aria-label={`Còn ${left} mũi tên`}>
            {Array.from({ length: ARROWS }, (_, i) => (
              <i key={i} className={i < left ? 'on' : ''} style={{ ['--sc' as string]: SEAT_COLORS[me] }} />
            ))}
          </div>
        )}
        {(showCard || over) && (
          <div className="bn-card">
            <h2>{over ? `${name(ranks[0])} ${ranks[0] === me ? 'thắng trận!' : 'vô địch!'}` : `Kết quả vòng ${s.round}`}</h2>
            <ol>
              {ranks.map((p, i) => (
                <li key={p} className={p === me ? 'bn-me' : ''} style={{ ['--sc' as string]: SEAT_COLORS[p] }}>
                  <b>{i + 1}</b>
                  <Face seat={p} mood={i === 0 ? 'happy' : 'ok'} />
                  <span>{name(p)}</span>
                  <small>{over ? `${s.tens[p]} hồng tâm` : `+${gain(p)}`}</small>
                  <em>{s.total[p]} điểm</em>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
      <p className={'bn-hint' + (chick ? ' bn-hot' : '')} role="status">
        {hint}
      </p>
      <div className="bn-seats">
        {s.players.map((p) => {
          const target = shooting && stock > 0 && p !== me && s.shots[p].length < ARROWS && !henOn(s, p, el)
          return (
            <div key={p} className={'bn-seat' + (p === me ? ' bn-me' : '')} style={{ '--sc': SEAT_COLORS[p] } as CSSProperties}>
              <Face seat={p} mood={henOn(s, p, el) && shooting ? 'dizzy' : 'ok'} />
              <span className="bn-name">{name(p)}</span>
              <b>{s.total[p] - hidden(p)}</b>
              <div className="bn-row">
                <span className="bn-marks">
                  {Array.from({ length: ARROWS }, (_, n) => {
                    const q = s.shots[p][n]
                    const show = q && landed(p, n)
                    return (
                      <i key={n} className={show ? 'r' + (q.s ? Math.ceil(q.s / 2) : 0) : ''}>
                        {show ? q.s : ''}
                      </i>
                    )
                  })}
                </span>
                {target && (
                  <button className="bn-hen" aria-label={`Thả gà vào ${name(p)}`} onClick={() => onAction({ t: 'hen', k: s.t0, to: p, e: getNow() - s.t0 })}>
                    🐔 <span>Thả</span>
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Face({ seat, mood }: { seat: number; mood: 'ok' | 'happy' | 'dizzy' }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current?.getContext('2d')
    if (!c) return
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, 72, 72)
    c.setTransform(0.92, 0, 0, 0.92, 36, 105)
    head(c, seat, mood)
  }, [seat, mood])
  return <canvas ref={ref} width={72} height={72} className="bn-face" aria-hidden />
}
