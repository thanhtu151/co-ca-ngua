import { GATE as GATE4, STABLE, STAIR, LOOP, globalIndex, inStairs } from './engine'

export const N = 17

export type Cell = { r: number; c: number }

function rot(cell: Cell, times: number): Cell {
  let { r, c } = cell
  for (let i = 0; i < times; i++) {
    const nr = c
    const nc = N - 1 - r
    r = nr
    c = nc
  }
  return { r, c }
}

// Vòng ngoài, chỉ số toàn cục 0..59, bắt đầu từ ô xuất phát của ghế 0 (góc trên-trái)
export const LOOP_CELLS: Cell[] = (() => {
  const a: Cell[] = []
  for (let c = 1; c <= 6; c++) a.push({ r: 7, c })
  for (let r = 6; r >= 0; r--) a.push({ r, c: 7 })
  a.push({ r: 0, c: 8 })
  for (let r = 0; r <= 6; r++) a.push({ r, c: 9 })
  for (let c = 10; c <= 16; c++) a.push({ r: 7, c })
  a.push({ r: 8, c: 16 })
  for (let c = 16; c >= 10; c--) a.push({ r: 9, c })
  for (let r = 10; r <= 16; r++) a.push({ r, c: 9 })
  a.push({ r: 16, c: 8 })
  for (let r = 16; r >= 10; r--) a.push({ r, c: 7 })
  for (let c = 6; c >= 0; c--) a.push({ r: 9, c })
  a.push({ r: 8, c: 0 })
  a.push({ r: 7, c: 0 })
  if (a.length !== LOOP) throw new Error('loop length ' + a.length)
  return a
})()

const STABLE_SLOTS: Cell[] = [
  { r: 2.35, c: 2.35 },
  { r: 2.35, c: 3.65 },
  { r: 3.65, c: 2.35 },
  { r: 3.65, c: 3.65 },
]

export function stairCell(seat: number, step: number): Cell {
  return rot({ r: 8, c: step }, seat)
}

export function stableCell(seat: number, horse: number): Cell {
  return rot(STABLE_SLOTS[horse], seat)
}

/** Ô (toạ độ lưới, tâm ô = +0.5) của một con ngựa */
export function cellOf(seat: number, horse: number, pos: number): Cell {
  if (pos === STABLE) return stableCell(seat, horse)
  if (inStairs(pos)) return stairCell(seat, pos - STAIR)
  return LOOP_CELLS[globalIndex(seat, pos)]
}

/** Các vị trí trung gian khi đi từ from tới to (để làm hoạt ảnh từng bước) */
export function stepsBetween(from: number, to: number, GATE = GATE4): number[] {
  if (from === STABLE) return [0]
  const out: number[] = []
  if (to <= GATE) for (let p = from + 1; p <= to; p++) out.push(p)
  else if (from > GATE) for (let p = from + 1; p <= to; p++) out.push(p)
  else {
    for (let p = from + 1; p <= GATE; p++) out.push(p)
    for (let p = STAIR + 1; p <= to; p++) out.push(p)
  }
  return out
}

/** Ghế "sở hữu" một ô vòng ngoài (để tô màu nhạt theo đoạn) */
export function ownerOfLoop(g: number) {
  // đoạn của ghế s: từ ô xuất phát (15s) tới trước ô xuất phát kế tiếp; ô sao thuộc ghế có cửa chuồng
  return Math.floor((((g - 0 + LOOP) % LOOP) + 1) / 15) % 4
}

export function gateOwner(g: number): number {
  for (let s = 0; s < 4; s++) if (globalIndex(s, GATE4) === g) return s
  return -1
}

export function startOwner(g: number): number {
  for (let s = 0; s < 4; s++) if (globalIndex(s, 0) === g) return s
  return -1
}

export function stableBox(seat: number) {
  // góc 7x7: trả về toạ độ góc trên trái
  const corners = [
    { r: 0, c: 0 },
    { r: 0, c: 10 },
    { r: 10, c: 10 },
    { r: 10, c: 0 },
  ]
  return corners[seat]
}
