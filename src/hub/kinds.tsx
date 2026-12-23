// Cấu hình từng game trong sảnh: luật, số ghế, cách cho máy đi và phần luật chơi hiện cho người mới
import type { ReactNode } from 'react'
import type { GameKind, GRoom } from '../net/groom'
import type { GameDef } from '../games/types'
import { botWait as oqWait, oanquan, type OQState } from '../games/oanquan/engine'
import { HoMot, botWait as hmWait, type HMState } from '../games/homot'
import { VeDoan, deadline, type VDState } from '../games/vedoan'
import { HOMOT_CALL } from '../games/homot/name'
import { BauCua, deadline as bcDeadline, type BCState } from '../games/baucua'
import { MaSoi, deadline as msDeadline, type MSState } from '../games/masoi'
import { KeoCo, SOLO_MAX, deadline as kcDeadline, type KCState } from '../games/keoco'
import { DoanNhac, deadline as dnDeadline, type DNState } from '../games/doannhac'
import { NoiTu, deadline as ntDeadline, type NTState } from '../games/noitu'
import { GianDiep, deadline as gdDeadline, type GDState } from '../games/giandiep'
import { DatBom, deadline as dbDeadline, type DBState } from '../games/datbom'
import { DEFAULT_MINUTES, TatLon } from '../games/tatlon'
import { DEFAULT_ROUNDS as NM_ROUNDS, NamMuoi } from '../games/nammuoi'
import { DEFAULT_MINUTES as SN_MINUTES, SungNuoc } from '../games/sungnuoc'
import { CO_DEFAULT_NEED, CuopCo } from '../games/cuopco'
import { BaoBo, deadline as bbDeadline, type BBState } from '../games/baobo'
import { CauLong, DEFAULT_LEVEL as CL_LEVEL, DEFAULT_TARGET, deadline as clDeadline, type CLState } from '../games/caulong'
import { DEFAULT_ROUNDS, TiPhu, deadline as tpDeadline, type TPState } from '../games/tiphu'
import { CoVua, DEFAULT_TIME, deadline as cvDeadline, type CVState } from '../games/covua'
import { BanCung, DEFAULT_ROUNDS as BN_ROUNDS, deadline as bnDeadline, type BNState } from '../games/bancung'
import { CoTuong, DEFAULT_LEVEL, DEFAULT_MINUTES as CT_MINUTES, deadline as ctDeadline, type CTState } from '../games/cotuong'
import { BanBi, DEFAULT_TURNS, deadline as biDeadline, type BBiState } from '../games/banbi'
import { DEFAULT_ROUNDS as XD_ROUNDS, XiDach } from '../games/xidach'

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
export const TICK_KINDS = new Set<GameKind>(['tiphu', 'covua', 'bancung', 'cotuong', 'caulong', 'banbi'])

export const KINDS: Record<GameKind, KindCfg> = {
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
    defaults: { rounds: DEFAULT_ROUNDS },
    rules: (
      <ul>
        <li>Chơi bằng xu ảo, mỗi người có 1.200 xu. Canh kim lực rồi bấm Lắc: nhẹ dễ ra số nhỏ, mạnh dễ ra số lớn. Đổ đôi được đi tiếp, đổ đôi 3 lần liền thì vào Kẹt Xe.</li>
        <li>Dừng ở đất trống thì mua. Không mua thì cả phòng đấu giá. Trước khi lắc được xây một cấp nhà trên đất của mình: nhà lá, nhà ngói, nhà lầu.</li>
        <li>Vào đất người khác phải trả tiền thuê. Hai bên oẳn tù tì trả giá: người thuê thắng trả nửa tiền, thua trả gấp rưỡi. Trả xong có thể mua lại đất đó, trừ khi đã có nhà lầu.</li>
        <li>Có đủ 2 ô cùng vùng màu thì tiền thuê tăng 1,5 lần. Gom đủ 3 vùng là thắng ngay.</li>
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
export function seatCount(kind: GameKind, opts: GRoom['opts']) {
  return kind === 'keoco' && opts.mode === 'solo' ? SOLO_MAX : KINDS[kind].seats
}

/** Ghép ngẫu nhiên mà thiếu người thì cho máy vào tới chừng này chỗ */
export const fillTo = (kind: GameKind, opts: GRoom['opts']) => (kind === 'covua' ? 2 : Math.max(KINDS[kind].def.minPlayers, Math.min(4, seatCount(kind, opts))))
