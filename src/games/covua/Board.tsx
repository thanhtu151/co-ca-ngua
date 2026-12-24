import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { SeatHead } from '../../look/Head'
import { Confetti } from '../../Confetti'
import { sfx } from '../../sound'
import type { BoardProps } from '../types'
import { K, P, START, fromUci, inCheck, kingOf, legal, make, notation, parseFen, pseudo, sqName, sqOf, toUci, type Move, type Side } from './engine'
import { EMOTES, FAN_UNTIL, LEVELS, PTS, TOSSES, canCheer, canHelp, isFan, canUndo, clockOf, moveList, other, seatOf, sideOf, sideToMove, turn, type CVAction, type CVEnd, type CVState } from './logic'
import { PieceArt } from './Piece'
import './covua.css'

const NAME = ['', 'Tốt', 'Mã', 'Tượng', 'Xe', 'Hậu', 'Vua']
const TIP = [
  '',
  'Tốt đi thẳng một ô, nước đầu được đi hai ô, ăn chéo. Tới hàng cuối thì được phong cấp.',
  'Mã đi hình chữ L và nhảy qua đầu quân khác được.',
  'Tượng đi chéo bao nhiêu ô cũng được.',
  'Xe đi ngang hoặc dọc bao nhiêu ô cũng được.',
  'Hậu đi ngang, dọc, chéo bao nhiêu ô cũng được.',
  'Vua đi một ô mỗi hướng, không được bước vào chỗ bị chiếu.',
]
const WORTH = [0, 1, 3, 3, 5, 9, 0]
const REASON: Record<Exclude<CVEnd, ''>, string> = {
  mate: 'Chiếu hết',
  time: 'Đối thủ hết giờ',
  resign: 'Đối thủ đầu hàng',
  agree: 'Hai bên đồng ý hoà',
  stale: 'Bên tới lượt không còn nước đi mà không bị chiếu',
  repeat: 'Thế cờ lặp lại ba lần',
  fifty: '50 nước liền không ăn quân, không đi tốt',
  dead: 'Hai bên không đủ quân để chiếu hết',
  timedead: 'Hết giờ, nhưng đối thủ không đủ quân để chiếu hết',
}

interface Man { id: number; x: number; sq: number; dead: number } // dead: nước thứ mấy thì bị ăn, 0 = còn sống

/** Đi lại các nước và nhớ từng quân, để quân trượt đúng từ ô cũ sang ô mới */
function trace(moves: string[]) {
  const p = parseFen(START)
  const men: Man[] = p.b.flatMap((x, sq) => (x ? [{ id: sq, x, sq, dead: 0 }] : []))
  const at = (sq: number) => men.find((m) => !m.dead && m.sq === sq)
  moves.forEach((u, i) => {
    const m = fromUci(u)
    const man = at(m.from)!
    const king = Math.abs(man.x) === K && Math.abs(m.to - m.from) === 2
    const rook = king ? at(m.to > m.from ? m.to + 1 : m.to - 2) : undefined
    const un = make(p, m)
    if (un.cap) at(un.capSq)!.dead = i + 1
    man.sq = m.to
    man.x = p.b[m.to]
    if (rook) rook.sq = m.to > m.from ? m.to - 1 : m.to + 1
  })
  return { p, men }
}

/** Nước đặt trước: mọi ô quân đó có thể tới nếu bàn thoáng, tới lượt mới xét có hợp lệ không */
function freeReach(x: number, sq: number): number[] {
  const side: Side = x > 0 ? 1 : -1
  const b = Array<number>(64).fill(0)
  b[sq] = x
  const out = pseudo({ b, side, castle: 15, ep: -1, half: 0, full: 1, kings: [sq, sq] }).map((m) => m.to)
  if (Math.abs(x) === P) for (const d of [-1, 1]) if ((sq & 7) + d >= 0 && (sq & 7) + d < 8) out.push(sq - 8 * side + d)
  return [...new Set(out)]
}

