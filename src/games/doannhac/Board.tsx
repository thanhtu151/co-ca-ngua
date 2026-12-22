// Giao diện "Đoán Bài Hát": nhạc công gõ phím cho đàn hát từng nốt (hoặc xếp emoji), cả phòng đoán tên bài.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import type { BoardProps } from '../types'
import { isMuted, setMuted, sfx } from '../../sound'
import { Critter } from '../vedoan/Critter'
import { SEAT_DEEP, SEAT_TINTS } from '../vedoan/look'
import { hintSlots } from '../vedoan/logic'
import {
  LISTEN_SONGS, MAX_CLUE, MAX_GUESS_LEN, MAX_TITLE_LEN, PICK_PTS,
  choiceTitle, deadline, hasGuessed, pickOpen, remainingMs, result, revealedAt, songNo, songOf, titleOk,
  type DNAction, type DNState, type FeedItem,
} from './logic'
import { EMOJIS, EMOJI_KEYS, songById, type Song } from './songs'
import { DRUM, DRUMS, DRUM_BASE, VOICES, audioReady, playNote, playSong, songTimes, wakeAudio } from './synth'
import './doannhac.css'

/** Gói tiếng đàn: k = mốc bắt đầu lượt, v = tiếng đàn, n = các nốt, t = lúc gõ (ms từ đầu lượt) */
export interface NoteBatch {
  k: number
  seat: number
  v: number
  n: number[]
  t: number[]
}

export type DoanNhacBoardProps = BoardProps<DNState, DNAction> & {
  now: number
  getNow(): number
  onNotes(cb: (b: NoteBatch) => void): () => void
  sendNotes(b: NoteBatch): void
}

interface Heard {
  id: number
  m: number
  v: number
  t: number
}

const FLUSH_MS = 250
const LAG_MS = 700 // người nghe nghe trễ chừng này để nhịp giữ nguyên dù mạng giật
const MIN_GAP_MS = 45
const AUTO_BOT_MS = 1_500
const AUTO_IDLE_MS = 6_000 // nhạc công chưa gõ gì thì máy đàn giúp
const AUTO_REST_MS = 1_500
const KEY_COLORS = ['#ff8fa3', '#ffb65c', '#ffe07a', '#8fdca4', '#8cc8ff', '#c9aef5']
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
/** Đàn tự do C4..E5: phím trắng theo hàng A S D…, phím đen theo hàng W E T Y U… như đàn thật */
const PIANO: { m: number; key: string; black: boolean; x: number }[] = (() => {
  let white = 0
  return [...'awsedftgyhujkolp;'].map((key, i) => {
    const black = [1, 3, 6, 8, 10].includes(i % 12)
    return { m: 60 + i, key, black, x: black ? white : white++ }
  })
})()
const PIANO_WHITE = PIANO.filter((p) => !p.black).length
const noteY = (m: number) => m < DRUM_BASE + DRUMS.length ? 18 + (m - DRUM_BASE) * 13 : Math.max(8, Math.min(92, 92 - ((m - 55) / 31) * 84))

