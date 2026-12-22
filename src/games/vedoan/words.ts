// Kho từ cho "Vẽ Vời Đoán Ý": chia 3 mức độ. Chủ đề: đồ vật, con vật, món ăn, văn phòng, Tết, nghề thiết kế.
// Quy tắc: từ vẽ được, không phản cảm, không trùng nhau sau khi bỏ dấu.

export type Level = 0 | 1 | 2 // 0 = Dễ, 1 = Vừa, 2 = Khó
export const LEVEL_NAMES = ['Dễ', 'Vừa', 'Khó'] as const

const EASY = `
mèo|chó|gà|vịt|heo|bò|voi|khỉ|thỏ|rùa|ếch|ong|bướm|cua|tôm|rắn|chim|ngựa|sư tử|hổ|gấu|cá heo|cá mập|bạch tuộc|khủng long|
chuột|kiến|ốc sên|cú mèo|chim cánh cụt|hươu cao cổ|ngựa vằn|cá vàng|sứa|nhím|lạc đà|cá sấu|
quả táo|quả chuối|dưa hấu|quả cam|quả lê|quả dừa|chùm nho|dâu tây|xoài|cà rốt|bắp ngô|quả trứng|bánh mì|que kem|kẹo mút|
bánh kem|pizza|xúc xích|bánh quy|nấm|
mặt trời|mặt trăng|ngôi sao|đám mây|cầu vồng|mưa|người tuyết|ngọn núi|sóng biển|cây dừa|bông hoa|chiếc lá|xương rồng|
ngôi nhà|cái ghế|cái bàn|cái giường|đồng hồ|điện thoại|ti vi|cái ô|kính râm|cái mũ|đôi giày|áo phông|cái váy|chìa khóa|
cái kéo|bút chì|quyển sách|cái cốc|cái thìa|đôi đũa|cái bát|ấm trà|bóng đèn|cây nến|hộp quà|cái thang|bàn chải|
xe đạp|ô tô|xe máy|máy bay|tàu thủy|tàu hỏa|xe buýt|tên lửa|thuyền buồm|trực thăng|
quả bóng|con diều|bóng bay|trái tim|nụ cười|con mắt|bàn tay|cái mũi|cái răng|cái tai|bàn chân|vương miện|
cái trống|cây kem ốc quế|tờ giấy|phong bì|cái gương|
cá voi|con sói|con cáo|con dê|con cừu|con trâu|con vẹt|con công|chim đại bàng|con chuồn chuồn|con muỗi|con nhện|
con sóc|con gấu trúc|con chuột túi|con hà mã|con tê giác|con hải cẩu|con cò|con thiên nga|quả chanh|quả ớt|củ hành|
củ tỏi|quả cà chua|bông cải xanh|quả đào|quả lựu|quả măng cụt|quả sầu riêng|thanh long|quả mít|bánh donut|
bánh hamburger|khoai tây chiên|hộp sữa|cây bút bi|cục tẩy|thước kẻ|cái cặp|cái đinh|cái búa|cái kìm|tua vít|
cái xô|cái chảo|cái nồi|cái nĩa|cái đèn bàn|cái quạt giấy|cái lược|cái nhẫn|vòng cổ|đôi tất|găng tay|
khăn quàng|cái thắt lưng|cái ví|cúc áo|cây kim|cuộn len|cái hộp|cái chuông|cái còi|ngôi sao biển|vỏ sò|hòn đá|cái cây|
bụi cỏ|tổ chim|mạng nhện|giọt nước|bông tuyết|tia chớp|cái lốc xoáy|ông mặt trời cười|tàu lượn|xe cẩu|xe ủi|máy xúc|
xe đạp ba bánh|ván trượt|giày patin|quả cầu tuyết|con gấu bông|con búp bê|con quay|khối rubik
`

