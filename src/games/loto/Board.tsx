import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { SeatHead } from '../../look/Head'
import { Confetti } from '../../Confetti'
import { sfx } from '../../sound'
import { getItem, setItem } from '../../storage'
import { SEAT_COLORS } from '../baucua/look'
import type { BoardProps } from '../types'
import {
  FINE, PRICE, REACTS, SPLAT_MS, TABLE, TOMATO, cellsOf, deadline, fullRow, heard, minGap, phaseMs, result, sheetsOf, shown, waits,
  type LTAction, type LTState,
} from './logic'
import { N, TOP, rowNums, sheet } from './sheet'
import { hush, say } from './voice'
import { readNumber, verseOf } from './verses'
import './loto.css'

/** Màu giấy của các tờ, như xấp lô tô ngoài chợ */
const PAPERS = ['#E2483D', '#2F8FCB', '#2C9A58', '#D98A14', '#8A5CD1', '#D65A9C', '#1F9E89', '#9A6A3A']
const paper = (i: number) => ({ '--pc': PAPERS[i % PAPERS.length] }) as CSSProperties
const STORE = 'ccn_loto'

/** Dấu đã đánh của ván này, nhớ trên máy để lỡ tải lại trang vẫn còn */
function loadMarks(key: string): string[] {
  try {
    const x = JSON.parse(getItem(STORE) || 'null')
    return x?.key === key && Array.isArray(x.marks) ? x.marks : []
  } catch {
    return []
  }
}

/** Tờ thu nhỏ trên chiếu, chỉ vẽ một lần */
const Mini = memo(function Mini({ seed }: { seed: number }) {
  return (
    <svg viewBox="0 0 90 94" aria-hidden>
      {sheet(seed).map((n, c) => {
        const x = (c % N) * 10, r = Math.floor(c / N), y = r * 10 + Math.floor(r / 3) * 2
        return n ? <text key={c} x={x + 5} y={y + 7.3}>{n}</text> : <rect key={c} x={x + 0.4} y={y + 0.4} width="9.2" height="9.2" />
      })}
    </svg>
  )
})

interface SheetProps {
  cells: number[]
  i: number
  /** kiểu của từng ô: '' | 'on' (đã đánh) | 'win' | 'lost' (kêu rồi mà sót) | 'bad' (đánh nhầm) */
  look: (cell: number, n: number) => string
  onCell?: (cell: number, n: number) => void
  winRow?: number
}
function Sheet({ cells, i, look, onCell, winRow = -1 }: SheetProps) {
  return (
    <div className="lt-sheet" style={paper(i)}>
      <header>Lô Tô <b>{i + 1}</b></header>
      {[0, 1, 2].map((b) => (
        <div className="lt-block" key={b}>
          {cells.slice(b * 27, b * 27 + 27).map((n, k) => {
            const c = b * 27 + k
            const win = Math.floor(c / N) === winRow ? ' win' : ''
            if (!n) return <i key={c} className={win} />
            const cls = look(c, n)
            return onCell ? (
              <button key={c} type="button" className={cls + win} aria-pressed={cls.includes('on')} onClick={() => onCell(c, n)}><span>{n}</span></button>
            ) : (
              <b key={c} className={cls + win}><span>{n}</span></b>
            )
          })}
        </div>
      ))}
    </div>
  )
}

/** Lồng cầu: vài trái cầu màu xoay trong lồng, quay nhanh lúc đang bốc */
function Cage({ busy }: { busy: boolean }) {
  return (
    <svg className={'lt-cage' + (busy ? ' busy' : '')} viewBox="0 0 120 120" aria-hidden>
      <path d="M22 114 L38 82 M98 114 L82 82 M12 115 H108" stroke="#7a4a22" strokeWidth="7" strokeLinecap="round" fill="none" />
      <circle cx="60" cy="54" r="46" fill="#fff6dc" stroke="#b8832a" strokeWidth="4" />
      <g className="lt-balls">
        {PAPERS.map((c, k) => {
          const a = (k / PAPERS.length) * Math.PI * 2, r = k % 2 ? 30 : 15
          return <circle key={c} cx={60 + Math.cos(a) * r} cy={56 + Math.sin(a) * r} r="10" fill={c} stroke="#3a2412" strokeWidth="2" />
        })}
      </g>
      <g className="lt-wires" fill="none" stroke="#b8832a" strokeWidth="2.4">
        <ellipse cx="60" cy="54" rx="16" ry="46" /><ellipse cx="60" cy="54" rx="34" ry="46" /><path d="M14 54H106M20 32H100M20 76H100" />
      </g>
      <path d="M106 54h9v-13" stroke="#7a4a22" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  )
}

