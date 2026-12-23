// Bàn Xì Dách: nặn bài, thổi phù phù, nhà cái xét bài. Chỉ là xu ảo.
import { SeatHead } from '../../look/Head'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { sfx } from '../../sound'
import { SEAT_COLORS } from '../baucua/look'
import { CardBack, CardFace } from './CardArt'
import { PeelView, Squeeze } from './Squeeze'
import { odds, type Edge } from './fold'
import {
  AGE, AGE_CAI, BANK_MS, BETS, BET_MS, GUESS_PRIZE, MAX_CARDS, OPEN_MS, PLAY_MS, SETTLE_MS, cons, evaluate, maxBet, netOf, result, valueText,
  type XDAction, type XDState,
} from './logic'
import { EMOTES, useTable, type TableProps } from './useTable'
import './xidach.css'

export interface XiDachBoardProps extends Omit<TableProps, 'act'> {
  seats: ({ name: string; bot?: boolean } | null)[]
  act: (seat: number, a: XDAction) => void
}

const fmt = (n: number) => Math.round(n).toLocaleString('vi-VN')
const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : '±0')
const DUR: Partial<Record<XDState['phase'], number>> = { bet: BET_MS, play: PLAY_MS, bank: BANK_MS, open: OPEN_MS, settle: SETTLE_MS }

function Avatar({ seat, name }: { seat: number; name: string }) {
  return <span className="xd-av" style={{ '--c': SEAT_COLORS[seat % 8] } as CSSProperties}><SeatHead seat={seat} accent={SEAT_COLORS[seat % 8]} size={32} none={[...(name.trim() || '?')][0].toUpperCase()} /></span>
}

/** Xấp bài để kinh: kéo tới chỗ muốn cắt rồi thả */
function CutDeck({ mine, cut, name, ready, onCut }: { mine: boolean; cut: number; name: string; ready: boolean; onCut(at: number): void }) {
  const [at, setAt] = useState(26)
  const shown = cut || at
  return (
    <div className={'xd-cut' + (cut ? ' xd-cut-done' : '') + (ready ? '' : ' xd-mixing')}>
      <div className="xd-deck" style={{ '--at': shown / 52 } as CSSProperties} aria-hidden>
        <span className="xd-half xd-low"><CardBack /></span>
        <span className="xd-half xd-upper"><CardBack /></span>
      </div>
      {mine && ready && !cut ? (
        <label className="xd-cutbar">
          <b>Bạn kinh bài! Kéo tới chỗ muốn cắt rồi thả tay</b>
          <input type="range" min={1} max={51} value={at} onChange={(e) => setAt(Number(e.target.value))}
            onPointerUp={() => onCut(at)} onKeyDown={(e) => e.key === 'Enter' && onCut(at)} aria-label="Chỗ cắt bài" />
        </label>
      ) : (
        <p className="xd-note">{!ready ? 'Đang xào bài…' : cut ? 'Đã kinh, sắp chia bài' : `Mời ${name} kinh bài`}</p>
      )}
    </div>
  )
}

