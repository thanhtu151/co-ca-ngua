// Trang riêng của từng game trong sảnh: trang chủ game → phòng chờ → bàn chơi online
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Bunting, ChatBox, IdleNotice } from '../App'
import { getItem, setItem } from '../storage'
import { connectGame, createGameRoom, ensureGameAuth, gameDb, MAX_GSEATS, type GameConn, type GameKind, type GRoom } from '../net/groom'
import { friendlyError, onlineEnabled, type ChatMsg } from '../net/store'
import { useAway, useLobby } from '../net/useLobby'
import { useIdle } from '../net/useIdle'
import { matcher } from '../net/match'
import { addBots, dropBots, useMatch } from '../net/useMatch'
import { MatchBox, OpenDoor, QuickButton } from './MatchBox'
import type { GameDef } from '../games/types'
import { botWait as oqWait, oanquan, type OQAction, type OQState } from '../games/oanquan/engine'
import { OanQuanBoard } from '../games/oanquan/Board'
import { HoMot, HoMotBoard, botWait as hmWait, type HMAction, type HMState } from '../games/homot'
import { VD_USED_MAX, VeDoan, VeDoanBoard, botMove, deadline, inkOf, useBotArtist, normalizeStroke, strokeKey, type Stroke, type VDAction, type VDState } from '../games/vedoan'
import { MusicButton } from '../MusicButton'
import { setMusicPlace } from '../music'
import { ThemeButton } from '../ThemeButton'
import type { GameInfo } from './games'
import { GameStrip } from './GameStrip'
import { HOMOT_CALL } from '../games/homot/name'
import { BauCua, BauCuaBoard, bankerModeOf, deadline as bcDeadline, type BCAction, type BCState } from '../games/baucua'
import { MaSoi, MaSoiBoard, deadline as msDeadline, type MSAction, type MSState } from '../games/masoi'
import { KeoCo, KeoCoBoard, SIDE_COLORS, SOLO_MAX, TEAM_NAMES, deadline as kcDeadline, type KCAction, type KCState } from '../games/keoco'
import { DoanNhac, DoanNhacBoard, SoundCheck, deadline as dnDeadline, setAudioSession, wakeOnTouch, type DNAction, type DNState } from '../games/doannhac'
import { NoiTu, NoiTuBoard, deadline as ntDeadline, loadDict, type NTAction, type NTState } from '../games/noitu'
import {
  CLUE_CHOICES, DEFAULT_CLUE, DEFAULT_TALK, GianDiep, GianDiepBoard, TALK_CHOICES, TOPICS, deadline as gdDeadline, mentions, rememberPair, spyCount, wordOf,
  type GDAction, type GDState,
} from '../games/giandiep'
import { DatBom, DatBomBoard, deadline as dbDeadline, type DBAction, type DBState } from '../games/datbom'
import type { MoveMsg, NewEv } from '../games/datbom/sim'
import { DEFAULT_MINUTES, MINUTES, TatLon, TatLonBoard, type TLAction, type TLState } from '../games/tatlon'
import type { MoveMsg as LonMove, NewEv as LonEv } from '../games/tatlon/sim'
import { DEFAULT_ROUNDS as NM_ROUNDS, NamMuoi, NamMuoiBoard, ROUNDS as NM_ROUND_CHOICES, allNewMaps, mapMark, markMaps, type NMAction, type NMState } from '../games/nammuoi'
import type { MoveMsg as HideMove, NewEv as HideEv } from '../games/nammuoi/sim'
import { DEFAULT_MINUTES as SN_MINUTES, MINUTES as SN_CHOICES, MapPick, SungNuoc, SungNuocBoard, allKnow as snAllKnow, knowsKey as snKnowsKey, type SNAction, type SNState } from '../games/sungnuoc'
import { TEAMS as SN_TEAMS, TEAM_COLORS as SN_TEAM_COLORS } from '../games/sungnuoc/look'
import type { MoveMsg as WaterMove, NewEv as WaterEv } from '../games/sungnuoc/sim'
import { CO_DEFAULT_NEED, CO_NEEDS, CuopCo, CuopCoBoard, type CCAction, type CCState } from '../games/cuopco'
import type { MoveMsg as CoMove, NewEv as CoEv } from '../games/cuopco/sim'
import { BaoBo, BaoBoBoard, allKnow, deadline as bbDeadline, knowsKey, type BBAction, type BBState } from '../games/baobo'
import { CauLong, CauLongBoard, DEFAULT_LEVEL as CL_LEVEL, DEFAULT_TARGET, LEVELS as CL_LEVELS, TARGETS, allKnow as clAllKnow, knowsKey as clKnowsKey, courtSize, deadline as clDeadline, type CLAction, type CLState } from '../games/caulong'
import type { ArenaEv as CauEv, MoveMsg as CauMove } from '../games/caulong/sim'
import { DEFAULT_ROUNDS, ROUND_CHOICES, TiPhu, WORLDS, TiPhuBoard, deadline as tpDeadline, type TPAction, type TPState } from '../games/tiphu'
import { CV_LEVELS, CV_SIDES, CV_TIMES, CoVua, CoVuaBoard, DEFAULT_TIME, deadline as cvDeadline, type CVAction, type CVState } from '../games/covua'
import { BanCung, BanCungBoard, DEFAULT_ROUNDS as BN_ROUNDS, ROUND_CHOICES as BN_ROUND_CHOICES, allKnow as bnAllKnow, knowsKey as bnKnowsKey, deadline as bnDeadline, type BNAction, type BNState } from '../games/bancung'
import { CoTuong, CoTuongBoard, DEFAULT_LEVEL, DEFAULT_MINUTES as CT_MINUTES, LEVELS, TIME_CHOICES, deadline as ctDeadline, useBotMind, useStands, type CTAction, type CTState } from '../games/cotuong'
import { BanBi, BanBiBoard, DEFAULT_TURNS, TURN_CHOICES, deadline as biDeadline, type BBiAction, type BBiState } from '../games/banbi'
import { DEFAULT_ROUNDS as XD_ROUNDS, ROUND_CHOICES as XD_ROUND_CHOICES, XiDach, XiDachBoard, type XDAction, type XDState } from '../games/xidach'
import './hub.css'

const USED_KEY = 'xg-vd-used'
/** Từ vẽ đã ra trên máy này (cũ trước, mới sau) */
function loadUsedWords(): string[] {
  try {
    const x = JSON.parse(localStorage.getItem(USED_KEY) || '[]')
    return Array.isArray(x) ? x.filter((w) => typeof w === 'string') : []
  } catch {
    return []
  }
}
function saveUsedWords(fresh: string[]) {
  try {
    const set = new Set(fresh)
    const all = [...loadUsedWords().filter((w) => !set.has(w)), ...fresh].slice(-VD_USED_MAX)
    localStorage.setItem(USED_KEY, JSON.stringify(all))
  } catch {
    /* trình duyệt chặn bộ nhớ: bỏ qua */
  }
}

const SEAT_COLORS = ['#F59E2B', '#E2483D', '#2FA05A', '#8A5CD1', '#2D9CDB', '#E86FB0', '#8A6A44', '#1F9E89']
const BOT_NAMES = ['Máy Cam', 'Máy Đỏ', 'Máy Xanh', 'Máy Tím', 'Máy Lam', 'Máy Hồng', 'Máy Nâu', 'Máy Ngọc']

interface KindCfg {
  timed?: (s: unknown) => number // hạn chót pha hiện tại (game tính giờ)
  botEveryMs?: number // hỏi máy đều đặn kể cả khi phòng không có gì mới (máy tự canh giờ để đoán)
  botTickMs?: number // hỏi máy theo nhịp cố định, dùng khi trạng thái phòng đổi liên tục
  botDelayMs?: number // chờ bao lâu sau mỗi thay đổi mới hỏi máy (mặc định 1200)
  waitMs?: (s: unknown, seat: number) => number // game theo lượt: máy chờ hoạt cảnh rồi nghĩ bao lâu
  ownBot?: boolean // máy có vòng nghĩ riêng, không hỏi theo nhịp chung
  defaults?: GRoom['opts']
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  def: GameDef<any, any>
  seats: number
  bots: boolean
  idleMs: number // người chơi để quá lâu thì hệ thống đi thay
  rules: ReactNode
}

/** game cần giờ thật: máy chỉ gửi nhịp đồng hồ thay vì tự đi */
const TICK_KINDS = new Set<GameKind>(['tiphu', 'covua', 'bancung', 'cotuong', 'caulong', 'banbi'])

