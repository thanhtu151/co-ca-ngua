// Giao diện "Ma Sói Công Sở" (thuần hiển thị; hành động gửi qua onAction).
// Trạng thái chung chứa cả thông tin bí mật; giao diện chỉ hiện cho mỗi người đúng phần họ được biết.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { BoardProps } from '../types'
import { Ballot, Face, Ghost, MiniFace, RoleIcon, Scene, Sky, Skyline, Trophy } from './Art'
import { ROLE_INFO, SEAT_DEEP, SEAT_TINTS, TEAM_NAME } from './look'
import {
  NONE, SKIP, actors, alivePlayers, checksOf, dayVotes, remainingMs, teamOf, wolfVotes,
  type FeedItem, type MSAction, type MSState, type Note, type Role,
} from './logic'
import './masoi.css'

export type MaSoiBoardProps = BoardProps<MSState, MSAction> & { now: number }

const DARK = new Set(['role', 'night', 'witch'])

function Ring({ left, total, warn }: { left: number; total: number; warn: boolean }) {
  const r = 19
  const C = 2 * Math.PI * r
  const f = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0
  return (
    <div className={`ms-ring ${warn ? 'ms-warn' : ''}`} role="timer" aria-label={`Còn ${Math.ceil(left / 1000)} giây`}>
      <svg viewBox="-25 -25 50 50" width={52} height={52} aria-hidden>
        <circle r={r} fill="#fffaf0" stroke="#e9dcc4" strokeWidth={6} />
        <circle r={r} fill="none" stroke="currentColor" strokeWidth={6} strokeLinecap="round"
          strokeDasharray={C} strokeDashoffset={C * (1 - f)} transform="rotate(-90)" className="ms-ring-arc" />
      </svg>
      <b>{Math.ceil(left / 1000)}</b>
    </div>
  )
}

function Confetti() {
  const bits = useMemo(() => Array.from({ length: 44 }, (_, i) => ({
    x: (i * 53) % 100,
    dl: ((i * 17) % 20) / 10,
    du: 2.6 + ((i * 7) % 10) / 6,
    c: ['#f6c23e', '#e2483d', '#3ea65b', '#3b82c4', '#ffb3c1', '#cdb8f0', '#f39a2b'][i % 7],
    r: (i * 29) % 360,
  })), [])
  return (
    <div className="ms-confetti" aria-hidden>
      {bits.map((b, i) => (
        <i key={i} style={{ left: `${b.x}%`, animationDelay: `${b.dl}s`, animationDuration: `${b.du}s`, background: b.c, '--r': `${b.r}deg` } as CSSProperties} />
      ))}
    </div>
  )
}

/** Thẻ vai có hiệu ứng lật */
function RoleCard({ role, open, onFlip, small }: { role: Role; open: boolean; onFlip(): void; small?: boolean }) {
  const info = ROLE_INFO[role]
  return (
    <button type="button" className={`ms-rcard ${open ? 'ms-open' : ''} ${small ? 'ms-rcard-sm' : ''}`} onClick={onFlip}
      aria-label={open ? `Vai của bạn: ${info.name}. Bấm để úp thẻ` : 'Bấm để xem vai bí mật'}
      style={{ '--rc': info.color, '--rs': info.soft } as CSSProperties}>
      <span className="ms-rcard-in">
        <span className="ms-rcard-back">
          <span className="ms-rcard-logo">
            <svg viewBox="-30 -30 60 60" width={44} height={44} aria-hidden>
              <circle r={22} fill="#fff4c2" stroke="#2f2140" strokeWidth={3} />
              <circle cx={9} cy={-7} r={19} fill="#5a4aa8" />
            </svg>
          </span>
          <b>Vai bí mật</b>
          <small>Bấm để lật</small>
        </span>
        <span className="ms-rcard-front">
          <RoleIcon role={role} size={small ? 46 : 64} />
          <span className="ms-rcard-txt">
            <b>{info.name}</b>
            <i>{info.title}</i>
            {!small && <small>{info.desc}</small>}
          </span>
          <span className={`ms-team ms-team-${info.team}`}>{TEAM_NAME[info.team]}</span>
        </span>
      </span>
    </button>
  )
}