export function DoanNhacBoard({ state: s, seats, mySeat, now, getNow, onAction, onNotes, sendNotes }: DoanNhacBoardProps) {
  const me = s.players.includes(mySeat) ? mySeat : -1
  const song = useMemo(() => songOf({ song: s.song, title: s.title }), [s.song, s.title])
  const amPerformer = me >= 0 && me === s.performer
  const live = s.phase === 'play'
  const left = remainingMs(s, now)
  const el = now - s.t0
  const tune = song?.kind === 'tune' ? song : null
  const ext = song?.kind === 'live' // nhạc mở từ app của quản trò
  const name = (p: number) => (p === me ? 'Bạn' : seats[p]?.name || `Người chơi ${p + 1}`)
  const listenOnly = s.deck === 'listen' // game tự phát nhạc, ai cũng được đoán
  const performerBot = listenOnly || !!seats[s.performer]?.bot
  const stageSeat = listenOnly ? s.idx % SEAT_TINTS.length : s.performer
  const turnKey = live ? s.t0 : 0

  const [mute, setMute] = useState(isMuted)
  const toggleMute = () => {
    wakeAudio()
    setMuted(!mute)
    setMute(!mute)
  }
  const [voice, setVoice] = useState(0)
  const [drums, setDrums] = useState(false)

  // ---------------------------------------------------------------- tiếng đàn
  const [heard, setHeard] = useState<Heard[]>([])
  const [pos, setPos] = useState(0)
  const [byHand, setByHand] = useState(false) // lượt này đã có người gõ
  const heardRef = useRef<Heard[]>([])
  const posRef = useRef(0)
  const nextId = useRef(1)
  const out = useRef<{ n: number[]; t: number[] }>({ n: [], t: [] })
  const lastTap = useRef(0)
  const sentCount = useRef(0)

  const add = useCallback((m: number, v: number, t: number) => {
    heardRef.current = [...heardRef.current, { id: nextId.current++, m, v, t }].slice(-60)
    setHeard(heardRef.current)
  }, [])

  // lượt mới: làm lại từ đầu, rồi nhận các gói tiếng đàn của lượt này
  useEffect(() => {
    heardRef.current = []
    posRef.current = 0
    out.current = { n: [], t: [] }
    sentCount.current = 0
    lastTap.current = 0
    setHeard([])
    setPos(0)
    setByHand(false)
    if (!turnKey) return
    const timers = new Set<ReturnType<typeof setTimeout>>()
    let shift = LAG_MS
    let mine = 0
    const take = (b: NoteBatch) => {
      setByHand(true)
      if (b.seat === me) {
        // tiếng của chính mình đã phát lúc gõ; chỉ dùng để nối tiếp khi mở lại trang giữa lượt
        mine += b.n.length
        if (mine > sentCount.current) {
          sentCount.current = mine
          if (tune) {
            posRef.current = mine % tune.notes.length
            setPos(posRef.current)
          }
          b.n.forEach((m, i) => add(m, b.v, b.t[i]))
        }
        return
      }
      const t0 = getNow()
      const late = t0 - (turnKey + b.t[0] + shift)
      const old = late > 4000 // vào phòng giữa chừng: chỉ hiện lại, không phát dồn
      if (!old && late > 0) shift += late + 60
      b.n.forEach((m, i) => {
        if (old) return add(m, b.v, b.t[i])
        const wait = Math.max(0, turnKey + b.t[i] + shift - t0)
        playNote(m, b.v, 0.5, wait / 1000)
        const id = setTimeout(() => {
          timers.delete(id)
          add(m, b.v, b.t[i])
        }, wait)
        timers.add(id)
      })
    }
    // vừa đăng ký là nhận lại cả các gói đã gửi trước đó trong lượt
    const off = onNotes((b) => {
      if (b.k === turnKey) take(b)
    })
    return () => {
      off()
      timers.forEach(clearTimeout)
    }
  }, [turnKey, me, tune, add, getNow, onNotes])

  const flush = useCallback(() => {
    const o = out.current
    if (!o.n.length || !turnKey) return
    out.current = { n: [], t: [] }
    sendNotes({ k: turnKey, seat: me, v: tune || !drums ? voice : DRUM, ...o })
  }, [turnKey, me, voice, tune, drums, sendNotes])

  useEffect(() => {
    if (!amPerformer || !turnKey) return
    const iv = setInterval(flush, FLUSH_MS)
    return () => {
      clearInterval(iv)
      flush()
    }
  }, [amPerformer, turnKey, flush])

  /** Gõ đàn: nốt nào cũng thành nốt kế tiếp của bài. Nhạc trẻ: phát đúng nốt đàn hay tiếng trống đã bấm. */
  const tap = useCallback((free = 0) => {
    if (!song || ext || !turnKey || (!tune && !free)) return
    const t = getNow()
    // đàn tự do được bấm hợp âm nên chỉ chặn trùng nốt
    if ((tune && t - lastTap.current < MIN_GAP_MS) || t < turnKey || t >= turnKey + s.dur) return
    lastTap.current = t
    wakeAudio()
    const m = tune ? tune.notes[posRef.current].m : free
    const v = tune || !drums ? voice : DRUM
    playNote(m, v)
    add(m, v, t - turnKey)
    out.current.n.push(m)
    out.current.t.push(Math.round(t - turnKey))
    sentCount.current++
    if (out.current.n.length >= 12) flush()
    if (tune) {
      posRef.current = (posRef.current + 1) % tune.notes.length
      setPos(posRef.current)
    }
    setByHand(true)
  }, [song, ext, tune, turnKey, s.dur, getNow, voice, drums, add, flush])

  // bàn phím: phím chữ, số hay phím cách nào cũng gõ được
  useEffect(() => {
    if (!amPerformer || !turnKey || ext) return
    if (typing(document.activeElement)) (document.activeElement as HTMLElement).blur()
    const kd = (e: KeyboardEvent) => {
      if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.code !== 'Space' && !/^(Key|Digit|Arrow|Semicolon)/.test(e.code)) return
      e.preventDefault()
      if (e.repeat) return
      if (tune || drums) tap(DRUM_BASE + (e.keyCode % DRUMS.length))
      else {
        const code = e.code.startsWith('Key') ? e.code[3].toLowerCase() : e.code === 'Semicolon' ? ';' : ''
        tap(PIANO.find((p) => p.key === code)?.m)
      }
    }
    // phím cách nhả ra không được bấm nhầm nút đang chọn
    const ku = (e: KeyboardEvent) => e.code === 'Space' && !typing(e.target) && e.preventDefault()
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    return () => {
      window.removeEventListener('keydown', kd)
      window.removeEventListener('keyup', ku)
    }
  }, [amPerformer, turnKey, ext, tune, drums, tap])

  // máy đàn giúp: theo đồng hồ chung nên mọi người nghe cùng lúc
  const autoFrom = s.t0 + (performerBot ? AUTO_BOT_MS : AUTO_IDLE_MS)
  const auto = live && !byHand && now >= autoFrom
  useEffect(() => {
    if (!auto || !tune) return
    const { at, total } = songTimes(tune)
    const period = total + AUTO_REST_MS
    const timers = new Set<ReturnType<typeof setTimeout>>()
    let done = getNow()
    const step = () => {
      const from = done
      const to = getNow() + 500
      if (to <= from) return
      done = to
      for (let r = Math.max(0, Math.floor((from - autoFrom) / period)); autoFrom + r * period < to; r++) {
        at.forEach((x, i) => {
          const when = autoFrom + r * period + x
          if (when < from || when >= to) return
          const wait = Math.max(0, when - getNow())
          playNote(tune.notes[i].m, 0, 0.5, wait / 1000)
          const id = setTimeout(() => {
            timers.delete(id)
            add(tune.notes[i].m, 0, when - (autoFrom - AUTO_BOT_MS))
          }, wait)
          timers.add(id)
        })
      }
    }
    step()
    const iv = setInterval(step, 200)
    return () => {
      clearInterval(iv)
      timers.forEach(clearTimeout)
    }
  }, [auto, tune, autoFrom, getNow, add])

  // nghe thử lúc chọn bài, và hát đáp án đúng nhịp lúc công bố
  const stopSample = useRef<() => void>(() => {})
  const [sample, setSample] = useState('')
  const listen = (x: Song) => {
    stopSample.current()
    wakeAudio()
    stopSample.current = playSong(x, voice, 9)
    setSample(x.id)
  }
  useEffect(() => {
    setSample('')
    if (s.phase === 'reveal' && tune) stopSample.current = playSong(tune, 0, 8)
    return () => stopSample.current()
  }, [s.phase, s.t0, tune])

  const replay = () => {
    wakeAudio()
    const last = heardRef.current.slice(-16)
    if (!last.length) return
    let at = 0
    last.forEach((h, i) => {
      if (i) at += Math.min(1200, Math.max(60, h.t - last[i - 1].t))
      playNote(h.m, h.v, 0.5, at / 1000)
    })
  }

  // ---------------------------------------------------------------- xếp emoji
  const [clue, setClue] = useState<string[]>(s.clue)
  const clueTurn = useRef(turnKey)
  useEffect(() => {
    if (clueTurn.current === turnKey) return
    clueTurn.current = turnKey
    setClue([])
  }, [turnKey])
  const putClue = (list: string[]) => {
    setClue(list)
    onAction({ t: 'clue', list, now: getNow() })
  }
  const autoClue = !!song && !ext && live && !s.clue.length && now >= autoFrom ? song.emoji : null
  const shownClue = amPerformer && clue.length ? clue : s.clue.length ? s.clue : (autoClue ?? [])

  // ---------------------------------------------------------------- quản trò
  const [title, setTitle] = useState('')
  const hosting = s.phase === 'choose' && s.deck === 'host' && amPerformer
  useEffect(() => setTitle(''), [s.phase, s.t0])
  const suggest = () => {
    const left = EMOJIS.filter((x) => x.title !== title)
    setTitle(left[Math.floor(Math.random() * left.length)].title)
  }
  const startHost = (e: FormEvent) => {
    e.preventDefault()
    if (titleOk(title)) onAction({ t: 'host', title, now: getNow() })
  }
  /** Đáp án mới nhất của từng người chưa đúng, để quản trò chấm tay */
  const toJudge = !ext || !live || !amPerformer ? [] : s.players
    .filter((p) => p !== me && !s.got[p] && !s.locked.includes(p) && hasGuessed(s, p))
    .map((p) => ({ p, text: s.feed.filter((f) => f.seat === p && (f.k === 'say' || f.k === 'near')).at(-1)?.text || '' }))

  // ---------------------------------------------------------------- đoán
  const [guess, setGuess] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const got = me >= 0 && s.got[me] > 0
  const locked = me >= 0 && s.locked.includes(me)
  const canGuess = live && me >= 0 && !amPerformer && !got && !locked && left > 0
  const choicesOn = canGuess && pickOpen(s, now)
  useEffect(() => {
    if (canGuess && window.matchMedia?.('(pointer: fine)').matches) input.current?.focus()
  }, [canGuess])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    wakeAudio()
    if (!canGuess || !guess.trim()) return
    onAction({ t: 'guess', text: guess, now: getNow() })
    setGuess('')
  }
  const wins = s.order.length
  const seenWins = useRef(wins)
  useEffect(() => {
    if (wins > seenWins.current) sfx.home()
    seenWins.current = wins
  }, [wins])
  const over = s.phase === 'over'
  useEffect(() => {
    if (over) sfx.win()
  }, [over])

  const feedBox = useRef<HTMLUListElement>(null)
  useEffect(() => {
    if (feedBox.current) feedBox.current.scrollTop = feedBox.current.scrollHeight
  }, [s.feed])

  // ---------------------------------------------------------------- chữ
  const slots = song ? hintSlots(song.title, revealedAt(s, now)) : []
  const seeTitle = !!song && (amPerformer || got || s.phase === 'reveal')
  const ranking = result(s)
  const listenBar = !ext && (
    <div className="dn-listen">
      {mute ? (
        <button type="button" className="btn primary" onClick={toggleMute}>
          🔇 Bạn đang tắt tiếng, chạm để bật
        </button>
      ) : !audioReady() ? (
        <button type="button" className="btn primary" onClick={wakeAudio}>
          🔊 Chạm để nghe nhạc
        </button>
      ) : (
        (tune || heard.length > 0) && (
          <button type="button" className="btn" disabled={!heard.length} onClick={replay}>
            🔁 Nghe lại đoạn vừa rồi
          </button>
        )
      )}
    </div>
  )
  const line = (f: FeedItem) => {
    const who = <b>{name(f.seat)}</b>
    switch (f.k) {
      case 'turn': return f.seat < 0 ? <>🎧 Bài số {f.text}</> : <>🎼 {who} làm nhạc công</>
      case 'reveal': return <>Đáp án: <b>{f.text}</b></>
      case 'skip': return <>⏭ Lượt của {who} được bỏ qua</>
      case 'ok': return <>✅ {who} đoán đúng!</>
      case 'near': return ext && amPerformer ? <>{who} 🔥 {f.text}</> : f.seat === me ? <>🔥 Gần đúng rồi, thử lại xem!</> : <>{who} đang rất gần…</>
      case 'miss': return <>🙊 {who} chọn nhầm đáp án</>
      default: return <>{who} {f.text}</>
    }
  }

  return (
    <div className="dn">
      <header className="dn-top">
        <span className="dn-round">
          {listenOnly ? <>Bài <b>{songNo(s)}/{s.rounds * LISTEN_SONGS}</b></> : <>Vòng <b>{s.round}/{s.rounds}</b></>}
        </span>
        <div className="dn-title">
          {over ? 'Kết thúc! 🎉' : s.phase === 'choose' ? (
            amPerformer ? (hosting ? 'Bạn là quản trò, chọn bài đi!' : 'Chọn một bài để diễn nhé!') : `${name(s.performer)} đang chọn bài…`
          ) : !song ? 'Lượt này được bỏ qua' : seeTitle ? (
            <b className="dn-song">{song.title}</b>
          ) : (
            <span className="dn-slots" aria-label={`Tên bài có ${slots.map((w) => w.length).join(' ')} chữ cái`}>
              {slots.map((w, i) => (
                <span key={i}>
                  {w.map((ch, j) => (
                    <i key={j} className={ch ? 'on' : ''}>{ch}</i>
                  ))}
                </span>
              ))}
            </span>
          )}
          {song && !over && s.phase !== 'choose' && <small>{tune ? '🎵' : ext ? '📻' : '🧩'} {song.cat}</small>}
        </div>
        <button
          type="button"
          className="dn-mute"
          aria-pressed={mute}
          aria-label={mute ? 'Bật tiếng' : 'Tắt tiếng'}
          onClick={toggleMute}
        >
          {mute ? '🔇' : '🔊'}
        </button>
        {!over && (
          <span className={`dn-clock ${live && left < 10_000 ? 'warn' : ''}`} role="timer" aria-label={`Còn ${Math.ceil(left / 1000)} giây`}>
            {Math.ceil(left / 1000)}
          </span>
        )}
      </header>

      <ul className="dn-players">
        {s.players.map((p) => (
          <li key={p} className={(p === s.performer ? 'dn-perf ' : '') + (s.got[p] ? 'dn-got' : '')} style={{ '--tint': SEAT_TINTS[p], '--deep': SEAT_DEEP[p] } as CSSProperties}>
            <Critter seat={p} size={34} />
            <span>
              <b>{name(p)}</b>
              <small>{s.scores[p]} điểm</small>
            </span>
            {p === s.performer && <em aria-label="Nhạc công">🎼</em>}
            {s.got[p] > 0 && <em aria-label="Đã đoán đúng">✅</em>}
            {s.locked.includes(p) && <em aria-label="Chọn nhầm">🙊</em>}
          </li>
        ))}
      </ul>

      <div className="dn-main">
        <section className="dn-stage">
          {s.phase === 'choose' &&
            (amPerformer ? (
              <div className="dn-options">
                {hosting && (
                  <form className="dn-host" onSubmit={startHost}>
                    <b>📻 Mở nhạc từ app của bạn</b>
                    <p>Tìm sẵn bài trong app nhạc, gõ tên bài vào đây, rồi bấm bắt đầu và bật nhạc. Chơi online thì cả nhóm vào chung cuộc gọi, bạn chia sẻ âm thanh máy mình.</p>
                    <div>
                      <input value={title} maxLength={MAX_TITLE_LEN} autoComplete="off" enterKeyHint="go" aria-label="Tên bài bạn sẽ mở" placeholder="Tên bài bạn sẽ mở…" onChange={(e) => setTitle(e.target.value)} />
                      <button type="button" className="btn sm" onClick={suggest}>🎲 Gợi ý</button>
                      <button className="btn sm primary" disabled={!titleOk(title)}>▶ Bắt đầu</button>
                    </div>
                    <small>Đừng chia sẻ cửa sổ đang mở nhạc kẻo lộ tên bài. Không mở được nhạc thì chọn một bài có sẵn bên dưới.</small>
                  </form>
                )}
                {s.options.map((id, i) => {
                  const x = songById(id)!
                  return (
                    <div key={id} className={`dn-opt dn-${x.kind}`} style={{ '--i': i } as CSSProperties}>
                      <span className="dn-kind">{x.kind === 'tune' ? '🎵 Gõ đàn' : '🎹 Đàn tự do + hình'}</span>
                      <b>{x.title}</b>
                      <small>{x.cat}</small>
                      {x.kind === 'tune' && (
                        <button type="button" className="btn xs ghost" onClick={() => listen(x)}>
                          {sample === x.id ? '🎧 Nghe lại' : '🎧 Nghe thử'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn sm primary"
                        onClick={() => {
                          wakeAudio()
                          onAction({ t: 'choose', i, now: getNow() })
                        }}
                      >
                        Chọn bài này
                      </button>
                    </div>
                  )
                })}
                <p>Nghe thử thì chỉ mình bạn nghe thấy.</p>
              </div>
            ) : (
              <div className="dn-wait">
                <Critter seat={s.performer} size={110} />
                <p>{s.deck === 'host' ? 'Quản trò đang tìm bài, vểnh tai lên nhé!' : 'Vểnh tai lên, sắp có nhạc rồi!'}</p>
              </div>
            ))}

          {live && tune && (
            <>
              <Stage seat={stageSeat} heard={heard} own={amPerformer} />
              {amPerformer ? (
                <div className="dn-play">
                  <Track song={tune} pos={pos} />
                  <div className="dn-keys">
                    {KEY_COLORS.map((c, i) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`Phím đàn ${i + 1}`}
                        style={{ '--kc': c } as CSSProperties}
                        onPointerDown={(e) => {
                          if (e.button !== 0) return
                          e.preventDefault()
                          tap()
                        }}
                        onClick={(e) => e.detail === 0 && tap()}
                        onContextMenu={(e) => e.preventDefault()}
                      />
                    ))}
                  </div>
                  <p className="dn-tip">
                    {auto ? 'Máy đang đàn giúp. Gõ phím để giành lại đàn!' : 'Gõ phím nào cũng ra nốt kế tiếp, bạn chỉ cần giữ nhịp. Nốt dài thì chờ lâu hơn một chút.'}
                  </p>
                  <div className="dn-voices" role="group" aria-label="Chọn tiếng đàn">
                    {VOICES.map((v, i) => (
                      <button
                        key={v.id}
                        type="button"
                        className={voice === i ? 'on' : ''}
                        aria-pressed={voice === i}
                        onClick={() => {
                          flush()
                          setVoice(i)
                        }}
                      >
                        {v.emoji} {v.name}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        posRef.current = 0
                        setPos(0)
                      }}
                    >
                      ⏮ Từ đầu
                    </button>
                  </div>
                </div>
              ) : (
                listenBar
              )}
            </>
          )}

          {live && song && !tune && (
            <>
              {ext && (
                <div className="dn-radio">
                  <Critter seat={s.performer} size={84} mood="happy" />
                  <span className="dn-eq" aria-hidden><i /><i /><i /><i /><i /></span>
                  <p>{amPerformer ? 'Bật nhạc trên app của bạn đi! Bấm hình bên dưới để gợi ý thêm.' : `Nghe nhạc từ máy của ${name(s.performer)} rồi gõ tên bài`}</p>
                </div>
              )}
              {toJudge.length > 0 && (
                <div className="dn-judge">
                  <small>Máy chưa nhận, nhưng bạn thấy đúng thì chấm cho họ:</small>
                  {toJudge.map(({ p, text }) => (
                    <div key={p}>
                      <span><b>{name(p)}</b> {text}</span>
                      <button type="button" className="btn xs" onClick={() => onAction({ t: 'accept', seat: p, now: getNow() })}>✅ Chấm đúng</button>
                    </div>
                  ))}
                </div>
              )}
              {heard.length > 0 && !amPerformer && <Stage seat={s.performer} heard={heard} own={false} />}
              <div className={'dn-clue' + (shownClue.length ? '' : ' dn-none')} aria-live="polite">
                {shownClue.length ? shownClue.map((e, i) => <span key={i + e}>{e}</span>) : (
                  <p>{ext ? (amPerformer ? 'Chưa có hình gợi ý' : 'Quản trò có thể xếp hình gợi ý ở đây') : amPerformer ? 'Bấm đàn hoặc bấm hình để diễn tả bài hát' : 'Đang xếp hình…'}</p>
                )}
              </div>
              {!amPerformer && listenBar}
              {amPerformer && !ext && (
                <div className="dn-sing">
                  <div className="dn-voices" role="group" aria-label="Chọn nhạc cụ">
                    {[...VOICES, { id: 'trong', name: 'Trống', emoji: '🥁' }].map((v, i) => {
                      const on = i < VOICES.length ? !drums && voice === i : drums
                      return (
                        <button
                          key={v.id}
                          type="button"
                          className={on ? 'on' : ''}
                          aria-pressed={on}
                          onClick={() => {
                            flush()
                            setDrums(i >= VOICES.length)
                            if (i < VOICES.length) setVoice(i)
                          }}
                        >
                          {v.emoji} {v.name}
                        </button>
                      )
                    })}
                  </div>
                  {!drums && (
                    <div className="dn-piano" style={{ '--n': PIANO_WHITE } as CSSProperties}>
                      {PIANO.map((p) => (
                        <button
                          key={p.m}
                          type="button"
                          className={p.black ? 'black' : ''}
                          aria-label={`Nốt ${['Đô', 'Đô thăng', 'Rê', 'Rê thăng', 'Mi', 'Fa', 'Fa thăng', 'Sol', 'Sol thăng', 'La', 'La thăng', 'Si'][p.m % 12]}`}
                          style={{ '--x': p.x } as CSSProperties}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return
                            e.preventDefault()
                            tap(p.m)
                          }}
                          onClick={(e) => e.detail === 0 && tap(p.m)}
                          onContextMenu={(e) => e.preventDefault()}
                        >
                          <kbd>{p.key.toUpperCase()}</kbd>
                        </button>
                      ))}
                    </div>
                  )}
                  {drums && <div className="dn-drums">
                    {DRUMS.map((d, i) => (
                      <button
                        key={d}
                        type="button"
                        style={{ '--kc': KEY_COLORS[i] } as CSSProperties}
                        onPointerDown={(e) => {
                          if (e.button !== 0) return
                          e.preventDefault()
                          tap(DRUM_BASE + i)
                        }}
                        onClick={(e) => e.detail === 0 && tap(DRUM_BASE + i)}
                        onContextMenu={(e) => e.preventDefault()}
                      >
                        {d}
                      </button>
                    ))}
                  </div>}
                  <p className="dn-tip">{drums ? 'Gõ trống theo nhịp bài hát, cả phòng nghe thấy.' : 'Tự bấm giai điệu bài hát, cả phòng nghe thấy.'}</p>
                </div>
              )}
              {amPerformer && (
                <div className="dn-emo">
                  <div className="dn-sug">
                    {song.emoji.length > 0 && <small>Gợi ý:</small>}
                    {song.emoji.map((e, i) => (
                      <button key={i} type="button" disabled={clue.length >= MAX_CLUE} onClick={() => putClue([...clue, e])}>{e}</button>
                    ))}
                    <button type="button" className="dn-word" disabled={!clue.length} onClick={() => putClue(clue.slice(0, -1))}>⌫ Xoá</button>
                    <button type="button" className="dn-word" disabled={!clue.length} onClick={() => putClue([])}>Xoá hết</button>
                  </div>
                  <div className="dn-grid">
                    {EMOJI_KEYS.map((e) => (
                      <button key={e} type="button" disabled={clue.length >= MAX_CLUE} onClick={() => putClue([...clue, e])}>{e}</button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {s.phase === 'reveal' && (
            <div className="dn-reveal">
              {song ? (
                <>
                  <small>Đáp án là</small>
                  <h2>{song.title}</h2>
                  {song.emoji.length > 0 && <p className="dn-big">{song.emoji.join(' ')}</p>}
                  {s.order.length ? (
                    <ul>
                      {s.players.filter((p) => s.gained[p]).sort((a, b) => s.gained[b] - s.gained[a]).map((p) => (
                        <li key={p}>
                          <Critter seat={p} size={28} /> <span>{name(p)}{p === s.performer ? ' 🎼' : ''}</span> <b>+{s.gained[p]}</b>
                        </li>
                      ))}
                    </ul>
                  ) : <p>Chưa ai đoán ra, lượt sau gỡ nhé!</p>}
                </>
              ) : <h2>Lượt này được bỏ qua</h2>}
            </div>
          )}

          {ranking && (
            <ol className="dn-final">
              {ranking.map((p, i) => (
                <li key={p} style={{ '--tint': SEAT_TINTS[p], '--i': i } as CSSProperties}>
                  <b>{['🥇', '🥈', '🥉'][i] || i + 1}</b>
                  <Critter seat={p} size={i ? 36 : 54} />
                  <span>{name(p)}</span>
                  <em>{s.scores[p]} điểm</em>
                </li>
              ))}
            </ol>
          )}
        </section>

        <aside className="dn-side">
          {!over && !amPerformer && me >= 0 && (
            <form onSubmit={submit}>
              <input
                ref={input}
                value={guess}
                maxLength={MAX_GUESS_LEN}
                disabled={!canGuess}
                autoComplete="off"
                enterKeyHint="send"
                aria-label="Tên bài hát"
                placeholder={got ? 'Đúng rồi! Chờ mọi người nhé' : locked ? 'Hết lượt đoán rồi' : live ? 'Gõ tên bài hát…' : 'Chờ nhạc nổi lên…'}
                onChange={(e) => setGuess(e.target.value)}
              />
              <button className="btn primary sm" disabled={!canGuess || !guess.trim()}>Đoán</button>
            </form>
          )}
          {choicesOn && (
            <div className="dn-choices">
              <small>Chọn nhanh +{PICK_PTS} điểm, chỉ được chọn một lần:</small>
              {s.choices.map((id, i) => (
                <button key={id} type="button" onClick={() => onAction({ t: 'pick', i, now: getNow() })}>{choiceTitle(s, id)}</button>
              ))}
            </div>
          )}
          <ul className="dn-feed" ref={feedBox}>
            {s.feed.map((f, i) => <li key={i} className={'f-' + f.k}>{line(f)}</li>)}
          </ul>
          {me >= 0 && !over && (me === s.host || (amPerformer && s.phase !== 'reveal')) && (
            <button type="button" className="btn xs ghost" onClick={() => onAction({ t: 'skip', now: getNow() })}>
              {s.phase === 'reveal' ? 'Sang lượt tiếp ⏭' : 'Bỏ qua lượt này ⏭'}
            </button>
          )}
          {live && el >= 0 && <span className="dn-bar" aria-hidden><i style={{ width: `${(100 * left) / Math.max(1, deadline(s) - s.t0)}%` }} /></span>}
        </aside>
      </div>
    </div>
  )
}

/** Sân khấu: thú cưng nhún theo nhịp, nốt nhạc bay cao thấp theo cao độ */
function Stage({ seat, heard, own }: { seat: number; heard: Heard[]; own: boolean }) {
  const last = heard[heard.length - 1]
  const show = heard.slice(-12)
  return (
    <div className={own ? 'dn-show dn-own' : 'dn-show'}>
      <div key={last?.id ?? 0} className={last ? 'dn-singer dn-beat' : 'dn-singer'}>
        <Critter seat={seat} size={104} mood={last ? 'happy' : undefined} />
      </div>
      <div className="dn-notes" aria-hidden>
        {show.map((h, i) => (
          <span
            key={h.id}
            style={{ left: `${100 - (show.length - i) * 7.6}%`, top: `${noteY(h.m)}%`, '--kc': KEY_COLORS[h.m % KEY_COLORS.length], opacity: 0.25 + (0.75 * (i + 1)) / show.length } as CSSProperties}
          >
            {h.v === DRUM ? '🥁' : h.v === 3 ? '🐾' : '♪'}
          </span>
        ))}
      </div>
    </div>
  )
}

/** Băng nốt cho nhạc công: nốt càng dài thì thanh càng dài */
function Track({ song, pos }: { song: Song; pos: number }) {
  const bars = useMemo(() => {
    let x = 0
    return song.notes.map((n) => {
      const b = { x, w: n.d * 46, y: noteY(n.m) }
      x += b.w
      return b
    })
  }, [song])
  return (
    <div className="dn-track" aria-hidden>
      <div style={{ transform: `translateX(${-bars[pos].x}px)` }}>
        {bars.map((b, i) =>
          i < pos - 6 || i > pos + 40 ? null : (
            <i key={i} className={i < pos ? 'done' : i === pos ? 'cur' : ''} style={{ left: b.x, width: Math.max(9, b.w - 5), top: `${b.y * 0.8}%`, '--kc': KEY_COLORS[song.notes[i].m % KEY_COLORS.length] } as CSSProperties} />
          ),
        )}
      </div>
    </div>
  )
}
