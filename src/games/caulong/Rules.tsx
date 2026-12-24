// Luật chơi "Cầu Lông": bốn ý có hình để đọc trong vài giây, phần còn lại nằm trong mục xem thêm
import type { ReactNode } from 'react'
import type { Guide } from '../../hub/Rules'

/** Sân nhìn từ trên xuống, mình ở nửa dưới */
const court = (extra: ReactNode) => (
  <svg viewBox="0 0 48 64" aria-hidden="true">
    <rect x="2" y="2" width="44" height="60" rx="4" fill="#3f9c68" stroke="#3a2412" strokeWidth="2.5" />
    <path d="M8 6h32v52H8zM8 23h32M8 41h32M24 6v17M24 41v17" fill="none" stroke="#fff" strokeWidth="1.5" />
    {extra}
    <path d="M4 32h40" stroke="#3a2412" strokeWidth="3" />
  </svg>
)
const ME = { fill: '#e2483d', stroke: '#3a2412', strokeWidth: 2 }
const CARDS: Guide['cards'] = [
  [
    court(
      <>
        <path d="M8 6h16v17H8z" fill="#ffe45c" />
        <path d="M31 45L18 18" stroke="#3a2412" strokeWidth="2.5" strokeDasharray="4 3" />
        <path d="M15 12l8 5-7 4z" fill="#3a2412" />
        <circle cx="32" cy="49" r="5" {...ME} />
      </>,
    ),
    'Giao chéo', 'Giao cầu vào ô vàng ở phía chéo bên kia lưới.',
  ],
  [
    court(
      <>
        <path d="M8 6h32v24H8z" fill="#ffe45c" fillOpacity=".55" />
        <circle cx="30" cy="16" r="5" fill="#fff" stroke="#3a2412" strokeWidth="2" />
        <circle cx="20" cy="49" r="5" {...ME} />
      </>,
    ),
    'Ghi điểm', 'Cầu rơi trong sân bên kia là được điểm, chạm vạch vẫn tính.',
  ],
  [
    <svg key="hit" viewBox="0 0 48 64" aria-hidden="true">
      <circle cx="24" cy="32" r="21" fill="none" stroke="#e2483d" strokeWidth="3" />
      <circle cx="24" cy="32" r="15" fill="#ffe45c" stroke="#3a2412" strokeWidth="2.5" />
      <text x="24" y="36" textAnchor="middle" fontSize="9" fontWeight="800" fill="#3a2412">Đánh</text>
    </svg>,
    'Canh nhịp', 'Báo sáng thì đánh. Giữ hướng ngang để chọn góc.',
  ],
  [
    <svg key="cup" viewBox="0 0 48 64" aria-hidden="true">
      <path d="M13 16H5c0 9 4 13 10 14M35 16h8c0 9-4 13-10 14" fill="none" stroke="#c9852a" strokeWidth="3.5" />
      <path d="M12 11h24v13c0 9-5 14-12 14s-12-5-12-14zM21 38h6v7h-6zM14 45h20v7H14z" fill="#ffb02e" stroke="#3a2412" strokeWidth="2.5" strokeLinejoin="round" />
    </svg>,
    'Thắng trận', 'Chạm mốc điểm trước và hơn đối thủ 2 điểm.',
  ],
]

export const CAULONG_GUIDE: Guide = {
  cards: CARDS,
  more: [
    {
      head: 'Cách chơi',
      items: [
        ['Mũi tên hoặc W A S D để chạy, phím cách đánh mạnh, C đánh nhẹ, X nhảy.', 'Cần chạy bên trái, nút đánh bên phải. Vuốt ngang trên nút đánh cũng chọn được góc.'],
        'Nút 🏃 bật tắt tự chạy. Đang tự chạy mà bấm tiến hoặc lùi thì bạn tự lái quả đó.',
        'Nhảy rồi đánh mạnh là đập cầu. Đánh nhẹ là bỏ nhỏ sát lưới.',
        'Đánh đúng nhịp 4 lần thì cú đập kế tiếp là đập lửa.',
      ],
    },
    {
      head: 'Giao cầu',
      items: [
        'Ghi điểm thì được giao. Điểm chẵn đứng ô phải, điểm lẻ đứng ô trái.',
        'Đánh đôi: đội đang giao mà ghi điểm thì hai người đổi ô. Chỉ người đứng ô chéo được đỡ cú giao.',
        'Sân đơn không tính hai dải biên.',
      ],
    },
    {
      head: 'Phòng đông người',
      items: [
        'Đội thắng ở lại, đội thua nhường sân. Thắng đủ 3 trận là Vua sân.',
        'Lúc chờ thì cổ vũ để đội mình thêm lực, hoặc ném cà chua, tặng hoa.',
        'Giằng co mãi thì ai tới 7, 15 hoặc 30 trước là thắng (mốc 5, 11, 21).',
        'Có người mở trang bản cũ thì cả phòng chơi luật cũ tới khi người đó tải lại trang.',
      ],
    },
  ],
}
