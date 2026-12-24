// Hình đầu nhân vật, mô tả một lần bằng đường nét rồi dùng cho cả SVG (HeadArt) lẫn canvas (drawHead).
// Hệ toạ độ: đầu là hình bầu dục tâm (0,-2), rộng 29, cao 28; mặt nhìn thẳng.
import { FROG, type Look } from './look'

export const INK = '#3a2412'
export type Mood = 'ok' | 'happy' | 'sad' | 'dizzy' | 'effort' | 'blink' | 'open'

export interface Part {
  d: string
  f?: string // màu tô
  s?: string | null // màu nét, null = không viền
  w?: number
  o?: number // độ mờ
}
export interface HeadLayers {
  base: Part[] // tai, đầu
  mark: Part[] // hoa văn trên mặt
  eyes: Part[]
  mouth: Part[]
  worn: Part[] // đồ đeo mặt
  hat: Part[]
}

const el = (x: number, y: number, rx: number, ry = rx) => `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0Z`
const both = (f: (s: 1 | -1) => string) => f(-1) + f(1)

interface Skin {
  body: string
  second: string
}
const SKINS: Skin[] = [
  { body: '#f7b25c', second: '#ffc9b5' }, // mèo
  { body: '#fdf6ee', second: '#ffc2cf' }, // thỏ
  { body: '#b97a4a', second: '#e7b98f' }, // gấu
  { body: '#8fce6a', second: '#d9f2c2' }, // ếch
  { body: '#e6c79c', second: '#a9713f' }, // cún
  { body: '#f9b4c0', second: '#f08ba0' }, // heo
  { body: '#ffe07a', second: '#f39a2b' }, // gà con
  { body: '#ffffff', second: '#3b3533' }, // gấu trúc
  { body: '#f6a13c', second: '#fff3dc' }, // hổ
  { body: '#7d6a5c', second: '#cbb6a3' }, // trâu
  { body: '#a8703f', second: '#f6d3ab' }, // khỉ
  { body: '#ea7a35', second: '#fff3e4' }, // cáo
  { body: '#ffd9b3', second: '#40291a' }, // bé trai
  { body: '#ffd9b3', second: '#2c1c12' }, // bé gái
]
/** Màu tay chân của nhân vật */
export const skinOf = (l: Look) => (l.char === 7 ? SKINS[7].second : SKINS[l.char].body)
export const paintOf = (l: Look) => SKINS[l.char]
const HAIR_FRONT = 'M-29 -2C-33 -32 -12 -36 0 -36C12 -36 33 -32 29 -2C23 -15 12 -20 3 -20C-8 -20 -23 -16 -29 -2Z'
const HAIR_BACK = 'M-29 0C-33 -32 -12 -36 0 -36C12 -36 33 -32 29 0C28 22 -28 22 -29 0Z'

function ears(char: number, { body, second }: Skin): Part[] {
  switch (char) {
    case 0:
    case 11:
      return [
        { d: both((s) => `M${s * 28} -10L${s * 27} -${char ? 47 : 43}L${s * 6} -27Z`), f: body },
        { d: both((s) => `M${s * 23} -20L${s * 23} -${char ? 37 : 34}L${s * 13} -27Z`), f: char ? '#5a2f1a' : second, s: null },
      ]
    case 1:
      return [
        { d: both((s) => `M${s * 5} -26C${s * 1} -42 ${s * 6} -58 ${s * 15} -57C${s * 24} -55 ${s * 22} -38 ${s * 18} -24Z`), f: body },
        { d: both((s) => `M${s * 10} -30C${s * 8} -42 ${s * 10} -51 ${s * 14.5} -50C${s * 18} -49 ${s * 17} -38 ${s * 15} -29Z`), f: second, s: null },
      ]
    case 2:
    case 7:
    case 8:
      return [
        { d: both((s) => el(s * 21, -25, 10)), f: char === 7 ? second : body },
        ...(char === 7 ? [] : [{ d: both((s) => el(s * 21, -25, 4.8)), f: char === 8 ? '#5a2f1a' : second, s: null }]),
      ]
    case FROG:
      return [{ d: both((s) => el(s * 14, -25, 11)), f: body }]
    case 5:
      return [{ d: both((s) => `M${s * 27} -12L${s * 29} -37L${s * 8} -27Z`), f: second }]
    case 6:
      return [{ d: 'M-5 -26Q-13 -44 1 -42Q-1 -36 8 -38Q9 -29 5 -26Z', f: second }]
    case 9:
      return [
        { d: both((s) => `M${s * 12} -26C${s * 24} -30 ${s * 32} -36 ${s * 28} -50C${s * 46} -40 ${s * 42} -18 ${s * 22} -15Z`), f: '#f1e2c4' },
        { d: both((s) => `M${s * 26} -10Q${s * 44} -16 ${s * 42} -5Q${s * 36} 3 ${s * 26} 0Z`), f: body },
      ]
    case 10:
      return [
        { d: both((s) => el(s * 30, -3, 9.5)), f: body },
        { d: both((s) => el(s * 31, -3, 5)), f: second, s: null },
        { d: 'M-6 -28Q-8 -40 2 -38Q0 -34 7 -35Q8 -30 5 -27Z', f: body },
      ]
    case 12:
      return [{ d: both((s) => el(s * 28, 1, 6)), f: body }]
    case 13:
      return [
        { d: both((s) => el(s * 35, 6, 9, 15)), f: second },
        { d: both((s) => el(s * 28, 1, 6)), f: body },
      ]
    default:
      return []
  }
}

