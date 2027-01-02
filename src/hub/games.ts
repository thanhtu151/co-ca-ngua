// Danh mục game trong sảnh: đường dẫn riêng cho từng game
import type { GameKind } from '../net/groom'
import { HOMOT_NAME, HOMOT_PATH } from '../games/homot/name'

export interface GameInfo {
  kind: GameKind | 'cangua'
  path: string // đường dẫn riêng (link chia sẻ)
  name: string
  tagline: string
  players: string
  emoji: string
  color: string
}

export const GAMES: GameInfo[] = [
  { kind: 'cangua', path: '/', name: 'Cờ Cá Ngựa', tagline: 'Đá ngựa, về chuồng, có bàn 3D và thẻ lật kèo', players: '2–4 người', emoji: '🐴', color: '#F59E2B' },
  { kind: 'tiphu', path: '/ti-phu', name: 'Tỉ Phú Xuyên Việt', tagline: 'Cờ tỉ phú từ Cà Mau ra Hà Nội: mua đất, xây nhà, oẳn tù tì trả giá', players: '2–6 người', emoji: '🏘️', color: '#E0803A' },
  { kind: 'oanquan', path: '/o-an-quan', name: 'Ô Ăn Quan', tagline: 'Rải quân, ăn quan, bàn 4 cạnh cho cả nhóm', players: '2–4 người', emoji: '🪨', color: '#2FA05A' },
  { kind: 'covua', path: '/co-vua', name: 'Cờ Vua', tagline: 'Hai người đấu, cả phòng đoán nước, cổ vũ, ném cà chua. Thắng ở lại!', players: '2–8 người', emoji: '♟️', color: '#5B5478' },
  { kind: 'cotuong', path: '/co-tuong', name: 'Cờ Tướng', tagline: 'Đấu trí hai người hoặc với máy, có đồng hồ và xem lại ván', players: '2 người', emoji: '🐘', color: '#B23A2A' },
  { kind: 'caro', path: '/co-ca-ro', name: 'Cờ Ca Rô', tagline: 'Hai phe thay nhau đánh trên giấy ô ly, đoán trúng nước đối thủ thì được cục tẩy', players: '2–8 người', emoji: '❌', color: '#2467B8' },
  { kind: 'homot', path: HOMOT_PATH, name: HOMOT_NAME, tagline: 'Bài đổi hệ Mai, Đào, Trúc, Sen. Còn một lá thì hô!', players: '2–4 người', emoji: '🧧', color: '#E2483D' },
  { kind: 'baucua', path: '/bau-cua', name: 'Bầu Cua Tết', tagline: 'Lắc bát, đặt xu ảo, săn con vật lì xì nhân đôi', players: '2–8 người', emoji: '🦀', color: '#D9342B' },
  { kind: 'loto', path: '/lo-to', name: 'Lô Tô', tagline: 'Nghe câu vần đoán số, tự dò tờ, kín hàng thì hô Kinh ăn cả hũ', players: '2–8 người', emoji: '🎱', color: '#C0392B' },
  { kind: 'xidach', path: '/xi-dach', name: 'Xì Dách', tagline: 'Nặn từng lá cho hồi hộp, cả bàn thổi phù phù, nhà cái xét bài', players: '2–8 người', emoji: '🃏', color: '#1E7A4C' },
  { kind: 'keoco', path: '/keo-co', name: 'Kéo Co', tagline: 'Đấu đơn hay đấu đội, trái phải thật đều tay, hò dô ta nào!', players: '2–8 người', emoji: '💪', color: '#2D8FD5' },
  { kind: 'baobo', path: '/nhay-bao-bo', name: 'Nhảy Bao Bố', tagline: 'Nhảy lò xo, né bẫy đấm, đốt pháo, quăng dây kéo nhau lại', players: '2–8 người', emoji: '🦘', color: '#B5651D' },
  { kind: 'noitu', path: '/noi-tu', name: 'Nối Từ', tagline: 'Nối nhanh kẻo mất tim, chờ lượt vẫn nối để lấy đồ phá nhau', players: '2–8 người', emoji: '🐛', color: '#1F9E89' },
  { kind: 'nammuoi', path: '/nam-muoi', name: 'Năm Mười', tagline: 'Trốn tìm trong xóm: giả làm chum nước, bụi chuối, rồi lẻn về gốc cây', players: '2–8 người', emoji: '🙈', color: '#4C8F3F' },
  { kind: 'sungnuoc', path: '/ban-sung-nuoc', name: 'Bắn Súng Nước', tagline: 'Chạy quanh xóm bắn ướt nhau, núp bụi, ném bóng nước, cạn thì về lu múc', players: '2–8 người', emoji: '🔫', color: '#2A94C9' },
  { kind: 'datbom', path: '/dat-bom', name: 'Bom Dưa Hấu', tagline: 'Đặt bom phá sọt, bẫy nhau trong mê cung, thua rồi vẫn ném được', players: '2–4 người', emoji: '🍉', color: '#3E9B4F' },
  { kind: 'tatlon', path: '/tat-lon', name: 'Tạt Lon', tagline: 'Ném dép cho lon đổ, chạy lên nhặt dép kẻo bị người canh tóm', players: '2–6 người', emoji: '🥫', color: '#C2622D' },
  { kind: 'bancung', path: '/ban-cung', name: 'Bắn Cung', tagline: 'Bắn nổ bóng của nhau, né tên bay tới, thả gà phá người đang ngắm', players: '2–8 người', emoji: '🏹', color: '#4A7FB5' },
  { kind: 'caulong', path: '/cau-long', name: 'Cầu Lông', tagline: 'Đập lửa giành ngôi Vua sân, ai chờ thì cổ vũ và ném cà chua', players: '2–8 người', emoji: '🏸', color: '#3A9D5D' },
  { kind: 'cuopco', path: '/cuop-co', name: 'Cướp Cờ', tagline: 'Nghe gọi đúng số thì lao lên, rình nhau, nhử nhau rồi giật cờ chạy về', players: '2–8 người', emoji: '🚩', color: '#D9731A' },
  { kind: 'banbi', path: '/ban-bi', name: 'Bắn Bi', tagline: 'Kéo lùi, ngắm chuẩn, bắn văng bi khỏi vòng là được lấy', players: '2–6 người', emoji: '🔮', color: '#3B7DD8' },
  { kind: 'masoi', path: '/ma-soi', name: 'Ma Sói Công Sở', tagline: 'Đêm xuống, ai là sói văn phòng? Bàn bạc rồi bỏ phiếu', players: '5–8 người', emoji: '🐺', color: '#3B3F8F' },
  { kind: 'giandiep', path: '/gian-diep', name: 'Ai Là Gián Điệp', tagline: 'Cả phòng chung một từ, có người lạc từ. Gợi ý khéo rồi lần ra!', players: '4–8 người', emoji: '🕵️', color: '#1F7F78' },
  { kind: 'vedoan', path: '/ve-doan', name: 'Vẽ Vời Đoán Ý', tagline: 'Một người vẽ, cả phòng đoán. Dân thiết kế vào đây', players: '2–8 người', emoji: '🎨', color: '#8A5CD1' },
]

