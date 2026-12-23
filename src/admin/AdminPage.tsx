import { ThemeButton } from '../ThemeButton'
import { useEffect, useState, type FormEvent } from 'react'
import { GAMES, HUB_PATH } from '../hub/games'
import { friendlyError, onlineEnabled } from '../net/store'
import { CLOUD_NAME, lock, unlock, watchLive, type LiveState } from './live'
import { NET, cloudGame, setFallback, setGameOff } from '../net/cloud'
import { whyDenied, type GameCount, type LiveRoom } from './stats'
import { PlaysCard } from './PlaysCard'
import { UsageCard } from './UsageCard'
import './admin.css'

/** Gói Firebase miễn phí (Spark) cho 100 kết nối cùng lúc mỗi project */
const FREE_CONNECTIONS = 100
const NONE: GameCount = { playing: 0, waiting: 0, watching: 0, rooms: 0 }
const people = (c: GameCount) => c.playing + c.waiting + c.watching

function ago(since: number, now: number) {
  const m = Math.max(0, Math.floor((now - since) / 60000))
  if (m < 1) return 'vừa mở'
  return m < 60 ? `${m} phút` : `${Math.floor(m / 60)} giờ ${m % 60} phút`
}

function statusOf(r: LiveRoom) {
  if (r.status === 'playing') return r.names.length ? 'Đang chơi' : 'Người chơi đã rời'
  return r.status === 'over' ? 'Vừa xong ván' : 'Phòng chờ'
}

