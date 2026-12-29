// Luật chơi rút gọn của từng game. Thêm luật mới thì để vào more, đừng làm dài bốn ý đầu.
import type { GameKind } from '../net/groom'
import { CAULONG_GUIDE } from '../games/caulong'
import { HOMOT_CALL } from '../games/homot/name'
import type { Guide } from './Rules'

const RUN = 'Mũi tên hoặc W A S D để chạy'

export const GUIDES: Record<GameKind, Guide> = {
  oanquan: {
    cards: [
      ['👆', 'Rải quân', 'Chọn một ô của mình và hướng đi, rải mỗi ô một viên.'],
      ['🔁', 'Rải tiếp', 'Ô kế tiếp còn quân thì bốc lên rải tiếp.'],
      ['😋', 'Ăn quân', 'Gặp một ô trống rồi tới ô có quân thì ăn ô đó.'],
      ['🏆', 'Thắng', 'Hết quan là hết ván, ai nhiều điểm hơn thì thắng.'],
    ],
    more: [
      {
        items: [
          'Quan tính 10 điểm. Không được bốc ô quan để rải.',
          'Sau ô vừa ăn lại là một ô trống rồi một ô có quân thì ăn tiếp.',
          'Hết quân bên mình thì lấy 5 viên đã ăn ra rải lại, thiếu thì vay.',
          '2 người chơi bàn truyền thống. 3–4 người chơi bàn 4 cạnh, quan nằm ở 4 góc.',
        ],
      },
      {
        head: 'Bán nhà (chủ phòng bật tắt ở phòng chờ)',
        items: [
          'Chơi nhiều ván liền, mỗi ván cần 35 điểm để bày lại đủ quân.',
          'Thiếu 10 điểm thì bán 1 nhà cho người thắng, thiếu 20 thì bán 2 nhà.',
          'Lẻ ra còn thiếu từ 5 điểm thì cầm tạm 1 nhà trong ván sau, cuối ván chia đôi quân trong đó.',
          'Nhà đã bán bạn vẫn bốc quân được, nhưng quân còn lại lúc hết ván thuộc về chủ mới.',
          'Hơn người giữ nhà của bạn từ 10 điểm thì chuộc lại 1 nhà.',
          'Bán tới 3 nhà là thua hẳn. Sau 5 ván thì ai nhiều nhà hơn thắng.',
        ],
      },
    ],
  },
  homot: {
    cards: [
      ['🎴', 'Đánh bài', 'Đánh lá cùng hệ hoặc cùng số với lá trên cùng.'],
      ['➕', 'Bí bài', 'Không đánh được thì rút 1 lá.'],
      ['📣', 'Nhớ hô', `Còn 2 lá thì bấm “${HOMOT_CALL}” rồi mới đánh. Quên mà bị bắt lỗi thì rút 2.`],
      ['🏆', 'Thắng', 'Ai hết bài trước thì thắng.'],
    ],
    more: [
      {
        items: [
          'Mỗi người 7 lá, bốn hệ Mai, Đào, Trúc, Sen.',
          'Lá chức năng: Bỏ lượt, Đổi chiều, Thêm 2. Hai lá cùng chức năng cũng đánh nối được.',
          'Lì xì: được chọn hệ. Pháo +4: được chọn hệ và người kế rút 4.',
          'Những người còn lại xếp hạng theo điểm bài trên tay.',
        ],
      },
    ],
  },
  baucua: {
    cards: [
      ['🙋', 'Giành cái', 'Bấm “Giành cái” trước thì làm nhà cái, tự tay lắc bát.'],
      ['🪙', 'Đặt xu', 'Có 20 giây kéo xu vào Bầu, Cua, Tôm, Cá, Gà, Nai.'],
      ['🎲', 'Mở bát', 'Con bạn đặt ra mấy mặt thì được trả bấy nhiêu lần.'],
      ['🧧', 'Lì xì', 'Con được lì xì mà ra thì trả gấp đôi.'],
    ],
    more: [
      {
        items: [
          'Mỗi người bắt đầu với 1.000 xu. Làm cái cần từ 300 xu.',
          'Không có nhà cái thì người đặt nhiều nhất được mở bát.',
          'Thắng 3 ván liền được thưởng 50 xu.',
          'Hết xu thì được mừng tuổi 200 xu, một lần.',
        ],
      },
    ],
    foot: 'Chơi bằng xu ảo, không dùng tiền thật.',
  },
  xidach: {
    cards: [
      ['🃏', 'Nặn bài', 'Đặt xu, nhận 2 lá úp rồi kéo mép lá bài để hé dần.'],
      ['➕', 'Rút hay dằn', 'Rút thêm cho gần 21, tối đa 5 lá. Đủ 16 điểm mới được dằn.'],
      ['💥', 'Quắc', 'Quá 21 là quắc. Cứ úp bài, chưa ai biết đâu.'],
      ['🏆', 'So bài', 'Nhà cái rút sau cùng rồi xét từng người, ai cao điểm hơn thì ăn.'],
    ],
    more: [
      {
        head: 'Tính điểm',
        items: [
          'J, Q, K tính 10. Át tính 1, 10 hoặc 11; có từ 4 lá thì Át tính 1.',
          'Xì bàng (2 Át) ăn 3 lần. Xì dách (Át với 10, J, Q, K) và ngũ linh (5 lá không quá 21) ăn 2 lần.',
          'Bằng điểm hoặc cùng quắc thì hoà.',
        ],
      },
      {
        head: 'Trong ván',
        items: [
          'Mỗi người có 1.000 xu, mỗi ván đặt 20 tới 200. Hết xu thì vay 300, cuối buổi trừ lại.',
          'Nhà cái đủ 15 điểm là được xét bài, xét xong vẫn rút tiếp được.',
          'Kéo lá bài quá nửa rồi thả thì lật. Kéo cạnh bên mà thấy viền là J, Q, K.',
          'Dằn xong thì đoán nhà cái có quắc không, trúng được 20 xu.',
          'Hết số ván, ai nhiều xu nhất thì thắng.',
        ],
      },
    ],
    foot: 'Chơi bằng xu ảo, không dùng tiền thật.',
  },
  masoi: {
    cards: [
      ['🤫', 'Vai bí mật', 'Mỗi người nhận một vai, đừng để lộ.'],
      ['🌙', 'Ban đêm', 'Sói chọn người để cắn, các vai khác dùng phép.'],
      ['☀️', 'Ban ngày', 'Cả phòng bàn bạc rồi bỏ phiếu loại một người.'],
      ['🏆', 'Thắng', 'Dân thắng khi hết sói. Sói thắng khi đông bằng số người còn lại.'],
    ],
    more: [
      {
        head: 'Các vai',
        items: [
          'Tiên tri: mỗi đêm soi một người.',
          'Bảo vệ: mỗi đêm che chắn một người.',
          'Phù thuỷ (từ 7 người): một bình cứu và một bình độc.',
          'Dân làng: không có phép, chỉ có lá phiếu.',
        ],
      },
    ],
  },
  keoco: {
    cards: [
      ['👣', 'Kéo', ['Nhấn luân phiên phím ← và → (hoặc A và D).', 'Chạm luân phiên hai nút Trái, Phải.']],
      ['📣', 'Dô ta!', 'Nghe “Dô ta!” thì kéo thật đều, lực nhân 1,5 trong 2 giây.'],
      ['🏆', 'Thắng hiệp', 'Kéo dây qua vạch, hoặc dẫn trước khi hết 30 giây.'],
    ],
    more: [
      {
        items: [
          'Nhanh nhất chỉ tính 8 lần mỗi giây, không cần đập phím.',
          'Nhấn giữ vẫn kéo được nhưng tay mỏi dần, thả ra một lúc thì hồi.',
          'Đấu đội: 2–8 người, lực tính trung bình cả đội nên ít người vẫn có cơ hội.',
          'Đấu đơn: 2–4 người, mỗi người tự kéo về phía mình.',
        ],
      },
    ],
  },
  baobo: {
    cards: [
      ['🦘', 'Nhảy', ['Giữ phím cách để lấy đà, thả ra để nhảy.', 'Giữ nút để lấy đà, thả ra để nhảy.']],
      ['🔴', 'Đừng quá đà', 'Giữ càng lâu nhảy càng xa, quá vạch đỏ thì ngã.'],
      ['🎁', 'Phá nhau', ['Đáp trúng giỏ quà để lấy đồ, bấm → để dùng.', 'Đáp trúng giỏ quà để lấy đồ, bấm nút quà để dùng.']],
      ['🏆', 'Thắng', 'Về càng sớm càng nhiều điểm, hết các chặng ai cao nhất thì thắng.'],
    ],
    more: [
      {
        head: 'Nhảy cho nhanh',
        items: [
          'Nhấn lại đúng lúc chạm đất thì lần sau lấy đà nhanh hơn. Nhấn liên tục chỉ nhảy được bước ngắn.',
          'Lò xo bắn bạn đi xa, bẫy đấm đẩy lùi, vũng bùn làm chậm. Lỡ ngã thì nhấn vài cái để dậy sớm.',
          'Có người về đích thì mọi người còn 12 giây, không kịp về là không có điểm.',
        ],
      },
      {
        head: 'Đồ trong giỏ',
        items: [
          '🍌 Vỏ chuối ném trước mặt người khác. 🛡️ Khiên che 8 giây.',
          '➰ Dây kéo lôi người khác lùi 3 mét, nhảy đúng lúc thì né được.',
          '🚀 Pháo cho bạn bay tới, càng tụt lại càng bay xa.',
          'Về đích rồi vẫn được một món để phá người còn lại.',
        ],
      },
    ],
  },
  noitu: {
    cards: [
      ['🔗', 'Nối từ', 'Lấy tiếng cuối làm tiếng đầu: con mèo → mèo con. Chỉ gõ tiếng sau.'],
      ['❤️', 'Giữ tim', 'Hết giờ mất một tim, hết tim là bị loại.'],
      ['🎁', 'Lúc chờ', 'Nối dây phụ của bạn, cứ 3 từ được một món để cứu mình hoặc phá người khác.'],
      ['🏆', 'Thắng', 'Ai trụ lại cuối cùng thì thắng.'],
    ],
    more: [
      {
        items: [
          'Không cần gõ dấu. Chuỗi càng dài, giờ mỗi lượt càng ngắn.',
          'Chuỗi đã có 4 từ mà nối vào chữ không ai nối được thì người kế mất một tim.',
          'Bị loại thì thành hồn ma, nối đủ 8 từ ở dây phụ là hồi sinh, một lần mỗi ván.',
          'Từ chưa có trong từ điển thì bấm xin duyệt, cả bàn bỏ phiếu.',
        ],
      },
    ],
    foot: (
      <>
        Từ điển dựa trên <a href="https://informatik.uni-leipzig.de/~duc/software/misc/wordlist.html" target="_blank" rel="noreferrer">danh sách từ của Hồ Ngọc Đức</a>,{' '}
        <a href="/tu-dien/GIAY-PHEP.txt" target="_blank" rel="noreferrer">giấy phép GPL</a>.
      </>
    ),
  },
  datbom: {
    cards: [
      ['🕹️', 'Điều khiển', [`${RUN}, phím cách đặt bom.`, 'Cần gạt bên trái để chạy, nút bên phải đặt bom.']],
      ['🍉', 'Bom nổ', 'Nổ sau hơn 2 giây theo bốn hướng. Bom của mình cũng làm mình thua.'],
      ['🧺', 'Phá sọt', 'Sọt vỡ có thể rơi ra đồ giúp bạn mạnh hơn.'],
      ['🏆', 'Thắng hiệp', 'Ai còn lại cuối cùng thì thắng.'],
    ],
    more: [
      {
        items: [
          'Đồ nhặt được: thêm bom, bắn xa hơn, dép chạy nhanh, nón lá đỡ một lần, đá được bom.',
          'Nước dưa trúng quả khác thì nổ dây chuyền.',
          'Từ 3 người, ai bị loại thành hồn ma, chạy quanh sân ném bom vào.',
          'Sau 70 giây gạch rơi dần từ ngoài vào, đừng núp mãi ở góc.',
        ],
      },
    ],
  },
  tatlon: {
    cards: [
      ['🩴', 'Ném dép', ['Giữ chuột hoặc phím cách để ngắm, thả ra để ném đổ lon.', 'Giữ nút dép, kéo để ngắm, thả ra để ném đổ lon.']],
      ['🏃', 'Nhặt dép', 'Lon đổ thì chạy lên nhặt dép đem về sau vạch.'],
      ['🥫', 'Canh lon', 'Dựng lon lại trong vòng phấn rồi mới được bắt người ngoài vạch.'],
      ['🏆', 'Tính điểm', 'Trúng lon 1, đem dép về 2, bắt được người 3.'],
    ],
    more: [
      {
        items: [
          [`${RUN}.`, 'Cần gạt bên trái để chạy.'],
          'Bị bắt thì tới lượt bạn canh. Canh quá 40 giây thì tự đổi người.',
          'Lúc không ném được, nút ném thành chạy vọt.',
          'Chạm vào lon đang nằm thì sút nó đi xa hơn, tối đa 2 lần mỗi lượt lon đổ.',
          'Hết dép thì chờ 12 giây để mượn một chiếc.',
          '30 giây cuối nhân đôi điểm.',
        ],
      },
    ],
  },
  caulong: CAULONG_GUIDE,
  cuopco: {
    cards: [
      ['📢', 'Nghe số', 'Quản trò gọi đúng số của bạn thì chạy lên chỗ cờ.'],
      ['🚩', 'Giật cờ', 'Giật cờ đem về sau vạch đội mình là được 1 điểm.'],
      ['✋', 'Coi chừng', 'Đang cầm cờ mà bị chạm thì đội kia được 1 điểm.'],
      ['🕹️', 'Điều khiển', [`${RUN}, phím cách giật cờ hoặc vọt, F để nhử.`, 'Cần gạt bên trái để chạy, hai nút bên phải để giật cờ và nhử.']],
    ],
    more: [
      {
        items: [
          'Chạy trước tiếng gọi thì bị khựng nửa giây.',
          'Cầm cờ chạy chậm và không vọt được, nên nhử cho bên kia vọt hụt rồi hãy giật.',
          'Có đồng đội trên sân thì chuyền cờ được, tối đa 2 lần mỗi lượt.',
          'Chưa tới số thì hò reo, đủ 4 tiếng được ném bao bột làm bên kia chạy chậm 1 giây.',
          'Sau 8 giây chưa ai giật thì gọi thêm số. Quá 18 giây thì hết lượt.',
          'Đội ít người thì có người mang hai, ba số.',
        ],
      },
    ],
  },
  sungnuoc: {
    cards: [
      ['🔫', 'Bắn', ['W A S D để chạy, chuột để ngắm, giữ chuột trái để bắn.', 'Cần trái để chạy, cần phải để ngắm và bắn.']],
      ['💦', 'Ghi điểm', 'Bắn ai ướt sũng được 1 điểm, người đó đi thay áo 3 giây.'],
      ['🪣', 'Hết nước', 'Đứng cạnh lu nước và ngừng bắn để múc đầy lại.'],
      ['🏆', 'Thắng', 'Hết giờ, ai nhiều điểm nhất thì thắng.'],
    ],
    more: [
      {
        items: [
          'Thêm 1 điểm khi hạ người đội vương miện, hoặc hạ lại người vừa làm bạn ướt sũng.',
          ['Bóng nước ném qua được tường: chuột phải hoặc E. Áo mưa thì chỉ ướt một nửa.', 'Bóng nước ném qua được tường: nút giữa. Áo mưa thì chỉ ướt một nửa.'],
          'Núp trong bụi cây thì ở xa không ai thấy, trừ khi bạn bắn. Vài giây không trúng nước thì áo khô dần.',
          'Tia nước bay qua được vật thấp như ghế đá, sọt rau. Ở Bờ Ao thì múc nước ngay cạnh ao.',
          'Chơi theo đội: cộng điểm chung, bắn vào đồng đội cạn nước là tiếp nước.',
          ['Không có chuột thì giữ phím cách để bắn. Phím 1 tới 6 để trêu.', 'Bấm mặt cười để trêu nhau, lúc đang thay áo vẫn trêu được.'],
        ],
      },
    ],
  },
  nammuoi: {
    cards: [
      ['🪴', 'Đi trốn', ['Chạy đi trốn, bấm phím cách để giả làm một món đồ.', 'Chạy đi trốn, bấm nút để giả làm một món đồ.']],
      ['👉', 'Đi tìm', 'Lại gần món đồ khả nghi rồi chỉ mặt. Chỉ nhầm thì đứng ngẩn.'],
      ['🌳', 'Về gốc cây', 'Bị thấy thì đua về gốc, chạm trước là thoát.'],
      ['🏆', 'Tính điểm', 'Về gốc 3, trốn tới hết giờ 2. Người tìm bắt mỗi người 1.'],
    ],
    more: [
      {
        items: [
          [`${RUN}, Shift để chạy vọt hoặc trêu.`, 'Cần gạt bên trái để chạy, các nút bên phải để vọt hoặc trêu.'],
          'Lẻn về gốc lúc chưa bị thấy thì cứu mọi bạn đang bị bắt, mỗi người thêm 1 điểm.',
          'Đồ giả lâu lâu lại rung và khúc khích, càng cuối giờ càng nhiều.',
          'Đang giả dạng mà trêu người tìm ở gần thì được 1 điểm, tối đa 3 lần, nhưng họ nghe thấy.',
          'Người tìm bắt hết cả nhóm được thêm 2 điểm.',
          'Xong phần mình thì thành đom đóm, gõ đồ để lừa hoặc ném cà chua vào người tìm.',
          'Người bị bắt đầu tiên thường đi tìm lượt sau. Mỗi lượt đổi một nơi khác.',
        ],
      },
    ],
  },
  tiphu: {
    cards: [
      ['🎲', 'Đổ xúc xắc', 'Giữ nút để lắc, thả tay để đổ.'],
      ['🏠', 'Mua đất, xây nhà', 'Dừng ở đất trống thì mua. Dừng lại ở đất của mình thì được xây nhà trên ô đó.'],
      ['✊', 'Trả tiền thuê', 'Vào đất người khác thì oẳn tù tì: thắng trả nửa tiền, thua trả gấp rưỡi.'],
      ['🏆', 'Thắng', 'Gom đủ 3 vùng thắng ngay, hoặc giàu nhất khi hết số vòng.'],
    ],
    more: [
      {
        head: 'Đất và nhà',
        items: [
          'Không mua thì cả phòng đấu giá.',
          'Đủ 2 ô cùng vùng (dấu ★) thì tiền thuê tăng 1,5 lần. Bấm vào ô để xem vùng và giá.',
          'Trả tiền thuê xong được mua lại đất đó, trừ khi đã có nhà lầu.',
          '3 vòng cuối tiền thuê nhân đôi.',
          ['Cuộn chuột để phóng to thu nhỏ bàn cờ, nút 2D/3D đổi kiểu bàn.', 'Chụm hai ngón tay để phóng to thu nhỏ bàn cờ, nút 2D/3D đổi kiểu bàn.'],
        ],
      },
      {
        head: 'Đi và tiền',
        items: [
          'Bắt đầu với 2.000 xu ảo, qua Xuất Phát nhận 200.',
          'Đổ đôi được đi tiếp, 3 lần liền thì vào Kẹt Xe.',
          'Bến Xe: trả 50 xu để tới ô bạn chọn.',
          'Lúc chờ thì đoán lượt lắc kế: nhỏ hoặc lớn được 30 xu, đúng 7 được 100.',
          'Thiếu tiền thì bán nhà đất. Phá sản mà đoán trúng 3 lần thì chơi lại với 500 xu, một lần mỗi ván.',
          'Có người mở trang bản cũ thì cả ván chơi luật cũ: vốn 1.200 xu, thuê cao hơn, đi xe không có lương.',
        ],
      },
    ],
  },
  covua: {
    cards: [
      ['♟️', 'Đi quân', 'Chạm vào quân, các ô đi được sẽ sáng lên.'],
      ['👑', 'Thắng', 'Chiếu hết Vua đối phương. Hết giờ là thua.'],
      ['🔮', 'Khán đài', 'Chưa tới lượt đấu thì đoán nước kế tiếp, trúng được 3 điểm.'],
      ['🔄', 'Đổi người', 'Thắng thì ở lại, thua thì nhường ghế cho người kế.'],
    ],
    more: [
      {
        head: 'Ván cờ',
        items: [
          'Trắng đi trước. Có nhập thành, bắt tốt qua đường và phong cấp.',
          'Mỗi nước đi xong được cộng vài giây. Chưa tới lượt vẫn đặt trước được một nước.',
          'Hoà khi hết nước đi mà không bị chiếu, thế cờ lặp 3 lần, 50 nước không ăn quân và không đi tốt, hoặc không đủ quân.',
          'Hết giờ mà đối thủ không đủ quân để chiếu hết thì không thua.',
          'Xin hoà và xin đi lại cần đối thủ đồng ý.',
        ],
      },
      {
        head: 'Điểm và khán đài',
        items: [
          'Thắng 10 điểm, hoà 4 điểm. Đoán đúng quân được 1, bên mình cổ vũ thắng được 5.',
          'Người đánh được hỏi khán đài 2 lần mỗi ván.',
          'Chạm vào hình hoặc tên ai đó để ném cà chua, tặng hoa.',
        ],
      },
    ],
  },
  bancung: {
    cards: [
      ['🏹', 'Bắn', 'Nhấn giữ để kéo cung, rê để ngắm, thả lúc vòng ngắm vừa xanh.'],
      ['🎯', 'Bắn bia', '3 mũi trong 20 giây, trúng tâm được 10 điểm.'],
      ['🎈', 'Đấu bóng bay', ['Bắn nổ bóng người khác được 5 điểm. Tên bay tới thì né bằng Q và E.', 'Bắn nổ bóng người khác được 5 điểm. Tên bay tới thì bấm nút Né.']],
      ['🏆', 'Thắng', 'Vòng cuối nhân đôi điểm, ai nhiều nhất thì thắng.'],
    ],
    more: [
      {
        head: 'Ngắm bắn',
        items: [
          'Thả non thì tên rơi thấp, giữ lâu quá thì rung tay.',
          'Có gió thì ngắm lệch về phía ngược gió. Bia chạy thì ngắm đón đầu.',
          'Cắm sát mũi tên của người khác được thêm 3 điểm.',
          ['Chỉ dùng bàn phím: giữ phím cách để kéo, mũi tên để ngắm, Esc để thôi.', 'Bằng điểm thì ai trúng hồng tâm nhiều hơn xếp trên.'],
        ],
      },
      {
        head: 'Đấu bóng bay',
        items: [
          'Mỗi người 3 quả bóng, 12 mũi tên, 40 giây. Bị nổ một quả mất 2 điểm, hết bóng thì lát sau có lại.',
          'Né trúng lúc được 2 điểm. Bắn trả người vừa bắn mình thêm 3, bắn người đội 👑 thêm 2.',
        ],
      },
      {
        head: 'Phá nhau',
        items: [
          'Bắn bia được 8 điểm trở lên hoặc bắn đủ 3 mũi thì có gà. Thả gà vào ai thì người đó bị che mắt.',
          'Bị thả gà thì chạm liên tục vào gà để đuổi.',
          'Bấm Thách ở bảng điểm để đấu tay đôi, ai thua đưa người kia 5 điểm.',
        ],
      },
    ],
  },
  caro: {
    cards: [
      ['✍️', 'Đánh', ['Bấm vào ô trống để đánh. Cùng phe thì thay nhau.', 'Chạm một ô để ngắm, chạm lần nữa để đánh. Cùng phe thì thay nhau.']],
      ['🏆', 'Thắng', '5 quân thẳng hàng là thắng, ngang, dọc hay chéo đều được.'],
      ['🔮', 'Đoán', 'Phe kia đang đánh thì chạm ô bạn đoán họ sắp vào.'],
      ['🧽', 'Cục tẩy', 'Cả phe đoán trúng 3 lần thì được xoá một quân của phe kia.'],
    ],
    more: [
      {
        items: [
          'Đúng 5 quân mà bị chặn cả hai đầu thì không tính. Mép bàn không phải là chặn. Phòng chờ đổi được luật này.',
          'Đồng đội đang đánh thì chạm một ô để chỉ chỗ, chỉ phe mình thấy.',
          'Dùng cục tẩy là hết lượt. Không xoá được quân vừa đánh. Mỗi phe giữ một cục, sang ván mới thì đếm lại.',
          'Đang có phe sắp thắng ngay thì đoán trúng không tính, vì ai cũng biết phải đánh đâu.',
          'Hết giờ thì máy đánh giùm. Hai phe đổi nhau đánh trước mỗi ván.',
          'Ghế lẻ và ghế chẵn là hai phe. Lệch nhau nhiều thì máy san lại lúc bắt đầu.',
        ],
      },
    ],
  },
  loto: {
    cards: [
      ['🎫', 'Chọn tờ', 'Lấy 1 hoặc 2 tờ, mỗi tờ góp 10 xu vào hũ.'],
      ['👂', 'Dò số', 'Nghe kêu số, tờ mình có thì chạm để đánh dấu.'],
      ['📣', 'Kinh', 'Đủ 5 số một hàng ngang thì bấm KINH để ăn cả hũ.'],
      ['🍅', 'Phá nhau', 'Chạm tên ai đó rồi ném cà chua che tờ của họ.'],
    ],
    more: [
      {
        items: [
          'Câu vần đọc trước, số hiện sau. Chữ cuối câu vần với đuôi của số nên đoán trước được.',
          'Máy không nhắc khi bạn sót số. Mở mục Các số đã kêu để dò lại.',
          'Có người hô Kinh thì cả phòng có 6 giây để hô Kinh trùng, rồi chia đều hũ.',
          'Đánh dấu nhầm mà hô Kinh thì bị phạt 5 xu vào hũ.',
          'Người Kinh ván trước cầm lồng cầu ván sau, bốc nhanh hay từ từ tuỳ ý. Bỏ lâu thì số tự ra.',
          'Mỗi ván có 3 trái cà chua. Bị ném thì chạm vài cái để lau.',
          'Hết các ván, ai nhiều xu nhất thì thắng.',
        ],
      },
    ],
    foot: 'Xu ảo để chơi vui, không dùng tiền thật.',
  },
  cotuong: {
    cards: [
      ['👆', 'Đi quân', 'Chạm vào quân để xem các ô đi được, rồi chạm ô đích. Đỏ đi trước.'],
      ['🏆', 'Thắng', 'Chiếu hết Tướng, hoặc làm đối thủ hết nước đi.'],
      ['⏱️', 'Đồng hồ', 'Hai người đấu thì hết giờ là thua. Đấu với máy không tính giờ.'],
      ['🔮', 'Khán đài', 'Người xem đoán nước kế tiếp, trúng được 3 điểm, và xếp hàng đấu ván sau.'],
    ],
    more: [
      {
        head: 'Cách đi',
        items: [
          'Xe đi thẳng bao xa cũng được. Pháo đi như Xe, muốn ăn phải nhảy qua đúng một quân.',
          'Mã đi chéo hình chữ nhật 1×2. Tượng đi chéo 2 ô, không qua sông. Cả hai bị cản nếu có quân chắn.',
          'Sĩ đi chéo 1 ô, Tướng đi thẳng 1 ô, đều ở trong cung.',
          'Tốt đi thẳng 1 ô, qua sông thì đi ngang được, không đi lùi.',
          'Hai Tướng không được nhìn thẳng mặt nhau.',
        ],
      },
      {
        head: 'Hoà và khán đài',
        items: [
          'Thế cờ lặp 3 lần thì hoà, nhưng ai chiếu liên tục để lặp thì thua. Mỗi bên 60 nước không ăn quân cũng hoà.',
          'Mỗi người được hỏi khán đài 3 lần một ván. Đoán đúng quân được 1 điểm.',
          'Người thắng ở lại, người thua nhường ghế.',
        ],
      },
    ],
  },
  banbi: {
    cards: [
      ['👆', 'Bắn', 'Chọn lăn, ném hay thả bổng, kéo lùi rồi thả ra. Kéo càng xa bắn càng mạnh.'],
      ['🔮', 'Ăn điểm', 'Bắn văng bi khỏi vòng, vào lỗ hoặc trúng bi người khác, tuỳ kiểu chơi. Ăn được thì bắn tiếp, tối đa 3 cú.'],
      ['⚡', 'Lúc chờ', 'Đoán cú bắn trúng hay trượt để lấy ⚡, dùng ⚡ phá người bắn.'],
      ['🏆', 'Thắng', 'Đủ số lượt, ai nhiều điểm nhất thì thắng.'],
    ],
    more: [
      {
        items: [
          'Bắn lỗ: vào lỗ 1, 2, 3 theo thứ tự, mỗi lỗ 1 điểm. Đủ ba lỗ thì thành cọp, bắn trúng bi ai cũng được 1 điểm.',
          'Rượt bi: mỗi người có 3 viên. Bắn trúng bi ai thì lấy của họ 1 viên.',
          'Thả bổng bay qua được sỏi và bi khác, ném bay thấp rồi lăn tiếp.',
          'Kéo phần trên của sân để xoay góc nhìn, bấm 🗺️ để nhìn từ trên.',
        ],
      },
      {
        head: 'Vòng tròn và phá nhau',
        items: [
          'Bi thường 1 điểm, bi sắt 2 (nặng, khó đẩy), bi mắt mèo 3.',
          'Chọi trúng bi cái người khác thì lấy của họ 1 điểm, họ được bù 1 ⚡.',
          'Không lấy được bi mà bi cái kẹt trong vòng thì mất 1 điểm, lượt sau bắn lại từ vạch.',
          'Lần đầu bắn từ sau vạch, sau đó bắn từ chỗ bi cái đang nằm.',
          'Phá: thổi bụi 2 ⚡, thả sỏi 3 ⚡. Người bắn lau bụi tốn 1 ⚡.',
          ['Mỗi cú có 20 giây. Dùng phím mũi tên và phím cách cũng bắn được.', 'Mỗi cú có 20 giây, hết giờ thì máy bắn thay.'],
        ],
      },
    ],
  },
  doannhac: {
    cards: [
      ['🎧', 'Nghe', 'Game phát nhạc, hoặc một người làm nhạc công diễn cho cả phòng.'],
      ['⌨️', 'Đoán', 'Gõ tên bài, không cần dấu. Càng nhanh càng nhiều điểm.'],
      ['🎹', 'Nhạc công', 'Được 20 điểm cho mỗi người đoán đúng.'],
    ],
    more: [
      {
        items: [
          'Gần cuối lượt có 4 đáp án để chọn nhanh lấy 25 điểm, chỉ chọn một lần.',
          'Bài gõ đàn: gõ phím nào cũng ra đúng nốt, nhạc công chỉ cần giữ nhịp.',
          'Nhạc trẻ: nhạc công tự bấm giai điệu, gõ trống và xếp emoji gợi ý, vì nhạc còn bản quyền.',
          'Quản trò mở nhạc: mở bài trên app nhạc của mình. Chơi online thì phát qua cuộc gọi chung, game không truyền nhạc này.',
        ],
      },
    ],
  },
  giandiep: {
    cards: [
      ['🤫', 'Nhận từ', 'Cả phòng chung một từ, gián điệp nhận từ gần giống mà không được báo.'],
      ['✍️', 'Gợi ý', 'Ai cũng viết một gợi ý ngắn, đừng nói thẳng từ của mình.'],
      ['🗳️', 'Bỏ phiếu', 'Bàn bạc rồi bỏ phiếu kín, ai nhiều phiếu nhất bị loại.'],
      ['🏆', 'Thắng', 'Loại hết gián điệp thì cả phòng thắng.'],
    ],
    more: [
      {
        items: [
          'Gián điệp thắng khi đông bằng số người còn lại.',
          'Gián điệp bị loại được đoán từ của cả phòng một lần, trúng là thắng luôn.',
          'Hoà phiếu thì bầu lại một lần giữa những người hoà.',
          'Lúc bàn bạc, chạm vào ảnh để giăng dây nghi ngờ, ném cà chua, thả tim.',
        ],
      },
    ],
  },
  vedoan: {
    cards: [
      ['🎨', 'Vẽ', 'Tới lượt thì chọn 1 trong 3 từ rồi vẽ.'],
      ['⌨️', 'Đoán', 'Gõ đáp án, không cần dấu. Càng nhanh càng nhiều điểm.'],
      ['🏆', 'Điểm người vẽ', 'Càng nhiều người đoán đúng, người vẽ càng nhiều điểm.'],
    ],
    more: [
      {
        items: [
          'Chữ cái gợi ý hiện dần theo thời gian.',
          'Ai cũng được vẽ ít nhất một lần mỗi vòng.',
          'Thiếu người thì thêm máy. Máy không nhìn được tranh, chỉ hẹn giờ để đoán và luôn nhường bạn đoán trước.',
        ],
      },
    ],
    foot: (
      <>
        Tranh của máy trích từ <a href="https://github.com/googlecreativelab/quickdraw-dataset" target="_blank" rel="noreferrer">Quick, Draw! của Google</a>,{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">giấy phép CC BY 4.0</a>.
      </>
    ),
  },
}
