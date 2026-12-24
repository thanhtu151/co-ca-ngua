// Khung chọn nhân vật, dùng ở trang chủ từng game và trong phòng chờ
import { useState } from 'react'
import { HeadArt } from './Head'
import { CHARS, FACES, HATS, decode, encode, lookName, randomLook, type Look } from './look'
import './look.css'

const START: Look = { char: 0, hat: 0, face: 0 }

function Pick({ look, accent, on, label, onClick }: { look: Look; accent: string; on: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" className={'lk-pick' + (on ? ' on' : '')} aria-pressed={on} aria-label={label} title={label} onClick={onClick}>
      <svg viewBox="-46 -62 92 92" aria-hidden>
        <HeadArt look={look} accent={accent} />
      </svg>
    </button>
  )
}

export function LookPicker({ code, onPick, accent = '#E2483D', solo }: { code: number; onPick: (code: number) => void; accent?: string; /** Game một người: không có ghế để theo màu */ solo?: boolean }) {
  const [open, setOpen] = useState(false)
  const look = decode(code)
  const base = look ?? START
  const row = (title: string, names: string[], key: keyof Look) => (
    <div className="lk-row" role="group" aria-label={title}>
      <small>{title}</small>
      <div>
        {names.map((n, i) => {
          const next = { ...base, [key]: i }
          return <Pick key={n} look={next} accent={accent} label={n} on={!!look && look[key] === i} onClick={() => onPick(encode(next))} />
        })}
      </div>
    </div>
  )
  return (
    <div className="lk">
      <button type="button" className="lk-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="lk-now">
          {look ? (
            <svg viewBox="-46 -62 92 92" aria-hidden>
              <HeadArt look={look} accent={accent} mood="happy" />
            </svg>
          ) : (
            <i aria-hidden>?</i>
          )}
        </span>
        <span className="lk-text">
          <b>Nhân vật của bạn</b>
          <small>{look ? lookName(look) : 'Chưa chọn, đang theo màu ghế'}</small>
        </span>
        <span className="lk-more">{open ? 'Xong' : look ? 'Đổi' : 'Chọn'}</span>
      </button>
      {open && (
        <div className="lk-panel">
          {row('Nhân vật', CHARS, 'char')}
          {row('Đội đầu', HATS, 'hat')}
          {row('Đeo mặt', FACES, 'face')}
          <div className="lk-foot">
            <button type="button" className="btn sm" onClick={() => onPick(encode(randomLook()))}>
              🎲 Ngẫu nhiên
            </button>
            {look && !solo && (
              <button type="button" className="btn sm ghost" onClick={() => onPick(0)}>
                Theo màu ghế
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
