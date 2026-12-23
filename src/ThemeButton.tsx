import { setDark, useDark } from './dark'

/** Nút bật tắt chế độ tối. `corner`: nằm góc trên bên phải trang chủ, không thì nằm trong thanh trên của phòng */
export function ThemeButton({ corner }: { corner?: boolean }) {
  const dark = useDark()
  return (
    <button
      type="button"
      className={'btn sm theme-btn ' + (corner ? 'corner' : 'ghost')}
      onClick={() => setDark(!dark)}
      title={dark ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'}
      aria-label="Chế độ tối"
      aria-pressed={dark}
    >
      {dark ? '☀️' : '🌙'}
    </button>
  )
}
