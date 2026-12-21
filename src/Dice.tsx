import { useEffect, useRef, useState } from 'react'
import { sfx } from './sound'

const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
}

export function DieFace({ value, color, size = 64, className = '' }: { value: number; color?: string; size?: number; className?: string }) {
  return (
    <div className={'die ' + className} style={{ width: size, height: size, ['--pip' as string]: value === 1 ? '#E2483D' : color || '#2b2b2b' }}>
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className={PIPS[value]?.includes(i) ? 'pip on' : 'pip'} />
      ))}
    </div>
  )
}

// mặt nào hướng ra trước ứng với góc quay của khối
const FACE_ROT: Record<number, [number, number]> = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 5: [-90, 0], 2: [90, 0] }

export function Dice({ value, seq, color, size = 76, bonus: isBonus }: { value: number; seq: number; color?: string; size?: number; bonus?: boolean }) {
  const lastSeq = useRef(seq)
  const spins = useRef(0)
  const [rot, setRot] = useState<[number, number]>(FACE_ROT[value || 6])
  const [rolling, setRolling] = useState(false)
  const [bonus, setBonus] = useState(0)
  useEffect(() => {
    if (!value) return
    if (seq === lastSeq.current) {
      setRot((r) => (rolling ? r : [FACE_ROT[value][0] + spins.current * 360, FACE_ROT[value][1] + spins.current * 360]))
      return
    }
    lastSeq.current = seq
    spins.current += 2
    const [x, y] = FACE_ROT[value]
    setRot([x + spins.current * 360, y + spins.current * 360])
    setRolling(true)
    sfx.roll()
    const t = setTimeout(() => {
      setRolling(false)
      if (isBonus ?? value === 6) setBonus(seq)
    }, 900)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq, value])
  const h = size / 2
  const faces: [number, string][] = [
    [1, `translateZ(${h}px)`],
    [6, `rotateY(180deg) translateZ(${h}px)`],
    [3, `rotateY(90deg) translateZ(${h}px)`],
    [4, `rotateY(-90deg) translateZ(${h}px)`],
    [5, `rotateX(90deg) translateZ(${h}px)`],
    [2, `rotateX(-90deg) translateZ(${h}px)`],
  ]
  return (
    <div className={'dice3d' + (rolling ? ' rolling' : '')} style={{ width: size, height: size }} data-value={rolling ? '' : value}>
      <div className="cube" style={{ transform: `rotateX(${rot[0]}deg) rotateY(${rot[1]}deg)` }}>
        {faces.map(([v, tr]) => (
          <div key={v} className="face" style={{ transform: tr }}>
            <DieFace value={v} color={color} size={size} />
          </div>
        ))}
      </div>
      <div className="dice-shadow" />
      {bonus > 0 && (
        <div key={bonus} className="bonus-pop" onAnimationEnd={() => setBonus(0)}>
          Thêm lượt
        </div>
      )}
    </div>
  )
}
