// Mức dùng máy chủ Cloudflare theo giờ và theo game, để trang quản trị tính chi phí

/** Phòng báo mức dùng theo khung 5 phút */
export const SLOT_MS = 300_000
export const HOUR_SLOTS = 12

/** Mức dùng trong một giờ của một game; kind rỗng là mọi game cộng lại */
export interface HourUse {
  /** số giờ tính từ 1/1/1970 (UTC) */
  hour: number
  kind: string
  /** tin máy chủ nhận */
  msgs: number
  /** tổng thời gian các phòng có người, gồm cả lúc chờ: Cloudflare không tính tiền phần chờ nên không dùng để tính chi phí */
  ms: number
  /** nhiều người cùng lúc nhất */
  peak: number
  /** số tin của khung 5 phút bận nhất */
  top: number
}

/** Gói Workers trả phí, tính theo tháng (developers.cloudflare.com/durable-objects/platform/pricing) */
export const PLAN = { base: 5, gbs: 400_000, gbsPrice: 12.5e-6, requests: 1_000_000, requestPrice: 0.15e-6 }

/**
 * Mỗi tin nhận được tốn chừng này, chỉnh theo bảng điều khiển Cloudflare lúc 10:21 ngày 23/12/2026:
 * 4,84 triệu ms và 129,3 nghìn yêu cầu cho khoảng 1,58 triệu tin (đã gồm sổ chung và các lần mở kết nối).
 */
export const PER_MSG = { ms: 3.1, requests: 1 / 12 }

/** Thời gian xử lý tin, mỗi phòng chiếm 128 MB */
export const gbSeconds = (msgs: number) => ((msgs * PER_MSG.ms) / 1000) * 0.128

const price = (gbs: number, requests: number) => Math.max(0, gbs) * PLAN.gbsPrice + Math.max(0, requests) * PLAN.requestPrice

/** `full`: tiền nếu không có phần miễn phí trong gói. `over`: phần vượt gói phải trả thêm. */
export function monthlyCost(msgs: number, hours: number): { full: number; over: number } {
  if (!hours) return { full: 0, over: 0 }
  const month = (msgs * 720) / hours
  return { full: price(gbSeconds(month), month * PER_MSG.requests), over: overPlan(month) }
}
const overPlan = (msgs: number) => price(gbSeconds(msgs) - PLAN.gbs, msgs * PER_MSG.requests - PLAN.requests)

/** Kỳ hoá đơn của tài khoản tính từ ngày 22 */
const CYCLE_DAY = 22
export function cycleStart(now: number): number {
  const d = new Date(now)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - (d.getUTCDate() < CYCLE_DAY ? 1 : 0), CYCLE_DAY)
}

/** Hoá đơn ước tính từ đầu kỳ tới giờ, gồm tiền gói */
export const billSoFar = (msgs: number): number => PLAN.base + overPlan(msgs)