export function AdminPage() {
  const [live, setLive] = useState<LiveState | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    document.title = 'Quản trị · Xóm Game'
    const t = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => (onlineEnabled ? watchLive(setLive) : undefined), [attempt])

  if (!onlineEnabled) return <div className="loading">Bản này chưa nối Firebase nên không có số liệu online.</div>
  if (live?.error && live.access !== 'open')
    return (
      <div className="loading">
        {live.error}
        <button className="btn" onClick={() => setAttempt((a) => a + 1)}>Thử lại</button>
      </div>
    )
  if (!live || live.access === 'checking') return <div className="loading">Đang tải…</div>
  if (live.access === 'locked') return <Login onDone={() => setAttempt((a) => a + 1)} />

  const { games, rooms, total } = live.summary
  const rows = GAMES.map((g) => ({ g, c: games.get(g.kind) || NONE }))
  const max = Math.max(1, ...rows.map((r) => people(r.c)))
  const info = (r: LiveRoom) => GAMES.find((g) => g.kind === r.kind)
  return (
    <main className="ad">
      <header className="ad-head">
        <div>
          <h1>Ai đang chơi</h1>
          <p className={live.connected ? 'ad-live' : 'ad-live off'} role="status">
            {live.connected ? 'Số liệu trực tiếp, tự cập nhật' : 'Mất kết nối, đang nối lại. Số bên dưới có thể đã cũ.'}
          </p>
        </div>
        <nav>
          <ThemeButton />
          <a className="btn sm" href={HUB_PATH}>Về sảnh</a>
          <button className="btn sm" onClick={() => lock().then(() => setAttempt((a) => a + 1), () => {})}>Khoá máy này</button>
        </nav>
      </header>

      <section className="ad-tiles" aria-label="Tổng quan">
        <Tile label="Đang chơi" value={total.playing} note={`${total.rooms} phòng có ván đang chạy`} testid="playing" />
        <Tile label="Phòng chờ" value={total.waiting} note="chưa bắt đầu hoặc vừa xong ván" testid="waiting" />
        <Tile label="Đang xem" value={total.watching} note="vào phòng nhưng không có ghế" testid="watching" />
      </section>

      <section className="ad-card">
        <h2>Theo từng game</h2>
        <div className="ad-scroll">
          <table className="ad-games">
            <thead>
              <tr><th>Game</th><th className="ad-barcol">Số người</th><th>Đang chơi</th><th>Phòng chờ</th><th>Đang xem</th></tr>
            </thead>
            <tbody>
              {rows.map(({ g, c }) => (
                <tr key={g.kind} data-kind={g.kind} className={people(c) ? '' : 'zero'}>
                  <th scope="row"><span aria-hidden>{g.emoji}</span> {g.name}</th>
                  <td className="ad-barcol">
                    <div className="ad-bar" title={`${g.name}: ${people(c)} người, ${c.rooms} phòng có ván đang chạy`}>
                      {people(c) > 0 && <i style={{ width: `${(people(c) / max) * 100}%` }} />}
                      <b>{people(c)}</b>
                    </div>
                  </td>
                  <td>{c.playing}</td><td>{c.waiting}</td><td>{c.watching}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <PlaysCard plays={live.plays} now={now} partial={live.projects.some((p) => p.name === CLOUD_NAME && p.locked)} />

      {live.fallback !== null && <UsageCard usage={live.usage} now={now} auto={live.auto} />}

      <section className="ad-card">
        <h2>Phòng đang có người</h2>
        {rooms.length ? (
          <div className="ad-scroll">
            <table className="ad-rooms">
              <thead><tr><th>Phòng</th><th>Game</th><th>Trạng thái</th><th>Người chơi</th><th>Đã mở</th></tr></thead>
              <tbody>
                {rooms.map((r) => (
                  <tr key={r.key}>
                    <th scope="row">{r.code}</th>
                    <td>{info(r)?.name || 'Game đã gỡ'}</td>
                    <td>{statusOf(r)}</td>
                    <td className="ad-names">
                      {[r.names.join(', '), r.bots ? `${r.bots} máy` : '', r.watching ? `${r.watching} người xem` : ''].filter(Boolean).join(' · ')}
                    </td>
                    <td>{ago(r.since, now)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">Chưa có ai trong phòng nào.</p>
        )}
      </section>

      <section className="ad-card">
        <h2>Mức dùng máy chủ</h2>
        {live.projects.map((p) => {
          if (p.name === CLOUD_NAME)
            return (
              <div key={p.name} className="ad-quota">
                <p>
                  <b>Cloudflare: </b>
                  {p.locked ? 'chưa mở được. Bấm “Khoá máy này” rồi nhập lại mật khẩu ADMIN_KEY đã đặt trên Cloudflare.' : <><b>{p.connections}</b> kết nối. Mức dùng và chi phí xem trong bảng điều khiển Cloudflare.</>}
                </p>
              </div>
            )
          const pct = Math.min(100, (p.connections / FREE_CONNECTIONS) * 100)
          return (
            <div key={p.name} className="ad-quota">
              <p>
                {live.projects.length > 1 && <b>{p.name === '[DEFAULT]' ? 'Firebase' : `Project riêng ${p.name.slice(2)}`}: </b>}
                {p.locked ? NET === 'cf' ? 'chưa mở khoá trên máy này nên thiếu các phòng ở đó. Bấm “Khoá máy này” rồi nhập lại mật khẩu.' : 'chưa đặt adminKey ở project này nên không xem được.' : <><b>{p.connections}</b> trên {FREE_CONNECTIONS} kết nối miễn phí{pct >= 80 ? '. ⚠️ Sắp đầy, người vào sau có thể không chơi được.' : ''}</>}
              </p>
              {!p.locked && <div className={pct >= 80 ? 'ad-meter hot' : 'ad-meter'}><i style={{ width: pct + '%' }} /></div>}
            </div>
          )
        })}
        {live.fallback !== null && <Fallback on={live.fallback} off={live.off} />}
        <p className="muted">Chỉ đếm người đã vào phòng online. Người mới mở trang chủ của game và người chơi một máy với bot không nằm trong các số này.</p>
      </section>
    </main>
  )
}

/** Công tắc khẩn: Cloudflare trục trặc thì cho phòng mới về Firebase, không cần deploy */
function Fallback({ on, off }: { on: boolean; off: string[] }) {
  const [asking, setAsking] = useState(false)
  const flip = () => {
    setFallback(!on)
    setAsking(false)
  }
  return (
    <div className="ad-quota" data-testid="fallback">
      <p role="status">
        <b>Phòng mới: </b>
        {on ? '⚠️ mọi game đang tạo phòng ở Firebase, tối đa 100 kết nối cùng lúc.' : 'tạo ở Cloudflare với các game đã chuyển.'}
      </p>
      {asking ? (
        <p>
          {on ? 'Cho các game đã chuyển tạo phòng ở Cloudflare trở lại?' : 'Cho mọi phòng mới về Firebase? Phòng đang chơi không bị ảnh hưởng.'}{' '}
          <button className="btn sm primary" onClick={flip}>Đồng ý</button> <button className="btn sm" onClick={() => setAsking(false)}>Thôi</button>
        </p>
      ) : (
        <button className="btn sm" onClick={() => setAsking(true)}>{on ? 'Dùng lại Cloudflare' : 'Đưa phòng mới về Firebase'}</button>
      )}
      <p className="ad-switch-title"><b>Hoặc tắt riêng từng game</b> <span className="muted">(bấm để đổi, chỉ áp dụng cho phòng mới)</span></p>
      <ul className="ad-switches">
        {GAMES.filter((g) => cloudGame(g.kind)).map((g) => {
          const here = !on && !off.includes(g.kind)
          return (
            <li key={g.kind}>
              <button role="switch" aria-checked={here} disabled={on} data-switch={g.kind} onClick={() => setGameOff(g.kind, here)}>
                <span><span aria-hidden>{g.emoji}</span> {g.name}</span>
                <b>{here ? 'Cloudflare' : 'Firebase'}</b>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Tile({ label, value, note, testid }: { label: string; value: number; note: string; testid: string }) {
  return (
    <div className="ad-tile" data-testid={testid}>
      <span>{label}</span>
      <b>{value}</b>
      <small>{note}</small>
    </div>
  )
}

function Login({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const password = pw.trim() // dán từ nơi khác hay dính khoảng trắng
    setBusy(true)
    setErr('')
    try {
      await unlock(password)
      onDone()
    } catch (x) {
      setErr(/permission|denied/i.test(String((x as Error)?.message)) ? whyDenied(password) : friendlyError(x))
      setBusy(false)
    }
  }
  return (
    <div className="home">
      <form className="home-card" onSubmit={submit}>
        <h1>Quản trị</h1>
        <p className="sub">Nhập mật khẩu để xem ai đang chơi. Máy này sẽ được nhớ.</p>
        <label className="field">
          <span>Mật khẩu quản trị</span>
          <input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
        </label>
        {err && <div className="error" role="alert">{err}</div>}
        <button className="btn primary big" disabled={busy || !pw.trim()}>{busy ? 'Đang kiểm tra…' : 'Mở trang quản trị'}</button>
      </form>
    </div>
  )
}
