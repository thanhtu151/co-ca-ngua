// Việc chạy ngầm của bàn Xì Dách: xào và kinh kho bài kín, đọc bài của mình, tự đi khi hết giờ, chơi thay ghế máy
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { GNan, GVault } from '../../net/groom'
import {
  AGE, AGE_CAI, GRACE_MS, allBet, botBet, botDraws, cons, evaluate, isNatural, type XDAction, type XDState,
} from './logic'

export interface Toss {
  id: string
  from: number
  to: number
  e: number
  at: number
}
/** Đồ thả qua lại: e = vị trí + 1 */
export const EMOTES: { icon: string; text: string }[] = [
  { icon: '💨', text: 'Phù! Bay râu!' },
  { icon: '💥', text: 'Quắc đi!' },
  { icon: '🍀', text: 'Hên nè!' },
  { icon: '🙏', text: 'Nặn nhẹ thôi' },
  { icon: '😱', text: 'Trời ơi!' },
  { icon: '😂', text: 'Há há!' },
  { icon: '🍅', text: 'Cà chua nè' },
  { icon: '🌹', text: 'Tặng hoa' },
]
export const TOSS_MS = 2600
const NAN_GAP = 220
/** Tự kinh bài nếu người được mời không kéo */
const CUT_MS = 6_500
/** Vắng chừng này thì bàn không đợi nữa */
const GONE_MS = 6_000

export interface TableProps {
  state: XDState
  mySeat: number
  myId: string
  ids: (string | undefined)[]
  driver: boolean
  absent: number[]
  now: number
  getNow: () => number
  vault: (rid: string) => GVault
  onNans: (cb: (all: Record<number, GNan>) => void) => () => void
  sendNan: (seat: number, m: GNan) => void
  act: (seat: number, a: XDAction) => void
}

interface BotMind {
  next: number
  viewed: number
  p: number
  cards: number[]
  edge: number
}
const wait = (a: number, b: number) => a + Math.random() * (b - a)

const OPEN_KEY = 'xg-xd-open'
/** Các lá mình đã lật xem ở ván này, để tải lại trang không phải nặn lại */
function loadOpen(rid: string): number[] {
  try {
    const x = JSON.parse(sessionStorage.getItem(OPEN_KEY) || '{}')
    return x.rid === rid && Array.isArray(x.open) ? x.open : []
  } catch {
    return []
  }
}
function saveOpen(rid: string, open: number[]) {
  try {
    sessionStorage.setItem(OPEN_KEY, JSON.stringify({ rid, open }))
  } catch {
    /* trình duyệt chặn bộ nhớ: bỏ qua */
  }
}