/** Phần nằm đè lên đầu: tai cụp của cún, tóc */
function over(char: number, second: string, back: boolean): Part[] {
  if (char === 4) return [{ d: both((s) => `M${s * 13} -29Q${s * 42} -34 ${s * 38} 6Q${s * 27} 10 ${s * 23} -11Z`), f: second }]
  if (char === 12 || char === 13) return [{ d: back ? HAIR_BACK : HAIR_FRONT, f: second }]
  return []
}

function markings(char: number, second: string): Part[] {
  switch (char) {
    case 0:
      return [{ d: 'M0 -28V-20M-8 -26L-6 -20M8 -26L6 -20', s: '#c9772a', w: 3 }]
    case FROG:
      return [{ d: el(0, 13, 17, 9), f: second, s: null }]
    case 2:
      return [{ d: el(0, 11, 12, 9.5), f: second, s: null }]
    case 4:
      return [{ d: el(0, 11, 13, 9.5), f: '#fff6e6', s: null }]
    case 7:
      return [{ d: el(-11, 2, 8, 9.5) + el(11, 2, 8, 9.5), f: second, s: null }]
    case 8:
      return [
        { d: el(0, 11, 15, 10), f: second, s: null },
        { d: 'M0 -29V-19M-8 -27L-6 -20M8 -27L6 -20M-28 0L-20 2M-27 9L-20 8M28 0L20 2M27 9L20 8', s: '#5a2f1a', w: 3.4 },
      ]
    case 9:
      return [{ d: el(0, 13, 17, 10.5), f: second, w: 2.4 }]
    case 10:
      return [{ d: 'M0 -12C8 -22 25 -16 23 2C24 20 12 24 0 24C-12 24 -24 20 -23 2C-25 -16 -8 -22 0 -12Z', f: second, s: null }]
    case 11:
      return [{ d: 'M-27 7C-16 0 -5 7 0 14C5 7 16 0 27 7C23 21 10 26 0 26C-10 26 -23 21 -27 7Z', f: second, s: null }]
    default:
      return []
  }
}

function eyes(l: Look, mood: Mood): Part[] {
  const frog = l.char === FROG
  const [x, y] = frog ? [14, -25] : [11, 2]
  const ink = l.char === 7 && !frog ? '#fff' : INK
  const out: Part[] = frog ? [{ d: both((s) => el(s * x, y, 7)), f: '#fff', s: null }] : []
  const line = (d: string): Part => ({ d, s: ink, w: 3 })
  if (mood === 'effort') out.push(line(`M${-x - 4} ${y - 5}L${-x + 4} ${y}L${-x - 4} ${y + 4}M${x + 4} ${y - 5}L${x - 4} ${y}L${x + 4} ${y + 4}`))
  else if (mood === 'dizzy') out.push(line(both((s) => `M${s * x - 4} ${y - 4}l8 8m0 -8l-8 8`)))
  else if (mood === 'happy') out.push(line(both((s) => `M${s * x - 5} ${y + 2}q5 -8 10 0`)))
  else if (mood === 'blink') out.push(line(both((s) => `M${s * x - 4} ${y}h8`)))
  else {
    out.push({ d: both((s) => el(s * x, y, 3.9, 4.6)), f: ink, s: null })
    out.push({ d: both((s) => el(s * x + 1.3, y - 1.6, 1.3)), f: ink === INK ? '#fff' : INK, s: null })
    if (l.char === 13) out.push({ d: both((s) => `M${s * 15} -1l${s * 4} -3`), s: INK, w: 2 })
    if (mood === 'sad') out.push(line(both((s) => `M${s * (x + 5)} ${y - 6}L${s * (x - 3)} ${y - 10}`)))
  }
  return out
}

