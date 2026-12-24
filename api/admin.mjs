import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { DAY, GAMES, json, ready, redis, vn } from './_kho.mjs';

const sha = (s) => createHash('sha256').update(String(s)).digest('hex');
/** Dấu vân của mã mở trang lần đầu; mã thật chỉ gửi cho chủ trang. Có mật khẩu rồi thì mã này hết tác dụng. */
const MA = process.env.MA_LAN_DAU_SHA || '4ecbc0ecc89f01bcd040f0d8811b5421b7ee97312c28d7a5cccf1d0cc5dbcc61';
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const bam = (mk, muoi) => scryptSync(mk, muoi, 32).toString('hex');

async function phien() {
  const t = randomBytes(24).toString('hex');
  await redis([['SET', 'phien:' + sha(t), 1, 'EX', 90 * 86400]]);
  return json({ ok: true, phien: t });
}

export async function POST(req) {
  if (!ready()) return json({ loi: 'chua-noi-kho' }, 503);
  let b;
  try { b = await req.json(); } catch { return json({ loi: 'sai' }, 400); }
  const mk = typeof b?.mk === 'string' ? b.mk : '';
  if (mk.length > 200) return json({ loi: 'sai' }, 400);
  try {
    if (b.viec === 'ra') { await redis([['DEL', 'phien:' + sha(b.phien)]]); return json({ ok: true }); }
    // Đoán mật khẩu quá 10 lần trong 10 phút thì khoá tạm, tính chung mọi máy để không phải lưu địa chỉ mạng.
    const [n] = await redis([['INCR', 'thu'], ['EXPIRE', 'thu', 600, 'NX']]);
    if (n > 10) return json({ loi: 'cho' }, 429);
    const [cu] = await redis([['GET', 'mk']]);
    if (b.viec === 'dat') {
      if (cu) return json({ loi: 'da-co' }, 409);
      if (!same(sha(b.ma ?? ''), MA)) return json({ loi: 'sai-ma' }, 403);
      if (mk.length < 8) return json({ loi: 'ngan' }, 400);
      const muoi = randomBytes(16).toString('hex');
      const [ok] = await redis([['SET', 'mk', `${muoi}:${bam(mk, muoi)}`, 'NX'], ['DEL', 'thu']]);
      return ok ? phien() : json({ loi: 'da-co' }, 409);
    }
    if (b.viec === 'vao') {
      if (!cu) return json({ loi: 'chua-dat' }, 409);
      const [muoi, dau] = cu.split(':');
      if (!same(bam(mk, muoi), dau)) return json({ loi: 'sai' }, 403);
      await redis([['DEL', 'thu']]);
      return phien();
    }
  } catch { return json({ loi: 'kho' }, 502); }
  return json({ loi: 'sai' }, 400);
}

const doi = (a) => { const o = {}; for (let i = 0; i < (a?.length ?? 0); i += 2) o[a[i]] = +a[i + 1]; return o; };

export async function GET(req) {
  if (!ready()) return json({ loi: 'chua-noi-kho' }, 503);
  const t = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  try {
    if (!t || !(await redis([['EXISTS', 'phien:' + sha(t)]]))[0]) return json({ loi: 'chua-vao' }, 401);
    const now = Date.now(), days = Array.from({ length: 30 }, (_, i) => vn(now - (29 - i) * DAY).slice(0, 10));
    const out = await redis([
      ['ZREMRANGEBYSCORE', 'dang', 0, now - 6 * 3600e3], ['ZCOUNT', 'dang', now - 10 * 60e3, '+inf'], ['PFCOUNT', 'may:tong'],
      ['ZCARD', 'nhom'], ['ZCOUNT', 'nhom', 2, '+inf'],
      ...days.flatMap((d) => [['HGETALL', 'ngay:' + d], ['PFCOUNT', 'may:' + d]]),
    ]);
    return json({
      luc: now, tro: GAMES, dang: out[1], may: out[2], nhom: out[3], quaylai: out[4],
      ngay: days.map((d, i) => ({ ngay: d, may: out[6 + 2 * i], ...doi(out[5 + 2 * i]) })),
    });
  } catch { return json({ loi: 'kho' }, 502); }
}