/** Game chơi một mình, chạy hẳn trên máy người chơi: không có phòng, không đụng máy chủ */
export const SOLO_GAMES = [
  { kind: 'banhmi', path: '/banh-mi', name: 'Bánh Mì Đầu Hẻm', tagline: 'Một mình một xe bánh mì: đi chợ, nướng bánh, thối tiền, đuổi gà ông Tám', players: '1 người', emoji: '🥖', color: '#C8742B' },
] as const
export type SoloInfo = (typeof SOLO_GAMES)[number]

/** Đường dẫn riêng của cờ cá ngựa, dùng được trên mọi tên miền */
export const CANGUA_PATH = '/co-ca-ngua'
/** Link cũ của game đã đổi tên, vẫn mở đúng game */
export const OLD_PATHS: Record<string, string> = { '/ho-mot': HOMOT_PATH, '/chiec-la-cuoi-cung': HOMOT_PATH }
/** Link của game đã gỡ, mở thì về sảnh */
export const REMOVED_PATHS = ['/doan-nhac']
/** Trang quản trị: xem ai đang chơi game nào (quyền xem do database.rules.json chặn) */
export const ADMIN_PATH = '/admin'
/** Đường dẫn sảnh, dùng được trên mọi tên miền */
export const HUB_PATH = '/sanh'

/**
 * Tên miền sảnh: trang gốc '/' mở sảnh thay vì cờ cá ngựa.
 * Tên miền cũ co-ca-ngua-*.vercel.app (bài Threads) và máy dev giữ '/' là cờ cá ngựa.
 */
export function isHubHost(hostname: string = location.hostname): boolean {
  const h = hostname.toLowerCase()
  if (h === 'localhost' || h === '127.0.0.1' || h === '[::1]') return false
  return !h.startsWith('co-ca-ngua')
}

/** Link tới một game, đúng với tên miền đang mở */
export function gameHref(g: GameInfo | SoloInfo): string {
  return g.kind === 'cangua' && isHubHost() ? CANGUA_PATH : g.path
}

export type Route = { page: 'hub' } | { page: 'admin' } | { page: 'solo'; info: SoloInfo } | { page: 'game'; info: GameInfo }

export function routeFor(pathname: string, search = '', hostname?: string): Route {
  const p = pathname.replace(/\/+$/, '') || '/'
  const cangua = GAMES[0]
  if (p === HUB_PATH) return { page: 'hub' }
  if (p === ADMIN_PATH) return { page: 'admin' }
  // game đã gỡ khỏi sảnh (22/12): link cũ đưa về sảnh
  if (REMOVED_PATHS.includes(p)) return { page: 'hub' }
  if (p === CANGUA_PATH) return { page: 'game', info: cangua }
  if (p === '/') {
    // link mời cờ cá ngựa dạng /?room=… luôn vào phòng cờ
    if (isHubHost(hostname) && !new URLSearchParams(search).get('room')) return { page: 'hub' }
    return { page: 'game', info: cangua }
  }
  const solo = SOLO_GAMES.find((x) => x.path === p)
  if (solo) return { page: 'solo', info: solo }
  const g = GAMES.find((x) => x.path === (OLD_PATHS[p] ?? p))
  return g ? { page: 'game', info: g } : { page: 'game', info: cangua }
}

export function gameByPath(pathname: string): GameInfo | null {
  const r = routeFor(pathname)
  return r.page === 'game' ? r.info : null
}
