// Giao diện "Kéo Co": sân kéo, nút kéo cho điện thoại, phím cho máy tính.
// Hoạt cảnh chạy bằng requestAnimationFrame và sửa thẳng thuộc tính SVG, không vẽ lại React mỗi khung hình.
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import type { BoardProps } from '../types'
import { sfx } from '../../sound'
import { Arms, Critter, Scenery } from './Art'
import { SIDE_COLORS } from './look'
import {
  GRACE_MS, MAX_SEATS, PULL_MS, SURGE_MULT, TEAM_NAMES,
  advance, botPower, botWork, deadline, matchWinner, members, newPuller, power, press, release, ropeLead, sideCount, surgeAt,
  type Hand, type KCAction, type KCState, type Puller,
} from './logic'
import './keoco.css'

/** Gói tin công kéo của một ghế: k = mốc bắt đầu hiệp, w = công tích luỹ, f = lực lúc gửi */
export interface PullMsg {
  k: number
  w: number
  f: number
}

export type KeoCoBoardProps = BoardProps<KCState, KCAction> & {
  now: number
  getNow(): number
  driver: boolean // máy này chịu trách nhiệm chốt hiệp
  absent: number[] // ghế người thật đang mất kết nối
  onPulls(cb: (p: Record<number, PullMsg>) => void): () => void
  sendPull(seat: number, m: PullMsg): void
}

const HANDS: Record<string, Hand> = { ArrowLeft: 'L', ArrowRight: 'R', KeyA: 'L', KeyD: 'R' }
// các phím dễ làm cuộn trang khi đang kéo
const BLOCKED = new Set(['Space', 'ArrowUp', 'ArrowDown'])
const SEND_MS = 400
const GAP = 74 // khoảng cách giữa hai con cùng đội
const FRONT = 98 // con đứng đầu cách nút dây
const SHIFT = 92 // dây dịch tối đa khi thua hẳn
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

/** Đấu đơn 3–4 người: mỗi người một góc sân, thứ tự ghế 0..3 */
const CORNERS = [
  { x: -185, y: -40 },
  { x: 185, y: 95 },
  { x: 185, y: -40 },
  { x: -185, y: 95 },
]

interface Actor {
  p: number
  side: number
  i: number // thứ tự trong phe
  x: number
  y: number // chỗ đặt chân; dây chụm ở (0, 0)
  flip: number // 1 = quay sang phải, -1 = quay sang trái
}