interface Props extends BoardProps<LTState, LTAction> {
  now: number
  getNow: () => number
  absent: number[]
}

export function LoToBoard({ state: s, seats, mySeat, now, getNow, absent, onAction }: Props) {
  const me = s.players.includes(mySeat) ? mySeat : -1
  const mine = useMemo(() => sheetsOf(s, me), [s, me])
  const said = useMemo(() => new Set(heard(s, now)), [s, now])
  const saidList = [...said]
  const open = shown(s, now)
  const last = s.called[s.called.length - 1] ?? 0
  const nameOf = (seat: number) => (seat === mySeat ? 'Bạn' : seats[seat]?.name || `Ghế ${seat + 1}`)
  const names = (l: number[]) => l.map(nameOf).join(', ')

  // ---- dấu đánh trên tờ
  const key = `${s.id}:${s.round}:${mySeat}`
  const [book, setBook] = useState(() => ({ key, marks: loadMarks(key) }))
  if (book.key !== key) setBook({ key, marks: loadMarks(key) })
  const marks = useMemo(() => new Set(book.marks), [book])
  const marked = (i: number, c: number) => (s.hand ? marks.has(`${i}.${c}`) : said.has(cellsOf(s, i)[c]))
  const toggle = (i: number, c: number) => {
    if (!s.hand || (s.phase !== 'play' && s.phase !== 'check')) return
    const id = `${i}.${c}`
    const next = marks.has(id) ? book.marks.filter((x) => x !== id) : [...book.marks, id]
    if (!marks.has(id)) sfx.plop()
    setBook({ key, marks: next })
    setItem(STORE, JSON.stringify({ key, marks: next }))
  }
  /** Các hàng mình đã đánh kín. Có hàng đúng thì hô hàng đó, còn lại là đánh nhầm */
  const full = mine.flatMap((i) => Array.from({ length: N }, (_, row) => ({ i, row }))).filter(({ i, row }) =>
    cellsOf(s, i).slice(row * N, row * N + N).every((n, x) => !n || marked(i, row * N + x)))
  const claim = full.find(({ i, row }) => rowNums(cellsOf(s, i), row).every((n) => said.has(n))) ?? full[0]

  // ---- tiếng và chữ lớn
  const [shout, setShout] = useState<{ text: string; sub: string; bad?: boolean; id: number } | null>(null)
  const ballKey = `${s.round}:${s.called.length}`
  const heardKey = useRef(open ? ballKey : '')
  const drawnKey = useRef(ballKey)
  const slow = s.pace === 'slow'
  useEffect(() => {
    if (s.phase !== 'play' || !last) return
    if (drawnKey.current !== ballKey) {
      drawnKey.current = ballKey
      sfx.roll()
      if (slow) say(verseOf(last, s.round).join(', '), 1.15)
    }
    if (open && heardKey.current !== ballKey) {
      heardKey.current = ballKey
      sfx.home()
      say(readNumber(last), 1)
    }
  }, [ballKey, open, last, slow, s.phase, s.round])
  useEffect(() => hush, [])
  const phaseKey = `${s.round}:${s.phase}:${s.kinh.length}`
  const seenPhase = useRef(phaseKey)
  useEffect(() => {
    if (seenPhase.current === phaseKey) return
    seenPhase.current = phaseKey
    if (s.phase === 'check') {
      const k = s.kinh[s.kinh.length - 1]
      const who = k.seat === mySeat ? 'Bạn' : seats[k.seat]?.name || ''
      hush()
      sfx.win()
      say(s.kinh.length > 1 ? 'Kinh trùng!' : 'Kinh!', 1)
      setShout({ text: s.kinh.length > 1 ? 'KINH TRÙNG!' : 'KINH!', sub: who, id: Date.now() })
    } else if (s.phase === 'pick') sfx.turn()
  }, [phaseKey, s.phase, s.kinh, seats, mySeat])
  const foulAt = Math.max(0, ...s.foul.map((f) => f.at))
  const seenFoul = useRef(foulAt)
  useEffect(() => {
    if (foulAt <= seenFoul.current) return
    seenFoul.current = foulAt
    const f = s.foul.find((x) => x.at === foulAt)!
    sfx.kick()
    setShout({ text: 'Kinh hụt!', sub: `${f.seat === mySeat ? 'Bạn' : seats[f.seat]?.name || ''} góp ${FINE} xu vào hũ`, bad: true, id: foulAt })
  }, [foulAt, s.foul, seats, mySeat])
  useEffect(() => {
    if (!shout) return
    const t = setTimeout(() => setShout(null), 2400)
    return () => clearTimeout(t)
  }, [shout])

  // ---- cà chua dính tờ của mình
  const hit = s.react.filter((r) => r.k === TOMATO && r.to === mySeat && now - r.at < SPLAT_MS && now - r.at > 350)
  const [wiped, setWiped] = useState<Record<string, number>>({})
  const splats = hit.map((r) => ({ id: `${r.seat}:${r.at}`, r })).filter(({ id }) => (wiped[id] || 0) < 3)
  const hitAt = Math.max(0, ...hit.map((r) => r.at))
  useEffect(() => {
    if (hitAt) sfx.splash()
  }, [hitAt])

  const [target, setTarget] = useState(-1)
  const [note, setNote] = useState('')
  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(''), 2500)
    return () => clearTimeout(t)
  }, [note])
  const react = (k: number) => {
    if (k === TOMATO && target < 0) return setNote('Chạm tên người muốn ném trước đã.')
    if (k === TOMATO && !s.ammo[me]) return setNote('Hết cà chua rồi, ván sau được 3 trái mới.')
    onAction({ t: 'react', k, to: target, now: getNow() })
  }

  const left = Math.max(0, deadline(s) - now)
  const wins = s.kinh.map((k) => k.seat)
  const playing = s.phase === 'play' || s.phase === 'check'
  const done = s.phase === 'show' || s.phase === 'over'
  const calling = me >= 0 && s.caller === me && s.phase === 'play' && s.called.length < TOP
  const canDraw = calling && now >= s.t0 + (s.called.length ? minGap(s) : 1500)
  const forgot = done ? s.players.filter((p) => !wins.includes(p) && fullRow(s, p, s.called)) : []
  const ranks = s.phase === 'over' ? result(s)! : null
  const champ = ranks ? ranks.filter((p) => s.bal[p] === s.bal[ranks[0]]) : []

  let status: string
  if (s.phase === 'pick') status = me < 0 ? 'Cả bàn đang chọn tờ.' : s.ready[me] ? 'Đợi mọi người chọn xong.' : mine.length ? `Đã lấy ${mine.length} tờ, hết ${mine.length * PRICE} xu.` : `Chọn ${s.max > 1 ? '1 hoặc 2 tờ' : '1 tờ'}, mỗi tờ ${PRICE} xu.`
  else if (s.phase === 'check') status = wins.includes(me) ? 'Đợi xem có ai Kinh trùng không.' : `${names(wins)} hô Kinh. Bạn cũng kín hàng thì hô ngay!`
  else if (s.phase === 'show') status = wins.length ? `${names(wins)} Kinh, ${wins.length > 1 ? 'mỗi người ' : ''}được ${s.gain} xu.` : `Không ai hô Kinh. Hũ ${s.pot} xu để dành ván sau.`
  else if (s.phase === 'over') status = `${names(champ)} nhiều xu nhất!`
  else if (!s.called.length) status = s.caller < 0 ? 'Sắp kêu số đầu tiên.' : `${nameOf(s.caller)} cầm lồng cầu ván này.`
  else if (s.called.length >= TOP) status = 'Kêu hết 90 số rồi, ai kín hàng thì hô mau!'
  else status = `Đã kêu ${s.called.length} số.`

  const verse = last ? verseOf(last, s.round) : null
  const recent = saidList.slice(-6, open && playing ? -1 : undefined).reverse()

  const bubbles = (seat: number) =>
    s.react.filter((r) => now - r.at < 2600 && (r.to < 0 ? r.seat : r.to) === seat).map((r) => {
      const word = REACTS[r.k]?.length > 3
      return <span key={r.seat + ':' + r.at} className={'lt-fly' + (r.to >= 0 && !word ? ' toss' : '') + (word ? ' say' : '')} title={nameOf(r.seat)}>{REACTS[r.k]}</span>
    })

  return (
    <div className="lt-wrap">
      <ul className="lt-people">
        {s.players.map((p) => {
          const near = playing ? waits(s, p, saidList).length : 0
          return (
            <li key={p}>
              <button
                type="button"
                style={{ '--c': SEAT_COLORS[p % 8] } as CSSProperties}
                className={'lt-man' + (p === mySeat ? ' me' : '') + (wins.includes(p) && s.phase !== 'pick' ? ' won' : '') + (absent.includes(p) ? ' gone' : '') + (target === p ? ' aim' : '') + (near && p !== mySeat ? ' near' : '')}
                disabled={me < 0 || p === mySeat}
                onClick={() => setTarget(target === p ? -1 : p)}
                title={p === mySeat ? undefined : `Nhắm vào ${nameOf(p)}`}
              >
                <SeatHead seat={p} accent={SEAT_COLORS[p % 8]} size={30} none={<i className="lt-dot" />} />
                <span className="lt-name">{nameOf(p)}</span>
                <small>
                  {s.caller === p && s.phase !== 'over' && '📣 '}
                  {s.phase === 'pick' ? (s.ready[p] ? 'xong' : `${sheetsOf(s, p).length} tờ`) : near && p !== mySeat ? `chờ ${near} số` : `${s.bal[p]} xu`}
                </small>
              </button>
              {bubbles(p)}
            </li>
          )
        })}
      </ul>

      <section className={'lt-stage ' + s.phase}>
        <Cage busy={s.phase === 'play' && !!last && !open} />
        <div className="lt-call">
          {s.phase === 'play' && verse ? (
            <p className="lt-verse" key={ballKey}><span>{verse[0]}</span><span>{verse[1]}</span></p>
          ) : (
            <p className="lt-big">{s.phase === 'pick' ? `Ván ${s.round}/${s.rounds}: chọn tờ` : s.phase === 'over' ? 'Hết trận' : wins.length ? 'Kinh rồi!' : s.phase === 'show' ? 'Hết số' : 'Chuẩn bị'}</p>
          )}
          <p role="status">{status}</p>
          {recent.length > 0 && playing && <div className="lt-recent" aria-label="Các số vừa kêu">{recent.map((n) => <b key={n}>{n}</b>)}</div>}
        </div>
        {last > 0 && (s.phase === 'play' || s.phase === 'check') && (
          <div key={ballKey + open} className={'lt-ball' + (open ? '' : ' hid')} style={paper(last)}><b aria-live="assertive">{open ? last : '?'}</b></div>
        )}
        <div className="lt-pot" title="Hũ xu của ván"><span aria-hidden>🏺</span> {s.phase === 'pick' ? s.pot + s.own.filter((o) => o >= 0).length * PRICE : s.pot} xu</div>
        {s.phase !== 'over' && <i className="lt-time" style={{ transform: `scaleX(${Math.min(1, left / phaseMs(s))})` }} />}
        {shout && <div key={shout.id} className={'lt-shout' + (shout.bad ? ' bad' : '')} aria-hidden><b>{shout.text}</b><span>{shout.sub}</span></div>}
      </section>

      {s.phase === 'pick' && (
        <>
          <div className="lt-table">
            {Array.from({ length: TABLE }, (_, i) => {
              const o = s.own[i]
              const no = me < 0 || !!s.ready[me] || (o !== me && (o >= 0 || mine.length >= s.max))
              return (
                <button key={i} type="button" className={'lt-mini' + (o === me && me >= 0 ? ' mine' : o >= 0 ? ' taken' : '')} style={paper(i)} disabled={no} aria-label={`Tờ ${i + 1}${o >= 0 ? `, ${nameOf(o)} đã lấy` : ''}`} onClick={() => onAction({ t: 'take', i, now: getNow() })}>
                  <Mini seed={s.deck + i} />
                  {o >= 0 && <span style={{ background: SEAT_COLORS[o % 8] }}>{nameOf(o)}</span>}
                </button>
              )
            })}
          </div>
          {me >= 0 && !s.ready[me] && <button className="btn primary big lt-go" disabled={!mine.length} onClick={() => onAction({ t: 'ready', now: getNow() })}>{mine.length ? `Lấy ${mine.length} tờ này` : 'Chạm vào tờ bạn thích'}</button>}
        </>
      )}

      {done && s.kinh.length > 0 && s.phase === 'show' && (
        <div className="lt-wins">
          {s.kinh.map((k) => (
            <figure key={k.seat}>
              <figcaption>{nameOf(k.seat)} Kinh hàng <b>{rowNums(cellsOf(s, k.i), k.row).join(' · ')}</b></figcaption>
            </figure>
          ))}
        </div>
      )}
      {done && s.phase === 'show' && (
        <ul className="lt-near">
          {forgot.map((p) => <li key={'f' + p}>😂 {nameOf(p)} cũng kín hàng mà quên hô!</li>)}
          {s.players.filter((p) => !wins.includes(p) && !forgot.includes(p)).map((p) => {
            const w = waits(s, p, s.called)
            return w.length > 0 && <li key={p}>{nameOf(p)} chỉ còn chờ <b>{w.slice(0, 4).join(', ')}</b></li>
          })}
        </ul>
      )}
      {s.phase === 'over' && ranks && (
        <ol className="lt-ranks">
          {ranks.map((p) => <li key={p} className={champ.includes(p) ? 'top' : ''}><SeatHead seat={p} accent={SEAT_COLORS[p % 8]} size={34} /><b>{nameOf(p)}</b><span>{s.wins[p]} lần Kinh</span><strong>{s.bal[p]} xu</strong></li>)}
        </ol>
      )}

      {s.phase !== 'pick' && s.phase !== 'over' && mine.length > 0 && (
        <div className={'lt-mine n' + mine.length}>
          {mine.map((i) => {
            const cells = cellsOf(s, i)
            const won = s.kinh.find((k) => k.seat === me && k.i === i)
            return (
              <Sheet
                key={i} i={i} cells={cells} winRow={won?.row}
                onCell={playing && s.hand ? (c) => toggle(i, c) : undefined}
                look={(c, n) => {
                  const on = marked(i, c), out = said.has(n)
                  const foul = s.foul.find((f) => f.seat === me && f.i === i && f.row === Math.floor(c / N) && now - f.at < 4000)
                  return (on ? 'on' : '') + (on && !out && (done || foul) ? ' bad' : '') + (!on && out && (done || foul) ? ' lost' : '')
                }}
              />
            )
          })}
          {splats.map(({ id, r }) => {
            const a = r.at % 97, b = (r.at >> 3) % 89
            return (
              <button key={id} type="button" className="lt-splat" style={{ left: `${6 + (a / 97) * 42}%`, top: `${14 + (b / 89) * 42}%`, opacity: 1 - (wiped[id] || 0) * 0.28 }} aria-label="Lau cà chua" onClick={() => { sfx.whoosh(); setWiped({ ...wiped, [id]: (wiped[id] || 0) + 1 }) }}>
                <svg viewBox="0 0 100 100" aria-hidden><path d="M50 4c9 0 8 14 17 15s14-9 20-2-6 13-3 21 14 8 14 16-14 7-17 15 8 15 0 21-13-6-21-3-8 11-16 9-5-12-13-15-16 6-20-2 8-12 5-20S2 49 3 41s14-5 18-12-4-16 3-20 12 6 18 3 2-8 8-8z" fill="#D8352A" stroke="#8f1d16" strokeWidth="3" /><path d="M38 34q8-8 18-3M60 60q6 3 10-3M34 58q5 8 14 7" stroke="#ff9a7a" strokeWidth="5" strokeLinecap="round" fill="none" /></svg>
                <span>{nameOf(r.seat)} ném! Chạm để lau</span>
              </button>
            )
          })}
        </div>
      )}

      {me >= 0 && playing && (
        <div className="lt-acts">
          {calling && <button className="btn lt-draw" disabled={!canDraw} onClick={() => onAction({ t: 'draw', now: getNow() })}>📣 Bốc số</button>}
          <button className={'btn lt-kinh' + (claim ? ' hot' : '')} disabled={!claim || wins.includes(me)} onClick={() => claim && onAction({ t: 'kinh', ...claim, now: getNow() })}>{wins.includes(me) ? 'Đã Kinh!' : 'KINH!'}</button>
        </div>
      )}
      {me >= 0 && s.phase === 'show' && left < phaseMs(s) - 3200 && <button className="btn primary big lt-go" onClick={() => onAction({ t: 'next', now: getNow() })}>{s.round < s.rounds ? 'Ván kế' : 'Xem kết quả'} ({Math.ceil(left / 1000)})</button>}

      {me >= 0 && s.phase !== 'pick' && (
        <div className="lt-reacts" role="group" aria-label={target < 0 ? 'Thả cảm xúc' : `Gửi tới ${nameOf(target)}`}>
          <small>{note || (target < 0 ? 'Chạm tên ai đó để nhắm vào họ' : `Nhắm vào ${nameOf(target)}:`)}</small>
          {REACTS.map((x, k) => (
            <button key={x} type="button" className={(x.length > 3 ? 'say' : '') + (k === TOMATO && !s.ammo[me] ? ' out' : '')} onClick={() => react(k)}>{x}{k === TOMATO && <sup>{s.ammo[me]}</sup>}</button>
          ))}
        </div>
      )}

      {playing && s.called.length > 0 && (
        <details className="lt-all">
          <summary>Các số đã kêu ({said.size})</summary>
          <div>{Array.from({ length: TOP }, (_, k) => k + 1).map((n) => <b key={n} className={said.has(n) ? 'on' : ''}>{n}</b>)}</div>
        </details>
      )}
      {(s.phase === 'over' ? me < 0 || champ.includes(me) : s.phase === 'show' && wins.includes(me)) && <Confetti />}
      <p className="lt-foot">Kín 5 số một hàng ngang thì hô Kinh. Xu ảo để chơi vui, không dùng tiền thật.</p>
    </div>
  )
}
