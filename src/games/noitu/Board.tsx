// Giao diện "Nối Từ": con sâu chữ, ô gõ dùng chung cho lượt chính và dây phụ.
// Ô gõ luôn là một phần tử và không bao giờ bị khoá, để bàn phím điện thoại không bị đóng mở giữa ván.
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import type { BoardProps } from '../types'
import { SEAT_COLORS } from '../baucua/look'
import { sfx } from '../../sound'
import { SeatFace, Splat, type Mood } from './Art'
import { getDict, loadDict } from './dict'
import { ENERGY_MAX, REVIVE_WORDS, VOTE_MS, canUse, result, tryMain, trySide, voters, type Ev, type Item, type NTAction, type NTState, type Try } from './logic'
import './noitu.css'

export type NoiTuBoardProps = BoardProps<NTState, NTAction> & { now: number; getNow(): number }

const ITEM: Record<Item, { icon: string; name: string; tip: string }> = {
  t: { icon: '⏰', name: 'Thêm giờ', tip: 'Cộng 5 giây cho lượt của bạn' },
  s: { icon: '🛡️', name: 'Khiên', tip: 'Đỡ một lần mất tim' },
  d: { icon: '🔀', name: 'Đổi chữ', tip: 'Đổi chữ khác khi tới lượt bạn' },
  g: { icon: '💡', name: 'Gợi ý', tip: 'Hé chữ cái đầu khi tới lượt bạn' },
  r: { icon: '⚡', name: 'Hối thúc', tip: 'Bớt 3 giây của người đang tới lượt' },
  c: { icon: '🍅', name: 'Cà chua', tip: 'Ném che màn hình người đang tới lượt' },
}
const typing = (t: EventTarget | null) => t instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)

function whyText(r: Try, need: string): string {
  if (r.ok) return ''
  switch (r.why) {
    case 'load':
      return 'Đang tải từ điển, chờ chút nhé…'
    case 'empty':
      return `Gõ tiếng đứng sau “${need}” nhé.`
    case 'head':
      return `Phải bắt đầu bằng “${need}”.`
    case 'used':
      return `“${r.w}” đã dùng rồi.`
    case 'early':
      return `“${r.w}” là chữ bí, đầu chuỗi chưa được khoá.`
    default:
      return `“${r.w}” chưa có trong từ điển.`
  }
}

