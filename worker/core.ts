// Phần lõi của một phòng: cây dữ liệu và việc kiểm luật trước khi ghi. Không phụ thuộc Cloudflare nên kiểm thử chạy thẳng được.
import { clean, setAt, split, type Node } from '../src/net/tree'
import { Rules } from './rules'
import rulesJson from '../database.rules.json'

export const RULES = new Rules(rulesJson as { rules: Record<string, unknown> })

export type Write = [path: string, value: unknown]
export type Change = [path: string[], value: Node]

/** Trả về cây mới và các thay đổi, hoặc null nếu luật không cho. uid = undefined: máy chủ tự ghi, bỏ qua luật. */
export function applyWrites(tree: Node, writes: Write[], uid: string | null | undefined, now: number): { tree: Node; changes: Change[] } | null {
  let after = tree
  const changes: Change[] = []
  try {
    for (const [p, v] of writes) {
      const path = split(p)
      if (path.length > 24) return null
      const value = clean(v, now)
      after = setAt(after, path, value)
      changes.push([path, value])
    }
  } catch {
    return null
  }
  if (uid !== undefined && !changes.every(([path]) => RULES.canWrite(tree, after, path, uid, now))) return null
  return { tree: after, changes }
}
