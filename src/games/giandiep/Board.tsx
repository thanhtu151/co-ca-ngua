// Giao diện "Ai Là Gián Điệp": bảng điều tra ghim ảnh nghi phạm, nối dây đỏ khi nghi nhau.
// Trạng thái chung chứa cả hai từ; giao diện chỉ hiện cho mỗi người đúng từ của họ và không nói họ thuộc phe nào.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { BoardProps } from '../types'
import { Lens, Suspect } from './Art'
import {
  CLUE_MAX, NONE, THROWS, alivePlayers, cleanClue, clueProblem, isAlive, isDone, isSpy, plain, remainingMs, spiesLeft, tally, votable, wordOf,
  type GDAction, type GDState,
} from './logic'
import './giandiep.css'

export interface GianDiepProps extends BoardProps<GDState, GDAction> {
  now: number
  /** Tin nhắn vừa gửi của từng ghế, hiện thành bong bóng cạnh ảnh */
  said: Record<number, string>
  /** Vài tin gần nhất, cho điện thoại khỏi phải cuộn xuống khung trò chuyện */
  recent: { id: string; by: string; text: string }[]
  onSay(text: string): Promise<string | null>
}

type Pt = [number, number]

/** Ô nhập một dòng có nút gửi; giữ chữ đang gõ cho tới khi gửi được */
function LineForm({ label, placeholder, button, max, check, onSend, autoSend }: {
  label: string
  placeholder: string
  button: string
  max: number
  check?: (x: string) => string
  onSend: (x: string) => void | Promise<string | null>
  autoSend?: boolean // sắp hết giờ: gửi luôn chữ đang gõ nếu hợp lệ
}) {
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const problem = text.trim() && check ? check(text) : ''
  const usable = !!text.trim() && !problem
  const send = async () => {
    if (!usable) return
    const e = await onSend(text)
    setErr(e || '')
    if (!e) setText('')
  }
  const sendRef = useRef(send)
  useEffect(() => {
    sendRef.current = send
  })
  useEffect(() => {
    if (autoSend) sendRef.current()
  }, [autoSend])
  return (
    <form
      className="gd-form"
      onSubmit={(e) => {
        e.preventDefault()
        send()
      }}
    >
      <div>
        <input value={text} maxLength={max} aria-label={label} placeholder={placeholder} autoComplete="off" enterKeyHint="send"
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
        <button className="gd-btn gd-go" disabled={!usable}>{button}</button>
      </div>
      {(problem || err) && <small className="gd-err" role="status">{problem || err}</small>}
    </form>
  )
}

