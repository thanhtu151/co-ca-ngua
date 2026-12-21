// Hợp đồng chung cho các game trong sảnh (ngoài cờ cá ngựa).
// Trạng thái game là JSON thuần, lưu ở rooms/$code/g trên Firebase và được mọi máy cùng áp dụng hành động.
// Lưu ý Firebase: mảng rỗng biến mất, mảng có thể trở thành object {0:..,1:..}, undefined bị bỏ.
// Vì vậy mỗi game phải có normalize() để dựng lại trạng thái chuẩn từ dữ liệu thô.

export interface GameDef<S, A> {
  id: string
  name: string // tên hiển thị tiếng Việt
  minPlayers: number
  maxPlayers: number
  /** seats: chỉ số các ghế có người (0..3), theo thứ tự ngồi. rnd: hàm ngẫu nhiên [0,1) */
  newState(seats: number[], rnd: () => number, options?: Record<string, unknown>): S
  /** Dựng lại trạng thái chuẩn từ dữ liệu Firebase thô (mảng rỗng mất, mảng thành object...) */
  normalize(raw: unknown): S
  /** Ghế đang tới lượt, -1 nếu hết ván */
  turn(s: S): number
  /** Áp dụng hành động của ghế seat; trả null nếu không hợp lệ. Không được sửa s (trả bản mới). */
  apply(s: S, seat: number, a: A, rnd: () => number): S | null
  /** Hành động bot/hết giờ cho ghế đang tới lượt (luôn hợp lệ khi turn(s) >= 0) */
  bot(s: S, seat: number, rnd: () => number): A
  /** Kết quả: danh sách ghế xếp hạng (người thắng đầu tiên) khi xong; null nếu chưa xong */
  result(s: S): number[] | null
}

/** Props cho giao diện bàn chơi của từng game (thuần hiển thị, không gọi mạng) */
export interface BoardProps<S, A> {
  state: S
  seats: ({ name: string; bot?: boolean } | null)[] // 4 ghế
  mySeat: number // -1 nếu đang xem
  onAction(a: A): void
}
