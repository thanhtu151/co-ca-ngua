// Luật của Bánh Mì Đầu Hẻm: chạy hoàn toàn trên máy người chơi, không cần mạng.
// Quán (Shop) lưu qua ngày; buổi bán (Shift) là đối tượng sửa tại chỗ, màn hình gọi tick mỗi khung hình.
import type { Look } from '../../look/look'
import { randomLook } from '../../look/look'
import {
  ASKS, BASE_PRICE, CAFE_PRICE, DAILY, FLOOR, GOODS, GOOD_LIST, MAIN_PRICE, MISSIONS, NEWS, NOTES, REGULARS, RESCUE, SAY, STORY_AT, TOPS, TOP_NAME, UPS, USUAL_AT,
  type Good, type Main, type MissionId, type News, type RegId, type Regular, type Top, type UpId,
} from './data'

export type Rnd = () => number
/** Bộ sinh số ngẫu nhiên có hạt giống, để mở lại trang giữa buổi vẫn đúng ngày đó */
export function seeded(seed: number): Rnd {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const pick = <T>(rnd: Rnd, list: readonly T[]): T => list[Math.floor(rnd() * list.length)]

// ---------------------------------------------------------------- quán

export type Stock = Record<Good, number>
export interface Shop {
  v: 1
  name: string
  seed: number
  day: number
  money: number
  stock: Stock
  ups: UpId[]
  /** Số lần khách quen vừa ý */
  hearts: Partial<Record<RegId, number>>
  /** Số đoạn chuyện đã đọc */
  read: Partial<Record<RegId, number>>
  debts: { who: RegId; amount: number; day: number }[]
  /** -1 bình dân, 0 vừa túi, 1 hơi chát */
  price: -1 | 0 | 1
  served: number
  best: number
  stars: number
}

export const newShop = (seed: number): Shop => ({
  v: 1, name: 'Đầu Hẻm', seed, day: 1, money: 150, stock: { banh: 0, cha: 0, trung: 0, xiu: 0, cafe: 0 }, ups: [], hearts: {}, read: {}, debts: [], price: 0, served: 0, best: 0, stars: 0,
})

/** Đọc bản lưu; hỏng hoặc lạ thì trả null để mở quán mới */
export function readShop(raw: string | null): Shop | null {
  try {
    const s = JSON.parse(raw || 'null') as Shop | null
    if (!s || s.v !== 1 || !Number.isInteger(s.day) || s.day < 1 || !Number.isFinite(s.money) || !Array.isArray(s.ups) || !Array.isArray(s.debts)) return null
    if (!s.stock || GOOD_LIST.some((g) => !Number.isInteger(s.stock[g]) || s.stock[g] < 0)) return null
    return { ...newShop(s.seed || 1), ...s }
  } catch {
    return null
  }
}

export const has = (s: Shop, u: UpId) => s.ups.includes(u)
export const goodsOn = (day: number) => GOOD_LIST.filter((g) => GOODS[g].from <= day)
export const mainsOn = (day: number) => goodsOn(day).filter((g): g is Main => g !== 'banh' && g !== 'cafe')
export const topsOn = (day: number): Top[] => TOPS.filter((t) => t === 'pate' || t === 'chua' || t === 'ot' || GOODS[t].from <= day)

export interface Mission {
  id: MissionId
  goal: number
  pay: number
}
export interface Day {
  news: News
  cost: Stock
  crowd: number
  length: number
  missions: Mission[]
  /** Gợi ý đi chợ: đủ cho số khách dự kiến, đã trừ hàng còn */
  advice: Stock
}

export function planDay(s: Shop): Day {
  const rnd = seeded(s.seed + s.day * 7919)
  const news = s.day === 1 ? NEWS[0] : s.day === 2 ? NEWS.find((n) => n.id === 'mua')! : pick(rnd, NEWS.filter((n) => n.id !== 'dau' && n.from <= s.day))
  const cost = Object.fromEntries(GOOD_LIST.map((g) => [g, Math.max(2, GOODS[g].cost + (s.day < 3 ? 0 : Math.round(rnd() * 2 - 1)))])) as Stock
  const base = Math.min(6 + s.day * 1.5, 20)
  const crowd = Math.max(5, Math.round(base * news.crowd * (has(s, 'bien') ? 1.2 : 1) * (1 - s.price * 0.14)))
  const length = Math.min(70 + s.day * 8, 140)
  const ids = (Object.keys(MISSIONS) as MissionId[]).filter((m) => MISSIONS[m].from <= s.day)
  const missions: Mission[] = []
  while (missions.length < 3) {
    const [id] = ids.splice(Math.floor(rnd() * ids.length), 1)
    missions.push({ id, goal: MISSIONS[id].goal(s.day), pay: MISSIONS[id].pay })
  }
  const mains = mainsOn(s.day)
  const weight = (m: Main) => news.want?.[m] ?? 1
  const sum = mains.reduce((a, m) => a + weight(m), 0)
  const loaves = crowd * (1.1 + (news.pairs ?? 0))
  const need: Stock = { banh: Math.ceil(loaves + 2), cha: 0, trung: 0, xiu: 0, cafe: 0 }
  for (const m of mains) need[m] = Math.ceil(((loaves * weight(m)) / sum) * 1.25 + 1)
  if (GOODS.cafe.from <= s.day) need.cafe = Math.ceil(crowd * cafeRate(news) + 1)
  const advice = Object.fromEntries(GOOD_LIST.map((g) => [g, Math.max(0, need[g] - s.stock[g])])) as Stock
  return { news, cost, crowd, length, missions, advice }
}
const cafeRate = (n: News) => Math.min(0.55, 0.22 * (n.want?.cafe ?? 1))

export const basketCost = (d: Day, buy: Stock) => GOOD_LIST.reduce((a, g) => a + buy[g] * d.cost[g], 0)

/** Bớt dần giỏ hàng cho vừa túi tiền */
export function affordable(d: Day, buy: Stock, money: number): Stock {
  const out = { ...buy }
  while (basketCost(d, out) > money) {
    const g = GOOD_LIST.reduce((a, b) => (out[b] * d.cost[b] > out[a] * d.cost[a] ? b : a))
    out[g]--
  }
  return out
}

// ---------------------------------------------------------------- buổi bán

export interface Loaf {
  t: number // giây trên than
}
export type Done = 'mem' | 'gion' | 'chay'
export interface Build {
  toast: Done
  tops: Top[]
}
export interface Item {
  tops: Top[] | null // null = cà phê
  done: boolean
}
export interface Customer {
  id: number
  reg: RegId | null
  look: Look
  shirt: string
  items: Item[]
  ask: string
  /** Khách quen gọi "như mọi bữa": phiếu bị che tới khi hỏi lại */
  hidden: boolean
  phase: 'wait' | 'pay' | 'gone'
  patience: number // 1 → 0
  span: number // số giây chịu chờ
  greeted: boolean
  /** Độ vừa ý thấp nhất trong đơn: 2 đúng hết, 1 tạm, 0 sai */
  joy: 0 | 1 | 2
  due: number
  tip: number
  /** Khách đưa bao nhiêu, theo cách nào */
  pay: { by: 'tien' | 'qr' | 'so'; given: number } | null
  /** Thối sai mấy lần */
  miss: number
  say: string
  sayT: number
  goneT: number
  mood: 'ok' | 'happy' | 'sad'
}
export type EventKind = 'mua' | 'xe' | 'ga'
export interface Trouble {
  kind: EventKind
  left: number
  taps: number
  need: number
}
export interface Tally {
  sales: number
  tips: number
  extra: number // chạy mua thêm
  lost: number // phạt, thối dư
  crisp: number
  exact: number
  left: number
  burnt: number
  happy: number
  served: number
  streak: number
  bestStreak: number
  debt: number
}
export type Fx =
  | { kind: 'say'; text: string; bad?: boolean }
  | { kind: 'money'; seat: number; amount: number }
  | { kind: 'give'; seat: number; drink?: boolean }
  | { kind: 'burn' | 'sizzle' | 'crisp' | 'add' | 'arrive' | 'left' | 'ting' | 'coins' | 'wrong' | 'alarm' | 'saved' | 'hit' }

export interface Shift {
  shop: Shop
  day: Day
  rnd: Rnd
  t: number
  cash: number
  stock: Stock
  grill: (Loaf | null)[]
  pan: (Loaf | null)[]
  tray: (Done | null)[]
  build: Build | null
  seats: (Customer | null)[]
  queue: { t: number; reg: Regular | null }[]
  troubles: { t: number; kind: EventKind }[]
  trouble: Trouble | null
  tally: Tally
  liked: RegId[]
  debts: { who: RegId; amount: number; day: number }[]
  raining: boolean
  nextId: number
  fx: Fx[]
  over: boolean
}

export const SEATS = 3
export const CRISP = 3.4
export const BURN = 9
export const EGG = 3
export const EGG_BURN = 8.5
const LEAVE = 1.5

export const speed = (s: Shift) => (has(s.shop, 'quat') ? 1.45 : 1)
export const toastOf = (t: number): Done => (t < CRISP ? 'mem' : t < BURN ? 'gion' : 'chay')
export const eggOf = (t: number): 'song' | 'chin' | 'chay' => (t < EGG ? 'song' : t < EGG_BURN ? 'chin' : 'chay')

const SHIRTS = ['#d9734e', '#5b93b8', '#7da65a', '#c59a3d', '#9b7ab8', '#d98aa0', '#6d8f8a']

export function startShift(shop: Shop, day: Day, buy: Stock): Shift {
  const rnd = seeded(shop.seed * 31 + shop.day * 104729)
  // khách tới dồn ở giữa buổi (giờ đi học, đi làm), không ai tới ở mười giây cuối
  const last = day.length - 10
  const times = Array.from({ length: day.crowd }, (_, i) => {
    const u = (i + rnd() * 0.7) / day.crowd
    return 1.5 + last * (u + 0.07 * Math.sin(2 * Math.PI * u))
  }).sort((a, b) => a - b)
  const queue: Shift['queue'] = times.map((t) => ({ t, reg: null }))
  const known = REGULARS.filter((r) => r.from <= shop.day)
  const visits = Math.min(known.length, shop.day < 2 ? 1 : shop.day < 5 ? 2 : 3)
  // ưu tiên người mới gặp ít để ai cũng có chuyện
  const order = known.map((r) => ({ r, k: (shop.hearts[r.id] ?? 0) + rnd() * 3 })).sort((a, b) => a.k - b.k)
  order.slice(0, visits).forEach(({ r }, i) => {
    queue[Math.min(queue.length - 1, Math.floor(((i + 0.6) / visits) * queue.length))].reg = r
  })
  const troubles: Shift['troubles'] = []
  if (day.news.weather === 'mua') troubles.push({ t: day.length * 0.4, kind: 'mua' })
  if (shop.day >= 3 && rnd() < 0.55) troubles.push({ t: day.length * 0.68, kind: 'xe' })
  if (shop.day >= 2 && rnd() < 0.6) troubles.push({ t: day.length * 0.2, kind: 'ga' })
  return {
    shop, day, rnd, t: 0,
    cash: shop.money - basketCost(day, buy) - DAILY,
    stock: Object.fromEntries(GOOD_LIST.map((g) => [g, shop.stock[g] + buy[g]])) as Stock,
    grill: Array(has(shop, 'lo') ? 3 : 2).fill(null),
    pan: Array(has(shop, 'chao') ? 2 : 1).fill(null),
    tray: Array(has(shop, 'khay') ? 2 : 0).fill(null),
    build: null,
    seats: Array(SEATS).fill(null),
    queue, troubles, trouble: null,
    tally: { sales: 0, tips: 0, extra: 0, lost: 0, crisp: 0, exact: 0, left: 0, burnt: 0, happy: 0, served: 0, streak: 0, bestStreak: 0, debt: 0 },
    liked: [], debts: [], raining: false, nextId: 1, fx: [], over: false,
  }
}

const isMain = (t: Top): t is Main => t === 'cha' || t === 'trung' || t === 'xiu'
export const priceOf = (it: Item, level: Shop['price']) =>
  it.tops ? BASE_PRICE + it.tops.reduce((a, t) => a + (isMain(t) ? MAIN_PRICE[t] : 0), 0) + level * 3 : CAFE_PRICE + level * 2

function spawn(s: Shift, reg: Regular | null): Customer {
  const { rnd, shop, day } = s
  const items: Item[] = []
  let ask: string
  if (reg) {
    items.push({ tops: [...reg.usual.tops], done: false })
    if (reg.usual.cafe) items.push({ tops: null, done: false })
    ask = reg.ask
  } else {
    const mains = mainsOn(shop.day)
    const w = (m: Main) => day.news.want?.[m] ?? 1
    const one = () => {
      let r = rnd() * mains.reduce((a, m) => a + w(m), 0)
      const main = mains.find((m) => (r -= w(m)) < 0) ?? mains[0]
      const tops: Top[] = [main]
      // đôi khi gọi hai món trong một ổ
      const other = pick(rnd, mains)
      if (shop.day >= 3 && other !== main && rnd() < 0.3) tops.push(other)
      if (rnd() < 0.85) tops.push('pate')
      if (rnd() < 0.8) tops.push('chua')
      if (rnd() < 0.5) tops.push('ot')
      return { main, tops: TOPS.filter((t) => tops.includes(t)) }
    }
    const a = one()
    items.push({ tops: a.tops, done: false })
    const also = a.tops.filter(isMain).find((t) => t !== a.main)
    ask = also ? `Ổ ${TOP_NAME[a.main]} kẹp ${TOP_NAME[also]}` : pick(rnd, ASKS[a.main])
    const miss = (['pate', 'chua', 'ot'] as Top[]).filter((t) => !a.tops.includes(t))
    if (miss.length === 1 && !also) ask += `, đừng bỏ ${TOP_NAME[miss[0]]}`
    if (shop.day >= 2 && rnd() < 0.08 + (day.news.pairs ?? 0)) {
      items.push({ tops: one().tops, done: false })
      ask = 'Hai ổ nha'
    } else if (GOODS.cafe.from <= shop.day && rnd() < cafeRate(day.news)) {
      items.push({ tops: null, done: false })
    }
  }
  // hai khách đứng cạnh nhau không trùng con vật
  let look = reg?.look ?? randomLook(rnd)
  while (!reg && s.seats.some((c) => c?.look.char === look.char)) look = randomLook(rnd)
  const usual = !!reg && (shop.hearts[reg.id] ?? 0) >= USUAL_AT
  const span = Math.max(30, 46 - shop.day * 1.6) * (has(shop, 'ghe') ? 1.3 : 1) * (1 - shop.price * 0.12) * (items.length > 1 ? 1.35 : 1) * (shop.day === 1 ? 1.5 : 1)
  return {
    id: s.nextId++, reg: reg?.id ?? null, look, shirt: reg?.shirt ?? pick(rnd, SHIRTS), items, ask: usual ? 'Như mọi bữa nha!' : ask, hidden: usual, phase: 'wait', patience: 1, span, greeted: false,
    joy: 2, due: 0, tip: 0, pay: null, miss: 0, say: '', sayT: 0, goneT: 0, mood: 'ok',
  }
}

const speak = (c: Customer, text: string, t = 2.2) => {
  c.say = text
  c.sayT = t
}
const say = (s: Shift, text: string, bad = false) => s.fx.push({ kind: 'say', text, bad })

function leave(c: Customer, happy: boolean) {
  c.phase = 'gone'
  c.goneT = LEAVE
  c.mood = happy ? 'happy' : 'sad'
}

export function tick(s: Shift, dt: number) {
  if (s.over) return
  s.t += dt
  const k = speed(s)
  for (const l of s.grill) {
    if (!l) continue
    const before = toastOf(l.t)
    l.t += dt * k
    const now = toastOf(l.t)
    if (now !== before) {
      s.fx.push({ kind: now === 'gion' ? 'crisp' : 'burn' })
      if (now === 'chay') s.tally.burnt++
    }
  }
  for (const e of s.pan) {
    if (!e) continue
    const before = eggOf(e.t)
    e.t += dt * k
    const now = eggOf(e.t)
    if (now !== before) {
      s.fx.push({ kind: now === 'chin' ? 'crisp' : 'burn' })
      if (now === 'chay') s.tally.burnt++
    }
  }

  // chuyện bất ngờ
  if (s.trouble) {
    s.trouble.left -= dt
    if (s.trouble.left <= 0) failTrouble(s)
  } else if (s.troubles.length && s.troubles[0].t <= s.t) {
    openTrouble(s, s.troubles.shift()!.kind)
  }

  // chỉ hối khách khi không có chuyện, để người chơi rảnh tay xử lý
  const drain = s.trouble ? 0.35 : 1
  s.seats.forEach((c, i) => {
    if (!c) return
    if (c.sayT > 0) c.sayT -= dt
    if (c.phase === 'gone') {
      c.goneT -= dt
      if (c.goneT <= 0) s.seats[i] = null
    } else if (c.phase === 'wait') {
      c.patience -= (dt / c.span) * drain
      if (c.patience <= 0) {
        c.patience = 0
        s.tally.left++
        s.tally.streak = 0
        speak(c, pick(s.rnd, SAY.left))
        leave(c, false)
        s.fx.push({ kind: 'left' })
      }
    }
  })

  // hết chỗ thì khách đứng đợi ngoài đường, chưa tính giờ
  const free = s.seats.indexOf(null)
  if (free >= 0 && s.queue.length && s.queue[0].t <= s.t) {
    s.seats[free] = spawn(s, s.queue.shift()!.reg)
    s.fx.push({ kind: 'arrive' })
  }
  if (!s.queue.length && s.seats.every((c) => !c) && !s.trouble) s.over = true
}

// ---------------------------------------------------------------- thao tác

/** Lấy một phần nguyên liệu; hết thì chạy mua lại của hàng xóm, giá gấp đôi */
function take(s: Shift, g: Good) {
  if (s.stock[g] > 0) {
    s.stock[g]--
    return
  }
  const cost = s.day.cost[g] * RESCUE
  s.cash -= cost
  s.tally.extra += cost
  say(s, `Hết ${GOODS[g].name.toLowerCase()}, chạy mua thêm ${cost}k`, true)
}

export function putLoaf(s: Shift) {
  const i = s.grill.indexOf(null)
  if (i < 0) return say(s, 'Bếp kín chỗ rồi', true)
  take(s, 'banh')
  s.grill[i] = { t: 0 }
  s.fx.push({ kind: 'sizzle' })
}

export function tapGrill(s: Shift, i: number) {
  const l = s.grill[i]
  if (!l) return
  const toast = toastOf(l.t)
  if (toast === 'chay') {
    s.grill[i] = null
    return say(s, 'Ổ này cháy rồi, bỏ thôi', true)
  }
  if (!s.build) s.build = { toast, tops: [] }
  else {
    const free = s.tray.indexOf(null)
    if (free < 0) return say(s, 'Làm xong ổ trên thớt đã', true)
    s.tray[free] = toast
  }
  s.grill[i] = null
  s.fx.push({ kind: 'add' })
}

export function tapTray(s: Shift, i: number) {
  const l = s.tray[i]
  if (!l) return
  if (s.build) return say(s, 'Làm xong ổ trên thớt đã', true)
  s.build = { toast: l, tops: [] }
  s.tray[i] = null
  s.fx.push({ kind: 'add' })
}

export function putEgg(s: Shift) {
  const i = s.pan.indexOf(null)
  if (i < 0) return say(s, 'Chảo đang bận', true)
  take(s, 'trung')
  s.pan[i] = { t: 0 }
  s.fx.push({ kind: 'sizzle' })
}

export function tapPan(s: Shift, i: number) {
  const e = s.pan[i]
  if (!e) return putEgg(s)
  const state = eggOf(e.t)
  if (state === 'song') return say(s, 'Trứng chưa chín')
  if (state === 'chay') {
    s.pan[i] = null
    return say(s, 'Trứng cháy rồi, bỏ thôi', true)
  }
  if (!s.build) return say(s, 'Lấy bánh ra thớt trước đã', true)
  if (s.build.tops.includes('trung')) return say(s, 'Ổ này có trứng rồi', true)
  s.pan[i] = null
  s.build.tops.push('trung')
  s.fx.push({ kind: 'add' })
}

/** Bỏ món vào ổ; bấm lại món rau, pate, ớt thì gắp ra. Trứng phải qua chảo */
export function addTop(s: Shift, t: Top) {
  if (t === 'trung') {
    const ready = s.pan.findIndex((e) => e && eggOf(e.t) === 'chin')
    if (ready >= 0 && s.build && !s.build.tops.includes('trung')) return tapPan(s, ready)
    return putEgg(s)
  }
  if (!s.build) return say(s, 'Lấy bánh ra thớt trước đã', true)
  if (s.build.tops.includes(t)) {
    s.build.tops = s.build.tops.filter((x) => x !== t)
    if (t === 'cha' || t === 'xiu') s.stock[t]++
    s.fx.push({ kind: 'add' })
    return
  }
  if (t === 'cha' || t === 'xiu') take(s, t)
  s.build.tops.push(t)
  s.fx.push({ kind: 'add' })
}

export function dumpBuild(s: Shift) {
  if (!s.build) return
  s.build = null
  say(s, 'Bỏ ổ này, làm lại')
}

/** Rót cà phê, đưa thẳng cho người chờ lâu nhất có gọi */
export function pourCafe(s: Shift) {
  let best = -1
  s.seats.forEach((c, i) => {
    if (c?.phase === 'wait' && c.items.some((x) => !x.tops && !x.done) && (best < 0 || c.patience < s.seats[best]!.patience)) best = i
  })
  if (best < 0) return say(s, 'Chưa ai gọi cà phê')
  const c = s.seats[best]!
  take(s, 'cafe')
  c.items.find((x) => !x.tops && !x.done)!.done = true
  s.fx.push({ kind: 'give', seat: best, drink: true })
  finish(s, c)
}

const same = (a: Top[], b: Top[]) => a.length === b.length && a.every((t) => b.includes(t))
const gap = (a: Top[], b: Top[]) => a.filter((t) => !b.includes(t)).length + b.filter((t) => !a.includes(t)).length

/** Bấm vào khách đang chờ: có bánh thì đưa, không thì hỏi thăm một câu */
export function tapSeat(s: Shift, i: number) {
  const c = s.seats[i]
  if (!c || c.phase !== 'wait') return
  const open = c.items.filter((x): x is Item & { tops: Top[] } => !!x.tops && !x.done)
  if (!s.build || !s.build.tops.length) {
    if (c.hidden) {
      c.hidden = false
      c.patience = Math.max(0.05, c.patience - 0.12)
      return speak(c, 'Quên món của tôi rồi hả?')
    }
    if (s.build) return say(s, 'Ổ này chưa có nhân', true)
    if (c.greeted) return
    c.greeted = true
    c.patience = Math.min(1, c.patience + 0.15)
    const reg = REGULARS.find((r) => r.id === c.reg)
    return speak(c, reg ? reg.hi : pick(s.rnd, SAY.greet))
  }
  if (!open.length) return say(s, 'Khách này đợi cà phê thôi', true)
  const b = s.build
  const it = open.reduce((x, y) => (gap(y.tops, b.tops) < gap(x.tops, b.tops) ? y : x))
  // sai nhân chính thì khách không nhận
  if (!same(it.tops.filter(isMain), b.tops.filter(isMain))) {
    c.patience = Math.max(0.05, c.patience - 0.08)
    s.fx.push({ kind: 'wrong' })
    s.tally.streak = 0
    return speak(c, 'Không phải ổ của mình.')
  }
  s.build = null
  it.done = true
  c.hidden = false
  const exact = same(it.tops, b.tops)
  if (b.toast === 'gion') s.tally.crisp++
  c.joy = Math.min(c.joy, exact ? (b.toast === 'gion' ? 2 : 1) : 0) as Customer['joy']
  if (exact) speak(c, pick(s.rnd, b.toast === 'gion' ? SAY.love : SAY.soft))
  else speak(c, pick(s.rnd, b.tops.some((t) => !it.tops.includes(t)) ? SAY.extra : SAY.less))
  s.fx.push({ kind: 'give', seat: i })
  finish(s, c)
}

/** Đủ món thì tính tiền */
function finish(s: Shift, c: Customer) {
  if (c.items.some((x) => !x.done)) return
  c.phase = 'pay'
  const full = c.items.reduce((a, x) => a + priceOf(x, s.shop.price), 0)
  c.due = c.joy === 0 ? Math.max(5, full - 4) : full
  c.mood = c.joy === 2 ? 'happy' : c.joy === 1 ? 'ok' : 'sad'
  s.tally.streak = c.joy === 2 ? s.tally.streak + 1 : 0
  s.tally.bestStreak = Math.max(s.tally.bestStreak, s.tally.streak)
  if (c.joy === 2) {
    s.tally.happy++
    c.tip = Math.round(1 + c.patience * 3) + Math.min(3, Math.floor(s.tally.streak / 3))
  }
  const reg = REGULARS.find((r) => r.id === c.reg)
  if (reg?.pay === 'so') c.pay = { by: 'so', given: 0 }
  else if (reg?.pay === 'qr' || (s.shop.day >= 3 && s.rnd() < 0.25)) c.pay = { by: 'qr', given: s.rnd() < 0.3 ? c.due - pick(s.rnd, [2, 5, 10].filter((x) => x < c.due)) : c.due }
  else c.pay = { by: 'tien', given: handCash(s.rnd, c.due, s.shop.day) }
}

export function handCash(rnd: Rnd, due: number, day: number): number {
  const up = (n: number) => Math.ceil(due / n) * n
  const list = [up(5), up(10), up(50), up(50), up(100)]
  if (day >= 5) list.push(up(200))
  if (rnd() < 0.15) return due
  return pick(rnd, list)
}

function collect(s: Shift, i: number, c: Customer, got: number) {
  s.cash += got + c.tip
  s.tally.sales += got
  s.tally.tips += c.tip
  s.tally.served++
  if (c.reg && c.joy === 2) s.liked.push(c.reg)
  s.fx.push({ kind: 'money', seat: i, amount: got + c.tip })
  leave(c, c.joy === 2)
}

/** Thối `change` cho khách trả tiền mặt */
export function giveChange(s: Shift, i: number, change: number): 'dung' | 'thieu' | 'du' | null {
  const c = s.seats[i]
  if (!c || c.phase !== 'pay' || c.pay?.by !== 'tien') return null
  const right = c.pay.given - c.due
  if (change < right) {
    c.miss++
    c.tip = 0
    c.mood = 'sad'
    speak(c, pick(s.rnd, SAY.short))
    s.fx.push({ kind: 'wrong' })
    return 'thieu'
  }
  s.fx.push({ kind: 'coins' })
  if (change === right) {
    if (!c.miss) s.tally.exact++
    collect(s, i, c, c.due)
    return 'dung'
  }
  // dư: người quen và nửa số khách lạ trả lại, còn lại là mất
  if (c.reg || s.rnd() < 0.5) {
    speak(c, pick(s.rnd, SAY.honest))
    collect(s, i, c, c.due)
  } else {
    const over = change - right
    s.tally.lost += over
    s.cash -= over
    say(s, `Thối dư ${over}k rồi`, true)
    collect(s, i, c, c.due)
  }
  return 'du'
}

/** Khách chuyển khoản: nhận luôn, hoặc báo thiếu */
export function checkQr(s: Shift, i: number, accept: boolean) {
  const c = s.seats[i]
  if (!c || c.phase !== 'pay' || c.pay?.by !== 'qr') return
  const short = c.due - c.pay.given
  if (accept) {
    s.fx.push({ kind: 'ting' })
    if (short) {
      s.tally.lost += short
      s.cash -= short
      say(s, `Khách chuyển thiếu ${short}k mà không để ý`, true)
    } else s.tally.exact++
    collect(s, i, c, c.due)
  } else if (short) {
    c.pay.given = c.due
    s.fx.push({ kind: 'ting' })
    speak(c, 'Ủa, bấm nhầm. Chuyển đủ rồi nha!')
    s.tally.exact++
    collect(s, i, c, c.due)
  } else {
    c.tip = 0
    c.mood = 'sad'
    speak(c, 'Đủ rồi mà, coi lại đi!')
    s.fx.push({ kind: 'wrong' })
  }
}

/** Ghi sổ: chịu thì người quen vui, vài ngày sau trả */
export function answerDebt(s: Shift, i: number, ok: boolean) {
  const c = s.seats[i]
  if (!c || c.phase !== 'pay' || c.pay?.by !== 'so' || !c.reg) return
  if (ok) {
    s.debts.push({ who: c.reg, amount: c.due + c.tip, day: s.shop.day })
    s.tally.debt += c.due + c.tip
    s.tally.served++
    speak(c, 'Mốt ông gửi đủ!')
    if (c.joy === 2) s.liked.push(c.reg)
    leave(c, true)
  } else {
    c.tip = 0
    speak(c, 'Ừ, để ông trả luôn.')
    c.joy = Math.min(c.joy, 1) as Customer['joy']
    collect(s, i, c, c.due)
  }
}

// ---------------------------------------------------------------- chuyện bất ngờ

const TROUBLE: Record<EventKind, { left: number; need: number }> = { mua: { left: 7, need: 6 }, xe: { left: 8, need: 9 }, ga: { left: 6, need: 3 } }

function openTrouble(s: Shift, kind: EventKind) {
  if (kind === 'mua') s.raining = true
  if (kind === 'mua' && has(s.shop, 'bat')) return say(s, 'Mưa rồi, may có mái bạt!')
  s.trouble = { kind, taps: 0, ...TROUBLE[kind] }
  s.fx.push({ kind: 'alarm' })
}

export function tapTrouble(s: Shift) {
  const x = s.trouble
  if (!x) return
  x.taps++
  s.fx.push({ kind: 'hit' })
  if (x.taps < x.need) return
  s.trouble = null
  s.fx.push({ kind: 'saved' })
  if (x.kind === 'mua') say(s, 'Kéo bạt kịp, không ai ướt!')
  else if (x.kind === 'ga') say(s, 'Đuổi được gà ông Tám!')
  else {
    s.seats.forEach((c) => c?.phase === 'wait' && (c.patience = Math.min(1, c.patience + 0.2)))
    say(s, 'Dẹp kịp, hú hồn!')
  }
}

function failTrouble(s: Shift) {
  const kind = s.trouble!.kind
  s.trouble = null
  s.fx.push({ kind: 'left' })
  if (kind === 'mua') {
    s.seats.forEach((c) => c?.phase === 'wait' && (c.patience = Math.max(0.12, c.patience - 0.35)))
    say(s, 'Khách ướt hết rồi, ai cũng sốt ruột', true)
  } else if (kind === 'ga') {
    const n = Math.min(2, s.stock.banh)
    s.stock.banh -= n
    say(s, n ? `Gà mổ mất ${n} ổ bánh` : 'Gà mổ không còn ổ nào', true)
  } else {
    s.cash -= 25
    s.tally.lost += 25
    say(s, 'Lấn vỉa hè, bị phạt 25k', true)
  }
}

// ---------------------------------------------------------------- cuối ngày

export const missionValue = (id: MissionId, t: Tally, over: boolean): number =>
  ({ gion: t.crisp, thoi: t.exact, thu: t.sales, tip: t.tips, chuoi: t.bestStreak, bove: over && !t.left ? 1 : 0, chay: over && !t.burnt ? 1 : 0 })[id]

export interface Report {
  tally: Tally
  goods: number // tiền chợ sáng
  missions: (Mission & { got: boolean })[]
  bonus: number
  paid: { who: RegId; amount: number }[]
  gifts: { who: RegId; text: string; money: number }[]
  stories: { who: RegId; part: number; text: string }[]
  stale: number // ổ bánh cũ bỏ đi
  help: number // má bù vốn
  profit: number
  stars: number
  shop: Shop // quán sáng hôm sau
}

export function closeDay(s: Shift): Report {
  const { shop, tally: t } = s
  const goods = shop.money - shiftStart(s)
  const missions = s.day.missions.map((m) => ({ ...m, got: missionValue(m.id, t, true) >= m.goal }))
  const bonus = missions.reduce((a, m) => a + (m.got ? m.pay : 0), 0)
  const hearts = { ...shop.hearts }
  for (const r of s.liked) hearts[r] = (hearts[r] ?? 0) + 1
  const read = { ...shop.read }
  const stories: Report['stories'] = []
  const gifts: Report['gifts'] = []
  for (const r of REGULARS) {
    const part = read[r.id] ?? 0
    if (part < 3 && (hearts[r.id] ?? 0) >= STORY_AT[part]) {
      stories.push({ who: r.id, part, text: r.story[part] })
      read[r.id] = part + 1
      if (part === 2) gifts.push({ who: r.id, text: r.gift.text, money: r.gift.money })
    }
  }
  // nợ từ hôm trước trở về trước thì tối nay trả
  const paid = shop.debts.filter((d) => d.day < shop.day)
  const income = bonus + paid.reduce((a, d) => a + d.amount, 0) + gifts.reduce((a, g) => a + g.money, 0)
  const before = s.cash + income
  const help = Math.max(0, FLOOR - before)
  const profit = before - shop.money
  const asked = t.served + t.left
  const good = asked ? t.happy / asked : 0
  const stars = t.left <= asked * 0.1 && good >= 0.75 ? 3 : good >= 0.5 ? 2 : t.served ? 1 : 0
  const next: Shop = {
    ...shop, day: shop.day + 1, money: before + help, stock: Object.fromEntries(GOOD_LIST.map((g) => [g, GOODS[g].keep ? s.stock[g] : 0])) as Stock,
    hearts, read, debts: [...shop.debts.filter((d) => d.day >= shop.day), ...s.debts], served: shop.served + t.served, best: Math.max(shop.best, t.sales + t.tips), stars: shop.stars + stars,
  }
  return { tally: t, goods, missions, bonus, paid, gifts, stories, stale: s.stock.banh, help, profit, stars, shop: next }
}
/** Tiền trong túi ngay sau khi đi chợ */
const shiftStart = (s: Shift) => s.cash - s.tally.sales - s.tally.tips + s.tally.extra + s.tally.lost

export function buyUp(shop: Shop, id: UpId): Shop | null {
  const u = UPS[id]
  if (has(shop, id) || u.from > shop.day || shop.money < u.cost) return null
  return { ...shop, money: shop.money - u.cost, ups: [...shop.ups, id] }
}

/** Cách thối ít tờ nhất, dùng cho bài thử và gợi ý ngày đầu */
export function fewestNotes(n: number): number[] {
  const out: number[] = []
  for (const v of [...NOTES].reverse()) while (n >= v) {
    out.push(v)
    n -= v
  }
  return out
}
