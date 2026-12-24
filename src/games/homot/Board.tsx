// Giao diện bàn chơi bài đổi hệ (thuần hiển thị; mọi thao tác gửi qua onAction)
import { SeatHead } from '../../look/Head'
import { HOMOT_CALL } from './name'
import { useMemo, useState, type CSSProperties } from 'react'
import type { BoardProps } from '../types'
import { CardBack, CardFace, SuitIcon } from './CardArt'
import {
  canCall, catchable, cardName, formatLog, handPoints, isWild, parseCard, playableCards, result,
  SUIT_INFO, SUITS, topCard, type HMAction, type HMState, type Suit,
} from './logic'
import './homot.css'

const SEAT_COLORS = ['#F59E2B', '#E2483D', '#2FA05A', '#8A5CD1']
type Pos = 'bottom' | 'left' | 'top' | 'right'
// Hướng bay vào chồng bài (px) theo vị trí ngồi
const FROM: Record<Pos, [number, number]> = { bottom: [0, 190], left: [-170, -10], top: [0, -170], right: [170, -10] }
const SUIT_ORDER: Record<string, number> = { mai: 0, dao: 1, truc: 2, sen: 3, w: 4 }
const RANK_ORDER = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'rev', 'd2', 'lixi', 'p4']

function sortHand(h: string[]) {
  return h.slice().sort((a, b) => {
    const pa = a.split('-')
    const pb = b.split('-')
    return SUIT_ORDER[pa[0]] - SUIT_ORDER[pb[0]] || RANK_ORDER.indexOf(pa[1]) - RANK_ORDER.indexOf(pb[1]) || a.localeCompare(b)
  })
}

function layout(order: number[], base: number): Record<number, Pos> {
  const n = order.length
  const i0 = Math.max(0, order.indexOf(base))
  const slots: Pos[] = n === 2 ? ['bottom', 'top'] : n === 3 ? ['bottom', 'left', 'right'] : ['bottom', 'left', 'top', 'right']
  const out: Record<number, Pos> = {}
  order.forEach((p, i) => (out[p] = slots[(i - i0 + n) % n]))
  return out
}

function Confetti({ seed }: { seed: number }) {
  const bits = useMemo(() => {
    const cols = [...SUITS.map((s) => SUIT_INFO[s].color), '#E0362C', '#F6C23E']
    return Array.from({ length: 26 }, (_, i) => {
      const a = (i / 26) * 360 + ((seed * 37 + i * 53) % 20)
      const d = 70 + ((seed * 13 + i * 29) % 60)
      return { a, d, c: cols[i % cols.length], r: (i * 47) % 360 }
    })
  }, [seed])
  return (
    <div className="hm-confetti" aria-hidden>
      {bits.map((b, i) => (
        <span key={i} style={{ '--a': `${b.a}deg`, '--d': `${b.d}px`, '--r': `${b.r}deg`, background: b.c } as CSSProperties} />
      ))}
    </div>
  )
}

