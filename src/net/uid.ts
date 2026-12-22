/** Mã người chơi trên Cloudflare = dấu vân tay của khoá bí mật lưu trong trình duyệt. Máy chủ tính lại nên không giả danh được. */
export async function uidOf(key: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('xom-game:' + key)))
  return 'c' + btoa(String.fromCharCode(...h.slice(0, 20))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
}
