import { memo, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import { SeatHead } from '../../look/Head'
import { Confetti } from '../../Confetti'
import { sfx } from '../../sound'
import type { BoardProps } from '../types'
import { END_MS, REACTS, ROW, RUB_HITS, SIDE_COLORS, SIDE_NAMES, canRub, deadline, mover, sideOf, type CRAction, type CRState } from './logic'
import { SIZE, cellName, xOf, yOf } from './rules'
import './caro.css'

const U = 40 // một ô trong hình vẽ
const PAD = 12
const FULL = SIZE * U + PAD * 2
const at = (c: number): [number, number] => [xOf(c) * U + U / 2, yOf(c) * U + U / 2]

/** Nét bút hơi lệch, mỗi ô một kiểu nhưng máy nào cũng thấy như nhau */
const wob = (c: number, k: number) => (((c * 37 + k * 101) % 17) / 16 - 0.5) * 4

/** Quân viết tay, tâm ở gốc */
function Ink({ side, c }: { side: number; c: number }) {
  const w = (k: number) => wob(c, k)
  return side === 0 ? (
    <>
      <path pathLength={1} d={`M${-11 + w(1)} ${-12 + w(2)} Q${w(3)} ${w(4)} ${11 + w(5)} ${12 + w(6)}`} />
      <path pathLength={1} d={`M${11 + w(7)} ${-11 + w(8)} Q${w(9)} ${w(10)} ${-12 + w(11)} ${11 + w(12)}`} />
    </>
  ) : (
    <path pathLength={1} transform={`rotate(${w(1) * 9})`} d={`M${2 + w(2)} -13 C-15 -15 -16 13 0 13 C16 14 16 -13 ${-1 + w(3)} -12.5`} />
  )
}

export const SideMark = ({ side, size = 26 }: { side: number; size?: number }) => (
  <svg className="cr-ink" viewBox="-18 -18 36 36" width={size} height={size} style={{ stroke: SIDE_COLORS[side] }} aria-hidden><Ink side={side} c={7} /></svg>
)

const PAPER = (() => {
  let fine = '', bold = ''
  for (let i = 0; i <= SIZE; i++) bold += `M0 ${i * U}H${SIZE * U}M${i * U} 0V${SIZE * U}`
  for (let i = 0; i < SIZE * 4; i++) if (i % 4) fine += `M0 ${(i * U) / 4}H${SIZE * U}M${(i * U) / 4} 0V${SIZE * U}`
  return { fine, bold }
})()

/** Giấy kẻ và các quân, chỉ vẽ lại khi bàn cờ đổi */
const Sheet = memo(function Sheet({ cells, last }: { cells: string; last: number }) {
  return (
    <>
      <rect x={-PAD} y={-PAD} width={FULL} height={FULL} rx="6" fill="#fffef8" />
      <path d={PAPER.fine} className="cr-fine" />
      <path d={PAPER.bold} className="cr-bold" />
      {last >= 0 && <rect className="cr-last" x={xOf(last) * U + 1} y={yOf(last) * U + 1} width={U - 2} height={U - 2} />}
      {[...cells].map((x, c) => x !== '.' && (
        <g key={c} className={'cr-ink cr-m' + x + (c === last ? ' new' : '')} data-c={c} transform={`translate(${at(c).join(' ')})`} style={{ stroke: SIDE_COLORS[Number(x)] }}>
          <Ink side={Number(x)} c={c} />
        </g>
      ))}
    </>
  )
})

interface Props extends BoardProps<CRState, CRAction> {
  now: number
  getNow: () => number
  absent: number[]
}

export function CaRoBoard({ state: s, seats, mySeat, now, getNow, absent, onAction }: Props) {
  const mySide = sideOf(s, mySeat)
  const who = mover(s)
  const playing = !s.end && !s.over
  const myTurn = playing && who === mySeat
  const helping = playing && !myTurn && mySide === s.cur // đồng đội đang đánh
  const guessing = playing && mySide >= 0 && mySide !== s.cur
  const [aim, setAim] = useState(-1) // ô đang ngắm (chạm lần đầu trên điện thoại, hoặc bàn phím)
  const [hover, setHover] = useState(-1)
  const [rub, setRub] = useState(false)
  const [target, setTarget] = useState(-1)
  const [shout, setShout] = useState<{ text: string; sub: string; big: boolean; id: number } | null>(null)
  const svg = useRef<SVGSVGElement>(null)
  const touch = useRef(false)

  const nameOf = (seat: number) => (seat === mySeat ? 'Bạn' : seats[seat]?.name || `Ghế ${seat + 1}`)
  const mine = s.marks.find((m) => m.seat === mySeat)
  const tips = mySide === s.cur ? s.marks.filter((m) => sideOf(s, m.seat) === mySide) : []

  // sang lượt mới thì bỏ ô đang ngắm
  const turnKey = `${s.round}:${s.turnOf.join()}:${s.end}`
  const [seenTurn, setSeenTurn] = useState(turnKey)
  if (seenTurn !== turnKey) {
    setSeenTurn(turnKey)
    setAim(-1)
    setRub(false)
  }

  // tiếng bút, chữ lớn khi có chuyện
  const heard = useRef(turnKey)
  useEffect(() => {
    if (heard.current === turnKey) return
    heard.current = turnKey
    const say = (text: string, sub: string, big = false) => setShout({ text, sub, big, id: Date.now() })
    const names = (l: number[]) => l.map((x) => (x === mySeat ? 'Bạn' : seats[x]?.name || '')).join(', ')
    if (s.end === 'win') {
      sfx.win()
      say(`${SIDE_NAMES[s.win]} thắng!`, s.last ? `${names([s.last.seat])} chốt hạ` : '', true)
    } else if (s.end) say('Hoà!', 'Kín bàn rồi', true)
    else if (s.last?.k === 'rub') {
      sfx.whoosh()
      say('Tẩy!', `${names([s.last.seat])} xoá ô ${cellName(s.last.c)}`)
    } else if (s.hit.length) {
      sfx.home()
      say('Bắt bài!', `${names(s.hit)} đoán trúng`)
    } else if (mover(s) === mySeat) sfx.turn()
    else sfx.step()
  }, [turnKey, s, mySeat, seats])
  useEffect(() => {
    if (!shout) return
    const t = setTimeout(() => setShout(null), 2200)
    return () => clearTimeout(t)
  }, [shout])

  const free = (c: number) => c >= 0 && s.cells[c] === '.'
  const canHit = (c: number) => (rub ? canRub(s, c) : free(c))
  const strike = (c: number) => {
    if (!canHit(c)) return
    setAim(-1)
    onAction({ t: rub ? 'rub' : 'mv', c, now: getNow() })
  }
  const press = (c: number, sure: boolean) => {
    if (c < 0 || !playing) return
    if (myTurn) {
      if (!canHit(c)) setAim(-1)
      else if (sure || aim === c) strike(c)
      else setAim(c)
    } else if (mySide >= 0 && free(c)) onAction({ t: 'mark', c })
  }
  const cellAt = (e: { clientX: number; clientY: number }) => {
    const r = svg.current!.getBoundingClientRect()
    const x = Math.floor((((e.clientX - r.left) / r.width) * FULL - PAD) / U), y = Math.floor((((e.clientY - r.top) / r.height) * FULL - PAD) / U)
    return x < 0 || y < 0 || x >= SIZE || y >= SIZE ? -1 : y * SIZE + x
  }
  const onKey = (e: KeyboardEvent) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (d) {
      e.preventDefault()
      const from = aim >= 0 ? aim : (s.last?.c ?? (SIZE * SIZE) >> 1)
      const x = xOf(from) + d[0], y = yOf(from) + d[1]
      if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) setAim(y * SIZE + x)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      press(aim, true)
    } else if (e.key === 'Escape') {
      setAim(-1)
      setRub(false)
    }
  }

  const left = Math.max(0, deadline(s) - now)
  const waiting = playing && !s.last && now < s.t0
  const last = s.last
  const lastText = last && playing
    ? last.k === 'rub' ? `${nameOf(last.seat)} vừa tẩy ô ${cellName(last.c)}. ` : last.auto ? `${nameOf(last.seat)} hết giờ, máy đánh giùm. ` : ''
    : ''
  let status: string
  if (s.over) status = `${SIDE_NAMES[s.win]} thắng trận ${s.wins[s.win]}–${s.wins[1 - s.win]}!`
  else if (s.end) status = `${s.end === 'win' ? `${SIDE_NAMES[s.win]} thắng ván ${s.round}` : `Ván ${s.round} hoà`}. Ván kế sau ${Math.ceil(left / 1000)} giây.`
  else if (myTurn) status = rub ? 'Chọn một quân của phe kia để xoá, trừ quân vừa đánh.' : aim >= 0 ? `Đang ngắm ô ${cellName(aim)}. Chạm lần nữa để đánh.` : 'Tới lượt bạn đánh.'
  else if (helping) status = mine ? `Bạn đã chỉ ô ${cellName(mine.c)} cho ${nameOf(who)}.` : `${nameOf(who)} đang đánh. Chạm một ô để chỉ chỗ.`
  else if (guessing) status = mine ? `Bạn đoán ${nameOf(who)} đánh ô ${cellName(mine.c)}.` : `${nameOf(who)} sắp đánh ô nào? Chạm để đoán.`
  else status = `Tới lượt ${nameOf(who)}.`

  const bubbles = (seat: number) =>
    s.react.filter((r) => now - r.at < 2600 && (r.to < 0 ? r.seat : r.to) === seat).map((r) => {
      const word = REACTS[r.k]?.length > 3
      return <span key={r.seat + ':' + r.at} className={'cr-fly' + (r.to >= 0 && !word ? ' toss' : '') + (word ? ' say' : '')} title={nameOf(r.seat)}>{REACTS[r.k]}</span>
    })
  const react = (k: number) => {
    onAction({ t: 'react', k, to: target, now: getNow() })
    setTarget(-1)
  }

  const team = (i: number) => (
    <section className={`cr-team t${i}${playing && s.cur === i ? ' on' : ''}`} style={{ ['--tc' as string]: SIDE_COLORS[i] }} aria-label={SIDE_NAMES[i]}>
      <header>
        <SideMark side={i} />
        <b>{SIDE_NAMES[i]}</b>
        <span className="cr-wins" aria-label={`Thắng ${s.wins[i]} trên ${s.need} ván`}>{Array.from({ length: s.need }, (_, k) => <i key={k} className={k < s.wins[i] ? 'won' : ''} />)}</span>
      </header>
      <div className="cr-people">
        {s.teams[i].map((x) => (
          <button
            key={x}
            className={'cr-man' + (playing && x === who ? ' now' : '') + (absent.includes(x) ? ' gone' : '') + (target === x ? ' aim' : '')}
            disabled={mySide < 0 || x === mySeat}
            onClick={() => setTarget(target === x ? -1 : x)}
            title={x === mySeat ? undefined : `Ném đồ vào ${nameOf(x)}`}
          >
            <SeatHead seat={x} accent={SIDE_COLORS[i]} size={26} none={<span className="cr-dot" />} />
            <span>{nameOf(x)}</span>
            {s.eyes[x] > 0 && <small title="Số lần đoán trúng">🔮{s.eyes[x]}</small>}
            {bubbles(x)}
            {s.hit.includes(x) && playing && <span key={turnKey} className="cr-plus">🔮+1</span>}
          </button>
        ))}
      </div>
      {s.rub && (
        <div className="cr-luck" title={`Đoán trúng ${RUB_HITS} lần thì được cục tẩy`}>
          {s.rubs[i] ? <b>🧽 Có cục tẩy</b> : <>{Array.from({ length: RUB_HITS }, (_, k) => <i key={k} className={k < s.luck[i] ? 'got' : ''} />)}<span>đoán trúng</span></>}
        </div>
      )}
    </section>
  )

  const ghost = myTurn && !rub ? (aim >= 0 ? aim : hover) : -1
  const cursor = aim >= 0 ? aim : hover
  const box = (c: number, cls: string, key?: string) => <rect key={key} className={cls} x={xOf(c) * U + 2} y={yOf(c) * U + 2} width={U - 4} height={U - 4} rx="7" />
  const span = s.end === 'win' && s.line.length > 1 ? [at(s.line[0]), at(s.line[s.line.length - 1])] : null

  return (
    <div className="cr-wrap">
      <div className="cr-main">
        <div className="cr-top">
          {team(0)}
          {team(1)}
        </div>
        <div className={'cr-status' + (myTurn ? ' mine' : '') + (s.end ? ' over' : '')}>
          <p role="status">{lastText}{status}</p>
          {playing && <span className={'cr-clock' + (left < 6000 ? ' low' : '')} role="timer">{waiting ? 'Chuẩn bị' : Math.ceil(left / 1000)}</span>}
          {s.end && !s.over && mySide >= 0 && left < END_MS - 1500 && <button className="btn sm primary" onClick={() => onAction({ t: 'next', now: getNow() })}>Ván kế</button>}
          <i className="cr-time" style={{ transform: `scaleX(${playing ? Math.min(1, left / s.limit) : 0})` }} />
        </div>
        <div className="cr-stage">
          <svg
            ref={svg}
            className={'cr-svg' + (myTurn ? ' live' : guessing || helping ? ' ask' : '')}
            viewBox={`${-PAD} ${-PAD} ${FULL} ${FULL}`}
            tabIndex={0}
            role="group"
            aria-label="Bàn cờ ca rô. Dùng phím mũi tên để chọn ô, Enter để đánh."
            onKeyDown={onKey}
            onPointerDown={(e: PointerEvent) => { touch.current = e.pointerType !== 'mouse' }}
            onPointerMove={(e: PointerEvent) => { if (e.pointerType === 'mouse') setHover(playing && mySide >= 0 ? cellAt(e) : -1) }}
            onPointerLeave={() => setHover(-1)}
            onClick={(e: MouseEvent) => press(cellAt(e), !touch.current)}
          >
            <Sheet cells={s.cells} last={s.last && s.last.k === 'mv' ? s.last.c : -1} />
            {s.last?.k === 'rub' && <g key={'r' + s.last.c + turnKey} className="cr-crumbs" transform={`translate(${at(s.last.c).join(' ')})`}><text>🧽</text></g>}
            {ghost >= 0 && free(ghost) && (
              <g className="cr-ink cr-ghost" transform={`translate(${at(ghost).join(' ')})`} style={{ stroke: SIDE_COLORS[mySide] }}><Ink side={mySide} c={ghost} /></g>
            )}
            {cursor >= 0 && playing && mySide >= 0 && (myTurn ? canHit(cursor) : free(cursor)) && box(cursor, 'cr-cursor' + (rub ? ' rub' : '') + (myTurn ? '' : ' soft'))}
            {aim >= 0 && myTurn && !rub && (
              <path className="cr-cross" d={`M0 ${at(aim)[1]}H${at(aim)[0] - 20}M${at(aim)[0] + 20} ${at(aim)[1]}H${SIZE * U}M${at(aim)[0]} 0V${at(aim)[1] - 20}M${at(aim)[0]} ${at(aim)[1] + 20}V${SIZE * U}`} />
            )}
            {tips.map((m) => {
              const [x, y] = at(m.c)
              const low = y < 60
              return (
                <g key={m.seat} className="cr-tip">
                  {box(m.c, 'cr-tipbox')}
                  <g transform={`translate(${Math.min(SIZE * U - 46, Math.max(46, x))} ${y + (low ? 34 : -34)})`}>
                    <rect x="-46" y="-12" width="92" height="24" rx="12" /><text y="5">{nameOf(m.seat).slice(0, 11)}</text>
                  </g>
                </g>
              )
            })}
            {guessing && mine && <g className="cr-guess">{box(mine.c, '')}<text x={at(mine.c)[0]} y={at(mine.c)[1] + 8}>🔮</text></g>}
            {span && <path className="cr-win" pathLength={1} d={`M${span[0].join(' ')}L${span[1].join(' ')}`} style={{ stroke: SIDE_COLORS[s.win] }} />}
          </svg>
          {shout && <div key={shout.id} className={'cr-shout' + (shout.big ? ' big' : '')} aria-hidden><b style={{ color: shout.big && s.win >= 0 ? SIDE_COLORS[s.win] : undefined }}>{shout.text}</b>{shout.sub && <span>{shout.sub}</span>}</div>}
          {s.over && (mySide < 0 || mySide === s.win) && <Confetti />}
        </div>
        {myTurn && (aim >= 0 || (s.rub && s.rubs[mySide] > 0)) && (
          <div className="cr-acts">
            {s.rub && s.rubs[mySide] > 0 && <button className={'btn' + (rub ? ' on' : '')} aria-pressed={rub} onClick={() => { setRub(!rub); setAim(-1) }}>{rub ? 'Thôi, để đánh' : '🧽 Dùng cục tẩy'}</button>}
            {aim >= 0 && canHit(aim) && <button className="btn primary" onClick={() => strike(aim)}>{rub ? 'Xoá' : 'Đánh'} ô {cellName(aim)}</button>}
          </div>
        )}
        {mySide >= 0 && (
          <div className="cr-reacts" role="group" aria-label={target < 0 ? 'Thả cảm xúc' : `Gửi tới ${nameOf(target)}`}>
            <small>{target < 0 ? 'Chạm tên ai đó để ném vào họ' : `Ném vào ${nameOf(target)}:`}</small>
            {REACTS.map((x, k) => <button key={x} className={x.length > 3 ? 'say' : ''} onClick={() => react(k)}>{x}</button>)}
          </div>
        )}
        <p className="cr-foot">{ROW} quân thẳng hàng là thắng{s.block ? ', bị chặn hai đầu thì không tính' : ''}. Thắng {s.need} ván là thắng trận.</p>
      </div>
    </div>
  )
}
