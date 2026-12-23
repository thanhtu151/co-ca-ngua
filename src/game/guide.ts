// Luật chơi rút gọn của Cờ Cá Ngựa
import type { Guide } from '../hub/Rules'

export const CANGUA_GUIDE: Guide = {
  cards: [
    ['🎲', 'Ra quân', 'Gieo được 6 thì ngựa rời chuồng.'],
    ['🐴', 'Đá ngựa', 'Đi trúng ô có ngựa đối thủ thì ngựa đó về chuồng.'],
    ['🎁', 'Ô quà', 'Dừng ở ô quà để lấy thẻ: khiên, tăng tốc, gieo lại, đổi chỗ.'],
    ['🏆', 'Thắng', 'Đi hết vòng, đưa đủ ngựa lên chuồng trước.'],
  ],
  more: [
    {
      items: [
        'Gieo 2 xúc xắc: đi mỗi viên một ngựa, hoặc gộp cả hai cho một ngựa. Gieo đôi được thêm lượt.',
        'Không nhảy qua đầu ngựa khác, không đứng chung ô với ngựa nhà.',
        'Tới ô sao thì lên các bậc 1–6, không vượt ngựa nhà trong chuồng.',
        'Giữ tối đa 3 thẻ, dùng trong lượt của mình.',
        'Bàn 4 người mỗi người 4 ngựa, bàn 6 người mỗi người 2 ngựa.',
        'Hết giờ thì máy đi thay. Chủ phòng đổi được luật trong phòng chờ.',
      ],
    },
  ],
}
