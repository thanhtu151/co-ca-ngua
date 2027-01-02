// Hình vẽ của Bánh Mì Đầu Hẻm, tất cả là SVG
import { memo } from 'react'
import { HeadArt } from '../../look/Head'
import type { Look } from '../../look/look'
import { INK, type Mood } from '../../look/shapes'
import { EGG, EGG_BURN, toastOf, type Done } from './engine'
import type { Top } from './data'

const line = { stroke: INK, strokeWidth: 2.4, strokeLinejoin: 'round', strokeLinecap: 'round' } as const

/** Món trong khay và trên phiếu, khung 48×48 */
export const Food = memo(function Food({ id, size = 48 }: { id: Top | 'cafe' | 'banh'; size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden>
      {id === 'pate' && (
        <g {...line}>
          <path d="M9 18h30l-3 20a5 5 0 0 1-5 4H17a5 5 0 0 1-5-4Z" fill="#f3e6cf" />
          <path d="M9 18c0-8 8-6 12-9s9 0 10 3 8 1 8 6c-6 5-24 5-30 0Z" fill="#9c5a3c" />
          <path d="M17 15q5-3 10-1" fill="none" stroke="#c98763" />
          <path d="M31 14 43 4" stroke="#8b95a1" strokeWidth="5" />
        </g>
      )}
      {id === 'cha' && (
        <g {...line}>
          {[[30, 17], [20, 23], [29, 31]].map(([x, y], i) => (
            <g key={i}>
              <circle cx={x} cy={y} r="13" fill="#f3c9ae" stroke="#7c9a4a" strokeWidth="3" />
              <circle cx={x} cy={y} r="14.4" fill="none" strokeWidth="1.6" />
              <path d={`M${x - 5} ${y - 3}h.1M${x + 4} ${y + 3}h.1M${x} ${y + 6}h.1`} stroke="#d9a283" strokeWidth="3" />
            </g>
          ))}
        </g>
      )}
      {id === 'trung' && (
        <g {...line}>
          <path d="M8 27C4 17 14 14 18 9s16-4 19 3 9 9 6 17-10 6-15 10-17-3-20-12Z" fill="#fffdf4" />
          <circle cx="25" cy="24" r="8.5" fill="#ffb52e" />
          <path d="M21 21q2-3 5-3" fill="none" stroke="#ffe6a3" strokeWidth="2.6" />
        </g>
      )}
      {id === 'xiu' && (
        <g {...line}>
          <path d="M5 27h38c0 10-8 15-19 15S5 37 5 27Z" fill="#fff" />
          <path d="M7 27q17 7 34 0" fill="#d9532c" />
          <circle cx="16" cy="21" r="9" fill="#b9623c" />
          <circle cx="32" cy="21" r="9" fill="#b9623c" />
          <circle cx="24" cy="15" r="9" fill="#c9714a" />
          <path d="M20 12q2-3 5-2" fill="none" stroke="#eba783" />
          <path d="M9 31q15 6 30 0" fill="none" stroke="#4b86b4" strokeWidth="2" />
        </g>
      )}
      {id === 'chua' && (
        <g strokeLinecap="round" fill="none">
          {([['#3a2412', 7.4], ['#fff6e2', 4.2]] as const).map(([c, w]) => (
            <path key={c} d="M6 34Q18 22 40 32M9 41Q22 28 41 40M8 26Q22 34 38 22" stroke={c} strokeWidth={w} />
          ))}
          {([['#3a2412', 7.4], ['#f28a2e', 4.2]] as const).map(([c, w]) => (
            <path key={c} d="M8 38Q24 40 36 27M12 29Q26 26 38 37" stroke={c} strokeWidth={w} />
          ))}
          <path d="M24 26C22 18 25 12 24 6M24 17C17 17 15 12 16 8 21 8 24 12 24 17ZM24 13C31 14 34 9 33 5 28 4 24 8 24 13Z" fill="#6fb04a" {...line} strokeWidth={2} />
        </g>
      )}
      {id === 'ot' && (
        <g {...line}>
          <path d="M37 11C42 25 27 41 7 40 21 35 24 25 25 14 28 8 34 7 37 11Z" fill="#dd2f23" />
          <path d="M25 14c2-6 9-8 12-3 2-1 2-6 5-7" fill="none" stroke={INK} strokeWidth="6" />
          <path d="M25 14c2-6 9-8 12-3 2-1 2-6 5-7" fill="none" stroke="#5e9c3c" strokeWidth="3" />
          <path d="M31 17c1 8-5 14-11 18" fill="none" stroke="#ff8d7e" />
        </g>
      )}
      {id === 'cafe' && (
        <g {...line}>
          <path d="m31 3-5 13" stroke="#3aa0a8" strokeWidth="4" />
          <path d="M10 14h28l-4 27a4 4 0 0 1-4 3H18a4 4 0 0 1-4-3Z" fill="#f7f1e6" />
          <path d="M12 21h24l-2 14H14Z" fill="#7a4526" stroke="none" />
          <path d="M14 35h20l-1 6H15Z" fill="#fff3d9" stroke="none" />
          <path d="M16 22h7v7h-7ZM26 25h6v6h-6Z" fill="#c99a74" stroke="#e8cdb2" strokeWidth="1.2" />
          <path d="M10 14h28l-4 27a4 4 0 0 1-4 3H18a4 4 0 0 1-4-3Z" fill="none" />
        </g>
      )}
      {id === 'banh' && (
        <g transform="rotate(-24 24 24)" {...line}>
          <path d="M3 25C5 14 14 13 24 13s19 1 21 12c-2 9-11 10-21 10S5 34 3 25Z" fill="#e3a04c" />
          <path d="M12 17q4 5 3 13M21 15q4 6 3 16M30 15q4 6 3 15" fill="none" stroke="#fbe0a8" strokeWidth="3.4" />
        </g>
      )}
    </svg>
  )
})

