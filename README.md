# 🐴 Cờ Cá Ngựa — chơi online trong công ty

Web cờ cá ngựa kiểu Việt Nam, 2–6 người (bàn 4 người hoặc bàn lục giác 6 người), có bot, chạy trên **Vercel** (trang tĩnh) và đồng bộ phòng chơi qua **Firebase Realtime Database** (gói miễn phí đủ cho cả công ty).

- Tạo phòng → gửi link → đồng nghiệp bấm vào là ngồi ghế. Ghế trống có thể cho bot ngồi.
- Luật chỉnh được: gieo 1 cũng ra quân, cấm nhảy đầu ngựa, phải dừng đúng ô sao, ô xuất phát an toàn, lên chuồng chuẩn, thắng khi về 2/3/4 ngựa, thời gian mỗi lượt.
- Ai rớt mạng thì hết giờ máy tự đi hộ; chủ phòng có thể giao ghế đó cho bot. Chủ phòng rời đi thì người khác nhận quyền.
- Hiệu ứng: ngựa con chớp mắt, xúc xắc 3D, "ĐÁ!" + rung bàn khi đá ngựa, ngựa bị đá choáng 💫, pháo giấy khi thắng, thả cảm xúc, âm thanh (tắt được).
- Chưa cấu hình Firebase vẫn chơi được chế độ "trên máy này" với bot.

## Triển khai (khoảng 10 phút)

### 1. Tạo Firebase Realtime Database
1. Vào https://console.firebase.google.com → **Add project** (tắt Google Analytics cũng được).
2. Menu **Build → Realtime Database → Create database**, chọn vùng **Singapore (asia-southeast1)** cho nhanh ở Việt Nam, chọn **Start in locked mode**.
3. Tab **Rules**: dán toàn bộ nội dung file [`database.rules.json`](database.rules.json) → **Publish**.
4. **Project settings (bánh răng) → General → Your apps → biểu tượng `</>`** để thêm Web app, đặt tên bất kỳ. Firebase hiện đoạn `firebaseConfig` — giữ lại các giá trị `apiKey`, `authDomain`, `databaseURL`, `projectId`, `appId`.

### 2. Đưa code lên GitHub và import vào Vercel
1. Đẩy thư mục này lên một repo GitHub (private cũng được).
2. Vào https://vercel.com/new → chọn repo → Framework tự nhận **Vite**.
3. Mở **Environment Variables**, thêm 5 biến theo [`.env.example`](.env.example):

| Biến | Lấy từ firebaseConfig |
|---|---|
| `VITE_FIREBASE_API_KEY` | `apiKey` |
| `VITE_FIREBASE_AUTH_DOMAIN` | `authDomain` |
| `VITE_FIREBASE_DATABASE_URL` | `databaseURL` |
| `VITE_FIREBASE_PROJECT_ID` | `projectId` |
| `VITE_FIREBASE_APP_ID` | `appId` |

4. **Deploy**. Xong! Gửi link `https://<ten>.vercel.app` cho mọi người.

> Đổi biến môi trường sau khi deploy thì phải **Redeploy** để có hiệu lực (Vite nhúng biến lúc build).

### Chỉ cho người trong công ty vào
- Vercel: **Settings → Deployment Protection → Vercel Authentication / Password Protection** (Password Protection cần gói Pro), hoặc đặt sau VPN/SSO của công ty.
- `apiKey` của Firebase web không phải bí mật; quyền đọc/ghi do `database.rules.json` quyết định (chỉ cho ghi đúng cấu trúc phòng, giới hạn độ dài).

## Chế độ tối
Nút 🌙 / ☀️ ở góc trang chủ và trên thanh phòng chờ, nhớ riêng từng máy (`ccn_theme`). Ai chưa bấm thì vẫn thấy màu sáng.

- Màu chung là các biến ở đầu `src/index.css`: `--ink` chữ, `--card` khung, `--surface` nút và ô con, `--edge` viền, `--drop` bóng khối, `--solid` nền đậm chữ trắng, `--on-bright` chữ trên nền vàng. Làm game mới thì dùng các biến này là có sẵn chế độ tối.
- Màu riêng thì thêm dòng `:where([data-theme="dark"]) .lớp { … }` ngay dưới dòng gốc. Bàn cờ, lá bài, giấy vẽ, canvas giữ màu thật.
- Thử: `E2E_SCRIPT=e2e/dark.mjs npm run cloud` mở mọi game ở hai cỡ màn hình, chụp ảnh vào `e2e/shots/dark` và báo chữ khó đọc.

