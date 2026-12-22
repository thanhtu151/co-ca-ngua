// Luật cờ cá ngựa kiểu Việt Nam — phần lõi thuần (không phụ thuộc UI / mạng)

export const SEATS = 4
export const HORSES = 4
export const LOOP = 60 // số ô trên vòng ngoài (bàn 17x17, mỗi cánh dài 7)
export const SEG = 15 // khoảng cách giữa ô xuất phát của 2 màu liền nhau
export const GATE = 58 // ô "cửa chuồng" (ngôi sao) tính theo vị trí tương đối
export const STABLE = -1
export const STAIR = 100 // bậc chuồng s được mã hoá thành 100 + s (s = 1..6)

export interface Settings {
  exitOn1: boolean // gieo 1 cũng được ra quân
  noJump: boolean // không được nhảy qua đầu ngựa khác
  strictHome: boolean // lên chuồng kiểu VN: từ bậc s lên s+1 phải gieo đúng s+1
  exactGate: boolean // phải dừng đúng ô cửa chuồng rồi mới lên bậc
  safeStart: boolean // ngựa đứng ở ô xuất phát của chính mình thì không bị đá
  winCount: number // số ngựa cần đưa vào chuồng để thắng (2..4)
  twoDice: boolean // gieo 2 xúc xắc, tự chia nước đi; gieo đôi được thêm lượt
  items: boolean // ô quà và thẻ vật phẩm
  turnSeconds: number // thời gian tối đa mỗi lượt (giây)
}

export const DEFAULT_SETTINGS: Settings = {
  exitOn1: false,
  noJump: true,
  strictHome: false,
  exactGate: false,
  safeStart: true,
  winCount: 3,
  twoDice: true,
  items: true,
  turnSeconds: 25,
}

export interface Seat {
  id: string
  name: string
  bot?: boolean
}

export interface MoveInfo {
  seat: number
  horse: number
  from: number
  to: number
  kicked?: { seat: number; horse: number; from: number }
  seq: number
}

export interface RollInfo {
  seat: number
  value: number
  value2?: number
  seq: number
}

export type Card = 'shield' | 'boost' | 'reroll' | 'swap'
export const CARDS: Card[] = ['shield', 'boost', 'reroll', 'swap']
export const CARD_INFO: Record<Card, { name: string; desc: string; target: boolean }> = {
  shield: { name: 'Khiên', desc: 'Ngựa của bạn không bị đá cho tới lượt sau của bạn.', target: false },
  boost: { name: 'Tăng tốc', desc: 'Chọn một ngựa đang trên đường, tiến thêm 2 ô.', target: true },
  reroll: { name: 'Gieo lại', desc: 'Gieo lại các xúc xắc chưa dùng.', target: false },
  swap: { name: 'Đổi chỗ', desc: 'Đổi chỗ một ngựa với ngựa đối thủ gần nhất phía trước (trong 8 ô).', target: true },
}
export const HAND_MAX = 3
// ô quà (chỉ số toàn cục trên vòng ngoài)
export const GIFTS = [4, 10, 19, 25, 34, 40, 49, 55]

export interface CardInfo {
  seat: number
  card: Card
  horse?: number
  seq: number
}

export interface Game {
  horses: number[][] // [seat][horse] vị trí tương đối
  turn: number
  phase: 'roll' | 'move' | 'over'
  rem: number[] // các giá trị xúc xắc còn chờ đi
  bonus: boolean // lượt này được gieo thêm (6 với 1 xúc xắc, gieo đôi với 2 xúc xắc)
  hands: Card[][] // thẻ trên tay mỗi ghế
  shields: boolean[] // khiên đang bật
  lastCard?: CardInfo
  winner: number // -1 nếu chưa có
  seq: number
  turnStartedAt: number
  lastRoll?: RollInfo
  lastMove?: MoveInfo
  log: string[]
  kicks: number[] // số lần đá ngựa theo ghế
}

export interface Room {
  code: string
  hostId: string
  createdAt: number
  resetAt?: number // lúc phòng bỏ trống được làm mới
  status: 'lobby' | 'playing' | 'over'
  settings: Settings
  seats: (Seat | null)[]
  game?: Game
}

