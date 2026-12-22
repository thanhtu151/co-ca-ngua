// Các từ có tranh trong doodles.json (để riêng cho nhẹ: luật chơi cần danh sách này, còn tranh chỉ tải khi có máy)
export const DOODLE_WORDS: readonly string[] = `
mèo|chó|vịt|heo|bò|voi|khỉ|thỏ|rùa|ếch|ong|bướm|cua|rắn|chim|ngựa|sư tử|hổ|gấu|cá heo|cá mập|bạch tuộc|chuột|kiến|ốc sên|cú mèo|
chim cánh cụt|hươu cao cổ|ngựa vằn|cá vàng|nhím|lạc đà|cá sấu|quả táo|quả chuối|dưa hấu|quả lê|chùm nho|dâu tây|cà rốt|bánh mì|
que kem|kẹo mút|bánh kem|pizza|xúc xích|bánh quy|nấm|mặt trời|mặt trăng|ngôi sao|đám mây|cầu vồng|mưa|người tuyết|ngọn núi|
sóng biển|cây dừa|bông hoa|chiếc lá|xương rồng|ngôi nhà|cái ghế|cái bàn|cái giường|đồng hồ|điện thoại|ti vi|cái ô|kính râm|cái mũ|
đôi giày|áo phông|chìa khóa|cái kéo|bút chì|quyển sách|cái cốc|cái thìa|ấm trà|bóng đèn|cây nến|cái thang|bàn chải|xe đạp|ô tô|
xe máy|máy bay|tàu thủy|tàu hỏa|xe buýt|thuyền buồm|trực thăng|quả bóng|nụ cười|con mắt|bàn tay|cái mũi|cái răng|cái tai|bàn chân|
vương miện|cái trống|cây kem ốc quế|phong bì|cá voi|con cừu|con vẹt|con muỗi|con nhện|con sóc|con gấu trúc|con chuột túi|
con tê giác|con thiên nga|củ hành|bông cải xanh|bánh donut|bánh hamburger|cục tẩy|cái đinh|cái búa|cái kìm|tua vít|cái xô|cái chảo|
cái nĩa|cái đèn bàn|vòng cổ|đôi tất|cái thắt lưng|cái cây|bụi cỏ|bông tuyết|tia chớp|cái lốc xoáy|tàu lượn|xe ủi|ván trượt|
giày patin|con gấu bông|bánh sinh nhật|máy tính|bàn phím|tai nghe|ổ cắm|kẹp giấy|tờ lịch|ba lô|quạt trần|bồn tắm|kem đánh răng|
máy giặt|cây chổi|hàng rào|cầu thang|bệnh viện|đèn giao thông|xích đu|cầu trượt|lều trại|lửa trại|đàn ghi ta|đàn piano|micro|
máy ảnh|la bàn|ống nhòm|cối xay gió|ngọn hải đăng|xe cứu hỏa|xe tải|tàu ngầm|khinh khí cầu|vali|bánh xe|son môi|lọ hoa|mũ bảo hiểm|
đèn pin|ghế sofa|nàng tiên cá|con rồng|tháp Eiffel
`
  .split('|')
  .map((w) => w.trim())