export function useTable({ state: s, mySeat, myId, ids, driver, absent, now, getNow, vault, onNans, sendNan, act }: TableProps) {
  const playing = s.seats.includes(mySeat)
  const me = playing ? mySeat : -1
  const safe = useMemo(() => (s.rid ? vault(s.rid) : null), [vault, s.rid])

  // ---------- xào và kinh ----------
  const [mix, setMix] = useState({ rid: '', by: '', cut: '' })
  useEffect(() => safe?.watch((m) => setMix({ rid: s.rid, by: m.by, cut: m.cut })), [safe, s.rid])
  const mixed = mix.rid === s.rid ? mix : { rid: s.rid, by: '', cut: '' }
  const humans = s.seats.filter((p) => !s.bots.includes(p) && !absent.includes(p) && ids[p])
  // người kinh: người thật ngồi kế nhà cái mà không phải máy đã xào; chỉ có một người thật thì tự kinh
  const order = s.seats.map((_, k) => s.seats[(s.seats.indexOf(s.cai) + 1 + k) % s.seats.length]).filter((p) => humans.includes(p))
  const cutter = mixed.by ? (order.find((p) => ids[p] !== mixed.by) ?? order[0] ?? -1) : -1
  const tried = useRef<Record<string, number>>({})
  const again = useCallback((key: string, ms: number) => {
    const t = Date.now()
    if (t - (tried.current[key] || 0) < ms) return false
    tried.current[key] = t
    return true
  }, [])
  const doCut = useCallback(
    (at: number) => {
      if (!safe || !again('cut' + s.rid, 2500)) return
      safe.cut().catch(() => {})
      if (me >= 0) act(me, { t: 'cut', at })
    },
    [safe, again, s.rid, me, act],
  )
  const age = now - s.t0
  useEffect(() => {
    if (s.phase !== 'bet' || !safe) return
    if (!mixed.by) {
      if ((driver || (me >= 0 && age > 4000)) && again('mix' + s.rid, 2500)) {
        const who = Object.fromEntries(s.seats.map((p) => [p, s.bots.includes(p) ? 'bot' : ids[p] || '']))
        safe.shuffle(who).catch(() => {})
      }
      return
    }
    if (!mixed.cut) {
      const rank = order.indexOf(me)
      const mine = me === cutter
      const spare = mixed.by !== myId || humans.every((p) => ids[p] === myId)
      if ((mine && age > CUT_MS) || (!mine && spare && (rank >= 0 || driver) && age > CUT_MS + 2500 + Math.max(0, rank) * 1200)) doCut(1 + Math.floor(Math.random() * 51))
      return
    }
    // chờ mọi người đặt xong; chừa vài giây đầu để thấy kinh bài
    if ((allBet(s) ? age > 3500 : now >= s.until) && (driver || now >= s.until + 5000) && again('deal' + s.rid, 1500)) act(s.cai, { t: 'deal', now: getNow() })
  })

  // ---------- bài của mình ----------
  const [got, setGot] = useState<{ rid: string; cards: Record<string, number> }>({ rid: '', cards: {} })
  const busy = useRef(new Set<string>())
  /** Hỏi máy chủ một lá; máy chủ có thể chưa kịp nhận nước đi vừa rồi nên nơi gọi cứ hỏi lại tới khi có */
  const ask = useCallback(
    (seat: number, i: number) => {
      const key = `${s.rid}/${seat}/${i}`
      if (!safe || busy.current.has(key)) return
      busy.current.add(key)
      safe.peek(seat, i).then(
        (v) => setGot((g) => ({ rid: s.rid, cards: { ...(g.rid === s.rid ? g.cards : {}), [seat + '/' + i]: v } })),
        () => setTimeout(() => busy.current.delete(key), 400),
      )
    },
    [safe, s.rid],
  )
  const handOf = useCallback((seat: number): (number | null)[] => Array.from({ length: s.cnt[seat] ?? 0 }, (_, i) => (got.rid === s.rid ? (got.cards[seat + '/' + i] ?? null) : null)), [got, s.rid, s.cnt])
  const fetchHand = useCallback(
    (seat: number): number[] | null => {
      const h = handOf(seat)
      h.forEach((c, i) => c === null && ask(seat, i))
      return h.length && h.every((c) => c !== null) ? (h as number[]) : null
    },
    [handOf, ask],
  )
  const count = me >= 0 && s.phase !== 'bet' ? s.cnt[me] : 0
  const face = me >= 0 && s.shown[me].length ? s.shown[me].join() : ''
  const cards = useMemo<(number | null)[]>(() => (face ? face.split(',').map(Number) : count ? handOf(me) : []), [face, count, handOf, me])
  useEffect(() => {
    if (count && !face) fetchHand(me)
  }, [now, count, face, fetchHand, me])

  const [seen, setSeen] = useState<{ rid: string; open: number[] }>({ rid: '', open: [] })
  const isShown = !!face
  const opened = useMemo(() => (isShown ? cards.map((_, i) => i) : seen.rid === s.rid ? seen.open : loadOpen(s.rid)), [isShown, cards, seen, s.rid])
  const flip = useCallback(
    (list: number[]) => {
      const open = [...new Set([...opened, ...list])]
      saveOpen(s.rid, open)
      setSeen({ rid: s.rid, open })
    },
    [opened, s.rid],
  )
  const known = cards.filter((c, i): c is number => c !== null && opened.includes(i))
  const allOpen = count > 0 && cards.length === count && known.length === count
  const next = cards.findIndex((_, i) => !opened.includes(i))
  const isCai = me >= 0 && me === s.cai
  const myTurn = me >= 0 && !s.done[me] && s.phase === (isCai ? 'bank' : 'play')

  // ---------- tự đi khi hết giờ, tự lật khi phải lật ----------
  const autoRid = useRef('')
  useEffect(() => {
    if (me < 0 || isShown || s.phase === 'bet' || s.phase === 'settle' || s.phase === 'over') return
    const full = cards.length === count && cards.every((c) => c !== null) ? (cards as number[]) : null
    if (!full) return
    if ((s.phase === 'open' && now - s.t0 > 500) || s.seen[me] > 0) {
      if (again('show' + s.rid, 1500)) act(me, { t: 'show', cards: full, now: getNow() })
      return
    }
    // có xì dách thì nặn xong là khui luôn
    if (isNatural(full) && (s.phase === 'play' || s.phase === 'bank') && (allOpen || now >= s.until)) {
      if (!tried.current['nat' + s.rid]) {
        tried.current['nat' + s.rid] = Date.now()
        return
      }
      if (Date.now() - tried.current['nat' + s.rid] > 1300 && again('show' + s.rid, 1500)) act(me, { t: 'show', cards: full, now: getNow() })
      return
    }
    if (!myTurn) return
    if (now >= s.until) autoRid.current = s.rid
    if (autoRid.current !== s.rid) return
    if (!allOpen) return flip(cards.map((_, i) => i))
    if (!again('auto' + s.rid, 900)) return
    act(me, evaluate(full, isCai ? AGE_CAI : AGE).kind === 'non' ? { t: 'draw', now: getNow() } : { t: 'stand', now: getNow() })
  })

  // ---------- nhịp chung ----------
  useEffect(() => {
    const due =
      s.phase === 'play' || s.phase === 'bank' ? s.until + GRACE_MS : s.phase === 'open' || s.phase === 'settle' ? s.until : Infinity
    if (now >= due + (driver ? 0 : 5000) && again('tick' + s.rid + s.phase, 2000)) act(s.cai, { t: 'tick', now: getNow() })
  })

  // ---------- nặn và thả đồ ----------
  const [nans, setNans] = useState<Record<number, GNan>>({})
  const [tosses, setTosses] = useState<Toss[]>([])
  const count0 = useRef<Record<number, number> | null>(null)
  useEffect(
    () =>
      onNans((all) => {
        setNans(all)
        const old = count0.current
        count0.current = Object.fromEntries(Object.entries(all).map(([k, m]) => [k, m.n]))
        if (!old) return
        const at = getNow()
        const fresh = Object.entries(all).flatMap(([k, m]) => (m.e > 0 && m.n !== (old[Number(k)] ?? -1) ? [{ id: k + ':' + m.n, from: Number(k), to: m.to, e: m.e, at }] : []))
        if (fresh.length) setTosses((t) => [...t.filter((x) => at - x.at < TOSS_MS && !fresh.some((f) => f.id === x.id)), ...fresh].slice(-14))
      }),
    [onNans, getNow],
  )
  const last = useRef<Record<number, GNan>>({})
  const post = useCallback(
    (seat: number, m: Partial<GNan>) => {
      const was = (last.current[seat] ??= { k: 0, i: -1, p: 0, o: 2, e: 0, to: -1, n: Math.floor(Math.random() * 90_000) })
      last.current[seat] = { ...was, ...m }
      sendNan(seat, last.current[seat])
    },
    [sendNan],
  )
  const lag = useRef<{ at: number; t?: ReturnType<typeof setTimeout> }>({ at: 0 })
  const peel = useCallback(
    (i: number, open: number, edge: number) => {
      if (me < 0) return
      const m = { k: s.round, i: open > 0 ? i : -1, p: Math.round(open * 100), o: edge }
      clearTimeout(lag.current.t)
      const left = lag.current.at + NAN_GAP - Date.now()
      const go = () => {
        lag.current.at = Date.now()
        post(me, m)
      }
      if (left <= 0) go()
      else lag.current.t = setTimeout(go, left)
    },
    [me, s.round, post],
  )
  useEffect(() => {
    const l = lag.current
    return () => clearTimeout(l.t)
  }, [])
  const toss = useCallback(
    (e: number, to: number) => {
      if (me < 0) return
      const n = ((last.current[me]?.n ?? Math.floor(Math.random() * 90_000)) + 1) % 99_999
      post(me, { e, to, n })
    },
    [me, post],
  )

  // ---------- ghế máy và người vắng: máy điều khiển đi thay, nhịp như người ----------
  const live = useRef({ s, absent, nans, fetchHand })
  useEffect(() => {
    live.current = { s, absent, nans, fetchHand }
  })
  const minds = useRef<{ rid: string; bots: Record<number, BotMind>; gone: Record<number, number> }>({ rid: '', bots: {}, gone: {} })
  useEffect(() => {
    if (!driver) return
    const iv = setInterval(() => {
      const { s, absent, nans, fetchHand } = live.current
      const t = getNow()
      const M = minds.current
      if (M.rid !== s.rid) {
        M.rid = s.rid
        M.bots = Object.fromEntries(s.bots.map((b) => [b, { next: t + wait(1800, 6500), viewed: 0, p: 0, cards: [], edge: Math.floor(Math.random() * 3) }]))
      }
      // người vắng: bài để nguyên như lúc đó, tới lượt lật thì lật giúp
      for (const p of s.seats) {
        if (s.bots.includes(p) || !absent.includes(p)) {
          delete M.gone[p]
          continue
        }
        M.gone[p] ??= t
        if (t - M.gone[p] < GONE_MS) continue
        const turn = s.phase === (p === s.cai ? 'bank' : 'play')
        if (turn && !s.done[p] && !s.shown[p].length && t - s.t0 > GONE_MS) act(p, { t: 'stand', now: t })
        else if ((s.phase === 'open' || (s.phase === 'bank' && s.seen[p])) && !s.shown[p].length) {
          const h = fetchHand(p)
          if (h) act(p, { t: 'show', cards: h, now: t })
        }
      }
      for (const b of s.bots) {
        const m = M.bots[b]
        if (!m || t < m.next) continue
        // góp vui: có người đang nặn thì thổi phù phù
        const busy = s.seats.filter((p) => p !== b && nans[p]?.k === s.round && nans[p].p > 12)
        if (busy.length && Math.random() < 0.05) {
          const n = ((last.current[b]?.n ?? Math.floor(Math.random() * 90_000)) + 1) % 99_999
          post(b, { e: [1, 1, 1, 2, 3, 5][Math.floor(Math.random() * 6)], to: busy[Math.floor(Math.random() * busy.length)], n })
          m.next = t + wait(1500, 3000)
          continue
        }
        const cai = b === s.cai
        if (s.phase === 'bet') {
          if (!cai && !s.bet[b]) act(b, { t: 'bet', n: botBet(s, b, Math.random) })
          m.next = t + wait(1500, 3000)
          continue
        }
        if (s.shown[b].length || s.phase === 'settle' || s.phase === 'over') continue
        const hand = fetchHand(b)
        if (!hand) continue
        if (s.phase === 'open' || s.seen[b]) {
          act(b, { t: 'show', cards: hand, now: t })
          m.next = t + 1500
          continue
        }
        if (s.done[b]) {
          if (!cai && !s.guess[b] && s.cnt[s.cai] === 2 && Math.random() < 0.3) act(b, { t: 'guess', g: Math.random() < 0.4 ? 1 : 2 })
          m.next = t + wait(1500, 3500)
          continue
        }
        if (s.phase !== (cai ? 'bank' : 'play') && !(cai && m.viewed < 2)) continue
        if (m.viewed < hand.length) {
          // nặn vài nhịp rồi mới lật
          m.p = m.p >= 45 ? 0 : Math.min(50, m.p + wait(9, 20))
          if (!m.p) {
            m.viewed++
            m.edge = Math.floor(Math.random() * 3)
          }
          post(b, { k: s.round, i: m.p ? m.viewed : -1, p: Math.round(m.p), o: m.edge })
          m.next = t + (m.p ? wait(350, 750) : wait(700, 1500))
          if (!m.p && m.viewed === hand.length) m.next = t + wait(1300, 3200)
          continue
        }
        m.next = t + wait(900, 1800)
        if (isNatural(hand)) act(b, { t: 'show', cards: hand, now: t })
        else if (botDraws(s, b, hand, Math.random)) {
          // nhà cái đủ tuổi mà còn muốn rút thì xét trước người cầm nhiều lá, dễ quắc nhất
          const fat = cai && evaluate(hand, AGE_CAI).kind === 'diem' ? cons(s).find((p) => s.cnt[p] >= 4 && !s.seen[p] && !s.shown[p].length) : undefined
          act(b, fat !== undefined ? { t: 'check', to: fat, now: t } : { t: 'draw', now: t })
        } else act(b, { t: 'stand', now: t })
      }
    }, 300)
    return () => clearInterval(iv)
  }, [driver, act, post, getNow])

  return {
    me, isCai, myTurn, cards, opened, known, allOpen, next, count, flip, peel, toss, nans,
    tosses: tosses.filter((x) => now - x.at < TOSS_MS),
    mixed: !!mixed.by, cutDone: !!mixed.cut || s.cut > 0, cutter, doCut,
  }
}
