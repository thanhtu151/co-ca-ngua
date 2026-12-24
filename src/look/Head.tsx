// Đầu nhân vật bằng SVG
import { lookOf, type Look } from './look'
import { INK, hatLift, headLayers, markTurn, type Mood, type Part } from './shapes'

const draw = (list: Part[]) =>
  list.map((p, i) => <path key={i} d={p.d} fill={p.f ?? 'none'} stroke={p.s === null ? 'none' : (p.s ?? INK)} strokeWidth={p.w ?? 3.6} opacity={p.o} />)

/** Nhóm SVG, tâm đầu ở gốc, nửa bề ngang 29. `strain`: vẽ cả hai kiểu mắt để CSS của Kéo Co đổi qua lại */
export function HeadArt({ look, accent, mood = 'ok', turn = 0, bare, strain }: { look: Look; accent: string; mood?: Mood; turn?: number; bare?: boolean; strain?: boolean }) {
  const h = headLayers(look, accent, mood)
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      {draw(h.base)}
      <g transform={`translate(${markTurn(look, turn * 29)} 0)`}>{draw(h.mark)}</g>
      <g transform={`translate(${turn * 29} 0)`}>
        {strain ? (
          <>
            <g className="kc-eyes-open">{draw(h.eyes)}</g>
            <g className="kc-eyes-shut">{draw(headLayers(look, accent, 'effort').eyes)}</g>
          </>
        ) : (
          draw(h.eyes)
        )}
        {draw(h.mouth)}
        {draw(h.worn)}
      </g>
      {!bare && <g transform={`translate(0 ${hatLift(look)})`}>{draw(h.hat)}</g>}
    </g>
  )
}

export function HeadIcon({ look, accent, size, mood }: { look: Look; accent: string; size: number; mood?: Mood }) {
  return (
    <svg className="lk-icon" viewBox="-46 -62 92 92" width={size} height={size} aria-hidden>
      <HeadArt look={look} accent={accent} mood={mood} />
    </svg>
  )
}

/** Hình nhỏ cạnh tên ở các game không vẽ người chơi; người chưa chọn nhân vật thì hiện `none` như cũ */
export function SeatHead({ seat, accent, size, none = null }: { seat: number; accent: string; size: number; none?: React.ReactNode }) {
  const look = lookOf(seat)
  return look ? <HeadIcon look={look} accent={accent} size={size} /> : none
}