const KINDS: Record<GameKind, KindCfg> = {
  oanquan: {
    def: oanquan,
    waitMs: (s, seat) => oqWait(s as OQState, seat),
    seats: 4,
    bots: true,
    idleMs: 40_000,
    rules: (
      <ul>
        <li>2 người: bàn truyền thống 10 ô dân, 2 ô quan. 3–4 người: bàn 4 cạnh, mỗi người giữ 5 ô một cạnh, quan nằm ở 4 góc.</li>
        <li>Chọn một ô của mình và hướng rải. Rải mỗi ô một viên; ô kế tiếp còn quân thì bốc lên rải tiếp.</li>
        <li>Gặp một ô trống rồi tới ô có quân thì ăn ô đó, ăn liên tiếp nếu còn cách đều. Không được bốc ô quan để rải.</li>
        <li>Hết quân trên cạnh mình thì lấy 5 viên đã ăn rải lại (thiếu thì vay). Hết quan là hết ván; quan tính 10 điểm.</li>
      </ul>
    ),
  },
  homot: {
    def: HoMot,
    waitMs: (s, seat) => hmWait(s as HMState, seat),
    seats: 4,
    bots: true,
    idleMs: 35_000,
    rules: (
      <ul>
        <li>Mỗi người 7 lá. Đánh lá cùng hệ (Mai, Đào, Trúc, Sen) hoặc cùng số/cùng chức năng với lá trên cùng.</li>
        <li>Bỏ lượt, Đổi chiều, Thêm 2; Lì xì cho chọn hệ; Pháo +4 cho chọn hệ và người kế rút 4.</li>
        <li>Không đánh được thì rút 1 lá. Còn 2 lá thì bấm “{HOMOT_CALL}” trước khi đánh, quên hô mà bị bắt lỗi thì rút 2.</li>
        <li>Ai hết bài trước thì thắng; những người còn lại xếp theo điểm bài trên tay.</li>
      </ul>
    ),
  },
  baucua: {
    def: BauCua,
    seats: 8,
    bots: true,
    idleMs: 0,
    timed: (s) => bcDeadline(s as BCState),
    botEveryMs: 700,
    botDelayMs: 250,
    defaults: { rounds: 10, banker: 'claim' },
    rules: (
      <ul>
        <li>Chơi bằng xu ảo, mỗi người bắt đầu với 1.000 xu. Không dùng tiền thật.</li>
        <li>Đầu ván, ai bấm “Giành cái” trước thì làm nhà cái (cần từ 300 xu). Nhà cái tự tay lắc bát rồi mời mọi người đặt.</li>
        <li>Có 20 giây kéo xu thả vào Bầu, Cua, Tôm, Cá, Gà, Nai. Hết giờ thì nhà cái kéo nắp mở bát; không có nhà cái thì người đặt nhiều nhất được mở.</li>
        <li>Con vật ra bao nhiêu mặt thì được trả bấy nhiêu lần tiền đặt. Con vật được lì xì ra thì trả gấp đôi.</li>
        <li>Thắng 3 ván liền được thưởng 50 xu. Hết xu thì được mừng tuổi 200 xu một lần. Lúc chờ thì thả cảm xúc trêu nhau cho vui.</li>
      </ul>
    ),
  },
  xidach: {
    def: XiDach,
    seats: 8,
    bots: true,
    idleMs: 0,
    timed: () => 0, // bàn tự canh giờ (games/xidach/useTable)
    ownBot: true,
    defaults: { rounds: XD_ROUNDS, banker: 'rotate' },
    rules: (
      <ul>
        <li>Chơi bằng xu ảo, mỗi người có 1.000 xu. Không dùng tiền thật.</li>
        <li>Mỗi ván một người làm cái, những người khác là tay con và đặt 20 tới 200 xu. Mỗi người được chia 2 lá úp, chỉ mình thấy.</li>
        <li>Nặn bài: kéo mép lá bài để hé dần. Kéo cạnh bên thì đếm được nút trên cạnh, thấy viền là J, Q, K. Kéo quá nửa rồi thả tay thì lật. Máy tính dùng được phím mũi tên và Enter.</li>
        <li>J, Q, K tính 10. Át tính 1, 10 hoặc 11 khi có tới 3 lá, tính 1 khi có từ 4 lá.</li>
        <li>Mọi tay con rút bài cùng lúc, tối đa 5 lá. Tay con phải đủ 16 điểm mới được dằn, nhà cái đủ 15. Quá 21 là quắc, nhưng cứ úp bài, chưa ai biết.</li>
        <li>Nhà cái rút sau cùng. Đủ tuổi rồi thì được xét từng người, xong vẫn rút tiếp được để đấu với những người còn lại.</li>
        <li>Xì bàng (2 Át) ăn 3 lần. Xì dách (Át với 10, J, Q, K) và ngũ linh (5 lá không quá 21) ăn 2 lần. Còn lại so điểm, ăn 1 lần. Bằng điểm hoặc cùng quắc thì hoà.</li>
        <li>Dằn xong thì đoán xem nhà cái có quắc không, trúng được 20 xu. Lúc nào cũng thổi phù phù, chọc nhau, ném cà chua được.</li>
        <li>Hết xu thì được vay 300 xu, cuối buổi trừ lại. Hết số ván, ai nhiều xu nhất thì thắng.</li>
        <li>Mất kết nối thì bài giữ nguyên như lúc đó, tới lúc lật thì so như thường.</li>
      </ul>
    ),
  },
  masoi: {
    def: MaSoi,
    seats: 8,
    bots: true,
    idleMs: 0,
    timed: (s) => msDeadline(s as MSState),
    botEveryMs: 700,
    botDelayMs: 250,
    defaults: { daySeconds: 75 },
    rules: (
      <ul>
        <li>Mỗi người nhận một vai bí mật: Sói, Tiên tri, Bảo vệ, Phù thuỷ (từ 7 người) hoặc Dân làng.</li>
        <li>Ban đêm sói chọn người để cắn, tiên tri soi một người, bảo vệ che chắn một người, phù thuỷ có một bình cứu và một bình độc.</li>
        <li>Ban ngày cả phòng bàn bạc trong khung trò chuyện rồi bỏ phiếu loại một người.</li>
        <li>Dân thắng khi hết sói. Sói thắng khi số sói bằng số người còn lại.</li>
      </ul>
    ),
  },
  keoco: {
    def: KeoCo,
    seats: 8,
    bots: true,
    idleMs: 0,
    timed: (s) => kcDeadline(s as KCState),
    defaults: { need: 2, mode: 'team' },
    rules: (
      <ul>
        <li>Đấu đội: 2–8 người, chia Đội Đỏ và Đội Xanh theo ghế ngồi. Đấu đơn: 2–4 người, mỗi người tự kéo về phía mình.</li>
        <li>Kéo được dây qua vạch, hoặc đang dẫn trước khi hết 30 giây, thì thắng hiệp.</li>
        <li>Máy tính: nhấn luân phiên phím ← và → (hoặc A và D). Điện thoại: chạm luân phiên hai nút Trái, Phải.</li>
        <li>Phải đổi phím thì lần nhấn mới được tính. Nhấn càng nhanh càng khoẻ, tới 8 lần/giây là hết mức nên không cần đập phím. Nhấn giữ vẫn kéo được nhưng tay mỏi, lực mất dần; thả ra một lúc thì hồi lại.</li>
        <li>Tới nhịp “Dô ta!” lực của mọi người được nhân 1,5 trong 2 giây.</li>
        <li>Khi đấu đội, lực tính trung bình cả đội, nên đội ít người hơn vẫn có cơ hội.</li>
      </ul>
    ),
  },
  baobo: {
    def: BaoBo,
    seats: 8,
    bots: true,
    idleMs: 0,
    timed: (s) => bbDeadline(s as BBState),
    defaults: { rounds: 3 },
    rules: (
      <ul>
        <li>Mỗi chặng dài 60 mét, ai về trước được nhiều điểm hơn. Hết các chặng, ai nhiều điểm nhất thì vô địch.</li>
        <li>Nhấn giữ phím cách (hoặc giữ nút trên điện thoại) để lấy đà rồi thả ra để nhảy. Giữ càng lâu nhảy càng xa, nhưng quá vạch đỏ thì ngã.</li>
        <li>Mỗi giây chỉ cần nhấn khoảng một lần. Đập phím liên tục chỉ nhảy được bước ngắn, chậm hơn hẳn.</li>
        <li>Nhấn lại đúng lúc vừa chạm đất thì được tính đúng nhịp, lần sau lấy đà nhanh hơn. Đúng nhịp liên tiếp thì càng nhanh.</li>
        <li>Rơi vào vũng bùn thì mất hơn một giây để bò lên. Lỡ ngã thì nhấn vài cái để vùng dậy sớm.</li>
        <li>Mỗi chặng một kiểu đường. Đáp trúng lò xo thì được bắn đi hơn 4 mét, đáp trúng bẫy đấm thì bị đấm lùi hơn 2 mét.</li>
        <li>Đáp trúng giỏ quà thì được một món, bấm phím → để dùng: 🍌 vỏ chuối ném trước mặt người khác, ➰ dây kéo lôi người khác lùi 3 mét, 🚀 pháo cho bạn bay tới (càng tụt lại càng bay xa), 🛡️ khiên che 8 giây.</li>
        <li>Vỏ chuối và dây kéo nhắm người ngay phía trước bạn; đang dẫn đầu thì nhắm người bám sát nhất. Thấy dây kéo bay tới thì nhảy lên đúng lúc là né được.</li>
        <li>Về đích rồi vẫn được thêm một món để phá những người còn lại. Phím 1 tới 4 để thả cảm xúc.</li>
        <li>Khi có người về đích, mọi người còn 12 giây để về theo. Không kịp về thì chặng đó không có điểm.</li>
      </ul>
    ),
  },
  noitu: {
    def: NoiTu,
    seats: 8,
    bots: true,
    idleMs: 0,
    timed: (s) => ntDeadline(s as NTState),
    botTickMs: 500,
    defaults: { seconds: 12, hearts: 2 },
    rules: (
      <ul>
        <li>Tới lượt thì lấy tiếng cuối của từ trước để nối thành từ hai tiếng mới: con mèo → mèo con. Chỉ cần gõ tiếng sau, không dấu cũng được.</li>
        <li>Hết giờ là mất một tim, hết tim là bị loại. Chuỗi càng dài, giờ mỗi lượt càng ngắn. Người trụ lại cuối cùng thắng.</li>
        <li>Chưa tới lượt vẫn chơi: nối dây phụ của riêng bạn, cứ 3 từ được một vật phẩm để cứu mình hoặc phá người đang tới lượt.</li>
        <li>Bị loại thì thành hồn ma: nối đủ 8 từ ở dây phụ là hồi sinh (một lần mỗi ván), và vẫn ném được cà chua.</li>
        <li>Khi chuỗi đã được 4 từ, nối vào chữ không ai nối tiếp được là khoá người kế, người đó mất một tim.</li>
        <li>Từ của bạn chưa có trong từ điển thì bấm xin duyệt, cả bàn bỏ phiếu.</li>
        <li>
          Từ điển dựa trên <a href="https://informatik.uni-leipzig.de/~duc/software/misc/wordlist.html" target="_blank" rel="noreferrer">danh sách từ của Hồ Ngọc Đức</a>, theo{' '}
          <a href="/tu-dien/GIAY-PHEP.txt" target="_blank" rel="noreferrer">giấy phép GPL</a>.
        </li>
      </ul>
    ),
  },
  datbom: {
    def: DatBom,
    seats: 4,
    bots: true,
    idleMs: 0,
    timed: (s) => dbDeadline(s as DBState),
    defaults: { need: 2 },
    rules: (
      <ul>
        <li>Chạy trong mê cung, đặt bom dưa hấu phá sọt tre và bẫy người khác. Ai còn lại cuối cùng thì thắng hiệp.</li>
        <li>Máy tính: phím mũi tên hoặc W A S D để chạy, phím cách để đặt bom. Điện thoại: cần gạt bên trái, nút bom bên phải.</li>
        <li>Bom nổ sau hơn 2 giây, nước dưa bắn theo bốn hướng, trúng quả khác thì nổ dây chuyền. Bom của mình cũng làm mình thua.</li>
        <li>Sọt vỡ có thể rơi ra đồ: thêm bom, bắn xa hơn, dép chạy nhanh, nón lá đỡ một lần, đá được bom.</li>
        <li>Từ 3 người, ai bị loại sẽ thành hồn ma chạy quanh sân và ném bom vào.</li>
        <li>Sau 70 giây, gạch rơi dần từ ngoài vào trong, nên đừng núp mãi ở góc.</li>
      </ul>
    ),
  },
  tatlon: {
    def: TatLon,
    seats: 6,
    bots: true,
    idleMs: 0,
    timed: () => 0, // trận chạy theo đồng hồ riêng trên bàn chơi
    defaults: { minutes: DEFAULT_MINUTES },
    rules: (
      <ul>
        <li>Một người canh lon, những người còn lại đứng sau vạch, mỗi người một đôi dép để ném cho lon đổ.</li>
        <li>Lon đổ thì chạy lên nhặt dép đem về sau vạch. Người canh phải nhặt lon, đem về vòng phấn dựng lại rồi mới được bắt.</li>
        <li>Lon đang dựng mà bạn ở ngoài vạch thì có thể bị bắt. Bị bắt là tới lượt bạn canh. Canh quá 40 giây thì tự đổi người.</li>
        <li>Máy tính: phím mũi tên hoặc W A S D để chạy, giữ chuột hoặc phím cách để ngắm rồi thả ra để ném. Điện thoại: cần gạt bên trái, giữ nút dép bên phải, kéo để đổi hướng.</li>
        <li>Lúc không ném được, nút đó là chạy vọt. Chạm vào lon đang nằm thì sút nó đi xa hơn, tối đa 2 lần mỗi lượt lon đổ.</li>
        <li>Trúng lon 1 điểm, mỗi chiếc dép đem về 2 điểm, người canh bắt được 1 người 3 điểm. 30 giây cuối nhân đôi điểm.</li>
        <li>Hết dép mà không dám lên nhặt thì chờ 12 giây để được mượn một chiếc.</li>
      </ul>
    ),
  },
  caulong: {
    def: CauLong,
    seats: 8,
    bots: true,
    idleMs: 0,
    timed: (s) => clDeadline(s as CLState), // chỉ hẹn giờ lúc nghỉ giữa hai trận
    defaults: { mode: 'double', target: DEFAULT_TARGET, level: CL_LEVEL },
    rules: (
      <ul>
        <li>Sân đôi chứa 4 người, sân đơn chứa 2 người. Phòng tới 8 người, ai dư thì chờ sân. Ba người ở sân đôi thì một chọi hai, người đánh một mình chạy nhanh hơn.</li>
        <li>Có người chờ thì đội thắng ở lại, đội thua nhường sân. Ai thắng đủ 3 trận trước thì thành Vua sân.</li>
        <li>Lúc chờ sân: chọn đội để cổ vũ, đội được cổ vũ đông hơn nhận thêm một vạch lực ở pha cầu sau. Còn được ném cà chua, tặng hoa cho người trên sân.</li>
        <li>Cầu rơi trong sân đối phương thì được điểm, chạm vạch vẫn tính là trong. Đánh ra ngoài hoặc mắc lưới thì mất điểm. Đánh đơn dùng vạch dọc trong, đánh đôi dùng cả hai dải biên.</li>
        <li>Giao cầu chéo ô: điểm đội giao là số chẵn thì giao từ ô bên phải, số lẻ thì ô bên trái. Cầu giao phải qua vạch gần lưới và rơi đúng ô chéo; đánh đôi thì không được quá vạch giao sau. Chỉ người đứng ở ô chéo đó được đỡ.</li>
        <li>Ai được điểm thì giao cầu. Đánh đôi: đội đang giao mà ghi điểm thì hai người đổi ô, người cũ giao tiếp; bên kia giành lại quyền giao thì đứng yên ô cũ.</li>
        <li>Chạy theo mũi tên tới vòng tròn, đó là chỗ đón cầu. Hiện chữ “Đánh!” thì vung vợt; vung quá sớm thì cầu dễ bay lệch. Giữ hướng trái, phải lúc đánh để lái cầu.</li>
        <li>Máy tính: bốn phím mũi tên hoặc W A S D để chạy theo hướng đang nhìn, phím cách đánh mạnh, C đánh nhẹ, X nhảy. Điện thoại: cần chạy bên trái, ba nút bên phải.</li>
        <li>Nút 🏃 hoặc phím R bật tắt tự chạy: nhân vật tự chạy tới chỗ đón cầu với tốc độ như thường, bạn lo đánh và giữ hướng ngang để chọn góc. Bấm tiến hoặc lùi là giành lại đôi chân tới hết đường cầu đó. Chủ phòng có thể không cho dùng.</li>
        <li>Nút đánh sáng là đánh được, vòng quanh nút khép sát là đúng nhịp nhất. Trên điện thoại, vuốt ngang trên nút đánh để chọn góc.</li>
        <li>Nút 🎥 đổi góc nhìn: sau lưng, góc nhìn thứ nhất, toàn sân, vẽ phẳng.</li>
        <li>Trong phòng còn ai mở trang bản cũ thì cả phòng chơi luật cũ (chỉ chạy tới lui) tới khi người đó tải lại trang.</li>
        <li>Đánh mạnh: cầu cao thì phông sâu, cầu thấp thì hất bổng, đang nhảy thì đập. Đánh nhẹ: bỏ nhỏ sát lưới.</li>
        <li>Canh cầu vào đúng tầm rồi mới đánh, đủ 4 lần thì đầy lực, cú nhảy đập kế tiếp thành đập lửa, nhanh hơn hẳn.</li>
        <li>Chạm mốc 5, 11 hoặc 21 điểm và hơn 2 điểm thì thắng. Giằng co mãi thì ai tới 7, 15 hoặc 30 trước là thắng.</li>
      </ul>
    ),
  },
  cuopco: {
    def: CuopCo,
    seats: 8,
    bots: true,
    idleMs: 0,
    timed: () => 0, // trận chạy theo đồng hồ riêng trên bàn chơi
    defaults: { need: CO_DEFAULT_NEED },
    rules: (
      <ul>
        <li>Chia Đội Đỏ và Đội Xanh theo ghế ngồi, mỗi người mang một số. Đội ít người hơn thì có người mang hai, ba số.</li>
        <li>Quản trò gọi số nào thì người mang số đó của hai đội chạy lên chỗ cắm cờ. Có lượt gọi hai số cùng lúc. Đè phím chạy trước tiếng gọi thì bị khựng nửa giây.</li>
        <li>Giật cờ rồi chạy về sau vạch đội mình thì được 1 điểm. Đang cầm cờ mà bị chạm thì đội kia được 1 điểm.</li>
        <li>Người cầm cờ chạy chậm hơn và không vọt được, nên hãy nhử cho bên kia vọt hụt rồi mới giật.</li>
        <li>Có đồng đội cùng ở trên sân thì chuyền cờ được, mỗi lượt tối đa 2 lần.</li>
        <li>Chưa tới số thì hò reo cho đồng đội mau vọt lại. Hò đủ 4 tiếng được ném một bao bột, ai bên kia dính là hắt xì, chạy chậm lại 1 giây. Thấy dấu tròn dưới chân thì né ngay.</li>
        <li>Bấm câu trêu bất cứ lúc nào để chọc cho bên kia nóng ruột mà giật vội.</li>
        <li>Rình nhau 8 giây chưa ai giật thì quản trò gọi thêm một số, nếu mỗi đội còn người. Quá 18 giây thì hết lượt, không ai có điểm.</li>
        <li>Máy tính: phím mũi tên hoặc W A S D để chạy, phím cách để giật cờ, vọt, chuyền, hò reo hoặc ném bột, F hoặc Enter để nhử, phím 1 tới 5 để trêu. Điện thoại: cần gạt bên trái, hai nút bên phải.</li>
      </ul>
    ),
  },
  sungnuoc: {
    def: SungNuoc,
    seats: 8,
    bots: true,
    idleMs: 0,
    timed: () => 0, // trận chạy theo đồng hồ riêng trên bàn chơi
    defaults: { minutes: SN_MINUTES, mode: 'solo' },
    rules: (
      <ul>
        <li>Chạy quanh xóm bắn nước vào người khác. Ai ướt sũng thì phải về thay áo 3 giây, người bắn được 1 điểm.</li>
        <li>Hạ người đội vương miện (đang dẫn đầu) được thêm 1 điểm. Hạ lại người vừa làm mình ướt sũng là trả thù, cũng thêm 1 điểm.</li>
        <li>Tia nước đẩy lùi người bị trúng. Hết giờ, ai nhiều điểm nhất thì thắng.</li>
        <li>Súng bắn liên tục khoảng 6 giây là cạn. Đứng cạnh lu nước và thả cò để múc đầy lại.</li>
        <li>Không bị bắn trúng vài giây thì áo khô dần. Núp trong bụi cây thì ở xa không ai thấy, trừ khi bạn bắn.</li>
        <li>Nhặt bóng nước để ném qua tường, nhặt áo mưa thì chỉ ướt một nửa.</li>
        <li>Có 5 bản đồ: Xóm Nhỏ, Chợ Quê, Bờ Ao, Sân Trường, Đồng Rơm. Tia nước bay qua được vật thấp như mặt ao, ghế đá, sọt rau. Ở Bờ Ao thì đứng cạnh ao cũng múc được nước.</li>
        <li>Máy tính: W A S D hoặc phím mũi tên để chạy, chuột để ngắm, giữ chuột trái để bắn, chuột phải hoặc E để ném bóng. Không có chuột thì giữ phím cách để bắn.</li>
        <li>Điện thoại: cần trái để chạy, cần phải để ngắm và bắn, nút giữa để ném bóng.</li>
        <li>Chơi theo đội: Đội Đỏ và Đội Xanh cộng điểm chung. Bắn vào đồng đội đang cạn nước là tiếp nước cho họ.</li>
        <li>Bấm mặt cười hoặc phím 1 tới 6 để trêu nhau, lúc đang thay áo vẫn trêu được.</li>
      </ul>
    ),
  },
  nammuoi: {
    def: NamMuoi,
    seats: 8,
    bots: true,
    idleMs: 0,
    timed: () => 0, // trận chạy theo đồng hồ riêng trên bàn chơi
    defaults: { rounds: NM_ROUNDS },
    rules: (
      <ul>
        <li>Mỗi lượt một người úp mặt vào gốc cây đếm năm, mười, mười lăm… tới một trăm. Cả nhóm chạy đi trốn, giả làm món đồ có sẵn quanh đó.</li>
        <li>Mỗi lượt là một nơi khác: xóm quê, chợ phiên, sân trường, bãi biển, đêm Trung thu. Gốc cây, nhà cửa, đồ vật đều xếp lại từ đầu nên không học thuộc được.</li>
        <li>Người tìm lại gần món đồ khả nghi rồi chỉ mặt. Chỉ nhầm đồ thật thì đứng ngẩn hơn một giây. Ai đang chạy mà lọt vào tầm mắt thì bị thấy ngay.</li>
        <li>Bị thấy chưa phải là thua: hai bên chạy đua về gốc cây. Bạn chạm trước thì thoát, người tìm chạm trước thì bạn bị bắt.</li>
        <li>Chưa bị thấy cũng lẻn về gốc được. Về gốc 3 điểm, trốn tới hết giờ 2 điểm. Người tìm bắt mỗi người 1 điểm, bắt hết cả nhóm thêm 2 điểm.</li>
        <li>Trốn lâu thì nhịn cười không nổi: món đồ giả lâu lâu lại rung và khúc khích, càng cuối giờ càng dày.</li>
        <li>Đang giả dạng thì trêu được người tìm ở gần: mỗi lần 1 điểm, tối đa 3 lần mỗi lượt, nhưng người tìm nghe thấy tiếng.</li>
        <li>Lẻn về gốc lúc chưa bị thấy thì cứu luôn mọi bạn đang bị bắt: mỗi bạn được cứu có 1 điểm, bạn cũng thêm 1 điểm cho mỗi người.</li>
        <li>Xong phần mình thì thành đom đóm: gõ vào đồ thật để lừa người tìm, bay sát lại thì ném cà chua vào mặt.</li>
        <li>Lúc nào cũng thả được cảm xúc cho cả phòng thấy. Người tìm không biết bạn đang nấp ở đâu.</li>
        <li>Ai bị bắt đầu tiên thì đi tìm lượt sau, trừ khi còn người đi tìm ít lượt hơn.</li>
        <li>Máy tính: phím mũi tên hoặc W A S D để đi, phím cách để giả dạng hoặc chỉ mặt, Shift để chạy vọt hoặc trêu. Điện thoại: cần gạt bên trái, các nút bên phải.</li>
      </ul>
    ),
  },
  tiphu: {
    def: TiPhu,
    seats: 6,
    bots: true,
    idleMs: 0,
    timed: (s) => tpDeadline(s as TPState),
    botEveryMs: 700,
    botDelayMs: 250,
    defaults: { rounds: DEFAULT_ROUNDS, map: 0 },
    rules: (
      <ul>
        <li>Chơi bằng xu ảo, mỗi người có 2.000 xu. Giữ nút để lắc xúc xắc, thả tay để đổ, kết quả hoàn toàn ngẫu nhiên. Đổ đôi được đi tiếp, đổ đôi 3 lần liền thì vào Kẹt Xe.</li>
        <li>Dừng ở đất trống thì mua. Không mua thì cả phòng đấu giá. Trước khi lắc được xây một cấp nhà trên đất của mình: nhà lá, nhà ngói, nhà lầu.</li>
        <li>Vào đất người khác phải trả tiền thuê. Hai bên oẳn tù tì trả giá: người thuê thắng trả nửa tiền, thua trả gấp rưỡi. Trả xong có thể mua lại đất đó, trừ khi đã có nhà lầu.</li>
        <li>Đất chưa ai mua cùng một màu, có chủ thì cả ô mang màu của chủ. Vùng ghi ở đầu ô: có đủ 2 ô cùng vùng thì tiền thuê tăng 1,5 lần. Gom đủ 3 vùng là thắng ngay.</li>
        <li>Qua Xuất Phát nhận 200 xu lương. Ở Bến Xe, trả 50 xu để xe chạy theo chiều bàn cờ tới ô bạn chọn, qua Xuất Phát vẫn có lương. Thẻ Vé máy bay thì bay thẳng nên không có.</li>
        <li>Lúc chờ, đoán lượt lắc kế tiếp: nhỏ hoặc lớn trúng được 30 xu, đúng 7 được 100 xu.</li>
        <li>Thiếu tiền thì bán bớt nhà đất, không đủ nữa là phá sản. Người phá sản đoán trúng 3 lần thì được làm lại từ đầu với 500 xu, một lần mỗi ván.</li>
        <li>3 vòng cuối là cao điểm: tiền thuê nhân đôi. Hết số vòng, ai nhiều tài sản nhất (xu, đất và nhà) thì thắng.</li>
      </ul>
    ),
  },
  covua: {
    def: CoVua,
    seats: 8,
    bots: true,
    idleMs: 0,
    timed: (s) => cvDeadline(s as CVState),
    botTickMs: 500,
    defaults: { time: DEFAULT_TIME, side: 'random', level: 'normal' },
    rules: (
      <ul>
        <li>Hai người đấu, Trắng đi trước. Chiếu hết Vua đối phương thì thắng. Mọi người khác ngồi khán đài và vẫn chơi cùng.</li>
        <li>Khán đài: đi thử trên bàn để đoán nước kế tiếp, trúng được 3 điểm, đúng quân được 1 điểm. Chọn bên cổ vũ, bên đó thắng được 5 điểm.</li>
        <li>Người đang đánh được hỏi khán đài 2 lần mỗi ván, lời hiến kế hiện thành mũi tên trên bàn.</li>
        <li>Hết ván, người thắng được 10 điểm và ở lại, người kế trong khán đài vào thay người thua. 🔥 là số ván thắng liền. Hoà mỗi bên 4 điểm.</li>
        <li>Chạm vào hình hoặc tên ai đó để ném cà chua, tặng hoa.</li>
        <li>Chạm hoặc kéo quân để đi. Chạm vào quân nào thì các ô đi được sẽ sáng lên, kèm lời nhắc cách đi của quân đó.</li>
        <li>Có nhập thành (đi Vua hai ô về phía Xe), bắt tốt qua đường, phong cấp khi tốt tới hàng cuối.</li>
        <li>Mỗi bên có đồng hồ riêng, đi xong một nước được cộng thêm vài giây. Hết giờ là thua, trừ khi đối thủ không còn đủ quân để chiếu hết.</li>
        <li>Chưa tới lượt vẫn đặt trước được một nước. Tới lượt, nếu nước đó còn hợp lệ thì quân tự đi.</li>
        <li>Tự động hoà khi hết nước đi mà không bị chiếu, thế cờ lặp lại ba lần, 50 nước không ăn quân và không đi tốt, hoặc hai bên không đủ quân.</li>
        <li>Xin hoà và xin đi lại cần đối thủ đồng ý.</li>
      </ul>
    ),
  },
  bancung: {
    def: BanCung,
    seats: 8,
    bots: true,
    idleMs: 0,
    timed: (s) => bnDeadline(s as BNState),
    botEveryMs: 700,
    botDelayMs: 250,
    defaults: { rounds: BN_ROUNDS },
    rules: (
      <ul>
        <li>Trận đấu xen hai kiểu vòng: vòng bắn bia và vòng Đấu bóng bay. Vòng cuối luôn là Đấu bóng bay, mọi điểm nhân đôi.</li>
        <li>Nhấn giữ vào sân để kéo cung, rê chuột hoặc ngón tay để ngắm, thả ra để bắn. Bàn phím: giữ phím cách, ngắm bằng phím mũi tên. Muốn thôi thì bấm Esc.</li>
        <li>Đấu bóng bay: mỗi người giữ 3 quả bóng và có 12 mũi tên trong 40 giây. Bắn nổ bóng của người khác được 5 điểm, người bị nổ mất 2 điểm. Mất hết bóng thì lát sau có lại 3 quả.</li>
        <li>Thấy tên bay tới thì bấm nút Né (phím Q và E), né trúng lúc được 2 điểm. Đang kéo cung mà né thì phải kéo lại từ đầu.</li>
        <li>Bắn trả người vừa bắn nổ bóng mình được thưởng 3 điểm. Người dẫn đầu lúc vào vòng đội 👑, ai bắn nổ bóng người đó được thưởng 2 điểm.</li>
        <li>Bắn bia: 3 mũi trong 20 giây, trúng tâm được 10 điểm, ra tới mép còn 1 điểm. Cắm sát mũi tên của người khác là chẻ tên, thưởng thêm 3 điểm.</li>
        <li>Thả khi vòng ngắm vừa chuyển xanh là lúc tay vững nhất, màu xanh chỉ giữ chừng một giây. Thả non thì tên rơi thấp, giữ lâu quá thì tay mỏi và rung.</li>
        <li>Gió giật liên tục, nhìn cờ và số gió rồi ngắm lệch về phía ngược gió. Bia đang chạy thì ngắm đón đầu.</li>
        <li>Bắn bia được 8 điểm trở lên thì có một con gà, bắn xong cả 3 mũi cũng được một con, giữ tối đa 2 con. Thả gà vào ai thì người đó bị che mắt và rung tay vài giây. Bị thả gà thì chạm vào gà (hoặc phím X) để đuổi; đuổi thật nhanh thì gà bay ngược về người thả.</li>
        <li>Lúc xem bảng điểm, bấm Thách để rủ một người đấu tay đôi ở vòng sau. Người kia nhận kèo thì ai bắn ít điểm hơn phải đưa người kia 5 điểm.</li>
        <li>Lúc nào cũng ném được cà chua, hoa, tràng vỗ tay vào nhau: chọn món rồi chạm vào tên người đó.</li>
        <li>Hết các vòng, ai nhiều điểm nhất thì thắng. Bằng điểm thì ai trúng hồng tâm nhiều hơn xếp trên.</li>
      </ul>
    ),
  },
  cotuong: {
    def: CoTuong,
    seats: 2,
    bots: true,
    idleMs: 0,
    timed: (s) => ctDeadline(s as CTState),
    ownBot: true,
    defaults: { minutes: CT_MINUTES, first: 'random', level: DEFAULT_LEVEL },
    rules: (
      <ul>
        <li>Quân Đỏ đi trước. Chạm một quân để xem các ô đi được, rồi chạm ô đích hoặc kéo quân thả vào đó.</li>
        <li>Xe đi thẳng bao xa cũng được. Pháo đi như Xe nhưng muốn ăn phải nhảy qua đúng một quân. Mã đi chéo hình chữ nhật 1×2, bị cản nếu có quân đứng sát ngay hướng đi.</li>
        <li>Tượng đi chéo 2 ô, không qua sông, bị cản nếu có quân ở giữa. Sĩ đi chéo 1 ô, Tướng đi thẳng 1 ô, cả hai chỉ ở trong cung.</li>
        <li>Tốt đi thẳng 1 ô, qua sông rồi thì được đi ngang, không bao giờ đi lùi.</li>
        <li>Hai Tướng không được nhìn thẳng mặt nhau. Bị chiếu hết hoặc hết nước đi là thua.</li>
        <li>Thế cờ lặp lại 3 lần thì hoà, nhưng nếu một bên chiếu liên tục để lặp thì bên đó thua. Mỗi bên đi 60 nước liền không ai ăn quân cũng hoà.</li>
        <li>Hai người chơi thì có đồng hồ, hết giờ là thua. Chơi với máy thì không tính giờ và được đi lại thoải mái.</li>
        <li>Người vào thêm ngồi khán đài: chọn phe cổ vũ, thả cảm xúc, trò chuyện, và đoán nước kế tiếp ngay trên bàn cờ. Trúng cả quân lẫn ô được 3 điểm, trúng quân được 1 điểm.</li>
        <li>Mỗi người chơi được hỏi khán đài 3 lần một ván, lúc đó các nước khán đài đang đoán sẽ hiện thành mũi tên.</li>
        <li>Người xem xếp hàng để đấu ván sau: người thắng ở lại, người thua nhường ghế.</li>
      </ul>
    ),
  },
  banbi: {
    def: BanBi,
    seats: 6,
    bots: true,
    idleMs: 0,
    timed: (s) => biDeadline(s as BBiState),
    // máy tự canh giờ, chờ bi dừng hẳn rồi mới bắn
    botEveryMs: 700,
    botDelayMs: 250,
    defaults: { turns: DEFAULT_TURNS },
    rules: (
      <ul>
        <li>Giữa sân có một vòng tròn đầy bi. Mỗi người có một viên bi cái, lần lượt bắn cho bi trong vòng văng ra ngoài.</li>
        <li>Chạm vào sân, kéo lùi về phía sau rồi thả ra để bắn. Kéo càng xa bắn càng mạnh. Máy tính dùng phím mũi tên và phím cách cũng được.</li>
        <li>Lần đầu bắn từ sau vạch và được chọn chỗ đặt bi. Những lượt sau bắn từ chỗ bi cái đang nằm.</li>
        <li>Viên nào nằm ngoài vòng khi mọi viên đã dừng thì bạn được lấy: bi thường 1 điểm, bi sắt 2 điểm (nặng, khó đẩy), bi mắt mèo 3 điểm.</li>
        <li>Lấy được bi thì bắn tiếp, tối đa 3 cú mỗi lượt.</li>
        <li>Chọi thẳng bi cái của mình vào bi cái người khác thì lấy của họ 1 điểm.</li>
        <li>Không lấy được viên nào mà bi cái mắc lại trong vòng thì phải trả 1 điểm, lượt sau bắn lại từ vạch.</li>
        <li>Lúc chờ: đoán cú bắn trúng hay trượt, đoán đúng được 1 ⚡. Dùng ⚡ để phá: thổi bụi che đường ngắm (2 ⚡), thả sỏi chặn đường (3 ⚡, nằm lại một vòng). Người bắn lau bụi được với 1 ⚡.</li>
        <li>Ai cũng thấy người đang bắn ngắm trực tiếp, và ném được cà chua, vỗ tay, thả tim vào bi của họ.</li>
        <li>Bị chọi mất điểm thì được bù 1 ⚡ để trả đũa.</li>
        <li>Mỗi cú có 20 giây, hết giờ thì máy bắn thay một cú rồi sang người kế. Vòng hết bi thì rải mẻ mới. Đủ số lượt, ai nhiều điểm nhất thì thắng.</li>
      </ul>
    ),
  },
  doannhac: {
    def: DoanNhac,
    seats: 8,
    bots: true,
    idleMs: 0,
    timed: (s) => dnDeadline(s as DNState),
    botEveryMs: 2500,
    defaults: { rounds: 2, playSeconds: 60, deck: 'listen' },
    rules: (
      <ul>
        <li>Nghe và đoán: game tự phát nhạc cho cả phòng, ai cũng được đoán, không cần gõ đàn. Mỗi vòng 5 bài.</li>
        <li>Các kiểu còn lại: mỗi lượt một người làm nhạc công, chọn 1 trong 3 bài rồi diễn cho cả phòng đoán.</li>
        <li>Bài gõ đàn: gõ phím nào cũng ra đúng nốt kế tiếp, nhạc công chỉ cần giữ nhịp. Đổi được tiếng đàn, sáo, kèn, mèo.</li>
        <li>Nhạc trẻ: nhạc công tự bấm giai điệu trên đàn tự do, gõ trống theo nhịp và xếp emoji gợi ý. Game không đàn sẵn vì nhạc còn bản quyền.</li>
        <li>Quản trò mở nhạc: mỗi lượt một người mở bài bất kỳ trên app nhạc của mình. Ngồi chung thì bật loa; chơi online thì vào chung cuộc gọi (Zoom: Chia sẻ → Nâng cao → Âm thanh máy tính), vì game không truyền nhạc này. Game chỉ chấm đáp án, tính giờ và cộng điểm; quản trò chấm tay được khi máy không nhận ra.</li>
        <li>Người đoán gõ tên bài, không cần dấu. Đoán càng nhanh càng nhiều điểm; nhạc công được 20 điểm cho mỗi người đoán đúng.</li>
        <li>Gần cuối lượt có 4 đáp án để chọn nhanh lấy 25 điểm, nhưng chỉ được chọn một lần.</li>
      </ul>
    ),
  },
  giandiep: {
    def: GianDiep,
    seats: 8,
    bots: true,
    idleMs: 0,
    timed: (s) => gdDeadline(s as GDState),
    // máy tự canh giờ; ném đồ liên tục không được làm máy đứng hình
    botEveryMs: 1000,
    botDelayMs: 250,
    defaults: { topic: 'all', spies: 0, clueSeconds: 45, talkSeconds: 60 },
    rules: (
      <ul>
        <li>Cả phòng nhận cùng một từ, riêng gián điệp nhận một từ gần giống. Không ai được báo mình là gián điệp, phải tự ngẫm ra.</li>
        <li>Mỗi vòng ai cũng viết một gợi ý ngắn cùng lúc. Đủ người thì các gợi ý mới mở ra. Không được nhắc thẳng từ của mình.</li>
        <li>Bàn bạc: chạm vào ảnh để giăng dây nghi ngờ, nhắn tin hỏi vặn, ném cà chua, thả tim trêu nhau.</li>
        <li>Bỏ phiếu kín, ai nhiều phiếu nhất bị loại. Hoà thì bầu lại một lần giữa những người hoà.</li>
        <li>Gián điệp bị loại được đoán từ của cả phòng một lần. Đoán trúng là phe gián điệp thắng luôn.</li>
        <li>Cả phòng thắng khi loại hết gián điệp. Gián điệp thắng khi số gián điệp bằng số người còn lại.</li>
      </ul>
    ),
  },
  vedoan: {
    def: VeDoan,
    seats: 8,
    bots: true,
    idleMs: 0,
    timed: (s) => deadline(s as VDState),
    // máy tự canh giờ để đoán
    botEveryMs: 700,
    botDelayMs: 250,
    rules: (
      <ul>
        <li>Mỗi lượt một người chọn 1 trong 3 từ rồi vẽ, cả phòng gõ đáp án. Không cần gõ dấu.</li>
        <li>Đoán càng nhanh càng nhiều điểm; người vẽ được điểm theo số người đoán đúng.</li>
        <li>Gợi ý chữ cái hiện dần khi thời gian trôi. Ai cũng được vẽ ít nhất một lần mỗi vòng.</li>
        <li>Thiếu người thì thêm máy. Máy vẽ bằng nét tay thật và cũng đoán khi bạn vẽ, nhưng luôn nhường người chơi đoán trước.</li>
        <li>
          Máy không nhìn được tranh, nó chỉ hẹn giờ để đoán. Tranh của máy trích từ{' '}
          <a href="https://github.com/googlecreativelab/quickdraw-dataset" target="_blank" rel="noreferrer">Quick, Draw! của Google</a>, theo{' '}
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">giấy phép CC BY 4.0</a>.
        </li>
      </ul>
    ),
  },
}