export function XiDachBoard(props: XiDachBoardProps) {
  const { state: s, seats, mySeat, now, absent, act, getNow } = props
  const T = useTable(props)
  const { me, isCai, myTurn } = T
  const name = (p: number) => seats[p]?.name || `Ghế ${p + 1}`
  const you = (p: number) => (p === me ? 'bạn' : name(p))
  const send = (a: XDAction) => me >= 0 && act(me, a)
  const left = s.until ? Math.max(0, s.until - now) : 0
  const others = s.seats.filter((p) => p !== me)
  const [aim, setAim] = useState(-1)

  // ai đang nặn để cả bàn cùng xem
  const peeling = s.seats.filter((p) => p !== me && T.nans[p]?.k === s.round && T.nans[p].p > 3 && !s.shown[p].length)
  const spot = s.phase === 'bank' && s.cai !== me ? s.cai : (peeling.find((p) => p === aim) ?? peeling[0] ?? -1)
  const target = aim >= 0 && aim !== me ? aim : spot >= 0 ? spot : s.cai !== me ? s.cai : (others[0] ?? -1)
  const gust = (p: number) => T.tosses.filter((x) => x.to === p && x.e === 1).length

  // ---------- tiếng ----------
  const mine = me >= 0 ? evaluate(T.known, isCai ? AGE_CAI : AGE) : null
  const bust = !!mine && T.allOpen && mine.kind === 'quac'
  const was = useRef({ phase: s.phase, tosses: 0 })
  const { phase } = s
  const gain = me >= 0 ? s.delta[me] : 0
  useEffect(() => {
    const w = was.current
    if (w.phase !== phase) {
      if (phase === 'play') sfx.whoosh()
      if (phase === 'bank' || phase === 'open') sfx.turn()
      if (phase === 'settle' && me >= 0) (gain > 0 ? sfx.home : gain < 0 ? sfx.plop : sfx.step)()
      if (phase === 'over') sfx.win()
    }
    if (T.tosses.length > w.tosses) sfx.whoosh()
    was.current = { phase, tosses: T.tosses.length }
  }, [phase, gain, me, T.tosses.length])

  const [flash, setFlash] = useState<{ id: number; text: string; bad: boolean } | null>(null)
  useEffect(() => {
    if (!flash) return
    const t = setTimeout(() => setFlash(null), 1900)
    return () => clearTimeout(t)
  }, [flash])
  const reveal = (i: number) => {
    T.flip([i])
    const after = T.cards.filter((c, k): c is number => c !== null && (k === i || T.opened.includes(k)))
    sfx.step()
    if (after.length !== T.count) return
    const v = evaluate(after, isCai ? AGE_CAI : AGE)
    if (v.kind === 'quac') {
      sfx.kick()
      setFlash({ id: now, text: `Quắc ${v.pts}!`, bad: true })
    } else if (v.kind === 'bang' || v.kind === 'dach' || v.kind === 'linh') {
      sfx.win()
      setFlash({ id: now, text: valueText(v) + '!', bad: false })
    } else if (v.pts === 21) {
      sfx.home()
      setFlash({ id: now, text: 'Đúng 21!', bad: false })
    }
  }

  // ---------- dòng trạng thái ----------
  const waiting = cons(s).filter((p) => !s.done[p])
  let status: ReactNode
  if (s.phase === 'bet') status = isCai ? 'Ván này bạn làm cái. Chờ mọi người đặt xu' : me >= 0 && !s.bet[me] ? 'Chọn số xu muốn đặt' : 'Chờ mọi người đặt xu và kinh bài'
  else if (s.phase === 'play') status = myTurn ? (T.next >= 0 ? 'Nặn bài đi, từ từ thôi!' : 'Rút thêm hay dằn?') : isCai && T.next >= 0 ? 'Nặn sẵn bài của bạn, chờ tay con rút' : `Còn ${waiting.length} người đang rút bài`
  else if (s.phase === 'bank') status = isCai ? 'Tới lượt nhà cái: rút, xét từng người, hoặc lật hết' : `Nhà cái ${name(s.cai)} đang rút bài`
  else if (s.phase === 'open') status = 'Lật bài!'
  else if (s.phase === 'settle') status = me >= 0 ? (s.delta[me] > 0 ? `Bạn thắng ${fmt(s.delta[me])} xu` : s.delta[me] < 0 ? `Bạn mất ${fmt(-s.delta[me])} xu` : 'Ván này bạn hoà') : 'Tính xu'
  else status = 'Hết ván!'

  const canCheck = isCai && s.phase === 'bank' && T.allOpen && !!mine && (mine.kind === 'diem' || mine.kind === 'linh')

  // ---------- một chỗ ngồi ----------
  const seat = (p: number) => {
    const nan = T.nans[p]
    const lifted = nan?.k === s.round && nan.p > 3 ? nan : null
    const open = s.shown[p]
    const v = open.length ? evaluate(open, p === s.cai ? AGE_CAI : AGE) : null
    const tossed = T.tosses.filter((x) => x.to === p)
    const said = T.tosses.filter((x) => x.from === p).pop()
    const checkable = canCheck && p !== s.cai && !s.seen[p] && !open.length
    const tag = open.length ? '' : s.phase === 'bet' ? (p === s.cai ? '' : s.bet[p] ? 'đã đặt' : 'đang chọn') : lifted ? 'đang nặn…' : s.seen[p] ? 'bị xét' : s.done[p] ? 'đã dằn' : s.phase === 'play' && p !== s.cai ? 'đang nghĩ' : ''
    return (
      <div key={p} data-seat={p} className={'xd-seat' + (p === s.cai ? ' xd-cai' : '') + (target === p ? ' xd-aim' : '') + (v?.kind === 'quac' ? ' xd-dead' : '') + (absent.includes(p) ? ' xd-gone' : '')}
        style={{ '--c': SEAT_COLORS[p % 8] } as CSSProperties}>
        <button type="button" className="xd-who" onClick={() => setAim(aim === p ? -1 : p)} aria-label={`Chọn ${name(p)} để thả đồ`}>
          <Avatar seat={p} name={name(p)} />
          <span className="xd-id">
            <b>{seats[p]?.bot && <i className="xd-robot">🤖 </i>}{name(p)}</b>
            <small>{fmt(netOf(s, p))} xu</small>
          </span>
          {p === s.cai ? <em className="xd-badge">CÁI</em> : s.bet[p] > 0 && <em className="xd-stake">{s.bet[p]}</em>}
        </button>
        <div className="xd-minis">
          {s.phase !== 'bet' && Array.from({ length: s.cnt[p] }, (_, i) => (
            <span key={s.rid + i} className={'xd-mini' + (open.length ? ' xd-up' : '') + (lifted?.i === i ? ' xd-nan' : '')} style={{ '--i': i, '--p': lifted?.i === i ? lifted.p / 100 : 0 } as CSSProperties}>
              {open.length ? <CardFace card={open[i]} /> : <CardBack />}
            </span>
          ))}
        </div>
        <div className="xd-foot">
          {v ? <b className={'xd-val xd-' + v.kind}>{valueText(v)}</b> : <span className="xd-tag">{absent.includes(p) ? 'mất kết nối' : tag}</span>}
          {(s.phase === 'settle' || s.phase === 'over') && <b className={'xd-delta ' + (s.delta[p] > 0 ? 'xd-plus' : s.delta[p] < 0 ? 'xd-minus' : '')}>{signed(s.delta[p])}</b>}
        </div>
        {checkable && <button type="button" className="btn xs primary xd-check" onClick={() => send({ t: 'check', to: p, now: getNow() })}>Xét bài</button>}
        {tossed.map((x) => <span key={x.id} className="xd-hit" aria-hidden>{EMOTES[x.e - 1]?.icon}</span>)}
        {said && <span className="xd-say">{EMOTES[said.e - 1]?.text}</span>}
      </div>
    )
  }

  // ---------- giữa bàn ----------
  const myHand = me >= 0 && T.count > 0 && (
    <div className={'xd-hand' + (bust ? ' xd-dead' : '')}>
      {T.cards.map((c, i) =>
        T.opened.includes(i) && c !== null ? <span key={i} className="xd-card" style={{ '--i': i } as CSSProperties}><CardFace card={c} /></span>
          : i !== T.next && <span key={i} className="xd-card" style={{ '--i': i } as CSSProperties}><CardBack /></span>,
      )}
    </div>
  )
  const squeezing = me >= 0 && !s.shown[me].length && T.next >= 0 && (s.phase === 'play' || s.phase === 'bank')
  const canGuess = me >= 0 && !isCai && !!s.done[me] && (s.phase === 'play' || s.phase === 'bank')
  const windMine = gust(me)

  let stage: ReactNode
  if (s.phase === 'bet') {
    stage = (
      <>
        <CutDeck key={s.rid} mine={me >= 0 && T.cutter === me} cut={T.cutDone ? s.cut || 26 : 0} name={T.cutter >= 0 ? name(T.cutter) : 'người kế'} ready={T.mixed} onCut={T.doCut} />
        {me >= 0 && !isCai && (
          <div className="xd-bets" role="group" aria-label="Đặt xu">
            {BETS.map((n) => (
              <button key={n} type="button" className={'xd-chip xd-chip-' + n + (s.bet[me] === n ? ' on' : '')} disabled={n > maxBet(s, me)} aria-pressed={s.bet[me] === n} onClick={() => { sfx.step(); send({ t: 'bet', n }) }}>{n}</button>
            ))}
          </div>
        )}
      </>
    )
  } else if (squeezing) {
    stage = (
      <>
        <p className="xd-odds">{odds(T.known)}</p>
        <div className="xd-row">
          {myHand}
          <div className="xd-blown">
            <Squeeze key={s.rid + T.next} card={T.cards[T.next]} windy={windMine} onPeel={(o, e) => T.peel(T.next, o, e)} onOpen={() => reveal(T.next)} />
            {T.tosses.filter((x) => x.to === me).map((x) => <span key={x.id} className="xd-hit xd-hit-big">{EMOTES[x.e - 1]?.icon}<small>{name(x.from)}: {EMOTES[x.e - 1]?.text}</small></span>)}
          </div>
        </div>
        <button type="button" className="btn sm" disabled={T.cards[T.next] === null} onClick={() => reveal(T.next)}>Lật luôn</button>
      </>
    )
  } else {
    const young = !!mine && mine.kind === 'non'
    const watching = spot >= 0 && !myTurn && T.nans[spot]
    stage = (
      <>
        {watching && !s.shown[spot].length && s.phase !== 'open' && (
          <div className="xd-spot">
            <PeelView key={s.rid + spot + s.cnt[spot]} open={T.nans[spot].k === s.round ? T.nans[spot].p / 100 : 0} edge={(T.nans[spot].o % 4) as Edge} windy={gust(spot)} />
            <p className="xd-note"><b>{name(spot)}</b> {T.nans[spot].k === s.round && T.nans[spot].p > 3 ? `đang nặn lá thứ ${T.nans[spot].i + 1}` : 'đang tính nước'}</p>
          </div>
        )}
        {me >= 0 && (
          <div className="xd-mine">
            {myHand}
            {mine && T.allOpen && <b className={'xd-total xd-' + mine.kind}>{valueText(mine)}</b>}
            {myTurn && T.allOpen && (
              <>
                <div className="xd-acts">
                  <button type="button" className="btn primary" disabled={T.count >= MAX_CARDS || bust} onClick={() => { sfx.whoosh(); send({ t: 'draw', now: getNow() }) }}>Rút thêm</button>
                  <button type="button" className="btn" disabled={young} onClick={() => send({ t: 'stand', now: getNow() })}>{isCai ? 'Lật bài cả bàn' : bust ? 'Úp bài, giấu quắc' : 'Dằn'}</button>
                </div>
                <p className="xd-note">
                  {young ? `Chưa đủ ${isCai ? AGE_CAI : AGE} điểm, phải rút thêm` : bust ? (isCai ? 'Bạn quắc rồi, lật bài thôi' : 'Chưa ai biết bạn quắc đâu, cứ tỉnh bơ!') : isCai ? 'Bấm “Xét bài” ở người muốn xét, rồi vẫn được rút tiếp' : T.count >= MAX_CARDS ? 'Đủ 5 lá rồi' : odds(T.known)}
                </p>
              </>
            )}
          </div>
        )}
        {canGuess && (s.guess[me] ? (
          <p className="xd-note">Bạn đoán nhà cái <b>{s.guess[me] === 1 ? 'sẽ quắc' : 'không quắc'}</b>, trúng được {GUESS_PRIZE} xu</p>
        ) : s.cnt[s.cai] === 2 && (
          <div className="xd-guess">
            <span>Nhà cái có quắc không? Trúng được {GUESS_PRIZE} xu</span>
            <button type="button" className="btn sm" onClick={() => send({ t: 'guess', g: 1 })}>Cái quắc</button>
            <button type="button" className="btn sm" onClick={() => send({ t: 'guess', g: 2 })}>Cái sống</button>
          </div>
        ))}
        {s.phase === 'settle' && me >= 0 && (
          <div className="xd-result">
            <b className={s.delta[me] > 0 ? 'xd-plus' : s.delta[me] < 0 ? 'xd-minus' : ''}>{signed(s.delta[me])} xu</b>
            {s.bonus[me] > 0 && <span>Đoán trúng nhà cái: +{s.bonus[me]} xu</span>}
            {!isCai && s.seen[me] > 0 && <span>Nhà cái xét bạn lúc cầm {s.seen[me]} lá</span>}
            <button type="button" className="btn primary" disabled={!!s.ready[me]} onClick={() => send({ t: 'ready', now: getNow() })}>{s.ready[me] ? 'Chờ mọi người…' : s.round >= s.rounds ? 'Xem kết quả' : 'Ván tiếp'}</button>
          </div>
        )}
        {me < 0 && !watching && <p className="xd-note">Bạn đang xem. Chờ về phòng chờ để ngồi vào bàn nhé.</p>}
      </>
    )
  }

  return (
    <div className={'xd-root xd-phase-' + s.phase}>
      <header className="xd-top">
        <span className="xd-round">Ván <b>{s.round}/{s.rounds}</b></span>
        <p className="xd-status" aria-live="polite">{status}</p>
        <span className={'xd-clock' + (left < 5000 && left > 0 ? ' xd-hurry' : '')} role="timer">{s.until ? Math.ceil(left / 1000) : ''}</span>
        <i className="xd-bar" style={{ transform: `scaleX(${Math.min(1, left / (DUR[s.phase] || 1))})` }} />
      </header>
      <div className={'xd-ring' + (others.length > 4 ? ' xd-many' : '')}>{others.map(seat)}</div>
      <section className="xd-stage">
        {stage}
        {flash && <div key={flash.id} className={'xd-flash' + (flash.bad ? ' bad' : '')}>{flash.text}</div>}
      </section>
      {me >= 0 && (
        <div className="xd-self">
          {seat(me)}
          <div className="xd-emotes" role="group" aria-label="Thả đồ">
            <span className="xd-to">Gửi {target >= 0 ? you(target) : 'cả bàn'}, chạm vào một người để đổi</span>
            {EMOTES.map((e, i) => (
              <button key={e.text} type="button" className="xd-emote" title={e.text} aria-label={e.text} onClick={() => T.toss(i + 1, target)}>
                <span aria-hidden>{e.icon}</span>
                <small>{e.text}</small>
              </button>
            ))}
          </div>
        </div>
      )}
      {s.phase === 'over' && <Final s={s} name={name} me={mySeat} />}
    </div>
  )
}

