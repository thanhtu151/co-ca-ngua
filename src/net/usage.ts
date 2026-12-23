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
  /** tổng thời gian các phòng thức, ước tính */
  ms: number
  /** nhiều người cùng lúc nhất */
  peak: number
  /** số tin của khung 5 phút bận nhất */
  top: number
}

/** Mỗi phòng thức chiếm 128 MB */
export const gbSeconds = (ms: number) => (ms / 1000) * 0.125

/** Gói Workers trả phí, tính theo tháng (developers.cloudflare.com/durable-objects/platform/pricing) */
export const PLAN = { base: 5, gbs: 400_000, gbsPrice: 12.5e-6, requests: 1_000_000, requestPrice: 0.15e-6, msgsPerRequest: 20 }

const price = (gbs: number, requests: number) => Math.max(0, gbs) * PLAN.gbsPrice + Math.max(0, requests) * PLAN.requestPrice

/** `full`: tiền nếu không có phần miễn phí trong gói. `over`: phần vượt gói phải trả thêm. */
export function monthlyCost(msgs: number, ms: number, hours: number): { full: number; over: number } {
  if (!hours) return { full: 0, over: 0 }
  const months = 720 / hours
  const g = gbSeconds(ms) * months
  const r = (msgs / PLAN.msgsPerRequest) * months
  return { full: price(g, r), over: price(g - PLAN.gbs, r - PLAN.requests) }
}

/** Gói trả phí bắt đầu ngày 22/12, nên coi mỗi kỳ hoá đơn tính từ ngày 22 */
const CYCLE_DAY = 22
export function cycleStart(now: number): number {
  const d = new Date(now)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - (d.getUTCDate() < CYCLE_DAY ? 1 : 0), CYCLE_DAY)
}

/** Hoá đơn ước tính từ đầu kỳ tới giờ, gồm tiền gói. Sổ chung không tự đo được mình nên coi như thức suốt kỳ (tính dư). */
export function billSoFar(msgs: number, ms: number, now: number): number {
  return PLAN.base + price(gbSeconds(ms + now - cycleStart(now)) - PLAN.gbs, msgs / PLAN.msgsPerRequest - PLAN.requests)
}