const CRUST: Record<Done, [string, string, string]> = { mem: ['#f2cf95', '#fff1cf', '#fff4dc'], gion: ['#dc9238', '#fbdc9c', '#fff0c9'], chay: ['#43352d', '#6d594c', '#8a7565'] }

/** Ổ trên than, nhìn từ trên xuống */
export function LoafTop({ t }: { t: number }) {
  const d = toastOf(t)
  const [c, cut] = CRUST[d]
  return (
    <svg viewBox="0 0 100 44" className={'bm-loaf ' + d} aria-hidden>
      <path d="M4 23C6 8 24 6 50 6s44 2 46 17c-2 14-20 16-46 16S6 37 4 23Z" fill={c} {...line} strokeWidth="3" />
      <path d="M24 11q8 9 5 23M42 8q9 12 6 28M61 9q8 11 5 26" fill="none" stroke={cut} strokeWidth="6" strokeLinecap="round" />
      <path d="M14 14q10-5 26-5" fill="none" stroke="#fff" opacity={d === 'chay' ? 0.1 : 0.45} strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

export function EggPan({ t }: { t: number | null }) {
  const raw = t !== null && t < EGG
  const burnt = t !== null && t >= EGG_BURN
  return (
    <svg viewBox="0 0 84 60" className="bm-pansvg" aria-hidden>
      <path d="M58 34 82 48" stroke={INK} strokeWidth="11" strokeLinecap="round" />
      <path d="M58 34 82 48" stroke="#6a4a33" strokeWidth="6" strokeLinecap="round" />
      <ellipse cx="34" cy="30" rx="31" ry="25" fill="#4c5157" {...line} strokeWidth="3" />
      <ellipse cx="34" cy="28" rx="25" ry="19" fill="#33373c" />
      {t === null ? (
        <path d="M18 22q8-8 18-7" fill="none" stroke="#7c848c" strokeWidth="3" strokeLinecap="round" />
      ) : (
        <g>
          <path d="M14 31C10 21 20 19 25 14s16-2 18 4 11 8 8 15-10 5-15 9-19-1-22-11Z" fill={burnt ? '#5b4636' : raw ? '#ffffffa8' : '#fffdf4'} stroke={burnt ? '#241a13' : raw ? '#ffffff' : '#c98a3a'} strokeWidth="2.4" />
          <circle cx="32" cy="28" r="8" fill={burnt ? '#2e221a' : raw ? '#ffcf5c' : '#ffab1f'} stroke={burnt ? '#1a120c' : '#d9791a'} strokeWidth="1.6" />
        </g>
      )}
    </svg>
  )
}

const hatch = [40, 74, 108, 142, 176, 210]
/** Ổ đang làm trên thớt: nửa trên bật ra sau, nhân xếp lớp, mép dưới che phía trước */
export function OpenLoaf({ toast, tops }: { toast: Done; tops: Top[] }) {
  const [crust, cut, crumb] = CRUST[toast]
  const on = (t: Top) => tops.includes(t)
  return (
    <svg viewBox="0 0 260 132" className="bm-open" aria-hidden>
      <ellipse cx="130" cy="117" rx="112" ry="11" fill="#0002" />
      <path d="M14 58C18 20 62 10 130 10s112 10 116 48c-10 14-52 18-116 18S24 72 14 58Z" fill={crust} {...line} strokeWidth="3.4" />
      <path d="M26 57C34 30 74 22 130 22s96 8 104 35c-14 9-50 12-104 12S40 66 26 57Z" fill={crumb} stroke={cut} strokeWidth="3" />
      <path d="M62 44h.1M96 34h.1M128 48h.1M160 34h.1M194 45h.1M78 56h.1M178 57h.1" stroke={cut} strokeWidth="6" strokeLinecap="round" />
      {on('pate') && <path className="bm-in" d="M32 60c14-22 40-12 58-20s40 6 60 0 58 2 76 20c-10 14-180 14-194 0Z" fill="#9c5a3c" stroke="#74402a" strokeWidth="2" />}
      {on('cha') && (
        <g className="bm-in">
          {hatch.map((x) => (
            <g key={x}>
              <ellipse cx={x + 6} cy="58" rx="23" ry="20" fill="#f3c9ae" stroke="#7c9a4a" strokeWidth="3" />
              <ellipse cx={x + 6} cy="58" rx="24.5" ry="21.5" fill="none" stroke={INK} strokeWidth="1.6" />
            </g>
          ))}
        </g>
      )}
      {on('xiu') && (
        <g className="bm-in" {...line}>
          {[62, 104, 148, 190].map((x) => (
            <g key={x}>
              <circle cx={x} cy="60" r="21" fill="#b9623c" />
              <path d={`M${x - 10} 52q5-9 14-7`} fill="none" stroke="#eba783" strokeWidth="3.4" />
            </g>
          ))}
          <path d="M44 70q86 16 168 0" fill="none" stroke="#d9532c" strokeWidth="7" />
        </g>
      )}
      {on('trung') && (
        <g className="bm-in" {...line}>
          <path d="M58 66c-6-16 12-22 34-24s34-8 62-2 48 8 48 24-30 16-64 16-74 0-80-14Z" fill="#fffdf4" />
          <circle cx="128" cy="58" r="14" fill="#ffab1f" />
          <path d="M121 53q4-6 10-5" fill="none" stroke="#ffe6a3" strokeWidth="3" />
        </g>
      )}
      {on('chua') && (
        <g className="bm-in" fill="none" strokeLinecap="round">
          {[INK, null].map((o, k) =>
            hatch.map((x, i) => <path key={k + '-' + i} d={`M${x - 14} ${80 - (i % 2) * 6}q18-${20 - (i % 3) * 5} 38-2`} stroke={o ?? (i % 2 ? '#f28a2e' : '#fff6e2')} strokeWidth={o ? 9 : 5.4} />),
          )}
          {[56, 120, 186].map((x) => (
            <path key={x} d={`M${x} 78q-2-14 4-22M${x + 2} 66q-11-1-12-10 10 0 12 10ZM${x + 3} 62q10-1 10-11-9 1-10 11Z`} fill="#6fb04a" {...line} strokeWidth={1.8} />
          ))}
        </g>
      )}
      {on('ot') && (
        <g className="bm-in" {...line} strokeWidth="2">
          {[52, 92, 146, 206].map((x, i) => (
            <g key={x}>
              <ellipse cx={x} cy={76 - (i % 2) * 9} rx="8" ry="6" fill="#dd2f23" />
              <ellipse cx={x} cy={76 - (i % 2) * 9} rx="3" ry="2" fill="#ffd9a8" stroke="none" />
            </g>
          ))}
        </g>
      )}
      <path d="M12 76c14 12 60 14 118 14s104-2 118-14c4 28-38 42-118 42S8 104 12 76Z" fill={crust} {...line} strokeWidth="3.4" />
      <path d="M64 97q10 5 12 14M108 100q9 5 10 15M152 100q9 5 10 14M196 96q8 5 8 13" fill="none" stroke={cut} strokeWidth="6" strokeLinecap="round" />
    </svg>
  )
}

/** Khách đứng sau quầy */
export const Person = memo(function Person({ look, shirt, mood, apron }: { look: Look; shirt: string; mood: Mood; apron?: string }) {
  return (
    <svg viewBox="-52 -64 104 124" className="bm-person" aria-hidden>
      <path d="M-44 62C-46 34 -30 22 0 22s46 12 44 40Z" fill={shirt} {...line} strokeWidth="3.4" />
      {apron ? <path d="M-22 62V34q22 9 44 0V62Z" fill={apron} {...line} strokeWidth="3" /> : <path d="M-10 23q10 10 20 0" fill="none" {...line} strokeWidth="3" />}
      <path d="M-29 46v16M29 46v16" {...line} strokeWidth="3" />
      <HeadArt look={look} accent={shirt} mood={mood} />
    </svg>
  )
})

export const Rooster = () => (
  <svg viewBox="0 0 80 72" aria-hidden>
    <g {...line} strokeWidth="3">
      <path d="M34 58v9h-7M46 58v9h8" fill="none" stroke="#d98a1c" strokeWidth="4" />
      <path d="M20 40C2 36 2 16 12 10c0 8 6 9 10 14" fill="#2f6d5c" />
      <path d="M18 34c4-12 18-6 26-10 4-14 22-14 23 0 0 20-8 35-28 35-16 0-24-12-21-25Z" fill="#d2603a" />
      <path d="M44 24c4-14 22-14 23 0-2 14-20 16-23 0Z" fill="#f0a045" />
      <path d="M48 13c-2-9 5-9 6-4 1-7 8-6 7 0 5-4 8 2 4 7" fill="#dd2f23" />
      <path d="m67 21 11 4-11 5Z" fill="#ffc83d" />
      <path d="M64 30q5 8-1 9-4-3-2-9" fill="#dd2f23" />
      <path d="M26 40q10 10 20 0" fill="none" />
    </g>
    <circle cx="58" cy="21" r="3" fill={INK} />
  </svg>
)

/** Mái hiên có tên quán */
export function Awning({ name }: { name: string }) {
  return (
    <div className="bm-awning">
      <b>Bánh mì {name.trim() || 'Đầu Hẻm'}</b>
    </div>
  )
}

/** Con hẻm phía trước quán. Phần giữa 600 đơn vị là phần thấy trên điện thoại */
export const Street = memo(function Street({ cold, wet }: { cold?: boolean; wet?: boolean }) {
  const sky = wet ? ['#8ea3ad', '#c9d0cd'] : cold ? ['#b9c9cf', '#eadfcf'] : ['#8fcbd6', '#ffe9bd']
  const house = (x: number, w: number, top: number, wall: string, door: string, k: number) => (
    <g key={x} {...line} strokeWidth="3">
      <path d={`M${x} 330V${top}h${w}v${330 - top}Z`} fill={wall} />
      <path d={`M${x - 6} ${top}h${w + 12}v-14h-${w + 12}Z`} fill="#8b5a42" />
      <path d={`M${x + 16} ${top + 22}h34v38h-34ZM${x + w - 50} ${top + 22}h34v38h-34Z`} fill={door} />
      <path d={`M${x + 33} ${top + 22}v38M${x + w - 33} ${top + 22}v38`} strokeWidth="2" />
      {k % 2 === 0 ? (
        <>
          <path d={`M${x + 10} ${top + 74}h${w - 20}v22h-${w - 20}Z`} fill="#f7f0df" />
          <path d={`M${x + 24} ${top + 74}v22M${x + 42} ${top + 74}v22M${x + 60} ${top + 74}v22M${x + 78} ${top + 74}v22`} strokeWidth="2" />
          <path d={`M${x + 8} ${top + 74}c4-16 14-8 20-12s14 6 20 2 10 2 12 10Z`} fill="#e0559a" strokeWidth="2.4" />
        </>
      ) : (
        <path d={`M${x + 14} ${top + 80}h${w - 28}l10 22h-${w - 8}Z`} fill={k % 3 ? '#4f9a8a' : '#d9573f'} />
      )}
      <path d={`M${x + w / 2 - 20} 330v-${74}h40v74Z`} fill={door} />
    </g>
  )
  return (
    <svg viewBox="0 0 1200 420" preserveAspectRatio="xMidYMax slice" className="bm-street" aria-hidden>
      <defs>
        <linearGradient id="bm-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={sky[0]} />
          <stop offset=".75" stopColor={sky[1]} />
        </linearGradient>
      </defs>
      <rect width="1200" height="420" fill="url(#bm-sky)" />
      {!wet && <circle cx="742" cy="96" r="38" fill="#fff3c4" opacity=".9" />}
      <g fill="#fff" opacity=".7">
        <path d="M330 92q10-26 38-18 18-20 40 0 28-4 28 18Z" />
        <path d="M850 66q8-20 30-14 14-16 32 0 22-2 22 14Z" />
      </g>
      {house(20, 150, 120, '#e8c27c', '#5d8a86', 0)}
      {house(182, 130, 84, '#c9dcc4', '#a9694b', 1)}
      {house(324, 136, 140, '#f0d9b0', '#477a94', 2)}
      {house(474, 118, 100, '#e7a78c', '#5f7f5a', 3)}
      {house(690, 128, 126, '#f3e0a4', '#a85f4a', 4)}
      {house(832, 140, 90, '#bcd3da', '#8a5a43', 5)}
      {house(986, 180, 130, '#edc9a2', '#4e8a7b', 6)}
      <path d="M592 330V170h98v160Z" fill="#fff" opacity=".28" />
      <g {...line} strokeWidth="3">
        <path d="M634 336V40h13v296Z" fill="#a8a39a" />
        <path d="M606 60h70v9h-70ZM612 84h58v8h-58Z" fill="#7d5a40" />
        <path d="M650 108h24v30h-24Z" fill="#c8ccca" />
      </g>
      <g fill="none" stroke={INK} strokeWidth="2.4" opacity=".75">
        <path d="M0 60Q320 120 612 62T1200 40M0 84Q300 136 616 86T1200 74M0 44Q340 100 670 62T1200 22" />
        <path d="M618 92q22 34 50 2M614 70q30 40 60 0" />
      </g>
      <path d="M0 326h1200v94H0Z" fill={wet ? '#8d8a86' : '#cdb898'} />
      <path d="M0 326h1200" {...line} strokeWidth="3" />
      <path d="M40 352h110M260 372h150M560 350h90M760 376h140M1000 352h120" stroke={wet ? '#b9c4c8' : '#b89f7c'} strokeWidth="5" strokeLinecap="round" />
      <g {...line} strokeWidth="3" transform="translate(842 268)">
        <circle cx="18" cy="70" r="20" fill="#3d3d40" />
        <circle cx="104" cy="70" r="20" fill="#3d3d40" />
        <circle cx="18" cy="70" r="8" fill="#d8d8d4" />
        <circle cx="104" cy="70" r="8" fill="#d8d8d4" />
        <path d="M14 58c2-20 24-24 42-20l14 14 14-30h10l12 40c-8 0-14 10-26 10H36c-4-10-12-14-22-14Z" fill="#c9443a" />
        <path d="M22 32h38c4 6 0 10-4 10H26Z" fill="#4a3528" />
        <path d="m84 22-8-10h-8M92 20l6-8" fill="none" />
      </g>
      <g {...line} strokeWidth="3" transform="translate(356 270)">
        <path d="M0 40h44l-6 34H6Z" fill="#b9603d" />
        <path d="M22 40C-4 34-8 8 2 0c12 4 18 16 20 40 2-28 8-44 22-48 8 14 4 42-22 48Z" fill="#5b9a4b" />
      </g>
    </svg>
  )
})
