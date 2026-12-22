import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Confetti } from '../../Confetti'
import { isMuted, setMuted, sfx } from '../../sound'
import { getItem, setItem } from '../../storage'
import type { BoardProps } from '../types'
import { Field, unitsOf } from './Field'
import { Piece, type Look } from './Piece'
import { boardsOf, canAskDraw, canUndo, deadline, perMoveMs, plies, repetition, sideOfSeat, type CTAction, type CTState, type Why } from './logic'
import { PIECE_NAMES, inCheck, kindOf, moveName, other, sideOf, unpackMoves, type Move, type Side } from './rules'
import './cotuong.css'

const LOOK_KEY = 'ct_look'
const SIDE_NAMES = ['Đỏ', 'Đen']
const CONFETTI = ['#E2483D', '#FFD54A', '#3EA65B', '#ffffff', '#F39A2B']

const clockText = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function whyText(why: Why, winner: string, loser: string): string {
  switch (why) {
    case 'mate': return `${loser} bị chiếu hết.`
    case 'stuck': return `${loser} hết nước đi.`
    case 'resign': return `${loser} xin thua.`
    case 'time': return `${loser} hết giờ.`
    case 'perpetual': return `${loser} chiếu lặp lại 3 lần, theo luật là thua.`
    case 'agree': return 'Hai bên đồng ý hoà.'
    case 'repeat': return 'Thế cờ lặp lại 3 lần.'
    case 'quiet': return '60 nước liền mỗi bên không ai ăn quân.'
    case 'bare': return 'Hai bên không còn quân nào qua sông để tấn công.'
    default: return winner
  }
}

