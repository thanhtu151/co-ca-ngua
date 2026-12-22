import type { MatchView } from '../net/useMatch'
import './hub.css'

/** Nút ghép ngẫu nhiên ở trang chủ từng game */
export function QuickButton({ finding, disabled, onClick }: { finding: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button className="btn primary big gh-quick" disabled={disabled} onClick={onClick}>
      {finding ? 'Đang tìm người chơi…' : 'Chơi ngay'}
      <small>Ghép ngẫu nhiên với người đang chờ</small>
    </button>
  )
}

/** Đồng hồ của phòng ghép ngẫu nhiên: sắp bắt đầu, đang tìm người, hoặc sắp về phòng chờ */
export function MatchBox(p: {
  view: MatchView
  status: 'lobby' | 'over'
  min: number
  seated: boolean
  onStart?: () => void
  onRematch?: () => void
}) {
  const { humans, left, withBots, hold } = p.view
  if (p.status === 'over')
    return (
      <div className="gh-match" role="status">
        {left !== null && <p>Về phòng chờ sau {left} giây để chơi tiếp với nhóm này.</p>}
        <button className="btn primary" onClick={p.onRematch}>
          Tìm trận khác
        </button>
      </div>
    )
  return (
    <div className="gh-match" role="status">
      <b>{humans >= p.min ? `Đã ghép được ${humans} người` : humans > 1 ? `Đã có ${humans} người, đang tìm thêm…` : 'Đang tìm người chơi cùng…'}</b>
      <p>
        {left === null
          ? 'Có người vào là phòng tự đếm giờ bắt đầu.'
          : withBots
            ? `Sau ${left} giây chưa đủ người thì máy vào chơi cùng.`
            : `Tự bắt đầu sau ${left} giây.`}
      </p>
      {p.seated && (
        <div className="gh-match-act">
          <button className="btn primary" onClick={p.onStart}>
            {withBots ? 'Chơi với máy luôn' : 'Bắt đầu luôn'}
          </button>
          {humans === 1 && left !== null && (
            <button className="btn ghost" onClick={hold}>
              Chờ người thật
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** Công tắc ở phòng rủ bạn: mặc định tắt, chỉ chủ phòng bật được */
export function OpenDoor({ on, host, onChange }: { on: boolean; host: boolean; onChange: (on: boolean) => void }) {
  if (!host) return on ? <p className="muted center">Chủ phòng đang cho người lạ vào ghế trống.</p> : null
  return (
    <label className="gh-door">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <b>Cho người lạ vào</b>
        <small>{on ? 'Ai bấm Chơi ngay cũng có thể vào ghế trống.' : 'Đang tắt: chỉ người có link hoặc mã phòng mới vào được.'}</small>
      </span>
    </label>
  )
}