## Nhạc nền Tết
Nút 🎵 cạnh nút chế độ tối, nhớ riêng từng máy (`ccn_music`). Ai chưa bấm thì nhạc bật sẵn, phát từ lần chạm đầu tiên vào trang.

- Bài nhạc tự soạn, do `python3 scripts/nhac_tet.py` tổng hợp ra `src/assets/nhac-tet.mp3` (cần numpy, ffmpeg). Đổi độ dài bài thì sửa `LOOP` trong `src/music.ts` cho khớp.
- Độ lớn ở phòng chờ và lúc chơi nằm ở `LEVELS` trong `src/music.ts`. Game cần lắng nghe thì dùng mức `soft`, game tự phát nhạc thì `off` (chọn trong `src/hub/GameApp.tsx`).
- Nút 🔇 tắt tiếng thì nhạc cũng im. Tab ẩn đi thì nhạc dừng.
- Hết Tết muốn tắt mặc định: đổi `getItem(KEY) !== '0'` thành `=== '1'`.
- Thử: `E2E_SCRIPT=e2e/music.mjs npm run cloud`.

## Trang quản trị
`/admin` cho biết đang có bao nhiêu người chơi từng game. Đặt mật khẩu một lần: Firebase Console → **Realtime Database → Data** → rê chuột vào dòng gốc, bấm **+**, khoá `adminKey`, kiểu **string**, giá trị là mật khẩu từ 10 ký tự. Mở `/admin`, nhập mật khẩu, máy đó được nhớ. Đổi hoặc xoá `adminKey` thì mọi máy mất quyền ngay. Game nào dùng Firebase riêng (`VITE_FB_<GAME>`) thì đặt cùng `adminKey` ở project đó.

## Xì Dách: bài úp nằm ở kho kín
Trạng thái phòng (`grooms/$code/g`) chỉ ghi số lá mỗi người cầm. Lá bài nằm ở `gsec/$code/$rid`: máy này xào (`a`), máy khác kinh (`b`), nên không máy nào biết bài của người khác, và luật database chỉ cho chủ bài đọc lá của mình. Bài của ghế máy do máy chủ phòng cầm hộ. Vì vậy khi deploy phải lên luật database (và worker nếu chạy trên Cloudflare) **trước** web.

## Ghép người chơi ngẫu nhiên
Nút **Chơi ngay** ở mỗi game vào phòng đang chờ có người lạ; chưa có thì mở phòng mới để người sau vào.

- Phòng tạo bằng **Tạo phòng mới** không bao giờ bị ghép, trừ khi chủ phòng bật **Cho người lạ vào** ở phòng chờ (cờ `pub` trong `opts`/`settings`).
- Phòng do Chơi ngay mở có thêm cờ `auto`: đủ người thì tự bắt đầu sau 20 giây (đầy ghế thì 5 giây), 45 giây chưa đủ thì máy vào chơi cùng, hết ván 30 giây thì về phòng chờ, chủ phòng vắng 10 giây thì người còn lại nhận quyền. Các mốc nằm ở `src/net/useMatch.ts`.
- Danh sách phòng đang chờ: game trên Cloudflare hỏi `/match` của worker, game trên Firebase nằm ở nhánh `open/`. Lên web phải deploy worker và luật Firebase trước.
- Thử: `npm run match`, hoặc `E2E_SCRIPT=e2e/match.mjs npm run cloud`.

## Phần online trên Cloudflare

Phòng chơi có thể nằm trên Cloudflare Workers + Durable Objects (gói miễn phí) thay cho Firebase. Hai nơi chạy song song: mã phòng 5 chữ là Firebase, 6 chữ là Cloudflare, nên link phòng cũ vẫn mở được.

- Máy chủ ở `worker/`: mỗi phòng một Durable Object, kiểm bằng chính `database.rules.json`. Thêm game mới chỉ cần sửa `scripts/genrules.py` như cũ, rồi **deploy cả worker lẫn luật Firebase**.
- Trình duyệt dùng `src/net/rtdb.ts` thay cho `firebase/database` (cùng tên hàm). Code mới đừng import thẳng `firebase/database`.
- Deploy máy chủ: `npm run cloud:deploy` (máy đã `wrangler login`). Địa chỉ web được phép kết nối nằm ở `ORIGIN` trong `worker/index.ts`.
- Mật khẩu `/admin`: đặt secret `ADMIN_KEY` cho worker `xom-game` trong bảng điều khiển Cloudflare (từ 10 ký tự, nên đặt giống `adminKey`).
- Bật cho web (biến môi trường lúc build): `VITE_CF_URL=https://xom-game.<tên miền phụ>.workers.dev`, rồi chọn nơi tạo phòng mới bằng `VITE_NET`:
  - để trống: theo danh sách `VITE_CF_GAMES`, như `keoco,noitu,cangua` hoặc `all` (web thật đang dùng cách này);
    - Đang bật trên web: `cangua,tiphu,oanquan,homot,baucua,noitu,masoi,giandiep,vedoan`.
    - Bật thêm từ 23/12: `covua,cotuong,xidach`, và `banbi` để đo chi phí 24 giờ.
    - Đã chơi thử đạt, chờ số đo rồi mới thêm: `keoco,baobo,datbom,tatlon,bancung,caulong,cuopco,nammuoi,sungnuoc`.
      Cloudflare không tính tiền lúc phòng ngồi chờ, nên chi phí đi theo số tin: hết phần có sẵn trong gói thì khoảng 0,0125 USD mỗi triệu tin.
  - `fb`: mọi game ở Firebase; `cf`: mọi game ở Cloudflare.
