// localStorage có thể bị chặn (chế độ riêng tư, iframe) — không để app sập
const mem: Record<string, string> = {}
export function getItem(k: string): string | null {
  try {
    return localStorage.getItem(k)
  } catch {
    return mem[k] ?? null
  }
}
export function setItem(k: string, v: string) {
  try {
    localStorage.setItem(k, v)
  } catch {
    mem[k] = v
  }
}
