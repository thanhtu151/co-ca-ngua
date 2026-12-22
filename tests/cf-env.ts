// Giả lập @firebase/rules-unit-testing bằng máy chủ Cloudflare của mình, để cùng một bộ kiểm thử luật chạy cho cả hai nơi
import { applyWrites, RULES } from '../worker/core'
import { getAt, split, type Node } from '../src/net/tree'

let tree: Node = null
let n = 0
const denied = () => Promise.reject(new Error('PERMISSION_DENIED'))

function database(uid: string | null | undefined) {
  const write = (w: [string, unknown][]) => {
    const r = applyWrites(tree, w, uid, Date.now())
    if (!r) return denied()
    tree = r.tree
    return Promise.resolve()
  }
  const ref = (path = '') => ({
    set: (v: unknown) => write([[path, v]]),
    remove: () => write([[path, null]]),
    update: (u: Record<string, unknown>) => write(Object.entries(u).map(([k, v]) => [path + '/' + k, v])),
    push: (v: unknown) => {
      const p = `${path}/-K${++n}`
      return write([[p, v]]).then(() => ref(p))
    },
    once: () => (uid === undefined || RULES.canRead(tree, split(path), uid, Date.now()) ? Promise.resolve(getAt(tree, split(path))) : denied()),
    onDisconnect: () => ({ set: (v: unknown) => (applyWrites(tree, [[path, v]], uid, Date.now()) ? Promise.resolve() : denied()) }),
  })
  return { ref }
}

export const initializeTestEnvironment = async () => ({
  authenticatedContext: (uid: string) => ({ database: () => database(uid) }),
  unauthenticatedContext: () => ({ database: () => database(null) }),
  withSecurityRulesDisabled: async (f: (c: { database: () => ReturnType<typeof database> }) => Promise<unknown>) => void (await f({ database: () => database(undefined) })),
  cleanup: async () => {},
})
export const assertSucceeds = <T>(p: Promise<T>) => p
export const assertFails = (p: Promise<unknown>) =>
  p.then(
    () => {
      throw new Error('Đáng lẽ phải bị luật chặn')
    },
    (e) => e,
  )