export const COLOR_NAMES = ['Cam', 'Đỏ', 'Xanh', 'Tím']

export function globalIndex(seat: number, rel: number) {
  return (rel + SEG * seat) % LOOP
}

export function onPath(pos: number) {
  return pos >= 0 && pos <= GATE
}

export function inStairs(pos: number) {
  return pos > STAIR
}

/** Ai đang đứng ở ô vòng ngoài có chỉ số toàn cục g */
export function occupantAt(game: Game, g: number): { seat: number; horse: number } | null {
  for (let s = 0; s < SEATS; s++) {
    const hs = game.horses[s]
    if (!hs) continue
    for (let h = 0; h < HORSES; h++) {
      const p = hs[h]
      if (onPath(p) && globalIndex(s, p) === g) return { seat: s, horse: h }
    }
  }
  return null
}

export interface LegalMove {
  horse: number
  from: number
  to: number
  kick?: { seat: number; horse: number }
}

export function legalMoves(game: Game, seat: number, d: number, st: Settings): LegalMove[] {
  const res: LegalMove[] = []
  const mine = game.horses[seat]
  for (let h = 0; h < HORSES; h++) {
    const p = mine[h]
    let to = -999
    let kick: LegalMove['kick']
    if (p === STABLE) {
      if (d !== 6 && !(st.exitOn1 && d === 1)) continue
      to = 0
    } else if (p < GATE) {
      to = p + d
      if (to > GATE) {
        if (st.exactGate) continue // phải dừng đúng cửa chuồng
        to = STAIR + (to - GATE) // đi tràn qua cửa lên bậc
        if (to > STAIR + 6) continue
        if (mine.some((q) => inStairs(q) && q <= to)) continue
      }
      if (st.noJump) {
        let blocked = false
        for (let k = p + 1; k < Math.min(to, GATE + 1); k++) {
          if (occupantAt(game, globalIndex(seat, k))) {
            blocked = true
            break
          }
        }
        if (blocked) continue
      }
    } else if (p === GATE) {
      to = STAIR + d
      if (d > 6) continue
      // không được nhảy qua ngựa nhà trong chuồng
      if (mine.some((q) => inStairs(q) && q < to)) continue
    } else {
      const s = p - STAIR
      if (st.strictHome) {
        if (s >= 6 || d !== s + 1) continue
        to = p + 1
      } else {
        to = p + d
        if (to > STAIR + 6) continue
        if (mine.some((q) => q > p && q < to)) continue
      }
    }

    if (onPath(to)) {
      const occ = occupantAt(game, globalIndex(seat, to))
      if (occ) {
        if (occ.seat === seat) continue
        if (st.safeStart && game.horses[occ.seat][occ.horse] === 0) continue
        if (game.shields?.[occ.seat]) continue
        kick = occ
      }
    } else if (mine.some((q, i) => i !== h && q === to)) continue

    res.push({ horse: h, from: p, to, kick })
  }
  return res
}

/** Thắng khi đủ số ngựa đã vào chuồng (lên bậc) */
export function hasWon(horses: number[], st: Settings) {
  const need = Math.min(HORSES, Math.max(1, st.winCount || HORSES))
  return horses.filter(inStairs).length >= need
}

function filledSeats(room: Room) {
  return room.seats.map((s, i) => (s ? i : -1)).filter((i) => i >= 0)
}

export function nextSeat(room: Room, from: number) {
  const seats = filledSeats(room)
  for (let k = 1; k <= SEATS; k++) {
    const s = (from + k) % SEATS
    if (seats.includes(s)) return s
  }
  return from
}

function addLog(g: Game, msg: string) {
  g.log = [...(g.log || []), msg].slice(-40)
}

export function seatName(room: Room, seat: number) {
  return room.seats[seat]?.name || COLOR_NAMES[seat]
}

export function newGame(room: Room, now: number): Game {
  const seats = filledSeats(room)
  const first = seats[Math.floor(Math.random() * seats.length)]
  const g: Game = {
    horses: Array.from({ length: SEATS }, () => Array(HORSES).fill(STABLE)),
    turn: first,
    phase: 'roll',
    rem: [],
    bonus: false,
    hands: [[], [], [], []],
    shields: [false, false, false, false],
    winner: -1,
    seq: 1,
    turnStartedAt: now,
    log: [],
    kicks: [0, 0, 0, 0],
  }
  addLog(g, `Ván mới bắt đầu. ${seatName(room, first)} đi trước.`)
  return g
}

