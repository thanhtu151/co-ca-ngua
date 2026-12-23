import { setMusic, useMusicOn } from './music'

/** Nút bật tắt nhạc nền. `corner`: nằm cạnh nút chế độ tối ở góc trang chủ, không thì nằm trong thanh trên của phòng */
export function MusicButton({ corner }: { corner?: boolean }) {
  const on = useMusicOn()
  return (
    <button
      type="button"
      className={'btn sm music-btn ' + (corner ? 'corner' : 'ghost') + (on ? '' : ' off')}
      onClick={() => setMusic(!on)}
      title={on ? 'Tắt nhạc nền' : 'Bật nhạc nền'}
      aria-label="Nhạc nền"
      aria-pressed={on}
    >
      <span aria-hidden>🎵</span>
    </button>
  )
}
