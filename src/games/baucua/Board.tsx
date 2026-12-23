// Giao diện "Bầu Cua Tết" (thuần hiển thị; hành động gửi qua onAction). Chỉ là xu ảo.
import { SeatHead } from '../../look/Head'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react'
import type { BoardProps } from '../types'
import { SymArt } from './Art'
import { SEAT_COLORS, SYM_COLORS, SYM_DEEP } from './look'
import {
  AUTO_SHAKE_MS, CHIPS, EMOTES, LUCKY_MULT, MIN_BANKER, RESCUE, STREAK_BONUS, STREAK_N, SYMBOLS, SYM_NAMES,
  available, betOf, bettors, countHits, remainingMs, result, stakedOf,
  type BCAction, type BCState,
} from './logic'
import './baucua.css'


export type BauCuaBoardProps = BoardProps<BCState, BCAction> & { now: number }

const fmt = (n: number) => Math.round(n).toLocaleString('vi-VN')
const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : '±0')
function short(n: number): string {
  if (n >= 10_000) return `${Math.round(n / 1000)}k`
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace('.0', '').replace('.', ',')}k`
  return String(n)
}

function Ring({ left, total }: { left: number; total: number }) {
  const r = 19
  const C = 2 * Math.PI * r
  const f = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0
  const warn = left < 5000
  return (
    <div className={`bc-ring ${warn ? 'bc-warn' : ''}`} role="timer" aria-label={`Còn ${Math.ceil(left / 1000)} giây`}>
      <svg viewBox="-25 -25 50 50" width={52} height={52} aria-hidden>
        <circle r={r} fill="#fff" stroke="#f1e3c5" strokeWidth={6} />
        <circle r={r} fill="none" stroke="currentColor" strokeWidth={6} strokeLinecap="round"
          strokeDasharray={C} strokeDashoffset={C * (1 - f)} transform="rotate(-90)" className="bc-ring-arc" />
      </svg>
      <b>{Math.ceil(left / 1000)}</b>
    </div>
  )
}

function Confetti({ n = 44 }: { n?: number }) {
  const bits = useMemo(() => Array.from({ length: n }, (_, i) => ({
    x: (i * 53) % 100,
    dl: ((i * 17) % 20) / 14,
    du: 2.2 + ((i * 7) % 10) / 6,
    c: ['#f6c23e', '#e2483d', '#ffd76a', '#ff9a5a', '#ffb3c1', '#c8322b', '#fff4cf'][i % 7],
    r: (i * 29) % 360,
    w: i % 4 === 0,
  })), [n])
  return (
    <div className="bc-confetti" aria-hidden>
      {bits.map((b, i) => (
        <i key={i} className={b.w ? 'bc-env' : ''} style={{ left: `${b.x}%`, animationDelay: `${b.dl}s`, animationDuration: `${b.du}s`, background: b.w ? undefined : b.c, '--r': `${b.r}deg` } as CSSProperties} />
      ))}
    </div>
  )
}

function Chip({ amt, color, on, disabled, onClick, onDrag }: {
  amt: number; color: string; on: boolean; disabled: boolean; onClick(): void; onDrag(e: RPointerEvent): void
}) {
  return (
    <button type="button" className={`bc-chip ${on ? 'bc-on' : ''}`} style={{ '--c': color } as CSSProperties}
      aria-pressed={on} disabled={disabled} onClick={onClick} onPointerDown={onDrag} aria-label={`Chip ${amt} xu`}>
      <span>{amt}</span>
    </button>
  )
}

const CHIP_COLORS = ['#2D9CDB', '#2FA05A', '#E2483D', '#3a2a14']

function Avatar({ seat, name, size = 34 }: { seat: number; name: string; size?: number }) {
  const ch = [...(name.trim() || '?')][0].toUpperCase()
  return (
    <span className="bc-av" style={{ '--c': SEAT_COLORS[seat % 8], width: size, height: size, fontSize: size * 0.46 } as CSSProperties}><SeatHead seat={seat} accent={SEAT_COLORS[seat % 8]} size={size * 0.92} none={ch} /></span>
  )
}

export function BauCuaBoard({ state: s, seats, mySeat, onAction, now }: BauCuaBoardProps) {
  const playing = s.players.includes(mySeat)
  const me = playing ? mySeat : -1
  const isBanker = me >= 0 && me === s.banker
  const over = s.phase === 'over'
  const name = (p: number) => seats[p]?.name || `Người chơi ${p + 1}`
  const shown = (p: number) => (p === me ? 'Bạn' : name(p))
  const left = remainingMs(s, now)
  const elapsed = s.t0 ? Math.max(0, now - s.t0) : 0
  // không có nhà cái: bát tự lắc ở đầu pha mở bát; có nhà cái thì nhà cái tự lắc (pha shake)
  const shaking = s.phase === 'open' && s.banker < 0 && elapsed < AUTO_SHAKE_MS
  const revealed = s.phase === 'roll' || s.phase === 'result'
  const isOpener = me >= 0 && s.phase === 'open' && me === s.opener && !shaking
  const shakeTurn = isBanker && s.phase === 'shake'
  const dice = s.last.dice
  const hits = (k: number) => (revealed ? countHits(dice, k) : 0)
  const myReady = me >= 0 && !!s.ready[me]
  const canBet = me >= 0 && !isBanker && s.phase === 'bet' && !myReady && left > 0
  const shownBal = (p: number) => s.bal[p]
  const avail = me >= 0 ? available(s, me) : 0
  const myStake = me >= 0 ? stakedOf(s, me) : 0

  const [chip, setChip] = useState<number>(50)
  // chip đang chọn quá số xu → tự hạ xuống chip lớn nhất còn đặt được
  const pickChip = CHIPS.includes(chip as never) && chip <= avail ? chip : ([...CHIPS].reverse().find((c) => c <= avail) ?? chip)

  const place = (k: number, amt = pickChip) => {
    if (!canBet || amt > avail) return
    onAction({ t: 'bet', sym: k, amt, now })
  }

  // Kéo thả chip lên chiếu (chạm nhẹ vẫn là chọn chip)
  const [drag, setDrag] = useState<{ amt: number; color: string; x: number; y: number; moved: boolean; over: number } | null>(null)
  const placeRef = useRef(place)
  useEffect(() => {
    placeRef.current = place
  })
  const startDrag = (amt: number, color: string) => (e: RPointerEvent) => {
    if (!canBet || amt > avail || e.button > 0) return
    const x0 = e.clientX
    const y0 = e.clientY
    let cur = { amt, color, x: x0, y: y0, moved: false, over: -1 }
    const symAt = (x: number, y: number) => {
      const el = document.elementFromPoint(x, y)?.closest('[data-sym]')
      return el ? Number(el.getAttribute('data-sym')) : -1
    }
    const move = (ev: PointerEvent) => {
      const moved = cur.moved || Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8
      cur = { ...cur, x: ev.clientX, y: ev.clientY, moved, over: moved ? symAt(ev.clientX, ev.clientY) : -1 }
      if (moved) setDrag(cur)
    }
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      setDrag(null)
      if (!cur.moved) return
      const k = symAt(ev.clientX, ev.clientY)
      if (k >= 0) {
        setChip(amt)
        placeRef.current(k, amt)
      }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  // Kéo nắp bát lên để mở (người được mở bát); chạm bát để lắc (nhà cái)
  const [lift, setLift] = useState(0)
  const liftStart = useRef<number | null>(null)
  const openNow = () => {
    if (isOpener) onAction({ t: 'open', now })
  }
  const bowlDown = (e: RPointerEvent) => {
    if (shakeTurn) {
      if (s.shakes < 9) onAction({ t: 'shake', now })
      return
    }
    if (!isOpener) return
    liftStart.current = e.clientY
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  }
  const bowlMove = (e: RPointerEvent) => {
    if (liftStart.current === null) return
    setLift(Math.max(0, Math.min(70, liftStart.current - e.clientY)))
  }
  const bowlUp = () => {
    if (liftStart.current === null) return
    liftStart.current = null
    if (lift > 40) openNow()
    setLift(0)
  }
  const emote = (i: number) => me >= 0 && onAction({ t: 'emote', e: i, now })
  const emoting = s.players.filter((p) => s.emo[p] > 0 && s.emoT[p] > 0 && now - s.emoT[p] < 2600)

  // Lời nhắn ngắn nổi lên khi bấm sai (không đủ xu)
  const [nudge, setNudge] = useState('')
  useEffect(() => {
    if (!nudge) return
    const t = setTimeout(() => setNudge(''), 1600)
    return () => clearTimeout(t)
  }, [nudge])

  const ranking = result(s)
  const order = [...s.players].sort((a, b) => shownBal(b) - shownBal(a) || a - b)
  const bettorList = bettors(s)
  const readyCount = bettorList.filter((p) => s.ready[p]).length
  const myDelta = me >= 0 && revealed ? s.last.delta[me] : 0
  const myBonus = me >= 0 && revealed ? s.last.bonus[me] : 0
  const iBet = me >= 0 && s.last.staked[me] > 0
  const bigWin = revealed && myDelta >= 200
  const jackpot = revealed && dice.length === 3 && dice[0] === dice[1] && dice[1] === dice[2]

  // ---- dòng trạng thái
  let status: string
  if (over) status = 'Hết ván rồi! Cùng xem bảng vàng nhé 🏆'
  else if (s.phase === 'claim') status = me >= 0 ? 'Ai làm nhà cái ván này? Bấm “Giành cái” thật nhanh!' : 'Mọi người đang giành làm nhà cái…'
  else if (s.phase === 'shake') status = isBanker ? 'Bạn là nhà cái! Chạm vào bát để lắc, xong thì mời mọi người đặt' : `🎩 ${shown(s.banker)} đang lắc bát…`
  else if (s.phase === 'open') {
    if (shaking) status = 'Lắc lắc lắc…'
    else if (isOpener) status = 'Đến lượt bạn mở bát! Kéo nắp lên hoặc bấm “Mở bát”'
    else if (s.opener >= 0) status = `${shown(s.opener)} ${s.opener === s.banker ? '(nhà cái)' : '(đặt nhiều nhất)'} chuẩn bị mở bát… hồi hộp chưa?`
    else status = 'Mở bát nào…'
  } else if (s.phase === 'bet') {
    if (me < 0) status = 'Mọi người đang đặt cược…'
    else if (isBanker) status = 'Bát đã lắc xong. Chờ mọi người đặt rồi bạn mở bát nhé!'
    else if (myReady) status = `Đã chốt! Chờ mọi người (${readyCount}/${bettorList.length})`
    else if (left <= 0) status = 'Hết giờ đặt cược!'
    else if (avail < CHIPS[0] && !myStake) status = 'Hết xu rồi… ván này ngồi xem nhé'
    else status = 'Kéo chip thả vào linh vật, hoặc chọn chip rồi chạm'
  } else status = `Mở bát: ${dice.map((d) => SYM_NAMES[d]).join(' · ')}`

  const luckyName = SYM_NAMES[s.lucky]
  // đang lắc thì chưa được lộ kết quả ván này
  const histShown = s.hist.slice(-5)
  const timed = s.phase === 'claim' || s.phase === 'shake' || s.phase === 'bet' || s.phase === 'open'

  return (
    <div className={`bc-root bc-phase-${s.phase} ${shaking ? 'bc-shaking' : ''}`}>
      <header className="bc-top">
        <div className="bc-round">
          <small>Ván</small>
          <b>{s.round}<i>/{s.rounds}</i></b>
        </div>
        <div className="bc-top-mid">
          <div className="bc-title">Bầu Cua Tết <span aria-hidden>🧧</span></div>
          <p className="bc-status" aria-live="polite">{status}</p>
        </div>
        {timed ? <Ring left={left} total={s.dur} /> : <div className="bc-ring bc-ring-idle" aria-hidden>{over ? '🏆' : '🎲'}</div>}
      </header>

      <div className="bc-main">
        <section className="bc-side">
          <div className="bc-stage">
            {!over && (
              <div className={`bc-lucky ${s.phase === 'bet' ? 'bc-lucky-new' : ''}`} key={`l${s.round}`}>
                <span className="bc-env-ic" aria-hidden />
                <span>Lì xì may mắn: <b>{luckyName}</b> ×{LUCKY_MULT}</span>
              </div>
            )}
            <div key={s.phase === 'shake' ? `sh${s.round}-${s.shakes}` : 'bowl'}
              className={`bc-bowl ${shaking ? 'bc-shake' : revealed ? 'bc-open' : 'bc-closed'} ${s.phase === 'shake' && s.shakes > 0 ? 'bc-shake-once' : ''} ${shakeTurn || isOpener ? 'bc-bowl-touch' : ''}`}
              onPointerDown={bowlDown} onPointerMove={bowlMove} onPointerUp={bowlUp} onPointerCancel={bowlUp}
              role={shakeTurn || isOpener ? 'button' : undefined}
              aria-label={shakeTurn ? 'Lắc bát' : isOpener ? 'Kéo nắp lên để mở bát' : undefined}>
              <div className="bc-plate" />
              <div className="bc-dice">
                {revealed && dice.map((d, i) => (
                  <div key={`${s.last.round}-${i}`} className={`bc-die ${d === s.last.lucky ? 'bc-die-lucky' : ''}`}
                    style={{ '--i': i, '--bg': SYM_COLORS[d] } as CSSProperties} title={SYM_NAMES[d]}>
                    <SymArt k={d} size={38} />
                  </div>
                ))}
              </div>
              <div className="bc-cover" aria-hidden style={lift ? { transform: `translateY(${-lift}px) rotate(${lift / 6}deg)`, transition: 'none', animation: 'none' } : undefined}>
                <span className="bc-cover-knob" />
                <span className="bc-cover-band" />
                <span className="bc-cover-fu">福</span>
              </div>
            </div>
            {shakeTurn && (
              <div className="bc-stage-act">
                <button type="button" className="bc-btn bc-btn-ghost" disabled={s.shakes >= 9} onClick={() => onAction({ t: 'shake', now })}>
                  🥣 Lắc{s.shakes ? ` (${s.shakes})` : ''}
                </button>
                <button type="button" className="bc-btn bc-btn-go" disabled={!s.shakes} onClick={() => onAction({ t: 'done', now })}>Mời đặt cược</button>
              </div>
            )}
            {isOpener && (
              <div className="bc-stage-act">
                <span className="bc-hint bc-hint-go">☝️ Kéo nắp lên</span>
                <button type="button" className="bc-btn bc-btn-go bc-pulse" onClick={openNow}>Mở bát!</button>
              </div>
            )}
            {s.phase === 'claim' && me >= 0 && (
              <div className="bc-stage-act">
                <button type="button" className="bc-btn bc-btn-go bc-pulse" disabled={s.bal[me] < MIN_BANKER || left <= 0}
                  onClick={() => onAction({ t: 'claim', now })}>🎩 Giành cái</button>
              </div>
            )}
            {s.phase === 'shake' && !isBanker && <div className="bc-hint">🎩 {shown(s.banker)} đang lắc{s.shakes ? ` (${s.shakes})` : ''}…</div>}
            {emoting.map((p) => (
              <span key={`${p}-${s.emoT[p]}`} className="bc-emo-fly" style={{ '--c': SEAT_COLORS[p % 8], left: `${12 + ((p * 37) % 76)}%` } as CSSProperties}>
                <span>{EMOTES[s.emo[p] - 1]}</span>
                <small>{shown(p)}</small>
              </span>
            ))}
            {jackpot && <div className="bc-jackpot">Bão {SYM_NAMES[dice[0]]}! 🎉</div>}
            {histShown.length > 0 && (
              <div className="bc-hist" aria-label="Lịch sử kết quả">
                <small>Lịch sử</small>
                <div className="bc-hist-row">
                  {histShown.map((h, i) => (
                    <span key={i} className="bc-hist-item">
                      {[...h].map((c, j) => <SymArt key={j} k={+c} size={18} />)}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="bc-board" aria-label="Bảng xếp hạng">
            {order.map((p, i) => {
              const d = revealed ? s.last.delta[p] : 0
              return (
                <div key={p} className={`bc-pl ${p === me ? 'bc-me' : ''} ${p === s.banker && !over ? 'bc-banker' : ''}`}
                  style={{ '--c': SEAT_COLORS[p % 8], '--i': i } as CSSProperties}>
                  <Avatar seat={p} name={name(p)} />
                  <div className="bc-pl-info">
                    <b>{shown(p)}{seats[p]?.bot ? ' 🤖' : ''}</b>
                    <small>{fmt(shownBal(p))} xu</small>
                  </div>
                  {emoting.includes(p) && <span className="bc-emo" key={`e${s.emoT[p]}`}>{EMOTES[s.emo[p] - 1]}</span>}
                  <div className="bc-pl-tags">
                    {p === s.banker && !over && <span className="bc-tag bc-tag-banker" title="Nhà cái">🎩</span>}
                    {s.streak[p] > 0 && !over && <span className="bc-tag" title={`Thắng ${s.streak[p]} ván liên tiếp`}>🔥{s.streak[p]}</span>}
                    {s.phase === 'bet' && s.ready[p] > 0 && <span className="bc-tag bc-tag-ok" title="Đã chốt">✓</span>}
                  </div>
                  {revealed && (d !== 0 || s.last.staked[p] > 0) && (
                    <span className={`bc-float ${d > 0 ? 'bc-up' : d < 0 ? 'bc-down' : ''}`} key={`f${s.last.round}`}>{signed(d)}</span>
                  )}
                </div>
              )
            })}
          </div>
        </section>

        <section className="bc-play">
          <div className="bc-mat" role="group" aria-label="Chiếu bầu cua">
            {Array.from({ length: SYMBOLS }, (_, k) => {
              const h = hits(k)
              const mine = me >= 0 ? betOf(s, me, k) : 0
              const stacks = s.players.filter((p) => betOf(s, p, k) > 0)
              const total = stacks.reduce((a, p) => a + betOf(s, p, k), 0)
              const lucky = k === (revealed ? s.last.lucky : s.lucky) && !over
              const myRes = revealed && mine > 0 ? (h > 0 ? mine * h * (k === s.last.lucky ? LUCKY_MULT : 1) : -mine) : 0
              return (
                <div key={k} data-sym={k} className={`bc-tile ${lucky ? 'bc-tile-lucky' : ''} ${revealed ? (h ? 'bc-hit' : 'bc-miss') : ''} ${mine ? 'bc-mine' : ''} ${drag?.over === k ? 'bc-drop' : ''}`}
                  style={{ '--bg': SYM_COLORS[k], '--deep': SYM_DEEP[k], '--k': k } as CSSProperties}>
                  <button type="button" className="bc-tile-btn" disabled={!canBet}
                    onClick={() => (pickChip > avail ? setNudge('Không đủ xu cho chip này') : place(k))}
                    aria-label={`Đặt ${pickChip} xu vào ${SYM_NAMES[k]}${mine ? `, bạn đã đặt ${mine}` : ''}`}>
                    <SymArt k={k} size={68} className="bc-tile-art" />
                    <span className="bc-tile-name">{SYM_NAMES[k]}</span>
                    {total > 0 && <span className="bc-total">{fmt(total)}</span>}
                  </button>
                  {lucky && <span className="bc-ribbon">×{LUCKY_MULT}</span>}
                  {h > 0 && <span className="bc-hits" key={`h${s.last.round}`}>{h} hột</span>}
                  {stacks.length > 0 && (
                    <div className="bc-stacks">
                      {stacks.map((p, i) => (
                        <span key={p} className={`bc-mini ${p === me ? 'bc-mini-me' : ''}`} style={{ '--c': SEAT_COLORS[p % 8], '--i': i } as CSSProperties}
                          title={`${shown(p)}: ${fmt(betOf(s, p, k))} xu`}>
                          {short(betOf(s, p, k))}
                        </span>
                      ))}
                    </div>
                  )}
                  {mine > 0 && canBet && (
                    <button type="button" className="bc-unbet" aria-label={`Bỏ cược ${SYM_NAMES[k]}`} onClick={() => onAction({ t: 'unbet', sym: k, now })}>×</button>
                  )}
                  {myRes !== 0 && <span className={`bc-res ${myRes > 0 ? 'bc-up' : 'bc-down'}`} key={`r${s.last.round}`}>{signed(myRes)}</span>}
                </div>
              )
            })}
          </div>

          {me >= 0 && !over && (
            <div className="bc-panel">
              <div className="bc-wallet">
                <span className="bc-coin" aria-hidden />
                <div>
                  <small>Xu của bạn</small>
                  <b>{fmt(shownBal(me))}</b>
                </div>
                {s.phase === 'bet' && myStake > 0 && <em>Đã đặt {fmt(myStake)}</em>}
              </div>
              {s.phase === 'claim' ? (
                <p className="bc-banker-note">🎩 {s.bal[me] < MIN_BANKER ? `Cần ít nhất ${MIN_BANKER} xu để giành cái.` : 'Giành cái thì bạn tự lắc, tự mở bát; thu cửa trượt, chi cửa trúng.'}</p>
              ) : shakeTurn ? (
                <p className="bc-banker-note">🥣 Chạm vào bát (hoặc nút “Lắc”) để lắc, xong bấm “Mời đặt cược”.</p>
              ) : isOpener ? (
                <p className="bc-banker-note">☝️ Mọi người đang chờ bạn! Kéo nắp bát lên hoặc bấm “Mở bát!”.</p>
              ) : isBanker ? (
                <p className="bc-banker-note">🎩 Ván này bạn là <b>nhà cái</b>: ai trúng thì bạn chi, ai trượt thì bạn thu.</p>
              ) : (
                <>
                  <div className="bc-chips" role="radiogroup" aria-label="Chọn chip">
                    {CHIPS.map((c, i) => (
                      <Chip key={c} amt={c} color={CHIP_COLORS[i]} on={pickChip === c && canBet} disabled={!canBet || c > avail}
                        onClick={() => setChip(c)} onDrag={startDrag(c, CHIP_COLORS[i])} />
                    ))}
                  </div>
                  <div className="bc-actions">
                    <button type="button" className="bc-btn bc-btn-ghost" disabled={!canBet || myStake === 0}
                      onClick={() => onAction({ t: 'clear', now })}>Xoá cược</button>
                    <button type="button" className="bc-btn bc-btn-go" disabled={!canBet}
                      onClick={() => onAction({ t: 'ready', now })}>
                      {myReady ? 'Đã chốt ✓' : myStake ? 'Chốt cược' : 'Bỏ qua ván'}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
          {me >= 0 && (
            <div className="bc-emotes" role="group" aria-label="Thả cảm xúc">
              {EMOTES.map((e, i) => (
                <button key={e} type="button" className="bc-emote" onClick={() => emote(i)} aria-label={`Thả ${e}`}>{e}</button>
              ))}
            </div>
          )}
          {me < 0 && !over && <p className="bc-watch">Bạn đang xem. Vào ghế ở ván sau để cùng chơi nhé!</p>}
          <p className="bc-rule">Trúng 1 hột ăn 1, 2 hột ăn 2, 3 hột ăn 3 · Linh vật lì xì ăn gấp {LUCKY_MULT} · Thắng {STREAK_N} ván liền +{STREAK_BONUS} xu · Chỉ là xu ảo cho vui</p>
        </section>
      </div>

      {/* thông báo của riêng mình */}
      {me >= 0 && s.phase === 'bet' && s.gift[me] > 0 && (
        <div className="bc-toast bc-toast-gift" key={`g${s.round}`}>
          <span className="bc-env-ic bc-env-big" aria-hidden />
          <div><b>Cháy túi rồi!</b><span>Được mừng tuổi {RESCUE} xu</span></div>
        </div>
      )}
      {me >= 0 && revealed && s.phase === 'result' && !isBanker && (
        <div className={`bc-toast ${myDelta > 0 ? 'bc-toast-win' : myDelta < 0 ? 'bc-toast-lose' : ''}`} key={`t${s.last.round}`}>
          {!iBet ? <div><b>Ván này bạn không đặt</b><span>Ván sau thử vận may nhé!</span></div>
            : myDelta > 0 ? <div><b>Thắng {signed(myDelta)} xu!</b>{myBonus > 0 ? <span>🔥 Thắng {STREAK_N} ván liền, thưởng +{myBonus}</span> : <span>Năm mới phát tài 🎊</span>}</div>
              : myDelta < 0 ? <div><b>{signed(myDelta)} xu</b><span>Không sao, ván sau gỡ lại!</span></div>
                : <div><b>Hoà vốn</b><span>Ván sau may hơn nhé</span></div>}
        </div>
      )}
      {me >= 0 && revealed && s.phase === 'result' && isBanker && (
        <div className={`bc-toast ${myDelta > 0 ? 'bc-toast-win' : myDelta < 0 ? 'bc-toast-lose' : ''}`} key={`t${s.last.round}`}>
          <div><b>Nhà cái {signed(myDelta)} xu</b><span>{myDelta >= 0 ? 'Nhà cái thu đậm!' : 'Nhà cái chi hơi nhiều…'}</span></div>
        </div>
      )}
      {nudge && <div className="bc-nudge">{nudge}</div>}
      {drag?.moved && (
        <span className="bc-chip bc-ghost" style={{ '--c': drag.color, left: drag.x, top: drag.y } as CSSProperties} aria-hidden>
          <span>{drag.amt}</span>
        </span>
      )}
      {(bigWin || jackpot) && <Confetti key={`c${s.last.round}`} n={bigWin ? 48 : 28} />}

      {over && ranking && (
        <div className="bc-over">
          <Confetti />
          <div className="bc-over-card">
            <h2>Bảng vàng Tết 🏆</h2>
            <div className="bc-podium">
              {[1, 0, 2].map((rank) => {
                const p = ranking[rank]
                if (p === undefined) return <div key={rank} className="bc-pod bc-pod-empty" />
                return (
                  <div key={rank} className={`bc-pod bc-pod-${rank + 1}`} style={{ '--c': SEAT_COLORS[p % 8] } as CSSProperties}>
                    {rank === 0 && <span className="bc-crown" aria-hidden>👑</span>}
                    <Avatar seat={p} name={name(p)} size={rank === 0 ? 56 : 44} />
                    <b>{shown(p)}</b>
                    <div className="bc-block"><span>{rank + 1}</span><small>{fmt(s.bal[p])} xu</small></div>
                  </div>
                )
              })}
            </div>
            {ranking.length > 3 && (
              <ol className="bc-rest" start={4}>
                {ranking.slice(3).map((p) => (
                  <li key={p}><Avatar seat={p} name={name(p)} size={24} /> <span>{shown(p)}</span> <b>{fmt(s.bal[p])}</b></li>
                ))}
              </ol>
            )}
            {me >= 0 && <p className="bc-over-me">Bạn đứng thứ <b>{ranking.indexOf(me) + 1}</b> với {fmt(s.bal[me])} xu</p>}
          </div>
        </div>
      )}
    </div>
  )
}

export default BauCuaBoard
