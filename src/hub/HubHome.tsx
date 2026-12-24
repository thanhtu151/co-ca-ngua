import { useEffect } from 'react'
import { Bunting } from '../App'
import { MusicButton } from '../MusicButton'
import { ThemeButton } from '../ThemeButton'
import { GAMES, SOLO_GAMES, gameHref } from './games'
import './hub.css'

/** Trang sảnh: chọn game, mỗi game một link riêng */
export function HubHome() {
  useEffect(() => {
    document.title = 'Xóm Game: chơi cùng cả phòng'
  }, [])
  return (
    <div className="home gh-hub">
      <Bunting />
      <MusicButton corner />
      <ThemeButton corner />
      <header className="gh-hub-head">
        <div className="gh-hub-emojis" aria-hidden>
          {GAMES.map((g, i) => (
            <span key={g.kind} style={{ animationDelay: `${i * 0.25}s` }}>{g.emoji}</span>
          ))}
        </div>
        <h1>Xóm Game</h1>
        <p className="sub">Rủ cả phòng vào chơi chung. Tạo phòng, gửi link, vậy là xong.</p>
      </header>
      <div className="gh-hub-grid">
        {[...GAMES, ...SOLO_GAMES].map((g) => (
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
