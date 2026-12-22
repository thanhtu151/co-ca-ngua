// Từ điển hai tiếng cho game Nối Từ. Dữ liệu ở public/tu-dien (giấy phép GPL, xem GIAY-PHEP.txt),
// tải riêng khi mở game để không làm nặng các trang khác.
const TONES = /[\u0300\u0301\u0303\u0309\u0323]/g

/** Khoá so sánh một tiếng: bỏ khác biệt chỗ đặt dấu (hoà = hòa) và i/y cuối (kĩ = kỹ) */
export function sylKey(s: string): string {
  const d = s.trim().toLowerCase().normalize('NFD')
  const tone = (d.match(TONES) || []).join('')
  const b = d.replace(TONES, '').normalize('NFC')
  return (/^(h|k|l|m|s|t|qu)y$/.test(b) ? b.slice(0, -1) + 'i' : b) + tone
}

/** Bỏ hết dấu, để gõ không dấu vẫn chơi được */
export function bare(s: string): string {
  return s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')
}

export interface Dict {
  words: string[]
  common: number // các từ có số thứ tự nhỏ hơn mức này là từ thông dụng
  first: Map<string, number[]> // khoá tiếng đầu → số thứ tự từ, từ thông dụng trước
}

let dict: Dict | null = null
let loading: Promise<void> | null = null

export function parseDict(text: string): Dict {
  // file có thể bị đổi sang CRLF (git trên Windows): bỏ \r trước khi tách
  const [a, b = ''] = text.replace(/\r/g, '').split('\n#\n')
  const common = a.split('\n').filter(Boolean)
  const words = common.concat(b.split('\n').filter(Boolean))
  const first = new Map<string, number[]>()
  const memo = new Map<string, string>()
  words.forEach((w, i) => {
    const s = w.slice(0, w.indexOf(' '))
    let k = memo.get(s)
    if (k === undefined) memo.set(s, (k = sylKey(s)))
    const l = first.get(k)
    if (l) l.push(i)
    else first.set(k, [i])
  })
  return { words, common: common.length, first }
}

export function setDict(d: Dict | null) {
  dict = d
}
export function getDict(): Dict | null {
  return dict
}

/** Tải từ điển một lần; hỏng thì lần gọi sau tải lại */
export function loadDict(): Promise<void> {
  if (dict) return Promise.resolve()
  loading ??= fetch('/tu-dien/noi-tu.txt')
    .then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status)
      return r.text()
    })
    .then((t) => {
      // máy chủ trả nhầm trang web thay cho file từ điển
      if (t.startsWith('<')) throw new Error('Sai file từ điển')
      dict = parseDict(t)
    })
    .catch((e) => {
      loading = null
      throw e
    })
  return loading
}
