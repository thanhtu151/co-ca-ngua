// Các lựa chọn của chủ phòng trước khi vào ván. Thêm lựa chọn cho một game = thêm một dòng vào bảng OPTIONS.
import { MAX_GSEATS, type GameKind, type GRoom } from '../net/groom'
import { ROUND_CHOICES as BN_ROUND_CHOICES, DEFAULT_ROUNDS as BN_ROUNDS } from '../games/bancung'
import { DEFAULT_TURNS, TURN_CHOICES } from '../games/banbi'
import { bankerModeOf } from '../games/baucua'
import { DEFAULT_LEVEL as CL_LEVEL, DEFAULT_TARGET, LEVELS as CL_LEVELS, TARGETS } from '../games/caulong'
import { DEFAULT_LEVEL as CT_LEVEL, DEFAULT_MINUTES as CT_MINUTES, LEVELS as CT_LEVELS, TIME_CHOICES } from '../games/cotuong'
import { CV_LEVELS, CV_SIDES, CV_TIMES, DEFAULT_TIME } from '../games/covua'
import { CO_DEFAULT_NEED, CO_NEEDS } from '../games/cuopco'
import { CLUE_CHOICES, DEFAULT_CLUE, DEFAULT_TALK, TALK_CHOICES, TOPICS, spyCount } from '../games/giandiep'
import { SOLO_MAX } from '../games/keoco'
import { DEFAULT_ROUNDS as NM_ROUNDS, ROUNDS as NM_ROUND_CHOICES } from '../games/nammuoi'
import { DEFAULT_MINUTES as SN_MINUTES, MINUTES as SN_CHOICES } from '../games/sungnuoc'
import { DEFAULT_MINUTES as TL_MINUTES, MINUTES as TL_CHOICES } from '../games/tatlon'
import { DEFAULT_ROUNDS as TP_ROUNDS, ROUND_CHOICES as TP_ROUND_CHOICES } from '../games/tiphu'
import { DEFAULT_ROUNDS as XD_ROUNDS, ROUND_CHOICES as XD_ROUND_CHOICES } from '../games/xidach'

type Value = string | number
interface Option {
  label: string
  key: string // tên trong room.opts
  def: Value // là số thì lựa chọn được lưu dưới dạng số
  choices: { value: Value; text: string; off?: boolean }[]
  /** Hiểu giá trị đang lưu (kể cả của bản cũ) thành một lựa chọn trong danh sách */
  read?(saved: unknown): Value
  /** Việc phải làm cùng lúc với đổi lựa chọn; trả false nếu lúc này không đổi được */
  prepare?(r: GRoom, v: Value): boolean
}

const each = (list: readonly number[], text: (n: number) => string) => list.map((value) => ({ value, text: text(value) }))
const named = (list: readonly (readonly [Value, string])[]) => list.map(([value, text]) => ({ value, text }))
const teamOrSolo = (rest: Value, other: Value) => (saved: unknown) => (saved === other ? other : rest)

/** Đấu đơn chỉ có 4 ghế: dồn mọi người về 4 ghế đầu */
function squeeze(r: GRoom, mode: Value): boolean {
  if (mode !== 'solo') return true
  const sat = r.seats.filter(Boolean)
  if (sat.length > SOLO_MAX) return false
  if (r.seats.slice(SOLO_MAX).some(Boolean)) r.seats = [...sat, ...Array(MAX_GSEATS - sat.length).fill(null)]
  return true
}

