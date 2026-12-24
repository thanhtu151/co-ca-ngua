// Bàn cờ ca rô: ô, đường thẳng, xét thắng. Mỗi ô là một ký tự: '.' trống, '0' là X, '1' là O.
export const SIZE = 15
export const CELLS = SIZE * SIZE
export const EMPTY = '.'.repeat(CELLS)
export const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]] as const

export const xOf = (c: number) => c % SIZE
export const yOf = (c: number) => Math.floor(c / SIZE)
/** Ô cách c một đoạn k theo hướng d, -1 nếu ra ngoài bàn */
export function step(c: number, d: readonly [number, number], k: number): number {
  const x = xOf(c) + d[0] * k, y = yOf(c) + d[1] * k
  return x < 0 || y < 0 || x >= SIZE || y >= SIZE ? -1 : y * SIZE + x
}
export const put = (cells: string, c: number, ch: string) => cells.slice(0, c) + ch + cells.slice(c + 1)
/** Tên ô để đọc lên: cột chữ, hàng số */
export const cellName = (c: number) => 'ABCDEFGHIJKLMNO'[xOf(c)] + (yOf(c) + 1)

/**
 * Hàng thắng đi qua ô c, null nếu chưa thắng.
 * block: đúng `need` quân mà hai đầu đều bị quân khác chặn thì không tính (mép bàn không phải là chặn).
 */
export function winLine(cells: string, c: number, need: number, block: boolean): number[] | null {
  const me = cells[c]
  if (me === '.') return null
  for (const d of DIRS) {
    const run = [c]
    let a = step(c, d, -1), b = step(c, d, 1)
    for (let k = 1; a >= 0 && cells[a] === me; a = step(c, d, -++k)) run.unshift(a)
    for (let k = 1; b >= 0 && cells[b] === me; b = step(c, d, ++k)) run.push(b)
    if (run.length < need) continue
    const shut = (x: number) => x >= 0 && cells[x] !== '.'
    if (block && run.length === need && shut(a) && shut(b)) continue
    return run
  }
  return null
}

/** Phe side đánh vào đâu thì thắng ngay */
export function winSpots(cells: string, side: number, need: number, block: boolean): number[] {
  const out: number[] = []
  for (let c = 0; c < CELLS; c++) if (cells[c] === '.' && winLine(put(cells, c, String(side)), c, need, block)) out.push(c)
  return out
}
