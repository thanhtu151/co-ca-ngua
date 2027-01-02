// Bánh Mì Đầu Hẻm: một ngày = đi chợ → bán hàng → sổ tối. Lưu trên máy người chơi.
import { useCallback, useEffect, useState } from 'react'
import { MusicButton } from '../../MusicButton'
import { ThemeButton } from '../../ThemeButton'
import { GameStrip } from '../../hub/GameStrip'
import { Rules, type Guide } from '../../hub/Rules'
import { LookPicker } from '../../look/LookPicker'
import { decode, encode, loadLook, saveLook } from '../../look/look'
import { setMusicPlace } from '../../music'
import { getItem, setItem } from '../../storage'
import { Awning, Person, Street } from './art'
import { closeDay, newShop, planDay, readShop, startShift, type Report, type Shift, type Shop, type Stock } from './engine'
import { Market } from './Market'
import { Night } from './Night'
import { Stall } from './Stall'
import './banhmi.css'

const KEY = 'ccn_banhmi'
const DEFAULT_LOOK = encode({ char: 10, hat: 1, face: 0 })

const GUIDE: Guide = {
  cards: [
    ['🧺', 'Đi chợ', 'Đọc tin sáng, mua vừa đủ. Bánh ế tối phải bỏ.'],
    ['🔥', 'Nướng', 'Chạm giỏ bánh để nướng, vàng giòn thì lấy ra, để lâu là cháy.'],
    ['🥖', 'Kẹp theo phiếu', 'Chạm từng món cho đúng phiếu, rồi chạm vào khách để đưa.'],
    ['💵', 'Thối tiền', 'Đếm cho đúng. Thiếu thì khách nhắc, dư thì có khi mất luôn.'],
  ],
  more: [
    {
      items: [
        'Chưa có bánh trên thớt, chạm vào khách để hỏi thăm, khách chịu chờ thêm.',
        'Khách quen ghé vài lần sẽ gọi "như mọi bữa", bạn phải nhớ món của họ. Chạm vào để hỏi lại.',
        'Khách chuyển khoản có khi bấm thiếu, nhìn số trước khi nhận.',
        'Hết hàng thì quán tự chạy mua thêm, giá gấp đôi.',
        'Tối đến dùng tiền lời sắm đồ cho xe bánh mì.',
      ],
    },
  ],
  foot: 'Tiền trong game là tiền ảo. Quán lưu trên máy này, xoá dữ liệu trình duyệt là mất.',
}

type Screen = { at: 'home' } | { at: 'market' } | { at: 'stall'; shift: Shift } | { at: 'night'; report: Report }

export function BanhMi() {
  const [shop, setShop] = useState<Shop>(() => readShop(getItem(KEY)) ?? newShop(1 + Math.floor(Math.random() * 1e9)))
  const [screen, setScreen] = useState<Screen>({ at: 'home' })
  const [code, setCode] = useState(() => loadLook() || DEFAULT_LOOK)
  const [reset, setReset] = useState(false)
  const look = decode(code)!

  useEffect(() => {
    document.title = 'Bánh Mì Đầu Hẻm · Xóm Game'
  }, [])
  useEffect(() => {
    setMusicPlace(screen.at === 'stall' ? 'soft' : 'lobby')
    window.scrollTo(0, 0)
  }, [screen.at])

  const save = (s: Shop) => {
    setShop(s)
    setItem(KEY, JSON.stringify(s))
  }
  const finish = useCallback((shift: Shift) => {
    const report = closeDay(shift)
    setShop(report.shop)
    setItem(KEY, JSON.stringify(report.shop))
    setScreen({ at: 'night', report })
  }, [])

  if (screen.at === 'market')
    return <Market shop={shop} look={look} onShop={save} onBack={() => setScreen({ at: 'home' })} onOpen={(buy: Stock) => setScreen({ at: 'stall', shift: startShift(shop, planDay(shop), buy) })} />
  if (screen.at === 'stall') return <Stall shift={screen.shift} onEnd={finish} onQuit={() => setScreen({ at: 'home' })} />
  if (screen.at === 'night') return <Night report={screen.report} shop={shop} look={look} onShop={save} onNext={() => setScreen({ at: 'market' })} onHome={() => setScreen({ at: 'home' })} />

  const fresh = shop.day === 1 && !shop.served
  return (
    <div className="home bm-home">
      <MusicButton corner />
      <ThemeButton corner />
      <div className="home-card bm-card">
        <div className="bm-cover">
          <Street />
          <Awning name={shop.name} />
          <div className="bm-owner">
            <Person look={look} shirt="#e9e2d2" apron="#c8742b" mood="happy" />
          </div>
          <div className="bm-ledge" />
        </div>
        <h1>Bánh Mì Đầu Hẻm</h1>
        <p className="sub">Một xe bánh mì, một con hẻm, và cả xóm đang đói.</p>
        <label className="bm-name">
          <span>Tên quán</span>
          <input value={shop.name} maxLength={16} onChange={(e) => save({ ...shop, name: e.target.value })} onBlur={() => !shop.name.trim() && save({ ...shop, name: 'Đầu Hẻm' })} />
        </label>
        <LookPicker
          solo
          code={code}
          accent="#c8742b"
          onPick={(c) => {
            saveLook(c)
            setCode(c || DEFAULT_LOOK)
          }}
        />
        <button type="button" className="btn primary big" onClick={() => setScreen({ at: 'market' })}>
          {fresh ? 'Mở quán' : `Bán tiếp ngày ${shop.day}`}
        </button>
        {!fresh && (
          <p className="bm-sofar">
            <b>{shop.money}k</b> vốn · <b>{shop.served}</b> khách đã ghé · <b>{shop.stars}</b> sao
          </p>
        )}
        <details className="rules" open={fresh}>
          <summary>Cách chơi</summary>
          <Rules guide={GUIDE} />
        </details>
        {!fresh &&
          (reset ? (
            <div className="bm-reset">
              <span>Xoá quán này, làm lại từ ngày 1?</span>
              <button type="button" className="btn sm" onClick={() => setReset(false)}>Giữ quán</button>
              <button
                type="button"
                className="btn sm primary"
                onClick={() => {
                  save(newShop(1 + Math.floor(Math.random() * 1e9)))
                  setReset(false)
                }}
              >
                Xoá
              </button>
            </div>
          ) : (
            <button type="button" className="linklike" onClick={() => setReset(true)}>Làm lại từ đầu</button>
          ))}
      </div>
      <GameStrip current="banhmi" />
    </div>
  )
}