const MEDIUM = `
phở|bánh chưng|bánh tét|bánh xèo|bánh cuốn|bún chả|bún bò|gỏi cuốn|nem rán|cơm tấm|bánh bao|chè|trà sữa|cà phê sữa đá|
bắp rang bơ|mì tôm|xôi gấc|trứng ốp la|bánh trung thu|kẹo bông gòn|bánh mì pate|trà đá|nước mía|
máy tính|bàn phím|chuột máy tính|màn hình|tai nghe|máy in|máy pha cà phê|ổ cắm|sạc dự phòng|bảng trắng|ghim bấm|
kẹp giấy|giấy nhớ|tờ lịch|thang máy|thẻ nhân viên|ba lô|cặp tài liệu|ghế xoay|chậu cây văn phòng|bình nước|quạt máy|
điều hòa|wifi|email|sếp|đồng nghiệp|họp online|deadline|cà vạt|áo sơ mi|tiền lương|nghỉ phép|bàn làm việc|
lì xì|hoa mai|hoa đào|câu đối|pháo hoa|mứt Tết|dưa hành|giao thừa|múa lân|cây quất|đèn lồng|ông đồ|áo dài|nón lá|
hạt dưa|mâm ngũ quả|xông đất|ông Công ông Táo|cá chép|
bàn chải đánh răng|kem đánh răng|máy giặt|tủ lạnh|nồi cơm điện|quạt trần|bồn tắm|vòi sen|xà phòng|khăn tắm|cây chổi|
cây lau nhà|thùng rác|máy sấy tóc|bàn là|điều khiển ti vi|ổ khóa|cửa sổ|cầu thang|hàng rào|hồ bơi|công viên|bệnh viện|
trường học|siêu thị|sân bay|đèn giao thông|cột điện|xích đu|cầu trượt|lều trại|lửa trại|lâu đài cát|ông già Noel|
cây thông Noel|bóng đá|cầu lông|bơi lội|chạy bộ|yoga|đàn ghi ta|đàn piano|micro|karaoke|máy ảnh|selfie|kính lúp|
nam châm|bản đồ|la bàn|kính hiển vi|ống nhòm|cối xay gió|ngọn hải đăng|xe cứu hỏa|xe tải|tàu ngầm|
khinh khí cầu|xe lăn|vali|hộ chiếu|bánh xe|cái ấm siêu tốc|máy hút bụi|
bảng màu Pantone|bút kẻ mắt|son môi|nước hoa|kem chống nắng|máy đánh trứng|lò vi sóng|lò nướng|máy xay sinh tố|bếp ga|
ấm đun nước|nồi lẩu|bánh flan|bánh tráng trộn|cơm gà|hủ tiếu|bánh căn|ốc luộc|chả giò|cà phê trứng|sữa chua|kem que|
trà chanh|hạt điều|hộp cơm văn phòng|cốc giấy|ống hút|túi ni lông|bình giữ nhiệt|đèn ngủ|gối ôm|chăn bông|
màn chống muỗi|móc treo quần áo|kẹp phơi đồ|giá sách|lọ hoa|bể cá|chuồng chim|cái cũi|xe đẩy em bé|bỉm|bình sữa|
ô che nắng|áo mưa|ủng cao su|mũ bảo hiểm|biển báo|trạm xăng|cây ATM|máy bán nước|vé xem phim|rạp chiếu phim|sân khấu|
bục phát biểu|cúp vàng|huy chương|bục nhận giải|pháo giấy|bánh sinh nhật|nến sinh nhật|thiệp mời|cây đàn bầu|
đàn tranh|trống đồng|sáo trúc|loa|đài radio|máy quay phim|ổ cứng|USB|bàn di chuột|máy tính bảng|đồng hồ thông minh|
webcam|router|dây sạc|cây thước dây|bản vẽ kỹ thuật|ghế sofa|thảm trải sàn|rèm cửa|chậu rửa bát|vòi nước|máy lọc nước|
cục pin|đèn pin|bật lửa|xe ba gác|xích lô|xe ôm|cầu Rồng|chợ Bến Thành|nhà hát lớn|cột cờ
`

