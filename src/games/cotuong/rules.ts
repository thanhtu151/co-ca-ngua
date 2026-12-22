// Luật cờ tướng thuần: bàn 90 ô (hàng 0 ở phía Đen, hàng 9 ở phía Đỏ), sinh nước đi, chiếu, ghi biên bản.
// Quân: 1 Tướng, 2 Sĩ, 3 Tượng, 4 Mã, 5 Xe, 6 Pháo, 7 Tốt; Đen cộng thêm 8. 0 là ô trống.

export type Side = 0 | 1 // 0 Đỏ, 1 Đen
export type Board = Int8Array
export interface Move { from: number; to: number }

export const K = 1, A = 2, E = 3, H = 4, R = 5, C = 6, P = 7
const LETTERS = '.KAEHRCP.kaehrcp'

export const START =
  'rheakaehr' +
  '.........' +
  '.c.....c.' +
  'p.p.p.p.p' +
  '.........' +
  '.........' +
  'P.P.P.P.P' +
  '.C.....C.' +
  '.........' +
  'RHEAKAEHR'

export const sideOf = (p: number): Side => (p > 8 ? 1 : 0)
export const kindOf = (p: number) => p & 7
export const rowOf = (i: number) => Math.floor(i / 9)
export const colOf = (i: number) => i % 9
export const other = (s: Side): Side => (s ? 0 : 1)

export function parseBoard(s: string): Board {
  const b = new Int8Array(90)
  for (let i = 0; i < 90; i++) b[i] = Math.max(0, LETTERS.indexOf(s[i] ?? '.')) % 16
  return b
}
export function boardText(b: Board): string {
  let s = ''
  for (let i = 0; i < 90; i++) s += b[i] ? LETTERS[b[i]] : '.'
  return s
}

const at = (r: number, c: number) => (r >= 0 && r < 10 && c >= 0 && c < 9 ? r * 9 + c : -1)
const inPalace = (i: number, side: Side) => {
  const r = rowOf(i), c = colOf(i)
  return c >= 3 && c <= 5 && (side ? r <= 2 : r >= 7)
}
const homeHalf = (i: number, side: Side) => (side ? i < 45 : i >= 45)

const ORTHO = [[-1, 0], [1, 0], [0, -1], [0, 1]]
const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]]
/** Bảng tính sẵn: [phe][ô] → các ô tới được; mã và tượng kèm ô bị cản */
const KING: number[][][] = [[], []]
const ADV: number[][][] = [[], []]
const ELE: number[][][] = [[], []] // [mắt, đích, mắt, đích…]
const PAWN: number[][][] = [[], []]
const HORSE: number[][] = [] // [chân, đích…]
const HORSE_TO: number[][] = [] // ngược lại: từ ô bị tấn công → [chân, ô mã đứng…]
export const RAYS: number[][][] = []
for (let i = 0; i < 90; i++) {
  const r = rowOf(i), c = colOf(i)
  for (const s of [0, 1] as Side[]) {
    KING[s][i] = ORTHO.map(([a, b]) => at(r + a, c + b)).filter((x) => x >= 0 && inPalace(x, s))
    ADV[s][i] = DIAG.map(([a, b]) => at(r + a, c + b)).filter((x) => x >= 0 && inPalace(x, s))
    ELE[s][i] = DIAG.flatMap(([a, b]) => {
      const to = at(r + a * 2, c + b * 2)
      return to >= 0 && homeHalf(to, s) ? [at(r + a, c + b), to] : []
    })
    const f = at(r + (s ? 1 : -1), c)
    PAWN[s][i] = [f, ...(homeHalf(i, s) ? [] : [at(r, c - 1), at(r, c + 1)])].filter((x) => x >= 0)
  }
  HORSE[i] = ORTHO.flatMap(([a, b]) => {
    const leg = at(r + a, c + b)
    if (leg < 0) return []
    return [-1, 1].flatMap((k) => {
      const to = at(r + a * 2 + (a ? 0 : k), c + b * 2 + (b ? 0 : k))
      return to >= 0 ? [leg, to] : []
    })
  })
  RAYS[i] = ORTHO.map(([a, b]) => {
    const out: number[] = []
    for (let x = at(r + a, c + b), k = 1; x >= 0; k++, x = at(r + a * k, c + b * k)) out.push(x)
    return out
  })
}
for (let i = 0; i < 90; i++) HORSE_TO[i] = []
for (let i = 0; i < 90; i++) for (let k = 0; k < HORSE[i].length; k += 2) HORSE_TO[HORSE[i][k + 1]].push(HORSE[i][k], i)

/**
 * Mọi nước theo cách đi của quân, chưa xét tướng mình có bị ăn hay không. Hai tướng thấy mặt thì tướng ăn được tướng.
 * Ghi vào out dạng from * 90 + to, trả về số nước.
 */
