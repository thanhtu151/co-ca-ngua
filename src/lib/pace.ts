// Nhịp của máy chơi cho giống người: nghĩ một lúc rồi mới đi, lúc nhanh lúc chậm, chạy không nhanh bằng người chơi giỏi.

/**
 * Máy nghĩ bao lâu (ms), trong khoảng min..max, nghiêng về phía nhanh, thỉnh thoảng mới lâu.
 * Cố định theo keys (thường là mốc bắt đầu lượt và ghế) nên hỏi lại hay đổi người điều khiển vẫn ra cùng một số.
 */
export function pace(min: number, max: number, ...keys: number[]): number {
  let h = 0x811c9dc5
  for (const k of keys) {
    h = Math.imul(h ^ (Math.floor(k) % 4294967296 | 0), 0x01000193)
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  }
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  const u = ((h ^ (h >>> 15)) >>> 0) / 4294967296
  return Math.round(min + (max - min) * u ** 1.4)
}

/** Máy chạy chậm hơn tốc độ tối đa của người chơi chừng này, vì người không bao giờ chạy tối ưu từng bước */
export const BOT_RUN = 0.88
