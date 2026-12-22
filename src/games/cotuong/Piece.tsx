// Quân cờ: đĩa gỗ, chữ Hán hoặc hình vẽ, kèm tên tiếng Việt nhỏ ở vành dưới
import { memo } from 'react'
import { GLYPHS } from './glyphs'
import { PIECE_NAMES, kindOf, sideOf } from './rules'

export type Look = 'han' | 'hinh'
const HAN = ['', ...'帥仕相傌俥炮兵', '', ...'將士象馬車砲卒']

/** Hình vẽ một màu, nằm giữa gốc toạ độ, rộng khoảng 60 */
const ICONS = [
  null,
  // Tướng: mũ miện
  <g key="1">
    <path d="M-29 14 L-33 -15 L-15 -3 L0 -27 L15 -3 L33 -15 L29 14 Z" />
    <rect x="-29" y="18" width="58" height="9" rx="4" />
    <circle cx="-33" cy="-19" r="5" /><circle cx="0" cy="-31" r="5.5" /><circle cx="33" cy="-19" r="5" />
  </g>,
  // Sĩ: quạt giấy
  <g key="2">
    <path fillRule="evenodd" d="M0 28 L-36 -6 A46 46 0 0 1 36 -6 Z M-13 7 A19 19 0 0 1 13 7 L20 0 A29 29 0 0 0 -20 0 Z" />
    <path className="ct-ic-cut" d="M0 26 L-19 -19 M0 26 L0 -26 M0 26 L19 -19" />
    <circle cx="0" cy="27" r="4.5" />
  </g>,
  // Tượng: đầu voi
  <g key="3">
    <ellipse cx="-25" cy="-6" rx="15" ry="20" /><ellipse cx="25" cy="-6" rx="15" ry="20" />
    <path d="M-18 -16 Q0 -34 18 -16 Q22 2 9 10 Q8 24 17 24 Q20 24 20 20 L26 21 Q26 32 14 31 Q-3 30 -6 10 Q-22 2 -18 -16 Z" />
    <path className="ct-ic-cut" d="M-17 -20 Q-22 -4 -11 7 M17 -20 Q22 -4 12 6" />
    <circle className="ct-ic-eye" cx="-8" cy="-9" r="3" /><circle className="ct-ic-eye" cx="8" cy="-9" r="3" />
  </g>,
  // Mã: đầu ngựa
  <g key="4">
    <path d="M-20 30 Q-22 8 -8 -4 Q-14 0 -24 4 Q-33 7 -34 -2 Q-34 -7 -26 -13 L-12 -25 L-9 -35 L-1 -28 Q26 -25 27 4 Q27 18 23 30 Z" />
    <circle className="ct-ic-eye" cx="-9" cy="-14" r="3" />
    <path className="ct-ic-cut" d="M8 -20 Q20 -10 19 8 Q19 18 16 26" />
  </g>,
  // Xe: bánh xe
  <g key="5">
    <path fillRule="evenodd" d="M0 -31 A31 31 0 1 1 -.01 -31 Z M0 -22 A22 22 0 1 0 .01 -22 Z" />
    <path className="ct-ic-line" d="M0 -26 V26 M-26 0 H26 M-18 -18 L18 18 M18 -18 L-18 18" />
    <circle cx="0" cy="0" r="8.5" /><circle className="ct-ic-eye" cx="0" cy="0" r="3" />
  </g>,
  // Pháo: khẩu thần công
  <g key="6">
    <path d="M-31 9 Q-36 -4 -24 -10 L23 -29 L33 -9 L-12 14 Q-24 19 -31 9 Z" />
    <circle cx="-34" cy="7" r="5" />
    <circle cx="-3" cy="15" r="15" /><circle className="ct-ic-eye" cx="-3" cy="15" r="8.5" /><circle cx="-3" cy="15" r="3.5" />
  </g>,
  // Tốt: lính đội nón lá
  <g key="7">
    <path d="M0 -31 Q15 -20 35 -3 Q0 7 -35 -3 Q-15 -20 0 -31 Z" />
    <path d="M-15 5 Q0 9 15 5 Q15 21 0 21 Q-15 21 -15 5 Z" />
    <path d="M-23 31 Q-21 22 -11 21 Q0 28 11 21 Q21 22 23 31 Z" />
    <circle className="ct-ic-eye" cx="-6" cy="12" r="2.4" /><circle className="ct-ic-eye" cx="6" cy="12" r="2.4" />
  </g>,
]

/** Vẽ quanh gốc toạ độ, bán kính 27 */
export const Piece = memo(function Piece({ p, look }: { p: number; look: Look }) {
  const k = kindOf(p)
  return (
    <g className={'ct-piece ' + (sideOf(p) ? 'ct-black' : 'ct-red')}>
      <ellipse className="ct-pc-shadow" cx="1.5" cy="6" rx="27" ry="26" />
      <circle className="ct-pc-edge" cy="2.6" r="27" />
      <circle className="ct-pc-face" r="27" />
      <circle className="ct-pc-ring" r="23" />
      {look === 'han' ? <path className="ct-pc-ink" d={GLYPHS[HAN[p]]} transform="translate(0 -3.5) scale(.33)" /> : <g className="ct-pc-ink" transform="translate(0 -4) scale(.44)">{ICONS[k]}</g>}
      <rect className="ct-pc-tag" x="-16.5" y="13.2" width="33" height="12.4" rx="6.2" />
      <text className="ct-pc-name" y="22.8">{PIECE_NAMES[k]}</text>
    </g>
  )
})
