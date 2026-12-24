// Màn chơi "Tỉ Phú Xuyên Việt": bàn cờ, xúc xắc, thẻ, đấu giá, oẳn tù tì. Chỉ hiển thị, mọi thao tác gửi qua onAction.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Confetti } from '../../Confetti'
import { Dice } from '../../Dice'
import { sfx } from '../../sound'
import type { BoardProps } from '../types'
import { Avatar, Landmark, SEAT_COLORS } from './Art'
import { BoardView } from './BoardView'
import {
  BAIL, byRoad, CARD_MS, DICE_MS, DUEL_MS, EMOTES, GUESS_PAY, LIMIT, REVIVE_NEED, SETS_TO_WIN, buildCost, canBid, canBuild, duelWinner, fareOf, fullGroup, isRush, maxBuild, minBid, rentAt, rentOf, rentWhy, result, sellPrice, setsOf, stallRents, stepMs, tilesOf,
  takePrice, waiting, worth, type TPAction, type TPState,
} from './logic'
import { CARDS, LEVEL_NAMES, N, groupTiles, zoneOf } from './map'
import './tiphu.css'

type Act = TPAction extends infer A ? (A extends { now: number } ? Omit<A, 'now'> : never) : never
const HANDS = [{ e: '✌️', n: 'Kéo' }, { e: '✊', n: 'Búa' }, { e: '✋', n: 'Bao' }]
const GUESSES = [{ g: 1, n: 'Nhỏ', d: '2–6' }, { g: 2, n: 'Đúng 7', d: 'khó' }, { g: 3, n: 'Lớn', d: '8–12' }]
const xu = (n: number) => n.toLocaleString('vi-VN')

/** Trạng thái đang được phép hiện: giữ bản cũ tới khi hoạt cảnh của bản mới chạy xong */
function useSettled(s: TPState, getNow: () => number): TPState {
  const [shown, setShown] = useState(s)
  useEffect(() => {
    const wait = s.t0 - getNow()
    if (wait <= 0) {
      setShown(s)
      return
    }
    const t = setTimeout(() => setShown(s), wait)
    return () => clearTimeout(t)
  }, [s, getNow])
  return s.t0 <= getNow() ? s : shown
}

/** Lắc xúc xắc: giữ nút để lắc, thả tay để đổ. Kết quả ngẫu nhiên, giữ lâu hay mau đều như nhau */
function RollButton({ onRoll }: { onRoll: () => void }) {
  const [hold, setHold] = useState(false)
  const [done, setDone] = useState(false)
  // máy chủ không nhận (mạng chập chờn) thì cho bấm lại
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setDone(false), 2500)
    return () => clearTimeout(t)
  }, [done])
  useEffect(() => {
    if (!hold) return
    const t = setInterval(() => sfx.step(), 130)
    return () => clearInterval(t)
  }, [hold])
  const go = () => {
    setHold(false)
    if (done) return
    setDone(true)
    onRoll()
  }
  return (
    <button
      className={'btn primary tp-roll' + (hold ? ' tp-shake' : '')}
      disabled={done}
      onPointerDown={() => setHold(true)}
      onPointerUp={go}
      onPointerLeave={() => setHold(false)}
      onPointerCancel={() => setHold(false)}
      onContextMenu={(e) => e.preventDefault()}
      onClick={go}
    >
      {hold ? '🎲 Thả tay để đổ!' : '🎲 Giữ để lắc'}
    </button>
  )
}

/** Các dòng nhật ký mới có thêm so với trạng thái trước */
function newLines(p: string[], v: string[]): string[] {
  for (let k = 0; k <= v.length; k++) {
    const kept = v.slice(0, v.length - k)
    if (kept.every((l, i) => l === p[p.length - kept.length + i])) return v.slice(v.length - k)
  }
  return []
}
/** Ghi tên người chơi vào chỗ @ghế */
const withNames = (line: string, names: string[], tint = true) =>
  line.split(/(@\d)/).map((x, k) => (/^@\d$/.test(x) ? <b key={k} style={tint ? { color: SEAT_COLORS[Number(x[1])] } : undefined}>{names[Number(x[1])]}</b> : x))