/** Số ghế của phòng: kéo co đấu đơn chỉ có 4 ghế */
function seatCount(kind: GameKind, opts: GRoom['opts']) {
  return kind === 'keoco' && opts.mode === 'solo' ? SOLO_MAX : KINDS[kind].seats
}

/** Ghép ngẫu nhiên mà thiếu người thì cho máy vào tới chừng này chỗ */
const fillTo = (kind: GameKind, opts: GRoom['opts']) => (kind === 'covua' ? 2 : Math.max(KINDS[kind].def.minPlayers, Math.min(4, seatCount(kind, opts))))

function getName() {
  return getItem('ccn_name') || ''
}

export function GameApp({ info }: { info: GameInfo & { kind: GameKind } }) {
  const kind = info.kind
  const [name, setName] = useState(getName)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [room, setRoom] = useState<{ conn: GameConn; code: string; me: string } | null>(null)
  const [finding, setFinding] = useState(false)
  const match = useMemo(() => matcher(kind, (o) => seatCount(kind, o as GRoom['opts']), () => gameDb(kind)), [kind])
  const [idle, setIdle] = useState('') // mã phòng vừa tự rời vì bỏ quên
  const myName = name.trim() || 'Người chơi'
  const saveName = (n: string) => {
    setName(n)
    setItem('ccn_name', n)
  }

  const open = useCallback(
    async (code: string) => {
      setErr('')
      setBusy(true)
      try {
        const uid = await ensureGameAuth(kind, code)
        setRoom({ conn: connectGame(kind, code, uid, (old) => ({
            ...old,
            hostId: uid,
            createdAt: Date.now(),
            status: 'lobby',
            opts: { ...old.opts, pub: false, auto: false },
            seats: [{ id: uid, name: getName().trim() || 'Người chơi' }, ...Array(MAX_GSEATS - 1).fill(null)],
            g: undefined,
          })), code, me: uid })
        const url = new URL(location.href)
        url.searchParams.set('room', code)
        history.replaceState(null, '', url)
      } catch (e) {
        setErr(friendlyError(e))
      } finally {
        setBusy(false)
      }
    },
    [kind],
  )

  useEffect(() => {
    document.title = info.name + ' · Sảnh Trò Chơi'
    const code = new URLSearchParams(location.search).get('room')
    if (code && onlineEnabled && getName()) open(code.toUpperCase())
  }, [open, info.name])

  const leave = () => {
    room?.conn.close()
    setRoom(null)
    setIdle('')
    const url = new URL(location.href)
    url.searchParams.delete('room')
    history.replaceState(null, '', url)
  }

  const create = (uid: string, pub: boolean) =>
    createGameRoom(kind, uid, (c) => ({
      code: c,
      kind,
      hostId: uid,
      createdAt: Date.now(),
      status: 'lobby',
      seats: [{ id: uid, name: myName }, ...Array(MAX_GSEATS - 1).fill(null)],
      opts: { ...((kind === 'vedoan' ? { rounds: 2, drawSeconds: 80 } : KINDS[kind].defaults || { v: 1 }) as GRoom['opts']), ...(pub ? { pub, auto: true } : {}) },
    }))

  /** Ghép ngẫu nhiên: vào phòng đang chờ, chưa có thì mở phòng để người sau vào. `skip` = phòng vừa rời */
  const quick = async (skip = '') => {
    setErr('')
    setBusy(true)
    setFinding(true)
    try {
      const uid = await ensureGameAuth(kind)
      const code = (await match.join({ id: uid, name: myName }, (o) => o.code !== skip)) || (await create(uid, true))
      await open(code)
    } catch (e) {
      setErr(String((e as Error).message || e))
    } finally {
      setBusy(false)
      setFinding(false)
    }
  }

  if (room) return <GameRoomView key={room.code} kind={kind} info={info} conn={room.conn} code={room.code} myId={room.me} myName={myName} onLeave={leave} match={match} onMove={(code) => { room.conn.close(); open(code) }} onRematch={() => { leave(); quick(room.code) }} onIdle={() => { room.conn.close(); setRoom(null); setIdle(room.code) }} />
  if (idle) return <IdleNotice code={idle} busy={busy} err={err} onBack={() => open(idle)} onHome={leave} />

  const urlCode = new URLSearchParams(location.search).get('room') || ''
  return (
    <GameHome
      info={info}
      name={name}
      setName={saveName}
      err={err}
      busy={busy}
      initialCode={urlCode}
      finding={finding}
      onQuick={() => quick()}
      onCreate={async () => {
        setErr('')
        setBusy(true)
        let code = ''
        try {
          const uid = await ensureGameAuth(kind)
          code = await create(uid, false)
        } catch (e) {
          setErr(String((e as Error).message || e))
        } finally {
          setBusy(false)
        }
        if (code) open(code)
      }}
      onJoin={(code) => {
        if (!code.trim()) return setErr('Nhập mã phòng nhé.')
        open(code.trim().toUpperCase())
      }}
    />
  )
}

