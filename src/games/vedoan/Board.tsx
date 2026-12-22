// Giao diện "Vẽ Vời Đoán Ý" (thuần hiển thị; hành động gửi qua onAction, nét vẽ qua onStroke/onClear/onUndo)
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import type { BoardProps } from '../types'
import { DrawCanvas } from './Canvas'
import { Critter } from './Critter'
import { CRITTER_NAMES, SEAT_DEEP, SEAT_TINTS } from './look'
import {
  DRAWER_PTS, MAX_GUESS_LEN, hintSlots, remainingMs, result, revealedAt, strokeKey,
  type FeedItem, type VDAction, type VDState,
} from './logic'
import { ERASER_SIZES, MAX_SIZE, MIN_SIZE, PALETTE, PALETTE_NAMES, SIZES, type Stroke, type Tool } from './strokes'
import { LEVEL_NAMES, levelOf } from './words'
import './vedoan.css'

export type VeDoanBoardProps = BoardProps<VDState, VDAction> & {
  strokes: Stroke[]
  onStroke(s: Stroke): void
  onClear(): void
  onUndo?(): void
  now: number
}

const TOOLS: { id: Tool; label: string; key: string; icon: ReactNode }[] = [
  { id: 'pen', label: 'Bút', key: 'B', icon: <path d="M5 19l1.5-5L16 4.5a2.1 2.1 0 013 3L9.5 17 5 19z M14 6.5l3 3" /> },
  { id: 'eraser', label: 'Tẩy', key: 'E', icon: <path d="M4 15.5l9-9a2 2 0 012.8 0l3.7 3.7a2 2 0 010 2.8L13 19.5H8L4 15.5z M8.5 11l5.5 5.5 M9 19.5h11" /> },
  { id: 'fill', label: 'Đổ màu', key: 'G', icon: <path d="M5 11l6-6 7 7-6 6a2 2 0 01-2.8 0L5 13.8A2 2 0 015 11z M11 5L8.5 2.5 M5 12h13 M20 15s1.8 2.2 1.8 3.4a1.8 1.8 0 01-3.6 0C18.2 17.2 20 15 20 15z" /> },
]

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width={22} height={22} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  )
}

function Ring({ left, total, warn }: { left: number; total: number; warn: boolean }) {
  const r = 19
  const C = 2 * Math.PI * r
  const f = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0
  return (
    <div className={`vd-ring ${warn ? 'vd-warn' : ''}`} role="timer" aria-label={`Còn ${Math.ceil(left / 1000)} giây`}>
      <svg viewBox="-25 -25 50 50" width={52} height={52} aria-hidden>
        <circle r={r} fill="#fff" stroke="#f0e2c4" strokeWidth={6} />
        <circle r={r} fill="none" stroke="currentColor" strokeWidth={6} strokeLinecap="round"
          strokeDasharray={C} strokeDashoffset={C * (1 - f)} transform="rotate(-90)" className="vd-ring-arc" />
      </svg>
      <b>{Math.ceil(left / 1000)}</b>
    </div>
  )
}

function Burst({ big }: { big: boolean }) {
  const bits = useMemo(() => Array.from({ length: big ? 22 : 12 }, (_, i) => ({
    a: (i / (big ? 22 : 12)) * 360 + (i % 3) * 7,
    d: (big ? 120 : 80) + ((i * 37) % 50),
    c: ['#f6c23e', '#e2483d', '#3ea65b', '#3b82c4', '#ffb3c1', '#cdb8f0'][i % 6],
    star: i % 2 === 0,
  })), [big])
  return (
    <div className="vd-burst" aria-hidden>
      {bits.map((b, i) => (
        <span key={i} className={b.star ? 'vd-star' : 'vd-dot'} style={{ '--a': `${b.a}deg`, '--d': `${b.d}px`, '--c': b.c } as CSSProperties} />
      ))}
    </div>
  )
}

function Confetti() {
  const bits = useMemo(() => Array.from({ length: 40 }, (_, i) => ({
    x: (i * 53) % 100,
    dl: ((i * 17) % 20) / 10,
    du: 2.6 + ((i * 7) % 10) / 6,
    c: ['#f6c23e', '#e2483d', '#3ea65b', '#3b82c4', '#ffb3c1', '#cdb8f0', '#f39a2b'][i % 7],
    r: (i * 29) % 360,
  })), [])
  return (
    <div className="vd-confetti" aria-hidden>
      {bits.map((b, i) => (
        <i key={i} style={{ left: `${b.x}%`, animationDelay: `${b.dl}s`, animationDuration: `${b.du}s`, background: b.c, '--r': `${b.r}deg` } as CSSProperties} />
      ))}
    </div>
  )
}