export interface Choice extends LegalMove {
  die: number // chỉ số trong rem, -1 = gộp tổng 2 viên
  value: number
}

/** Mọi nước đi có thể với các xúc xắc còn lại */
export function choices(g: Game, seat: number, st: Settings): Choice[] {
  const rem = g.rem || []
  const out: Choice[] = []
  const seen = new Set<number>()
  rem.forEach((v, i) => {
    if (seen.has(v)) return
    seen.add(v)
    for (const m of legalMoves(g, seat, v, st)) out.push({ ...m, die: i, value: v })
  })
  if (rem.length === 2) {
    const v = rem[0] + rem[1]
    for (const m of legalMoves(g, seat, v, st)) if (m.from !== STABLE) out.push({ ...m, die: -1, value: v })
  }
  return out
}

function startTurn(room: Room, seat: number, now: number) {
  const g = room.game!
  g.turn = seat
  g.phase = 'roll'
  g.rem = []
  g.bonus = false
  if (g.shields) g.shields[seat] = false // khiên hết hạn khi tới lượt mình
  g.turnStartedAt = now
}

function endSubMove(room: Room, now: number) {
  const g = room.game!
  const seat = g.turn
  if (g.rem.length && choices(g, seat, room.settings).length) {
    g.phase = 'move'
    g.turnStartedAt = now
    return
  }
  const who = seatName(room, seat)
  if (g.bonus) {
    addLog(g, room.settings.twoDice ? `${who} gieo đôi, thêm một lượt.` : `${who} được 6 điểm, thêm một lượt.`)
    g.phase = 'roll'
    g.rem = []
    g.bonus = false
    g.turnStartedAt = now
  } else startTurn(room, nextSeat(room, seat), now)
}

export function rollValues(st: Settings) {
  return st.twoDice ? [rollDie(), rollDie()] : [rollDie()]
}

/** Gieo xúc xắc cho người đang tới lượt */
export function doRoll(room: Room, values: number[] | number, now: number): Room {
  const g = room.game!
  if (g.phase !== 'roll') return room
  const vals = typeof values === 'number' ? [values] : values.slice(0, room.settings.twoDice ? 2 : 1)
  if (room.settings.twoDice && vals.length < 2) vals.push(rollDie())
  const seat = g.turn
  g.seq++
  g.lastRoll = { seat, value: vals[0], value2: vals[1], seq: g.seq }
  g.rem = vals
  g.bonus = vals.length === 2 ? vals[0] === vals[1] : vals[0] === 6
  const who = seatName(room, seat)
  if (!choices(g, seat, room.settings).length) {
    const txt = vals.length === 2 ? `${vals[0]} và ${vals[1]}` : `${vals[0]} điểm`
    addLog(g, `${who} được ${txt}, không có nước đi.`)
    g.rem = []
    endSubMove(room, now)
  } else {
    g.phase = 'move'
    g.turnStartedAt = now
  }
  return room
}

function applyKick(room: Room, seat: number, kick: { seat: number; horse: number }, info: MoveInfo) {
  const g = room.game!
  const kf = g.horses[kick.seat][kick.horse]
  g.horses[kick.seat][kick.horse] = STABLE
  info.kicked = { ...kick, from: kf }
  g.kicks[seat] = (g.kicks[seat] || 0) + 1
  addLog(g, `${seatName(room, seat)} đá ngựa của ${seatName(room, kick.seat)} về chuồng.`)
}

function maybeGift(room: Room, seat: number, pos: number) {
  const g = room.game!
  if (!room.settings.items || !onPath(pos) || !GIFTS.includes(globalIndex(seat, pos))) return
  const hand = g.hands[seat]
  if (hand.length >= HAND_MAX) {
    addLog(g, `${seatName(room, seat)} vào ô quà nhưng đã đủ ${HAND_MAX} thẻ.`)
    return
  }
  const card = CARDS[rollDie() % CARDS.length]
  hand.push(card)
  addLog(g, `${seatName(room, seat)} nhận thẻ ${CARD_INFO[card].name}.`)
}

