import { getItem, setItem } from './storage'
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  COLOR_NAMES,
  DEFAULT_SETTINGS,

  doAuto,
  doMove,
  doRoll,
  doCard,
  choices,
  cardTargets,
  canUseCard,
  rollValues,
  CARD_INFO,
  type Card,
  newGame,
  progress,
  seatName,
  setBoardSize,
  specOf,
  turnLimitMs,
  type Room,
  type Settings,
} from './game/engine'
import { Board } from './Board'
import { Dice, DieFace } from './Dice'
import { PonyBadge } from './Pony'
import { SeatHead } from './look/Head'
import { LookPicker } from './look/LookPicker'
import { useMyLook, useRoomLook } from './look/useRoomLook'
import { webglAvailable } from './board3d/webgl'
const Board3D = lazy(() => import('./Board3D').then((m) => ({ default: m.Board3D })))
import { Confetti } from './Confetti'
import { COLORS } from './theme'
import { MusicButton } from './MusicButton'
import { setMusicPlace } from './music'
import { ThemeButton } from './ThemeButton'
import { connectLocal, connectOnline, createOnlineRoom, ensureAuth, friendlyError, getDb, onlineEnabled, CHAT_MAX, type ChatMsg, type Reaction, type RoomConn } from './net/store'
import { AWAY_MS, isPureBot, toHuman, toMachine } from './net/life'
import { useAway, useLobby } from './net/useLobby'
import { useIdle } from './net/useIdle'
import { matcher, type Matcher } from './net/match'
import { addBots, dropBots, useMatch } from './net/useMatch'
import { MatchBox, OpenDoor, QuickButton } from './hub/MatchBox'
import { setMuted, sfx, useMuted } from './sound'
import { GameStrip } from './hub/GameStrip'

function getId() {
  let id = getItem('ccn_pid')
  if (!id) {
    id = 'p' + Math.random().toString(36).slice(2, 10)
    setItem('ccn_pid', id)
  }
  return id
}

const BOT_NAMES = ['Máy 1', 'Máy 2', 'Máy 3', 'Máy 4', 'Máy 5', 'Máy 6']

function emptyRoom(code: string, me: { id: string; name: string }): Room {
  return {
    code,
    hostId: me.id,
    createdAt: Date.now(),
    status: 'lobby',
    settings: { ...DEFAULT_SETTINGS },
    seats: [{ id: me.id, name: me.name }, null, null, null],
  }
}

/** Ghép người lạ vào phòng cờ cá ngựa */
const match = matcher('cangua', (s) => (s.big ? 6 : 4), getDb)

type Mode = { kind: 'home' } | { kind: 'room'; conn: RoomConn; code: string; me: string } | { kind: 'idle'; code: string }