const NEWS_MS = 6000
interface Big {
  text: string
  color: string
  alone: boolean // tự nó đủ nghĩa, khỏi kèm dòng nhật ký
}
/** Chuyện lớn vừa xảy ra, báo bằng chữ to: phá sản, đủ vùng, mua đất, xây nhà, trả tiền nhiều */
function headline(p: TPState, v: TPState): Big | null {
  const tiles = tilesOf(v)
  const lost = v.order.find((q) => v.out[q] && !p.out[q])
  if (lost !== undefined) return { text: `@${lost} phá sản!`, color: '#5b5560', alone: false }
  const bought = v.own.findIndex((o, i) => o >= 0 && o !== p.own[i])
  if (bought >= 0) {
    const o = v.own[bought]
    const full = tiles[bought].k === 'land' && fullGroup(v, o, tiles[bought].g)
    return { text: full ? `@${o} đủ vùng ${zoneOf(v.map, bought)?.name}! ★` : `@${o} mua ${tiles[bought].name}!`, color: SEAT_COLORS[o], alone: !full }
  }
  const built = v.lvl.findIndex((l, i) => l > p.lvl[i] && v.own[i] >= 0)
  if (built >= 0) return { text: `@${v.own[built]} xây ${LEVEL_NAMES[v.lvl[built]].toLowerCase()} ở ${tiles[built].name}!`, color: SEAT_COLORS[v.own[built]], alone: true }
  const paid = v.order.map((q) => ({ q, d: p.cash[q] - v.cash[q] })).sort((a, b) => b.d - a.d)[0]
  return paid && paid.d >= 100 ? { text: `@${paid.q} mất ${xu(paid.d)} xu`, color: '#C2321F', alone: false } : null
}

/** Giấy tờ của một ô */
function Deed({ s, tile, names, onClose }: { s: TPState; tile: number; names: string[]; onClose?: () => void }) {
  const tiles = tilesOf(s)
  const t = tiles[tile]
  const o = s.own[tile]
  const zone = zoneOf(s.map, tile)
  const mate = groupTiles(s.map, t.g).find((i) => i !== tile)
  const full = o >= 0 && fullGroup(s, o, t.g)
  return (
    <div className="tp-deed" style={{ '--g': SEAT_COLORS[o] ?? '#C9A46A' } as CSSProperties}>
      <header>
        <svg viewBox="-24 -44 48 50" width={44} height={46} aria-hidden>
          <Landmark map={s.map} tile={tile} />
        </svg>
        <span>
          <b>{t.name}</b>
          <small>{zone ? zone.icon + (t.k === 'land' ? ' Vùng ' : ' ') + zone.name : 'Ô đặc biệt'}</small>
        </span>
        {onClose && (
          <button className="tp-x" onClick={onClose} aria-label="Đóng">
            ✕
          </button>
        )}
      </header>
      {t.k === 'land' && (
        <ul>
          {LEVEL_NAMES.map((n, l) => (
            <li key={n} className={o >= 0 && s.lvl[tile] === l ? 'on' : ''}>
              <span>{n}</span>
              <b>{xu(rentAt(s, t.price, l, full) * (isRush(s) ? 2 : 1))}</b>
            </li>
          ))}
        </ul>
      )}
      <p>
        {t.k === 'land' && <>Tiền thuê ở trên{full ? ' đã tính đủ vùng' : ''}{isRush(s) ? ' và nhân đôi cao điểm' : ''}. Giá {xu(t.price)}, xây mỗi cấp {xu(buildCost(s, tile))}{s.visit ? ', chủ phải dừng ở đây mới xây được' : ''}. Có thêm {tiles[mate!].name} thì thuê tăng 1,5 lần.</>}
        {t.k === 'stall' && <>Giá {xu(t.price)}. Thuê {stallRents(s).slice(1).join(', ')} xu khi chủ có 1, 2 hoặc 3 {zone?.name.toLowerCase()}.</>}
        {t.k === 'start' && 'Đi qua hoặc dừng ở đây nhận 200 xu lương.'}
        {t.k === 'card' && 'Lật 1 trong 3 thẻ úp.'}
        {t.k === 'tax' && 'Nộp một phần mười số xu đang có vào Hũ Lì Xì.'}
        {t.k === 'pot' && `Ai dừng ở đây được đập hũ. Hũ đang có ${xu(s.pot)} xu.`}
        {t.k === 'jam' && `Kẹt lại. Lượt sau đổ đôi hoặc trả ${BAIL} xu mới đi được, không thì mất một lượt.`}
        {t.k === 'bus' && (s.fx ? 'Trả 50 xu, xe chạy theo chiều bàn cờ tới ô bạn chọn. Qua Xuất Phát vẫn nhận lương.' : 'Trả 50 xu để đi thẳng tới ô bạn chọn.')}
      </p>
      {o >= 0 && (
        <p>
          Chủ: <b style={{ color: SEAT_COLORS[o] }}>{names[o]}</b>
        </p>
      )}
    </div>
  )
}

