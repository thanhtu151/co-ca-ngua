import { useState } from 'react'
import { GAMES } from '../hub/games'
import type { CloudAdmin } from '../net/cloud'
import { gbSeconds, monthlyCost, type HourUse } from '../net/usage'

const HOUR = 3600_000
const usd = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' USD'
const num = (n: number) => Math.round(n).toLocaleString('vi-VN')
/** số nhỏ thì giữ hai chữ số có nghĩa, kẻo làm tròn thành 0 */
const small = (n: number) => (n < 10 ? n.toLocaleString('vi-VN', { maximumSignificantDigits: 2 }) : num(n))
const label = (hour: number) => {
  const h = (hour + 7) % 24
  return `${h}–${h + 1} giờ`
}

/** Mức dùng Cloudflare 24 giờ gần nhất, theo giờ và theo game, kèm chi phí ước tính */
export function UsageCard({ usage, now, auto }: { usage: HourUse[]; now: number; auto: CloudAdmin['auto'] }) {
  const [kind, setKind] = useState('')
  const last = Math.floor(now / HOUR)
  const recent = usage.filter((u) => u.hour > last - 24)
  const rows = recent.filter((u) => u.kind === kind).sort((a, b) => a.hour - b.hour)
  const max = Math.max(1, ...rows.map((r) => r.msgs))
  const busiest = rows.find((r) => r.msgs === max)
  // tính từ giờ đầu tiên có số liệu, để mới đo vài giờ thì không bị chia cho cả ngày
  const first = Math.min(...recent.map((u) => u.hour))
  const hours = recent.length ? Math.max(1, now / HOUR - first) : 0
  const cost = monthlyCost(rows.reduce((s, r) => s + r.msgs, 0), hours)
  const kinds = GAMES.filter((g) => recent.some((u) => u.kind === g.kind))
  return (
    <section className="ad-card" data-testid="usage">
      <div className="ad-plays-head">
        <h2>Mức dùng Cloudflare theo giờ</h2>
        <select className="ad-usage-pick" aria-label="Chọn game" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">Mọi game</option>
          {kinds.map((g) => <option key={g.kind} value={g.kind}>{g.name}</option>)}
        </select>
      </div>
      {rows.length ? (
        <>
          <p className="ad-usage-sum">
            Nếu cả tháng đều như {num(hours)} giờ này: <b>{usd(cost.full)}</b>{kind ? ' cho riêng game này' : ''}, chưa trừ phần có sẵn trong gói.
            {!kind && <> Trừ rồi thì trả thêm <b>{usd(cost.over)}</b> ngoài 5 USD tiền gói.</>}
          </p>
          <div className="ad-scroll">
            <table className="ad-usage">
              <thead><tr><th>Giờ</th><th className="ad-barcol">Tin mỗi phút</th><th>Lúc bận nhất</th><th>Đông nhất</th><th>GB-giây</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.hour} className={r === busiest ? 'top' : ''} data-hour={r.hour}>
                    <th scope="row">{label(r.hour)}</th>
                    <td className="ad-barcol">
                      <div className="ad-bar"><i style={{ width: `${(r.msgs / max) * 100}%` }} /><b>{num(r.msgs / 60)}</b></div>
                    </td>
                    <td>{num(r.top / 5)}</td>
                    <td>{r.peak} người</td>
                    <td>{small(gbSeconds(r.msgs))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p>Chưa có số liệu. Các phòng báo 5 phút một lần.</p>
      )}
      {auto && auto.usd > 0 && (
        <p data-testid="auto">
          <b>Tự tắt {GAMES.find((g) => g.kind === auto.kind)?.name || auto.kind}</b> khi hoá đơn ước tính chạm {usd(auto.usd)}. Kỳ này đang là {usd(auto.bill)}, gồm 5 USD tiền gói.
          {auto.log && <><br />Lần tắt gần nhất: {auto.log}</>}
        </p>
      )}
      <p className="muted">
        Giờ Việt Nam, hàng tô vàng là giờ bận nhất. “Lúc bận nhất” là số tin mỗi phút của 5 phút cao điểm. GB-giây và chi phí suy từ số tin, chỉnh theo hoá đơn Cloudflare ngày 23/12; số tính tiền thật xem trong bảng điều khiển Cloudflare.
      </p>
    </section>
  )
}
