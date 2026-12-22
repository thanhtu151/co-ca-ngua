import { GAMES, HUB_PATH, gameHref, isHubHost, type GameInfo } from './games'
import './hub.css'

/** Dải chuyển nhanh sang các game khác trong sảnh */
export function GameStrip({ current }: { current: GameInfo['kind'] }) {
  return (
    <nav className="gh-strip" aria-label="Xóm Game">
      <div className="gh-strip-title">
        <a href={isHubHost() ? '/' : HUB_PATH}>🏡 Xóm Game · xem tất cả game</a>
      </div>
      <div className="gh-strip-row">
        {GAMES.filter((g) => g.kind !== current).map((g) => (
          <a key={g.kind} href={gameHref(g)} className="gh-chip" style={{ ['--gc' as string]: g.color }}>
            <span className="gh-chip-emoji">{g.emoji}</span>
            <span>
              <b>{g.name}</b>
              <small>{g.players}</small>
            </span>
          </a>
        ))}
      </div>
    </nav>
  )
}