export function CoTuongBoard({
  state: s, seats, mySeat, now, getNow, absent, onAction,
}: BoardProps<CTState, CTAction> & { now: number; getNow(): number; absent: number[] }) {
  const me = sideOfSeat(s, mySeat)
  const view: Side = me === 1 ? 1 : 0
  const [look, setLook] = useState<Look>(() => (getItem(LOOK_KEY) === 'hinh' ? 'hinh' : 'han'))
  const [mute, setMute] = useState(isMuted())
  const [hint, setHint] = useState<{ text: string; id: number } | null>(null)
  const [shout, setShout] = useState<{ text: string; id: number } | null>(null)
  const [sure, setSure] = useState(false)
  const [back, setBack] = useState<number | null>(null) // đang xem lại nước thứ mấy

  const all = useMemo(() => unpackMoves(s.moves), [s.moves])
  const boards = useMemo(() => boardsOf(s.moves), [s.moves])
  const names = useMemo(() => all.map((m, i) => moveName(boards[i], m)), [all, boards])
  const at = s.over && back !== null ? Math.min(back, all.length) : all.length
  const moves = useMemo(() => all.slice(0, at), [all, at])
  const board = boards[at]
  const live = at === all.length

  const nameOf = (x: Side) => seats[s.players[x]]?.name || SIDE_NAMES[x]
  const isBot = (x: Side) => s.bots.includes(s.players[x])
  const myTurn = !s.over && me === s.cur
  const check = !s.over && inCheck(board, s.cur)
  const rep = useMemo(() => (s.over ? null : repetition(boards, s.cur)), [s.over, s.cur, boards])

  // tiếng động và chữ "Chiếu!" khi có nước mới
  const seen = useRef(s.moves)
  useEffect(() => {
    const was = seen.current
    seen.current = s.moves
    if (s.moves.length !== was.length + 4 || !s.moves.startsWith(was)) return
    const m = all[all.length - 1]
    const ate = boards[all.length - 1][m.to]
    if (ate) sfx.kick()
    else sfx.plop()
    if (s.why === 'mate') setShout({ text: 'Chiếu hết!', id: all.length })
    else if (inCheck(boards[all.length], (all.length % 2) as Side)) {
      setShout({ text: 'Chiếu!', id: all.length })
      sfx.clank(0.5)
    }
  }, [s.moves, s.why, all, boards])
  const wasOver = useRef(s.over)
  useEffect(() => {
    if (s.over && !wasOver.current && (s.winner === me || (me < 0 && s.winner >= 0))) sfx.win()
    wasOver.current = s.over
  }, [s.over, s.winner, me])
  useEffect(() => {
    if (!shout) return
    const t = setTimeout(() => setShout(null), 1300)
    return () => clearTimeout(t)
  }, [shout])
  useEffect(() => {
    if (!hint) return
    const t = setTimeout(() => setHint(null), 2600)
    return () => clearTimeout(t)
  }, [hint])
  useEffect(() => {
    if (!sure) return
    const t = setTimeout(() => setSure(false), 3000)
    return () => clearTimeout(t)
  }, [sure])

  // biên bản luôn cuộn tới nước đang xem
  const log = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const box = log.current
    const el = box?.querySelector<HTMLElement>('.on')
    if (!box) return
    if (!el) box.scrollTo({ top: 0, left: 0 })
    else box.scrollTo({ top: el.offsetTop - box.clientHeight / 2, left: el.offsetLeft - box.clientWidth / 2 })
  }, [at])

  const act = useRef(onAction)
  useEffect(() => {
    act.current = onAction
  })
  const onMove = useCallback((m: Move) => act.current({ t: 'move', from: m.from, to: m.to, ply: all.length, now: getNow() }), [all.length, getNow])
  const onHint = useCallback((text: string) => setHint({ text, id: Date.now() }), [])

  const units = useMemo(() => unitsOf(moves), [moves])
  const player = (x: Side) => {
    const running = !s.over && s.cur === x
    const left = s.clocks[x] - (running ? Math.max(0, now - s.t0) : 0)
    const cap = running && s.minutes ? deadline(s) - now : Infinity
    const lost = units.filter((u) => u.dead && sideOf(u.p) !== x).sort((a, b) => kindOf(a.p) - kindOf(b.p))
    const piles = [5, 6, 4, 3, 2, 7].map((k) => ({ k, n: lost.filter((u) => kindOf(u.p) === k).length })).filter((q) => q.n)
    const gone = absent.includes(s.players[x]) && !isBot(x)
    return (
      <div className={`ct-player ct-p${x}${running ? ' on' : ''}`} data-side={x}>
        <span className="ct-stone" aria-hidden><svg viewBox="-30 -30 60 62"><Piece p={x ? 9 : 1} look={look} /></svg></span>
        <span className="ct-who">
          <b>{nameOf(x)}{x === me && <i> (bạn)</i>}</b>
          <small>{gone ? (s.minutes ? 'Mất kết nối, đồng hồ vẫn chạy' : 'Mất kết nối, đang đợi quay lại') : running ? (isBot(x) ? 'Đang nghĩ…' : 'Đang tới lượt') : `Quân ${SIDE_NAMES[x]}`}</small>
        </span>
        <span className="ct-loot" aria-label="Quân đã ăn">
          {piles.map(({ k, n }) => (
            <span key={k} title={`${PIECE_NAMES[k]} × ${n}`}>
              <svg viewBox="-28 -28 56 59"><Piece p={k + (x ? 0 : 8)} look={look} /></svg>
              {n > 1 && <em>{n}</em>}
            </span>
          ))}
        </span>
        {s.minutes > 0 && (
          <span className={'ct-clock' + (running && Math.min(left, cap) < 20_000 ? ' low' : '')}>
            {clockText(left)}
            {running && cap < 30_000 && cap < left - 500 && <small>nước này {clockText(cap)}</small>}
          </span>
        )}
      </div>
    )
  }

  let status: string
  if (s.over) status = live ? 'Ván cờ đã kết thúc.' : at === 0 ? 'Đang xem lại: đầu ván' : `Đang xem lại nước ${at}: ${names[at - 1]}`
  else if (rep && rep.times === 2) {
    status = rep.chaser < 0 ? 'Thế cờ đã lặp 2 lần. Lặp thêm lần nữa là hoà.'
      : rep.chaser === me ? 'Bạn đang chiếu lặp lại. Lặp thêm lần nữa là thua, hãy đổi nước.' : `${nameOf(rep.chaser as Side)} đang chiếu lặp lại, thêm lần nữa là thua.`
  } else if (check) status = myTurn ? 'Tướng của bạn đang bị chiếu!' : `${nameOf(s.cur)} đang bị chiếu.`
  else if (myTurn) status = all.length ? 'Tới lượt bạn.' : 'Bạn cầm quân Đỏ, đi trước. Chạm một quân để xem nước đi.'
  else status = `Đang chờ ${nameOf(s.cur)} đi.`
  if (!s.over && s.note && s.note.seq === s.seq) {
    const who = s.note.by === me ? 'Bạn' : nameOf(s.note.by)
    status = s.note.t === 'undone' ? `${who} đã đi lại. ${status}` : `${who} không đồng ý ${s.note.what === 'draw' ? 'hoà' : 'cho đi lại'}. ${status}`
  }

  const ask = s.ask
  const askText = ask && `${nameOf(ask.by)} ${ask.t === 'draw' ? 'cầu hoà' : 'xin đi lại nước vừa rồi'}`
  const go = (n: number) => {
    setBack(Math.min(all.length, Math.max(0, n)))
    sfx.step()
  }

  return (
    <div className="ct-wrap">
      <div className="ct-main">
        {player(other(view))}
        <div className="ct-stage">
          <Field
            board={board} moves={moves} view={view} look={look} onMove={onMove} onHint={onHint}
            hand={myTurn ? me : -1} fallen={live && s.over && s.winner >= 0 ? other(s.winner as Side) : -1}
          />
          {shout && <div key={shout.id} className="ct-shout" aria-hidden>{shout.text}</div>}
          {hint && <div key={hint.id} className="ct-hint" role="status">{hint.text}</div>}
        </div>
        {player(view)}
      </div>

      <div className="ct-panel">
        {s.over && (
          <div className={'ct-result ' + (s.winner < 0 ? 'draw' : me >= 0 && s.winner !== me ? 'lose' : 'win')}>
            <b>{s.winner < 0 ? 'Hoà cờ' : s.winner === me ? 'Bạn thắng!' : `${nameOf(s.winner as Side)} thắng!`}</b>
            <span>{whyText(s.why, '', s.winner < 0 ? '' : nameOf(other(s.winner as Side)))}</span>
          </div>
        )}
        <div className={'ct-status' + (myTurn ? ' mine' : '') + (check ? ' check' : '')} role="status">{status}</div>
        {ask && (
          <div className="ct-ask">
            <span>{ask.by === me ? `Đang đợi ${nameOf(other(ask.by))} trả lời: ${ask.t === 'draw' ? 'cầu hoà' : 'xin đi lại'}.` : `${askText}.`}</span>
            {me >= 0 && ask.by !== me && (
              <span className="ct-ask-btns">
                <button className="btn sm primary" onClick={() => onAction({ t: 'answer', ok: true, now: getNow() })}>Đồng ý</button>
                <button className="btn sm" onClick={() => onAction({ t: 'answer', ok: false })}>Không</button>
              </span>
            )}
          </div>
        )}
        {me !== -1 && !s.over && (
          <div className="ct-btns">
            <button className="btn sm" disabled={!!ask || !canUndo(s, me)} onClick={() => onAction({ t: 'ask', what: 'undo' })}>{isBot(other(me)) ? 'Đi lại' : 'Xin đi lại'}</button>
            <button className="btn sm" disabled={!!ask || !canAskDraw(s, me)} onClick={() => onAction({ t: 'ask', what: 'draw' })}>Cầu hoà</button>
            <button className={'btn sm' + (sure ? ' primary' : '')} disabled={!plies(s)} onClick={() => (sure ? onAction({ t: 'resign' }) : setSure(true))}>{sure ? 'Bấm lần nữa để thua' : 'Xin thua'}</button>
          </div>
        )}
        {s.over && all.length > 0 && (
          <div className="ct-btns ct-review" role="group" aria-label="Xem lại ván cờ">
            <button className="btn sm" aria-label="Về đầu ván" disabled={at === 0} onClick={() => go(0)}>⏮</button>
            <button className="btn sm" aria-label="Lùi một nước" disabled={at === 0} onClick={() => go(at - 1)}>◀</button>
            <button className="btn sm" aria-label="Tới một nước" disabled={live} onClick={() => go(at + 1)}>▶</button>
            <button className="btn sm" aria-label="Tới cuối ván" disabled={live} onClick={() => go(all.length)}>⏭</button>
          </div>
        )}
        <ol className="ct-log" ref={log} aria-label="Biên bản">
          {names.length === 0 && <li className="empty">Biên bản nước đi sẽ hiện ở đây.</li>}
          {Array.from({ length: Math.ceil(names.length / 2) }, (_, i) => (
            <li key={i}>
              <i>{i + 1}</i>
              {[i * 2, i * 2 + 1].map((n) => n < names.length && (
                <button key={n} className={(n % 2 ? 'b' : 'r') + (n === at - 1 ? ' on' : '')} disabled={!s.over} onClick={() => go(n + 1)}>{names[n]}</button>
              ))}
            </li>
          ))}
        </ol>
        <div className="ct-tools">
          <button className="btn xs ghost" onClick={() => {
            const n = look === 'han' ? 'hinh' : 'han'
            setLook(n)
            setItem(LOOK_KEY, n)
          }}>{look === 'han' ? 'Đổi sang quân hình vẽ' : 'Đổi sang quân chữ Hán'}</button>
          <button className="btn xs ghost" onClick={() => {
            setMuted(!mute)
            setMute(!mute)
          }}>{mute ? '🔇 Bật tiếng' : '🔊 Tắt tiếng'}</button>
        </div>
        {s.minutes > 0 && !s.over && <p className="ct-foot">Mỗi bên {s.minutes} phút, mỗi nước tối đa {perMoveMs(s.minutes) / 60_000} phút.</p>}
      </div>
      {s.over && live && s.winner >= 0 && (s.winner === me || me < 0) && <Confetti colors={CONFETTI} />}
    </div>
  )
}
