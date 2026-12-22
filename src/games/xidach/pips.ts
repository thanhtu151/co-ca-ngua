// Khổ lá bài và cách xếp nút, dùng cho cả hình vẽ lẫn lúc đọc mép bài
export const CW = 100
export const CH = 140

/** Vị trí các nút, tính theo tỉ lệ ngang/dọc của lá bài */
export const SIDE_X = 0.28
const col = (...ys: number[]) => ys.flatMap((y) => [[SIDE_X, y], [1 - SIDE_X, y]] as [number, number][])
const mid = (...ys: number[]) => ys.map((y) => [0.5, y] as [number, number])
export const PIPS: [number, number][][] = [
  mid(0.5),
  mid(0.19, 0.81),
  mid(0.19, 0.5, 0.81),
  col(0.19, 0.81),
  [...col(0.19, 0.81), ...mid(0.5)],
  col(0.19, 0.5, 0.81),
  [...col(0.19, 0.5, 0.81), ...mid(0.345)],
  [...col(0.19, 0.5, 0.81), ...mid(0.345, 0.655)],
  [...col(0.19, 0.4, 0.6, 0.81), ...mid(0.5)],
  [...col(0.19, 0.4, 0.6, 0.81), ...mid(0.295, 0.705)],
]
export const isFace = (rank: number) => rank >= 10