export function KeoCoBoard({ state: s, seats, mySeat, now, getNow, driver, absent, onAction, onPulls, sendPull }: KeoCoBoardProps) {
  const me = s.players.includes(mySeat) ? mySeat : -1
  const mySide = me >= 0 ? s.side[me] : -1
  const live = s.phase === 'pull'
  const el = now - s.t0
  const pulling = live && el >= 0 && el < PULL_MS
  const surge = pulling && surgeAt(s.seed, el)
  const name = (p: number) => (p === me ? 'Bạn' : seats[p]?.name || `Người chơi ${p + 1}`)

  const solo = s.mode === 'solo'
  const cross = sideCount(s) > 2
  const sides = Array.from({ length: sideCount(s) }, (_, k) => members(s, k))
  // đấu đơn: màu theo ghế, giống màu ở phòng chờ
  const hue = (side: number) => (solo ? sides[side][0] % SIDE_COLORS.length : side)
  const color = (side: number) => SIDE_COLORS[hue(side)]
  const sideName = (side: number) => (solo ? name(sides[side][0]) : TEAM_NAMES[side])
  const half = cross ? 400 : FRONT + SHIFT + 30 + GAP * (Math.max(sides[0].length, sides[1].length, 2) - 1) + 45
  const actorsAt: Actor[] = sides
    .flatMap((ps, side) =>
      ps.map((p, i) =>
        cross
          ? { p, side, i, ...CORNERS[side], flip: CORNERS[side].x < 0 ? 1 : -1 }
          : { p, side, i, x: (side ? 1 : -1) * (FRONT + i * GAP), y: i % 2 ? 14 : 24, flip: side ? -1 : 1 },
      ),
    )
    .sort((a, b) => a.y - b.y)
  const ropes = cross
    ? actorsAt.map((a) => `M0 0 L${a.x - a.flip * 34} ${a.y - 18}`)
    : sides.map((ps, k) => `M0 0 H${(k ? 1 : -1) * (FRONT + (ps.length - 1) * GAP + 34)}`)

  // dữ liệu cho vòng lặp hoạt cảnh
  const mine = useRef<{ k: number; p: Puller }>({ k: 0, p: newPuller() })
  const remote = useRef<Record<number, PullMsg & { at: number }>>({})
  const down = useRef(new Set<string>())
  const sent = useRef({ at: 0, w: -1, f: 0 })
  const shown = useRef({ x: 0, y: 0 })
  const world = useRef<SVGGElement>(null)
  const actors = useRef<(SVGGElement | null)[]>([])
  const bars = useRef<(HTMLElement | null)[]>([])
  const meter = useRef<HTMLElement>(null)
  const grip = useRef<HTMLElement>(null)
  const pad = useRef<HTMLDivElement>(null)
  const [tired, setTired] = useState(false)
  const [same, setSame] = useState(false) // đang nhấn mãi một phím

  // hiệp mới: tính và gửi lại từ đầu
  useEffect(() => {
    if (!live) return
    mine.current = { k: s.t0, p: { ...newPuller(), held: down.current.size > 0 } }
    sent.current = { at: 0, w: 0, f: 0 }
    pad.current?.removeAttribute('data-next')
  }, [live, s.t0])

  useEffect(
    () =>
      onPulls((all) => {
        const at = getNow()
        for (const [k, m] of Object.entries(all)) {
          const old = remote.current[+k]
          if (!old || old.k !== m.k || old.w !== m.w || old.f !== m.f) remote.current[+k] = { ...m, at }
        }
      }),
    [onPulls, getNow],
  )

  /** Công kéo đã nhận của mọi ghế; guess = ước lượng thêm phần chưa tới để dây chạy mượt */
  const works = useCallback(
    (t: number, guess: boolean) => {
      const w = Array(MAX_SEATS).fill(0)
      for (const p of s.players) {
        if (s.bots.includes(p)) w[p] = botWork(s.seed, p, t - s.t0)
        else {
          const r = remote.current[p]
          const got = r?.k === s.t0 ? r : null
          if (p === me) w[p] = Math.max(mine.current.p.w, got?.w || 0)
          else if (got) w[p] = got.w + (guess ? got.f * Math.min(0.6, Math.max(0, (t - got.at) / 1000)) : 0)
        }
      }
      return w
    },
    [s, me],
  )

  // ---- nhấn / thả
  const pressKey = useCallback(
    (id: string, hand: Hand) => {
      if (down.current.has(id)) return
      down.current.add(id)
      const t = getNow()
      if (live && t >= s.t0 && t < s.t0 + PULL_MS) {
        setSame(press(mine.current.p, t, hand) === 'same')
        pad.current?.setAttribute('data-next', hand === 'L' ? 'R' : 'L')
      }
    },
    [getNow, live, s.t0],
  )
  const releaseKey = useCallback((id?: string) => {
    if (id) down.current.delete(id)
    else down.current.clear()
    if (down.current.size) return
    release(mine.current.p)
  }, [])

  useEffect(() => {
    if (me < 0) return
    const kd = (e: KeyboardEvent) => {
      const hand = HANDS[e.code]
      if ((!hand && !BLOCKED.has(e.code)) || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return
      // hết trận: vẫn chặn phím cách cuộn trang vì nhiều người còn đang nhấn, trừ khi đang chọn một nút
      if (s.phase === 'over' && (e.code !== 'Space' || (e.target instanceof HTMLElement && e.target.closest('button, a, summary')))) return
      e.preventDefault()
      if (!live || e.repeat) return
      if (hand) pressKey(e.code, hand)
      else setSame(true)
    }
    const ku = (e: KeyboardEvent) => {
      if (!down.current.has(e.code)) return
      e.preventDefault() // phím cách không được bấm nhầm nút đang được chọn
      releaseKey(e.code)
    }
    const off = () => releaseKey()
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    window.addEventListener('blur', off)
    return () => {
      window.removeEventListener('keydown', kd)
      window.removeEventListener('keyup', ku)
      window.removeEventListener('blur', off)
    }
  }, [me, live, s.phase, pressKey, releaseKey])

  // vào giờ kéo: rời ô chat để phím cách không gõ vào đó
  useEffect(() => {
    if (!pulling) return
    sfx.turn()
    if (me >= 0 && typing(document.activeElement)) (document.activeElement as HTMLElement).blur()
  }, [pulling, me])
  // màn hình thấp: cuộn cho thấy nút kéo trước khi bắt đầu
  useEffect(() => {
    if (live) pad.current?.scrollIntoView({ block: 'nearest' })
  }, [live, s.t0])
  const count = live && el < 0 ? Math.ceil(-el / 1000) : 0
  useEffect(() => {
    if (count > 0 && count <= 3) sfx.step()
  }, [count])
  useEffect(() => {
    if (s.phase === 'pull') return
    if (s.last.winner === mySide || me < 0) sfx.win()
    else sfx.kick()
  }, [s.phase, s.round, s.last.winner, mySide, me])

  // ---- vòng lặp hoạt cảnh
  useEffect(() => {
    let raf = 0
    let prev = performance.now()
    const step = (pt: number) => {
      raf = requestAnimationFrame(step)
      const dt = Math.min(0.1, Math.max(0, (pt - prev) / 1000))
      prev = pt
      const t = getNow()
      const e = t - s.t0
      const on = live && e >= 0 && e < PULL_MS
      const mult = on ? (surgeAt(s.seed, e) ? SURGE_MULT : 1) : 0
      const my = mine.current.p
      const force = Array(MAX_SEATS).fill(0)
      if (me >= 0 && live) {
        // mở lại trang giữa hiệp: lấy tiếp phần công đã gửi
        const got = remote.current[me]
        if (got?.k === s.t0 && got.w > my.w) my.w = got.w
        advance(my, dt, mult)
        force[me] = on ? power(my) : 0
        const f = force[me] * mult
        const last = sent.current
        const fresh = my.w !== last.w && (my.w > last.w + 0.004 || f < last.f)
        // hết giờ thì gửi nốt phần còn lại
        const flush = !on && e >= PULL_MS && e < PULL_MS + GRACE_MS / 2 && my.w > last.w
        if (e >= 0 && my.w > 0 && ((on && fresh && t - last.at >= SEND_MS) || flush || t < last.at)) {
          sent.current = { at: t, w: my.w, f }
          sendPull(me, { k: s.t0, w: Math.round(my.w * 1000) / 1000, f: Math.round(f * 100) / 100 })
        }
      }
      for (const p of s.players) {
        if (p === me) continue
        if (s.bots.includes(p)) force[p] = live ? botPower(s.seed, p, e) : 0
        else {
          const r = remote.current[p]
          if (on && r?.k === s.t0 && t - r.at < 1200) force[p] = r.f
        }
      }
      const at = live ? (e >= 0 ? ropeLead(s, works(t, true)) : { side: -1, lead: 0 }) : { side: s.last.winner, lead: s.last.lead }
      const dir = at.side < 0 ? { x: 0, y: 0 } : sideCount(s) > 2 ? CORNERS[at.side] : { x: at.side ? 1 : -1, y: 0 }
      const pos = shown.current
      const ease = 1 - Math.exp(-dt * 7)
      pos.x += (Math.sign(dir.x) * at.lead * SHIFT - pos.x) * ease
      pos.y += (Math.sign(dir.y) * at.lead * SHIFT * 0.45 - pos.y) * ease
      const jitter = on ? Math.sin(pt / 45) * 1.6 : 0
      world.current?.setAttribute('transform', `translate(${(pos.x + jitter).toFixed(2)} ${pos.y.toFixed(2)})`)
      for (const p of s.players) {
        const f = Math.min(1, force[p])
        const g = actors.current[p]
        if (g) {
          const lean = live ? -(6 + 24 * f + (f > 0.05 ? Math.sin(pt / 70 + p) * 3 * f : Math.sin(pt / 500 + p) * 1.5)) : 0
          g.setAttribute('transform', `rotate(${lean.toFixed(2)})`)
          g.classList.toggle('kc-strain', f > 0.45)
        }
        const bar = bars.current[p]
        if (bar) bar.style.transform = `scaleX(${f.toFixed(3)})`
      }
      if (meter.current) meter.current.style.transform = `scaleX(${(on ? power(my) : 0).toFixed(3)})`
      if (grip.current) grip.current.style.transform = `scaleX(${my.grip.toFixed(3)})`
      setTired(on && my.held && my.grip < 0.5)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [s, live, me, getNow, works, sendPull])

  // ---- chốt hiệp: máy điều khiển làm ngay, máy khác dự phòng sau vài giây
  const crossed = useRef({ k: 0, at: 0 })
  const ended = useRef(0)
  useEffect(() => {
    if (!live || me < 0 || el < 0 || now - ended.current < 1500) return
    const w = works(now, false)
    let at = s.t0 + PULL_MS + GRACE_MS
    if (ropeLead(s, w).lead >= 1) {
      if (crossed.current.k !== s.t0) crossed.current = { k: s.t0, at: now }
      at = Math.min(at, crossed.current.at)
    }
    if (now < at + (driver ? 0 : 4000)) return
    ended.current = now
    onAction({ t: 'end', k: s.t0, now, w, out: absent })
  }, [now, live, me, el, s, driver, works, onAction, absent])

  // ---- chữ
  const win = s.phase === 'over' ? matchWinner(s) : s.last.winner
  const secs = live ? Math.ceil(Math.max(0, Math.min(PULL_MS, PULL_MS - el)) / 1000) : 0
  let title = ''
  if (count > 0) title = count > 3 ? `Hiệp ${s.round}` : String(count)
  else if (pulling && el < 900) title = 'KÉO!'
  else if (surge) title = 'DÔ TA! ×1,5'
  else if (live && el >= PULL_MS) title = 'Hết giờ!'
  else if (s.phase === 'result') title = win < 0 ? 'Hiệp này hoà!' : `${sideName(win)} thắng hiệp ${s.round}`
  else if (s.phase === 'over') title = win < 0 ? 'Cả trận hoà nhau!' : `🏆 ${sideName(win)} thắng cả trận!`

  const amOut = me >= 0 && s.out.includes(me)
  let hint = 'Bạn đang xem trận này.'
  if (me >= 0) {
    if (s.phase === 'result') hint = `Hiệp sau bắt đầu sau ${Math.max(0, Math.ceil((deadline(s) - now) / 1000))} giây`
    else if (s.phase === 'over') hint = win < 0 ? 'Ngang tài ngang sức!' : win === mySide ? (solo ? 'Bạn khoẻ quá!' : 'Đội bạn khoẻ quá!') : 'Tiếc quá, ván sau gỡ nhé!'
    else if (amOut) hint = 'Bạn vừa kết nối lại, hiệp sau sẽ được kéo tiếp.'
    else if (same && pulling) hint = 'Đổi phím đi! Trái, phải, trái, phải…'
    else if (tired) hint = 'Tay mỏi rồi! Thả ra, nhấn trái phải luân phiên đi!'
    else if (surge) hint = 'Nhịp Dô ta: lực ×1,5, kéo thật đều tay!'
    else hint = 'Luân phiên trái, phải để kéo. Nhấn giữ thì lực mất dần.'
  }
  const ranking = [...s.players].sort((a, b) => (solo ? s.wins[s.side[b]] - s.wins[s.side[a]] : 0) || s.sum[b] - s.sum[a])

  return (
    <div className={`kc ${surge ? 'kc-surge' : ''}`}>
      <div className={`kc-score ${cross ? 'kc-many' : ''}`} style={{ '--n': sides.length } as CSSProperties}>
        {sides.map((_, t) => (
          <div key={t} className={`kc-team kc-t${t}`} style={{ '--tc': color(t) } as CSSProperties}>
            <b>
              {sideName(t)}
              {!solo && mySide === t && <small> (đội bạn)</small>}
            </b>
            <span className="kc-pips" aria-label={`Thắng ${s.wins[t]} hiệp`}>
              {Array.from({ length: s.need }, (_, i) => (
                <i key={i} className={i < s.wins[t] ? 'kc-on' : ''} />
              ))}
            </span>
          </div>
        ))}
        <div className={`kc-clock ${pulling && secs <= 5 ? 'kc-warn' : ''}`} role="timer" aria-label={`Còn ${secs} giây`}>
          {live ? secs : '–'}
        </div>
      </div>

      <div className="kc-field">
        <svg viewBox={cross ? `${-half} -225 ${half * 2} 380` : `${-half} -300 ${half * 2} 365`} role="img" aria-label="Sân kéo co" preserveAspectRatio="xMidYMax slice">
          <Scenery half={half} cross={cross} />
          <g ref={world}>
            {actorsAt.map((a) => {
              const mood = live || win < 0 ? '' : win === a.side ? 'kc-happy' : 'kc-fallen'
              return (
                <g key={a.p} transform={`translate(${a.x} ${a.y}) scale(${a.flip} 1)`} opacity={live && s.out.includes(a.p) ? 0.35 : 1}>
                  <ellipse cx={0} cy={2} rx={32} ry={7} fill="#3a2412" opacity={0.18} />
                  <g className={mood} style={{ animationDelay: `${a.i * 0.09}s` }}>
                    <g ref={(n) => void (actors.current[a.p] = n)}>
                      <Critter seat={a.p} color={hue(a.side)} tired={a.p === me && tired} />
                    </g>
                  </g>
                </g>
              )
            })}
            {/* dây thừng nằm trước thân, sau bàn tay */}
            {ropes.map((d) => (
              <g key={d} fill="none" strokeLinecap="round">
                <path d={d} stroke="#6b4322" strokeWidth={12} />
                <path d={d} stroke="#d9a866" strokeWidth={7} />
                <path d={d} stroke="#a8743a" strokeWidth={7} strokeDasharray="2 9" />
              </g>
            ))}
            {live &&
              actorsAt.map((a) =>
                s.out.includes(a.p) ? null : (
                  <g key={a.p} transform={`translate(${a.x} ${cross ? a.y : 20}) scale(${a.flip} 1)`}>
                    <Arms seat={a.p} />
                  </g>
                ),
              )}
            <g stroke="#3a2412" strokeWidth={2.5} strokeLinejoin="round" fill="#f6c23e">
              <path d="M0 0 L-17 -12 L-17 12 Z M0 0 L17 -12 L17 12 Z" />
              <path d="M-4 4 L-9 30 L0 24 L9 30 L4 4 Z" />
              <circle r={7} />
            </g>
            {/* nhãn "Bạn": trên đầu, riêng hàng trước của sân 4 góc thì dưới chân để khỏi che hàng sau */}
            {live &&
              actorsAt
                .filter((a) => a.p === me)
                .map((a) => {
                  const below = cross && a.y > 0
                  return (
                    <g key={a.p} transform={`translate(${a.x - a.flip * 8} ${below ? a.y + 33 : a.y - 144})`}>
                      <rect x={-31} y={-17} width={62} height={26} rx={13} fill={color(a.side)} stroke="#3a2412" strokeWidth={2.5} />
                      <path d={below ? 'M-7 -16 L0 -25 L7 -16 Z' : 'M-7 8 L0 17 L7 8 Z'} fill="#3a2412" />
                      <text y={2.5} textAnchor="middle" fontSize={18} fontWeight={800} fill="#fff">
                        Bạn
                      </text>
                    </g>
                  )
                })}
          </g>
        </svg>
        {title && (
          <div key={title} className={`kc-title ${count > 0 && count <= 3 ? 'kc-count' : ''}`} role="status">
            {title}
          </div>
        )}
      </div>

      <div className="kc-rosters">
        {sides.map((ps, t) => (
          <ul key={t} style={{ '--tc': color(t) } as CSSProperties}>
            {ps.map((p) => (
              <li key={p} className={p === me ? 'kc-me' : ''}>
                <span>{name(p)}</span>
                <span className="kc-bar">
                  <i ref={(n) => void (bars.current[p] = n)} />
                </span>
              </li>
            ))}
          </ul>
        ))}
      </div>

      {s.phase === 'over' ? (
        <div className="kc-final">
          <p>{hint}</p>
          <ol>
            {ranking.map((p, i) => (
              <li key={p} style={{ '--tc': color(s.side[p]) } as CSSProperties}>
                <b>{i === 0 ? '💪' : i + 1}</b>
                <span>{name(p)}</span>
                <em>{Math.round(s.sum[p] * 10)} sức</em>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div className="kc-ctl">
          {me >= 0 && (
            <div className="kc-meters">
              <label>
                <span>Lực kéo</span>
                <span className="kc-bar kc-big">
                  <i ref={meter} />
                </span>
              </label>
              <label>
                <span>Sức bám khi giữ</span>
                <span className="kc-bar kc-big kc-grip">
                  <i ref={grip} />
                </span>
              </label>
            </div>
          )}
          <p className={`kc-hint ${tired || (same && pulling) ? 'kc-warn' : ''}`}>{hint}</p>
          {me >= 0 && (
            <div ref={pad} className="kc-pad" style={{ '--tc': color(mySide) } as CSSProperties}>
              {(['L', 'R'] as const).map((hand) => {
                const id = (e: { pointerId: number }) => hand + e.pointerId
                return (
                  <button
                    key={hand}
                    type="button"
                    className={`kc-pull kc-${hand}`}
                    disabled={!live || amOut}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return
                      e.preventDefault()
                      // thả tay ngoài nút vẫn nhận được pointerup
                      e.currentTarget.setPointerCapture(e.pointerId)
                      pressKey(id(e), hand)
                    }}
                    onPointerUp={(e) => releaseKey(id(e))}
                    onPointerCancel={(e) => releaseKey(id(e))}
                    onLostPointerCapture={(e) => releaseKey(id(e))}
                    onContextMenu={(e) => e.preventDefault()}
                  >
                    {hand === 'L' ? '← Trái' : 'Phải →'}
                    <small className="kc-kbd">phím {hand === 'L' ? '← hoặc A' : '→ hoặc D'}</small>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
