// Hình học trên mặt sân, dùng chung cho các game chạy nhảy: chỗ đứng, khoảng cách và hướng chạy trong tin di chuyển.
export interface Pt {
  x: number
  y: number
}

export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)
/** Đoạn phải đi để từ a tới b */
export const toward = (a: Pt, b: Pt): Pt => ({ x: b.x - a.x, y: b.y - a.y })
/** Hướng nhìn từ a sang b (rad) */
export const bearing = (a: Pt, b: Pt) => Math.atan2(b.y - a.y, b.x - a.x)

const step = (n: number) => (Math.PI * 2) / n
/** Tin di chuyển chỉ ghi số thứ tự của hướng: chia vòng tròn làm n phần (chạy thì 32) */
export const angleOf = (a: number, n = 32) => a * step(n)
export const dirOf = (rad: number, n = 32) => ((Math.round(rad / step(n)) % n) + n) % n