function GameHome(props: {
  info: GameInfo & { kind: GameKind }
  name: string
  setName: (n: string) => void
  err: string
  busy: boolean
  initialCode: string
  finding: boolean
  onQuick: () => void
  onCreate: () => void
  onJoin: (code: string) => void
}) {
  const [code, setCode] = useState(props.initialCode)
  const { info } = props
  return (
    <div className="home gh-home" style={{ ['--gc' as string]: info.color }}>
      <Bunting />
      {info.kind !== 'doannhac' && <MusicButton corner />}
      <ThemeButton corner />
      <div className="home-card">
        <div className="gh-hero" aria-hidden>
          <span>{info.emoji}</span>
        </div>
        <h1>{info.name}</h1>
        <p className="sub">{info.tagline}</p>
        <div className="gh-pill">{info.players}</div>
        <label className="field">
          <span>Tên của bạn</span>
          <input value={props.name} maxLength={18} placeholder="Nhập tên hiển thị" onChange={(e) => props.setName(e.target.value)} />
        </label>
        {onlineEnabled ? (
          <>
            <QuickButton finding={props.finding} disabled={props.busy || !props.name.trim()} onClick={props.onQuick} />
            <button className="btn big" disabled={props.busy || !props.name.trim()} onClick={props.onCreate}>
              {props.busy && !props.finding ? 'Đang tạo phòng…' : 'Tạo phòng mới'}
            </button>
            <div className="join-row">
              <input value={code} maxLength={8} placeholder="Mã phòng" onChange={(e) => setCode(e.target.value.toUpperCase())} />
              <button className="btn" disabled={!props.name.trim()} onClick={() => props.onJoin(code)}>
                Vào phòng
              </button>
            </div>
          </>
        ) : (
          <div className="note">Chế độ trực tuyến chưa được cấu hình.</div>
        )}
        {props.err && <div className="error">{props.err}</div>}
        <details className="rules">
          <summary>Luật chơi</summary>
          {KINDS[info.kind].rules}
        </details>
        <GameStrip current={info.kind} />
      </div>
    </div>
  )
}

