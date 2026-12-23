// Luật chơi "Cầu Lông": bốn ý có hình để đọc trong vài giây, phần còn lại nằm trong mục xem thêm
import type { ReactNode } from 'react'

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
const CARDS: [ReactNode, string, string][] = [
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

export function CauLongRules() {
  return (
    <div className="cl-rules">
      <ol>
        {CARDS.map(([pic, head, text]) => (
          <li key={head}>
            {pic}
            <p>
              <b>{head}</b> {text}
            </p>
          </li>
        ))}
      </ol>
      <details>
        <summary>Xem thêm</summary>
        <h4>Cách chơi</h4>
        <ul>
          <li>Máy tính: mũi tên hoặc W A S D để chạy, phím cách đánh mạnh, C đánh nhẹ, X nhảy.</li>
          <li>Điện thoại: cần chạy bên trái, nút đánh bên phải. Vuốt ngang trên nút đánh cũng chọn được góc.</li>
          <li>Nút 🏃 (phím R) bật tắt tự chạy. Đang tự chạy mà bấm tiến hoặc lùi thì bạn tự lái quả đó.</li>
          <li>Nhảy rồi đánh mạnh là đập cầu. Đánh nhẹ là bỏ nhỏ sát lưới.</li>
          <li>Đánh đúng nhịp 4 lần thì đầy lực, cú đập kế tiếp là đập lửa.</li>
        </ul>
        <h4>Giao cầu</h4>
        <ul>
          <li>Ai ghi điểm thì đội đó giao. Điểm chẵn đứng ô phải, điểm lẻ đứng ô trái.</li>
          <li>Đánh đôi: đội đang giao mà ghi điểm thì hai người đổi ô, người cũ giao tiếp. Chỉ người đứng ô chéo được đỡ cú giao.</li>
          <li>Sân đơn hẹp hơn sân đôi, không tính hai dải biên.</li>
        </ul>
        <h4>Phòng đông người</h4>
        <ul>
          <li>Phòng tới 8 người. Đội thắng ở lại, đội thua nhường sân, thắng đủ 3 trận là Vua sân.</li>
          <li>Lúc chờ sân thì cổ vũ cho một đội để đội đó thêm lực, hoặc ném cà chua, tặng hoa.</li>
          <li>Điểm giằng co mãi thì ai tới 7, 15 hoặc 30 trước là thắng (mốc 5, 11, 21).</li>
          <li>Có người mở trang bản cũ thì cả phòng chơi luật cũ tới khi người đó tải lại trang.</li>
        </ul>
      </details>
    </div>
  )
}
