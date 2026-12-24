import { DAY, GAMES, json, ready, redis, vn } from './_kho.mjs';

/**
 * Nhận số đếm ẩn danh từ trang. Không lưu tên, địa chỉ mạng hay nội dung người chơi gõ vào.
 * mo: mở trang · choi: vào một trò · xong: chơi tới màn kết quả · phut: số phút đã chơi · buoi: máy này chơi đủ 5 phút trong ngày
 */
const SRC = ['threads', 'facebook', 'zalo', 'tiktok', 'google', 'khac', 'thang'];
const int = (n, max) => (Number.isInteger(n) && n > 0 ? Math.min(n, max) : 0);

export async function POST(req) {
  if (!ready()) return json({ ok: false }, 503);
  let b;
  try { const t = await req.text(); if (t.length > 6000) return json({ ok: false }, 413); b = JSON.parse(t); } catch { return json({ ok: false }, 400); }
  if (!/^[a-z0-9]{12,24}$/.test(b?.may ?? '') || !Array.isArray(b.viec)) return json({ ok: false }, 400);
  const now = Date.now(), cmds = [], buoi = [];
  for (const e of b.viec.slice(0, 60)) {
    if (!e || typeof e !== 'object') continue;
    // Chơi lúc mất mạng thì số đếm gửi muộn; nhận lại đúng ngày trong vòng 7 ngày.
    const luc = vn(Math.min(now, Math.max(now - 7 * DAY, Number(e.luc) || now)));
    const ngay = luc.slice(0, 10), d = 'ngay:' + ngay, tro = GAMES.includes(e.tro) ? e.tro : null;
    const cong = (f, n = 1) => cmds.push(['HINCRBY', d, f, n]);
    if (e.loai === 'mo') {
      cong('mo'); cong('tu:' + (SRC.includes(e.tu) ? e.tu : 'khac')); cong(e.rong ? 'lon' : 'nho');
      cmds.push(['PFADD', 'may:' + ngay, b.may], ['PFADD', 'may:tong', b.may]);
    } else if (e.loai === 'choi' && tro) { cong('choi'); cong('choi:' + tro); cong('gio:' + luc.slice(11, 13)); }
    else if (e.loai === 'xong' && tro) cong('xong:' + tro);
    else if (e.loai === 'phut' && tro) { const n = int(e.n, 60); if (n) { cong('phut', n); cong('phut:' + tro, n); } }
    else if (e.loai === 'buoi') buoi.push(ngay);
  }
  if (!cmds.length && !buoi.length) return json({ ok: false }, 400);
  cmds.push(['ZADD', 'dang', now, b.may]);
  try {
    // Mỗi máy mỗi ngày chỉ tính một buổi, kể cả khi trang gửi lặp.
    const days = [...new Set(buoi)];
    const out = await redis([...cmds, ...days.map((n) => ['SADD', 'buoi:' + n, b.may])]);
    const moi = days.filter((_, i) => out[cmds.length + i] === 1);
    await redis(moi.flatMap((n) => [['HINCRBY', 'ngay:' + n, 'buoi', 1], ['ZINCRBY', 'nhom', 1, b.may]]));
  } catch { return json({ ok: false }, 502); }
  return json({ ok: true });
}