function Final({ s, name, me }: { s: XDState; name: (p: number) => string; me: number }) {
  const rank = result(s) || []
  const titles = useMemo(() => {
    const top = (a: number[]) => {
      const max = Math.max(...s.seats.map((p) => a[p]))
      const who = s.seats.filter((p) => a[p] === max)
      return max > 0 && who.length === 1 ? who[0] : -1
    }
    const out: Record<number, string[]> = {}
    const give = (p: number, t: string) => p >= 0 && (out[p] ??= []).push(t)
    give(top(s.specials), '🍀 Tay bài vàng')
    give(top(s.busts), '💥 Vua quắc')
    give(top(s.wins), '🎯 Thắng nhiều nhất')
    give(top(s.loan), '💸 Khách quen tiệm vay')
    return out
  }, [s])
  return (
    <div className="xd-over">
      <div className="xd-over-card">
        <h2>{rank[0] === me ? 'Bạn thắng cả buổi!' : `${name(rank[0])} thắng cả buổi!`}</h2>
        <ol>
          {rank.map((p, i) => (
            <li key={p} className={p === me ? 'me' : ''} style={{ '--c': SEAT_COLORS[p % 8] } as CSSProperties}>
              <span className="xd-place">{i + 1}</span>
              <Avatar seat={p} name={name(p)} />
              <span className="xd-id"><b>{name(p)}</b><small>{(titles[p] || []).join(' · ')}</small></span>
              <b>{fmt(netOf(s, p))} xu</b>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
