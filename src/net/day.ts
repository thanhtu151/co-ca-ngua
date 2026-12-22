/** Số thứ tự ngày theo giờ Việt Nam, để hai máy chủ và trang quản trị cùng hiểu một "hôm nay" */
export const dayOf = (ms: number) => Math.floor((ms + 7 * 3600_000) / 86400_000)
/** Lúc bắt đầu ngày đó */
export const dayStart = (day: number) => day * 86400_000 - 7 * 3600_000