const clockText = (ms: number) => {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const ManView = memo(function ManView({ x, col, row, dead, dx, dy, lx, ly, scared, mine }: {
  x: number; col: number; row: number; dead: boolean; dx: number; dy: number; lx: number; ly: number; scared: boolean; mine: boolean
}) {
  const held = dx !== 0 || dy !== 0
  return (
    <div
      className={'cv-man' + (dead ? ' dead' : '') + (held ? ' held' : '') + (scared ? ' scared' : '') + (mine ? ' mine' : '')}
      style={{ transform: `translate(${col * 100 + dx * 100}%, ${row * 100 + dy * 100}%)` }}
    >
      <PieceArt kind={Math.abs(x)} white={x > 0} lx={lx} ly={ly} scared={scared} />
    </div>
  )
})

interface Props extends BoardProps<CVState, CVAction> {
  now: number
  getNow: () => number
  absent: number[]
}

export function CoVuaBoard({ state: s, seats, mySeat, now, getNow, absent, onAction }: Props) {
  const mySide = sideOf(s, mySeat)
  // khán đài cầm thử quân của bên tới lượt để đoán nước kế tiếp
  const fan = isFan(s, mySeat)
  const myGuess = fan ? s.guess.find((g) => g.seat === mySeat) : undefined
  const guessing = fan && !s.end && !myGuess
  const handSide = mySide || (guessing ? sideToMove(s) : 0)
  const inRoom = s.people.includes(mySeat)
  const [aim, setAim] = useState(-1)
  const [turned, setTurned] = useState(false)
  const flip = (mySide < 0) !== turned
  const boardRef = useRef<HTMLDivElement>(null)
  const [sel, setSel] = useState(-1)
  const [drag, setDrag] = useState<{ sq: number; x: number; y: number; moved: boolean; again: boolean } | null>(null)
  const [promo, setPromo] = useState<{ from: number; to: number } | null>(null)
  const [pre, setPre] = useState<{ from: number; to: number } | null>(null)
  const [sent, setSent] = useState<{ n: number; m: string } | null>(null)
  const [view, setView] = useState<number | null>(null)
  const [cursor, setCursor] = useState(-1)
  const [sure, setSure] = useState(false)
  const [hideEnd, setHideEnd] = useState(false)

  const real = useMemo(() => moveList(s), [s])
  // nước vừa đi hiện ngay, không đợi máy chủ trả lời
  const waiting = !!sent && sent.n === real.length && !s.end
  const list = useMemo(() => (waiting ? [...real, sent!.m] : real), [real, waiting, sent])
  const upto = view === null ? list.length : Math.min(view, list.length)
  const live = upto === list.length
  const { p, men } = useMemo(() => trace(list.slice(0, upto)), [list, upto])
  const sans = useMemo(() => {
    const q = parseFen(START)
    return list.map((u) => {
      const m = fromUci(u)
      const t = notation(q, m)
      make(q, m)
      return t
    })
  }, [list])
  const last = upto ? fromUci(list[upto - 1]) : null
  const check = inCheck(p)
  const myTurn = !s.end && !waiting && mySide !== 0 && turn(s) === mySeat
  const canTouch = live && !s.end && handSide !== 0
  const legalNow = useMemo(() => ((myTurn || guessing) && live ? legal(p) : []), [myTurn, guessing, live, p])

  useEffect(() => {
    if (!sent) return
    const t = setTimeout(() => setSent(null), 4000)
    return () => clearTimeout(t)
  }, [sent])
  useEffect(() => {
    if (!sure) return
    const t = setTimeout(() => setSure(false), 3000)
    return () => clearTimeout(t)
  }, [sure])

  // tiếng quân, về lại thế hiện tại khi có nước mới
  const heard = useRef(list.length)
  const listKey = list.join(' ')
  useEffect(() => {
    const n = list.length
    const before = heard.current
    heard.current = n
    if (n === before) return
    setView(null)
    setPromo(null)
    if (fan) setSel(-1)
    if (n < before) {
      setSel(-1)
      setPre(null)
    } else {
      const san = sans[n - 1]
      if (san.includes('x')) sfx.kick()
      else sfx.step()
      if (san.endsWith('+')) sfx.turn()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listKey])
  const ended = useRef(s.end)
  useEffect(() => {
    if (s.end && !ended.current) sfx.win()
    ended.current = s.end
    if (s.end) setPre(null)
    else setHideEnd(false)
  }, [s.end])

  const play = (m: Move) => {
    const u = toUci(m)
    setSent({ n: real.length, m: u })
    setSel(-1)
    setPre(null)
    setPromo(null)
    onAction({ t: 'mv', m: u, now: getNow() })
  }
  /** Thử đi từ ô a sang ô b; trả false nếu không đi được */
  const attempt = (a: number, b: number): boolean => {
    if (fan) {
      if (!legalNow.some((m) => m.from === a && m.to === b)) return false
      setSel(-1)
      onAction({ t: 'guess', m: sqName(a) + sqName(b) })
      return true
    }
    if (myTurn) {
      const ms = legalNow.filter((m) => m.from === a && m.to === b)
      if (!ms.length) return false
      if (ms[0].promo) {
        setPromo({ from: a, to: b })
        setSel(-1)
      } else play(ms[0])
      return true
    }
    if (!freeReach(p.b[a], a).includes(b)) return false
    setPre({ from: a, to: b })
    setSel(-1)
    return true
  }

  // tới lượt mình mà đã đặt trước một nước: đi luôn nếu còn hợp lệ
  useEffect(() => {
    if (!myTurn || !pre || !live) return
    const m = legalNow.find((x) => x.from === pre.from && x.to === pre.to)
    if (m) play(m)
    else setPre(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myTurn, live, legalNow])

  const own = (sq: number) => sq >= 0 && p.b[sq] * handSide > 0
  const press = (sq: number): 'pick' | 'again' | 'done' => {
    if (pre) setPre(null)
    if (sel >= 0 && sel !== sq && attempt(sel, sq)) return 'done'
    if (own(sq)) {
      const again = sel === sq
      setSel(sq)
      return again ? 'again' : 'pick'
    }
    setSel(-1)
    return 'done'
  }

  const spot = (e: PointerEvent) => {
    const r = boardRef.current!.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width) * 8, y = ((e.clientY - r.top) / r.height) * 8
    const c = Math.floor(x), w = Math.floor(y)
    const sq = c < 0 || c > 7 || w < 0 || w > 7 ? -1 : flip ? 63 - (w * 8 + c) : w * 8 + c
    return { x, y, sq }
  }
  const onDown = (e: PointerEvent) => {
    if (!canTouch || promo || (e.pointerType === 'mouse' && e.button !== 0)) return
    const { x, y, sq } = spot(e)
    if (sq < 0) return
    setCursor(-1)
    const r = press(sq)
    if (r === 'done') return
    boardRef.current!.setPointerCapture(e.pointerId)
    setDrag({ sq, x, y, moved: false, again: r === 'again' })
  }
  const onMove = (e: PointerEvent) => {
    if (!drag) return
    const { x, y } = spot(e)
    const far = Math.hypot(x - drag.x, y - drag.y) > 0.18
    if (drag.moved || far) setDrag({ ...drag, x, y, moved: true })
  }
  const onUp = (e: PointerEvent) => {
    if (!drag) return
    setDrag(null)
    if (!drag.moved) {
      if (drag.again) setSel(-1)
      return
    }
    const { sq } = spot(e)
    if (sq >= 0 && sq !== drag.sq && own(drag.sq)) attempt(drag.sq, sq)
  }
  const onKey = (e: KeyboardEvent) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (d) {
      e.preventDefault()
      const at = cursor < 0 ? (flip ? 11 : 52) : cursor
      const k = flip ? -1 : 1
      const c = (at & 7) + d[0] * k, r = (at >> 3) + d[1] * k
      if (c >= 0 && c < 8 && r >= 0 && r < 8) setCursor(r * 8 + c)
    } else if ((e.key === 'Enter' || e.key === ' ') && cursor >= 0 && canTouch) {
      e.preventDefault()
      if (press(cursor) === 'again') setSel(-1)
    } else if (e.key === 'Escape') {
      setSel(-1)
      setPre(null)
      setPromo(null)
    }
  }

  const pos = (sq: number) => {
    const v = flip ? 63 - sq : sq
    return [v & 7, v >> 3]
  }
  const targets = useMemo(() => {
    if (sel < 0 || !canTouch) return []
    return myTurn || guessing ? [...new Set(legalNow.filter((m) => m.from === sel).map((m) => m.to))] : freeReach(p.b[sel], sel)
  }, [sel, canTouch, myTurn, guessing, legalNow, p])

  const nameOf = (seat: number) => seats[seat]?.name || `Ghế ${seat + 1}`
  const foe = mySide ? other(s, mySeat) : -1
  const askMe = s.ask && mySide !== 0 && s.ask.seat !== mySeat ? s.ask : null
  const kingSq = check ? kingOf(p, p.side) : -1
  const over = s.end !== '' && live

  // các quân nhìn theo nước vừa đi
  const [ex, ey] = last ? pos(last.to) : [3.5, 3.5]
  const look = (c: number, r: number): [number, number] => {
    if (!last) return [0, 0.3]
    const d = Math.hypot(ex - c, ey - r)
    return d < 0.1 ? [0, 0] : [Math.round(((ex - c) / d) * 10) / 10, Math.round(((ey - r) / d) * 10) / 10]
  }

  const nextUp = s.queue.find((x) => !absent.includes(x))
  const helping = live && !s.end && s.helpAt === real.length
  let status: string
  if (!live) status = upto ? `Đang xem lại nước ${Math.ceil(upto / 2)}${upto % 2 ? ' của Trắng' : ' của Đen'}: ${sans[upto - 1]}` : 'Đang xem lại lúc bắt đầu ván.'
  else if (s.end) status = s.win >= 0 ? `${nameOf(s.win)} thắng. ${REASON[s.end]}.` : `Hoà. ${REASON[s.end]}.`
  else if (fan && helping) status = myGuess ? `Bạn đã hiến kế cho ${nameOf(turn(s))}.` : `${nameOf(turn(s))} đang hỏi khán đài! Đi thử một nước để hiến kế.`
  else if (fan && myGuess) status = `Bạn đoán ${sqName(sqOf(myGuess.m))} → ${myGuess.m.slice(2)}. Chờ xem ${nameOf(turn(s))} đi gì.`
  else if (fan && sel < 0 && now >= s.t0) status = `${nameOf(turn(s))} sắp đi gì? Đi thử trên bàn để đoán, trúng được ${PTS.exact} điểm.`
  else if (sel >= 0) status = TIP[Math.abs(p.b[sel])]
  else if (pre) status = `Đã đặt trước ${sqName(pre.from)} → ${sqName(pre.to)}. Chạm bàn cờ để bỏ.`
  else if (now < s.t0 && !list.length) status = mySide ? `Bạn cầm quân ${mySide > 0 ? 'Trắng, đi trước' : 'Đen, đi sau'}.` : 'Ván cờ sắp bắt đầu.'
  else if (myTurn) status = check ? 'Vua của bạn đang bị chiếu, phải đỡ ngay!' : 'Tới lượt bạn. Chạm hoặc kéo quân để đi.'
  else if (mySide) status = `${check ? 'Chiếu! ' : ''}Đợi ${nameOf(foe)} đi. Bạn đặt trước nước sau được.`
  else status = `Tới lượt ${nameOf(turn(s))}${check ? ', đang bị chiếu' : ''}.`

  const spots = (seat: number) => {
    const emo = s.emo.find((x) => x.seat === seat && now - x.at < 3500)
    return (
      <>
        {emo && <span key={'e' + emo.at} className="cv-emo">{EMOTES[emo.e]}</span>}
        {s.toss.filter((x) => x.to === seat && now - x.at < 2200).map((x) => (
          <span key={x.seat + ':' + x.at} className={'cv-toss k' + x.k} title={nameOf(x.seat)}>{TOSSES[x.k]}</span>
        ))}
        {live && s.hit.filter((h) => h.seat === seat).map((h) => <span key={'h' + real.length} className="cv-plus">+{h.p}</span>)}
      </>
    )
  }
  const aimAt = (seat: number) => (inRoom && seat !== mySeat ? () => setAim(aim === seat ? -1 : seat) : undefined)

  const bar = (side: Side) => {
    const seat = seatOf(s, side)
    const left = clockOf(s, side, now)
    const on = !s.end && sideToMove(s) === side
    const eaten = men.filter((m) => m.dead && m.x * side < 0).sort((a, b) => WORTH[Math.abs(a.x)] - WORTH[Math.abs(b.x)] || a.x - b.x)
    const lead = p.b.reduce((n, x) => n + Math.sign(x) * side * WORTH[Math.abs(x)], 0)
    const cheer = s.queue.filter((x) => s.fans[x] === side).length
    return (
      <div className={'cv-bar' + (on ? ' on' : '') + (side > 0 ? ' white' : ' black')} data-side={side > 0 ? 'w' : 'b'}>
        <button className="cv-face" disabled={!aimAt(seat)} onClick={aimAt(seat)} aria-label={`Ném đồ vào ${nameOf(seat)}`}><PieceArt kind={K} white={side > 0} scared={live && check && p.side === side} /></button>
        <SeatHead seat={seat} accent={side > 0 ? '#E2483D' : '#5B5478'} size={36} />
        <span className="cv-who">
          <b>
            {nameOf(seat)}
            {seat === mySeat && <i> · bạn</i>}
            {seats[seat]?.bot && <i> · máy {LEVELS.find(([l]) => l === s.level)![1].toLowerCase()}</i>}
            {s.queue.length > 0 && <i> · {s.pts[seat]}đ</i>}
            {s.streak > 0 && !s.end && seat === s.champ && <i> · 🔥{s.streak}</i>}
            {cheer > 0 && <i> · 📣{cheer}</i>}
            {absent.includes(seat) && <i> · mất kết nối</i>}
          </b>
          <span className="cv-eaten" aria-label={`Đã ăn ${eaten.length} quân`}>
            {eaten.map((m) => <span key={m.id}><PieceArt kind={Math.abs(m.x)} white={m.x > 0} /></span>)}
            {lead > 0 && <em>+{lead}</em>}
          </span>
        </span>
        <span className={'cv-clock' + (left < 20_000 ? ' low' : '')} role="timer">{clockText(left)}</span>
        {spots(seat)}
      </div>
    )
  }

  const topSide: Side = flip ? 1 : -1
  const movesRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = movesRef.current
    const el = box?.querySelector<HTMLElement>('.on')
    if (box && el) box.scrollTop = el.offsetTop - box.clientHeight / 2
    else if (box) box.scrollTop = 0
  }, [upto])

  return (
    <div className="cv-wrap">
      <div className="cv-layout">
        <div className="cv-main">
          {bar(topSide)}
          <div className="cv-frame">
            <div
              ref={boardRef}
              className={'cv-board' + (canTouch ? ' touch' : '')}
              tabIndex={0}
              role="group"
              aria-label="Bàn cờ. Dùng phím mũi tên để chọn ô, Enter để đi."
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={() => setDrag(null)}
              onKeyDown={onKey}
            >
              {Array.from({ length: 64 }, (_, i) => {
                const sq = flip ? 63 - i : i
                const c = i & 7, r = i >> 3
                const cls = ['cv-sq', (c + r) & 1 ? 'dark' : '']
                if (last && (sq === last.from || sq === last.to)) cls.push('last')
                if (sq === sel) cls.push('sel')
                if (pre && (sq === pre.from || sq === pre.to)) cls.push('pre')
                if (live && myGuess && (sq === sqOf(myGuess.m) || sq === sqOf(myGuess.m.slice(2)))) cls.push('pre')
                if (sq === kingSq) cls.push('check')
                if (sq === cursor) cls.push('cursor')
                if (targets.includes(sq)) cls.push(p.b[sq] ? 'take' : 'go', myTurn || guessing ? '' : 'soft')
                return (
                  <div key={i} className={cls.join(' ')} data-sq={sqName(sq)}>
                    {c === 0 && <small className="rk">{8 - (sq >> 3)}</small>}
                    {r === 7 && <small className="fl">{'abcdefgh'[sq & 7]}</small>}
                  </div>
                )
              })}
              {men.map((m) => {
                if (m.dead && m.dead !== upto) return null
                const [c, r] = pos(m.sq)
                const held = drag?.moved && drag.sq === m.sq && !m.dead
                const [lx, ly] = look(c, r)
                return (
                  <ManView
                    key={m.id}
                    x={m.x}
                    col={c}
                    row={r}
                    dead={!!m.dead}
                    dx={held ? drag.x - c - 0.5 : 0}
                    dy={held ? drag.y - r - 0.5 : 0}
                    lx={lx}
                    ly={ly}
                    scared={m.sq === kingSq && !m.dead}
                    mine={canTouch && m.x * handSide > 0}
                  />
                )
              })}
              {helping && (
                <svg className="cv-arrows" viewBox="0 0 8 8" aria-hidden>
                  <defs>
                    <marker id="cv-tip" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="3" markerHeight="3" orient="auto"><path d="M0 0 L10 5 L0 10 Z" /></marker>
                  </defs>
                  {s.guess.map((g) => {
                    const [x, y] = pos(sqOf(g.m)), [u, v] = pos(sqOf(g.m.slice(2)))
                    return <line key={g.seat} x1={x + 0.5} y1={y + 0.5} x2={u + 0.5} y2={v + 0.5} markerEnd="url(#cv-tip)" />
                  })}
                </svg>
              )}
              {promo && (
                <div className="cv-promo" onPointerDown={(e) => e.stopPropagation()}>
                  <b>Phong cấp thành</b>
                  <div>
                    {[5, 4, 3, 2].map((k) => (
                      <button key={k} className="btn" title={NAME[k]} aria-label={NAME[k]} onClick={() => play({ ...promo, promo: k })}>
                        <PieceArt kind={k} white={mySide > 0} />
                      </button>
                    ))}
                  </div>
                  <button className="btn xs ghost" onClick={() => setPromo(null)}>Chọn nước khác</button>
                </div>
              )}
              {over && !hideEnd && (
                <div className="cv-end" onPointerDown={(e) => e.stopPropagation()}>
                  {s.win >= 0
                    ? <span className="cv-end-pic"><PieceArt kind={K} white={s.win === s.white} /></span>
                    : <span className="cv-end-pic two"><PieceArt kind={K} white /><PieceArt kind={K} white={false} /></span>}
                  <h3>{s.win < 0 ? 'Ván cờ hoà' : s.win === mySeat ? 'Bạn thắng!' : `${nameOf(s.win)} thắng!`}</h3>
                  <p>{REASON[s.end as Exclude<CVEnd, ''>]} · {Math.ceil(real.length / 2)} nước</p>
                  {inRoom && nextUp !== undefined && <p>Ván tới: {nameOf(nextUp)} vào thay {nameOf(s.win >= 0 ? other(s, s.win) : s.champ >= 0 ? s.champ : s.white)}</p>}
                  <span className="cv-end-acts">
                    {inRoom && <button className="btn sm primary" onClick={() => onAction({ t: 'next', now: getNow(), away: absent })}>{nextUp !== undefined ? 'Ván tiếp' : 'Đổi màu, đánh tiếp'}</button>}
                    <button className="btn sm" onClick={() => setHideEnd(true)}>Xem lại</button>
                  </span>
                </div>
              )}
            </div>
          </div>
          {bar(-topSide as Side)}
        </div>

        <div className="cv-side">
          {askMe ? (
            <div className="cv-ask" role="alert">
              <b>{nameOf(askMe.seat)} {askMe.what === 'draw' ? 'xin hoà' : 'xin đi lại nước vừa rồi'}.</b>
              <span>
                <button className="btn sm primary" onClick={() => onAction({ t: 'reply', ok: true, now: getNow() })}>Đồng ý</button>
                <button className="btn sm" onClick={() => onAction({ t: 'reply', ok: false, now: getNow() })}>Từ chối</button>
              </span>
            </div>
          ) : (
            <div className={'cv-status' + (myTurn && live ? ' mine' : '') + (s.end ? ' over' : '')} role="status">{status}</div>
          )}
          {mySide !== 0 && !s.end && (
            <>
              {s.ask?.seat === mySeat && <p className="cv-note">Đã gửi lời {s.ask.what === 'draw' ? 'xin hoà' : 'xin đi lại'}, đợi {nameOf(foe)} trả lời…</p>}
              {s.no === mySeat && <p className="cv-note">{nameOf(foe)} không đồng ý. Đi thêm một nước rồi xin lại được.</p>}
              <div className="cv-acts">
                <button className="btn sm" disabled={!!s.ask || s.asked[mySide > 0 ? 0 : 1] === real.length || !canUndo(s, mySeat)} onClick={() => onAction({ t: 'ask', what: 'undo' })}>Đi lại</button>
                <button className="btn sm" disabled={!!s.ask || s.asked[mySide > 0 ? 0 : 1] === real.length} onClick={() => onAction({ t: 'ask', what: 'draw' })}>Xin hoà</button>
                <button className={'btn sm' + (sure ? ' primary' : '')} onClick={() => (sure ? onAction({ t: 'resign' }) : setSure(true))}>{sure ? 'Chắc chưa?' : 'Đầu hàng'}</button>
              </div>
            </>
          )}
          {s.end && hideEnd && inRoom && <button className="btn sm primary" onClick={() => onAction({ t: 'next', now: getNow(), away: absent })}>{nextUp !== undefined ? 'Ván tiếp' : 'Đổi màu, đánh tiếp'}</button>}
          {mySide !== 0 && s.queue.length > 0 && !s.end && (
            <button className="btn sm cv-help" disabled={!canHelp(s, mySeat) || !myTurn} onClick={() => onAction({ t: 'help' })}>
              {helping && myTurn ? `Khán đài đang hiến kế (${s.guess.length})` : `🙋 Hỏi khán đài (còn ${s.help[mySide > 0 ? 0 : 1]} lần)`}
            </button>
          )}
          {canCheer(s, mySeat) && (
            <div className="cv-cheer">
              <b>Bạn cổ vũ ai? <small>Thắng được {PTS.fan} điểm, chọn trong {FAN_UNTIL / 2} nước đầu</small></b>
              <span>
                <button className="btn sm" onClick={() => onAction({ t: 'fan', side: 1 })}>{nameOf(s.white)}</button>
                <button className="btn sm" onClick={() => onAction({ t: 'fan', side: -1 })}>{nameOf(s.black)}</button>
              </span>
            </div>
          )}
          {s.queue.length > 0 && (
            <div className="cv-stand">
              <b>Khán đài{s.guess.length > 0 && <small> · {s.guess.length} người đã đoán</small>}</b>
              {s.queue.map((x, i) => (
                <button key={x} data-seat={x} disabled={!aimAt(x)} onClick={aimAt(x)} className={s.guess.some((g) => g.seat === x) ? 'done' : ''}>
                  <small>{i + 1}</small>
                  <SeatHead seat={x} accent="#F59E2B" size={24} />
                  <span>{nameOf(x)}{x === mySeat && ' (bạn)'}{seats[x]?.bot && ' 🤖'}</span>
                  {s.fans[x] !== 0 && <em>📣 {nameOf(s.fans[x] > 0 ? s.white : s.black)}</em>}
                  <i>{s.pts[x]}đ</i>
                  {spots(x)}
                </button>
              ))}
            </div>
          )}
          {inRoom && aim >= 0 && (
            <div className="cv-tray">
              <b>Ném vào {nameOf(aim)}</b>
              <span>{TOSSES.map((t, k) => <button key={t} onClick={() => onAction({ t: 'toss', k, to: aim, now: getNow() })}>{t}</button>)}</span>
            </div>
          )}
          {inRoom && (
            <div className="cv-emos" aria-label="Thả cảm xúc">
              {EMOTES.map((e, i) => <button key={e} onClick={() => onAction({ t: 'emo', e: i, now: getNow() })}>{e}</button>)}
            </div>
          )}
          {inRoom && aim < 0 && <p className="cv-note">Chạm vào hình hoặc tên một người để ném cà chua, tặng hoa.</p>}
          <div className="cv-log">
            <div className="cv-nav">
              <button className="btn xs" disabled={!upto} onClick={() => setView(0)} aria-label="Về đầu ván">⏮</button>
              <button className="btn xs" disabled={!upto} onClick={() => setView(upto - 1)} aria-label="Lùi một nước">◀</button>
              <button className="btn xs" disabled={live} onClick={() => setView(upto + 1 >= list.length ? null : upto + 1)} aria-label="Tới một nước">▶</button>
              <button className="btn xs" disabled={live} onClick={() => setView(null)} aria-label="Về thế hiện tại">⏭</button>
              <button className="btn xs" onClick={() => setTurned(!turned)}>Xoay bàn</button>
            </div>
            <div className="cv-moves" ref={movesRef}>
              {!sans.length && <p>Các nước đi sẽ hiện ở đây. V, H, X, T, M là Vua, Hậu, Xe, Tượng, Mã.</p>}
              {sans.map((t, i) => (
                <button key={i} className={i + 1 === upto ? 'on' : ''} onClick={() => setView(i + 1 === list.length ? null : i + 1)}>
                  {i % 2 === 0 && <small>{i / 2 + 1}.</small>}
                  {t}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      {s.end && s.win >= 0 && (s.win === mySeat || !mySide) && <Confetti colors={['#FFF4DC', '#E9A23B', '#5B5478', '#E86F6A']} />}
    </div>
  )
}