function checkWin(room: Room, seat: number) {
  const g = room.game!
  if (!hasWon(g.horses[seat], room.settings)) return false
  g.phase = 'over'
  g.winner = seat
  g.rem = []
  room.status = 'over'
  addLog(g, `${seatName(room, seat)} giành chiến thắng.`)
  return true
}

export function doMove(room: Room, horse: number, now: number, die?: number): Room {
  const g = room.game!
  if (g.phase !== 'move') return room
  const seat = g.turn
  const all = choices(g, seat, room.settings).filter((c) => c.horse === horse)
  const mv = die === undefined ? all[0] : die === -1 ? all.find((c) => c.die === -1) : all.find((c) => c.die >= 0 && c.value === g.rem[die])
  if (!mv) return room
  g.seq++
  g.horses[seat][horse] = mv.to
  const info: MoveInfo = { seat, horse, from: mv.from, to: mv.to, seq: g.seq }
  const who = seatName(room, seat)
  if (mv.kick) applyKick(room, seat, mv.kick, info)
  else if (mv.from === STABLE) addLog(g, `${who} xuất quân.`)
  else if (inStairs(mv.to)) addLog(g, `${who} lên chuồng bậc ${mv.to - STAIR}.`)
  g.lastMove = info
  if (mv.die === -1) g.rem = []
  else g.rem.splice(die !== undefined && die >= 0 ? die : mv.die, 1)
  maybeGift(room, seat, mv.to)
  if (checkWin(room, seat)) return room
  endSubMove(room, now)
  return room
}

/** Ngựa có thể nhận thẻ (cho Tăng tốc / Đổi chỗ) */
export function cardTargets(room: Room, seat: number, card: Card): LegalMove[] {
  const g = room.game!
  const st = room.settings
  if (card === 'boost') return legalMoves(g, seat, 2, st).filter((m) => m.from !== STABLE)
  if (card === 'swap') {
    const out: LegalMove[] = []
    g.horses[seat].forEach((p, h) => {
      if (!(p >= 0 && p < GATE)) return
      for (let k = 1; k <= 8 && p + k <= GATE; k++) {
        const occ = occupantAt(g, globalIndex(seat, p + k))
        if (!occ) continue
        if (occ.seat === seat) break
        const op = g.horses[occ.seat][occ.horse]
        if (op - k < 0 || g.shields?.[occ.seat] || (st.safeStart && op === 0)) break
        out.push({ horse: h, from: p, to: p + k, kick: occ })
        break
      }
    })
    return out
  }
  return []
}

export function canUseCard(room: Room, seat: number, card: Card) {
  const g = room.game
  if (!g || g.turn !== seat || (g.phase !== 'roll' && g.phase !== 'move')) return false
  if (!g.hands[seat]?.includes(card)) return false
  if (card === 'reroll') return g.phase === 'move' && g.rem.length > 0
  if (card === 'shield') return !g.shields[seat]
  return cardTargets(room, seat, card).length > 0
}

