// Buổi tối: sổ lời lỗ, chuyện khách quen, sắm đồ
import { useState } from 'react'
import type { Look } from '../../look/look'
import { sfx } from '../../sound'
import { Person } from './art'
import { MISSIONS, REGULARS, STORY_AT, UPS, UP_LIST, type RegId } from './data'
import { buyUp, has, type Report, type Shop } from './engine'

const who = (id: RegId) => REGULARS.find((r) => r.id === id)!
const PRAISE = ['Hôm nay chưa bán được gì.', 'Còn vụng, mai khá hơn.', 'Bán được, khách bắt đầu nhớ mặt.', 'Cả hẻm khen!']

export function Night({ report: r, shop, look, onShop, onNext, onHome }: { report: Report; shop: Shop; look: Look; onShop: (s: Shop) => void; onNext: () => void; onHome: () => void }) {
  const [told, setTold] = useState('')
  const t = r.tally
  const rows: [string, number][] = [
    ['Tiền bán bánh', t.sales],
    ['Khách bo', t.tips],
    ...r.paid.map((p): [string, number] => [`${who(p.who).name} trả sổ`, p.amount]),
    ...r.gifts.map((g): [string, number] => [g.text, g.money]),
    ['Thưởng việc trong ngày', r.bonus],
    ['Tiền chợ, than, gia vị', -r.goods],
    ['Chạy mua thêm', -t.extra],
    ['Phạt, thối dư', -t.lost],
  ]
  const day = shop.day - 1
  const share = async () => {
    const text = `Bánh mì ${shop.name} ngày ${day}: ${t.served} khách, lời ${r.profit}k, ${r.stars}/3 sao. Qua mở quán chung hẻm nè!`
    const url = location.origin + location.pathname
    try {
      if (navigator.share) await navigator.share({ text, url })
      else {
        await navigator.clipboard.writeText(`${text} ${url}`)
        setTold('Đã chép, dán gửi bạn bè nha')
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setTold('Máy không cho chép, bạn gửi link trang này nha')
    }
  }
  return (
    <div className="bm-page bm-night">
      <header className="bm-top">
        <button type="button" className="btn sm" onClick={onHome}>Về nhà</button>
        <h2>Tối ngày {day}</h2>
        <span className="bm-purse">{shop.money}k</span>
      </header>
      <div className="bm-cols">
        <div className="bm-col">
          <section className="bm-box bm-result">
            <div className="bm-stars" aria-label={`${r.stars} trên 3 sao`}>
              {[1, 2, 3].map((n) => <span key={n} className={n <= r.stars ? 'on' : ''}>★</span>)}
            </div>
            <p>{PRAISE[r.stars]}</p>
            <strong className={r.profit < 0 ? 'bad' : ''}>{r.profit < 0 ? 'Lỗ' : 'Lời'} {Math.abs(r.profit)}k</strong>
            <small>{t.served} khách mua, {t.left ? `${t.left} người bỏ về` : 'không ai bỏ về'}, {t.crisp} ổ giòn</small>
          </section>
          <section className="bm-ledger">
            {rows.filter(([, n], i) => n || i === 0).map(([label, n]) => (
              <div key={label}>
                <span>{label}</span>
                <b className={n < 0 ? 'bad' : ''}>{n > 0 ? '+' : ''}{n}k</b>
              </div>
            ))}
            {t.debt > 0 && <p>Ông Tám ghi sổ {t.debt}k, tối mai trả.</p>}
            {r.stale > 0 && <p>Ế {r.stale} ổ bánh, để mai là cứng nên cho gà ăn.</p>}
            {r.help > 0 && <p>Vốn cạn, má đưa thêm {r.help}k. "Mai bán lại, con."</p>}
          </section>
          <section className="bm-box">
            <h3>Việc hôm nay</h3>
            <ul className="bm-missions">
              {r.missions.map((m) => (
                <li key={m.id} className={m.got ? 'got' : 'miss'}>
                  <span>{MISSIONS[m.id].text(m.goal)}</span>
                  <b>{m.got ? `+${m.pay}k` : 'Chưa được'}</b>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <div className="bm-col">
          {r.stories.map((s) => (
            <section key={s.who} className="bm-story">
              <Person look={who(s.who).look} shirt={who(s.who).shirt} mood="happy" />
              <div>
                <h3>{who(s.who).name}</h3>
                <p>{s.text}</p>
              </div>
            </section>
          ))}
          <section className="bm-box">
            <h3>Sắm đồ cho xe bánh mì</h3>
            <div className="bm-ups">
              {UP_LIST.filter((u) => UPS[u].from <= shop.day).map((u) => {
                const own = has(shop, u)
                return (
                  <button
                    key={u}
                    type="button"
                    className={'bm-up' + (own ? ' own' : '')}
                    disabled={own || shop.money < UPS[u].cost}
                    onClick={() => {
                      const next = buyUp(shop, u)
                      if (!next) return
                      sfx.coins()
                      onShop(next)
                    }}
                  >
                    <span aria-hidden>{UPS[u].icon}</span>
                    <span>
                      <b>{UPS[u].name}</b>
                      <small>{UPS[u].text}</small>
                    </span>
                    <em>{own ? 'Đã có' : `${UPS[u].cost}k`}</em>
                  </button>
                )
              })}
            </div>
          </section>
          <section className="bm-box">
            <h3>Khách quen</h3>
            <div className="bm-regs">
              {REGULARS.filter((g) => (shop.hearts[g.id] ?? 0) > 0).map((g) => {
                const part = shop.read[g.id] ?? 0
                return (
                  <div key={g.id}>
                    <Person look={g.look} shirt={g.shirt} mood="ok" />
                    <span>
                      <b>{g.name}</b>
                      <small>{g.who}</small>
                      <small>{part >= 3 ? 'Đã nghe hết chuyện' : `Còn ${STORY_AT[part] - (shop.hearts[g.id] ?? 0)} lần vừa ý là có chuyện mới`}</small>
                    </span>
                  </div>
                )
              })}
              {!Object.keys(shop.hearts).length && <p className="muted">Làm vừa ý khách quen, tối họ kể chuyện cho nghe.</p>}
            </div>
          </section>
          <div className="bm-go">
            <div className="bm-go-who">
              <Person look={look} shirt="#e9e2d2" apron="#c8742b" mood={r.stars > 1 ? 'happy' : 'ok'} />
            </div>
            <button type="button" className="btn primary big" onClick={onNext}>Ngủ, mai bán tiếp</button>
          </div>
          <button type="button" className="btn" onClick={share}>Khoe quán với bạn bè</button>
          {told && <p className="center muted" role="status">{told}</p>}
        </div>
      </div>
    </div>
  )
}
