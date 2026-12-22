import { Bunting } from '../App'
import { GAMES, gameHref } from './games'
import './hub.css'

/** Trang sảnh: chọn game, mỗi game một link riêng */
export function HubHome() {
  return (
    <div className="home gh-hub">
      <Bunting />
      <header className="gh-hub-head">
        <div className="gh-hub-emojis" aria-hidden>
          {GAMES.map((g, i) => (
            <span key={g.kind} style={{ animationDelay: `${i * 0.25}s` }}>{g.emoji}</span>
          ))}
        </div>
        <h1>Sảnh Trò Chơi</h1>
        <p className="sub">Rủ cả phòng vào chơi chung. Tạo phòng, gửi link, vậy là xong.</p>
      </header>
      <div className="gh-hub-grid">
        {GAMES.map((g) => (
          <a key={g.kind} className="gh-hub-card" href={gameHref(g)} style={{ ['--gc' as string]: g.color }}>
            <span className="gh-hub-icon" aria-hidden>{g.emoji}</span>
            <span className="gh-hub-text">
              <b>{g.name}</b>
              <span>{g.tagline}</span>
              <small>{g.players}</small>
            </span>
            <span className="gh-hub-go" aria-hidden>Chơi</span>
          </a>
        ))}
      </div>
    </div>
  )
}
