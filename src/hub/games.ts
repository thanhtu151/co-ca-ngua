// Danh mục game trong sảnh: đường dẫn riêng cho từng game
import type { GameKind } from '../net/groom'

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
  { kind: 'oanquan', path: '/o-an-quan', name: 'Ô Ăn Quan', tagline: 'Rải quân, ăn quan, bàn 4 cạnh cho cả nhóm', players: '2–4 người', emoji: '🪨', color: '#2FA05A' },
  { kind: 'homot', path: '/ho-mot', name: 'Hô Một!', tagline: 'Bài đổi hệ Mai, Đào, Trúc, Sen. Còn một lá thì hô!', players: '2–4 người', emoji: '🧧', color: '#E2483D' },
  { kind: 'baucua', path: '/bau-cua', name: 'Bầu Cua Tết', tagline: 'Lắc bát, đặt xu ảo, săn con vật lì xì nhân đôi', players: '2–8 người', emoji: '🦀', color: '#D9342B' },
  { kind: 'masoi', path: '/ma-soi', name: 'Ma Sói Công Sở', tagline: 'Đêm xuống, ai là sói văn phòng? Bàn bạc rồi bỏ phiếu', players: '5–8 người', emoji: '🐺', color: '#3B3F8F' },
  { kind: 'vedoan', path: '/ve-doan', name: 'Vẽ Vời Đoán Ý', tagline: 'Một người vẽ, cả phòng đoán. Dân thiết kế vào đây', players: '2–8 người', emoji: '🎨', color: '#8A5CD1' },
]

export function gameByPath(pathname: string): GameInfo | null {
  const p = pathname.replace(/\/+$/, '') || '/'
  return GAMES.find((g) => g.path === p) || null
}
