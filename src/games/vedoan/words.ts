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
cái trống|cây kem ốc quế|tờ giấy|phong bì|cái gương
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
khinh khí cầu|xe lăn|vali|hộ chiếu|bánh xe|cái ấm siêu tốc|máy hút bụi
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
rút tiền|chụp ảnh nhóm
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