export function GianDiepBoard({ state: s, seats, mySeat, now, said, recent, onSay, onAction }: GianDiepProps) {
  const me = s.players.includes(mySeat) ? mySeat : NONE
  const iAlive = me >= 0 && isAlive(s, me)
  const over = s.phase === 'over'
  const left = remainingMs(s, now)
  const secs = Math.ceil(left / 1000)
  const name = (p: number) => seats[p]?.name || `Ghế ${p + 1}`
  const shown = (p: number) => (p === me ? 'Bạn' : name(p))
  const alive = alivePlayers(s)
  const doneCount = alive.filter((p) => isDone(s, p)).length
  const iDone = me >= 0 && isDone(s, me)
  const myWord = wordOf(s, me)
  const send = (a: Record<string, unknown>) => onAction({ ...a, now } as unknown as GDAction)

  // ---- thẻ từ: úp sẵn, lật để xem, úp lại được khi có người đi ngang
  const [open, setOpen] = useState(false)
  const [seen, setSeen] = useState(false)
  const flip = () => {
    setOpen(!open)
    setSeen(true)
  }

  // ---- đang cầm gì trên tay: việc chính của pha (nghi/bầu) hoặc một món để ném
  const mainTool = iAlive && s.phase === 'talk' ? 'sus' : iAlive && s.phase === 'vote' ? 'vote' : ''
  const phaseKey = `${s.phase}${s.round}${s.again}`
  const [held, setHeld] = useState({ key: '', tool: 0 })
  const tool = held.key === phaseKey ? held.tool : mainTool ? -1 : held.tool < 0 ? 0 : held.tool
  const lastThrow = useRef(0)
  const tap = (p: number) => {
    if (me < 0 || p === me) return
    if (tool >= 0 || !mainTool) {
      const t = Date.now()
      if (t - lastThrow.current < 800) return
      lastThrow.current = t
      return send({ t: 'throw', e: Math.max(0, tool), to: p })
    }
    if (mainTool === 'sus' && isAlive(s, p)) return send({ t: 'sus', target: s.sus[me] === p ? NONE : p })
    if (mainTool === 'vote' && votable(s, me).includes(p) && s.votes[me] !== p) send({ t: 'vote', target: p })
  }

  // ---- vị trí ghim trên bảng, để nối dây và ném đồ
  const boardRef = useRef<HTMLDivElement>(null)
  const pins = useRef<Record<number, HTMLElement | null>>({})
  const [pts, setPts] = useState<Record<number, Pt>>({})
  const measure = useCallback(() => {
    const el0 = boardRef.current
    if (!el0) return
    const box = el0.getBoundingClientRect()
    // lớp dây nằm trong viền khung gỗ
    const x0 = box.left + el0.clientLeft
    const y0 = box.top + el0.clientTop
    const next: Record<number, Pt> = {}
    for (const [k, el] of Object.entries(pins.current)) {
      if (!el) continue
      const r = el.getBoundingClientRect()
      next[+k] = [Math.round(r.left + r.width / 2 - x0), Math.round(r.top + r.height / 2 - y0)]
    }
    setPts((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next))
  }, [])
  useLayoutEffect(measure)
  useEffect(() => {
    if (!boardRef.current) return
    const ob = new ResizeObserver(measure)
    ob.observe(boardRef.current)
    return () => ob.disconnect()
  }, [measure])

  // ---- đồ đang bay
  const thrown = useRef<number[] | null>(null)
  const [flies, setFlies] = useState<{ id: string; e: number; from: number; to: number }[]>([])
  useEffect(() => {
    const old = thrown.current
    thrown.current = s.thr.map((x) => x.n)
    if (!old) return
    const fresh = s.thr.flatMap((x, p) => (x.n > old[p] ? [{ id: `${p}-${x.n}`, e: x.e, from: p, to: x.to }] : []))
    if (fresh.length) setFlies((f) => [...f, ...fresh].slice(-16))
  }, [s.thr])
  const landed = (id: string) => setFlies((f) => f.filter((x) => x.id !== id))

  // ---- dây đỏ: lúc bàn bạc là dây nghi ngờ, lúc bỏ phiếu chỉ thấy phiếu của mình, lúc công bố thấy hết
  const showVotes = s.phase === 'reveal' || s.phase === 'guess'
  const strings = useMemo(() => {
    const src = s.phase === 'talk' ? s.sus : s.phase === 'vote' || showVotes ? s.votes : []
    return src.flatMap((to, from) => (to >= 0 && (s.phase !== 'vote' || from === me) ? [{ from, to }] : []))
  }, [s, me, showVotes])
  const count = showVotes ? tally(s) : s.phase === 'talk' ? s.players.reduce((c, p) => (s.sus[p] >= 0 && c[s.sus[p]]++, c), Array(8).fill(0) as number[]) : []

  const clueNow = new Map(s.clues.filter((c) => c.r === s.round).map((c) => [c.seat, c.text]))
  const winners = (p: number) => over && isSpy(s, p) === (s.winner === 'spy')

  // ---- tiêu đề và khung việc cần làm
  const nSpy = spiesLeft(s)
  let title = ''
  let sub: ReactNode = ''
  let panel: ReactNode = null
  const outName = s.out >= 0 ? <b>{shown(s.out)}</b> : null
  const watch = me < 0 ? <p>Bạn đang xem ván này.</p> : !iAlive ? <p>Bạn đã bị loại. Cứ ném đồ cho vui, nhưng đừng tiết lộ từ nhé!</p> : null

  if (s.phase === 'word') {
    title = 'Nhận từ bí mật'
    sub = `Trong ${s.players.length} người có ${nSpy} gián điệp cầm từ khác`
    panel = watch || (
      <>
        <p>Lật thẻ để xem từ. Không ai được báo mình là gián điệp, kể cả bạn!</p>
        <button type="button" className="gd-btn gd-go" disabled={!seen || iDone} onClick={() => send({ t: 'ready' })}>
          {iDone ? `Chờ mọi người (${doneCount}/${alive.length})` : 'Đã nhớ từ'}
        </button>
      </>
    )
  } else if (s.phase === 'clue') {
    title = 'Viết gợi ý'
    sub = `${doneCount}/${alive.length} người đã viết xong`
    panel = watch || (
      <>
        <p>{iDone ? <>Đã ghi: <b>“{s.draft[me]}”</b>. Còn giờ thì vẫn sửa được.</> : 'Gợi ý vừa đủ để đồng đội tin, đừng rõ quá kẻo gián điệp đoán ra.'}</p>
        <LineForm key={s.round} label="Gợi ý của bạn" placeholder={iDone ? 'Viết lại gợi ý khác' : 'Một gợi ý ngắn về từ của bạn'} button={iDone ? 'Sửa' : 'Ghim lên'} max={CLUE_MAX}
          check={(x) => clueProblem(s, me, x)} autoSend={left < 1500 && !iDone}
          onSend={(x) => send({ t: 'clue', text: cleanClue(x) })} />
      </>
    )
  } else if (s.phase === 'talk') {
    title = 'Ai đáng nghi?'
    sub = 'Chạm vào ảnh để giăng dây nghi ngờ'
    panel = watch || (
      <>
        <p>{s.sus[me] >= 0 ? <>Bạn đang nghi <b>{shown(s.sus[me])}</b>. Chạm lần nữa để gỡ dây.</> : 'Gợi ý của ai nghe lạc quẻ? Chạm vào ảnh người đó, rồi nhắn hỏi thử.'}</p>
        <button type="button" className="gd-btn gd-go" disabled={iDone} onClick={() => send({ t: 'ready' })}>
          {iDone ? `Chờ mọi người (${doneCount}/${alive.length})` : 'Sẵn sàng bỏ phiếu'}
        </button>
      </>
    )
  } else if (s.phase === 'vote') {
    title = s.again ? 'Bầu lại' : 'Bỏ phiếu kín'
    sub = `${doneCount}/${alive.length} người đã bầu`
    panel = watch || (
      <p>
        {s.again ? <>Hoà phiếu! Chỉ bầu trong nhóm: <b>{s.cand.map(shown).join(', ')}</b>. </> : 'Chạm vào người bạn muốn loại. '}
        {s.votes[me] >= 0 && <>Phiếu của bạn: <b>{shown(s.votes[me])}</b>.</>}
      </p>
    )
  } else if (s.phase === 'reveal') {
    title = 'Mở phiếu'
    sub = s.out >= 0 ? <>{outName} bị loại</> : s.cand.length ? 'Hoà phiếu, bầu lại nhé' : 'Không ai bị loại'
    panel =
      s.out >= 0 ? (
        <p className={`gd-verdict ${isSpy(s, s.out) ? 'gd-hit' : 'gd-miss'}`}>
          {isSpy(s, s.out) ? <>Trúng rồi! {outName} là <b>gián điệp</b>.</> : <>Loại nhầm! {outName} không phải gián điệp.</>}
        </p>
      ) : (
        <p className="gd-verdict">{s.cand.length ? <>{s.cand.map(shown).join(', ')} bằng phiếu nhau.</> : 'Cả phòng chưa thống nhất được. Thêm một vòng gợi ý nữa!'}</p>
      )
  } else if (s.phase === 'guess') {
    title = 'Cơ hội cuối'
    sub = <>{outName} đoán từ của cả phòng</>
    panel =
      s.out === me ? (
        <>
          <p><b>Bạn là gián điệp!</b> Đoán trúng từ của cả phòng thì phe gián điệp thắng luôn. Không cần gõ dấu.</p>
          <LineForm label="Từ của cả phòng" placeholder="Từ của mọi người là…" button="Chốt" max={CLUE_MAX} autoSend={left < 1500}
            check={(x) => (plain(x) ? '' : 'Viết vài chữ nhé.')} onSend={(x) => send({ t: 'guess', text: x })} />
        </>
      ) : (
        <p>{outName} đang nặn óc. Ném trứng cho rối trí đi!</p>
      )
  } else {
    title = s.winner === 'spy' ? 'Gián điệp thắng!' : 'Cả phòng thắng!'
    sub = {
      found: 'Đã tìm ra hết gián điệp', guess: `Đoán trúng từ của cả phòng`, last: 'Gián điệp trụ được tới cuối', rounds: 'Hết vòng mà chưa tìm ra', '': '',
    }[s.how]
  }

  const winnerText = me >= 0 ? (winners(me) ? 'Bạn thắng rồi! 🎉' : 'Tiếc quá, ván sau gỡ nhé!') : ''
  const rounds = [...new Set(s.clues.map((c) => c.r))]

  return (
    <div className={`gd-root gd-${s.phase}`}>
      <header className="gd-top">
        <Lens />
        <div>
          <h2 key={title}>{title}</h2>
          <span>{sub}</span>
        </div>
        {!over && s.round > 0 && <span className="gd-chip">Vòng {s.round}<br />còn {nSpy} 🕵️</span>}
        {!over && <b className={`gd-time ${secs <= 8 ? 'gd-late' : ''}`} role="timer" aria-label={`Còn ${secs} giây`}>{secs}</b>}
        {!over && <i className="gd-fuse" style={{ width: `${s.dur ? (left / s.dur) * 100 : 0}%` }} aria-hidden />}
      </header>

      {over ? (
        <section className={`gd-end gd-end-${s.winner}`}>
          {(me < 0 || winners(me)) && (
            <div className="gd-confetti" aria-hidden>
              {Array.from({ length: 30 }, (_, i) => (
                <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 9) * 0.18}s`, background: ['#d8323c', '#f4b942', '#2a9d8f', '#8a5cd1', '#ff8fa3'][i % 5] }} />
              ))}
            </div>
          )}
          {winnerText && <strong>{winnerText}</strong>}
          <div className="gd-words">
            <div><small>Từ của cả phòng</small><b>{s.words[0]}</b></div>
            <div className="gd-w-spy"><small>Từ của gián điệp</small><b>{s.words[1]}</b></div>
          </div>
          <p>Gián điệp là <b>{s.spies.map(shown).join(' và ')}</b>.{s.guess && <> Lần đoán cuối: “{s.guess}”.</>}</p>
        </section>
      ) : (
        <section className="gd-hand">
          {me >= 0 && (
            <button type="button" className={`gd-card ${open ? 'gd-open' : ''}`} onClick={flip} aria-label={open ? `Từ của bạn: ${myWord}. Bấm để úp lại` : 'Bấm để xem từ bí mật'}>
              <span>
                <span className="gd-back"><b>Tuyệt mật</b><small>Bấm để xem từ</small></span>
                <span className="gd-front"><small>Từ của bạn</small><b>{open ? myWord : ''}</b><small>bấm để úp lại</small></span>
              </span>
            </button>
          )}
          <div className={`gd-panel ${iAlive && !iDone && ['word', 'clue', 'talk', 'vote'].includes(s.phase) ? 'gd-need' : ''}`}>{panel}</div>
        </section>
      )}

      <div className="gd-cork" ref={boardRef}>
        <ol className="gd-wall" data-n={s.players.length}>
          {s.players.map((p, i) => {
            const dead = !isAlive(s, p)
            const look = over || (dead && s.phase !== 'over') ? (isSpy(s, p) ? 'spy' : 'town') : undefined
            const can = me >= 0 && p !== me && (tool >= 0 || !mainTool || (mainTool === 'sus' ? !dead : votable(s, me).includes(p)))
            const mine = me >= 0 && ((s.phase === 'talk' && s.sus[me] === p) || (s.phase === 'vote' && s.votes[me] === p))
            const clue = clueNow.get(p)
            const busy = s.phase === 'clue' && !dead && !isDone(s, p)
            const cls = ['gd-photo', dead && 'gd-dead', p === me && 'gd-mine', mine && 'gd-picked', s.phase === 'reveal' && s.out === p && 'gd-stamped', said[p] && 'gd-talking', winners(p) && 'gd-winner'].filter(Boolean).join(' ')
            return (
              <li key={p} className={cls} data-seat={p} style={{ '--i': i, '--rot': `${[-1.6, 1.2, -0.7, 1.8, 1, -1.4, 0.8, -1][i]}deg` } as CSSProperties}>
                <i className="gd-pin" ref={(el) => { pins.current[p] = el }} aria-hidden />
                <button type="button" disabled={!can} onClick={() => tap(p)} aria-pressed={mine}
                  aria-label={`${shown(p)}${dead ? ', đã bị loại' : ''}${count[p] ? `, ${count[p]} ${showVotes ? 'phiếu' : 'người nghi'}` : ''}`}>
                  <span className="gd-face">
                    <Suspect seat={p} size={62} look={look} />
                    {!over && !dead && isDone(s, p) && <em className="gd-ok" title="Đã xong">✓</em>}
                    {count[p] > 0 && <em className="gd-count">{count[p]}{showVotes ? ' phiếu' : ' nghi'}</em>}
                  </span>
                  <span className="gd-name">{shown(p)}{seats[p]?.bot ? ' 🤖' : ''}</span>
                  {look && <span className={`gd-tag gd-tag-${look}`}>{look === 'spy' ? 'Gián điệp' : 'Trong sạch'}</span>}
                  {busy && <span className="gd-note gd-writing"><i /><i /><i /></span>}
                  {s.phase === 'clue' && !dead && !busy && <span className="gd-note gd-hidden">đã viết, chờ mở</span>}
                  {clue !== undefined && <span className={`gd-note ${clue ? '' : 'gd-mute'}`} key={s.round}>{clue || 'im lặng khả nghi…'}</span>}
                </button>
                {said[p] && <span className="gd-said" key={said[p]} role="status">{said[p]}</span>}
              </li>
            )
          })}
        </ol>
        <svg className="gd-strings" aria-hidden>
          {strings.map(({ from, to }) => {
            const a = pts[from]
            const b = pts[to]
            if (!a || !b) return null
            const sag = 14 + Math.hypot(a[0] - b[0], a[1] - b[1]) * 0.12
            return (
              <g key={`${from}-${to}`} className={from === me ? 'gd-my-string' : ''}>
                <path pathLength={1} d={`M${a[0]} ${a[1]} Q${(a[0] + b[0]) / 2} ${(a[1] + b[1]) / 2 + sag} ${b[0]} ${b[1]}`} />
                <circle cx={a[0]} cy={a[1]} r={3.5} />
                <circle cx={b[0]} cy={b[1]} r={6} />
              </g>
            )
          })}
        </svg>
        {flies.map((f) => {
          const a = pts[f.from]
          const b = pts[f.to]
          if (!a || !b) return null
          return (
            <span key={f.id} className="gd-fly" onAnimationEnd={() => landed(f.id)} aria-hidden
              style={{ '--x0': `${a[0]}px`, '--y0': `${a[1] + 44}px`, '--x1': `${b[0]}px`, '--y1': `${b[1] + 44}px`, '--ym': `${Math.min(a[1], b[1]) - 26}px`, '--xm': `${(a[0] + b[0]) / 2}px` } as CSSProperties}>
              {THROWS[f.e]}
            </span>
          )
        })}
      </div>

      {me >= 0 && (
        <div className="gd-tools" role="group" aria-label="Chọn món rồi chạm vào ảnh">
          {mainTool && (
            <button type="button" className="gd-main-tool" aria-pressed={tool < 0} onClick={() => setHeld({ key: phaseKey, tool: -1 })}>
              {mainTool === 'sus' ? '🧵 Nghi' : '🗳 Bầu'}
            </button>
          )}
          {THROWS.map((e, i) => (
            <button type="button" key={e} aria-pressed={tool === i} aria-label={`Ném ${e}`} onClick={() => setHeld({ key: phaseKey, tool: i })}>{e}</button>
          ))}
          <small>{tool >= 0 || !mainTool ? 'Chạm vào ảnh để ném' : 'Chọn một món để ném trêu nhau'}</small>
        </div>
      )}

      {me >= 0 && (
        <div className="gd-say">
          {recent.length > 0 && <ol>{recent.map((m) => <li key={m.id}><b>{m.by}</b> {m.text}</li>)}</ol>}
          <LineForm label="Nhắn cho cả phòng" placeholder="Hỏi vặn, thanh minh, đổ tội…" button="Nhắn" max={120} onSend={onSay} />
        </div>
      )}

      {(rounds.length > 1 || (rounds.length === 1 && (over || s.phase === 'clue'))) && (
        <section className="gd-log">
          <h3>Sổ gợi ý</h3>
          <div>
            <table>
              <thead><tr><th scope="col">Người chơi</th>{rounds.map((r) => <th scope="col" key={r}>Vòng {r}</th>)}</tr></thead>
              <tbody>
                {s.players.map((p) => (
                  <tr key={p} className={isAlive(s, p) || over ? '' : 'gd-off'}>
                    <th scope="row">{shown(p)}{over && isSpy(s, p) ? ' 🕵️' : ''}</th>
                    {rounds.map((r) => {
                      const c = s.clues.find((x) => x.r === r && x.seat === p)
                      return <td key={r}>{c ? c.text || '…' : ''}</td>
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