const OPTIONS: Partial<Record<GameKind, (room: GRoom, seated: GRoom['seats']) => Option[]>> = {
  vedoan: () => [
    { label: 'Số vòng', key: 'rounds', def: 2, choices: each([1, 2, 3], (n) => `${n} vòng`) },
    { label: 'Thời gian vẽ', key: 'drawSeconds', def: 80, choices: each([60, 80, 100], (n) => `${n} giây`) },
  ],
  doannhac: (room) => {
    const listen = (room.opts.deck || 'listen') === 'listen'
    return [
      { label: listen ? 'Số bài' : 'Số vòng', key: 'rounds', def: 2, choices: each([1, 2, 3], (n) => (listen ? `${n * 5} bài` : `${n} vòng`)) },
      { label: 'Mỗi lượt', key: 'playSeconds', def: 60, choices: each([45, 60, 75], (n) => `${n} giây`) },
      {
        label: 'Kiểu bài', key: 'deck', def: 'listen',
        choices: named([
          ['listen', 'Nghe và đoán (game tự phát nhạc)'], ['tune', 'Tự gõ đàn cho cả phòng đoán'], ['emoji', 'Nhạc trẻ (đàn tự do, xếp hình)'],
          ['mix', 'Trộn cả hai'], ['host', 'Quản trò mở nhạc (loa hoặc gọi nhóm)'],
        ]),
      },
    ]
  },
  baucua: () => [
    { label: 'Số ván', key: 'rounds', def: 10, choices: each([5, 10, 15], (n) => `${n} ván`) },
    {
      label: 'Nhà cái', key: 'banker', def: 'claim', read: bankerModeOf,
      choices: named([['claim', 'Giành cái mỗi ván'], ['rotate', 'Xoay vòng theo ghế'], ['none', 'Không có, nhà chung trả']]),
    },
  ],
  xidach: () => [
    { label: 'Số ván', key: 'rounds', def: XD_ROUNDS, choices: each(XD_ROUND_CHOICES, (n) => `${n} ván`) },
    { label: 'Nhà cái', key: 'banker', def: 'rotate', choices: named([['rotate', 'Xoay vòng mỗi ván'], ['steal', 'Được xì dách thì giành cái']]) },
  ],
  keoco: (_, seated) => [
    {
      label: 'Kiểu chơi', key: 'mode', def: 'team', read: teamOrSolo('team', 'solo'), prepare: squeeze,
      choices: [
        { value: 'team', text: 'Đấu đội (2–8 người)' },
        { value: 'solo', text: 'Đấu đơn (2–4 người)', off: seated.filter(Boolean).length > SOLO_MAX },
      ],
    },
    { label: 'Thắng trận khi', key: 'need', def: 2, choices: each([1, 2, 3], (n) => `thắng ${n} hiệp`) },
  ],
  baobo: () => [{ label: 'Số chặng', key: 'rounds', def: 3, choices: each([1, 3, 5], (n) => `${n} chặng`) }],
  bancung: () => [{ label: 'Số vòng', key: 'rounds', def: BN_ROUNDS, choices: each(BN_ROUND_CHOICES, (n) => `${n} vòng`) }],
  noitu: () => [
    { label: 'Mỗi lượt', key: 'seconds', def: 12, choices: each([8, 12, 16], (n) => `${n} giây`) },
    { label: 'Số tim', key: 'hearts', def: 2, choices: each([1, 2, 3], (n) => `${n} tim`) },
  ],
  tiphu: () => [{ label: 'Độ dài ván', key: 'rounds', def: TP_ROUNDS, choices: each(TP_ROUND_CHOICES, (n) => `${n} vòng`) }],
  covua: (_, seated) => [
    { label: 'Mỗi bên có', key: 'time', def: DEFAULT_TIME, choices: CV_TIMES.map((t) => ({ value: t.id, text: t.name })) },
    { label: 'Ván đầu cầm Trắng', key: 'side', def: 'random', choices: named(CV_SIDES) },
    ...(seated.some((s) => s?.bot) ? [{ label: 'Mức của máy', key: 'level', def: 'normal', choices: named(CV_LEVELS) }] : []),
  ],
  cotuong: (_, seated) => [
    seated.some((s) => s?.bot)
      ? { label: 'Máy chơi', key: 'level', def: CT_LEVEL, choices: CT_LEVELS.map((l) => ({ value: l.id, text: l.name })) }
      : { label: 'Mỗi bên', key: 'minutes', def: CT_MINUTES, choices: each(TIME_CHOICES, (n) => (n ? `${n} phút` : 'Không tính giờ')) },
    { label: 'Cầm Đỏ đi trước', key: 'first', def: 'random', choices: named([['random', 'Bốc thăm'], ['host', 'Chủ phòng'], ['guest', 'Người còn lại']]) },
  ],
  datbom: () => [{ label: 'Thắng trận khi', key: 'need', def: 2, choices: each([1, 2, 3], (n) => `thắng ${n} hiệp`) }],
  sungnuoc: () => [
    { label: 'Kiểu chơi', key: 'mode', def: 'solo', read: teamOrSolo('solo', 'team'), choices: named([['solo', 'Mạnh ai nấy bắn'], ['team', 'Chia hai đội']]) },
    { label: 'Thời gian trận', key: 'minutes', def: SN_MINUTES, choices: each(SN_CHOICES, (n) => `${n} phút`) },
  ],
  tatlon: () => [{ label: 'Thời gian trận', key: 'minutes', def: TL_MINUTES, choices: each(TL_CHOICES, (n) => `${n} phút`) }],
  caulong: () => [
    { label: 'Sân', key: 'mode', def: 'double', choices: named([['double', 'Đánh đôi (4 người)'], ['single', 'Đánh đơn (2 người)']]) },
    { label: 'Thắng khi', key: 'target', def: DEFAULT_TARGET, choices: each(TARGETS, (n) => `chạm ${n} điểm`) },
    { label: 'Sức máy', key: 'level', def: CL_LEVEL, choices: CL_LEVELS.map((text, value) => ({ value, text })) },
    { label: 'Tự chạy đón cầu', key: 'auto', def: 1, choices: named([[1, 'Ai muốn thì bật'], [0, 'Không cho dùng']]) },
  ],
  cuopco: () => [{ label: 'Thắng trận khi', key: 'need', def: CO_DEFAULT_NEED, choices: each(CO_NEEDS, (n) => `được ${n} điểm`) }],
  banbi: () => [{ label: 'Số lượt mỗi người', key: 'turns', def: DEFAULT_TURNS, choices: each(TURN_CHOICES, (n) => `${n} lượt`) }],
  nammuoi: () => [{ label: 'Số lượt đi tìm', key: 'rounds', def: NM_ROUNDS, choices: each(NM_ROUND_CHOICES, (n) => `${n} lượt`) }],
  masoi: () => [{ label: 'Thời gian bàn bạc', key: 'daySeconds', def: 75, choices: each([60, 75, 90], (n) => `${n} giây`) }],
  giandiep: (_, seated) => [
    { label: 'Chủ đề', key: 'topic', def: 'all', choices: [{ value: 'all', text: 'Trộn tất cả' }, ...TOPICS.map((t) => ({ value: t.id, text: t.name }))] },
    {
      label: 'Gián điệp', key: 'spies', def: 0,
      choices: named([[0, `Tự chia (${spyCount(seated.filter(Boolean).length)} người)`], [1, '1 người'], [2, '2 người (phòng từ 6)']]),
    },
    { label: 'Viết gợi ý', key: 'clueSeconds', def: DEFAULT_CLUE, choices: each(CLUE_CHOICES, (n) => `${n} giây`) },
    { label: 'Bàn bạc', key: 'talkSeconds', def: DEFAULT_TALK, choices: each(TALK_CHOICES, (n) => `${n} giây`) },
  ],
}

interface Props {
  room: GRoom
  /** Các ghế dùng trong phòng này */
  seated: GRoom['seats']
  disabled: boolean
  onChange(fn: (r: GRoom) => GRoom | void): void
}

export function LobbyOptions({ room, seated, disabled, onChange }: Props) {
  const options = OPTIONS[room.kind]?.(room, seated)
  if (!options) return null
  const pick = ({ key, def, prepare }: Option, text: string) => {
    const v = typeof def === 'number' ? Number(text) : text
    onChange((r) => {
      if (prepare && !prepare(r, v)) return
      r.opts = { ...r.opts, [key]: v }
      return r
    })
  }
  return (
    <div className="gh-opts">
      {options.map((o) => {
        const saved = room.opts[o.key] ?? o.def
        return (
          <label key={o.key}>
            {o.label}
            <select value={String(o.read ? o.read(saved) : saved)} disabled={disabled} onChange={(e) => pick(o, e.target.value)}>
              {o.choices.map((c) => (
                <option key={c.value} value={c.value} disabled={c.off}>
                  {c.text}
                </option>
              ))}
            </select>
          </label>
        )
      })}
    </div>
  )
}