export default function App() {
  const myId = useMemo(getId, [])
  const [name, setName] = useState(() => getItem('ccn_name') || '')
  const [mode, setMode] = useState<Mode>({ kind: 'home' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [finding, setFinding] = useState(false)

  const saveName = (n: string) => {
    setName(n)
    setItem('ccn_name', n)
  }
  const myName = name.trim() || 'Người chơi'

  // online: mã người chơi = uid đăng nhập ẩn danh (luật database dựa vào uid này)
  const openOnline = useCallback(async (code: string) => {
    setErr('')
    setBusy(true)
    try {
      const uid = await ensureAuth(code)
      const conn = connectOnline(code, uid, (old) => {
        // giữ luật và cỡ bàn của phòng cũ
        const fresh = emptyRoom(code, { id: uid, name: getItem('ccn_name')?.trim() || 'Người chơi' })
        return { ...fresh, settings: { ...old.settings, pub: false, auto: false }, seats: old.seats.map((_, i) => fresh.seats[i] ?? null) }
      })
      setMode({ kind: 'room', conn, code, me: uid })
      const url = new URL(location.href)
      url.searchParams.set('room', code)
      history.replaceState(null, '', url)
    } catch (e) {
      setErr(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    const code = new URLSearchParams(location.search).get('room')
    if (code && onlineEnabled && getItem('ccn_name')) openOnline(code.toUpperCase())
  }, [openOnline])

  const leave = () => {
    if (mode.kind === 'room') mode.conn.close()
    setMode({ kind: 'home' })
    const url = new URL(location.href)
    url.searchParams.delete('room')
    history.replaceState(null, '', url)
  }

  /** Ghép ngẫu nhiên: vào phòng đang chờ, chưa có thì mở phòng để người sau vào. `skip` = phòng vừa rời */
  const quick = async (skip = '') => {
    setErr('')
    setBusy(true)
    setFinding(true)
    try {
      const uid = await ensureAuth()
      const found = await match.join({ id: uid, name: myName }, (o) => o.code !== skip)
      const fresh = (c: string): Room => {
        const r = emptyRoom(c, { id: uid, name: myName })
        return { ...r, settings: { ...r.settings, pub: true, auto: true } }
      }
      await openOnline(found || (await createOnlineRoom(uid, fresh)))
    } catch (e) {
      setErr(String((e as Error).message || e))
    } finally {
      setBusy(false)
      setFinding(false)
    }
  }

  if (mode.kind === 'room') {
    const move = (code: string) => {
      mode.conn.close()
      openOnline(code)
    }
    const rematch = () => {
      leave()
      quick(mode.code)
    }
    const idle = () => {
      mode.conn.close()
      setMode({ kind: 'idle', code: mode.code })
    }
    return <RoomView key={mode.code} conn={mode.conn} myId={mode.me} myName={myName} match={match} onLeave={leave} onMove={move} onRematch={rematch} onIdle={idle} />
  }
  if (mode.kind === 'idle') return <IdleNotice code={mode.code} busy={busy} err={err} onBack={() => openOnline(mode.code)} onHome={leave} />

  const urlCode = new URLSearchParams(location.search).get('room') || ''
  return (
    <Home
      name={name}
      setName={saveName}
      err={err}
      busy={busy}
      initialCode={urlCode}
      finding={finding}
      onQuick={() => quick()}
      onCreate={async () => {
        setErr('')
        setBusy(true)
        let code = ''
        try {
          const uid = await ensureAuth()
          code = await createOnlineRoom(uid, (c) => emptyRoom(c, { id: uid, name: myName }))
        } catch (e) {
          setErr(String((e as Error).message || e))
        } finally {
          setBusy(false)
        }
        if (code) openOnline(code)
      }}
      onJoin={(code) => {
        if (!code.trim()) return setErr('Nhập mã phòng nhé.')
        openOnline(code.trim().toUpperCase())
      }}
      onLocal={() => {
        const r = emptyRoom('MAY-NAY', { id: myId, name: myName })
        r.seats = [{ id: myId, name: myName }, { id: 'bot1', name: BOT_NAMES[1], bot: true }, { id: 'bot2', name: BOT_NAMES[2], bot: true }, { id: 'bot3', name: BOT_NAMES[3], bot: true }]
        setMode({ kind: 'room', conn: connectLocal(r, myId), code: 'local', me: myId })
      }}
    />
  )
}

function Home(props: {
  name: string
  setName: (n: string) => void
  err: string
  busy: boolean
  initialCode: string
  finding: boolean
  onQuick: () => void
  onCreate: () => void
  onJoin: (code: string) => void
  onLocal: () => void
}) {
  const [code, setCode] = useState(props.initialCode)
  const [look, pickLook] = useMyLook()
  return (
    <div className="home">
      <Bunting />
      <MusicButton corner />
      <ThemeButton corner />
      <div className="home-card">
        <div className="mascots">
          {[0, 1, 2, 3].map((s) => (
            <span key={s} style={{ animationDelay: `${s * 0.15}s` }}>
              <PonyBadge seat={s} size={58} />
            </span>
          ))}
        </div>
        <h1>Cờ Cá Ngựa</h1>
        <p className="sub">Tạo phòng, mời đồng nghiệp và cùng chơi trực tuyến.</p>
        <label className="field">
          <span>Tên của bạn</span>
          <input value={props.name} maxLength={18} placeholder="Nhập tên hiển thị" onChange={(e) => props.setName(e.target.value)} />
        </label>
        <LookPicker code={look} onPick={pickLook} />
        {onlineEnabled ? (
          <>
            <QuickButton finding={props.finding} disabled={props.busy || !props.name.trim()} onClick={props.onQuick} />
            <button className="btn big" disabled={props.busy || !props.name.trim()} onClick={props.onCreate}>
              {props.busy && !props.finding ? 'Đang tạo phòng…' : 'Tạo phòng mới'}
            </button>
            <div className="join-row">
              <input value={code} maxLength={8} placeholder="Mã phòng" onChange={(e) => setCode(e.target.value.toUpperCase())} />
              <button className="btn" disabled={!props.name.trim()} onClick={() => props.onJoin(code)}>
                Vào phòng
              </button>
            </div>
          </>
        ) : (
          <div className="note">
            Chế độ trực tuyến chưa được cấu hình. Bạn vẫn có thể chơi thử với máy tính.
          </div>
        )}
        <button className="btn ghost" onClick={props.onLocal}>
          Chơi thử trên máy này cùng máy tính
        </button>
        {props.err && <div className="error">{props.err}</div>}
        <GameStrip current="cangua" />
        <details className="rules">
          <summary>Luật chơi</summary>
          <ul>
            <li>Bàn 4 người: mỗi người 4 ngựa. Bàn 6 người: mỗi người 2 ngựa, chủ phòng chọn bàn trong phòng chờ.</li>
            <li>Gieo được 6 điểm mới được xuất quân (có thể cho phép thêm 1 điểm).</li>
            <li>Mặc định gieo 2 xúc xắc: chọn đi từng viên cho hai ngựa khác nhau, hoặc gộp cả hai cho một ngựa. Có viên 6 thì được xuất quân; gieo đôi được thêm một lượt. Chủ phòng có thể chuyển về 1 xúc xắc, khi đó gieo 6 được thêm lượt.</li>
            <li>Ô quà trên đường trao thẻ vật phẩm (khiên chống bị đá, tăng tốc, gieo lại, đổi chỗ), giữ tối đa 3 thẻ và dùng trong lượt của mình.</li>
            <li>Đi đúng vào ô có ngựa đối thủ sẽ đưa ngựa đó về chuồng.</li>
            <li>Không được nhảy qua đầu ngựa khác (có thể tắt), không đứng chung ô với ngựa nhà.</li>
            <li>Đi hết một vòng tới ô sao (cửa chuồng) rồi lên các bậc 1–6; không được vượt qua ngựa nhà trong chuồng.</li>
            <li>Ai đưa đủ ngựa vào chuồng trước thì thắng (bàn 4 người chọn 2, 3 hoặc 4 ngựa; bàn 6 người chọn 1 hoặc 2 ngựa).</li>
            <li>Mỗi lượt có giới hạn thời gian; khi hết thời gian, hệ thống tự động đi thay.</li>
          </ul>
        </details>
      </div>
    </div>
  )
}

const EMOJIS = ['👏', '😂', '😱', '🔥', '🐴', '😭', '🙏', '😎']

interface FloatR extends Reaction {
  x: number
}

/** Hiện sau khi tự rời phòng vì bỏ quên trang */
export function IdleNotice(props: { code: string; busy: boolean; err: string; onBack: () => void; onHome: () => void }) {
  return (
    <div className="loading" role="status">
      <p>
        Bạn không thao tác trong 15 phút nên đã tạm rời phòng <b>{props.code}</b>.
      </p>
      <button className="btn primary" disabled={props.busy} onClick={props.onBack}>
        {props.busy ? 'Đang vào…' : 'Vào lại'}
      </button>
      <button className="btn ghost" onClick={props.onHome}>
        Về trang chủ
      </button>
      {props.err && <div className="error">{props.err}</div>}
    </div>
  )
}

function RoomView({ conn, myId, myName, match, onLeave, onMove, onRematch, onIdle }: { conn: RoomConn; myId: string; myName: string; match: Matcher; onLeave: () => void; onMove: (code: string) => void; onRematch: () => void; onIdle: () => void }) {
  useIdle(conn.online, onIdle)
  const [room, setRoom] = useState<Room | null | undefined>(undefined)
  const [present, setPresent] = useState<Set<string>>(new Set())
  const [now, setNow] = useState(conn.now())
  const [floats, setFloats] = useState<FloatR[]>([])
  const muted = useMuted()
  const inPlay = room?.status === 'playing'
  useEffect(() => {
    setMusicPlace(inPlay ? 'play' : 'lobby')
    return () => setMusicPlace('lobby')
  }, [inPlay])
  const [copied, setCopied] = useState(false)
  const boardRef = useRef<HTMLElement>(null)
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [view3d, setView3d] = useState(() => getItem('ccn_view') !== '2d' && webglAvailable())
  const [showLink, setShowLink] = useState(false)
  const [tall, setTall] = useState(() => matchMedia('(max-width: 900px)').matches)
  useEffect(() => {
    const q = matchMedia('(max-width: 900px)')
    const f = () => setTall(q.matches)
    q.addEventListener('change', f)
    return () => q.removeEventListener('change', f)
  }, [])
  const autoSeq = useRef(-1)
  const singleSeq = useRef(-1)
  const cardFxSeq = useRef(-1)
  const lastTurnSeq = useRef(-1)
  const nextSwap = useRef(0)

  // trạng thái kết nối máy chủ + lỗi ghi
  const [connOk, setConnOk] = useState(true)
  const [everConn, setEverConn] = useState(!conn.online)
  const [netErr, setNetErr] = useState('')
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined
    const off = conn.onConnected((c) => {
      clearTimeout(t)
      if (c) {
        setConnOk(true)
        setEverConn(true)
      } else t = setTimeout(() => setConnOk(false), 2500) // bỏ qua chập chờn ngắn
    })
    const offE = conn.onError((m) => setNetErr(m))
    return () => {
      clearTimeout(t)
      off()
      offE()
    }
  }, [conn])
  useEffect(() => {
    if (!netErr) return
    const t = setTimeout(() => setNetErr(''), 6000)
    return () => clearTimeout(t)
  }, [netErr])
  const banner = !connOk ? (everConn ? 'Mất kết nối tới máy chủ, đang tự kết nối lại… Ván chơi vẫn được giữ nguyên.' : 'Máy chủ đang đông người chơi, đang thử kết nối… Bạn chờ chút hoặc quay lại sau ít phút nhé.') : netErr

  useEffect(() => conn.subscribe(setRoom), [conn])
  useEffect(() => {
    ;(window as unknown as { __ccnRoom?: Room | null }).__ccnRoom = room // để kiểm thử tự động đọc trạng thái
  }, [room])
  useEffect(() => conn.onPresence(setPresent), [conn])
  useEffect(
    () =>
      conn.onReaction((r) => {
        const f = { ...r, x: 10 + Math.random() * 80 }
        setFloats((fs) => [...fs.slice(-12), f])
        setTimeout(() => setFloats((fs) => fs.filter((x) => x.id !== r.id)), 2600)
      }),
    [conn],
  )
  // chat
  const [allChat, setChat] = useState<ChatMsg[]>([])
  // phòng được làm mới thì không hiện tin nhắn của nhóm trước
  const chat = useMemo(() => allChat.filter((m) => m.t >= (room?.resetAt ?? 0)), [allChat, room?.resetAt])
  const [pop, setPop] = useState<ChatMsg | null>(null)
  const lastChatId = useRef<string | null>(null)
  useEffect(
    () =>
      conn.onChat((msgs) => {
        setChat(msgs)
        const last = msgs[msgs.length - 1]
        const first = lastChatId.current === null // lần nhận đầu: chỉ ghi nhận, không bật thông báo tin cũ
        if (first) {
          lastChatId.current = last?.id ?? ''
          return
        }
        if (!last || last.id === lastChatId.current) return
        lastChatId.current = last.id
        if (last.uid === myId) return
        setPop(last)
        sfx.step()
      }),
    [conn, myId],
  )
  useEffect(() => {
    if (!pop) return
    const t = setTimeout(() => setPop((p) => (p?.id === pop.id ? null : p)), 4500)
    return () => clearTimeout(t)
  }, [pop])

  useEffect(() => {
    const iv = setInterval(() => setNow(conn.now()), 250)
    return () => clearInterval(iv)
  }, [conn])

  const game = room?.game
  const isHost = room?.hostId === myId || !conn.online
  const mySeats = room ? room.seats.map((s, i) => (s && s.id === myId && !s.bot ? i : -1)).filter((i) => i >= 0) : []
  const myTurn = !!game && game.phase !== 'over' && room?.status === 'playing' && mySeats.includes(game.turn)
  const moves = useMemo(() => (room && game && game.phase === 'move' ? choices(game, game.turn, room.settings) : []), [room, game])
  const [sel, setSel] = useState<number | null>(null)
  const [cardMode, setCardMode] = useState<Card | null>(null)
  const [cardFx, setCardFx] = useState<{ seat: number; card: Card; seq: number } | null>(null)
  const dieOpts = useMemo(() => {
    if (!game || game.phase !== 'move') return []
    const opts = game.rem.map((v, i) => ({ die: i, value: v, label: game.rem.length > 1 ? `Viên ${i + 1}` : 'Xúc xắc' }))
    if (game.rem.length === 2) opts.push({ die: -1, value: game.rem[0] + game.rem[1], label: 'Gộp' })
    return opts.map((o) => ({ ...o, ok: moves.some((m) => m.die === o.die || (o.die >= 0 && m.value === o.value && m.die >= 0)) }))
  }, [game, moves])
  const effSel = dieOpts.find((o) => o.die === sel && o.ok) ? sel! : (dieOpts.find((o) => o.ok)?.die ?? 0)
  const selMoves = moves.filter((m) => (effSel >= 0 ? m.die >= 0 && m.value === game?.rem[effSel] : m.die === -1))
  const mySeatNow = game && mySeats.includes(game.turn) ? game.turn : mySeats[0] ?? -1
  const myHand = game && mySeatNow >= 0 ? game.hands[mySeatNow] : []
  const myMoves = !myTurn ? [] : cardMode ? cardTargets(room!, game!.turn, cardMode) : selMoves
  useEffect(() => {
    setSel(null)
    setCardMode(null)
  }, [game?.seq])
  useEffect(() => {
    const lc = game?.lastCard
    if (!lc || cardFxSeq.current === lc.seq) return
    const first = cardFxSeq.current === -1
    cardFxSeq.current = lc.seq
    if (first && conn.online) return
    setCardFx({ seat: lc.seat, card: lc.card, seq: lc.seq })
    sfx.home()
    const t = setTimeout(() => setCardFx((f) => (f?.seq === lc.seq ? null : f)), 1800)
    return () => clearTimeout(t)
  }, [game?.lastCard, conn])

  // điều khiển bot / hết giờ
  const hostPresent = room ? present.has(room.hostId) : false
  const seatedPresent = room ? [...present].filter((id) => room.seats.some((s) => s && s.id === id)).sort() : []
  const driver = !conn.online || (hostPresent ? room?.hostId === myId : (seatedPresent[0] ?? [...present].sort()[0]) === myId)
  useEffect(() => {
    if (!room || !game || room.status !== 'playing' || game.phase === 'over') return
    const limit = turnLimitMs(room) + (driver ? 0 : 4000)
    if (now - game.turnStartedAt >= limit && autoSeq.current !== game.seq) {
      autoSeq.current = game.seq
      const seq = game.seq
      conn.mutate((r) => doAuto(r, conn.now(), seq))
    }
  }, [now, room, game, driver, conn])

  const away = useAway(present, room ? [room.hostId, ...room.seats.flatMap((s) => (s && !isPureBot(s) ? [s.id] : []))] : [], now, connOk)
  const hostAway = conn.online && !isHost && !!room && away(room.hostId) > 3000
  const member = !!room && (room.hostId === myId || room.seats.some((s) => s?.id === myId))
  const myLook = useRoomLook(myId, room ? { seats: room.seats, opts: room.settings } : null, (edit) =>
    conn.mutate((r) => {
      const settings = edit(r.seats, r.settings)
      return settings ? { ...r, settings } : undefined
    }),
  )
  const { stand } = useLobby({ enabled: conn.online, conn, room, seatCount: room?.seats.length ?? 0, me: { id: myId, name: myName }, now, away, driver: driver && member })

  // `fill` = số chỗ cần có máy ngồi thêm khi thiếu người (phòng ghép ngẫu nhiên)
  const start = (fill = 0) =>
    conn.mutate((r) => {
      if (r.status === 'playing') return
      if (fill) r.seats = addBots(r.seats, 2, fill, (i) => ({ id: 'bot' + i + Math.random().toString(36).slice(2, 5), name: BOT_NAMES[i], bot: true }))
      if (r.seats.filter(Boolean).length < 2) return
      r.status = 'playing'
      r.game = newGame(r, conn.now())
      return r
    })
  const backToLobby = () =>
    conn.mutate((r) => {
      if (r.status === 'lobby') return
      r.status = 'lobby'
      delete r.game
      if (r.settings.auto) r.seats = dropBots(r.seats)
      return r
    })
  // phòng do nút Chơi ngay mở
  const auto = conn.online && room?.settings.auto === true
  const pairing = useMatch({
    on: conn.online && room?.settings.pub === true, auto, live: connOk, conn, room, code: room?.code ?? '', me: { id: myId, name: myName }, match, min: 2, seatCount: room?.seats.length ?? 0,
    present, now, away, driver: driver && member, start: () => start(4), again: backToLobby, move: onMove,
  })

  // giữa ván: ai vắng quá lâu thì máy đi thay; mình quay lại thì lấy lại ghế
  useEffect(() => {
    if (!conn.online || !connOk || !member || !room || !game || room.status !== 'playing' || game.phase === 'over' || now < nextSwap.current) return
    const swap = (r: Room) => {
      let changed = false
      const seats = r.seats.map((s) => {
        if (!s || isPureBot(s)) return s
        const next = s.bot ? (s.id === myId ? toHuman(s) : s) : driver && s.id !== myId && away(s.id) >= AWAY_MS ? toMachine(s) : s
        changed ||= next !== s
        return next
      })
      return changed ? seats : null
    }
    if (!swap(room)) return
    nextSwap.current = now + 2000
    conn.mutate((r) => {
      const seats = r.status === 'playing' && swap(r)
      if (!seats) return
      r.seats = seats
      return r
    })
  }, [now, room, game, conn, connOk, member, driver, away, myId])

  // tự đi khi chỉ có 1 nước
  useEffect(() => {
    if (!game || !myTurn || game.phase !== 'move' || moves.length !== 1 || cardMode) return
    if (game.hands[game.turn]?.length) return // còn thẻ thì để người chơi tự quyết
    if (singleSeq.current === game.seq) return
    singleSeq.current = game.seq
    const seq = game.seq
    const m = moves[0]
    const t = setTimeout(() => conn.mutate((r) => (r.game?.seq === seq ? doMove(r, m.horse, conn.now(), m.die) : undefined)), 750)
    return () => clearTimeout(t)
  }, [game, myTurn, moves, conn, cardMode])

  // âm báo tới lượt
  useEffect(() => {
    if (!game) return
    if (myTurn && game.phase === 'roll' && lastTurnSeq.current !== game.seq) {
      const prev = lastTurnSeq.current
      lastTurnSeq.current = game.seq
      if (prev !== -1 && conn.online) sfx.turn()
    }
    if (game.phase === 'over' && lastTurnSeq.current !== -999) {
      lastTurnSeq.current = -999
      sfx.win()
    }
  }, [game, myTurn, conn])

  const roll = useCallback(() => {
    if (!myTurn || game?.phase !== 'roll') return
    const seq = game.seq
    conn.mutate((r) => {
      if (!r.game || r.game.seq !== seq || r.game.phase !== 'roll') return
      if (r.seats[r.game.turn]?.id !== myId) return
      return doRoll(r, rollValues(r.settings), conn.now())
    })
  }, [myTurn, game, conn, myId])

  const pick = (h: number) => {
    if (!game) return
    const seq = game.seq
    const card = cardMode
    const die = effSel
    setCardMode(null)
    conn.mutate((r) => {
      if (r.game?.seq !== seq || r.seats[r.game.turn]?.id !== myId) return
      return card ? doCard(r, r.game.turn, card, conn.now(), h) : doMove(r, h, conn.now(), die)
    })
  }
  const useCard = (card: Card) => {
    if (!game || !myTurn) return
    if (CARD_INFO[card].target) {
      setCardMode(cardMode === card ? null : card)
      return
    }
    const seq = game.seq
    conn.mutate((r) => (r.game?.seq === seq && r.seats[r.game.turn]?.id === myId ? doCard(r, r.game.turn, card, conn.now()) : undefined))
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault()
        roll()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [roll])

  if (room === undefined)
    return (
      <div className="loading">
        <p>Đang vào phòng…</p>
        {banner && <p className="net-msg">{banner}</p>}
        {banner && (
          <button className="btn" onClick={onLeave}>
            Về trang chủ
          </button>
        )}
      </div>
    )
  if (room === null)
    return (
      <div className="loading">
        <p>Không tìm thấy phòng này.</p>
        <button className="btn" onClick={onLeave}>
          Về trang chủ
        </button>
      </div>
    )

  const link = `${location.origin}${location.pathname}?room=${room.code}`
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setShowLink(true)
    }
  }

  const act = (fn: (r: Room) => Room | void) => conn.mutate(fn)
  const lobby = room.status === 'lobby'
  const big = room.settings.big
  const lookSeat = room.seats.findIndex((s) => s?.id === myId)
  const humans = room.seats.filter((s) => s && !s.bot).length
  const filled = room.seats.filter(Boolean).length

  const takeSeat = (i: number) =>
    act((r) => {
      if (r.status !== 'lobby' || r.seats[i]) return
      if (conn.online) r.seats = r.seats.map((s) => (s && s.id === myId ? null : s))
      const humanCount = r.seats.filter((s) => s && s.id === myId).length
      r.seats[i] = { id: myId, name: conn.online || humanCount === 0 ? myName : `Người chơi ${i + 1}` }
      return r
    })
  const clearSeat = (i: number) => {
    if (room.seats[i]?.id === myId) stand()
    act((r) => {
      if (r.status !== 'lobby') return
      r.seats[i] = null
      return r
    })
  }
  const addBot = (i: number) =>
    act((r) => {
      if (r.seats[i] || r.status !== 'lobby') return
      r.seats[i] = { id: 'bot' + i + Math.random().toString(36).slice(2, 5), name: BOT_NAMES[i], bot: true }
      return r
    })
  const reclaim = (i: number) =>
    act((r) => {
      const s = r.seats[i]
      if (!s || !s.bot || s.id.startsWith('bot')) return
      if (s.id !== myId && r.hostId !== myId) return
      r.seats[i] = toHuman(s)
      return r
    })
  const botify = (i: number) =>
    act((r) => {
      const s = r.seats[i]
      if (!s || s.bot) return
      r.seats[i] = toMachine(s)
      return r
    })
  const setSetting = <K extends keyof Settings>(k: K, v: Settings[K]) =>
    act((r) => {
      if (r.status !== 'lobby') return
      r.settings = { ...r.settings, [k]: v }
      return r
    })
  const setBig = (big: boolean) =>
    act((r) => {
      if (r.status !== 'lobby' || !setBoardSize(r, big)) return
      // chơi trên một máy: ghế mới thêm có sẵn máy ngồi
      if (big && !conn.online) r.seats = r.seats.map((s, i) => s || (i > 3 ? { id: 'bot' + i, name: BOT_NAMES[i], bot: true } : null))
      return r
    })
  const shownSeat = game ? (game.phase === 'over' && game.winner >= 0 ? game.winner : game.turn) : 0
  const turnColor = COLORS[shownSeat]
  const remain = game ? Math.max(0, turnLimitMs(room) - (now - game.turnStartedAt)) : 0
  const ranking = game
    ? room.seats
        .map((s, i) => ({ s, i, p: game.horses[i].reduce((a, b) => a + progress(b, specOf(room.settings).loop), 0) }))
        .filter((x) => x.s)
        .sort((a, b) => (a.i === game.winner ? -1 : b.i === game.winner ? 1 : b.p - a.p))
    : []

  return (
    <div className="room">
      {banner && (
        <div className="net-banner" role="status">
          {banner}
        </div>
      )}
      <Bunting />
      {game?.phase === 'over' && <Confetti key={game.seq} colors={[COLORS[game.winner].main, COLORS[game.winner].light, '#FFD54A', '#fff']} />}
      <header className="topbar">
        <button className="btn ghost sm" onClick={onLeave}>
          ← Thoát
        </button>
        <div className="title">
          <span className="brand">Cờ Cá Ngựa</span>
          {conn.online ? (
            <button className="code" onClick={copy} title="Sao chép liên kết mời">
              Phòng <b>{room.code}</b> · {copied ? 'Đã sao chép' : <><span className="long">Sao chép liên kết mời</span><span className="short">Mời</span></>}
            </button>
          ) : (
            <span className="code">Chơi trên máy này</span>
          )}
        </div>
        <div className="tools">
          <MusicButton />
          <ThemeButton />
          {webglAvailable() && (
            <button
              className={'btn ghost sm view-btn' + (view3d ? ' on' : '')}
              onClick={() => {
                setItem('ccn_view', view3d ? '2d' : '3d')
                setView3d(!view3d)
              }}
              title="Chuyển bàn cờ 2D / 3D"
            >
              {view3d ? '3D' : '2D'}
            </button>
          )}
        <button
          className="btn ghost sm"
          onClick={() => {
            setMuted(!muted)
          }}
          title="Âm thanh"
        >
          {muted ? '🔇' : '🔊'}
        </button>
        </div>
      </header>

      {myTurn && game?.phase === 'roll' && (
        <button className="fab-roll" onClick={roll} aria-label="Gieo xúc xắc">
          Gieo
        </button>
      )}
      <main className="layout">
        <section className={'board-wrap' + (big ? (tall ? ' hex tall' : ' hex') : '')} ref={boardRef} data-testid="board">
          {view3d ? (
            <Suspense fallback={<div className="loading-3d">Đang tải bàn cờ 3D…</div>}>
              <Board3D
                key={big ? 'hex' : 'vuong'}
                room={room}
                movable={myMoves}
                onPick={pick}
                shields={game?.shields}
                gifts={room.settings.items}
                viewSeat={mySeatNow >= 0 ? mySeatNow : 0}
                onKick={() => {
                  if (navigator.vibrate) navigator.vibrate(120)
                }}
              />
            </Suspense>
          ) : (
          <Board
            viewSeat={mySeats[0] ?? 0}
            tall={tall}
            room={room}
            movable={myMoves}
            shields={game?.shields}
            gifts={room.settings.items}
            onPick={pick}
            onKick={() => {
              boardRef.current?.animate(
                [0, -8, 7, -6, 5, -3, 0].map((x, i) => ({ transform: `translate(${x}px, ${i % 2 ? 3 : -2}px) rotate(${x / 6}deg)` })),
                { duration: 450, easing: 'ease-out' },
              )
              if (navigator.vibrate) navigator.vibrate(120)
            }}
          />
          )}
          {cardFx && (
            <div key={cardFx.seq} className="card-fx" style={{ ['--c' as string]: COLORS[cardFx.seat].main }}>
              <CardIcon card={cardFx.card} />
              <div>
                <small>{seatName(room, cardFx.seat)} dùng thẻ</small>
                <b>{CARD_INFO[cardFx.card].name}</b>
              </div>
            </div>
          )}
          {pop && (
            <div key={pop.id} className="chat-pop" role="status">
              <b>{pop.by}</b> {pop.text}
            </div>
          )}
          <div className="floats">
            {floats.map((f) => (
              <div key={f.id} className="float" style={{ left: f.x + '%' }}>
                <span>{f.e}</span>
                <small>{f.by}</small>
              </div>
            ))}
          </div>
          {game?.phase === 'over' && (
            <div className="winner-banner" style={{ ['--c' as string]: COLORS[game.winner].dark }}>
              <div className="trophy">🏆</div>
              <h2>{seatName(room, game.winner)} giành chiến thắng</h2>
              <ol>
                {ranking.map((x) => (
                  <li key={x.i}>
                    <i style={{ background: COLORS[x.i].main }} /> {x.s!.name} <small>· {game.kicks[x.i]} lần đá ngựa</small>
                  </li>
                ))}
              </ol>
              {pairing ? (
                <MatchBox view={pairing} status="over" min={2} seated={member} onRematch={onRematch} />
              ) : isHost ? (
                <div className="row">
                  <button className="btn primary" onClick={() => start()}>
                    Chơi ván mới
                  </button>
                  <button className="btn" onClick={backToLobby}>
                    Đổi người chơi
                  </button>
                </div>
              ) : (
                <p className="muted">Đang chờ chủ phòng mở ván mới…</p>
              )}
            </div>
          )}
        </section>

        <aside className="panel">
          {lobby ? (
            <>
              {pairing && <MatchBox view={pairing} status="lobby" min={2} seated={member} onStart={() => start(4)} />}
              <h3>Bàn cờ</h3>
              <div className="die-opts board-pick" role="group" aria-label="Chọn bàn cờ">
                <button className={'chip' + (big ? '' : ' on')} aria-pressed={!big} disabled={!isHost || (big && humans > 4)} onClick={() => setBig(false)}>
                  <b>4 người</b>
                  <small>Mỗi người 4 ngựa</small>
                </button>
                <button className={'chip' + (big ? ' on' : '')} aria-pressed={big} disabled={!isHost} onClick={() => setBig(true)}>
                  <b>6 người</b>
                  <small>Mỗi người 2 ngựa</small>
                </button>
              </div>
              {isHost && big && humans > 4 && <p className="hint">Đang có {humans} người nên chưa chuyển về bàn 4 người được.</p>}
              <h3>Người chơi</h3>
              <div className="seats">
                {room.seats.map((s, i) => (
                  <div key={i} className="seat" style={{ ['--c' as string]: COLORS[i].main, ['--l' as string]: COLORS[i].soft }}>
                    <SeatHead seat={i} accent={COLORS[i].main} size={40} none={<span className="dot" />} />
                    <div className="who">
                      {s ? (
                        <>
                          <b>
                            {s.bot ? '🤖 ' : ''}
                            {s.name}
                          </b>
                          <small>
                            {COLOR_NAMES[i]}
                            {s.id === room.hostId && ' · chủ phòng'}
                            {s.id === myId && !s.bot && ' · bạn'}
                            {conn.online && !s.bot && !present.has(s.id) && ' · offline'}
                          </small>
                        </>
                      ) : (
                        <small className="muted">Ghế {COLOR_NAMES[i]} trống</small>
                      )}
                    </div>
                    <div className="seat-actions">
                      {!s && (
                        <button className="btn sm" onClick={() => takeSeat(i)}>
                          {conn.online ? 'Chọn ghế' : 'Thêm người'}
                        </button>
                      )}
                      {!s && isHost && (
                        <button className="btn sm ghost" onClick={() => addBot(i)}>
                          Thêm máy
                        </button>
                      )}
                      {s && (s.id === myId || (isHost && (!auto || s.bot))) && (
                        <button className="btn sm ghost" onClick={() => clearSeat(i)} title="Bỏ khỏi ghế">
                          ✕
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {lookSeat >= 0 && <LookPicker code={myLook.code} onPick={myLook.pick} accent={COLORS[lookSeat].main} />}

              <h3>Luật</h3>
              <div className="settings">
                <Toggle label="Gieo 1 cũng được xuất quân" v={room.settings.exitOn1} disabled={!isHost} onChange={(v) => setSetting('exitOn1', v)} />
                <Toggle label="Không được nhảy qua đầu ngựa" v={room.settings.noJump} disabled={!isHost} onChange={(v) => setSetting('noJump', v)} />
                <Toggle
                  label="Lên chuồng chuẩn (bậc sau phải gieo đúng số)"
                  v={room.settings.strictHome}
                  disabled={!isHost}
                  onChange={(v) => setSetting('strictHome', v)}
                />
                <Toggle label="Gieo 2 xúc xắc, tự chia nước đi" v={room.settings.twoDice} disabled={!isHost} onChange={(v) => setSetting('twoDice', v)} />
                <Toggle label="Ô quà và thẻ vật phẩm" v={room.settings.items} disabled={!isHost} onChange={(v) => setSetting('items', v)} />
                <Toggle label="Phải dừng đúng ô sao rồi mới lên chuồng" v={room.settings.exactGate} disabled={!isHost} onChange={(v) => setSetting('exactGate', v)} />
                <Toggle label="Ngựa ở ô xuất phát không bị đá" v={room.settings.safeStart} disabled={!isHost} onChange={(v) => setSetting('safeStart', v)} />
                <label className="setting">
                  <span>Thắng khi về chuồng đủ</span>
                  <select value={room.settings.winCount} disabled={!isHost} onChange={(e) => setSetting('winCount', Number(e.target.value))}>
                    {big ? (
                      <>
                        <option value={1}>1 ngựa (ván nhanh)</option>
                        <option value={2}>2 ngựa (lâu hơn)</option>
                      </>
                    ) : (
                      <>
                        <option value={4}>4 ngựa (chuẩn, lâu)</option>
                        <option value={3}>3 ngựa (vừa)</option>
                        <option value={2}>2 ngựa (ván nhanh)</option>
                      </>
                    )}
                  </select>
                </label>
                <label className="setting">
                  <span>Thời gian mỗi lượt</span>
                  <select value={room.settings.turnSeconds} disabled={!isHost} onChange={(e) => setSetting('turnSeconds', Number(e.target.value))}>
                    {[10, 15, 20, 25, 40, 60].map((x) => (
                      <option key={x} value={x}>
                        {x} giây
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {conn.online && !auto && <OpenDoor on={room.settings.pub === true} host={isHost} onChange={(on) => setSetting('pub', on)} />}
              {auto ? null : isHost ? (
                <button className="btn primary big" disabled={filled < 2} onClick={() => start()}>
                  {filled < 2 ? 'Cần ít nhất 2 người chơi' : 'Bắt đầu ván'}
                </button>
              ) : (
                <p className="muted center">Đang chờ chủ phòng bắt đầu…</p>
              )}
              {showLink && <input className="link-box" readOnly value={link} onFocus={(e) => e.target.select()} />}
              {conn.online && (
                <p className="hint">
                  Mời đồng nghiệp: <button className="linklike" onClick={copy}>{copied ? 'đã sao chép' : 'sao chép liên kết'}</button>
                </p>
              )}
              {hostAway && !auto && <p className="muted center">Chủ phòng đang vắng. Phòng vẫn giữ chỗ và đợi chủ phòng quay lại.</p>}
            </>
          ) : game ? (
            <>
              <div className="turn-card" style={{ ['--c' as string]: turnColor.main, ['--l' as string]: turnColor.soft }}>
                <div className="turn-who">
                  <span className="dot" />
                  <div>
                    <small>{game.phase === 'over' ? 'Người thắng' : 'Đến lượt'}</small>
                    <b>{game.phase === 'over' ? seatName(room, shownSeat) : myTurn ? 'Bạn' + (mySeats.length > 1 ? ` (${COLOR_NAMES[game.turn]})` : '') : seatName(room, game.turn)}</b>
                  </div>
                </div>
                <div className="dice-row">
                  {[game.lastRoll?.value, ...(room.settings.twoDice ? [game.lastRoll?.value2] : [])].map((v, i) => {
                    const used = game.phase === 'move' && game.lastRoll?.seat === game.turn && !game.rem.includes(v || 0) && !(i === 1 && game.rem.length === 1 && game.rem[0] === v)
                    return (
                      <div key={i} className={used ? 'die-used' : ''}>
                        <Dice value={v || 0} seq={game.lastRoll?.seq || 0} color={game.lastRoll ? COLORS[game.lastRoll.seat].dark : undefined} size={room.settings.twoDice ? 62 : 76} bonus={i === 0 && (game.lastRoll?.value2 ? game.lastRoll.value === game.lastRoll.value2 : game.lastRoll?.value === 6)} />
                      </div>
                    )
                  })}
                </div>
                {game.lastRoll && (
                  <small className="roll-by">
                    {seatName(room, game.lastRoll.seat)} được {game.lastRoll.value2 ? `${game.lastRoll.value} và ${game.lastRoll.value2}` : `${game.lastRoll.value} điểm`}
                  </small>
                )}
                {game.phase !== 'over' && (
                  <div className="timer">
                    <div style={{ width: `${(remain / turnLimitMs(room)) * 100}%` }} />
                  </div>
                )}
                {myTurn && game.phase === 'roll' && (
                  <button className="btn primary big roll" onClick={roll}>
                    Gieo xúc xắc <kbd>Space</kbd>
                  </button>
                )}
                {myTurn && game.phase === 'move' && dieOpts.length > 1 && !cardMode && (
                  <div className="die-opts">
                    {dieOpts.map((o) => (
                      <button key={o.die} className={'chip' + (o.die === effSel ? ' on' : '')} disabled={!o.ok} onClick={() => setSel(o.die)}>
                        <small>{o.label}</small>
                        <b>{o.value}</b>
                      </button>
                    ))}
                  </div>
                )}
                {myTurn && game.phase === 'move' && !cardMode && (
                  <p className="hint strong">
                    Đi <b>{effSel >= 0 ? game.rem[effSel] : game.rem[0] + game.rem[1]}</b> bước: chọn quân đang sáng.
                  </p>
                )}
                {myTurn && cardMode && (
                  <p className="hint strong">
                    Chọn ngựa để dùng thẻ <b>{CARD_INFO[cardMode].name}</b>.{' '}
                    <button className="linklike" onClick={() => setCardMode(null)}>
                      Huỷ
                    </button>
                  </p>
                )}
                {!myTurn && game.phase !== 'over' && (
                  <p className="hint">{room.seats[game.turn]?.bot ? 'Máy đang tính nước đi…' : 'Đang chờ người chơi…'}</p>
                )}
              </div>

              {room.settings.items && mySeatNow >= 0 && game.phase !== 'over' && (
                <div className="hand">
                  <h3>Thẻ của bạn {myHand.length ? `(${myHand.length}/3)` : ''}</h3>
                  {myHand.length === 0 ? (
                    <p className="hint">Đi vào ô quà để nhận thẻ.</p>
                  ) : (
                    <div className="cards">
                      {myHand.map((c, i) => {
                        const ok = myTurn && canUseCard(room, game.turn, c)
                        return (
                          <button key={i} className={'card card-' + c + (cardMode === c ? ' on' : '')} disabled={!ok} onClick={() => useCard(c)} title={CARD_INFO[c].desc}>
                            <CardIcon card={c} />
                            <b>{CARD_INFO[c].name}</b>
                            <small>{CARD_INFO[c].desc}</small>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="players">
                {room.seats.map((s, i) =>
                  s ? (
                    <div key={i} className={'pl' + (game.turn === i && game.phase !== 'over' ? ' active' : '')} style={{ ['--c' as string]: COLORS[i].main }}>
                      <SeatHead seat={i} accent={COLORS[i].main} size={28} none={<span className="dot" />} />
                      <span className="nm">
                        {s.bot ? '🤖 ' : ''}
                        {s.name}
                        {s.id === myId && !s.bot ? ' (bạn)' : ''}
                      </span>
                      {conn.online && !s.bot && !present.has(s.id) && <span className="off">mất kết nối</span>}
                      {game.shields[i] && <span className="tag shield-tag">Khiên</span>}
                      {room.settings.items && game.hands[i].length > 0 && <span className="tag">{game.hands[i].length} thẻ</span>}
                      <span className="mini">
                        {game.horses[i].map((p, h) => (
                          <i key={h} className={p === -1 ? 'st' : p > 100 ? 'hm' : 'rd'} />
                        ))}
                      </span>
                      {isHost && conn.online && !s.bot && !present.has(s.id) && game.phase !== 'over' && (
                        <button className="btn xs ghost" onClick={() => botify(i)} title="Giao ghế này cho máy chơi thay">
                          Giao cho máy
                        </button>
                      )}
                      {s.bot && !s.id.startsWith('bot') && (s.id === myId || isHost) && game.phase !== 'over' && (
                        <button className="btn xs" onClick={() => reclaim(i)} title="Trả ghế về cho người chơi">
                          {s.id === myId ? 'Lấy lại ghế' : 'Trả ghế'}
                        </button>
                      )}
                    </div>
                  ) : null,
                )}
              </div>

              <div className="emojis">
                {EMOJIS.map((e) => (
                  <button key={e} onClick={() => conn.sendReaction(e, myName)}>
                    {e}
                  </button>
                ))}
              </div>

              <div className="log">
                {[...game.log].reverse().map((l, i) => (
                  <div key={game.log.length - i}>{l}</div>
                ))}
              </div>
              {isHost && (!auto || pairing?.humans === 1) && game.phase !== 'over' && (
                <button
                  className={'btn xs ' + (confirmEnd ? 'primary' : 'ghost')}
                  onClick={() => {
                    if (confirmEnd) {
                      setConfirmEnd(false)
                      backToLobby()
                    } else {
                      setConfirmEnd(true)
                      setTimeout(() => setConfirmEnd(false), 3000)
                    }
                  }}
                >
                  {confirmEnd ? 'Bấm lần nữa để huỷ ván' : 'Huỷ ván, về phòng chờ'}
                </button>
              )}
              {hostAway && !auto && <p className="muted center">Chủ phòng đang vắng. Ván vẫn chạy, quyền chủ phòng được giữ lại.</p>}
            </>
          ) : null}
          {conn.online && <ChatBox chat={chat} myId={myId} onSend={(t) => conn.sendChat(t, myName)} />}
          <div className="legend">
            <DieFace value={6} size={18} />{' '}
            {room.settings.twoDice ? 'Có viên 6 để xuất quân, gieo đôi được thêm lượt' : '6 điểm: xuất quân và thêm lượt'}
          </div>
        </aside>
      </main>
    </div>
  )
}

export function ChatBox({ chat, myId, onSend }: { chat: ChatMsg[]; myId: string; onSend: (t: string) => Promise<string | null> }) {
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const [sending, setSending] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [chat.length])
  const send = async () => {
    if (!text.trim() || sending) return
    setSending(true)
    const e = await onSend(text)
    setSending(false)
    if (e) setErr(e)
    else {
      setErr('')
      setText('')
    }
  }
  return (
    <div className="chat">
      <div className="chat-title">Trò chuyện</div>
      <div className="chat-list" ref={listRef}>
        {chat.length === 0 && <div className="muted chat-empty">Chưa có tin nhắn. Chào cả phòng một câu nhé.</div>}
        {chat.map((m) => (
          <div key={m.id} className={'chat-msg' + (m.uid === myId ? ' me' : '')}>
            {m.uid !== myId && <b>{m.by}</b>}
            <span>{m.text}</span>
          </div>
        ))}
      </div>
      <form
        className="chat-form"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <input
          value={text}
          maxLength={CHAT_MAX}
          placeholder="Nhắn cho cả phòng…"
          aria-label="Tin nhắn"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
        />
        <button className="btn sm primary" disabled={!text.trim() || sending}>
          Gửi
        </button>
      </form>
      {err && <div className="chat-err">{err}</div>}
    </div>
  )
}

export function CardIcon({ card }: { card: Card }) {
  const paths: Record<Card, React.ReactNode> = {
    shield: <path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z" />,
    boost: <path d="M13 2L4 14h7l-1 8 9-12h-7z" />,
    reroll: (
      <>
        <path d="M20 12a8 8 0 1 1-2.3-5.7" fill="none" strokeWidth="2.6" />
        <path d="M21 3v6h-6z" />
      </>
    ),
    swap: (
      <>
        <path d="M4 8h13l-3-3M20 16H7l3 3" fill="none" strokeWidth="2.6" />
      </>
    ),
  }
  return (
    <svg className="card-icon" viewBox="0 0 24 24" aria-hidden stroke="currentColor" fill="currentColor" strokeLinecap="round" strokeLinejoin="round">
      {paths[card]}
    </svg>
  )
}

export function Bunting() {
  return (
    <div className="bunting" aria-hidden>
      {Array.from({ length: 28 }, (_, i) => (
        <span key={i} style={{ ['--c' as string]: COLORS[i % 4].main, animationDelay: `${(i % 7) * 0.2}s` }} />
      ))}
    </div>
  )
}

function Toggle({ label, v, onChange, disabled }: { label: string; v: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={'setting toggle' + (disabled ? ' disabled' : '')}>
      <span>{label}</span>
      <input type="checkbox" checked={v} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <i />
    </label>
  )
}

