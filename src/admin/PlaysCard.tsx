import { useState } from 'react'
import { GAMES } from '../hub/games'
import { dayOf, dayStart } from '../net/day'
import { firstDay, rankPlays, type Plays } from './plays'

const PERIODS = [
  { days: 1, label: 'Hôm nay' },
  { days: 7, label: '7 ngày' },
  { days: 0, label: 'Tất cả' },
]

/** Game nào được chơi nhiều nhất */
export function PlaysCard({ plays, now, partial }: { plays: Plays; now: number; partial: boolean }) {
  const [days, setDays] = useState(0)
  const ranked = rankPlays(plays, GAMES.map((g) => g.kind), days, dayOf(now))
  const played = ranked.filter((r) => r.n > 0)
  const total = played.reduce((s, r) => s + r.n, 0)
  const since = firstDay(plays)
  const game = (kind: string) => GAMES.find((g) => g.kind === kind)!
  return (
    <section className="ad-card">
      <div className="ad-plays-head">
        <h2>Game được chơi nhiều nhất</h2>
        <div className="ad-periods" role="group" aria-label="Khoảng thời gian">
          {PERIODS.map((p) => (
            <button key={p.days} aria-pressed={days === p.days} onClick={() => setDays(p.days)}>{p.label}</button>
          ))}
        </div>
      </div>
      {played.length ? (
        <ol className="ad-plays">
          {played.map(({ kind, n }) => (
            <li key={kind} data-plays={kind} title={`${game(kind).name}: ${n} ván, ${Math.round((n / total) * 100)}% tổng số ván`}>
              <span className="ad-plays-name"><span aria-hidden>{game(kind).emoji}</span> {game(kind).name}</span>
              <span className="ad-plays-bar"><i style={{ width: `${(n / played[0].n) * 100}%` }} /></span>
              <b>{n.toLocaleString('vi-VN')} ván</b>
            </li>
          ))}
        </ol>
      ) : (
        <p>Chưa có ván nào{days === 1 ? ' hôm nay' : ''}.</p>
      )}
      {played.length > 0 && played.length < ranked.length && (
        <p className="muted">Chưa ai chơi: {ranked.filter((r) => !r.n).map((r) => game(r.kind).name).join(', ')}.</p>
      )}
      <p className="muted">
        Mỗi lần bấm bắt đầu trong phòng online tính là một ván.
        {since !== null && ` Đếm từ ngày ${new Date(dayStart(since)).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}.`}
        {partial && ' ⚠️ Chưa gồm các game chạy trên Cloudflare vì trang này chưa mở được số liệu ở đó.'}
      </p>
    </section>
  )
}
