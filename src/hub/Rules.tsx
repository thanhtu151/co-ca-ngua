// Khung "Luật chơi" chung cho mọi game: vài ý ngắn có hình đọc trong vài giây, phần còn lại nằm trong mục xem thêm
import type { ReactNode } from 'react'

/** Chữ thường, hoặc [máy tính, điện thoại] khi hai bên bấm khác nhau */
type Say = string | [pc: string, phone: string]

export interface Guide {
  /** Tối đa bốn ý: hình, tên ý, một câu */
  cards: [ReactNode, string, Say][]
  /** Chi tiết, đóng sẵn */
  more: { head?: string; items: Say[] }[]
  /** Dòng ghi nguồn hoặc lưu ý phải luôn thấy */
  foot?: ReactNode
}

const say = (s: Say) => (typeof s === 'string' ? s : s[matchMedia('(pointer: coarse)').matches ? 1 : 0])

export function Rules({ guide }: { guide: Guide }) {
  return (
    <div className="guide">
      <ol>
        {guide.cards.map(([pic, head, text]) => (
          <li key={head}>
            <span className="guide-pic" aria-hidden="true">{pic}</span>
            <p>
              <b>{head}</b> {say(text)}
            </p>
          </li>
        ))}
      </ol>
      <details>
        <summary>Xem thêm</summary>
        {guide.more.map(({ head, items }, i) => (
          <div key={i}>
            {head && <h4>{head}</h4>}
            <ul>
              {items.map((t, j) => (
                <li key={j}>{say(t)}</li>
              ))}
            </ul>
          </div>
        ))}
      </details>
      {guide.foot && <small>{guide.foot}</small>}
    </div>
  )
}
