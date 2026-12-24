/** Kho số đếm: Redis của Upstash qua HTTP. Chưa nối kho thì mọi thứ coi như tắt, trò chơi không bị ảnh hưởng. */
const url = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const key = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
export const ready = () => !!(url() && key());

/** Gửi nhiều lệnh một lần, trả về danh sách kết quả. */
export async function redis(cmds) {
  if (!cmds.length) return [];
  const r = await fetch(url() + '/pipeline', { method: 'POST', headers: { authorization: 'Bearer ' + key() }, body: JSON.stringify(cmds), signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error('kho ' + r.status);
  return (await r.json()).map((x) => { if (x.error) throw new Error(x.error); return x.result; });
}
export const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
/** Ngày và giờ Việt Nam. */
export const vn = (t = Date.now()) => new Date(t + 7 * 3600e3).toISOString();
export const DAY = 864e5;
export const GAMES = ['hinh', 'lat', 'tucam', 'dien', 'imlang', 'noingay', 'dovui', 'ne', 'vongquay', 'aitrongnhom'];