export function HoMotBoard({ state: s, seats, mySeat, onAction }: BoardProps<HMState, HMAction>) {
  const [picker, setPicker] = useState<string | null>(null)
  const playing = s.seats.includes(mySeat)
  const me = playing ? mySeat : -1
  const base = playing ? mySeat : s.seats[0] ?? 0
  const pos = useMemo(() => layout(s.seats, base), [s.seats, base])
  const names = [0, 1, 2, 3].map((i) => seats[i]?.name || `Ghế ${i + 1}`)
  const shown = names.map((n, i) => (i === me ? 'Bạn' : n))
  const over = s.winner >= 0
  const myTurn = !over && me >= 0 && s.turn === me
  const playable = useMemo(() => new Set(me >= 0 ? playableCards(s, me) : []), [s, me])
  const hand = useMemo(() => (me >= 0 ? sortHand(s.hands[me]) : []), [s.hands, me])
  const top = topCard(s)
  const last = s.last
  const suitInfo = SUIT_INFO[s.suit]
  const lastPos = last.seat >= 0 ? pos[last.seat] : undefined
  const flyFrom = last.t === 'play' && lastPos ? FROM[lastPos] : null
  const ranking = result(s)
  const dealing = last.t === 'deal'

  const tapCard = (id: string) => {
    if (!myTurn || !playable.has(id)) return
    if (isWild(id)) setPicker(id)
    else onAction({ t: 'play', card: id })
  }
  const pick = (suit: Suit) => {
    if (picker) onAction({ t: 'play', card: picker, suit })
    setPicker(null)
  }

  const statusText = over
    ? `${shown[s.winner]} đã hết bài. Ván kết thúc.`
    : myTurn
      ? s.drawn
        ? 'Bạn vừa rút được lá đánh được: đánh ngay hoặc bỏ lượt.'
        : playable.size
          ? 'Tới lượt bạn: chọn một lá để đánh.'
          : 'Tới lượt bạn: không có lá hợp lệ, hãy rút bài.'
      : `Đang chờ ${shown[s.turn] ?? '...'}`

  const bubbles: { seat: number; text: string; kind: string }[] = []
  if (last.seat >= 0) {
    if (last.t === 'call') bubbles.push({ seat: last.seat, text: HOMOT_CALL, kind: 'call' })
    if (last.t === 'catch') bubbles.push({ seat: last.seat, text: 'Bắt lỗi!', kind: 'catch' })
  }
  if (last.target >= 0) {
    const c = last.card ? parseCard(last.card).rank : ''
    const txt = last.t === 'catch' || c === 'd2' || c === 'p4' ? `+${last.n}` : 'Mất lượt'
    bubbles.push({ seat: last.target, text: txt, kind: 'hit' })
  }

  const catchTargets = me >= 0 ? s.seats.filter((p) => p !== me && catchable(s, p)) : []
  const iCanCall = me >= 0 && canCall(s, me)

  return (
    <div className={`hm-root ${myTurn ? 'hm-myturn' : ''}`}>
      <div className="hm-table">
        {s.seats.filter((p) => p !== me).map((p) => {
          const n = s.hands[p].length
          const fan = Math.min(n, 7)
          return (
            <div key={p} className={`hm-opp hm-pos-${pos[p]} ${s.turn === p && !over ? 'hm-active' : ''}`}
              style={{ '--seat': SEAT_COLORS[p] } as CSSProperties}>
              <div className="hm-fan" aria-hidden>
                {Array.from({ length: fan }, (_, i) => (
                  <div key={i} className="hm-mini" style={{ '--i': i - (fan - 1) / 2 } as CSSProperties}><CardBack /></div>
                ))}
              </div>
              <div className="hm-tag">
                <SeatHead seat={p} accent={SEAT_COLORS[p]} size={26} none={<span className="hm-dot" />} />
                <b className="hm-name">{shown[p]}{seats[p]?.bot ? ' 🤖' : ''}</b>
                <span className="hm-count">{n} lá</span>
                {s.called[p] && n <= 2 && <span className="hm-called">{HOMOT_CALL}</span>}
              </div>
            </div>
          )
        })}

        <div className="hm-center">
          <div className={`hm-ring ${s.dir === -1 ? 'hm-ccw' : ''}`} aria-label={s.dir === 1 ? 'Chiều kim đồng hồ' : 'Ngược chiều kim đồng hồ'}>
            <svg viewBox="-50 -50 100 100">
              <circle r={44} fill="none" stroke={suitInfo.color} strokeWidth={3} strokeDasharray="10 7" opacity={0.75} />
              {[0, 120, 240].map((a) => (
                <path key={a} transform={`rotate(${a}) translate(0 -44)`} d="M-5 -5 L5 0 L-5 5 Z" fill={suitInfo.color} stroke="#3a2a14" strokeWidth={1.4} strokeLinejoin="round" />
              ))}
            </svg>
          </div>
          <button type="button" className={`hm-pile hm-drawpile ${myTurn && !s.drawn ? 'hm-can' : ''}`} disabled={!myTurn || !!s.drawn}
            onClick={() => onAction({ t: 'draw' })} aria-label="Rút bài">
            {s.draw.length > 1 && <div className="hm-card hm-stack2"><CardBack /></div>}
            {s.draw.length > 0 ? <div className="hm-card"><CardBack /></div> : <div className="hm-card hm-empty" />}
            <span className="hm-pilecount">{s.draw.length}</span>
          </button>
          <div className={`hm-pile hm-discard ${last.t === 'play' && isWild(last.card) ? 'hm-wildglow' : ''}`}>
            {s.discard.slice(-3, -1).map((id, i) => (
              <div key={id} className="hm-card hm-under" style={{ '--rot': `${(i - 1) * 9 + 3}deg` } as CSSProperties}><CardFace id={id} /></div>
            ))}
            {top && (
              <div key={`${top}-${last.seq}`} className={`hm-card hm-top ${flyFrom ? 'hm-fly' : ''}`}
                style={flyFrom ? ({ '--fx': `${flyFrom[0]}px`, '--fy': `${flyFrom[1]}px` } as CSSProperties) : undefined}>
                <CardFace id={top} chosen={isWild(top) ? s.suit : ''} />
              </div>
            )}
            {last.t === 'play' && isWild(last.card) && <Confetti key={last.seq} seed={last.seq} />}
          </div>
          <div className="hm-suit" style={{ '--sc': suitInfo.color, '--ss': suitInfo.soft } as CSSProperties}>
            <svg viewBox="-20 -20 40 40" width={22} height={22}><SuitIcon suit={s.suit} size={34} /></svg>
            <span>Hệ {suitInfo.name}</span>
          </div>
        </div>

        {bubbles.map((b, i) => (
          <div key={`${last.seq}-${i}`} className={`hm-bubble hm-b-${b.kind} hm-bpos-${pos[b.seat] ?? 'top'}`}>{b.text}</div>
        ))}

        {over && ranking && (
          <div className="hm-result">
            <div className="hm-result-title">🎉 {shown[s.winner]} thắng!</div>
            <ol>
              {ranking.map((p, i) => (
                <li key={p} style={{ '--seat': SEAT_COLORS[p] } as CSSProperties}>
                  <SeatHead seat={p} accent={SEAT_COLORS[p]} size={26} none={<span className="hm-dot" />} /> <b>{shown[p]}</b>
                  <span className="hm-pts">{i === 0 ? 'Hết bài' : `${handPoints(s.hands[p])} điểm`}</span>
                </li>
              ))}
            </ol>
            <small>Điểm = tổng giá trị lá còn trên tay (số theo mặt, hành động 20, đa sắc 50). Ít điểm xếp trên.</small>
          </div>
        )}
      </div>

      <div className={`hm-status ${myTurn ? 'hm-status-me' : ''}`} style={{ '--seat': SEAT_COLORS[s.turn] ?? '#8a7355' } as CSSProperties}>
        {statusText}
      </div>

      {me >= 0 && !over && (
        <div className="hm-actions">
          <button type="button" className="btn hm-btn" disabled={!myTurn || !!s.drawn} onClick={() => onAction({ t: 'draw' })}>Rút bài</button>
          {myTurn && s.drawn && (
            <button type="button" className="btn hm-btn" onClick={() => onAction({ t: 'pass' })}>Bỏ lượt</button>
          )}
          <button type="button" className={`btn hm-btn hm-call ${iCanCall ? 'hm-pulse' : ''}`} disabled={!iCanCall}
            onClick={() => onAction({ t: 'call' })}>{HOMOT_CALL}</button>
          {catchTargets.map((p) => (
            <button key={p} type="button" className="btn hm-btn hm-catch" onClick={() => onAction({ t: 'catch', target: p })}>
              Bắt lỗi {shown[p]}!
            </button>
          ))}
        </div>
      )}

      {me >= 0 && (
        <div className="hm-handwrap" style={{ '--seat': SEAT_COLORS[me] } as CSSProperties}>
          <div className="hm-hand" style={{ '--n': hand.length } as CSSProperties}>
            {hand.map((id, i) => {
              const ok = playable.has(id)
              return (
                <button key={id} type="button" className={`hm-card hm-hcard ${ok ? 'hm-ok' : myTurn ? 'hm-no' : ''} ${dealing ? 'hm-deal' : 'hm-in'}`}
                  style={{ '--d': `${dealing ? i * 60 : 0}ms` } as CSSProperties}
                  onClick={() => tapCard(id)} aria-label={cardName(id)} aria-disabled={!ok}>
                  <CardFace id={id} />
                </button>
              )
            })}
          </div>
          <div className="hm-mine">
            <SeatHead seat={me} accent={SEAT_COLORS[me]} size={26} none={<span className="hm-dot" />} /> <b>Bạn</b> · {hand.length} lá
            {s.called[me] && hand.length <= 2 && <span className="hm-called">{HOMOT_CALL}</span>}
          </div>
        </div>
      )}

      <ul className="hm-log">
        {s.log.slice(-3).map((l, i, a) => (
          <li key={s.seq - (a.length - 1 - i)}>{formatLog(l, shown)}</li>
        ))}
      </ul>

      {picker && (
        <div className="hm-modal" onClick={() => setPicker(null)}>
          <div className="hm-picker" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Chọn hệ">
            <div className="hm-picker-card"><CardFace id={picker} /></div>
            <b>Chọn hệ tiếp theo</b>
            <div className="hm-suits">
              {SUITS.map((su) => (
                <button key={su} type="button" className="hm-suitbtn" style={{ '--sc': SUIT_INFO[su].color, '--ss': SUIT_INFO[su].soft } as CSSProperties}
                  onClick={() => pick(su)}>
                  <svg viewBox="-20 -20 40 40" width={34} height={34}><SuitIcon suit={su} size={36} /></svg>
                  <span>{SUIT_INFO[su].name}</span>
                  <small>{s.hands[me]?.filter((c) => c.startsWith(su + '-')).length ?? 0} lá</small>
                </button>
              ))}
            </div>
            <button type="button" className="btn sm ghost" onClick={() => setPicker(null)}>Huỷ</button>
          </div>
        </div>
      )}
    </div>
  )
}

export default HoMotBoard
