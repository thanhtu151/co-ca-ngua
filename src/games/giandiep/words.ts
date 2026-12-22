// Bộ từ "Ai Là Gián Điệp": mỗi dòng là một cặp từ gần nghĩa, kèm gợi ý cho ghế máy dùng.
// nhóm ; từ 1 ; từ 2 ; gợi ý hợp cả hai ; gợi ý riêng từ 1 ; gợi ý riêng từ 2
export type Topic = 'food' | 'work' | 'life' | 'world'
export const TOPICS: { id: Topic; name: string }[] = [
  { id: 'food', name: 'Ăn uống' },
  { id: 'work', name: 'Công sở' },
  { id: 'life', name: 'Đời sống' },
  { id: 'world', name: 'Con vật, thiên nhiên, nơi chốn' },
]

export interface Pair {
  topic: Topic
  words: [string, string]
  both: string[]
  own: [string[], string[]]
}

const RAW = `
food;Trà sữa;Cà phê;uống lúc buồn ngủ,có đá,hay đặt giao tới;nhai được,ngọt,chọn topping;đắng,tỉnh cả người,pha phin
food;Phở;Bún bò;có nước dùng,ăn sáng,một tô nóng hổi;sợi dẹt,quế hồi;cay nhẹ,sợi tròn
food;Bánh mì;Bánh bao;ăn sáng nhanh,cầm tay,có nhân;giòn rụm,kẹp chả;mềm trắng,hấp nóng
food;Bánh chưng;Bánh tét;ngày Tết,lá gói,nếp xanh;hình vuông,miền Bắc;hình trụ,miền Nam
food;Dưa hấu;Thanh long;mọng nước,ruột có hạt,mùa hè;vỏ xanh,to tròn;vỏ hồng,có tua
food;Sầu riêng;Mít;nặng mùi,nhiều múi,vỏ có gai;người mê kẻ chạy,vua trái cây;có xơ,nhiều nhựa
food;Kem;Sữa chua;lạnh,món tráng miệng,ăn bằng muỗng;nhiều vị,dễ chảy;chua chua,tốt cho bụng
food;Lẩu;Nướng;đi cả nhóm,cuối tuần,ngồi quanh bếp;có nước,nhúng rau;ám khói,than hồng
food;Trứng luộc;Trứng chiên;rẻ mà ngon,bữa sáng,có lòng đỏ;bóc vỏ,không dầu mỡ;vàng ươm,dùng chảo
food;Bia;Nước ngọt;có ga,mở lon,uống lạnh;dô trăm phần trăm,người lớn;nhiều đường,trẻ con thích
food;Mì gói;Miến;ăn đêm,cho nước sôi,sợi dài;cuối tháng,có gói gia vị;sợi trong,nấu với gà
food;Bánh xèo;Bánh khọt;chiên giòn,cuốn rau sống,vàng nghệ;to như cái chảo,gấp đôi;nhỏ xinh,đổ khuôn
food;Nước mía;Nước dừa;giải khát,vỉa hè,vị ngọt tự nhiên;ép bằng máy,thêm tắc;uống nguyên trái,cắm ống hút
food;Pizza;Bánh tráng nướng;tròn dẹt,nhiều lớp phủ,cắt ra chia nhau;kéo sợi phô mai,gốc nước Ý;món Đà Lạt,giòn tan
food;Chè;Rau câu;món ngọt,ăn lạnh,có nước cốt dừa;nhiều loại đậu,ăn bằng ly;dai dai,đổ khuôn
food;Gỏi cuốn;Chả giò;có tôm thịt,chấm nước mắm,cuộn tròn;tươi mát,không chiên;chiên giòn,nóng hổi
work;Sếp;Khách hàng;luôn luôn đúng,gọi là phải nghe,có quyền;duyệt nghỉ phép,ngồi phòng riêng;trả tiền,đòi sửa hoài
work;Họp;Đào tạo;cả phòng cùng ngồi,có máy chiếu,dễ buồn ngủ;có biên bản,ngày nào cũng có;học thêm,có người giảng
work;Deadline;KPI;áp lực,cuối tháng,sếp hay nhắc;trễ là chết,chạy nước rút;con số,xét thưởng
work;Lương;Thưởng;ai cũng mong,vào tài khoản,có tiền là vui;mỗi tháng,trừ bảo hiểm;dịp Tết,có khi không có
work;Máy in;Máy photocopy;hay kẹt giấy,ở góc phòng,tốn mực;nối với máy tính,ra tài liệu;nhân bản,úp giấy xuống
work;Email;Tin nhắn;gửi cho nhau,có thông báo,phải trả lời;có tiêu đề,trang trọng;ngắn gọn,đã xem
work;Bàn phím;Chuột máy tính;để trên bàn,có loại không dây,dùng tay;nhiều nút,gõ lạch cạch;bấm trái phải,cần miếng lót
work;Nghỉ phép;Nghỉ ốm;không đi làm,phải xin,ở nhà;đi chơi,báo trước;cần giấy bác sĩ,nằm giường
work;Thang máy;Cầu thang;lên xuống,trong toà nhà,nối các tầng;chờ lâu,chen giờ cao điểm;mỏi chân,tập thể dục
work;Phỏng vấn;Thử việc;hồi hộp,người mới,trước khi ký hợp đồng;hỏi đáp,mang CV;hai tháng,chưa đủ lương
work;Căng tin;Quán cơm;giờ trưa,xếp hàng,ăn no;trong công ty,quẹt thẻ;ngoài đường,cơm tấm
work;Thẻ nhân viên;Chìa khoá;để mở cửa,hay quên ở nhà,nhỏ gọn;có ảnh xấu,đeo cổ;bằng kim loại,có móc
work;Tăng ca;Trực đêm;về trễ,mệt,có phụ cấp;ở lại làm,làm chưa xong việc;thay phiên nhau,không ngủ
work;Đồng nghiệp;Bạn thân;gặp thường xuyên,hay buôn chuyện,đi ăn chung;ngồi cạnh bàn,cùng công ty;giữ bí mật,quen từ lâu
work;Wifi;Dữ liệu di động;mất là hoang mang,lướt mạng,có vạch sóng;hỏi mật khẩu,có cục phát;tốn tiền gói,dùng ngoài đường
work;Ghế xoay;Ghế sofa;để ngồi,êm mông,trong văn phòng;có bánh xe,chỉnh cao thấp;dài,nằm được
life;Xe máy;Xe đạp;hai bánh,đi ngoài đường,có yên;đổ xăng,đội mũ bảo hiểm;đạp mỏi chân,không khói
life;Xe buýt;Tàu hoả;chở nhiều người,mua vé,có giờ chạy;dừng nhiều trạm,trong thành phố;chạy trên ray,đi xa
life;Áo mưa;Cái dù;trời xấu mới dùng,hay để quên,che thân;mặc vào,đi xe máy;cầm tay,che nắng được
life;Kem đánh răng;Sữa rửa mặt;buổi sáng,trong phòng tắm,có bọt;vị bạc hà,đi với bàn chải;cho da,trị mụn
life;Giường;Võng;để ngủ,nằm êm,sau một ngày mệt;có nệm,trong phòng ngủ;đong đưa,treo hai đầu
life;Tủ lạnh;Máy lạnh;chạy điện,mát,mùa hè cần;chứa đồ ăn,có ngăn đá;treo tường,có điều khiển
life;Quạt;Điều hoà;làm mát,mùa hè,cắm điện;có cánh quay,rẻ;tốn điện,đóng cửa phòng
life;Điện thoại;Máy tính bảng;màn hình cảm ứng,sạc mỗi ngày,lướt mạng;bỏ túi được,gọi nhau;to hơn,xem phim thích hơn
life;Đồng hồ;Vòng tay;đeo tay,làm quà,phụ kiện;xem giờ,có kim;chỉ để đẹp,có hạt
life;Kính cận;Kính râm;đeo lên mặt,có hai tròng,có gọng;nhìn xa không rõ,học nhiều;đi biển,trông ngầu
life;Dép;Giày;mang ở chân,có đôi,để trước cửa;xỏ là đi,hở ngón;có dây,đi làm
life;Son môi;Phấn má;trang điểm,màu hồng,trong túi xách;đánh trên miệng,dính ly nước;dùng cọ,đánh trên mặt
life;Đám cưới;Sinh nhật;có tiệc,chụp ảnh nhiều,tặng quà;phong bì,một lần trong đời;thổi nến,mỗi năm một lần
life;Facebook;TikTok;lướt mỗi ngày,tốn thời gian,có nút tim;kết bạn,viết trạng thái;video ngắn,có trend nhảy
life;Bóng đá;Bóng rổ;chơi đồng đội,có trọng tài,hình tròn;dùng chân,có thủ môn;cần cao,ném vào vành
life;Cầu lông;Tennis;cần vợt,có lưới,đánh qua lại;quả có lông,đánh sau giờ làm;bóng xanh nõn,sân rộng
life;Người yêu cũ;Người yêu;từng nắm tay,hay nghĩ tới,có kỷ niệm;không nên nhắn,chia tay rồi;hẹn hò,cuối tuần gặp
life;Lì xì;Vé số;có thể trúng tiền,bằng giấy,hồi hộp khi mở;phong bao đỏ,đầu năm;chiều có kết quả,mua dạo
life;Bác sĩ;Y tá;áo trắng,trong bệnh viện,chăm người bệnh;kê đơn,học rất lâu;tiêm thuốc,đo huyết áp
life;Ca sĩ;Diễn viên;nổi tiếng,có người hâm mộ,lên sân khấu;có giọng,ra album;thuộc kịch bản,đóng phim
life;Tắm;Gội đầu;cần nước,xong thấy sạch,thơm tho;cả người,có vòi sen;ướt tóc,ra tiệm nằm
world;Chó;Mèo;bốn chân,nuôi trong nhà,có đuôi;sủa,giữ nhà;kêu gừ gừ,bắt chuột
world;Gà;Vịt;có lông vũ,đẻ trứng,hai chân;gáy sáng,sợ nước;bơi giỏi,mỏ dẹt
world;Hổ;Sư tử;săn mồi,đáng sợ,họ nhà mèo;có vằn,sống một mình;có bờm,vua của muôn loài
world;Cá heo;Cá mập;ở dưới biển,bơi nhanh,có vây;thông minh,diễn xiếc;răng nhọn,đáng sợ
world;Ong;Bướm;biết bay,thích hoa,có cánh;chích đau,làm mật;nhiều màu,từng là sâu
world;Muỗi;Ruồi;phiền phức,bay vo ve,ai cũng muốn đập;hút máu,hay ra ban đêm;đậu lên đồ ăn,mắt to
world;Mặt trăng;Mặt trời;trên cao,hình tròn,phát sáng;ban đêm,có chị Hằng;ban ngày,nóng rát
world;Biển;Hồ bơi;mặc đồ bơi,nhiều nước,mùa hè;có sóng,vị mặn;mùi clo,có vạch làn
world;Mưa;Tuyết;rơi từ trên trời,lạnh,khó đi lại;ướt áo,Sài Gòn chiều nào cũng có;màu trắng,nặn được
world;Hoa hồng;Hoa mai;để tặng hoặc chưng,có cánh,thơm;có gai,ngày Valentine;màu vàng,ngày Tết miền Nam
world;Đà Lạt;Sa Pa;lạnh,nhiều sương,đi nghỉ mát;thành phố hoa,có thông;ruộng bậc thang,có Fansipan
world;Siêu thị;Chợ;mua đồ ăn,cuối tuần đông,có quầy hàng;máy lạnh mát,xe đẩy;trả giá,họp sáng sớm
world;Rạp chiếu phim;Nhà hát;mua vé,ngồi trong tối,giữ im lặng;bắp rang,màn hình lớn;diễn trực tiếp,có màn nhung
world;Khách sạn;Homestay;đi du lịch,đặt phòng,ngủ qua đêm;có lễ tân,nhiều sao;ấm cúng,ở cùng chủ nhà
`

const list = (x: string) => x.split(',').map((y) => y.trim()).filter(Boolean)

export const PAIRS: Pair[] = RAW.trim()
  .split('\n')
  .map((line) => {
    const [topic, a, b, both, ha, hb] = line.split(';')
    return { topic: topic as Topic, words: [a, b], both: list(both), own: [list(ha), list(hb)] }
  })

/** Câu chữa cháy khi ghế máy hết gợi ý */
export const VAGUE = ['ai cũng biết', 'quen lắm', 'mình thích', 'hay gặp', 'nghĩ tới là cười', 'không lạ gì', 'có thật ngoài đời', 'tuỳ người', 'gần gũi', 'nói thêm là lộ']