- Quay lại Firebase:
  - Nhanh nhất, không cần deploy: `/admin` → Mức dùng máy chủ → **Đưa phòng mới về Firebase**. Người mở trang sau đó dùng Firebase ngay, trang đang mở sẵn thì trong khoảng 30 giây. Máy chủ Cloudflare không trả lời thì trang tự về Firebase.
  - Tắt riêng một game: cùng chỗ đó, bấm vào tên game. Chỉ phòng mới của game đó về Firebase, cũng không cần deploy.
  - Lâu dài: đặt `VITE_NET=fb` rồi build lại. Giữ nguyên `VITE_CF_URL` để phòng đang mở chơi nốt.
  - Cả hai cách chỉ đổi chỗ của phòng mới, phòng đang chơi ở đâu thì ở nguyên đó. Firebase miễn phí chỉ chịu 100 kết nối cùng lúc.
- Bản web có `/net` cần worker mới: **deploy worker trước**, nếu không trang tưởng máy chủ hỏng và tạo phòng ở Firebase.
- Hạn mức miễn phí mỗi ngày: 100.000 yêu cầu (20 tin nhắn tính là 1), 100.000 dòng ghi ổ, làm mới lúc 7 giờ sáng giờ Việt Nam. Gói trả phí: 50 triệu dòng, 1 triệu yêu cầu, 400.000 GB-giây mỗi tháng, vượt thì tính thêm tiền. Mỗi phòng đang chơi ghi khoảng 1 dòng mỗi 2 phút, cộng vài dòng khi phòng có người, hết người; giữa hai lần ghi, bản chụp phòng nằm trong phần đính kèm của kết nối (xem `worker/room.ts`). Máy chủ khởi động lại đột ngột thì ván lùi về tối đa khoảng 2 phút.
- `/admin` đọc đúng nơi theo `VITE_NET`: `cf` chỉ đọc Cloudflare (đọc thêm Firebase khi có công tắc đang bật), `fb` chỉ đọc Firebase, để trống thì đọc cả hai.
- Giữ số yêu cầu thấp: trang gộp các tin gửi gần nhau thành một gói `{t:'m'}` (`lagOf` trong `src/net/cloud.ts`; nét vẽ đợi 0,25 giây), chỉ nhắc ghi ổ khi máy chủ trả `n: 1`, và hỏi `/match` thưa dần. Đếm từng tin: chạy `worker/dev.ts` với `--var COUNT:1`. Máy chủ phải lên trước web.
- Đo chi phí: `/admin` → **Mức dùng Cloudflare theo giờ**, xem chung hoặc từng game. Mỗi phòng tự đếm số tin, thời gian có người và số người, đếm theo khung 5 phút và báo sổ chung chậm nhất 15 phút một lần hoặc khi phòng hết người. Mọi thứ báo sổ chung (ai đang chơi, số ván, mức dùng) đi chung một lần gọi, thường 5 phút một lần, nên `/admin` có thể chậm chừng đó; phòng đang chờ người lạ thì báo ngay (`src/net/usage.ts`). CPU và số tính tiền thật chỉ có trong bảng điều khiển Cloudflare.
- Tự tắt theo chi phí: hoá đơn ước tính của kỳ này (gồm 5 USD tiền gói, tính mọi game) chạm `AUTO_OFF_USD` thì phòng mới của game `AUTO_OFF_GAME` về Firebase, bằng đúng công tắc riêng của game đó. Phòng đang chơi chạy nốt. Dòng log `TỰ TẮT | …` có trong `wrangler tail` và ở `/admin`. Hai giá trị nằm ở `vars` trong `worker/wrangler.jsonc`; thử với ngưỡng khác: `npm run cloud:deploy -- --var AUTO_OFF_USD:0.05`. Chỉ xét khi có phòng của game đó báo mức dùng (chậm nhất 15 phút một lần, hoặc khi phòng hết người). Bật lại ở `/admin` khi hoá đơn vẫn trên ngưỡng thì lần báo sau lại tắt.
- Thử phòng ngủ rồi dậy, khởi động lại: `e2e/nap.mjs`. `worker/dev.ts` in từng dòng ghi (`ROW …`) để đo hạn mức.
- Thử trên máy: `npm run cloud` (mọi game), `ONLY=keoco npm run cloud`, `E2E_SCRIPT=e2e/rooms.mjs npm run cloud`.

