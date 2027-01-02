// Màn bán hàng: hẻm và khách ở trên, bếp than, thớt, khay món ở dưới
import { useCallback, useEffect, useRef, useState } from 'react'
import { sfx, setMuted, useMuted } from '../../sound'
import { Awning, EggPan, Food, LoafTop, OpenLoaf, Person, Rooster, Street } from './art'
import { GOODS, NOTES, REGULARS, TOPS, TOP_NAME, type Good, type Top } from './data'
import * as E from './engine'

const SOUND: Partial<Record<E.Fx['kind'], () => void>> = {
  sizzle: sfx.sizzle, crisp: sfx.turn, burn: sfx.wrong, add: sfx.plop, arrive: sfx.step, left: sfx.kick, ting: sfx.ting, coins: sfx.coins, wrong: sfx.wrong, alarm: sfx.splash, saved: sfx.home, hit: sfx.pock, give: sfx.crunch,
}
const NOTE_COLOR: Record<number, string> = { 1: '#b8a98c', 2: '#b98a5e', 5: '#6f9cc4', 10: '#c9a63f', 20: '#4f8fd0', 50: '#d97a93', 100: '#5da56b', 200: '#c4674a' }

const TROUBLE = {
  mua: { head: 'Mưa rồi, kéo bạt!', act: 'Kéo' },
  xe: { head: 'Xe trật tự tới, dẹp vô hẻm!', act: 'Đẩy xe' },
  ga: { head: 'Gà ông Tám rình ổ bánh!', act: 'Đuổi' },
}

interface Pop {
  id: number
  kind: 'money' | 'loaf' | 'cup'
  seat: number
  text?: string
}

/** Ngày đầu có lời nhắc theo từng bước, lấy thẳng từ tình hình trên quầy */
function coach(s: E.Shift): { text: string; at: string } | null {
  if (s.shop.day > 1 || s.tally.served >= 3 || s.trouble) return null
  const pay = s.seats.findIndex((c) => c?.phase === 'pay')
  if (pay >= 0) return { text: 'Chạm vào khách để tính tiền', at: 'seat' + pay }
  const i = s.seats.findIndex((c) => c?.phase === 'wait')
  if (!s.build) {
    const g = s.grill.findIndex(Boolean)
    if (g < 0) return { text: 'Chạm giỏ bánh để nướng một ổ', at: 'basket' }
    return E.toastOf(s.grill[g]!.t) === 'mem' ? { text: 'Đợi bánh vàng giòn', at: '' } : { text: 'Giòn rồi, chạm để lấy ra thớt', at: 'grill' + g }
  }
  if (i < 0) return { text: 'Đợi khách tới', at: '' }
  const want = s.seats[i]!.items[0].tops!
  const wrong = s.build.tops.find((t) => !want.includes(t))
  if (wrong) return { text: `Khách không gọi ${TOP_NAME[wrong]}, chạm lại để gắp ra`, at: wrong }
  const next = want.find((t) => !s.build!.tops.includes(t))
  return next ? { text: `Phiếu có ${TOP_NAME[next]}, chạm để kẹp`, at: next } : { text: 'Đủ món, chạm vào khách để đưa', at: 'seat' + i }
}

