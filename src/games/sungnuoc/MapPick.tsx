// Chọn bản đồ ở phòng chờ: hình thu nhỏ vẽ bằng đúng nét vẽ trên sân.
import { useEffect, useRef } from 'react'
import { PAD, preview } from './art'
import { H, MAPS, W, type Field } from './map'
import './sungnuoc.css'

const PX = 148
const PY = Math.round((PX * (H + PAD * 2)) / (W + PAD * 2))

function Thumb({ map }: { map: Field }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const g = ref.current?.getContext('2d')
    if (!g) return
    const k = (PX * 2) / (W + PAD * 2)
    g.setTransform(k, 0, 0, k, 0, 0)
    preview(g, map)
  }, [map])
  return <canvas ref={ref} width={PX * 2} height={PY * 2} aria-hidden />
}

interface Props {
  value: unknown // số thứ tự bản đồ, không phải số thì đổi ngẫu nhiên mỗi trận
  disabled: boolean
  /** Còn người mở trang bản cũ, chỉ chơi được Xóm Nhỏ */
  stale: boolean
  onPick(map: number | 'mix'): void
}
export function MapPick({ value, disabled, stale, onPick }: Props) {
  const at = typeof value === 'number' && MAPS[value] ? value : 'mix'
  return (
    <div className="sn-maps" role="radiogroup" aria-label="Bản đồ">
      <button type="button" role="radio" aria-checked={at === 'mix'} disabled={disabled} onClick={() => onPick('mix')}>
        <span className="sn-mix" aria-hidden>
          🎲
        </span>
        Đổi mỗi trận
      </button>
      {MAPS.map((m) => (
        <button key={m.id} type="button" role="radio" aria-checked={at === m.id} disabled={disabled} onClick={() => onPick(m.id)}>
          <Thumb map={m} />
          {m.name}
        </button>
      ))}
      <p>{stale ? 'Có người chưa tải lại trang nên trận tới chơi ở Xóm Nhỏ. Tải lại trang là có đủ bản đồ.' : at === 'mix' ? 'Mỗi trận sang một nơi khác, không lặp lại nơi vừa chơi.' : MAPS[at].tip}</p>
    </div>
  )
}
