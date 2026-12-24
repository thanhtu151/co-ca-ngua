// Buổi sáng: đọc tin, đi chợ, chọn giá bán
import { useMemo, useState } from 'react'
import type { Look } from '../../look/look'
import { Food, Person } from './art'
import { DAILY, GOODS, MISSIONS } from './data'
import { affordable, basketCost, goodsOn, planDay, type Shop, type Stock } from './engine'

const PRICES = [
  [-1, 'Bình dân', 'Rẻ, đông khách'],
  [0, 'Vừa túi', 'Như mọi quán'],
  [1, 'Hơi chát', 'Lời hơn, khách khó tính'],
] as const
const SKY = { nang: '☀️', mua: '🌧️', lanh: '🌫️' }

export function Market({ shop, look, onShop, onOpen, onBack }: { shop: Shop; look: Look; onShop: (s: Shop) => void; onOpen: (buy: Stock) => void; onBack: () => void }) {
  const day = useMemo(() => planDay(shop), [shop])
  const purse = shop.money - DAILY
  const [buy, setBuy] = useState<Stock>(() => affordable(day, day.advice, purse))
  const total = basketCost(day, buy)
  const goods = goodsOn(shop.day)
  const newest = goods.filter((g) => GOODS[g].from === shop.day && shop.day > 1)
  const step = (g: keyof Stock, by: number) => setBuy((b) => affordable(day, { ...b, [g]: Math.max(0, Math.min(60, b[g] + by)) }, purse))
  return (
    <div className="bm-page">
      <header className="bm-top">
        <button type="button" className="btn sm" onClick={onBack}>Về nhà</button>
        <h2>Sáng ngày {shop.day}</h2>
        <span className="bm-purse">{shop.money}k</span>
      </header>
      <div className="bm-cols">
        <div className="bm-col">
          <section className="bm-paper">
            <span className="bm-sky" aria-hidden>{SKY[day.news.weather]}</span>
            <div>
              <h3>{day.news.head}</h3>
              <p>{day.news.tip} Dự chừng <b>{day.crowd} khách</b>.</p>
              {newest.length > 0 && <p className="bm-new">Món mới từ hôm nay: <b>{newest.map((g) => GOODS[g].name.toLowerCase()).join(', ')}</b>.</p>}
            </div>
          </section>
          <section className="bm-box">
            <h3>Việc hôm nay</h3>
            <ul className="bm-missions">
              {day.missions.map((m) => (
                <li key={m.id}>
                  <span>{MISSIONS[m.id].text(m.goal)}</span>
                  <b>+{m.pay}k</b>
                </li>
              ))}
            </ul>
          </section>
          <section className="bm-box">
            <h3>Giá bán</h3>
            <div className="bm-prices" role="radiogroup" aria-label="Giá bán">
              {PRICES.map(([v, name, text]) => (
                <button key={v} type="button" role="radio" aria-checked={shop.price === v} className={shop.price === v ? 'on' : ''} onClick={() => onShop({ ...shop, price: v })}>
                  <b>{name}</b>
                  <small>{text}</small>
                </button>
              ))}
            </div>
          </section>
        </div>
        <div className="bm-col">
          <section className="bm-box bm-goods">
            <h3>Đi chợ</h3>
            {goods.map((g) => (
              <div key={g} className="bm-good">
                <Food id={g} size={46} />
                <span className="bm-good-name">
                  <b>{GOODS[g].name}</b>
                  <small>{day.cost[g]}k một {GOODS[g].unit}{shop.stock[g] ? `, còn ${shop.stock[g]}` : ''}</small>
                </span>
                <span className="bm-step">
                  <button type="button" onClick={() => step(g, -1)} disabled={!buy[g]} aria-label={`Bớt ${GOODS[g].name}`}>−</button>
                  <output>{buy[g]}</output>
                  <button type="button" onClick={() => step(g, 1)} disabled={total + day.cost[g] > purse} aria-label={`Thêm ${GOODS[g].name}`}>+</button>
                </span>
              </div>
            ))}
            <div className="bm-sum">
              <span>Than, pate, đồ chua, ớt</span>
              <b>{DAILY}k</b>
              <span>Tiền chợ</span>
              <b>{total}k</b>
              <span>Còn trong túi</span>
              <b>{purse - total}k</b>
            </div>
          </section>
          <div className="bm-go">
            <div className="bm-go-who">
              <Person look={look} shirt="#e9e2d2" apron="#c8742b" mood="ok" />
            </div>
            <button type="button" className="btn primary big" onClick={() => onOpen(buy)}>Dọn hàng ra bán</button>
          </div>
        </div>
      </div>
    </div>
  )
}