/** Dùng thẻ trong lượt của mình */
export function doCard(room: Room, seat: number, card: Card, now: number, horse?: number): Room {
  const g = room.game
  if (!g || !canUseCard(room, seat, card)) return room
  const who = seatName(room, seat)
  let target: LegalMove | undefined
  if (CARD_INFO[card].target) {
    target = cardTargets(room, seat, card).find((m) => m.horse === horse)
    if (!target) return room
  }
  g.hands[seat].splice(g.hands[seat].indexOf(card), 1)
  g.seq++
  g.lastCard = { seat, card, horse, seq: g.seq }
  if (card === 'shield') {
    g.shields[seat] = true
    addLog(g, `${who} dùng Khiên: ngựa không bị đá tới lượt sau.`)
  } else if (card === 'reroll') {
    const vals = g.rem.map(() => rollDie())
    g.rem = vals
    g.lastRoll = { seat, value: vals[0], value2: vals[1], seq: g.seq }
    addLog(g, `${who} dùng Gieo lại.`)
    if (!choices(g, seat, room.settings).length) {
      addLog(g, `${who} không có nước đi.`)
      g.rem = []
      endSubMove(room, now)
    }
  } else if (card === 'boost' && target) {
    const info: MoveInfo = { seat, horse: target.horse, from: target.from, to: target.to, seq: g.seq }
    g.horses[seat][target.horse] = target.to
    addLog(g, `${who} dùng Tăng tốc.`)
    if (target.kick) applyKick(room, seat, target.kick, info)
    g.lastMove = info
    maybeGift(room, seat, target.to)
    if (checkWin(room, seat)) return room
    if (g.phase === 'move' && !choices(g, seat, room.settings).length) {
      g.rem = []
      endSubMove(room, now)
    }
  } else if (card === 'swap' && target && target.kick) {
    const o = target.kick
    const k = target.to - target.from
    g.horses[seat][target.horse] = target.to
    g.horses[o.seat][o.horse] -= k
    g.lastMove = { seat, horse: target.horse, from: target.from, to: target.to, seq: g.seq }
    addLog(g, `${who} dùng Đổi chỗ với ngựa của ${seatName(room, o.seat)}.`)
    maybeGift(room, seat, target.to)
    if (g.phase === 'move' && !choices(g, seat, room.settings).length) {
      g.rem = []
      endSubMove(room, now)
    }
  }
  return room
}

/** Điểm tiến độ để xếp hạng & cho bot */
export function progress(pos: number) {
  if (pos === STABLE) return 0
  if (inStairs(pos)) return 60 + (pos - STAIR) * 2
  return pos + 1
}

export function scoreMove(room: Room, m: LegalMove): number {
  const g = room.game!
  const seat = g.turn
  let sc = 0
  if (m.kick) sc += 50 + progress(g.horses[m.kick.seat][m.kick.horse])
  if (m.from === STABLE) sc += 30
  if (inStairs(m.to)) sc += 25 + (m.to - STAIR) * 2
  if (m.to === GATE) sc += 20
  if (room.settings.items && onPath(m.to) && GIFTS.includes(globalIndex(seat, m.to)) && g.hands[seat].length < HAND_MAX) sc += 12
  sc += progress(m.to) - progress(m.from)
  if (onPath(m.to) && dangerAt(room, seat, m.to)) sc -= 18
  return sc
}

function dangerAt(room: Room, seat: number, pos: number) {
  const g = room.game!
  const gt = globalIndex(seat, pos)
  for (let back = 1; back <= 6; back++) {
    const occ = occupantAt(g, (gt - back + LOOP) % LOOP)
    if (occ && occ.seat !== seat) return true
  }
  return false
}

export function chooseBotMove<T extends LegalMove>(room: Room, moves: T[]): T {
  const g = room.game!
  const seat = g.turn
  void g
  void seat
  let best = moves[0]
  let bestScore = -Infinity
  for (const m of moves) {
    let sc = scoreMove(room, m)
    sc += Math.random() * 3
    if (sc > bestScore) {
      bestScore = sc
      best = m
    }
  }
  return best
}

export function turnLimitMs(room: Room) {
  const seat = room.game ? room.seats[room.game.turn] : null
  if (seat?.bot) return 900
  return Math.max(5, room.settings.turnSeconds) * 1000
}

/** Tự động thực hiện hành động cho người đang tới lượt (bot hoặc hết giờ) */
export function doAuto(room: Room, now: number, expectSeq: number): Room {
  const g = room.game
  if (!g || g.phase === 'over' || g.seq !== expectSeq) return room
  if (now - g.turnStartedAt < turnLimitMs(room) - 50) return room
  const isBot = !!room.seats[g.turn]?.bot
  if (isBot) {
    const c = botCard(room)
    if (c) return doCard(room, g.turn, c.card, now, c.horse)
  }
  if (g.phase === 'roll') {
    if (!isBot) addLog(g, `${seatName(room, g.turn)} hết thời gian, hệ thống tự động đi thay.`)
    return doRoll(room, rollValues(room.settings), now)
  }
  const moves = choices(g, g.turn, room.settings)
  if (!moves.length) {
    // không còn nước (trạng thái lạ) → kết thúc lượt để ván không bị kẹt
    g.seq++
    g.rem = []
    endSubMove(room, now)
    return room
  }
  const m = chooseBotMove(room, moves)
  return doMove(room, m.horse, now, m.die)
}