export function VeDoanBoard({ state: s, seats, mySeat, onAction, strokes, onStroke, onClear, onUndo, now }: VeDoanBoardProps) {
  const playing = s.players.includes(mySeat)
  const me = playing ? mySeat : -1
  const isDrawer = me >= 0 && me === s.drawer
  const over = s.phase === 'over'
  const name = (p: number) => seats[p]?.name || `${CRITTER_NAMES[p % 8]} ${p + 1}`
  const shown = (p: number) => (p === me ? 'Bạn' : name(p))
  const left = remainingMs(s, now)
  const iGuessed = me >= 0 && s.guessedBy[me] > 0
  const canAct = (p: number) => p === s.host || p === s.drawer

  // ---- công cụ vẽ
  const [tool, setTool] = useState<Tool>('pen')
  const [color, setColor] = useState(PALETTE[0])
  // bút và tẩy nhớ cỡ riêng; tẩy mặc định to để xoá nhanh
  const [penSize, setPenSize] = useState(SIZES[1])
  const [eraserSize, setEraserSize] = useState(ERASER_SIZES[2])
  const size = tool === 'eraser' ? eraserSize : penSize
  const presets = tool === 'eraser' ? ERASER_SIZES : SIZES
  const clampSize = (v: number) => Math.max(MIN_SIZE, Math.min(MAX_SIZE, Math.round(v)))
  const setSize = (v: number | ((v: number) => number)) => {
    const set = tool === 'eraser' ? setEraserSize : setPenSize
    set((old) => clampSize(typeof v === 'function' ? v(old) : v))
  }
  const [resetPending, setResetPending] = useState(0)
  const [confirmClear, setConfirmClear] = useState(false)
  const canDraw = isDrawer && s.phase === 'draw'

  useEffect(() => {
    if (!confirmClear) return
    const t = setTimeout(() => setConfirmClear(false), 2200)
    return () => clearTimeout(t)
  }, [confirmClear])

  const doClear = () => {
    if (!confirmClear) return setConfirmClear(true)
    setConfirmClear(false)
    setResetPending((x) => x + 1)
    onClear()
  }

  // Phím tắt cho người vẽ: B/E/G, [ ], 1-4, Ctrl/Cmd+Z
  useEffect(() => {
    if (!canDraw) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        onUndo?.()
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (k === 'b' || k === 'p') setTool('pen')
      else if (k === 'e') setTool('eraser')
      else if (k === 'g' || k === 'f') setTool('fill')
      else if (k === '[') setSize((v) => v - Math.max(2, Math.round(v * 0.2)))
      else if (k === ']') setSize((v) => v + Math.max(2, Math.round(v * 0.2)))
      else if (k >= '1' && k <= '4') setSize(presets[+k - 1])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // setSize/presets đổi theo công cụ đang cầm
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canDraw, onUndo, tool])

  // ---- đoán
  const [guess, setGuess] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const canGuess = me >= 0 && !isDrawer && s.phase === 'draw' && !iGuessed && left > 0
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const text = guess.trim()
    if (!text || !canGuess) return
    onAction({ t: 'guess', text: text.slice(0, MAX_GUESS_LEN), now })
    setGuess('')
  }
  useEffect(() => {
    if (canGuess && window.matchMedia?.('(pointer: fine)').matches) inputRef.current?.focus()
  }, [canGuess])

  // ---- hiệu ứng đoán đúng
  const turnKey = strokeKey(s)
  const [bursts, setBursts] = useState<{ id: number; seat: number; pts: number }[]>([])
  const seen = useRef({ key: turnKey, n: s.gotOrder.length })
  useEffect(() => {
    const prev = seen.current
    const n = s.gotOrder.length
    if (prev.key === turnKey && n > prev.n) {
      const fresh = s.gotOrder.slice(prev.n).map((p, i) => ({ id: Date.now() + i, seat: p, pts: s.guessedBy[p] }))
      setBursts((b) => [...b, ...fresh].slice(-4))
      fresh.forEach((f) => setTimeout(() => setBursts((b) => b.filter((x) => x.id !== f.id)), 1800))
    }
    seen.current = { key: turnKey, n }
  }, [turnKey, s.gotOrder, s.guessedBy])

  // ---- khung chat tự cuộn
  const feedRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = feedRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [s.feed.length, s.seq])

  // ---- thanh trên: gợi ý
  const revealed = revealedAt(s, now)
  const slots = s.word ? hintSlots(s.word, revealed) : []
  const seeWord = !!s.word && (isDrawer || iGuessed || s.phase === 'reveal')

  let topText: ReactNode
  if (over) topText = <span className="vd-top-msg">Kết thúc! 🎉</span>
  else if (s.phase === 'choose') topText = <span className="vd-top-msg">{isDrawer ? 'Chọn một từ để vẽ nhé!' : <>{shown(s.drawer)} đang chọn từ<span className="vd-dots" /></>}</span>
  else if (seeWord) topText = (
    <span className="vd-word-full">
      {isDrawer && s.phase === 'draw' && <small>Bạn vẽ:</small>}
      {s.word}
    </span>
  )
  else topText = (
    <span className="vd-hint" aria-label={`Gợi ý: ${slots.map((w) => w.length).join(' ')} chữ cái`}>
      {slots.map((w, wi) => (
        <span key={wi} className="vd-hint-word">
          {w.map((ch, ci) => <span key={ci} className={`vd-slot ${ch ? 'vd-open' : ''}`}>{ch ?? ''}</span>)}
          <sup>{w.length}</sup>
        </span>
      ))}
    </span>
  )

  const ranking = result(s)
  const lv = s.word ? levelOf(s.word) : 1

  // ---- render
  const feedLine = (f: FeedItem, i: number) => {
    const st = { '--seat': SEAT_DEEP[(f.seat + 8) % 8] } as CSSProperties
    if (f.sys === 'turn') return <li key={i} className="vd-f-sys">✏️ <b>{shown(f.seat)}</b> tới lượt vẽ</li>
    if (f.sys === 'reveal') return <li key={i} className="vd-f-reveal">Đáp án: <b>{f.text}</b></li>
    if (f.sys === 'skip') return <li key={i} className="vd-f-sys">⏭ Lượt của <b>{shown(f.seat)}</b> được bỏ qua</li>
    if (f.ok) return <li key={i} className="vd-f-ok" style={st}><span className="vd-f-check">✓</span> <b>{shown(f.seat)}</b> đã đoán đúng!</li>
    if (f.near) return (
      <li key={i} className="vd-f-near" style={st}>
        {f.seat === me ? <>🔥 Gần đúng rồi! Thử lại xem</> : <><b>{shown(f.seat)}</b> đang rất gần…</>}
      </li>
    )
    return <li key={i} className="vd-f-msg" style={st}><b>{shown(f.seat)}</b><span>{f.text}</span></li>
  }

  const inputPlaceholder = me < 0 ? 'Bạn đang xem' : isDrawer ? 'Bạn đang vẽ nè ✏️' : iGuessed ? 'Đúng rồi! Chờ mọi người nhé' : s.phase === 'draw' ? 'Nhập đáp án…' : 'Chờ lượt vẽ bắt đầu…'

  return (
    <div className={`vd-root vd-phase-${s.phase} ${canDraw ? 'vd-drawer' : ''}`}>
      <header className="vd-top">
        <div className="vd-round">
          <small>Vòng</small>
          <b>{s.round}<i>/{s.rounds}</i></b>
        </div>
        <div className="vd-top-mid">{topText}</div>
        {!over && <Ring left={left} total={s.dur} warn={s.phase === 'draw' && left < 10_000} />}
      </header>

      <div className="vd-main">
        <aside className="vd-players" aria-label="Người chơi">
          <div className="vd-players-in">
          {s.players.map((p) => {
            const got = s.guessedBy[p] > 0 && (s.phase === 'draw' || s.phase === 'reveal')
            const drawing = p === s.drawer && !over
            return (
              <div key={p} className={`vd-pl ${drawing ? 'vd-drawing' : ''} ${got ? 'vd-got' : ''} ${p === me ? 'vd-me' : ''}`}
                style={{ '--tint': SEAT_TINTS[p % 8], '--deep': SEAT_DEEP[p % 8] } as CSSProperties}>
                <div className="vd-av">
                  <Critter seat={p} size={40} />
                  {drawing && <span className="vd-badge vd-pencil" title="Đang vẽ">✏️</span>}
                  {got && <span className="vd-badge vd-check" title="Đã đoán đúng">✓</span>}
                </div>
                <div className="vd-pl-info">
                  <b>{shown(p)}{seats[p]?.bot ? ' 🤖' : ''}</b>
                  <small>{s.scores[p]} điểm</small>
                </div>
                {s.phase === 'reveal' && s.gained[p] > 0 && <span className="vd-gain">+{s.gained[p]}</span>}
              </div>
            )
          })}
          </div>
        </aside>

        <section className="vd-stage">
          <div className="vd-frame">
            <span className="vd-tape vd-tape-l" aria-hidden />
            <span className="vd-tape vd-tape-r" aria-hidden />
            <DrawCanvas strokes={strokes} canDraw={canDraw} seat={me} tool={tool} color={color} size={size}
              onStroke={onStroke} resetPending={resetPending} locked={left <= 0} />

            {s.phase === 'choose' && (
              <div className="vd-overlay vd-choose">
                {isDrawer ? (
                  <>
                    <h3>Chọn từ bạn muốn vẽ</h3>
                    <div className="vd-cards">
                      {s.options.map((w, i) => {
                        const l = levelOf(w)
                        return (
                          <button key={w + i} type="button" className={`vd-card vd-lv${l}`} style={{ '--i': i } as CSSProperties}
                            onClick={() => onAction({ t: 'choose', i, now })}>
                            <span className="vd-lv">{LEVEL_NAMES[l]}</span>
                            <b>{w}</b>
                          </button>
                        )
                      })}
                    </div>
                    <p className="vd-sub">Không chọn thì sau {Math.ceil(left / 1000)} giây máy sẽ chọn giúp bạn.</p>
                  </>
                ) : (
                  <div className="vd-wait">
                    <div className="vd-wait-av"><Critter seat={s.drawer} size={84} /></div>
                    <b>{shown(s.drawer)} đang chọn từ<span className="vd-dots" /></b>
                    <p className="vd-sub">Chuẩn bị đoán nhé!</p>
                  </div>
                )}
              </div>
            )}

            {s.phase === 'reveal' && (
              <div className="vd-overlay vd-reveal">
                <div className="vd-reveal-card">
                  {s.word ? (
                    <>
                      <small>Đáp án là</small>
                      <h2>{s.word}</h2>
                      <span className={`vd-lv vd-lv${lv}`}>{LEVEL_NAMES[lv]}</span>
                    </>
                  ) : <h2 className="vd-skipped">Lượt này được bỏ qua</h2>}
                  {s.gotOrder.length ? (
                    <ul className="vd-gains">
                      {s.players.filter((p) => s.gained[p] > 0).sort((a, b) => s.gained[b] - s.gained[a]).map((p, i) => (
                        <li key={p} style={{ '--i': i } as CSSProperties}>
                          <Critter seat={p} size={28} /> <span>{shown(p)}{p === s.drawer ? ' ✏️' : ''}</span> <b>+{s.gained[p]}</b>
                        </li>
                      ))}
                    </ul>
                  ) : s.word ? <p className="vd-sub">Chưa ai đoán ra 😅 Lượt sau cố lên!</p> : null}
                </div>
              </div>
            )}

            {over && ranking && (
              <div className="vd-overlay vd-over-screen">
                <Confetti />
                <h2>Bảng vàng 🏆</h2>
                <div className="vd-podium">
                  {[1, 0, 2].map((rank) => {
                    const p = ranking[rank]
                    if (p === undefined) return <div key={rank} className="vd-pod vd-pod-empty" />
                    return (
                      <div key={rank} className={`vd-pod vd-pod-${rank + 1}`} style={{ '--tint': SEAT_TINTS[p % 8], '--deep': SEAT_DEEP[p % 8] } as CSSProperties}>
                        {rank === 0 && <span className="vd-crown" aria-hidden>👑</span>}
                        <Critter seat={p} size={rank === 0 ? 64 : 50} />
                        <b>{shown(p)}</b>
                        <div className="vd-block"><span>{rank + 1}</span><small>{s.scores[p]} điểm</small></div>
                      </div>
                    )
                  })}
                </div>
                {ranking.length > 3 && (
                  <ol className="vd-rest" start={4}>
                    {ranking.slice(3).map((p) => <li key={p}><Critter seat={p} size={24} /> <span>{shown(p)}</span> <b>{s.scores[p]}</b></li>)}
                  </ol>
                )}
              </div>
            )}

            {bursts.map((b) => (
              <div key={b.id} className={`vd-pop ${b.seat === me ? 'vd-pop-me' : ''}`}>
                <Burst big={b.seat === me} />
                <div className="vd-pop-chip" style={{ '--deep': SEAT_DEEP[b.seat % 8] } as CSSProperties}>
                  {b.seat === me ? <>Chính xác! <b>+{b.pts}</b></> : <><b>{shown(b.seat)}</b> đoán đúng! {isDrawer && <em>+{DRAWER_PTS}</em>}</>}
                </div>
              </div>
            ))}
          </div>

          {canDraw && (
            <div className="vd-toolbar" role="toolbar" aria-label="Công cụ vẽ">
              <div className="vd-tb-row">
                {TOOLS.map((t) => (
                  <button key={t.id} type="button" className={`vd-tool ${tool === t.id ? 'vd-on' : ''}`} aria-pressed={tool === t.id}
                    title={`${t.label} (${t.key})`} onClick={() => setTool(t.id)}>
                    <Icon>{t.icon}</Icon>
                  </button>
                ))}
                <span className="vd-sep" />
                {presets.map((z, i) => (
                  <button key={z} type="button" className={`vd-size ${size === z ? 'vd-on' : ''}`} aria-pressed={size === z}
                    title={`${tool === 'eraser' ? 'Tẩy' : 'Bút'} cỡ ${z} (${i + 1})`} onClick={() => setSize(z)}>
                    <i style={{ width: 5 + i * 5, height: 5 + i * 5, background: tool === 'eraser' ? '#c9b693' : color }} />
                  </button>
                ))}
                <span className="vd-sep" />
                {onUndo && (
                  <button type="button" className="vd-tool" title="Hoàn tác (Ctrl+Z)" onClick={onUndo}>
                    <Icon><path d="M9 14L4 9l5-5 M4 9h10.5a5.5 5.5 0 010 11H11" /></Icon>
                  </button>
                )}
                <button type="button" className={`vd-tool vd-clear ${confirmClear ? 'vd-confirm' : ''}`} title="Xoá hết" onClick={doClear}>
                  {confirmClear ? <span>Xoá?</span> : <Icon><path d="M4 7h16 M9 7V4.5h6V7 M6.5 7l1 13h9l1-13 M10 11v5 M14 11v5" /></Icon>}
                </button>
              </div>
              <div className="vd-tb-row vd-size-row">
                <label className="vd-slider" title="Kéo để chỉnh cỡ ([ ] trên bàn phím)">
                  <span className="vd-slider-dot" aria-hidden
                    style={{ width: 6 + (size / MAX_SIZE) * 22, height: 6 + (size / MAX_SIZE) * 22, background: tool === 'eraser' ? '#c9b693' : color }} />
                  <input type="range" min={MIN_SIZE} max={MAX_SIZE} step={1} value={size}
                    aria-label={tool === 'eraser' ? 'Cỡ tẩy' : 'Cỡ bút'} onChange={(e) => setSize(Number(e.target.value))} />
                  <b>{size}</b>
                </label>
              </div>
              <div className="vd-tb-row vd-colors">
                {PALETTE.map((c, i) => (
                  <button key={c} type="button" className={`vd-swatch ${color === c ? 'vd-on' : ''}`} aria-pressed={color === c}
                    title={PALETTE_NAMES[i]} aria-label={PALETTE_NAMES[i]} style={{ '--sw': c } as CSSProperties}
                    onClick={() => { setColor(c); if (tool === 'eraser') setTool('pen') }} />
                ))}
              </div>
            </div>
          )}
          {isDrawer && s.phase === 'draw' && (
            <p className="vd-tip">Mẹo: B bút · E tẩy (cỡ to xoá nhanh) · G đổ màu · [ ] hoặc thanh kéo để đổi cỡ · Ctrl+Z hoàn tác</p>
          )}
        </section>

        <aside className="vd-chat" aria-label="Đoán">
          <div className="vd-chat-in">
          <form className="vd-guess" onSubmit={submit}>
            <input ref={inputRef} value={guess} onChange={(e) => setGuess(e.target.value)} maxLength={MAX_GUESS_LEN}
              placeholder={inputPlaceholder} disabled={!canGuess} enterKeyHint="send" autoComplete="off" autoCorrect="off"
              spellCheck={false} aria-label="Nhập đáp án" />
            <button type="submit" className="vd-send" disabled={!canGuess || !guess.trim()} aria-label="Gửi">
              <Icon><path d="M4 12l16-8-6 16-2.5-6.5L4 12z" /></Icon>
            </button>
          </form>
          <div className="vd-feed" ref={feedRef}>
            <ul>{s.feed.map(feedLine)}</ul>
          </div>
          {me >= 0 && !over && canAct(me) && (s.phase !== 'reveal' || me === s.host) && (
            <button type="button" className="btn sm ghost vd-skip" onClick={() => onAction({ t: 'skip', now })}>
              {s.phase === 'reveal' ? 'Sang lượt tiếp ⏭' : isDrawer ? 'Bỏ lượt vẽ ⏭' : 'Bỏ qua lượt này ⏭'}
            </button>
          )}
          </div>
        </aside>
      </div>
    </div>
  )
}

export default VeDoanBoard
