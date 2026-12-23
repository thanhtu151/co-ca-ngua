// Trang chủ của một game: nhập tên, chơi ngay, tạo phòng hoặc vào phòng có sẵn
import { useState } from 'react'
import { Bunting } from '../App'
import type { GameKind } from '../net/groom'
import { onlineEnabled } from '../net/store'
import { QuickButton } from './MatchBox'
import { MusicButton } from '../MusicButton'
import { ThemeButton } from '../ThemeButton'
import type { GameInfo } from './games'
import { GameStrip } from './GameStrip'
import { KINDS } from './kinds'

export function GameHome(props: {
  info: GameInfo & { kind: GameKind }
  name: string
  setName: (n: string) => void
  err: string
  busy: boolean
  initialCode: string
  finding: boolean
  onQuick: () => void
  onCreate: () => void
  onJoin: (code: string) => void
}) {
  const [code, setCode] = useState(props.initialCode)
  const { info } = props
  return (
    <div className="home gh-home" style={{ ['--gc' as string]: info.color }}>
      <Bunting />
      {info.kind !== 'doannhac' && <MusicButton corner />}
      <ThemeButton corner />
      <div className="home-card">
        <div className="gh-hero" aria-hidden>
          <span>{info.emoji}</span>
        </div>
        <h1>{info.name}</h1>
        <p className="sub">{info.tagline}</p>
        <div className="gh-pill">{info.players}</div>
        <label className="field">
          <span>Tên của bạn</span>
          <input value={props.name} maxLength={18} placeholder="Nhập tên hiển thị" onChange={(e) => props.setName(e.target.value)} />
        </label>
        {onlineEnabled ? (
          <>
            <QuickButton finding={props.finding} disabled={props.busy || !props.name.trim()} onClick={props.onQuick} />
            <button className="btn big" disabled={props.busy || !props.name.trim()} onClick={props.onCreate}>
              {props.busy && !props.finding ? 'Đang tạo phòng…' : 'Tạo phòng mới'}
            </button>
            <div className="join-row">
              <input value={code} maxLength={8} placeholder="Mã phòng" onChange={(e) => setCode(e.target.value.toUpperCase())} />
              <button className="btn" disabled={!props.name.trim()} onClick={() => props.onJoin(code)}>
                Vào phòng
              </button>
            </div>
          </>
        ) : (
          <div className="note">Chế độ trực tuyến chưa được cấu hình.</div>
        )}
        {props.err && <div className="error">{props.err}</div>}
        <details className="rules">
          <summary>Luật chơi</summary>
          {KINDS[info.kind].rules}
        </details>
        <GameStrip current={info.kind} />
      </div>
    </div>
  )
}