### Đưa web lên Cloudflare Pages (chạy song song với Vercel)

- Vercel vẫn là bản chính, hai link cũ giữ nguyên. Pages là bản thứ hai của cùng một web, dùng chung phòng chơi.
- Cần cùng các biến môi trường lúc build như trên Vercel (`VITE_FIREBASE_*`, `VITE_CF_URL`, `VITE_CF_GAMES`). Thiếu thì web lên nhưng không chơi online được.
- Lần đầu: `npx wrangler pages project create xom-game --production-branch main`. Sau đó mỗi lần: `npm run pages:deploy` (tự chạy `npm run build` rồi đưa thư mục `dist` lên).
- Tên `xom-game.pages.dev` phải khớp `ORIGIN` trong `worker/index.ts`; Cloudflare cấp tên khác thì sửa ở đó rồi deploy worker trước.
- Không có `public/_redirects`: Cloudflare báo luật `/* /index.html 200` là vòng lặp và bỏ qua. Pages tự mở `index.html` cho mọi đường dẫn, miễn là không có file `404.html`.
- Không cho nhớ lâu `/assets/*` như Vercel: file không còn thì Pages trả về `index.html`, trình duyệt sẽ nhớ nhầm.
- Gỡ: xoá dự án Pages, Vercel không bị ảnh hưởng.

## Phát triển

```bash
npm install
npm run dev          # http://localhost:5173 (chế độ chơi với bot)
cp .env.example .env.local   # điền Firebase để thử online
npm test             # kiểm thử luật: 576 ván ngẫu nhiên trên 96 tổ hợp luật + các ca đặc biệt
npm run e2e          # kiểm thử đầu-cuối bằng Chrome thật + Firebase emulator (cần Java 21+ và Google Chrome; tự tải firebase-tools)
npm run hex          # bàn 6 người: 2D, 3D, điện thoại và 5 người online (cùng yêu cầu như e2e)
```

`npm run e2e` chạy: (1) 1 người + 3 bot trên một máy tới khi có người thắng; (2) 3 trình duyệt (1 cái giả lập điện thoại) + 1 bot vào cùng phòng online, một người đóng tab giữa ván, kiểm tra hết giờ tự đi, giao ghế cho bot, mọi máy thấy cùng trạng thái cuối, chơi ván mới. Ảnh chụp lưu ở `e2e/shots/`.

## Từ điển của game Nối Từ
`public/tu-dien/noi-tu.txt` sinh từ danh sách từ của Hồ Ngọc Đức (GNU GPL) và các đợt thêm từ `scripts/tu-dien-dot-N.txt`; nguồn và giấy phép ghi ở `public/tu-dien/GIAY-PHEP.txt`.

Từ điển chỉ được nối thêm: ván đang chơi ghi từ đã dùng bằng số thứ tự, và trang mở từ trước chỉ đọc danh sách gốc. Muốn thêm từ thì tạo `scripts/tu-dien-dot-N.txt` cho đợt kế tiếp, tăng `DICT_VERSION` trong `src/games/noitu/dict.ts`, rồi chạy `scripts/gen_tudien.py` (cách chạy ghi ở đầu file). Mỗi ván ghi đợt từ điển lúc bắt đầu; phòng có người mở trang cũ tự dùng danh sách gốc.

## Cấu trúc
- `src/game/engine.ts` — luật chơi thuần (không phụ thuộc giao diện), dùng chung cho mọi máy.
- `src/game/board.ts` — toạ độ bàn 17×17: vòng ngoài 60 ô, ô sao cửa chuồng, bậc 1–6.
- `src/net/store.ts` — đồng bộ phòng qua Firebase (transaction để không ai đi trùng) hoặc chạy cục bộ.
- `src/Board.tsx`, `src/Pony.tsx`, `src/Dice.tsx`, `src/Confetti.tsx` — bàn cờ SVG, quân ngựa, xúc xắc 3D, pháo giấy.