export function NoiTuBoard({ state: s, seats, mySeat, now, getNow, onAction }: NoiTuBoardProps) {
  const me = s.players.includes(mySeat) ? mySeat : -1
  const over = s.phase === 'over'
  const voting = s.phase === 'vote'
  const myTurn = me >= 0 && !over && s.turn === me
  const ghost = me >= 0 && s.hearts[me] <= 0
  const name = useCallback((p: number) => (p === me ? 'Bạn' : seats[p]?.name || `Người chơi ${p + 1}`), [me, seats])
  const color = (p: number) => SEAT_COLORS[p % SEAT_COLORS.length]

  const [ready, setReady] = useState(!!getDict())
  useEffect(() => {
    if (ready) return
    let on = true
    let t: ReturnType<typeof setTimeout> | undefined
    const go = () =>
      loadDict().then(
        () => on && setReady(true),
        () => on && (t = setTimeout(go, 2500)),
      )
    go()
    return () => {
      on = false
      clearTimeout(t)
    }
  }, [ready])

  // ---- ô gõ: nháp riêng cho lượt chính và dây phụ
  const input = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState({ main: '', side: '' })
  const slot = myTurn ? 'main' : 'side'
  const need = myTurn ? s.need : me >= 0 ? s.side[me] : ''
  const [msg, setMsg] = useState<{ text: string; bad: boolean; ask?: string; k: number } | null>(null)
  const [shake, setShake] = useState(0)

  // người khác đổi lượt thì không xoá lời nhắc của dây phụ
  const myK = myTurn ? s.k : 0
  useEffect(() => {
    setMsg(null)
    if (!myK) return
    setDraft((d) => ({ ...d, main: '' }))
    sfx.turn()
    // đang dở câu trong ô chat thì không giật con trỏ
    if (!typing(document.activeElement) || document.activeElement === input.current) input.current?.focus({ preventScroll: true })
    navigator.vibrate?.(120)
  }, [myK])
  useEffect(() => {
    if (me >= 0 && matchMedia('(pointer: fine)').matches && !typing(document.activeElement)) input.current?.focus({ preventScroll: true })
  }, [me])

  const submit = () => {
    const text = draft[slot]
    if (me < 0 || over) return
    if (myTurn && voting) return setMsg({ text: 'Đợi cả bàn duyệt từ của bạn đã nhé.', bad: false, k: s.k })
    const r = myTurn ? tryMain(s, text) : trySide(s, me, text)
    if (!r.ok) {
      if (r.why === 'empty' && !text.trim()) return
      const canAsk = myTurn && r.why === 'unknown' && s.asked !== s.k && voters(s).length > 0
      setMsg({ text: whyText(r, need), bad: true, ask: canAsk ? text : undefined, k: s.k })
      setShake((n) => n + 1)
      input.current?.select()
      return
    }
    setMsg({ text: `✓ ${r.w}`, bad: false, k: s.k })
    setDraft((d) => ({ ...d, [slot]: '' }))
    if (!myTurn) sfx.step()
    onAction(myTurn ? { t: 'word', k: s.k, now: getNow(), text } : { t: 'side', now: getNow(), text })
  }
  // bấm nút mà không làm mất con trỏ trong ô gõ (bàn phím điện thoại vẫn mở)
  const keep = { onPointerDown: (e: PointerEvent) => e.preventDefault() }

  // ---- sự kiện: lời báo giữa sân, âm thanh, cà chua
  const [toast, setToast] = useState<Ev | null>(null)
  const [splats, setSplats] = useState<number[]>([])
  const [hits, setHits] = useState<{ seat: number; id: number } | null>(null)
  const lastEv = useRef(-1)
  useEffect(() => {
    const newest = s.ev[s.ev.length - 1]?.id ?? 0
    if (lastEv.current < 0 || newest < lastEv.current) {
      lastEv.current = newest
      return
    }
    const fresh = s.ev.filter((e) => e.id > lastEv.current)
    if (!fresh.length) return
    lastEv.current = newest
    for (const e of fresh) {
      if (e.t === 'word' || e.t === 'fast' || e.t === 'yes') sfx.home()
      else if (e.t === 'miss' || e.t === 'lock') sfx.kick()
      else if (e.t === 'revive') sfx.win()
      if (e.t === 'item' && e.x === 'c') {
        sfx.kick()
        setHits({ seat: e.to, id: e.id })
        if (e.to === me) setSplats([0, 1, 2])
      }
    }
    const big = fresh.filter((e) => e.t !== 'word')
    // mất tim quan trọng hơn các tin đi kèm
    const show = big.find((e) => e.t === 'miss' || e.t === 'lock') ?? big[big.length - 1]
    if (show) setToast(show)
  }, [s.ev, me])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), toast.t === 'miss' || toast.t === 'lock' ? 3400 : 1900)
    return () => clearTimeout(t)
  }, [toast])
  useEffect(() => {
    if (!splats.length) return
    const t = setTimeout(() => setSplats([]), 4500)
    return () => clearTimeout(t)
  }, [splats])
  useEffect(() => {
    if (!myTurn) setSplats([])
  }, [myTurn])
  useEffect(() => {
    if (over) sfx.win()
  }, [over])

  const left = Math.max(0, voting ? s.t0 + VOTE_MS - now : Math.min(s.limit, s.t0 + s.limit - now))
  const waiting = !voting && now < s.t0
  const secs = Math.ceil(left / 1000)
  const hot = !over && !waiting && !voting && secs <= 3
  useEffect(() => {
    if (hot && myTurn && secs > 0) sfx.step()
  }, [hot, myTurn, secs])

  const toastText = (e: Ev): string => {
    const who = name(e.by)
    switch (e.t) {
      case 'fast':
        return `⚡ ${who} nối nhanh quá!`
      case 'miss':
        return `⌛ ${who} hết giờ!` + (e.x ? ` Nối “${e.x}” là được.` : '')
      case 'lock':
        return `🔒 ${name(e.to)} khoá bằng “${e.x}”, ${e.by === me ? 'bạn' : who} mất tim!`
      case 'out':
        return `👻 ${who} thành hồn ma!`
      case 'block':
        return `🛡️ ${who} được khiên đỡ!`
      case 'revive':
        return `✨ ${who} hồi sinh!`
      case 'yes':
        return `👍 Cả bàn duyệt “${e.x}”`
      case 'no':
        return `👎 Không duyệt “${e.x}”`
      case 'item': {
        const it = ITEM[e.x as Item]
        if (!it) return ''
        const target = e.to === me ? 'bạn' : e.to >= 0 ? name(e.to) : ''
        if (e.x === 'c') return `🍅 ${who} ném cà chua vào ${target}!`
        if (e.x === 'r') return `⚡ ${who} hối ${target}, bớt 3 giây!`
        return `${it.icon} ${who} dùng ${it.name}`
      }
      default:
        return ''
    }
  }

  // ---- con sâu chữ
  const syls = s.trail.split(' ')
  const tint = s.tint.padStart(syls.length, '-').slice(-syls.length)
  const d = ready ? getDict() : null
  const hintWord = myTurn && s.hint >= 0 && d ? d.words[s.hint]?.split(' ')[1] : ''
  const mood = (p: number): Mood => {
    if (over) return result(s)?.[0] === p ? 'win' : s.hearts[p] > 0 ? 'calm' : 'ghost'
    if (s.hearts[p] <= 0) return 'ghost'
    return p === s.turn ? (hot ? 'panic' : 'think') : 'calm'
  }
  const ranking = over ? result(s) || [] : []
  const iVote = voting && voters(s).includes(me)

  let status = ''
  if (myTurn) status = voting ? 'Cả bàn đang duyệt từ của bạn…' : waiting ? 'Chuẩn bị, tới lượt bạn!' : 'TỚI LƯỢT BẠN!'
  else if (ghost) status = s.revived[me] ? 'Hồn ma: nối dây phụ để lấy đồ phá' : `Hồn ma: nối ${REVIVE_WORDS - s.ghost[me]} từ nữa để hồi sinh`
  else if (me >= 0) status = 'Dây phụ của bạn: nối để lấy vật phẩm'

  return (
    <div className={`nt ${myTurn ? 'nt-mine' : ''}`}>
      <ul className="nt-seats">
        {s.players.map((p) => (
          <li key={p} className={`${!over && p === s.turn ? 'nt-on' : ''} ${s.hearts[p] <= 0 ? 'nt-dead' : ''}`} style={{ '--sc': color(p) } as CSSProperties}>
            <SeatFace seat={p} mood={mood(p)} />
            <span className="nt-who">
              <b>{name(p)}</b>
              <span className="nt-hearts" aria-label={s.hearts[p] > 0 ? `${s.hearts[p]} tim` : 'đã bị loại'}>
                {s.hearts[p] > 0 ? '❤️'.repeat(s.hearts[p]) : s.revived[p] ? '👻' : `👻 ${s.ghost[p]}/${REVIVE_WORDS}`}
                {s.shield[p] ? ' 🛡️' : ''}
              </span>
            </span>
            {s.items[p] && !over && (
              <span className="nt-bag" aria-label={`${s.items[p].length} vật phẩm`}>
                🎁{s.items[p].length > 1 ? s.items[p].length : ''}
              </span>
            )}
            {hits?.seat === p && (
              <span key={hits.id} className="nt-hit" aria-hidden>
                🍅
              </span>
            )}
          </li>
        ))}
      </ul>

      <div className="nt-stage">
        <div className="nt-chain">
          Chuỗi <b>{s.chain}</b> từ{s.best > s.chain ? ` · dài nhất ${s.best}` : ''}
        </div>
        {!over && (
          <div className={`nt-clock ${hot ? 'nt-hot' : ''}`} role="timer" aria-label={`Còn ${secs} giây`}>
            {waiting ? '…' : secs}
          </div>
        )}
        <div className="nt-worm" aria-label={'Chuỗi từ: ' + syls.join(' ')}>
          {/* xếp ngược để chuỗi dài quá khung thì phần đuôi bị che, không phải phần đầu */}
          {!over && (
            <span className="nt-next" style={{ '--sc': color(s.turn) } as CSSProperties}>
              {voting ? s.ask.split(' ').pop() : '?'}
            </span>
          )}
          {syls.map((_, n) => {
            const i = syls.length - 1 - n
            const x = syls[i]
            const last = i === syls.length - 1
            const c = tint[i] === '-' ? '#b9a27c' : color(Number(tint[i]))
            return (
              <span key={`${s.used.length}-${s.chain}-${i}`} className={`nt-seg ${last ? 'nt-last' : ''}`} style={{ '--sc': c, '--i': syls.length - i } as CSSProperties}>
                {x}
              </span>
            )
          })}
        </div>
        {!over && (
          <p className="nt-turn">
            {voting ? (
              <>
                Duyệt “<b>{s.ask}</b>” không?
              </>
            ) : (
              <>
                {myTurn ? 'Bạn' : <b style={{ color: color(s.turn) }}>{name(s.turn)}</b>} nối tiếp chữ “<b>{s.need}</b>”
              </>
            )}
          </p>
        )}
        {toast && (
          <div key={toast.id} className={`nt-toast nt-t-${toast.t}`} role="status">
            {toastText(toast)}
          </div>
        )}
      </div>

      {me >= 0 && !over && (
        <div className="nt-dock">
          <div className="nt-time" aria-hidden>
            <i className={hot ? 'nt-hot' : ''} style={{ transform: `scaleX(${Math.min(1, left / (voting ? VOTE_MS : s.limit)).toFixed(3)})` }} />
          </div>
          {iVote ? (
            <div className="nt-vote">
              <span>
                Duyệt “<b>{s.ask}</b>”?
              </span>
              <button {...keep} className="btn sm nt-yes" aria-pressed={s.votes[me] === 1} onClick={() => onAction({ t: 'vote', k: s.k, now: getNow(), yes: true })}>
                👍 Có
              </button>
              <button {...keep} className="btn sm nt-no" aria-pressed={s.votes[me] === 2} onClick={() => onAction({ t: 'vote', k: s.k, now: getNow(), yes: false })}>
                👎 Không
              </button>
            </div>
          ) : (
            <p className="nt-status">{status}</p>
          )}
          <form
            key="form"
            className="nt-form"
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            <span className="nt-need" key={need + slot}>
              {need}
            </span>
            <input
              ref={input}
              className={shake ? (shake % 2 ? 'nt-shake1' : 'nt-shake2') : ''}
              value={draft[slot]}
              maxLength={24}
              placeholder={hintWord ? `${hintWord[0]}… (${[...hintWord].length} chữ cái)` : 'gõ tiếng sau…'}
              aria-label={`Từ nối với ${need}`}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="send"
              onChange={(e) => {
                const v = e.target.value
                setDraft((x) => ({ ...x, [slot]: v }))
              }}
            />
            <button {...keep} type="submit" className="btn primary" disabled={!ready}>
              Nối
            </button>
          </form>
          <div className={`nt-msg ${msg?.bad ? 'nt-bad' : ''}`} role="status">
            {!ready ? 'Đang tải từ điển…' : msg?.text}
            {msg?.ask && msg.k === s.k && !voting && (
              <button
                {...keep}
                className="btn xs"
                onClick={() => {
                  onAction({ t: 'ask', k: s.k, now: getNow(), text: msg.ask! })
                  setMsg(null)
                }}
              >
                🙋 Xin cả bàn duyệt
              </button>
            )}
          </div>
          <div className="nt-tools">
            <span className="nt-energy" aria-label={`Năng lượng ${s.energy[me]}/${ENERGY_MAX}`}>
              {Array.from({ length: ENERGY_MAX }, (_, i) => (
                <i key={i} className={i < s.energy[me] ? 'nt-full' : ''} />
              ))}
              <span aria-hidden>🎁</span>
            </span>
            {[0, 1].map((i) => {
              const it = s.items[me][i] as Item | undefined
              if (!it) return <span key={i} className="nt-item nt-none" aria-hidden />
              return (
                <button key={i + it} {...keep} className="nt-item" title={ITEM[it].tip} disabled={!canUse(s, me, it, now)} onClick={() => onAction({ t: 'item', i: it, k: s.k, now: getNow() })}>
                  <span aria-hidden>{ITEM[it].icon}</span> {ITEM[it].name}
                </button>
              )
            })}
            <button {...keep} className="btn xs ghost nt-skip" disabled={myTurn} onClick={() => onAction({ t: 'skip', now: getNow() })}>
              Đổi chữ khác
            </button>
          </div>
        </div>
      )}

      {splats.map((i) => (
        <button key={i} {...keep} className={`nt-splat nt-sp${i}`} aria-label="Lau vết cà chua" onClick={() => setSplats((x) => x.filter((y) => y !== i))}>
          <Splat />
        </button>
      ))}

      {over && (
        <div className="nt-final">
          <h2>🏆 {name(ranking[0])} thắng!</h2>
          <p>Chuỗi dài nhất ván này: {s.best} từ</p>
          <ol>
            {ranking.map((p, i) => (
              <li key={p} style={{ '--sc': color(p) } as CSSProperties}>
                <b>{i + 1}</b>
                <span>{name(p)}</span>
                <em>
                  {s.words[p]} từ · dây phụ {s.sideN[p]}
                </em>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  )
}