function mouth(l: Look, mood: Mood): Part[] {
  const out: Part[] = [{ d: both((s) => el(s * 18.5, 11, 4.2, 2.8)), f: '#ff7d69', s: null, o: 0.5 }]
  if (l.char === 6) return [...out, { d: mood === 'open' || mood === 'happy' ? 'M-9 8Q0 1 9 8L0 19Z' : 'M-8 8Q0 2 8 8Q0 17 -8 8Z', f: '#f39a2b', w: 2.4 }]
  if (l.char === 5) return [...out, { d: el(0, 11, 9.5, 6.8), f: '#f08ba0', w: 2.4 }, { d: el(-3.4, 11, 1.7) + el(3.4, 11, 1.7), f: INK, s: null }]
  if (l.char === 9) out.push({ d: el(-6, 10, 2, 2.6) + el(6, 10, 2, 2.6), f: INK, s: null })
  else if (l.char !== FROG && l.char < 12) out.push({ d: 'M-4 6.500Q0 4.500 4 6.500Q3 10.500 0 10.500Q-3 10.500 -4 6.500Z', f: l.char === 1 || l.char === 0 ? '#e0607a' : INK, s: null })
  const y = l.char === 9 ? 17 : l.char === FROG ? 10 : 13
  if (mood === 'open' || mood === 'happy') out.push({ d: `M-6 ${y}H6Q5 ${y + 9} 0 ${y + 9}Q-5 ${y + 9} -6 ${y}Z`, f: '#b8332e', w: 2 })
  else if (mood === 'sad' || mood === 'dizzy') out.push({ d: `M-6 ${y + 4}q6 -5 12 0`, w: 2.4 })
  else out.push({ d: l.char === 0 || l.char === 1 ? `M-7 ${y - 1}q3.500 5 7 0q3.500 5 7 0` : `M-6 ${y}q6 6 12 0`, w: 2.4 })
  return out
}

function worn(l: Look): Part[] {
  const frog = l.char === FROG
  const [x, y] = frog ? [14, -25] : [11, 2]
  if (l.face === 1) return [{ d: both((s) => el(s * x, y, 9)) + `M${9 - x} ${y}Q0 ${y - 3} ${x - 9} ${y}`, f: 'rgba(255,255,255,.18)', w: 2.4 }]
  if (l.face === 2)
    return [
      { d: both((s) => `M${s * (x - 9)} ${y - 5}H${s * (x + 10)}Q${s * (x + 10)} ${y + 8} ${s * x} ${y + 8}Q${s * (x - 9)} ${y + 8} ${s * (x - 9)} ${y - 5}Z`) + `M${9 - x} ${y - 3}H${x - 9}`, f: '#22223b', w: 2.4 },
      { d: both((s) => `M${s * x - 5} ${y + 2}l5 -5`), s: '#fff', w: 2 },
    ]
  if (l.face === 3) return [{ d: 'M0 9Q-5 5 -11 9Q-16 13 -21 8Q-19 18 -11 17Q-4 16 0 12Q4 16 11 17Q19 18 21 8Q16 13 11 9Q5 5 0 9Z', f: '#4a2f1b', w: 1.6 }]
  return []
}