function GameRoomView({
  kind,
  info,
  conn,
  code,
  myId,
  myName,
  match,
  onLeave,
  onMove,
  onRematch,
  onIdle,
}: {
  kind: GameKind
  info: GameInfo
  conn: GameConn
  code: string
  myId: string
  myName: string
  match: ReturnType<typeof matcher>
  onLeave: () => void
  onMove: (code: string) => void
  onRematch: () => void
  onIdle: () => void
}) {
  useIdle(true, onIdle)
  const cfg = KINDS[kind]
  const [room, setRoom] = useState<GRoom | null | undefined>(undefined)
  const [present, setPresent] = useState<Set<string>>(new Set())
  const [allChat, setChat] = useState<ChatMsg[]>([])
  // phòng được làm mới thì không hiện tin nhắn của nhóm trước
  const chat = useMemo(() => allChat.filter((m) => m.t >= (room?.resetAt ?? 0)), [allChat, room?.resetAt])
  const [pop, setPop] = useState<ChatMsg | null>(null)
  const [now, setNow] = useState(conn.now())
  const [connOk, setConnOk] = useState(true)
  const [everConn, setEverConn] = useState(false)
  const [netErr, setNetErr] = useState('')
  const [copied, setCopied] = useState(false)
  const [rawStrokes, setRawStrokes] = useState<{ key: string; data: unknown }[]>([])
  const lastChatId = useRef<string | null>(null)

  useEffect(() => conn.subscribe(setRoom), [conn])
  useEffect(() => conn.onPresence(setPresent), [conn])
  useEffect(() => {
    const iv = setInterval(() => setNow(conn.now()), 250)
    return () => clearInterval(iv)
  }, [conn])
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined
    const off = conn.onConnected((c) => {
      clearTimeout(t)
      if (c) {
        setConnOk(true)
        setEverConn(true)
      } else t = setTimeout(() => setConnOk(false), 2500)
    })
    const offE = conn.onError(setNetErr)
    return () => {
      clearTimeout(t)
      off()
      offE()
    }
  }, [conn])
  useEffect(() => {
    if (!netErr) return
    const t = setTimeout(() => setNetErr(''), 6000)
    return () => clearTimeout(t)
  }, [netErr])
  useEffect(
    () =>
      conn.onChat((msgs) => {
        setChat(msgs)
        const last = msgs[msgs.length - 1]
        if (lastChatId.current === null) {
          lastChatId.current = last?.id ?? ''
          return
        }
        if (!last || last.id === lastChatId.current) return
        lastChatId.current = last.id
        if (last.uid !== myId) setPop(last)
      }),
    [conn, myId],
  )
  useEffect(() => {
    if (!pop) return
    const t = setTimeout(() => setPop((p) => (p?.id === pop.id ? null : p)), 4500)
    return () => clearTimeout(t)
  }, [pop])
  useEffect(() => (kind === 'vedoan' ? conn.onStrokes(setRawStrokes) : undefined), [conn, kind])

  // nhạc nền nhỏ lại lúc chơi; Cướp Cờ nghe gọi số, Năm Mười nghe tiếng khúc khích nên nhỏ hơn nữa
  const inPlay = room?.status === 'playing'
  useEffect(() => {
    setMusicPlace(kind === 'doannhac' ? 'off' : !inPlay ? 'lobby' : kind === 'cuopco' || kind === 'nammuoi' ? 'soft' : 'play')
    return () => setMusicPlace('lobby')
  }, [kind, inPlay])

  // giữ nguyên mảng khi danh sách không đổi, vì bàn chơi dùng nó trong vòng lặp hoạt cảnh
  const absentKey = room ? room.seats.flatMap((s, i) => (s && !s.bot && !present.has(s.id) ? [i] : [])).join() : ''
  const absentSeats = useMemo(() => (absentKey ? absentKey.split(',').map(Number) : []), [absentKey])
  const state = useMemo(() => (room?.g ? cfg.def.normalize(room.g) : null), [room?.g, cfg.def])
  const mySeat = room ? room.seats.findIndex((s) => s?.id === myId) : -1
  const isHost = room?.hostId === myId
  const hostPresent = room ? present.has(room.hostId) : false
  const seatedPresent = room ? [...present].filter((id) => room.seats.some((s) => s && s.id === id)).sort() : []
  const driver = hostPresent ? isHost : seatedPresent[0] === myId

  const away = useAway(present, room ? [room.hostId, ...room.seats.flatMap((s) => (s && !s.bot ? [s.id] : []))] : [], now, connOk)
  const hostAway = !isHost && !!room && away(room.hostId) > 3000
  const { stand } = useLobby({ enabled: true, conn, room, seatCount: room ? seatCount(kind, room.opts) : 0, me: { id: myId, name: myName }, now, away, driver })

  // năm mười: báo cho phòng biết trang này vẽ được bản đồ mới
  const unmarked = kind === 'nammuoi' && !!room && (isHost || mySeat >= 0) && room.opts[mapMark(myId)] !== true
  useEffect(() => {
    if (unmarked)
      conn.mutate((r) => {
        const opts = r.hostId === myId || r.seats.some((s) => s?.id === myId) ? markMaps(r, myId) : null
        return opts ? { ...r, opts } : undefined
      })
  }, [unmarked, conn, myId])

  // mở ván; `fill` = số chỗ cần có máy ngồi thêm khi thiếu người (phòng ghép ngẫu nhiên)
  const start = (fill = 0) =>
    conn.mutate((r) => {
      if (r.status !== 'lobby') return
      if (fill) r.seats = [...addBots(r.seats.slice(0, seatCount(kind, r.opts)), cfg.def.minPlayers, fill, (i) => ({ id: 'bot' + i + Math.random().toString(36).slice(2, 5), name: BOT_NAMES[i], bot: true })), ...r.seats.slice(seatCount(kind, r.opts))]
      const seats = r.seats.map((s, i) => (s ? i : -1)).filter((i) => i >= 0 && i < cfg.seats)
      if (seats.length < cfg.def.minPlayers) return
      const hostSeat = r.seats.findIndex((s) => s?.id === r.hostId)
      const bots = seats.filter((i) => r.seats[i]?.bot)
      const extra = kind === 'vedoan' ? { used: loadUsedWords() } : kind === 'baobo' ? { fx: allKnow(r.seats, r.opts) } : kind === 'nammuoi' ? { newMaps: allNewMaps(r, present, conn.now()) } : kind === 'bancung' ? { x: bnAllKnow(r.seats, r.opts) } : kind === 'caulong' ? { real: clAllKnow(r.seats, r.opts) } : kind === 'sungnuoc' ? { maps: snAllKnow(r.seats, r.opts) } : {}
      r.g = cfg.def.newState(seats, Math.random, { ...r.opts, ...extra, host: hostSeat >= 0 ? hostSeat : seats[0], now: conn.now(), bots })
      if (kind === 'giandiep') r.opts = { ...r.opts, recent: rememberPair(r.opts.recent, (r.g as GDState).pair) }
      if (kind === 'sungnuoc') r.opts = { ...r.opts, last: (r.g as SNState).map }
      r.status = 'playing'
      return r
    })
  // nhảy bao bố, bắn cung, cầu lông, súng nước: báo cho cả phòng biết trang này chơi được luật mới, ghi một lần lúc ngồi vào ghế
  const mark = kind === 'baobo' ? knowsKey(myId) : kind === 'bancung' ? bnKnowsKey(myId) : kind === 'caulong' ? clKnowsKey(myId) : kind === 'sungnuoc' ? snKnowsKey(myId) : ''
  const unknown = !!mark && room?.status === 'lobby' && mySeat >= 0 && room.opts[mark] !== true
  useEffect(() => {
    if (!unknown) return
    conn.mutate((r) => {
      if (r.status !== 'lobby' || !r.seats.some((q) => q?.id === myId) || r.opts[mark] === true) return
      r.opts = { ...r.opts, [mark]: true }
      return r
    })
  }, [unknown, mark, conn, myId])
  // phòng do nút Chơi ngay mở
  const auto = room?.opts.auto === true
  const backToLobby = () =>
    conn.mutate((r) => {
      if (r.status === 'lobby') return
      r.status = 'lobby'
      delete r.g
      if (r.opts.auto) r.seats = dropBots(r.seats)
      return r
    })
  const pairing = useMatch({
    on: room?.opts.pub === true, auto, live: connOk, conn, room, code, me: { id: myId, name: myName }, match, min: cfg.def.minPlayers, seatCount: room ? seatCount(kind, room.opts) : 0,
    present, now, away, driver, start: () => start(room ? fillTo(kind, room.opts) : 0), again: backToLobby, move: onMove,
  })

  // áp dụng hành động lên trạng thái chung (mọi máy dùng cùng luật)
  const hideArena = useCallback((rid: string) => conn.arena<HideMove, HideEv>(rid), [conn])
  const waterArena = useCallback((rid: string) => conn.arena<WaterMove, WaterEv>(rid), [conn])
  const act = useCallback(
    (seat: number, a: unknown) =>
      conn.mutate((r) => {
        if (r.status !== 'playing' || !r.g) return
        const s = cfg.def.normalize(r.g)
        const n = cfg.def.apply(s, seat, a, Math.random)
        if (!n || n === s) return
        r.g = n
        if (cfg.def.result(n)) r.status = 'over'
        return r
      }),
    [conn, cfg.def],
  )

  // bot + hết giờ: máy điều khiển đi thay; máy khác dự phòng sau 5 giây
  const seqRef = useRef({ seq: -1, at: 0 })
  const sentRef = useRef('')
  const seq = (state as { seq?: number } | null)?.seq ?? -1
  useEffect(() => {
    if (seq !== seqRef.current.seq) seqRef.current = { seq, at: conn.now() }
  }, [seq, conn])
  useEffect(() => {
    if (!room || room.status !== 'playing' || !state) return
    const turn = cfg.def.turn(state)
    if (turn < 0) return
    const extra = driver ? 0 : 5000
    let due = false
    if (cfg.timed) {
      const dl = cfg.timed(state)
      due = dl > 0 && now >= dl + extra
    } else {
      const isBot = !!room.seats[turn]?.bot || (!present.has(room.seats[turn]?.id || '') && now - seqRef.current.at > 8000)
      due = now - seqRef.current.at >= (isBot ? (cfg.waitMs?.(state, turn) ?? 1500) : cfg.idleMs) + extra
    }
    const tag = `${seq}:${turn}`
    if (!due || sentRef.current === tag) return
    sentRef.current = tag
    const s = state
    // các game này cần giờ thật (hoạt cảnh lượt kế tiếp, xử hết giờ) nên máy chỉ gửi nhịp đồng hồ
    act(turn, TICK_KINDS.has(kind) ? { t: 'tick', now: conn.now() } : cfg.def.bot(s, turn, Math.random))
  }, [now, room, state, driver, kind, cfg, act, seq, present, conn])

  // nhịp cố định: phòng đổi trạng thái liên tục cũng không làm máy bị hoãn
  const live = useRef({ room, state })
  useEffect(() => {
    live.current = { room, state }
  })
  useEffect(() => {
    if (!cfg.botTickMs || !driver) return
    const iv = setInterval(() => {
      const { room: r, state: s } = live.current
      if (!s || r?.status !== 'playing') return
      r.seats.forEach((st, i) => {
        if (!st?.bot) return
        const a = (cfg.def.bot as (s: unknown, seat: number, r: () => number, now?: number) => { t?: string })(s, i, Math.random, conn.now())
        if (a.t !== 'tick') act(i, a)
      })
    }, cfg.botTickMs)
    return () => clearInterval(iv)
  }, [cfg, driver, act, conn])
  // nối từ: tải từ điển ngay khi vào phòng chờ
  useEffect(() => {
    if (kind === 'noitu') loadDict().catch(() => {})
  }, [kind])

  const vdInk = useRef(0)
  const botPulse = cfg.botEveryMs ? Math.floor(now / cfg.botEveryMs) : 0
  // máy (bot) trong game tính giờ: mỗi ~1,2 giây cho từng ghế máy một nước (đặt cược, bỏ phiếu…)
  useEffect(() => {
    if (!cfg.timed || cfg.botTickMs || cfg.ownBot || !driver || !room || room.status !== 'playing' || !state) return
    const t = setTimeout(() => {
      room.seats.forEach((st, i) => {
        if (!st?.bot) return
        const a =
          kind === 'vedoan'
            ? botMove(state as VDState, i, Math.random, conn.now(), vdInk.current)
            : (cfg.def.bot as (s: unknown, seat: number, r: () => number, now?: number) => { t?: string })(state, i, Math.random, conn.now())
        if (a && a.t !== 'tick') act(i, a)
      })
    }, cfg.botDelayMs ?? 1200)
    return () => clearTimeout(t)
  }, [cfg, kind, driver, room, state, act, conn, botPulse])

  // cờ tướng: máy nghĩ trên luồng nền
  const thinker = kind === 'cotuong' && driver && room?.status === 'playing' ? (state as CTState | null) : null
  // kéo co: các hàm giữ nguyên giữa những lần vẽ lại, vì bàn chơi dùng chúng trong vòng lặp hoạt cảnh
  const getNow = useCallback(() => conn.now(), [conn])
  const onPulls = useCallback((cb: Parameters<GameConn['onPulls']>[0]) => conn.onPulls(cb), [conn])
  const sendPull = useCallback((seat: number, p: Parameters<GameConn['sendPull']>[1]) => conn.sendPull(seat, p), [conn])

  useBotMind({ state: thinker, act, getNow })
  // cờ tướng: khán đài và ván kế tiếp
  const onFans = useCallback((cb: Parameters<GameConn['onFans']>[0]) => conn.onFans(cb), [conn])
  const sendFan = useCallback((x: object) => conn.sendFan(x), [conn])
  const stands = useStands({ enabled: kind === 'cotuong' && !!room, listen: onFans, send: sendFan, myId, myName, present })
  const seatIds = useMemo(() => (room ? room.seats.map((s) => s?.id) : []), [room])
  const nextChess = (red: number, swap?: { seat: number; id: string; name: string }) => {
    conn.mutate((r) => {
      if (r.status !== 'over') return
      if (swap) {
        if (r.seats.some((s) => s?.id === swap.id)) return
        r.seats[swap.seat] = { id: swap.id, name: swap.name }
      }
      const seats = [0, 1].filter((i) => r.seats[i])
      if (seats.length < 2) return
      r.g = cfg.def.newState(seats, Math.random, { ...r.opts, host: 0, red, now: conn.now(), bots: seats.filter((i) => r.seats[i]?.bot) })
      r.status = 'playing'
      return r
    })
  }

  // nhảy bao bố
  const onRuns = useCallback((cb: Parameters<GameConn['onRuns']>[0]) => conn.onRuns(cb), [conn])
  const sendRun = useCallback((seat: number, m: Parameters<GameConn['sendRun']>[1]) => conn.sendRun(seat, m), [conn])

  // bắn bi: hướng ngắm và cảm xúc
  const onSignals = useCallback((cb: Parameters<GameConn['onSignals']>[0]) => conn.onSignals(cb), [conn])
  const sendSignal = useCallback((seat: number, m: Parameters<GameConn['sendSignal']>[1]) => conn.sendSignal(seat, m), [conn])

  // xì dách: kho bài kín và động tác nặn
  const vault = useCallback((rid: string) => conn.vault(rid), [conn])
  const onNans = useCallback((cb: Parameters<GameConn['onNans']>[0]) => conn.onNans(cb), [conn])
  const sendNan = useCallback((seat: number, m: Parameters<GameConn['sendNan']>[1]) => conn.sendNan(seat, m), [conn])

  // đặt bom: mỗi hiệp một đường riêng
  const arena = useCallback((rid: string) => conn.arena<MoveMsg, NewEv>(rid), [conn])
  const clearArenas = useCallback((keep: string) => conn.clearArenas(keep), [conn])

  const cauArena = useCallback((rid: string) => conn.arena<CauMove, CauEv>(rid), [conn])
  const lonArena = useCallback((rid: string) => conn.arena<LonMove, LonEv>(rid), [conn])
  const coArena = useCallback((rid: string) => conn.arena<CoMove, CoEv>(rid), [conn])

  // đoán bài hát: tiếng đàn đi đường riêng; dọn tiếng của lượt trước khi sang lượt mới
  const onNotes = useCallback((cb: Parameters<GameConn['onNotes']>[0]) => conn.onNotes(cb), [conn])
  const sendNotes = useCallback((b: Parameters<GameConn['sendNotes']>[0]) => conn.sendNotes(b), [conn])
  const dn = kind === 'doannhac' ? (state as DNState | null) : null
  useEffect(() => (kind === 'doannhac' ? wakeOnTouch() : undefined), [kind])
  const mixAudio = room?.opts.deck === 'host'
  useEffect(() => {
    if (kind !== 'doannhac') return
    setAudioSession(mixAudio)
    return () => setAudioSession(null)
  }, [kind, mixAudio])
  // dọn lúc chọn bài mới, lúc hết ván và lúc huỷ ván
  const quiet = kind !== 'doannhac' || !room ? '' : !dn ? 'lobby' : dn.phase === 'choose' || dn.phase === 'over' ? dn.phase + dn.t0 : ''
  useEffect(() => {
    if (quiet && driver && mySeat >= 0) conn.clearSounds()
  }, [quiet, driver, mySeat, conn])

  // dọn nét vẽ của lượt trước
  const curKey = kind === 'vedoan' && state ? strokeKey(state as VDState) : ''
  const choosing = kind === 'vedoan' && (state as VDState | null)?.phase === 'choose'
  const strokes = useMemo(() => {
    if (kind !== 'vedoan') return [] as Stroke[]
    const out: Stroke[] = []
    for (const it of rawStrokes) {
      const d = it.data as { k?: string }
      if (d?.k !== curKey) continue
      const s = normalizeStroke(d)
      if (s) out.push(s)
    }
    return out
  }, [rawStrokes, curKey, kind])
  useEffect(() => {
    if (kind !== 'vedoan' || !driver || !curKey) return
    // lúc đang chọn từ thì bảng phải trống (ván trước huỷ giữa chừng có thể để lại nét trùng khoá)
    const old = rawStrokes.filter((it) => choosing || (it.data as { k?: string })?.k !== curKey).map((it) => it.key)
    if (old.length) conn.removeStrokes(old)
  }, [curKey, choosing, rawStrokes, driver, kind, conn])
  useEffect(() => {
    vdInk.current = inkOf(strokes)
  }, [strokes])

  // vẽ: tới lượt ghế máy thì máy điều khiển cầm bút thay
  const vd = kind === 'vedoan' ? (state as VDState | null) : null
  useBotArtist({
    state: driver && vd && room?.status === 'playing' && room.seats[vd.drawer]?.bot ? vd : null,
    strokes,
    preload: kind === 'vedoan' && !!room?.seats.some((s) => s?.bot),
    getNow,
    add: (s) => conn.addStroke({ ...s, k: curKey }),
    remove: (ids) => {
      const set = new Set(ids)
      conn.removeStrokes(rawStrokes.filter((it) => set.has(String((it.data as { id?: string })?.id))).map((it) => it.key))
    },
  })

  // vẽ: nhớ các từ đã ra trên máy này để ván sau (kể cả phòng sau) không lặp tới khi hết kho
  const vdUsed = kind === 'vedoan' && state ? (state as VDState).used : null
  const vdUsedKey = vdUsed ? vdUsed.length + ':' + vdUsed[vdUsed.length - 1] : ''
  useEffect(() => {
    if (vdUsed) saveUsedWords(vdUsed)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vdUsedKey])

  // móc cho kiểm thử tự động
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>
    w.__ccnGRoom = room
    w.__ccnStrokes = strokes.length
    // chỉ có trong bản chạy với máy chủ giả lập: đặt vật phẩm để thử
    if (import.meta.env.VITE_FIREBASE_EMULATOR && kind === 'noitu')
      w.__ccnSetItems = (items: string) =>
        conn.mutate((r) => {
          const s = cfg.def.normalize(r.g) as NTState
          s.items[mySeat] = items
          r.g = s
          return r
        })
    if (import.meta.env.VITE_FIREBASE_EMULATOR && kind === 'tiphu')
      w.__ccnPatch = (patch: Partial<TPState>, limit = 15000) =>
        conn.mutate((r) => {
          const s = cfg.def.normalize(r.g) as TPState
          r.g = { ...s, ...patch, seq: s.seq + 1, t0: conn.now(), until: conn.now() + limit }
          return r
        })
    if (import.meta.env.VITE_FIREBASE_EMULATOR && kind === 'covua')
      w.__ccnSetClock = (ms: number) =>
        conn.mutate((r) => {
          const s = cfg.def.normalize(r.g) as CVState
          r.g = { ...s, clk: [ms, ms], t0: conn.now(), seq: s.seq + 1 }
          return r
        })
    if (import.meta.env.VITE_FIREBASE_EMULATOR && kind === 'cotuong')
      w.__ccnPatch = (patch: Partial<CTState>) =>
        conn.mutate((r) => {
          const s = cfg.def.normalize(r.g) as CTState
          r.g = { ...s, ...patch, seq: s.seq + 1, t0: conn.now() }
          return r
        })
    if (import.meta.env.VITE_FIREBASE_EMULATOR && kind === 'banbi')
      w.__ccnBiPower = (v: number) =>
        conn.mutate((r) => {
          const s = cfg.def.normalize(r.g) as BBiState
          r.g = { ...s, power: s.power.map(() => v) }
          return r
        })
    w.__ccnBotMove = () => {
      if (!state || mySeat < 0) return
      act(mySeat, (cfg.def.bot as (s: unknown, seat: number, r: () => number, now?: number) => unknown)(state, mySeat, Math.random, conn.now()))
    }
  }, [room, strokes.length, state, mySeat, act, cfg.def, conn, kind])

  if (room === undefined) return <div className="loading">Đang vào phòng…</div>
  if (room === null)
    return (
      <div className="loading">
        <p>Không tìm thấy phòng này.</p>
        <button className="btn" onClick={onLeave}>
          Về trang chủ
        </button>
      </div>
    )

  const banner = !connOk
    ? everConn
      ? 'Mất kết nối tới máy chủ, đang tự kết nối lại… Ván chơi vẫn được giữ nguyên.'
      : 'Máy chủ đang đông người chơi, đang thử kết nối… Bạn chờ chút hoặc quay lại sau ít phút nhé.'
    : netErr
  const seatTotal = seatCount(kind, room.opts)
  const seatsShown = room.seats.slice(0, seatTotal)
  const solo = kind === 'keoco' && room.opts.mode === 'solo'
  const waterTeams = kind === 'sungnuoc' && room.opts.mode === 'team'
  const teams = kind === 'keoco' || kind === 'caulong' || kind === 'cuopco' // ghế chẵn lẻ là hai đội
  const filled = seatsShown.filter(Boolean).length
  // cầu lông: mấy người đầu lên sân, còn lại chờ
  const court = kind === 'caulong' ? courtSize(room.opts.mode) : MAX_GSEATS
  const waits = (i: number) => (seatsShown[i] ? seatsShown.slice(0, i).filter(Boolean).length : i) >= court
  const lobby = room.status === 'lobby'
  // cờ vua đánh nhiều ván liền, chủ phòng dừng lúc nào cũng được
  const cvEnd = kind === 'covua' && !!(state as CVState | null)?.end
  const boardSeats = room.seats.map((s) => (s ? { name: s.name, bot: s.bot } : null))
  const link = location.origin + info.path + '?room=' + code

  const mutateLobby = (fn: (r: GRoom) => GRoom | void) =>
    conn.mutate((r) => {
      if (r.status !== 'lobby') return
      return fn(r)
    })
  // gián điệp: không cho lỡ tay nhắn thẳng từ của mình ra khung trò chuyện giữa ván
  const sendChat = async (t: string) =>
    kind === 'giandiep' && state && room.status === 'playing' && mentions(t, wordOf(state as GDState, mySeat))
      ? 'Tin này có từ bí mật của bạn, sửa lại nhé.'
      : conn.sendChat(t, myName)

  let board: ReactNode = null
  if (state && !lobby) {
    if (kind === 'oanquan')
      board = <OanQuanBoard state={state as OQState} seats={boardSeats} mySeat={mySeat} onAction={(a: OQAction) => act(mySeat, a)} />
    else if (kind === 'homot')
      board = <HoMotBoard state={state as HMState} seats={boardSeats} mySeat={mySeat} onAction={(a: HMAction) => act(mySeat, a)} />
    else if (kind === 'baucua')
      board = <BauCuaBoard state={state as BCState} seats={boardSeats} mySeat={mySeat} now={now} onAction={(a: BCAction) => act(mySeat, a)} />
    else if (kind === 'xidach')
      board = (
        <XiDachBoard
          state={state as XDState}
          seats={boardSeats}
          mySeat={mySeat}
          myId={myId}
          ids={seatIds}
          driver={driver}
          absent={absentSeats}
          now={now}
          getNow={getNow}
          vault={vault}
          onNans={onNans}
          sendNan={sendNan}
          act={act as (seat: number, a: XDAction) => void}
        />
      )
    else if (kind === 'masoi')
      board = <MaSoiBoard state={state as MSState} seats={boardSeats} mySeat={mySeat} now={now} onAction={(a: MSAction) => act(mySeat, a)} />
    else if (kind === 'keoco')
      board = (
        <KeoCoBoard
          state={state as KCState}
          seats={boardSeats}
          mySeat={mySeat}
          now={now}
          getNow={getNow}
          driver={driver}
          absent={room.seats.flatMap((s, i) => (s && !s.bot && !present.has(s.id) ? [i] : []))}
          onPulls={onPulls}
          sendPull={sendPull}
          onAction={(a: KCAction) => act(mySeat, a)}
        />
      )
    else if (kind === 'baobo')
      board = (
        <BaoBoBoard
          state={state as BBState}
          seats={boardSeats}
          mySeat={mySeat}
          now={now}
          getNow={getNow}
          driver={driver}
          absent={absentSeats}
          onRuns={onRuns}
          sendRun={sendRun}
          onAction={(a: BBAction) => act(mySeat >= 0 ? mySeat : (state as BBState).players[0], a)}
        />
      )
    else if (kind === 'noitu')
      board = <NoiTuBoard state={state as NTState} seats={boardSeats} mySeat={mySeat} now={now} getNow={getNow} onAction={(a: NTAction) => act(mySeat, a)} />
    else if (kind === 'giandiep') {
      const said: Record<number, string> = {}
      for (const m of chat.slice(-12)) {
        const i = room.seats.findIndex((s) => s?.id === m.uid)
        if (i >= 0 && now - m.t < 6000) said[i] = m.text
      }
      board = (
        <GianDiepBoard
          state={state as GDState}
          seats={boardSeats}
          mySeat={mySeat}
          now={now}
          said={said}
          recent={chat.slice(-4)}
          onSay={sendChat}
          onAction={(a: GDAction) => act(mySeat, a)}
        />
      )
    } else if (kind === 'datbom')
      board = (
        <DatBomBoard
          state={state as DBState}
          seats={boardSeats}
          mySeat={mySeat}
          now={now}
          getNow={getNow}
          driver={driver}
          absent={room.seats.flatMap((s, i) => (s && !s.bot && !present.has(s.id) ? [i] : []))}
          arena={arena}
          clearArenas={clearArenas}
          onAction={(a: DBAction) => act(mySeat >= 0 ? mySeat : (state as DBState).players[0], a)}
        />
      )
    else if (kind === 'tatlon')
      board = (
        <TatLonBoard
          state={state as TLState}
          seats={boardSeats}
          mySeat={mySeat}
          now={now}
          getNow={getNow}
          driver={driver}
          absent={room.seats.flatMap((s, i) => (s && !s.bot && !present.has(s.id) ? [i] : []))}
          arena={lonArena}
          clearArenas={clearArenas}
          onAction={(a: TLAction) => act(mySeat >= 0 ? mySeat : (state as TLState).players[0], a)}
        />
      )
    else if (kind === 'caulong')
      board = (
        <CauLongBoard
          state={state as CLState}
          seats={boardSeats}
          mySeat={mySeat}
          now={now}
          getNow={getNow}
          driver={driver}
          absent={absentSeats}
          arena={cauArena}
          clearArenas={clearArenas}
          onAction={(a: CLAction) => act(mySeat >= 0 ? mySeat : (state as CLState).players[0], a)}
        />
      )
    else if (kind === 'cuopco')
      board = (
        <CuopCoBoard
          state={state as CCState}
          seats={boardSeats}
          mySeat={mySeat}
          now={now}
          getNow={getNow}
          driver={driver}
          absent={absentSeats}
          arena={coArena}
          clearArenas={clearArenas}
          onAction={(a: CCAction) => act(mySeat >= 0 ? mySeat : (state as CCState).players[0], a)}
        />
      )
    else if (kind === 'sungnuoc')
      board = (
        <SungNuocBoard
          state={state as SNState}
          seats={boardSeats}
          mySeat={mySeat}
          now={now}
          getNow={getNow}
          driver={driver}
          absent={absentSeats}
          arena={waterArena}
          clearArenas={clearArenas}
          onAction={(a: SNAction) => act(mySeat >= 0 ? mySeat : (state as SNState).players[0], a)}
        />
      )
    else if (kind === 'nammuoi')
      board = (
        <NamMuoiBoard
          state={state as NMState}
          seats={boardSeats}
          mySeat={mySeat}
          now={now}
          getNow={getNow}
          driver={driver}
          absent={room.seats.flatMap((s, i) => (s && !s.bot && !present.has(s.id) ? [i] : []))}
          arena={hideArena}
          clearArenas={clearArenas}
          onAction={(a: NMAction) => act(mySeat >= 0 ? mySeat : (state as NMState).players[0], a)}
        />
      )
    else if (kind === 'tiphu')
      board = <TiPhuBoard state={state as TPState} seats={boardSeats} mySeat={mySeat} now={now} getNow={getNow} onAction={(a: TPAction) => act(mySeat, a)} />
    else if (kind === 'covua')
      board = <CoVuaBoard state={state as CVState} seats={boardSeats} mySeat={mySeat} now={now} getNow={getNow} absent={absentSeats} onAction={(a: CVAction) => act(mySeat, a)} />
    else if (kind === 'bancung')
      board = <BanCungBoard state={state as BNState} seats={boardSeats} mySeat={mySeat} now={now} getNow={getNow} onAction={(a: BNAction) => act(mySeat, a)} />
    else if (kind === 'cotuong')
      board = <CoTuongBoard state={state as CTState} seats={boardSeats} mySeat={mySeat} now={now} getNow={getNow} absent={absentSeats} ids={seatIds} stands={stands} onNext={isHost || mySeat >= 0 ? nextChess : null} onAction={(a: CTAction) => act(mySeat, a)} />
    else if (kind === 'banbi')
      board = (
        <BanBiBoard
          state={state as BBiState}
          seats={boardSeats}
          mySeat={mySeat}
          now={now}
          getNow={getNow}
          driver={driver}
          absent={absentSeats}
          onSignals={onSignals}
          sendSignal={sendSignal}
          onAction={(a: BBiAction) => act(a.t === 'tick' ? (state as BBiState).cur : mySeat, a)}
        />
      )
    else if (kind === 'doannhac')
      board = (
        <DoanNhacBoard
          state={state as DNState}
          seats={boardSeats}
          mySeat={mySeat}
          now={now}
          getNow={getNow}
          onNotes={onNotes}
          sendNotes={sendNotes}
          onAction={(a: DNAction) => act(mySeat, a)}
        />
      )
    else
      board = (
        <VeDoanBoard
          state={state as VDState}
          seats={boardSeats}
          mySeat={mySeat}
          now={now}
          onAction={(a: VDAction) => act(mySeat, a)}
          strokes={strokes}
          onStroke={(s) => conn.addStroke({ ...s, k: curKey })}
          onClear={() => conn.removeStrokes(rawStrokes.map((it) => it.key))}
          onUndo={() => {
            const mine = strokes.filter((s) => s.seat === mySeat)
            if (!mine.length) return
            const g = mine[mine.length - 1].id.replace(/\.\d+$/, '')
            const ids = new Set(strokes.filter((s) => s.id.replace(/\.\d+$/, '') === g).map((s) => s.id))
            conn.removeStrokes(rawStrokes.filter((it) => ids.has(String((it.data as { id?: string })?.id))).map((it) => it.key))
          }}
        />
      )
  }

  return (
    <div className={'gh-room gh-' + kind} style={{ ['--gc' as string]: info.color }}>
      {banner && (
        <div className="net-banner" role="status">
          {banner}
        </div>
      )}
      <header className="topbar">
        <button className="btn ghost sm" onClick={onLeave}>
          ← Thoát
        </button>
        <div className="title">
          <h1>
            {info.emoji} {info.name}
          </h1>
          <span className="code">
            <span className="code-label">Mã phòng </span><b>{code}</b>
          </span>
        </div>
        <div className="tools">
          {kind !== 'doannhac' && <MusicButton />}
          <ThemeButton />
          <button
            className="btn sm"
            onClick={() => {
              navigator.clipboard?.writeText(link).then(
                () => setCopied(true),
                () => setCopied(false),
              )
              setTimeout(() => setCopied(false), 1800)
            }}
          >
            {copied ? 'Đã chép link' : 'Mời bạn'}
          </button>
        </div>
      </header>

      {lobby ? (
        <main className="gh-lobby">
          <section className="gh-card">
            <h2>{auto ? 'Phòng ghép ngẫu nhiên' : 'Phòng chờ'}</h2>
            <p className="muted">
              {filled}/{seatTotal} người · cần ít nhất {cfg.def.minPlayers} người để bắt đầu
            </p>
            {pairing && <MatchBox view={pairing} status="lobby" min={cfg.def.minPlayers} seated={mySeat >= 0} onStart={() => start(fillTo(kind, room.opts))} />}
            <div className="gh-seats">
              {seatsShown.map((s, i) => (
                <div key={i} className={'gh-seat' + (s ? ' on' : '')} style={{ ['--sc' as string]: teams && !waits(i) ? SIDE_COLORS[solo ? i : i % 2] : waterTeams ? SN_TEAM_COLORS[i % 2] : SEAT_COLORS[i] }}>
                  <span className="gh-dot" />
                  {s ? (
                    <span className="gh-seat-name">
                      <b>
                        {s.bot ? '🤖 ' : ''}
                        {s.name}
                      </b>
                      <small>
                        {teams && !solo && (waits(i) ? 'chờ sân' : TEAM_NAMES[i % 2]) + ' '}
                        {waterTeams && SN_TEAMS[i % 2] + ' '}
                        {s.id === room.hostId && 'chủ phòng'}
                        {s.id === myId && (s.id === room.hostId ? ' · bạn' : 'bạn')}
                        {!s.bot && !present.has(s.id) && ' · mất kết nối'}
                      </small>
                    </span>
                  ) : (
                    <span className="muted">Ghế trống{teams && !solo && ' · ' + (waits(i) ? 'chờ sân' : TEAM_NAMES[i % 2])}{waterTeams && ' · ' + SN_TEAMS[i % 2]}</span>
                  )}
                  <span className="gh-seat-act">
                    {!s && mySeat < 0 && (
                      <button
                        className="btn xs"
                        onClick={() =>
                          mutateLobby((r) => {
                            if (r.seats[i] || r.seats.some((x) => x?.id === myId)) return
                            r.seats[i] = { id: myId, name: myName }
                            return r
                          })
                        }
                      >
                        Ngồi đây
                      </button>
                    )}
                    {!s && isHost && cfg.bots && (
                      <button
                        className="btn xs ghost"
                        onClick={() =>
                          mutateLobby((r) => {
                            if (r.seats[i]) return
                            r.seats[i] = { id: 'bot' + i + Math.random().toString(36).slice(2, 5), name: BOT_NAMES[i], bot: true }
                            return r
                          })
                        }
                      >
                        Thêm máy
                      </button>
                    )}
                    {s && (isHost ? s.id !== myId && (!auto || s.bot) : s.id === myId) && (
                      <button
                        className="btn xs ghost"
                        title="Rời ghế"
                        onClick={() => {
                          if (s.id === myId) stand()
                          mutateLobby((r) => {
                            r.seats[i] = null
                            return r
                          })
                        }}
                      >
                        ✕
                      </button>
                    )}
                  </span>
                </div>
              ))}
            </div>
            {kind === 'vedoan' && (
              <div className="gh-opts">
                <label>
                  Số vòng
                  <select
                    value={Number(room.opts.rounds || 2)}
                    disabled={!isHost}
                    onChange={(e) =>
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, rounds: Number(e.target.value) }
                        return r
                      })
                    }
                  >
                    {[1, 2, 3].map((n) => (
                      <option key={n} value={n}>
                        {n} vòng
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Thời gian vẽ
                  <select
                    value={Number(room.opts.drawSeconds || 80)}
                    disabled={!isHost}
                    onChange={(e) =>
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, drawSeconds: Number(e.target.value) }
                        return r
                      })
                    }
                  >
                    {[60, 80, 100].map((n) => (
                      <option key={n} value={n}>
                        {n} giây
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {kind === 'doannhac' && (
              <div className="gh-opts">
                <label>
                  {(room.opts.deck || 'listen') === 'listen' ? 'Số bài' : 'Số vòng'}
                  <select
                    value={Number(room.opts.rounds || 2)}
                    disabled={!isHost}
                    onChange={(e) =>
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, rounds: Number(e.target.value) }
                        return r
                      })
                    }
                  >
                    {[1, 2, 3].map((n) => (
                      <option key={n} value={n}>
                        {(room.opts.deck || 'listen') === 'listen' ? `${n * 5} bài` : `${n} vòng`}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Mỗi lượt
                  <select
                    value={Number(room.opts.playSeconds || 60)}
                    disabled={!isHost}
                    onChange={(e) =>
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, playSeconds: Number(e.target.value) }
                        return r
                      })
                    }
                  >
                    {[45, 60, 75].map((n) => (
                      <option key={n} value={n}>
                        {n} giây
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Kiểu bài
                  <select
                    value={String(room.opts.deck || 'listen')}
                    disabled={!isHost}
                    onChange={(e) =>
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, deck: e.target.value }
                        return r
                      })
                    }
                  >
                    <option value="listen">Nghe và đoán (game tự phát nhạc)</option>
                    <option value="tune">Tự gõ đàn cho cả phòng đoán</option>
                    <option value="emoji">Nhạc trẻ (đàn tự do, xếp hình)</option>
                    <option value="mix">Trộn cả hai</option>
                    <option value="host">Quản trò mở nhạc (loa hoặc gọi nhóm)</option>
                  </select>
                </label>
              </div>
            )}
            {kind === 'doannhac' && <SoundCheck />}
            {kind === 'baucua' && (
              <div className="gh-opts">
                <label>
                  Số ván
                  <select
                    value={Number(room.opts.rounds || 10)}
                    disabled={!isHost}
                    onChange={(e) =>
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, rounds: Number(e.target.value) }
                        return r
                      })
                    }
                  >
                    {[5, 10, 15].map((n) => (
                      <option key={n} value={n}>
                        {n} ván
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Nhà cái
                  <select
                    value={bankerModeOf(room.opts.banker ?? 'claim')}
                    disabled={!isHost}
                    onChange={(e) =>
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, banker: e.target.value }
                        return r
                      })
                    }
                  >
                    <option value="claim">Giành cái mỗi ván</option>
                    <option value="rotate">Xoay vòng theo ghế</option>
                    <option value="none">Không có, nhà chung trả</option>
                  </select>
                </label>
              </div>
            )}
            {kind === 'xidach' && (
              <div className="gh-opts">
                {(
                  [
                    ['Số ván', 'rounds', XD_ROUNDS, XD_ROUND_CHOICES.map((n) => [n, `${n} ván`])],
                    ['Nhà cái', 'banker', 'rotate', [['rotate', 'Xoay vòng mỗi ván'], ['steal', 'Được xì dách thì giành cái']]],
                  ] as [string, string, string | number, [string | number, string][]][]
                ).map(([label, key, def, choices]) => (
                  <label key={key}>
                    {label}
                    <select
                      value={String(room.opts[key] ?? def)}
                      disabled={!isHost}
                      onChange={(e) => {
                        const v = typeof def === 'number' ? Number(e.target.value) : e.target.value
                        mutateLobby((r) => {
                          r.opts = { ...r.opts, [key]: v }
                          return r
                        })
                      }}
                    >
                      {choices.map(([v, text]) => (
                        <option key={v} value={v}>
                          {text}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            )}
            {kind === 'keoco' && (
              <div className="gh-opts">
                <label>
                  Kiểu chơi
                  <select
                    value={solo ? 'solo' : 'team'}
                    disabled={!isHost}
                    onChange={(e) =>
                      mutateLobby((r) => {
                        const mode = e.target.value
                        if (mode === 'solo') {
                          // dồn mọi người về 4 ghế đầu
                          const sat = r.seats.filter(Boolean)
                          if (sat.length > SOLO_MAX) return
                          if (r.seats.slice(SOLO_MAX).some(Boolean)) r.seats = [...sat, ...Array(MAX_GSEATS - sat.length).fill(null)]
                        }
                        r.opts = { ...r.opts, mode }
                        return r
                      })
                    }
                  >
                    <option value="team">Đấu đội (2–8 người)</option>
                    <option value="solo" disabled={filled > SOLO_MAX}>
                      Đấu đơn (2–4 người)
                    </option>
                  </select>
                </label>
                <label>
                  Thắng trận khi
                  <select
                    value={Number(room.opts.need || 2)}
                    disabled={!isHost}
                    onChange={(e) =>
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, need: Number(e.target.value) }
                        return r
                      })
                    }
                  >
                    {[1, 2, 3].map((n) => (
                      <option key={n} value={n}>
                        thắng {n} hiệp
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {kind === 'baobo' && (
              <div className="gh-opts">
                <label>
                  Số chặng
                  <select
                    value={Number(room.opts.rounds || 3)}
                    disabled={!isHost}
                    onChange={(e) =>
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, rounds: Number(e.target.value) }
                        return r
                      })
                    }
                  >
                    {[1, 3, 5].map((n) => (
                      <option key={n} value={n}>
                        {n} chặng
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {kind === 'bancung' && (
              <div className="gh-opts">
                <label>
                  Số vòng
                  <select
                    value={Number(room.opts.rounds || BN_ROUNDS)}
                    disabled={!isHost}
                    onChange={(e) => {
                      const rounds = Number(e.target.value)
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, rounds }
                        return r
                      })
                    }}
                  >
                    {BN_ROUND_CHOICES.map((n) => (
                      <option key={n} value={n}>
                        {n} vòng
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {kind === 'noitu' && (
              <div className="gh-opts">
                <label>
                  Mỗi lượt
                  <select
                    value={Number(room.opts.seconds || 12)}
                    disabled={!isHost}
                    onChange={(e) =>
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, seconds: Number(e.target.value) }
                        return r
                      })
                    }
                  >
                    {[8, 12, 16].map((n) => (
                      <option key={n} value={n}>
                        {n} giây
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Số tim
                  <select
                    value={Number(room.opts.hearts || 2)}
                    disabled={!isHost}
                    onChange={(e) =>
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, hearts: Number(e.target.value) }
                        return r
                      })
                    }
                  >
                    {[1, 2, 3].map((n) => (
                      <option key={n} value={n}>
                        {n} tim
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {kind === 'tiphu' && (
              <div className="gh-opts">
                <label>
                  Bản đồ
                  <select
                    value={Number(room.opts.map || 0)}
                    disabled={!isHost}
                    onChange={(e) =>
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, map: Number(e.target.value) }
                        return r
                      })
                    }
                  >
                    {WORLDS.map((w, i) => (
                      <option key={w.name} value={i}>
                        {w.name}: {w.desc}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Độ dài ván
                  <select
                    value={Number(room.opts.rounds || DEFAULT_ROUNDS)}
                    disabled={!isHost}
                    onChange={(e) =>
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, rounds: Number(e.target.value) }
                        return r
                      })
                    }
                  >
                    {ROUND_CHOICES.map((n) => (
                      <option key={n} value={n}>
                        {n} vòng
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {(kind === 'covua' || kind === 'cotuong') && (
              <div className="gh-opts">
                {(
                  (kind === 'covua'
                    ? [
                        ['Mỗi bên có', 'time', DEFAULT_TIME, CV_TIMES.map((t) => [t.id, t.name])],
                        ['Ván đầu cầm Trắng', 'side', 'random', CV_SIDES],
                        ...(seatsShown.some((s) => s?.bot) ? [['Mức của máy', 'level', 'normal', CV_LEVELS]] : []),
                      ]
                    : [
                        seatsShown.some((s) => s?.bot)
                          ? ['Máy chơi', 'level', DEFAULT_LEVEL, LEVELS.map((l) => [l.id, l.name])]
                          : ['Mỗi bên', 'minutes', CT_MINUTES, TIME_CHOICES.map((n) => [n, n ? `${n} phút` : 'Không tính giờ'])],
                        ['Cầm Đỏ đi trước', 'first', 'random', [['random', 'Bốc thăm'], ['host', 'Chủ phòng'], ['guest', 'Người còn lại']]],
                      ]) as [string, string, string | number, [string | number, string][]][]
                ).map(([label, key, def, choices]) => (
                  <label key={key}>
                    {label}
                    <select
                      value={String(room.opts[key] ?? def)}
                      disabled={!isHost}
                      onChange={(e) =>
                        mutateLobby((r) => {
                          r.opts = { ...r.opts, [key]: typeof def === 'number' ? Number(e.target.value) : e.target.value }
                          return r
                        })
                      }
                    >
                      {choices.map(([v, text]) => (
                        <option key={v} value={v}>
                          {text}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            )}
            {kind === 'datbom' && (
              <div className="gh-opts">
                <label>
                  Thắng trận khi
                  <select
                    value={Number(room.opts.need || 2)}
                    disabled={!isHost}
                    onChange={(e) =>
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, need: Number(e.target.value) }
                        return r
                      })
                    }
                  >
                    {[1, 2, 3].map((n) => (
                      <option key={n} value={n}>
                        thắng {n} hiệp
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {kind === 'sungnuoc' && (
              <div className="gh-opts">
                <label>
                  Kiểu chơi
                  <select
                    value={waterTeams ? 'team' : 'solo'}
                    disabled={!isHost}
                    onChange={(e) => {
                      const mode = e.target.value
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, mode }
                        return r
                      })
                    }}
                  >
                    <option value="solo">Mạnh ai nấy bắn</option>
                    <option value="team">Chia hai đội</option>
                  </select>
                </label>
                <label>
                  Thời gian trận
                  <select
                    value={Number(room.opts.minutes || SN_MINUTES)}
                    disabled={!isHost}
                    onChange={(e) => {
                      const minutes = Number(e.target.value)
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, minutes }
                        return r
                      })
                    }}
                  >
                    {SN_CHOICES.map((n) => (
                      <option key={n} value={n}>
                        {n} phút
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {kind === 'sungnuoc' && (
              <MapPick
                value={room.opts.map}
                disabled={!isHost}
                stale={!unknown && !snAllKnow(room.seats, room.opts)}
                onPick={(map) =>
                  mutateLobby((r) => {
                    r.opts = { ...r.opts, map }
                    return r
                  })
                }
              />
            )}
            {kind === 'tatlon' && (
              <div className="gh-opts">
                <label>
                  Thời gian trận
                  <select
                    value={Number(room.opts.minutes || DEFAULT_MINUTES)}
                    disabled={!isHost}
                    onChange={(e) =>
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, minutes: Number(e.target.value) }
                        return r
                      })
                    }
                  >
                    {MINUTES.map((n) => (
                      <option key={n} value={n}>
                        {n} phút
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {kind === 'caulong' && (
              <div className="gh-opts">
                {(
                  [
                    ['Sân', 'mode', 'double', [['double', 'Đánh đôi (4 người)'], ['single', 'Đánh đơn (2 người)']]],
                    ['Thắng khi', 'target', DEFAULT_TARGET, TARGETS.map((n) => [n, `chạm ${n} điểm`])],
                    ['Sức máy', 'level', CL_LEVEL, CL_LEVELS.map((n, i) => [i, n])],
                    ['Tự chạy đón cầu', 'auto', 1, [[1, 'Ai muốn thì bật'], [0, 'Không cho dùng']]],
                  ] as [string, string, string | number, [string | number, string][]][]
                ).map(([label, key, def, choices]) => (
                  <label key={key}>
                    {label}
                    <select
                      value={String(room.opts[key] ?? def)}
                      disabled={!isHost}
                      onChange={(e) =>
                        mutateLobby((r) => {
                          r.opts = { ...r.opts, [key]: typeof def === 'number' ? Number(e.target.value) : e.target.value }
                          return r
                        })
                      }
                    >
                      {choices.map(([v, text]) => (
                        <option key={v} value={v}>
                          {text}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            )}
            {kind === 'cuopco' && (
              <div className="gh-opts">
                <label>
                  Thắng trận khi
                  <select
                    value={Number(room.opts.need || CO_DEFAULT_NEED)}
                    disabled={!isHost}
                    onChange={(e) =>
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, need: Number(e.target.value) }
                        return r
                      })
                    }
                  >
                    {CO_NEEDS.map((n) => (
                      <option key={n} value={n}>
                        được {n} điểm
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {kind === 'banbi' && (
              <div className="gh-opts">
                <label>
                  Số lượt mỗi người
                  <select
                    value={Number(room.opts.turns || DEFAULT_TURNS)}
                    disabled={!isHost}
                    onChange={(e) => {
                      const turns = Number(e.target.value)
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, turns }
                        return r
                      })
                    }}
                  >
                    {TURN_CHOICES.map((n) => (
                      <option key={n} value={n}>
                        {n} lượt
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {kind === 'nammuoi' && (
              <div className="gh-opts">
                <label>
                  Số lượt đi tìm
                  <select
                    value={Number(room.opts.rounds || NM_ROUNDS)}
                    disabled={!isHost}
                    onChange={(e) =>
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, rounds: Number(e.target.value) }
                        return r
                      })
                    }
                  >
                    {NM_ROUND_CHOICES.map((n) => (
                      <option key={n} value={n}>
                        {n} lượt
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {kind === 'masoi' && (
              <div className="gh-opts">
                <label>
                  Thời gian bàn bạc
                  <select
                    value={Number(room.opts.daySeconds || 75)}
                    disabled={!isHost}
                    onChange={(e) =>
                      mutateLobby((r) => {
                        r.opts = { ...r.opts, daySeconds: Number(e.target.value) }
                        return r
                      })
                    }
                  >
                    {[60, 75, 90].map((n) => (
                      <option key={n} value={n}>
                        {n} giây
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {kind === 'giandiep' && (
              <div className="gh-opts">
                {(
                  [
                    ['Chủ đề', 'topic', 'all', [['all', 'Trộn tất cả'], ...TOPICS.map((t) => [t.id, t.name])]],
                    ['Gián điệp', 'spies', 0, [[0, `Tự chia (${spyCount(filled)} người)`], [1, '1 người'], [2, '2 người (phòng từ 6)']]],
                    ['Viết gợi ý', 'clueSeconds', DEFAULT_CLUE, CLUE_CHOICES.map((n) => [n, `${n} giây`])],
                    ['Bàn bạc', 'talkSeconds', DEFAULT_TALK, TALK_CHOICES.map((n) => [n, `${n} giây`])],
                  ] as [string, string, string | number, [string | number, string][]][]
                ).map(([label, key, def, choices]) => (
                  <label key={key}>
                    {label}
                    <select
                      value={String(room.opts[key] ?? def)}
                      disabled={!isHost}
                      onChange={(e) =>
                        mutateLobby((r) => {
                          r.opts = { ...r.opts, [key]: typeof def === 'number' ? Number(e.target.value) : e.target.value }
                          return r
                        })
                      }
                    >
                      {choices.map(([v, text]) => (
                        <option key={v} value={v}>
                          {text}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            )}
            {!auto && <OpenDoor on={room.opts.pub === true} host={isHost} onChange={(on) => mutateLobby((r) => ({ ...r, opts: { ...r.opts, pub: on } }))} />}
            {auto ? null : isHost ? (
              <button className="btn primary big" disabled={filled < cfg.def.minPlayers} onClick={() => start()}>
                Bắt đầu
              </button>
            ) : (
              <p className="muted center">{hostAway ? 'Chủ phòng đang vắng. Phòng vẫn giữ chỗ và đợi chủ phòng quay lại.' : 'Đang chờ chủ phòng bắt đầu…'}</p>
            )}
            <div className="gh-invite">
              Mời đồng nghiệp: gửi link <code>{link.replace(/^https?:\/\//, '')}</code>
            </div>
          </section>
          <section className="gh-card gh-side">
            <ChatBox chat={chat} myId={myId} onSend={(t) => conn.sendChat(t, myName)} />
            <details className="rules" open>
              <summary>Luật chơi</summary>
              {cfg.rules}
            </details>
          </section>
        </main>
      ) : (
        <main className="gh-play">
          <section className="gh-board">
            {board}
            {/* gián điệp đã hiện tin thành bong bóng cạnh ảnh người nói */}
            {pop && !(kind === 'giandiep' && room.seats.some((s) => s?.id === pop.uid)) && (
              <div key={pop.id} className="chat-pop" role="status">
                <b>{pop.by}</b> {pop.text}
              </div>
            )}
          </section>
          <aside className="gh-card gh-side">
            {(room.status === 'over' || cvEnd) && (isHost || (cvEnd && auto && mySeat >= 0)) && (
              <button className={cvEnd ? 'btn' : 'btn primary'} onClick={backToLobby}>
                {cvEnd ? 'Kết thúc buổi chơi, về phòng chờ' : 'Về phòng chờ, chơi ván mới'}
              </button>
            )}
            {room.status === 'over' && pairing && <MatchBox view={pairing} status="over" min={cfg.def.minPlayers} seated={mySeat >= 0} onRematch={onRematch} />}
            {room.status === 'over' && hostAway && !auto && <p className="muted center">Chủ phòng đang vắng. Đợi chủ phòng quay lại để chơi ván mới.</p>}
            {room.status === 'playing' && !cvEnd && isHost && (!auto || pairing?.humans === 1) && <EndButton onEnd={backToLobby} />}
            <ChatBox chat={chat} myId={myId} onSend={sendChat} />
            <div className="gh-legend" aria-hidden>
              {seatsShown.map((s, i) =>
                s ? (
                  <span key={i} style={{ color: kind === 'keoco' ? SIDE_COLORS[solo ? i : (state as KCState | null)?.side[i] || 0] : kind === 'caulong' ? ((state as CLState | null)?.players.includes(i) ? SIDE_COLORS[(state as CLState).team[i]] : '#8a7a66') : kind === 'cuopco' ? SIDE_COLORS[(state as CCState | null)?.team[i] || 0] : waterTeams ? SN_TEAM_COLORS[Math.max(0, (state as SNState | null)?.team[i] ?? i % 2)] : SEAT_COLORS[i] }}>
                    ● <span>{s.name}</span>
                  </span>
                ) : null,
              )}
            </div>
          </aside>
        </main>
      )}
      <footer className="gh-foot">
        <GameStrip current={kind} />
      </footer>
    </div>
  )
}

function EndButton({ onEnd }: { onEnd: () => void }) {
  const [sure, setSure] = useState(false)
  useEffect(() => {
    if (!sure) return
    const t = setTimeout(() => setSure(false), 3000)
    return () => clearTimeout(t)
  }, [sure])
  return (
    <button className={'btn xs ' + (sure ? 'primary' : 'ghost')} onClick={() => (sure ? onEnd() : setSure(true))}>
      {sure ? 'Bấm lần nữa để huỷ ván' : 'Huỷ ván, về phòng chờ'}
    </button>
  )
}