export function MaSoiBoard({ state: s, seats, mySeat, onAction, now }: MaSoiBoardProps) {
  const playing = s.players.includes(mySeat)
  const me = playing ? mySeat : -1
  const myRole: Role | '' = me >= 0 ? s.roles[me] : ''
  const iAlive = me >= 0 && s.alive[me] === 1
  const over = s.phase === 'over'
  const dark = DARK.has(s.phase)
  const left = remainingMs(s, now)
  const name = (p: number) => seats[p]?.name || `Ghế ${p + 1}`
  const shown = (p: number) => (p === me ? 'Bạn' : name(p))
  const n = s.players.length
  const iAmWolf = myRole === 'wolf'
  const checks = useMemo(() => (myRole === 'seer' ? checksOf(s, me) : new Map<number, boolean>()), [s, me, myRole])
  const myNotes: Note[] = me >= 0 ? s.priv[me] ?? [] : []
  const myPick = me >= 0 ? s.pick[me] : NONE
  const mustAct = iAlive && actors(s).includes(me)
  const acted = myPick !== NONE

  // ---- thẻ vai: úp sẵn ở pha nhận vai, tự lật sau đó; người chơi có thể úp lại để giấu
  const [cardPref, setCardPref] = useState<boolean | null>(null)
  const cardOpen = cardPref ?? s.phase !== 'role'
  const flip = () => setCardPref(!cardOpen)

  // ---- chọn 2 bước (tiên tri soi, phù thuỷ đầu độc) để tránh bấm nhầm
  const phaseKey = `${s.phase}:${s.night}`
  const [local, setLocal] = useState({ key: phaseKey, sel: -1, heal: false, poison: false })
  const cur = local.key === phaseKey ? local : { key: phaseKey, sel: -1, heal: false, poison: false }
  const { sel, heal, poison: poisonMode } = cur
  const setSel = (v: number) => setLocal({ ...cur, sel: v })
  const toggleHeal = () => setLocal({ ...cur, heal: !heal })
  const togglePoison = () => setLocal({ ...cur, poison: !poisonMode, sel: -1 })

  // ---- lớp phủ công bố (sáng / kết quả bỏ phiếu / kết thúc)
  const [hideOver, setHideOver] = useState(false)
  const showReveal = s.phase === 'dawn' || s.phase === 'verdict'

  // ---- người có thể chạm vào
  const witchVictim = myRole === 'witch' ? (myNotes.filter((x) => x.k === 'victim' && x.n === s.night).at(-1)?.target ?? -1) : -1
  const canTap = (p: number): boolean => {
    if (!iAlive || over || s.alive[p] !== 1) return false
    if (s.phase === 'night') {
      if (myRole === 'wolf') return s.roles[p] !== 'wolf'
      if (myRole === 'seer') return !acted && p !== me
      if (myRole === 'guard') return p !== s.lastGuard
      return false
    }
    if (s.phase === 'witch') return myRole === 'witch' && !acted && poisonMode && s.poisonLeft === 1 && p !== me
    if (s.phase === 'vote') return p !== me
    return false
  }
  const tap = (p: number) => {
    if (!canTap(p)) return
    if (s.phase === 'night') {
      if (myRole === 'seer') return setSel(p === sel ? -1 : p)
      if (s.pick[me] !== p) onAction({ t: 'night', target: p, now })
    } else if (s.phase === 'witch') setSel(p === sel ? -1 : p)
    else if (s.phase === 'vote') {
      if (s.pick[me] !== p) onAction({ t: 'vote', target: p, now })
    }
  }

  // ---- phiếu đang đặt lên từng người (công khai khi bỏ phiếu; sói thấy phiếu sói ban đêm)
  const stacks = useMemo(() => {
    const m = new Map<number, number[]>()
    const add = (t: number, v: number) => m.set(t, [...(m.get(t) ?? []), v])
    if (s.phase === 'vote') for (const p of alivePlayers(s)) if (s.pick[p] >= 0) add(s.pick[p], p)
    if (s.phase === 'night' && iAmWolf) for (const p of alivePlayers(s)) if (s.roles[p] === 'wolf' && s.pick[p] >= 0) add(s.pick[p], p)
    return m
  }, [s, iAmWolf])
  const voteInfo = dayVotes(s)

  // ---- ai được biết vai của ai
  const knownRole = (p: number): Role | '' => {
    const r = s.roles[p]
    if (!r) return ''
    if (over || p === me || s.alive[p] !== 1) return r
    if (iAmWolf && r === 'wolf') return r
    return ''
  }

  // ---- đầu trang
  const PHASE_TITLE: Record<string, [string, string]> = {
    role: ['Nhận vai', 'Xem thẻ vai bí mật của bạn'],
    night: [`Đêm ${s.night}`, 'Cả văn phòng tắt đèn đi ngủ…'],
    witch: [`Đêm ${s.night}`, 'Phù thuỷ đang pha chế…'],
    dawn: ['Trời sáng', 'Chuyện gì đã xảy ra đêm qua?'],
    day: [`Ngày ${s.night}`, 'Thảo luận ở khung trò chuyện'],
    vote: ['Bỏ phiếu', 'Ai là sói văn phòng?'],
    verdict: ['Kết quả', 'Cả phòng đã quyết định'],
    over: ['Kết thúc', s.winner ? `${TEAM_NAME[s.winner]} chiến thắng!` : ''],
  }
  const [title, sub] = PHASE_TITLE[s.phase]

  // ---- lời nhắc hành động
  let prompt: ReactNode = null
  let buttons: ReactNode = null
  const readyCount = actors(s).filter((p) => s.pick[p] !== NONE).length
  const actorsN = actors(s).length
  if (me < 0) prompt = <p>Bạn đang xem ván này. Chúc mọi người chơi vui!</p>
  else if (!iAlive && !over) prompt = <p className="ms-dead-note"><Ghost size={26} /> Bạn đã "nghỉ việc". Hãy theo dõi tiếp và đừng tiết lộ gì nhé!</p>
  else if (s.phase === 'role') {
    prompt = <p>{cardOpen ? 'Ghi nhớ vai của bạn rồi bấm Sẵn sàng.' : 'Lật thẻ để xem vai bí mật của bạn.'}</p>
    buttons = (
      <button type="button" className="ms-btn ms-btn-go" disabled={acted} onClick={() => onAction({ t: 'ready', now })}>
        {acted ? `Đã sẵn sàng (${readyCount}/${actorsN})` : 'Sẵn sàng'}
      </button>
    )
  } else if (s.phase === 'night') {
    if (myRole === 'wolf') {
      const c = wolfVotes(s)
      const mates = alivePlayers(s).filter((p) => s.roles[p] === 'wolf' && p !== me)
      prompt = (
        <>
          <p><b>Chọn người để cắn.</b> {mates.length ? <>Đồng bọn: {mates.map((p) => shown(p)).join(', ')}.</> : 'Bạn là con sói duy nhất.'}</p>
          {myPick >= 0 && <p className="ms-sub">Bạn chọn <b>{shown(myPick)}</b>{mates.length ? ` · ${c[myPick]} phiếu sói` : ''}. Có thể đổi ý trước khi hết giờ.</p>}
        </>
      )
    } else if (myRole === 'seer') {
      if (acted) {
        const wolf = checks.get(myPick)
        prompt = (
          <p className={`ms-result ${wolf ? 'ms-bad' : 'ms-good'}`}>
            Hồ sơ của <b>{shown(myPick)}</b>: {wolf ? 'LÀ SÓI!' : 'không phải sói.'}
          </p>
        )
      } else {
        prompt = <p><b>Soi một người.</b> {sel >= 0 ? <>Đã chọn <b>{shown(sel)}</b>.</> : 'Chạm vào một đồng nghiệp.'}</p>
        buttons = (
          <button type="button" className="ms-btn ms-btn-go" disabled={sel < 0} onClick={() => sel >= 0 && onAction({ t: 'night', target: sel, now })}>
            Soi hồ sơ
          </button>
        )
      }
    } else if (myRole === 'guard') {
      prompt = (
        <>
          <p><b>Chọn người để bảo vệ.</b> Được tự bảo vệ mình.</p>
          <p className="ms-sub">
            {myPick >= 0 ? <>Đang che chở <b>{shown(myPick)}</b>. </> : ''}
            {s.lastGuard >= 0 ? <>Không được chọn lại {shown(s.lastGuard)} (đã che đêm trước).</> : ''}
          </p>
        </>
      )
    } else if (myRole === 'witch') prompt = <p>Chờ bầy sói chọn xong, bạn sẽ biết ai gặp nạn…</p>
    else prompt = <p className="ms-sleep">Ngủ ngon… nhắm mắt chờ trời sáng <span className="ms-zzz">z<i>z</i><b>z</b></span></p>
  } else if (s.phase === 'witch') {
    if (myRole === 'witch' && !acted) {
      const canHeal = s.healLeft === 1 && witchVictim >= 0
      prompt = (
        <>
          <p>{witchVictim >= 0 ? <>Đêm nay <b>{shown(witchVictim)}</b> sẽ gặp nạn!</> : 'Đêm nay không ai bị tấn công.'}</p>
          <p className="ms-sub">Bình cứu: {s.healLeft ? 'còn' : 'đã dùng'} · Bình độc: {s.poisonLeft ? 'còn' : 'đã dùng'}</p>
          {poisonMode && <p className="ms-sub">{sel >= 0 ? <>Đầu độc <b>{shown(sel)}</b>.</> : 'Chạm vào người muốn đầu độc.'}</p>}
        </>
      )
      buttons = (
        <>
          {canHeal && (
            <button type="button" className={`ms-btn ms-btn-heal ${heal ? 'ms-on' : ''}`} aria-pressed={heal} onClick={toggleHeal}>
              {heal ? '✓ ' : ''}Cứu {shown(witchVictim)}
            </button>
          )}
          {s.poisonLeft === 1 && (
            <button type="button" className={`ms-btn ms-btn-poison ${poisonMode ? 'ms-on' : ''}`} aria-pressed={poisonMode}
              onClick={togglePoison}>
              {poisonMode ? '✓ ' : ''}Đầu độc…
            </button>
          )}
          <button type="button" className="ms-btn ms-btn-go"
            onClick={() => onAction({ t: 'witch', ...(heal ? { heal: true } : {}), ...(poisonMode && sel >= 0 ? { poison: sel } : {}), now })}>
            {heal || (poisonMode && sel >= 0) ? 'Xác nhận' : 'Không làm gì'}
          </button>
        </>
      )
    } else if (myRole === 'witch') prompt = <p>Đã quyết định. Chờ trời sáng…</p>
    else prompt = <p className="ms-sleep">Có tiếng lọ thuỷ tinh lách cách ở pantry… <span className="ms-zzz">z<i>z</i><b>z</b></span></p>
  } else if (s.phase === 'dawn') prompt = <p>Mọi người thức dậy…</p>
  else if (s.phase === 'day') {
    prompt = (
      <>
        <p className="ms-chat-hint"><b>Thảo luận ở khung trò chuyện</b> — ai đang cư xử khả nghi?</p>
        {myRole === 'seer' && checks.size > 0 && <p className="ms-sub">Gợi ý: xem lại Sổ tay bí mật của bạn.</p>}
      </>
    )
    buttons = (
      <button type="button" className="ms-btn ms-btn-go" disabled={acted} onClick={() => onAction({ t: 'ready', now })}>
        {acted ? `Chờ mọi người (${readyCount}/${actorsN})` : 'Sẵn sàng bỏ phiếu'}
      </button>
    )
  } else if (s.phase === 'vote') {
    prompt = (
      <>
        <p><b>Chạm vào người bạn nghi là sói.</b> Có thể đổi phiếu.</p>
        <p className="ms-sub">
          {myPick >= 0 ? <>Bạn bầu <b>{shown(myPick)}</b>. </> : myPick === SKIP ? 'Bạn bỏ qua. ' : ''}
          Đã bầu {readyCount}/{actorsN} · bỏ qua {voteInfo.skips}
        </p>
      </>
    )
    buttons = (
      <button type="button" className={`ms-btn ${myPick === SKIP ? 'ms-on' : ''}`} disabled={myPick === SKIP}
        onClick={() => onAction({ t: 'vote', target: SKIP, now })}>
        Bỏ qua
      </button>
    )
  } else if (s.phase === 'verdict') prompt = <p>{s.out >= 0 ? <><b>{shown(s.out)}</b> phải rời văn phòng.</> : 'Không ai bị loại hôm nay.'}</p>

  // ---- dòng sự kiện công khai
  const feedLine = (f: FeedItem, i: number) => {
    const r = f.role ? ROLE_INFO[f.role] : null
    switch (f.k) {
      case 'start': return <li key={i}>🎲 Ván mới! {n} đồng nghiệp, trong đó có sói…</li>
      case 'night': return <li key={i} className="ms-f-night">🌙 Đêm {f.n} buông xuống</li>
      case 'death': return <li key={i} className="ms-f-bad"><b>{shown(f.seat ?? 0)}</b> đã ra đi trong đêm — là <b style={{ color: r?.color }}>{r?.name}</b></li>
      case 'peace': return <li key={i} className="ms-f-good">🕊 Đêm {f.n} bình yên, không ai gặp nạn</li>
      case 'day': return <li key={i}>☀️ Ngày {f.n}: bắt đầu thảo luận</li>
      case 'out': return <li key={i} className="ms-f-bad">🗳 <b>{shown(f.seat ?? 0)}</b> bị loại ({f.votes} phiếu) — là <b style={{ color: r?.color }}>{r?.name}</b></li>
      case 'noout': return <li key={i}>🗳 Không ai bị loại</li>
      case 'win': return <li key={i} className="ms-f-win">🏆 {f.team ? TEAM_NAME[f.team] : ''} chiến thắng!</li>
    }
  }
  const noteLine = (x: Note, i: number) => {
    const t = x.target >= 0 ? shown(x.target) : ''
    switch (x.k) {
      case 'check': return <li key={i} className={x.wolf ? 'ms-f-bad' : 'ms-f-good'}>Đêm {x.n}: {t} {x.wolf ? 'LÀ SÓI' : 'không phải sói'}</li>
      case 'victim': return <li key={i}>Đêm {x.n}: {t ? `${t} gặp nạn` : 'không ai gặp nạn'}</li>
      case 'heal': return <li key={i} className="ms-f-good">Đêm {x.n}: đã cứu {t}</li>
      case 'poison': return <li key={i} className="ms-f-bad">Đêm {x.n}: đã đầu độc {t}</li>
      case 'protect': return <li key={i}>Đêm {x.n}: đã bảo vệ {t}</li>
    }
  }
  const feedRef = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const el = feedRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [s.feed.length, s.seq])

  // ---- vòng ghế
  const seatEl = (p: number, i: number) => {
    const ang = -Math.PI / 2 + (i / n) * Math.PI * 2
    const x = 50 + 41 * Math.cos(ang)
    const y = 50 + 41 * Math.sin(ang)
    const dead = s.alive[p] !== 1
    const kr = knownRole(p)
    const tappable = canTap(p)
    const picked = me >= 0 && ((s.phase === 'night' || s.phase === 'vote') && myPick === p || (s.phase === 'night' && myRole === 'seer' && sel === p) || (s.phase === 'witch' && sel === p))
    const stack = stacks.get(p) ?? []
    const chk = checks.get(p)
    const doomed = s.phase === 'witch' && myRole === 'witch' && witchVictim === p
    const readyMark = (s.phase === 'role' || s.phase === 'day') && s.pick[p] !== NONE && !dead
    const votedMark = s.phase === 'vote' && s.pick[p] !== NONE && !dead
    const justDied = (s.phase === 'dawn' && s.deaths.includes(p)) || (s.phase === 'verdict' && s.out === p)
    const wolfMate = iAmWolf && s.roles[p] === 'wolf' && !over
    const cls = ['ms-seat', dead && 'ms-dead', p === me && 'ms-me', tappable && 'ms-tap', picked && 'ms-picked', doomed && 'ms-doomed', justDied && 'ms-justdied', wolfMate && 'ms-mate',
      over && teamOf(s.roles[p]) === s.winner && 'ms-winner'].filter(Boolean).join(' ')
    const label = `${shown(p)}${dead ? ' (đã ra đi)' : ''}${kr ? `, ${ROLE_INFO[kr].name}` : ''}${stack.length ? `, ${stack.length} phiếu` : ''}`
    return (
      <li key={p} className={cls} style={{ left: `${x}%`, top: `${y}%`, '--tint': SEAT_TINTS[p % 10], '--deep': SEAT_DEEP[p % 10], '--i': i } as CSSProperties}>
        <button type="button" className="ms-seat-btn" disabled={!tappable} onClick={() => tap(p)} aria-label={label} aria-pressed={picked}>
          <span className="ms-av">
            <Face seat={p} size={64} dead={dead} wolfy={wolfMate || (over && s.roles[p] === 'wolf')} />
            {dead && <span className="ms-ghost-wrap"><Ghost size={26} /></span>}
            {kr && (dead || over || p === me || wolfMate) && <span className="ms-rchip" title={ROLE_INFO[kr].name}><RoleIcon role={kr} size={22} /></span>}
            {chk !== undefined && !dead && !over && <span className={`ms-chk ${chk ? 'ms-chk-wolf' : 'ms-chk-ok'}`}>{chk ? 'Sói!' : 'Tốt'}</span>}
            {(readyMark || votedMark) && <span className="ms-okmark" aria-hidden>✓</span>}
            {s.phase === 'night' && myRole === 'guard' && myPick === p && <span className="ms-shield" aria-hidden><RoleIcon role="guard" size={22} /></span>}
            {doomed && <span className="ms-doom" aria-hidden>!</span>}
          </span>
          <span className="ms-name">{shown(p)}{seats[p]?.bot ? ' 🤖' : ''}</span>
        </button>
        {stack.length > 0 && (
          <span className={`ms-stack ${s.phase === 'night' ? 'ms-stack-wolf' : ''}`} aria-hidden>
            {stack.map((v, j) => <span key={v} style={{ '--j': j } as CSSProperties}><MiniFace seat={v} size={20} /></span>)}
            <b>{stack.length}</b>
          </span>
        )}
      </li>
    )
  }

  // ---- giữa bàn
  let center: ReactNode
  if (s.phase === 'role') center = <><Sky dark /><b>Chào mừng tới công ty!</b><small>Trong {n} người có {s.players.filter((p) => s.roles[p] === 'wolf').length} con sói 🐺</small></>
  else if (s.phase === 'night' || s.phase === 'witch') center = <><Sky dark /><b>{title}</b><small>{s.phase === 'witch' ? 'Phù thuỷ đang pha chế…' : 'Suỵt… tắt đèn rồi'}</small></>
  else if (s.phase === 'vote') center = <><Ballot /><b>Bỏ phiếu!</b><small>{readyCount}/{actorsN} đã bầu · {voteInfo.skips} bỏ qua</small></>
  else if (over) center = <><Trophy /><b>{s.winner ? TEAM_NAME[s.winner] : ''}</b><small>chiến thắng!</small></>
  else center = <><Sky dark={false} /><b>{title}</b><small>{s.phase === 'day' ? 'Thảo luận ở khung trò chuyện' : sub}</small></>

  // ---- lớp phủ công bố
  let reveal: ReactNode = null
  if (showReveal) {
    const list = s.phase === 'dawn' ? s.deaths : s.out >= 0 ? [s.out] : []
    reveal = (
      <div className="ms-reveal" role="status" key={phaseKey}>
        <div className={`ms-reveal-card ${list.length ? 'ms-sad' : 'ms-calm'}`}>
          <small>{s.phase === 'dawn' ? `Sáng ngày ${s.night}` : 'Kết quả bỏ phiếu'}</small>
          {list.length ? (
            <>
              <h3>{s.phase === 'dawn' ? 'Đêm qua có người ra đi…' : `${shown(list[0])} bị loại!`}</h3>
              <div className="ms-reveal-list">
                {list.map((p, j) => {
                  const r = s.roles[p] || 'villager'
                  return (
                    <div key={p} className="ms-reveal-who" style={{ '--j': j } as CSSProperties}>
                      <span className="ms-reveal-face"><Face seat={p} size={72} dead /><Ghost size={30} /></span>
                      <b>{shown(p)}</b>
                      <span className="ms-reveal-role" style={{ '--rc': ROLE_INFO[r].color, '--rs': ROLE_INFO[r].soft } as CSSProperties}>
                        <RoleIcon role={r} size={30} /> {ROLE_INFO[r].name}
                      </span>
                    </div>
                  )
                })}
              </div>
              {s.phase === 'verdict' && <p className="ms-sub">{s.tally[s.out]} phiếu · {s.skips} bỏ qua</p>}
            </>
          ) : (
            <>
              <h3>{s.phase === 'dawn' ? 'Đêm bình yên!' : 'Không ai bị loại'}</h3>
              <p className="ms-sub">{s.phase === 'dawn' ? 'Không ai gặp nạn. Mọi người vẫn đủ mặt 🕊' : s.skips ? `Nhiều người chọn bỏ qua (${s.skips}) hoặc phiếu bị hoà.` : 'Phiếu bị hoà.'}</p>
            </>
          )}
        </div>
      </div>
    )
  }

  const myTeamWon = me >= 0 && over && teamOf(s.roles[me]) === s.winner

  return (
    <div className={`ms-root ms-phase-${s.phase} ${dark ? 'ms-dark' : 'ms-light'}`}>
      <div className="ms-bg" aria-hidden>
        <Scene dark={dark} />
        <Skyline />
      </div>

      <header className="ms-top">
        <div className="ms-chip">
          <small>{dark ? 'Đêm' : 'Ngày'}</small>
          <b>{Math.max(1, s.night)}</b>
        </div>
        <div className="ms-top-mid">
          <h2>{title}</h2>
          <span>{sub}</span>
        </div>
        {!over && <Ring left={left} total={s.dur} warn={left < 8000 && (s.phase === 'night' || s.phase === 'vote' || s.phase === 'day' || s.phase === 'witch')} />}
      </header>

      <div className="ms-main">
        <section className="ms-table-wrap" aria-label="Bàn họp">
          <div className="ms-table">
            <div className="ms-desk" aria-hidden />
            <div className="ms-center">{center}</div>
            <ol className="ms-seats">{s.players.map(seatEl)}</ol>
          </div>
        </section>

        <aside className="ms-side">
          {me >= 0 && myRole && (
            <div className="ms-me-card">
              <RoleCard role={myRole} open={cardOpen} onFlip={flip} small={s.phase !== 'role'} />
              {!iAlive && !over && <span className="ms-me-dead">Đã ra đi</span>}
            </div>
          )}
          <div className={`ms-panel ${mustAct && !acted ? 'ms-need' : ''}`}>
            {prompt}
            {buttons && <div className="ms-btns">{buttons}</div>}
          </div>
          {me >= 0 && myNotes.length > 0 && cardOpen && (
            <details className="ms-notes" open>
              <summary>Sổ tay bí mật</summary>
              <ol>{myNotes.map(noteLine)}</ol>
            </details>
          )}
          <div className="ms-feed">
            <h4>Bảng tin công ty</h4>
            <ol ref={feedRef}>{s.feed.map(feedLine)}</ol>
          </div>
        </aside>
      </div>

      {reveal}

      {over && !hideOver && (
        <div className="ms-over" role="dialog" aria-label="Kết thúc ván">
          {(myTeamWon || me < 0) && <Confetti />}
          <div className={`ms-over-card ms-over-${s.winner}`}>
            <small>Kết thúc ván</small>
            <h3>{s.winner ? TEAM_NAME[s.winner] : ''} chiến thắng!</h3>
            {me >= 0 && <p className="ms-over-me">{myTeamWon ? 'Bạn thắng rồi! 🎉' : 'Tiếc quá, lần sau nhé!'}</p>}
            <ul className="ms-over-grid">
              {s.players.map((p, j) => {
                const r = s.roles[p] || 'villager'
                const win = teamOf(r) === s.winner
                return (
                  <li key={p} className={`${win ? 'ms-w' : ''} ${s.alive[p] ? '' : 'ms-d'}`} style={{ '--j': j, '--rc': ROLE_INFO[r].color, '--rs': ROLE_INFO[r].soft } as CSSProperties}>
                    <Face seat={p} size={46} dead={!s.alive[p]} wolfy={r === 'wolf'} />
                    <b>{shown(p)}</b>
                    <span><RoleIcon role={r} size={20} /> {ROLE_INFO[r].name}</span>
                  </li>
                )
              })}
            </ul>
            <button type="button" className="ms-btn" onClick={() => setHideOver(true)}>Xem lại bàn</button>
          </div>
        </div>
      )}
    </div>
  )
}
