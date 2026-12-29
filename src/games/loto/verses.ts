// Câu vần khi kêu số, tự viết: chữ cuối câu vần với chữ số cuối, nghe câu là đoán được đuôi trước khi số ra.
const ONES = ['mươi', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín']

export function readNumber(n: number): string {
  const t = Math.floor(n / 10), o = n % 10
  if (!t) return ONES[o]
  const head = t === 1 ? 'mười' : ONES[t] + ' mươi'
  if (!o) return head
  return `${head} ${o === 5 ? 'lăm' : o === 1 && t > 1 ? 'mốt' : ONES[o]}`
}

const VERSES: [string, string][][] = [
  [
    ['Bước vô thấy mặt đã vui', 'Vì ai cũng nở nụ cười'],
    ['Chợ hoa ngày cuối đông ghê', 'Chen chân không lọt, toàn người với người'],
    ['Cá vừa kéo lưới đem lên', 'Còn nhảy đành đạch là tươi'],
    ['Nắng lên tới đỉnh ngọn cau', 'Mà còn nằm ngủ là lười'],
  ],
  [
    ['Trời mưa ngồi bếp nướng khoai', 'Bắp rang thơm phức, xin một hột'],
    ['Đêm qua gà nhảy tanh tành', 'Sáng ra thấy đứng một mình trên cột'],
    ['Bà ngoại đổ bánh xèo giòn', 'Sai con ra chợ mua thêm bịch bột'],
    ['Thi xong mặt mũi tươi rói', 'Về khoe với má: con làm bài tốt'],
  ],
  [
    ['Đầu năm đi chợ mua hoa', 'Gặp người quen mặt mà quên tên ai'],
    ['Chiều chiều ra đứng bờ sông', 'Thấy cô áo tím tóc dài ngang vai'],
    ['Ai ơi chớ vội đi đâu', 'Ngồi đây dò số tới sáng ngày mai'],
    ['Trời lạnh nhóm bếp sau hè', 'Cả nhà xúm lại lùi khoai'],
  ],
  [
    ['Tết này con nhớ về nghe', 'Bánh chưng má gói chờ con ở nhà'],
    ['Đường quê lúa chín vàng ươm', 'Con trâu thủng thẳng đi qua vườn cà'],
    ['Sáng ra tưới gốc mai vàng', 'Nụ nào cũng nở thành hoa'],
    ['Xe đò chạy suốt đêm thâu', 'Hỏi bác tài nè, còn bao xa'],
  ],
  [
    ['Cả nhà dọn dẹp cuối năm', 'Thằng Tèo kiếm chỗ đi trốn'],
    ['Chợ Tết kẻ bán người mua', 'Bán hoài tính lại chỉ vừa huề vốn'],
    ['Đôi dép bỏ ở ngoài sân', 'Chiếc đông chiếc tây lộn xộn'],
    ['Rủ nhau ra quán ăn chè', 'Ăn năm bảy chén mà không thấy tốn'],
  ],
  [
    ['Mùng một áo mới xênh xang', 'Qua nhà cô chú ghé thăm'],
    ['Trưa hè gió mát hiu hiu', 'Mắc võng dưới gốc dừa nằm'],
    ['Lì xì mở vội ra coi', 'Tưởng đâu năm chục, hoá ra một trăm'],
    ['Nhà ai dệt lụa ven sông', 'Dâu xanh một bãi nuôi tằm'],
  ],
  [
    ['Tối nằm nghe chuyện ngày xưa', 'Ông kể xong tới bà kể cho cháu'],
    ['Đồ chơi chẳng có chi nhiều', 'Mà thằng cu Tí coi như của báu'],
    ['Cô kia bán cá đầu chợ', 'Con mắt liếc qua thấy láu'],
    ['Vợ kêu ba tiếng chưa thưa', 'Quay ra đã thấy mặt cáu'],
  ],
  [
    ['Nồi thịt kho trứng trên lò', 'Mải chơi lô tô để cháy'],
    ['Loa phường vừa bật nhạc lên', 'Cả xóm rủ nhau ra nhảy'],
    ['Con diều đứt sợi dây rồi', 'Ba chân bốn cẳng đuổi theo mà chạy'],
    ['Nước sông lên xuống hai lần', 'Lục bình cứ thế trôi theo dòng chảy'],
  ],
  [
    ['Đầu làng có trống có kèn', 'Thì ra người ta rước dâu, đi đám'],
    ['Con heo ụt ịt sau chuồng', 'Tới giờ là đòi ăn cám'],
    ['Thích người ta đã ba năm', 'Muốn nói mà sao chưa dám'],
    ['Đi biển quên đội nón theo', 'Về nhà soi kiếng thấy mặt bị nám'],
  ],
  [
    ['Vườn sau có buồng chuối xiêm', 'Để dành tới Tết là chín'],
    ['Chuyện này chỉ nói mình nghe', 'Nhớ là phải giữ cho kín'],
    ['Thằng nhỏ té xước đầu gối', 'Cho cục kẹo dừa là nín'],
    ['Xóm trên đồn có ma cây', 'Thấy tận mắt rồi tui mới tin'],
  ],
]

/** Câu vần của số n; mỗi ván đổi câu cho khỏi quen */
export const verseOf = (n: number, round: number) => VERSES[n % 10][(Math.floor(n / 10) + round) % 4]