const HARD = `
ngủ gật trong họp|làm thêm giờ|chạy deadline|tắt mic|bật camera|chia sẻ màn hình|mất mạng|hết pin|đặt đồ ăn|
giao hàng|kẹt xe|đi muộn|chấm công|tiệc cuối năm|bốc thăm trúng thưởng|team building|thưởng Tết|về quê ăn Tết|
dọn nhà đón Tết|gói bánh chưng|đi chùa đầu năm|xin chữ|hái lộc|xem pháo hoa|bầu cua|cờ cá ngựa|ô ăn quan|kéo co|
nhảy dây|thả diều|câu cá|cắm trại|leo núi|lướt sóng|nhảy dù|phi hành gia|siêu anh hùng|người ngoài hành tinh|
người máy|nàng tiên cá|kỳ lân|con rồng|núi lửa|sao băng|kim tự tháp|tháp Eiffel|Hồ Gươm|chùa Một Cột|ruộng bậc thang|
vịnh Hạ Long|bản đồ kho báu|đảo hoang|thám tử|bác sĩ|đầu bếp|lính cứu hỏa|phi công|ca sĩ|họa sĩ|bảng màu|cọ vẽ|giá vẽ|
bút cảm ứng|bản phác thảo|font chữ|logo|Ctrl Z|pixel|khách hàng đổi ý|bản final|phóng to logo|góp ý thiết kế|
máy chiếu|biểu đồ|thuyết trình|quên mật khẩu|cập nhật phần mềm|lỗi máy in|lướt điện thoại|hẹn hò|đám cưới|sinh nhật|
mất ngủ|ăn kiêng|tập gym|đi siêu thị|chờ thang máy|sạc pin|đánh răng|nấu ăn|tưới cây|dắt chó đi dạo|ngắm hoàng hôn|
rút tiền|chụp ảnh nhóm|
họp cả ngày|trả lời email lúc nửa đêm|sửa file lần thứ mười|in nhầm màu|chọn font cả buổi|căn lề lệch|ảnh bị vỡ|
xuất file PDF|gửi nhầm file|nộp bài phút chót|làm việc từ xa|ngồi quán cà phê làm việc|đặt cơm trưa tập thể|
trà chiều văn phòng|sinh nhật sếp|tiệc chia tay đồng nghiệp|phỏng vấn xin việc|nhận lương|đi công tác|lỡ chuyến bay|
ngủ quên|chuông báo thức|kẹt thang máy|mất ví|quên chìa khóa|trời mưa không mang áo|ngập nước|nắng nóng|máy lạnh hỏng|
cúp điện|hết mực in|giành ổ cắm|xếp hàng|săn sale|chốt đơn|livestream bán hàng|đi chợ Tết|chúc Tết|mừng tuổi|
bao lì xì|bắn pháo giấy|cúng ông Táo|thả cá chép|trồng cây|bón phân|gặt lúa|chăn trâu|cưỡi ngựa|đua thuyền|
bơi qua sông|lặn biển|ngắm sao|trăng tròn|rước đèn|múa rối nước|hát karaoke lạc giọng|nhảy flashmob|chơi game|
thắng giải|thua cuộc|chụp ảnh tự sướng|quay video|dựng phim|vẽ chân dung|nặn tượng|thêu tranh|xếp giấy origami|
lắp lego|giải câu đố|đố vui|ảo thuật gia|chú hề|xiếc thú|đi cà kheo|bắt chuồn chuồn|đuổi bắt|trốn tìm|ô tô bị xẹp lốp|
sửa xe|rửa xe|đổ xăng|lạc đường|hỏi đường|leo cầu thang bộ|đi bộ đường dài|du lịch bụi|ngồi thiền|ngủ trưa văn phòng|
duỗi lưng|uống trà sữa|giảm cân thất bại|ăn lẩu ngày mưa|nướng thịt|cắm hoa|gói quà|mở quà|viết thiệp|gửi thư|
nhận hàng
`

function parse(src: string): string[] {
  return src.split('|').map((w) => w.trim()).filter(Boolean)
}

export const WORDS: readonly (readonly string[])[] = [parse(EASY), parse(MEDIUM), parse(HARD)]
export const ALL_WORDS: readonly string[] = WORDS.flat()

const LEVEL_OF = new Map<string, Level>()
WORDS.forEach((list, lv) => list.forEach((w) => LEVEL_OF.set(w, lv as Level)))

/** Mức độ của một từ (mặc định Vừa nếu không có trong kho) */
export function levelOf(word: string): Level {
  return LEVEL_OF.get(word) ?? 1
}