export function pseudo(b: Board, side: Side, capsOnly: boolean, out: Int32Array | number[]): number {
  let n = 0
  for (let i = 0; i < 90; i++) {
    const p = b[i]
    if (!p || p > 8 !== (side === 1)) continue
    const f = i * 90
    const k = p & 7
    if (k === R || k === C) {
      const rays = RAYS[i]
      for (let d = 0; d < 4; d++) {
        const ray = rays[d]
        let j = 0
        for (; j < ray.length && !b[ray[j]]; j++) if (!capsOnly) out[n++] = f + ray[j]
        if (k === C) for (j++; j < ray.length && !b[ray[j]]; j++);
        if (j < ray.length && b[ray[j]] > 8 !== (side === 1)) out[n++] = f + ray[j]
      }
      continue
    }
    if (k === H || k === E) {
      const t = k === H ? HORSE[i] : ELE[side][i]
      for (let j = 0; j < t.length; j += 2) {
        if (b[t[j]]) continue
        const q = b[t[j + 1]]
        if (q ? q > 8 !== (side === 1) : !capsOnly) out[n++] = f + t[j + 1]
      }
      continue
    }
    const t = k === K ? KING[side][i] : k === A ? ADV[side][i] : PAWN[side][i]
    for (let j = 0; j < t.length; j++) {
      const q = b[t[j]]
      if (q ? q > 8 !== (side === 1) : !capsOnly) out[n++] = f + t[j]
    }
    if (k === K) {
      const ray = RAYS[i][side ? 1 : 0]
      let j = 0
      while (j < ray.length && !b[ray[j]]) j++
      if (j < ray.length && b[ray[j]] === (side ? K : K + 8)) out[n++] = f + ray[j]
    }
  }
  return n
}

export function kingAt(b: Board, side: Side): number {
  const k = side ? K + 8 : K
  for (let i = side ? 0 : 63; i < (side ? 27 : 90); i++) if (b[i] === k) return i
  return -1
}

/** Các ô có quân đang ăn được tướng của phe side (kể cả tướng thấy mặt) */
export function checkers(b: Board, side: Side): number[] {
  const k = kingAt(b, side)
  if (k < 0) return []
  const foe = side ? 0 : 8
  const out: number[] = []
  for (let d = 0; d < 4; d++) {
    const ray = RAYS[k][d]
    let j = 0
    while (j < ray.length && !b[ray[j]]) j++
    if (j >= ray.length) continue
    const q = b[ray[j]]
    if (q === R + foe || (q === K + foe && d < 2)) out.push(ray[j])
    else if (q === P + foe && j === 0 && PAWN[other(side)][ray[0]].includes(k)) out.push(ray[0])
    for (j++; j < ray.length && !b[ray[j]]; j++);
    if (j < ray.length && b[ray[j]] === C + foe) out.push(ray[j])
  }
  const t = HORSE_TO[k]
  for (let j = 0; j < t.length; j += 2) if (b[t[j + 1]] === H + foe && !b[t[j]]) out.push(t[j + 1])
  return out
}
export const inCheck = (b: Board, side: Side) => checkers(b, side).length > 0

/** Mọi nước hợp lệ của một phe */
export function legalMoves(b: Board, side: Side): Move[] {
  const buf: number[] = []
  const n = pseudo(b, side, false, buf)
  const out: Move[] = []
  for (let i = 0; i < n; i++) {
    const from = Math.floor(buf[i] / 90), to = buf[i] % 90
    const cap = b[to]
    if ((cap & 7) === K) continue // không có ở thế cờ hợp lệ
    b[to] = b[from]
    b[from] = 0
    if (!inCheck(b, side)) out.push({ from, to })
    b[from] = b[to]
    b[to] = cap
  }
  return out
}

export function play(b: Board, m: Move): Board {
  const n = b.slice()
  n[m.to] = n[m.from]
  n[m.from] = 0
  return n
}

/** Nước đi viết thành 4 chữ số để cất gọn trong một chuỗi */
export const packMove = (m: Move) => String(m.from).padStart(2, '0') + String(m.to).padStart(2, '0')
export function unpackMoves(s: string): Move[] {
  const out: Move[] = []
  for (let i = 0; i + 4 <= s.length; i += 4) out.push({ from: Number(s.slice(i, i + 2)), to: Number(s.slice(i + 2, i + 4)) })
  return out
}

export const PIECE_NAMES = ['', 'Tướng', 'Sĩ', 'Tượng', 'Mã', 'Xe', 'Pháo', 'Tốt']

/** Biên bản kiểu Việt Nam: "Pháo 2 bình 5", "Mã trước tiến 7". Lộ đếm từ phải sang trái theo phía người đi. */
export function moveName(b: Board, m: Move): string {
  const p = b[m.from]
  const side = sideOf(p), k = kindOf(p)
  const file = (i: number) => (side ? colOf(i) + 1 : 9 - colOf(i))
  const ahead = (i: number) => (side ? rowOf(i) : 9 - rowOf(i)) // càng lớn càng gần đối phương
  let who = String(file(m.from))
  if (k !== A && k !== E && k !== K) {
    const same: number[] = []
    for (let i = colOf(m.from); i < 90; i += 9) if (b[i] === p) same.push(i)
    if (same.length > 1) {
      same.sort((x, y) => ahead(y) - ahead(x))
      const n = same.indexOf(m.from)
      // hai lộ cùng có tốt chồng nhau thì phải nói thêm lộ
      let stacks = 0
      if (k === P) for (let c = 0; c < 9; c++) {
        let q = 0
        for (let i = c; i < 90; i += 9) if (b[i] === p) q++
        if (q > 1) stacks++
      }
      const word = n === 0 ? 'trước' : n === same.length - 1 ? 'sau' : same.length === 3 ? 'giữa' : `thứ ${n + 1}`
      who = word + (stacks > 1 ? ` ${file(m.from)}` : '')
    }
  }
  const d = ahead(m.to) - ahead(m.from)
  const act = d === 0 ? 'bình' : d > 0 ? 'tiến' : 'thoái'
  const straight = k === K || k === R || k === C || k === P
  return `${PIECE_NAMES[k]} ${who} ${act} ${d === 0 || !straight ? file(m.to) : Math.abs(d)}`
}