/** Bot quyết định có dùng thẻ không */
export function botCard(room: Room): { card: Card; horse?: number } | null {
  const g = room.game!
  const seat = g.turn
  const hand = g.hands?.[seat] || []
  if (!hand.length) return null
  if (hand.includes('shield') && canUseCard(room, seat, 'shield') && g.horses[seat].some((p) => onPath(p) && p > 0 && dangerAt(room, seat, p))) return { card: 'shield' }
  if (hand.includes('boost') && canUseCard(room, seat, 'boost')) {
    const t = cardTargets(room, seat, 'boost').find((m) => m.kick || m.to === GATE || inStairs(m.to))
    if (t) return { card: 'boost', horse: t.horse }
  }
  if (hand.includes('swap') && canUseCard(room, seat, 'swap')) {
    const t = cardTargets(room, seat, 'swap').find((m) => m.to - m.from >= 4)
    if (t) return { card: 'swap', horse: t.horse }
  }
  if (hand.includes('reroll') && canUseCard(room, seat, 'reroll')) {
    const best = Math.max(...choices(g, seat, room.settings).map((m) => scoreMove(room, m)))
    if (best < 4) return { card: 'reroll' }
  }
  return null
}

export function rollDie() {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const a = new Uint32Array(1)
    crypto.getRandomValues(a)
    return (a[0] % 6) + 1
  }
  return Math.floor(Math.random() * 6) + 1
}

/** Firebase bỏ mảng rỗng / phần tử null — chuẩn hoá lại khi đọc */
export function normalizeRoom(raw: any): Room | null {
  if (!raw || typeof raw !== 'object') return null
  const seats: (Seat | null)[] = []
  for (let i = 0; i < SEATS; i++) seats.push(raw.seats?.[i] || null)
  const room: Room = {
    code: raw.code,
    hostId: raw.hostId,
    createdAt: raw.createdAt || 0,
    ...(raw.resetAt ? { resetAt: raw.resetAt } : {}),
    status: raw.status || 'lobby',
    // phòng tạo từ bản cũ không có twoDice/items → giữ luật cũ (1 xúc xắc, không thẻ)
    settings: { ...DEFAULT_SETTINGS, ...(raw.settings && !('twoDice' in raw.settings) ? { twoDice: false, items: false } : {}), ...(raw.settings || {}) },
    seats,
  }
  if (raw.game) {
    const g = raw.game
    const horses: number[][] = []
    for (let s = 0; s < SEATS; s++) {
      const row: number[] = []
      for (let h = 0; h < HORSES; h++) row.push(g.horses?.[s]?.[h] ?? STABLE)
      horses.push(row)
    }
    const kicks: number[] = []
    for (let s = 0; s < SEATS; s++) kicks.push(g.kicks?.[s] ?? 0)
    room.game = {
      horses,
      turn: g.turn ?? 0,
      phase: g.phase || 'roll',
      rem: Array.isArray(g.rem) ? g.rem : g.rem ? Object.values(g.rem) : g.phase === 'move' && g.dice ? [g.dice] : [],
      bonus: 'bonus' in g ? !!g.bonus : g.dice === 6,
      hands: [0, 1, 2, 3].map((i) => (g.hands?.[i] ? (Array.isArray(g.hands[i]) ? g.hands[i] : Object.values(g.hands[i])) : [])),
      shields: [0, 1, 2, 3].map((i) => !!g.shields?.[i]),
      lastCard: g.lastCard,
      winner: g.winner ?? -1,
      seq: g.seq || 0,
      turnStartedAt: g.turnStartedAt || 0,
      lastRoll: g.lastRoll,
      lastMove: g.lastMove,
      log: Array.isArray(g.log) ? g.log : Object.values(g.log || {}),
      kicks,
    }
  }
  return room
}

/** Bỏ undefined trước khi ghi vào Firebase */
export function serialize(room: Room) {
  const plain = JSON.parse(JSON.stringify(room))
  const seatsObj: Record<string, Seat | false> = {}
  room.seats.forEach((s, i) => (seatsObj[i] = s ? s : false))
  plain.seats = seatsObj
  return plain
}