function hat(l: Look, accent: string, back: boolean): Part[] {
  switch (l.hat) {
    case 1:
      return [
        { d: 'M-42 -15L0 -51L42 -15Q0 -6 -42 -15Z', f: '#f3dda3' },
        { d: 'M-27 -26Q0 -20 27 -26M-14 -38Q0 -34 14 -38', s: '#c9a865', w: 2 },
      ]
    case 2:
      return [
        { d: 'M-29 -14C-31 -44 31 -44 29 -14Q0 -22 -29 -14Z', f: accent },
        ...(back ? [] : [{ d: 'M-26 -15Q0 -25 26 -15Q34 -7 24 -8Q0 -14 -24 -8Q-34 -7 -26 -15Z', f: '#fff3dc' }]),
        { d: el(0, -37, 3), f: '#fff3dc', w: 2 },
      ]
    case 3:
      return [
        { d: 'M-21 -22L-25 -47L-11 -36L0 -52L11 -36L25 -47L21 -22Q0 -28 -21 -22Z', f: '#ffcf33' },
        { d: el(0, -31, 3.6), f: '#e2483d', w: 1.6 },
        { d: el(-12, -29, 2.4) + el(12, -29, 2.4), f: '#2d9cdb', w: 1.4 },
      ]
    case 4:
      return [
        { d: 'M14 -30L-1 -41Q-6 -30 -1 -20ZM14 -30L30 -40Q34 -29 29 -19Z', f: accent },
        { d: el(14, -30, 4.6), f: '#fff', w: 2.4 },
      ]
    case 5:
      return [
        { d: 'M-29 -15C-30 -48 30 -48 29 -15Z', f: accent },
        { d: 'M-29 -20Q0 -30 29 -20Q35 -14 29 -10Q0 -18 -29 -10Q-35 -14 -29 -20Z', f: '#fff3dc' },
        { d: el(0, -43, 7.5), f: '#fff3dc' },
      ]
    case 6:
      return [
        { d: 'M-17 -25L2 -58L19 -24Q0 -30 -17 -25Z', f: accent },
        { d: 'M-10 -37L10 -28M-4 -47L12 -38', s: '#fff', w: 3.4 },
        { d: el(2, -56, 5), f: '#ffd84d', w: 2.4 },
      ]
    case 7:
      return [
        { d: [0, 1, 2, 3, 4].map((i) => el(+(17 + Math.cos(i * 1.2566 - 1.5708) * 7).toFixed(2), +(-29 + Math.sin(i * 1.2566 - 1.5708) * 7).toFixed(2), 5.6)).join(''), f: '#ffd23f', w: 2.2 },
        { d: el(17, -29, 4), f: '#e8792b', w: 1.6 },
      ]
    case 8:
      return [
        { d: 'M-27 -18C-24 -48 10 -58 36 -36Q38 -30 33 -28Q26 -34 21 -32Q26 -26 27 -18Z', f: '#d9342b' },
        { d: 'M-28 -23Q0 -33 28 -23Q34 -16 28 -12Q0 -21 -28 -12Q-34 -16 -28 -23Z', f: '#fff' },
        { d: el(35, -29, 6), f: '#fff', w: 2.4 },
      ]
    case 9:
      return [
        { d: 'M-31 -2C-34 -46 34 -46 31 -2', s: INK, w: 8 },
        { d: 'M-31 -2C-34 -46 34 -46 31 -2', s: accent, w: 3.4 },
        { d: both((s) => el(s * 31, 0, 6.5, 10)), f: accent },
      ]
    default:
      return []
  }
}

const cache = new Map<string, HeadLayers>()

/** accent = màu ghế hoặc màu đội, dùng cho mũ và nơ để vẫn nhận ra phe */
export function headLayers(l: Look, accent: string, mood: Mood = 'ok', back = false): HeadLayers {
  const key = `${l.char},${l.hat},${l.face},${accent},${mood},${back}`
  let out = cache.get(key)
  if (!out) {
    const skin = SKINS[l.char]
    out = {
      base: [...ears(l.char, skin), { d: el(0, -2, 29, 28), f: skin.body }, ...over(l.char, skin.second, back)],
      mark: back ? [] : markings(l.char, skin.second),
      eyes: back ? [] : eyes(l, mood),
      mouth: back ? [] : mouth(l, mood),
      worn: back ? [] : worn(l),
      hat: hat(l, accent, back),
    }
    if (cache.size > 600) cache.clear()
    cache.set(key, out)
  }
  return out
}

/** Mũ được nâng lên cho ếch vì hai mắt nằm trên đỉnh đầu */
export const hatLift = (l: Look) => (l.char !== FROG || l.hat === 9 ? 0 : [1, 2, 5, 8].includes(l.hat) ? -20 : -12)
/** Hoa văn rộng gần bằng mặt thì chỉ nhích nhẹ khi quay đầu, kẻo tràn ra ngoài */
export const markTurn = (l: Look, turn: number) => (Math.abs(l.char - 10) < 3 || !l.char ? turn * 0.35 : turn)