export interface TiPhuBoardProps extends BoardProps<TPState, TPAction> {
  now: number
  getNow: () => number
}

export function TiPhuBoard({ state: s, seats, mySeat, now, getNow, onAction }: TiPhuBoardProps) {
  const v = useSettled(s, getNow)
  const names = useMemo(() => seats.map((x, i) => (i === mySeat ? 'Bạn' : x?.name || `Ghế ${i + 1}`)), [seats, mySeat])
  const settled = v === s
  const me = s.order.includes(mySeat) ? mySeat : -1
  const act = (a: Act) => onAction({ ...a, now: getNow() } as TPAction)
  const [deed, setDeed] = useState(-1)
  const [narrow, setNarrow] = useState(() => window.innerWidth <= 700)
  const [mode, setMode] = useState<{ build: boolean; seq: number }>({ build: false, seq: -1 })
  useEffect(() => {
    const f = () => setNarrow(window.innerWidth <= 700)
    window.addEventListener('resize', f)
    return () => window.removeEventListener('resize', f)
  }, [])

  const phase = settled ? s.phase : null
  const myTurn = me >= 0 && s.cur === me && !s.out[me]
  const mine = settled && me >= 0 && waiting(s).includes(me)
  const over = v.phase === 'over'
  const brief = s.order.length > 4 || narrow // thẻ người chơi hẹp thì ghi gọn
  const building = mode.build && phase === 'roll' && myTurn && !s.built

  // ---------- âm thanh và số xu bay lên ----------
  const [floats, setFloats] = useState<{ id: string; seat: number; d: number }[]>([])
  const [news, setNews] = useState<{ id: number; lines: string[]; big: Big | null } | null>(null)
  const newsId = news?.id
  useEffect(() => {
    if (newsId === undefined) return
    const t = setTimeout(() => setNews(null), NEWS_MS)
    return () => clearTimeout(t)
  }, [newsId])
  const old = useRef(v)
  useEffect(() => {
    const p = old.current
    old.current = v
    if (p === v) return
    const lines = newLines(p.log, v.log).filter((l) => !l.includes('đổ được')).slice(-2)
    if (lines.length && v.seq > p.seq) setNews({ id: v.seq, lines, big: headline(p, v) })
    const list = v.order.flatMap((q) => (v.cash[q] !== p.cash[q] ? [{ id: v.seq + ':' + q, seat: q, d: v.cash[q] - p.cash[q] }] : []))
    if (list.length) {
      setFloats((f) => [...f.slice(-8), ...list])
      const m = list.find((x) => x.seat === me)
      if (m) (m.d > 0 ? sfx.home : sfx.plop)()
      setTimeout(() => setFloats((f) => f.filter((x) => !list.includes(x))), 1900)
    }
    if (v.gone.length > p.gone.length) sfx.kick()
    if (v.lvl.some((l, i) => l > p.lvl[i])) sfx.step()
    if (v.phase === 'over' && p.phase !== 'over') sfx.win()
  }, [v, me])
  const turnKey = settled && s.phase === 'roll' && myTurn ? s.rollSeq + ':' + s.round : ''
  useEffect(() => {
    if (turnKey) sfx.turn()
  }, [turnKey])
  // tiếng chân từng bước
  const mvSeq = s.mv.seq
  useEffect(() => {
    const m = s.mv
    if (m.seat < 0 || !m.dir) return
    const n = m.dir > 0 ? (m.to - m.from + N) % N : 2
    const ts = Array.from({ length: n }, (_, k) => m.at + (k + 1) * stepMs(n) - getNow()).filter((d) => d > 0).map((d) => setTimeout(() => sfx.step(), d))
    return () => ts.forEach(clearTimeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mvSeq])

  // ---------- ô chọn được trên bàn ----------
  const picks = useMemo(() => {
    const out = new Set<number>()
    if (!settled || !myTurn) return out
    tilesOf(s).forEach((_, i) => {
      if (building && canBuild(s, me, i)) out.add(i)
      if (s.phase === 'bus' && i !== s.pos[me]) out.add(i)
      if (s.phase === 'debt' && s.own[i] === me) out.add(i)
    })
    return out
  }, [s, settled, myTurn, building, me])
  const tapRef = useRef<(i: number) => void>(() => {})
  useEffect(() => {
    tapRef.current = (i: number) => {
      if (!picks.has(i)) return setDeed((d) => (d === i ? -1 : i))
      setDeed(-1)
      if (building) {
        act({ t: 'build', tile: i })
        setMode({ build: false, seq: s.seq })
      } else if (s.phase === 'bus') act({ t: 'go', tile: i })
      else act({ t: 'sell', tile: i })
    }
  })
  const onTap = useCallback((i: number) => tapRef.current(i), [])

  const t = s.tile >= 0 ? tilesOf(s)[s.tile] : null
  const partner = groupTiles(s.map, t?.g ?? -1).find((i) => i !== s.tile) ?? -1
  const left = Math.max(0, s.until - now)
  const limit = Math.max(LIMIT[s.phase], 1)
  const duelOn = s.duel.at > 0 && getNow() < s.duel.at + DUEL_MS - 200
  const cardOn = s.card >= 0 && getNow() < s.cardAt + CARD_MS - 200
  const canAnyBuild = settled && myTurn && s.phase === 'roll' && !s.visit && !s.built && tilesOf(s).some((_, i) => canBuild(s, me, i))
  const focus = settled && ['buy', 'up', 'auction', 'duel', 'take'].includes(s.phase) ? s.tile : -1
  const tag = (p: number) => <b style={{ color: SEAT_COLORS[p] }}>{names[p]}</b>
  const chips = (list: number[], label: (i: number) => string) => (
    <div className="tp-chips">
      {list.map((i) => (
        <button key={i} onClick={() => onTap(i)} style={{ '--g': SEAT_COLORS[s.own[i]] ?? '#C9A46A' } as CSSProperties}>
          <b>{zoneOf(s.map, i)?.icon} {tilesOf(s)[i].name}</b>
          <small>{label(i)}</small>
        </button>
      ))}
    </div>
  )

  // ---------- khung điều khiển ----------
  let title: ReactNode
  let body: ReactNode = null
  if (over) title = 'Ván đã kết thúc.'
  else if (!settled) title = duelOn ? 'Mở tay!' : cardOn ? <>{tag(s.cur)} lật thẻ…</> : s.mv.at + 200 > now && s.rollAt + DICE_MS > now ? 'Xúc xắc đang lăn…' : 'Đang đi…'
  else if (s.phase === 'roll') {
    if (myTurn) {
      title = building ? 'Chạm vào ô đất muốn xây' : s.stuck[me] ? 'Bạn đang kẹt xe: đổ đôi mới thoát' : 'Tới lượt bạn. Giữ nút để lắc, thả tay để đổ!'
      body = building ? (
        <>
          {chips([...picks], (i) => `${LEVEL_NAMES[s.lvl[i] + 1]} · ${xu(buildCost(s, i))}`)}
          <button className="btn sm" onClick={() => setMode({ build: false, seq: s.seq })}>
            Thôi
          </button>
        </>
      ) : (
        <>
          <RollButton key={s.rollSeq + ':' + s.cur} onRoll={() => act({ t: 'roll' })} />
          {s.stuck[me] && (
            <button className="btn" disabled={s.cash[me] < BAIL} onClick={() => act({ t: 'bail' })}>
              Trả {BAIL} xu để đi
            </button>
          )}
          {canAnyBuild && (
            <button className="btn tp-build" onClick={() => setMode({ build: true, seq: s.seq })}>
              🔨 Xây nhà
            </button>
          )}
        </>
      )
    } else title = <>Chờ {tag(s.cur)} lắc xúc xắc</>
  } else if (s.phase === 'buy' && t) {
    title = myTurn ? <>Mua {t.name}?</> : <>{tag(s.cur)} đang tính mua {t.name}</>
    if (myTurn)
      body = (
        <>
          <button className="btn primary tp-big" onClick={() => act({ t: 'yes' })}>
            Mua · {xu(t.price)} xu
          </button>
          <button className="btn" onClick={() => act({ t: 'no' })}>
            Đem đấu giá
          </button>
          {partner >= 0 && (
            <p className="tp-note">
              Cùng vùng với {tilesOf(s)[partner].name}
              {s.own[partner] === me ? ' của bạn: mua là đủ vùng, tiền thuê tăng 1,5 lần.' : s.own[partner] >= 0 ? <> của {tag(s.own[partner])}.</> : ', chưa ai mua.'}
            </p>
          )}
        </>
      )
  } else if (s.phase === 'up' && t) {
    title = myTurn ? <>Về đất của bạn. Xây thêm ở {t.name}?</> : <>{tag(s.cur)} đang xem lại nhà ở {t.name}</>
    if (myTurn)
      body = (
        <>
          {Array.from({ length: maxBuild(s, me, s.tile) }, (_, k) => (
            <button key={k} className={'btn tp-big' + (k ? '' : ' primary')} onClick={() => act({ t: 'yes', n: k + 1 })}>
              Xây {LEVEL_NAMES[s.lvl[s.tile] + k + 1]} · {xu(buildCost(s, s.tile) * (k + 1))} xu
            </button>
          ))}
          <button className="btn" onClick={() => act({ t: 'no' })}>
            Để sau
          </button>
        </>
      )
  } else if (s.phase === 'auction' && t) {
    title = s.by < 0 ? <>Đấu giá {t.name}, từ {xu(minBid(s))} xu</> : <>{t.name}: {tag(s.by)} đang trả <b>{xu(s.bid)}</b> xu</>
    if (me >= 0 && !s.out[me])
      body = s.by === me ? (
        <p className="tp-note">Bạn đang trả cao nhất. Chờ xem có ai trả hơn không.</p>
      ) : s.passed.includes(me) ? (
        <p className="tp-note">Bạn đã rút khỏi phiên này.</p>
      ) : !canBid(s, me) ? (
        <p className="tp-note">Bạn không đủ xu để trả tiếp.</p>
      ) : (
        <>
          {[0, 40, 90].map((x) => (
            <button key={x} className={'btn' + (x ? '' : ' primary')} disabled={s.cash[me] < minBid(s) + x} onClick={() => act({ t: 'bid', amt: minBid(s) + x })}>
              Trả {xu(minBid(s) + x)}
            </button>
          ))}
          <button className="btn ghost" onClick={() => act({ t: 'pass' })}>
            Rút
          </button>
        </>
      )
  } else if (s.phase === 'duel' && t) {
    const owner = s.own[s.tile]
    const i = me === s.cur ? 0 : me === owner ? 1 : -1
    title = i === 0 ? <>Đất của {tag(owner)}, thuê {xu(rentOf(s, s.tile))} xu. Oẳn tù tì để trả giá!</> : i === 1 ? <>{tag(s.cur)} vào đất của bạn. Oẳn tù tì giữ giá!</> : <>{tag(s.cur)} trả giá tiền thuê với {tag(owner)}</>
    if (i >= 0)
      body = s.hands[i] >= 0 ? (
        <p className="tp-note">Bạn ra {HANDS[s.hands[i]].n} {HANDS[s.hands[i]].e}. Chờ người kia…</p>
      ) : (
        <>
          {HANDS.map((h, k) => (
            <button key={h.n} className="btn tp-hand" onClick={() => act({ t: 'hand', h: k })}>
              <span>{h.e}</span>
              {h.n}
            </button>
          ))}
          <p className="tp-note">{i === 0 ? 'Thắng trả nửa tiền, hoà trả đủ, thua trả gấp rưỡi.' : 'Thắng thu gấp rưỡi, hoà thu đủ, thua chỉ thu nửa.'}</p>
        </>
      )
  } else if (s.phase === 'take' && t) {
    title = myTurn ? <>Mua lại {t.name} của {tag(s.own[s.tile])}?</> : <>{tag(s.cur)} đang tính mua lại {t.name}</>
    if (myTurn)
      body = (
        <>
          <button className="btn primary tp-big" onClick={() => act({ t: 'yes' })}>
            Mua lại · {xu(takePrice(s, s.tile))} xu
          </button>
          <button className="btn" onClick={() => act({ t: 'no' })}>
            Thôi
          </button>
        </>
      )
  } else if (s.phase === 'card') title = myTurn ? 'Chọn một thẻ úp trên bàn' : <>{tag(s.cur)} đang chọn thẻ</>
  else if (s.phase === 'bus') {
    title = myTurn ? <>Chạm vào ô muốn tới {fareOf(s) ? `(vé ${fareOf(s)} xu${byRoad(s) ? ', qua Xuất Phát nhận lương' : ''})` : '(bay miễn phí)'}</> : <>{tag(s.cur)} đang chọn điểm đến</>
    if (myTurn)
      body = (
        <button className="btn" onClick={() => act({ t: 'no' })}>
          Ở lại đây
        </button>
      )
  } else if (s.phase === 'debt') {
    title = myTurn ? <>Bạn nợ {tag(s.debtTo)} {xu(s.debt)} xu, còn thiếu <b>{xu(s.debt - s.cash[me])}</b>. Bán gì?</> : <>{tag(s.cur)} đang bán bớt nhà đất để trả nợ</>
    if (myTurn) body = chips([...picks], (i) => `${s.lvl[i] ? 'Bán ' + LEVEL_NAMES[s.lvl[i]] : 'Bán đất'} · +${xu(sellPrice(s, i))}`)
  }

  // lúc chờ: đoán xúc xắc
  const ghost = me >= 0 && v.out[me]
  const canGuess = me >= 0 && !over && !(ghost && s.back[me]) && !(settled && s.phase === 'roll' && myTurn)
  const ranking = over ? result(v) : null
  const showDeed = deed >= 0 ? deed : phase === 'buy' && myTurn && !narrow ? s.tile : -1

  return (
    <div className="tp-root" style={{ '--turn': SEAT_COLORS[s.cur] } as CSSProperties}>
      <div className="tp-players" data-n={s.order.length}>
        {s.order.map((p) => (
          <div key={p} data-seat={p} className={'tp-pl' + (p === s.cur && !over ? ' on' : '') + (v.out[p] ? ' out' : '')} style={{ '--c': SEAT_COLORS[p] } as CSSProperties}>
            <Avatar seat={p} size={42} />
            <span className="tp-who">
              <b>{names[p]}</b>
              <span className="tp-cash">🪙 {v.out[p] ? 'Phá sản' : xu(v.cash[p])}</span>
              <small>
                {v.out[p] ? (v.back[p] ? 'Hết quyền làm lại' : `Đoán trúng ${v.luck[p]}/${REVIVE_NEED}`) : <span title="Tổng tài sản">{brief ? '🏦 ' : 'Tài sản '}{xu(worth(v, p))}</span>}
                {setsOf(v, p) > 0 && (brief ? ` 🚩${setsOf(v, p)}` : ` · ${setsOf(v, p)}/${SETS_TO_WIN} vùng`)}
                {v.stuck[p] && ' · 🚦'}
                {v.free[p] > 0 && ' · 🤝'}
              </small>
            </span>
            {floats.filter((f) => f.seat === p).map((f) => (
              <i key={f.id} className={'tp-float ' + (f.d > 0 ? 'up' : 'down')}>
                {f.d > 0 ? '+' : ''}
                {xu(f.d)}
              </i>
            ))}
            {s.emo[p] >= 0 && now < s.emoAt[p] + 3500 && (
              <span key={s.emoAt[p]} className="tp-emo">
                {EMOTES[s.emo[p]]}
              </span>
            )}
          </div>
        ))}
      </div>

      <div className="tp-stage" data-map={s.map}>
        <BoardView s={v} mv={s.mv} emo={s.emo} emoAt={s.emoAt} getNow={getNow} picks={picks} focus={focus} look={showDeed >= 0 ? showDeed : focus} goal={over || s.phase === 'over' ? -1 : s.mv.seat === s.cur ? s.mv.to : s.pos[s.cur]} onTap={onTap} narrow={narrow} active={s.cur} whole={picks.size > 0 || over} />
        <div className="tp-round">
          Vòng <b>{v.round}</b>/{v.rounds} · Hũ <b>{xu(v.pot)}</b>
          {isRush(v) && !over && <em>🔥 Cao điểm, thuê ×2</em>}
        </div>
        <div className={'tp-dice' + (getNow() < s.rollAt + 1700 ? ' roll' : '')}>
          <Dice value={s.dice[0]} seq={s.rollSeq} color={SEAT_COLORS[s.cur]} size={narrow ? 34 : 50} bonus={false} />
          <Dice value={s.dice[1]} seq={s.rollSeq} color={SEAT_COLORS[s.cur]} size={narrow ? 34 : 50} bonus={false} />
        </div>

        {news && !duelOn && !cardOn && !over && phase !== 'card' && phase !== 'duel' && showDeed < 0 && (
          <ul key={news.id} className={'tp-news' + (news.big ? ' big' : '')} role="status">
            {news.big && (
              <li className="tp-head" style={{ '--c': news.big.color } as CSSProperties}>
                {withNames(news.big.text, names, false)}
              </li>
            )}
            {!news.big?.alone && news.lines.map((l, i) => (
              <li key={i}>{withNames(l, names)}</li>
            ))}
          </ul>
        )}
        {phase === 'card' && (
          <div className="tp-pop tp-cards">
            {[0, 1, 2].map((i) => (
              <button key={i} disabled={!myTurn} style={{ '--i': i } as CSSProperties} onClick={() => act({ t: 'pick', i })} aria-label={`Thẻ ${i + 1}`}>
                ?
              </button>
            ))}
          </div>
        )}
        {cardOn && (
          <div className="tp-pop">
            <div key={s.cardAt} className={'tp-face ' + (CARDS[s.card].good ? 'good' : 'bad')}>
              <span>{CARDS[s.card].icon}</span>
              <b>{CARDS[s.card].name}</b>
              <p>{CARDS[s.card].text}</p>
            </div>
          </div>
        )}
        {(duelOn || phase === 'duel') && (
          <div className="tp-pop">
            <DuelView s={s} open={duelOn} names={names} me={me} />
          </div>
        )}
        {showDeed >= 0 && !duelOn && !cardOn && phase !== 'card' && phase !== 'duel' && (
          <div className="tp-pop low">
            <Deed s={v} tile={showDeed} names={names} onClose={deed >= 0 ? () => setDeed(-1) : undefined} />
          </div>
        )}
        {ranking && (
          <div className="tp-pop tp-end">
            <div className="tp-result">
              <h3>🏆 {names[v.winner]} thắng!</h3>
              <p>{v.why === 'sets' ? `Gom đủ ${SETS_TO_WIN} vùng đất.` : v.why === 'last' ? 'Người cuối cùng chưa phá sản.' : 'Nhiều tài sản nhất khi hết vòng.'}</p>
              <ol>
                {ranking.map((p) => (
                  <li key={p}>
                    <Avatar seat={p} size={32} />
                    <b>{names[p]}</b>
                    <span>{v.out[p] ? 'Phá sản' : xu(worth(v, p)) + ' xu'}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </div>
      {over && <Confetti colors={[SEAT_COLORS[v.winner], '#FFD54A', '#fff']} />}

      <div className={'tp-panel' + (mine ? ' mine' : '')}>
        <div className="tp-title">
          <span>{title}</span>
          {settled && !over && <em className={left < 4000 ? 'hot' : ''}>{Math.ceil(left / 1000)}</em>}
        </div>
        {settled && !over && (
          <div className="tp-time">
            <i style={{ width: Math.min(100, (left / limit) * 100) + '%' }} />
          </div>
        )}
        {body && <div className="tp-acts">{body}</div>}
        {!mine && canGuess && (
          <div className="tp-guess">
            <span>{ghost ? `Đoán trúng ${REVIVE_NEED} lần để làm lại từ đầu:` : 'Đoán lượt lắc tới, trúng có thưởng:'}</span>
            <div>
              {GUESSES.map((x) => (
                <button key={x.g} className={s.guess[me] === x.g ? 'on' : ''} onClick={() => act({ t: 'guess', g: x.g })}>
                  <b>{x.n}</b>
                  <small>{ghost ? (x.g === 2 ? 'tính 2 lần' : x.d) : `${x.d} · +${GUESS_PAY[x.g]}`}</small>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {me >= 0 && (
        <div className="tp-emos" role="group" aria-label="Thả cảm xúc">
          {EMOTES.map((e, i) => (
            <button key={e} disabled={over} onClick={() => act({ t: 'emote', e: i })}>
              {e}
            </button>
          ))}
        </div>
      )}

      <ul className="tp-log">
        {v.log.slice(-3).reverse().map((l, i) => (
          <li key={v.seq + '-' + i}>
            {withNames(l, names)}
          </li>
        ))}
      </ul>
    </div>
  )
}

function DuelView({ s, open, names, me }: { s: TPState; open: boolean; names: string[]; me: number }) {
  const payer = open ? s.duel.payer : s.cur
  const owner = open ? s.duel.owner : s.own[s.tile]
  const w = duelWinner(s.hands[0], s.hands[1])
  const show = (i: number) => {
    const h = s.hands[i]
    if (open) return h < 0 ? '💤' : HANDS[h].e
    if (h >= 0 && (i ? owner : payer) === me) return HANDS[h].e
    return h >= 0 ? '👍' : '🤔'
  }
  return (
    <div className={'tp-duel' + (open ? ' open' : '')}>
      {[payer, owner].map((p, i) => (
        <div key={i} className={open && ((w > 0 && i === 0) || (w < 0 && i === 1)) ? 'win' : ''}>
          <Avatar seat={p} size={46} />
          <b style={{ color: SEAT_COLORS[p] }}>{names[p]}</b>
          <span className="tp-fist">{show(i)}</span>
          <small>{i ? 'chủ đất' : 'người thuê'}</small>
        </div>
      ))}
      <p>{open ? (w > 0 ? 'Trả nửa tiền: ' : w < 0 ? 'Gấp rưỡi: ' : 'Hoà, trả đủ: ') + xu(s.duel.amt) + ' xu' : `Tiền thuê ${xu(rentOf(s, s.tile))} xu: ${rentWhy(s, s.tile)}`}</p>
    </div>
  )
}
