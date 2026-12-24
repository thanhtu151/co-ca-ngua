import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SeatHead } from '../../look/Head'
import { Confetti } from '../../Confetti'
import { setMuted, sfx, useMuted } from '../../sound'
import { getItem, setItem } from '../../storage'
import type { BoardProps } from '../types'
import { Field, unitsOf } from './Field'
import { Piece, type Look } from './Piece'
import { EXACT, TOSSES, TOSS_GAP, advice, challenger, guessAt, scoreGuess, type Fan, type Stands } from './stands'
import { boardsOf, canAskDraw, canUndo, deadline, perMoveMs, repetition, sideOfSeat, type CTAction, type CTState, type Why } from './logic'
import { PIECE_NAMES, inCheck, kindOf, moveName, other, sideOf, unpackMoves, type Move, type Side } from './rules'
import './cotuong.css'

const LOOK_KEY = 'ct_look'
const SIDE_NAMES = ['Đỏ', 'Đen']
const CONFETTI = ['#E2483D', '#FFD54A', '#3EA65B', '#ffffff', '#F39A2B']

const clockText = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

interface Fly { key: string; icon?: string; text?: string; by: string; lane: 'top' | 'mid' | 'low'; dx: number }

/** Máy cũng biết nói: câu chọn theo số nước để mọi màn hình thấy như nhau */
const BOT_LINES = {
  check: ['Chiếu nhé!', 'Tướng chạy đi đâu?', 'Đỡ đi nào!'],
  eat: ['Cho mình xin quân này.', 'Ngon quá!', 'Hớ rồi nhé!'],
  lose: ['Ui da!', 'Sao nỡ…', 'Để đó, mình gỡ lại!'],
  hit: ['Hết hồn!', 'Chiếu gì mà ghê vậy.', 'Khoan đã nào!'],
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
  state: s, seats, mySeat, now, getNow, absent, ids, stands, onNext, onAction,
}: BoardProps<CTState, CTAction> & {
  now: number
  getNow(): number
  absent: number[]
  /** mã người ngồi từng ghế */
  ids: (string | undefined)[]
  stands: Stands
  /** chơi ván mới ngay: ai cầm Đỏ, và người thách đấu vào thay ghế nào */
  onNext: ((red: number, swap?: { seat: number; id: string; name: string }) => void) | null
}) {
  const me = sideOfSeat(s, mySeat)
  const view: Side = me === 1 ? 1 : 0
  const [look, setLook] = useState<Look>(() => (getItem(LOOK_KEY) === 'hinh' ? 'hinh' : 'han'))
  const mute = useMuted()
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

  // ---- khán đài ----
  const { put } = stands
  const seatOf = (x: Fan) => ids.indexOf(x.id)
  const fans = stands.all.filter((x) => sideOfSeat(s, seatOf(x)) < 0)
  const watching = me < 0
  const ply = all.length
  const myGuess = stands.me && !s.over ? guessAt(stands.me, s, ply) : null
  // người xem đoán mọi nước; người chơi đoán nước đối thủ lúc chờ (máy đi nhanh quá nên thôi)
  const guessing = !s.over && !myTurn && !isBot(s.cur)
  const onGuess = useCallback((m: Move) => put({ g: s.gid, k: ply, f: m.from, t: m.to }), [put, s.gid, ply])
  const asked = !s.over && s.helpPly === ply
  const tips = asked ? advice(fans, s) : []
  const guessers = fans.filter((x) => guessAt(x, s, ply)).length
  const drawn = [
    ...tips.slice(0, 4).map((t) => ({ move: t.move, text: t.names.length > 1 ? `${t.names.length} người` : t.names[0].slice(0, 10), mine: false })),
    ...(myGuess && !tips.some((t) => t.move.from === myGuess.from && t.move.to === myGuess.to) ? [{ move: myGuess, text: '', mine: true }] : []),
  ]
  // giữ nguyên mảng khi không đổi, để bàn cờ khỏi vẽ lại 4 lần mỗi giây
  const arrowKey = live ? JSON.stringify(drawn) : '[]'
  const arrows = useMemo(() => JSON.parse(arrowKey) as typeof drawn, [arrowKey])
  const readers = live && ply > 0 ? stands.all.filter((x) => scoreGuess(guessAt(x, s, ply - 1), all[ply - 1]) === EXACT) : []

  // có nước mới thì chấm lời đoán của mình
  const judged = useRef(`${s.gid}:${ply}`)
  useEffect(() => {
    const key = `${s.gid}:${ply}`
    const [g, k] = judged.current.split(':').map(Number)
    judged.current = key
    if (g !== s.gid || ply !== k + 1 || !stands.me) return
    const pts = scoreGuess(guessAt(stands.me, s, k), all[k])
    if (!pts) return
    put({ p: Math.min(9999, stands.me.p + pts) })
    setHint({ text: pts === EXACT ? `Đoán trúng! +${pts} điểm` : `Đúng quân, sai ô. +${pts} điểm`, id: Date.now() })
    if (pts === EXACT) sfx.home()
  }, [s, ply, all, stands.me, put])

  // đã vào ghế thì thôi xếp hàng
  const queued = !watching && !!stands.me?.w
  useEffect(() => {
    if (queued) put({ w: 0 })
  }, [queued, put])

  // hình và lời bay trên bàn
  const [flies, setFlies] = useState<Fly[]>([])
  const fly = useCallback((f: Omit<Fly, 'dx'>) => {
    let h = 0
    for (const c of f.key) h = (h * 31 + c.charCodeAt(0)) % 997
    setFlies((l) => [...l.filter((x) => x.key !== f.key), { ...f, dx: 12 + (h % 70) }].slice(-14))
    setTimeout(() => setFlies((l) => l.filter((x) => x.key !== f.key)), 2600)
  }, [])
  const tossed = useRef<Map<string, number> | null>(null)
  useEffect(() => {
    const first = tossed.current === null
    const m = (tossed.current ??= new Map())
    for (const x of stands.all) {
      if (m.get(x.id) === x.x) continue
      const known = m.has(x.id)
      m.set(x.id, x.x)
      const item = TOSSES[x.e]
      if (first || !item || !x.x || (!known && getNow() - x.x > 4000)) continue
      const from = sideOfSeat(s, ids.indexOf(x.id))
      // lời nói hiện cạnh người nói, hình bay tới người được nhắm
      const at = item.text && from >= 0 ? from : x.v
      fly({ key: x.id + x.x, ...item, by: x.n, lane: at < 0 ? 'mid' : at === view ? 'low' : 'top' })
      if (item.icon === '🍅') sfx.splash()
    }
  }, [stands.all, s, ids, view, fly, getNow])
  const lastToss = useRef(0)
  const toss = (i: number) => {
    const t = getNow()
    if (t - lastToss.current < TOSS_GAP) return
    lastToss.current = t
    const mine = me >= 0 ? (other(me as Side)) : stands.me?.s ?? -1
    put({ e: i, x: t, v: mine < 0 ? -1 : me >= 0 || !TOSSES[i].foe ? mine : other(mine as Side) })
  }

  // máy bình luận nước vừa đi
  const spoke = useRef(s.moves.length)
  useEffect(() => {
    const was = spoke.current
    spoke.current = s.moves.length
    if (s.moves.length !== was + 4 || s.over || s.bots.length !== 1) return
    const n = s.moves.length / 4
    const bot = s.players.indexOf(s.bots[0]) as Side
    const mover = other(s.cur), ate = kindOf(boards[n - 1][all[n - 1].to]), chk = inCheck(boards[n], s.cur)
    const big = ate >= 4 && ate <= 6
    const pool = mover === bot ? (chk ? BOT_LINES.check : big ? BOT_LINES.eat : null) : chk ? BOT_LINES.hit : big ? BOT_LINES.lose : null
    if (pool) fly({ key: `bot${n}`, text: pool[n % pool.length], by: seats[s.bots[0]]?.name || 'Máy', lane: bot === view ? 'low' : 'top' })
    // tên ghế không đổi giữa ván
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, all, boards, view, fly])

  const next = s.over ? challenger(fans) : null
  const loser = s.winner >= 0 ? s.players[other(s.winner as Side)] : s.players[1]
  const stay = s.players.find((x) => x !== loser)!
  const seatName = (x: number) => seats[x]?.name || 'Người chơi'
  const cheer = [0, 1].map((x) => fans.filter((f) => f.s === x).length)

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
        <SeatHead seat={s.players[x]} accent={x ? '#33413a' : '#c8352b'} size={36} />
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
            board={board} moves={moves} view={view} look={look} onMove={guessing ? onGuess : onMove} onHint={onHint}
            hand={myTurn ? me : guessing ? s.cur : -1} guess={guessing} arrows={arrows} fallen={live && s.over && s.winner >= 0 ? other(s.winner as Side) : -1}
          />
          {shout && <div key={shout.id} className="ct-shout" aria-hidden>{shout.text}</div>}
          {hint && <div key={hint.id} className="ct-hint" role="status">{hint.text}</div>}
        </div>
        {player(view)}
        <div className="ct-flies" aria-hidden>
          {flies.map((f) => (
            <span key={f.key} className={`ct-fly ${f.lane}${f.text ? ' say' : ''}${f.icon === '🍅' ? ' splat' : ''}`} style={{ left: `${f.dx}%` }}>
              {f.icon || f.text}
              <small>{f.by}</small>
            </span>
          ))}
        </div>
        <div className="ct-toss" role="group" aria-label="Thả cảm xúc cho cả phòng">
          {TOSSES.map((x, i) => (
            <button key={i} className={x.text ? 'say' : ''} onClick={() => toss(i)}>{x.icon || x.text}</button>
          ))}
        </div>
      </div>

      <div className="ct-panel">
        {s.over && (
          <div className={'ct-result ' + (s.winner < 0 ? 'draw' : me >= 0 && s.winner !== me ? 'lose' : 'win')}>
            <b>{s.winner < 0 ? 'Hoà cờ' : s.winner === me ? 'Bạn thắng!' : `${nameOf(s.winner as Side)} thắng!`}</b>
            <span>{whyText(s.why, '', s.winner < 0 ? '' : nameOf(other(s.winner as Side)))}</span>
          </div>
        )}
        <div className={'ct-status' + (myTurn ? ' mine' : '') + (check ? ' check' : '')} role="status">{status}</div>
        {guessing && !check && (
          <div className="ct-tip">{myGuess ? `Bạn đoán: ${moveName(board, myGuess)}. Đổi ý thì chạm lại.` : `Thử đoán nước của ${nameOf(s.cur)}: chạm quân rồi chạm ô. Trúng được ${EXACT} điểm.`}</div>
        )}
        {readers.length > 0 && !s.over && <div className="ct-tip hit">🎯 {readers.map((x) => (x.id === stands.me?.id ? 'Bạn' : x.n)).join(', ')} đoán trúng nước vừa rồi!</div>}
        {asked && <div className="ct-tip ask">📣 {nameOf(s.cur)} đang hỏi khán đài. {tips.length ? 'Mũi tên trên bàn là nước được mách.' : watching ? 'Mau mách nước trên bàn cờ!' : 'Đang đợi mọi người mách nước…'}</div>}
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
        {me !== -1 && !s.over && fans.length > 0 && (
          <button className="btn sm ct-help" disabled={!myTurn || asked || s.helps[me] <= 0} onClick={() => onAction({ t: 'help' })}>
            📣 Hỏi khán đài (còn {s.helps[me]} lần){myTurn && guessers > 0 && !asked ? ` · ${guessers} người có ý kiến` : ''}
          </button>
        )}
        {s.over && onNext && (
          <div className="ct-next">
            {next && (
              <button className="btn primary" onClick={() => onNext(loser, { seat: loser, id: next.id, name: next.n })}>
                {next.n} vào đấu với {seatName(stay)}
              </button>
            )}
            <button className={'btn' + (next ? ' sm' : ' primary')} onClick={() => onNext(s.players[1])}>Đấu lại, đổi bên</button>
          </div>
        )}
        {me !== -1 && !s.over && (
          <div className="ct-btns">
            <button className="btn sm" disabled={!!ask || !canUndo(s, me)} onClick={() => onAction({ t: 'ask', what: 'undo' })}>{isBot(other(me)) ? 'Đi lại' : 'Xin đi lại'}</button>
            <button className="btn sm" disabled={!!ask || !canAskDraw(s, me)} onClick={() => onAction({ t: 'ask', what: 'draw' })}>Cầu hoà</button>
            <button className={'btn sm' + (sure ? ' primary' : '')} onClick={() => (sure ? onAction({ t: 'resign' }) : setSure(true))}>{sure ? 'Bấm lần nữa để thua' : 'Xin thua'}</button>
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
        {(fans.length > 0 || stands.all.some((x) => x.p > 0)) && (
          <section className="ct-stands" aria-label="Khán đài">
            <h3>Khán đài <small>{fans.length} người xem</small></h3>
            {cheer[0] + cheer[1] > 0 && (
              <div className="ct-cheer" style={{ ['--r' as string]: `${(cheer[0] / (cheer[0] + cheer[1])) * 100}%` }}>
                <span>Đỏ {cheer[0]}</span><span>{cheer[1]} Đen</span>
              </div>
            )}
            {watching && (
              <div className="ct-btns">
                {([0, 1] as Side[]).map((x) => (
                  <button key={x} className={`btn sm ct-side${x}${stands.me?.s === x ? ' on' : ''}`} aria-pressed={stands.me?.s === x} onClick={() => put({ s: stands.me?.s === x ? -1 : x })}>
                    Cổ vũ {nameOf(x)}
                  </button>
                ))}
                <button className={'btn sm' + (stands.me?.w ? ' on' : '')} aria-pressed={!!stands.me?.w} onClick={() => put({ w: stands.me?.w ? 0 : getNow() })}>
                  {stands.me?.w ? '✓ Đã xếp hàng đấu' : 'Xếp hàng đấu ván sau'}
                </button>
              </div>
            )}
            <ul>
              {[...stands.all].filter((x) => fans.includes(x) || x.p > 0).sort((a, b) => b.p - a.p).map((x) => (
                <li key={x.id}>
                  <i className={fans.includes(x) && x.s >= 0 ? `c${x.s}` : ''} />
                  <span>{x.n}{x.id === stands.me?.id && ' (bạn)'}{fans.includes(x) && x.w > 0 && ' ⚔️'}</span>
                  <b>{x.p} điểm</b>
                </li>
              ))}
            </ul>
          </section>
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
          <button className="btn xs ghost" onClick={() => setMuted(!mute)}>{mute ? '🔇 Bật tiếng' : '🔊 Tắt tiếng'}</button>
        </div>
        {s.minutes > 0 && !s.over && <p className="ct-foot">Mỗi bên {s.minutes} phút, mỗi nước tối đa {perMoveMs(s.minutes) / 60_000} phút.</p>}
      </div>
      {s.over && live && s.winner >= 0 && (s.winner === me || me < 0) && <Confetti colors={CONFETTI} />}
    </div>
  )
}