export function Stall({ shift: s, onEnd, onQuit }: { shift: E.Shift; onEnd: (s: E.Shift) => void; onQuit: () => void }) {
  const [, draw] = useState(0)
  const [pause, setPause] = useState(false)
  const [note, setNote] = useState<{ text: string; bad?: boolean; id: number } | null>(null)
  const [pops, setPops] = useState<Pop[]>([])
  const [payId, setPayId] = useState<number | null>(null)
  const nextPop = useRef(1)
  const ended = useRef(false)
  const muted = useMuted()

  /** Phát tiếng, hiện chữ cho những gì vừa xảy ra */
  const flush = useCallback(() => {
    if (!s.fx.length) return
    const list = s.fx
    s.fx = []
    const add: Pop[] = []
    for (const f of list) {
      SOUND[f.kind]?.()
      if (f.kind === 'say') setNote({ text: f.text, bad: f.bad, id: nextPop.current++ })
      if (f.kind === 'money') add.push({ id: nextPop.current++, kind: 'money', seat: f.seat, text: `+${f.amount}k` })
      if (f.kind === 'give') add.push({ id: nextPop.current++, kind: f.drink ? 'cup' : 'loaf', seat: f.seat })
    }
    if (add.length) setPops((p) => [...p.slice(-6), ...add])
  }, [s])

  // cho bài thử đọc tình hình trên quầy (e2e/banhmi.mjs)
  useEffect(() => {
    ;(window as unknown as { __bmShift?: E.Shift }).__bmShift = s
  }, [s])

  useEffect(() => {
    if (pause) return
    let raf = 0
    let last = performance.now()
    let shown = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      // quay lại sau khi ẩn tab thì chỉ tính một nhịp ngắn
      E.tick(s, Math.min(0.1, (now - last) / 1000))
      last = now
      flush()
      if (now - shown > 60) {
        shown = now
        draw((n) => n + 1)
      }
      if (s.over && !ended.current) {
        ended.current = true
        onEnd(s)
      }
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [s, pause, onEnd, flush])
  useEffect(() => {
    const hide = () => document.visibilityState === 'hidden' && setPause(true)
    document.addEventListener('visibilitychange', hide)
    return () => document.removeEventListener('visibilitychange', hide)
  }, [])
  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(null), 2200)
    return () => clearTimeout(t)
  }, [note])

  const act = (f: () => void) => () => {
    if (pause) return
    f()
    flush()
    draw((n) => n + 1)
  }
  const paySeat = s.seats.findIndex((c) => c && c.id === payId && c.phase === 'pay')
  const tip = paySeat < 0 ? coach(s) : null
  const hot = (at: string) => (tip?.at === at ? ' bm-hot' : '')
  const left = Math.max(0, 1 - s.t / s.day.length)

  const bin = (t: Top | 'cafe') => {
    const g = (t === 'cafe' || t === 'cha' || t === 'trung' || t === 'xiu' ? t : null) as Good | null
    if (g && GOODS[g].from > s.shop.day)
      return (
        <div key={t} className="bm-bin lock">
          <Food id={t} />
          <span>Ngày {GOODS[g].from}</span>
        </div>
      )
    const inside = t !== 'cafe' && !!s.build?.tops.includes(t)
    return (
      <button key={t} type="button" data-at={t} className={'bm-bin' + (inside ? ' in' : '') + hot(t)} onClick={act(() => (t === 'cafe' ? E.pourCafe(s) : E.addTop(s, t)))}>
        <Food id={t} />
        <span>{t === 'cafe' ? 'cà phê' : t === 'trung' ? 'trứng' : TOP_NAME[t]}</span>
        {g && <i className={s.stock[g] ? '' : 'out'}>{s.stock[g] || 'hết'}</i>}
      </button>
    )
  }

  return (
    <div className="bm-stall" data-left={left}>
      <div className="bm-scene">
        <Street cold={s.day.news.weather === 'lanh'} wet={s.raining} />
        {s.raining && <div className="bm-rain" />}
        <Awning name={s.shop.name} />
        <div className="bm-hud">
          <span className="bm-cash">{s.cash}k</span>
          <span className="bm-clock" aria-label="Thời gian còn lại"><i style={{ width: `${left * 100}%` }} /></span>
          <span className="bm-wait">{s.queue.length ? `Còn ${s.queue.length} khách` : 'Khách cuối'}</span>
          <button type="button" onClick={() => setPause(true)} aria-label="Tạm dừng">II</button>
        </div>
        <div className="bm-seats">
          {s.seats.map((c, i) => (
            <Seat key={c ? c.id : 'x' + i} c={c} i={i} hot={hot('seat' + i)} match={s.shop.day <= 2 && !!s.build && !!c && c.phase === 'wait' && c.items.some((x) => x.tops && !x.done && x.tops.length === s.build!.tops.length && x.tops.every((t) => s.build!.tops.includes(t)))}
              onClick={act(() => (c?.phase === 'pay' ? setPayId(c.id) : E.tapSeat(s, i)))} />
          ))}
        </div>
        <div className="bm-ledge" />
        {s.tally.streak >= 3 && <div key={s.tally.streak} className="bm-streak">Mát tay ×{s.tally.streak}</div>}
        {s.trouble && (
          <div className={'bm-trouble ' + s.trouble.kind} role="alert">
            {s.trouble.kind === 'ga' && <span className="bm-rooster"><Rooster /></span>}
            <b>{TROUBLE[s.trouble.kind].head}</b>
            <button type="button" className="btn primary" onClick={act(() => E.tapTrouble(s))}>
              {TROUBLE[s.trouble.kind].act} {s.trouble.taps}/{s.trouble.need}
            </button>
            <i style={{ width: `${(s.trouble.left / 8) * 100}%` }} />
          </div>
        )}
      </div>

      <div className="bm-bench">
        <div className="bm-line" role="status">{note ? <span key={note.id} className={note.bad ? 'bad' : ''}>{note.text}</span> : tip ? <span className="coach">{tip.text}</span> : null}</div>
        <div className="bm-fire">
          <button type="button" data-at="basket" className={'bm-basket' + hot('basket')} onClick={act(() => E.putLoaf(s))} aria-label={`Nướng một ổ, còn ${s.stock.banh}`}>
            <Food id="banh" size={52} />
            <i className={s.stock.banh ? '' : 'out'}>{s.stock.banh || 'hết'}</i>
          </button>
          <div className="bm-grill">
            {s.grill.map((l, i) => (
              <button key={i} type="button" data-at={'grill' + i} className={'bm-slot' + hot('grill' + i)} onClick={act(() => (l ? E.tapGrill(s, i) : E.putLoaf(s)))} aria-label={l ? `Bánh ${{ mem: 'chưa giòn', gion: 'giòn', chay: 'cháy' }[E.toastOf(l.t)]}` : 'Chỗ nướng trống'}>
                {l && <LoafTop t={l.t} />}
                {l && <Doing t={l.t} ready={E.CRISP} burn={E.BURN} />}
              </button>
            ))}
          </div>
          {s.shop.day >= GOODS.trung.from &&
            s.pan.map((e, i) => (
              <button key={i} type="button" data-at={'pan' + i} className="bm-panbtn" onClick={act(() => E.tapPan(s, i))} aria-label={e ? `Trứng ${{ song: 'chưa chín', chin: 'chín', chay: 'cháy' }[E.eggOf(e.t)]}` : 'Chảo trống'}>
                <EggPan t={e ? e.t : null} />
                {e && <Doing t={e.t} ready={E.EGG} burn={E.EGG_BURN} />}
              </button>
            ))}
        </div>
        {paySeat >= 0 ? (
          <Pay key={payId} s={s} seat={paySeat} act={act} close={() => setPayId(null)} />
        ) : (
          <>
            <div className={'bm-board' + (s.tray.length ? ' trayed' : '')}>
              {s.build ? (
                <>
                  <OpenLoaf toast={s.build.toast} tops={s.build.tops} />
                  <button type="button" className="bm-dump" onClick={act(() => E.dumpBuild(s))}>Bỏ ổ này</button>
                </>
              ) : (
                <p>Lấy bánh nướng xong ra đây</p>
              )}
              {s.tray.length > 0 && (
                <div className="bm-tray">
                  {s.tray.map((l, i) => (
                    <button key={i} type="button" onClick={act(() => E.tapTray(s, i))} aria-label={l ? 'Lấy ổ giữ nóng' : 'Khay giữ nóng trống'}>
                      {l && <LoafTop t={l === 'gion' ? E.CRISP : 0} />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="bm-bins">{[...TOPS, 'cafe' as const].map(bin)}</div>
          </>
        )}
      </div>

      <div className="bm-pops" aria-hidden>
        {pops.map((p) => (
          <span key={p.id} className={'bm-pop ' + p.kind} style={{ ['--x' as string]: `${((p.seat + 0.5) / E.SEATS) * 100}%` }} onAnimationEnd={() => setPops((x) => x.filter((q) => q.id !== p.id))}>
            {p.kind === 'money' ? p.text : <Food id={p.kind === 'cup' ? 'cafe' : 'banh'} size={64} />}
          </span>
        ))}
      </div>

      {pause && (
        <div className="bm-pause">
          <div className="bm-box">
            <h3>Nghỉ tay chút</h3>
            <button type="button" className="btn primary big" onClick={() => setPause(false)}>Bán tiếp</button>
            <button type="button" className="btn" onClick={() => setMuted(!muted)}>{muted ? 'Mở tiếng' : 'Tắt tiếng'}</button>
            <button type="button" className="btn" onClick={onQuit}>Nghỉ bán, về nhà</button>
            <small>Về nhà giữa buổi thì ngày này tính lại từ sáng.</small>
          </div>
        </div>
      )}
    </div>
  )
}

/** Thanh chín: phần xanh là lúc lấy ra được */
function Doing({ t, ready, burn }: { t: number; ready: number; burn: number }) {
  return (
    <span className="bm-doing" style={{ ['--r' as string]: `${(ready / burn) * 100}%` }}>
      <i style={{ left: `${Math.min(100, (t / burn) * 100)}%` }} />
    </span>
  )
}

function Seat({ c, i, hot, match, onClick }: { c: E.Customer | null; i: number; hot: string; match: boolean; onClick: () => void }) {
  if (!c) return <div className="bm-seat" />
  const reg = REGULARS.find((r) => r.id === c.reg)
  const mood = c.phase === 'wait' ? (c.patience < 0.25 ? 'sad' : c.patience > 0.75 ? 'happy' : 'ok') : c.mood
  return (
    <button type="button" data-at={'seat' + i} className={`bm-seat has ${c.phase}${c.phase === 'gone' ? (c.mood === 'sad' ? ' mad' : ' glad') : ''}${hot}`} onClick={onClick} aria-label={`${reg?.name ?? 'Khách'}: ${c.say || c.ask}`}>
      {c.sayT > 0 ? (
        <span className="bm-bubble talk">{c.say}</span>
      ) : c.phase === 'pay' ? (
        <span className="bm-bubble cash">{c.pay!.by === 'tien' ? <>Gửi <b>{c.pay!.given}k</b></> : c.pay!.by === 'qr' ? 'Chuyển khoản nha' : 'Cho ông ghi sổ nghen'}</span>
      ) : c.phase === 'wait' ? (
        <span className={'bm-bubble' + (match ? ' match' : '')}>
          <small>{c.ask}</small>
          {c.hidden ? (
            <em>?</em>
          ) : (
            <span className={'bm-order' + (c.items.some((x) => !x.tops) ? ' row' : '')}>
              {c.items.map((it, k) => (
                <span key={k} className={'bm-ticket' + (it.tops ? '' : ' cup') + (it.done ? ' done' : '')}>{it.tops ? it.tops.map((t) => <Food key={t} id={t} size={24} />) : <Food id="cafe" size={24} />}</span>
              ))}
            </span>
          )}
        </span>
      ) : null}
      <span className="bm-body">
        <Person look={c.look} shirt={c.shirt} mood={mood} />
        {reg && <span className="bm-tag">{reg.name}</span>}
      </span>
      {c.phase === 'wait' && <span className={'bm-pat' + (c.patience < 0.3 ? ' low' : '')}><i style={{ width: `${c.patience * 100}%` }} /></span>}
    </button>
  )
}

/** Khung tính tiền, che thớt và khay món nhưng vẫn thấy bếp đang nướng */
function Pay({ s, seat, act, close }: { s: E.Shift; seat: number; act: (f: () => void) => () => void; close: () => void }) {
  const [given, setGiven] = useState<number[]>([])
  const c = s.seats[seat]!
  const sum = given.reduce((a, b) => a + b, 0)
  const pay = c.pay!
  const loa = E.has(s.shop, 'loa')
  const back = <button type="button" className="btn sm bm-later" onClick={close}>Để sau</button>
  if (pay.by === 'so')
    return (
      <div className="bm-pay">
        <p>Của ông hết <b>{c.due}k</b>. Ông Tám xin ghi sổ, tối mai trả.</p>
        <div className="bm-pay-act">
          <button type="button" className="btn primary" onClick={act(() => E.answerDebt(s, seat, true))}>Dạ, con ghi</button>
          <button type="button" className="btn" onClick={act(() => E.answerDebt(s, seat, false))}>Ông trả giùm con</button>
        </div>
        {back}
      </div>
    )
  if (pay.by === 'qr')
    return (
      <div className="bm-pay">
        <p>Bánh hết <b>{c.due}k</b></p>
        <div className="bm-phone">
          <small>Đã chuyển thành công</small>
          <b>{pay.given}.000đ</b>
        </div>
        {loa && <p className="bm-loa">🔔 {pay.given === c.due ? 'Loa báo: nhận đủ tiền' : `Loa báo: thiếu ${c.due - pay.given}k`}</p>}
        <div className="bm-pay-act">
          <button type="button" className="btn primary" onClick={act(() => E.checkQr(s, seat, true))}>Đủ rồi, cảm ơn</button>
          <button type="button" className="btn" onClick={act(() => E.checkQr(s, seat, false))}>Hình như thiếu</button>
        </div>
        {back}
      </div>
    )
  const even = pay.given === c.due
  return (
    <div className="bm-pay cash">
      <div className="bm-bill">
        <span>Bánh <b>{c.due}k</b></span>
        <span>Khách đưa <b>{pay.given}k</b></span>
        <span className="sum">Đang thối <b>{sum}k</b></span>
      </div>
      {s.shop.day === 1 && !even && <p className="bm-help">{pay.given} − {c.due} = thối {pay.given - c.due}k</p>}
      <div className="bm-notes">
        {NOTES.map((n) => (
          <button key={n} type="button" data-note={n} style={{ ['--n' as string]: NOTE_COLOR[n] }} onClick={act(() => (sfx.step(), setGiven((g) => (g.length < 14 ? [...g, n] : g))))}>
            {n}k
          </button>
        ))}
      </div>
      <div className="bm-pay-act">
        <button type="button" className="btn" disabled={!sum} onClick={() => setGiven([])}>Đếm lại</button>
        <button type="button" className="btn primary" onClick={act(() => E.giveChange(s, seat, sum) === 'thieu' && setGiven([]))}>{sum ? `Thối ${sum}k` : 'Khỏi thối'}</button>
      </div>
      {back}
    </div>
  )
}
