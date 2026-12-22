// Chạy database.rules.json (luật Firebase) ngay trong máy chủ Cloudflare, để hai nơi dùng chung một bộ luật.
// Chỉ hỗ trợ phần cú pháp mà scripts/genrules.py sinh ra; gặp cú pháp lạ thì báo lỗi lúc khởi động.
import { getAt, split, type Node } from '../src/net/tree'

class Snap {
  root: Node
  path: string[]
  constructor(root: Node, path: string[]) {
    this.root = root
    this.path = path
  }
  get node() {
    return getAt(this.root, this.path)
  }
}

interface Ctx {
  auth: { uid: string } | null
  now: number
  root: Snap
  data: Snap
  newData: Snap
  vars: Record<string, string>
}
type Fn = (c: Ctx) => unknown

const TOKEN = /\s*(?:(\d+(?:\.\d+)?)|('(?:[^'\\]|\\.)*')|(\$?[A-Za-z_][A-Za-z0-9_]*)|(===|!==|==|!=|&&|\|\||>=|<=|[-+*/%()[\].,!<>]))/y
const isObj = (x: unknown): x is Record<string, Node> => !!x && typeof x === 'object'

function method(o: unknown, name: string, a: unknown[]): unknown {
  if (o instanceof Snap) {
    const n = o.node
    switch (name) {
      case 'val': return n
      case 'exists': return n !== null
      case 'isNumber': return typeof n === 'number'
      case 'isString': return typeof n === 'string'
      case 'isBoolean': return typeof n === 'boolean'
      case 'child': {
        if (typeof a[0] !== 'string') throw new Error('child cần chuỗi')
        return new Snap(o.root, [...o.path, ...split(a[0])])
      }
      case 'parent':
        if (!o.path.length) throw new Error('đã ở gốc')
        return new Snap(o.root, o.path.slice(0, -1))
      case 'hasChildren':
        return isObj(n) && (!a.length || (a[0] as string[]).every((k) => getAt(n, split(k)) !== null))
    }
  }
  if (typeof o === 'string' && name === 'matches') return (a[0] as RegExp).test(o)
  throw new Error('không gọi được ' + name)
}
const METHODS = ['val', 'exists', 'isNumber', 'isString', 'isBoolean', 'child', 'parent', 'hasChildren', 'matches']

function compile(src: string): Fn {
  let pos = 0
  let tok = ''
  let kind = 0
  const fail = (): never => {
    throw new Error(`Luật không đọc được ở ${pos}: ${src}`)
  }
  const next = () => {
    if (/^\s*$/.test(src.slice(pos))) return void ((tok = ''), (kind = 0))
    TOKEN.lastIndex = pos
    const m = TOKEN.exec(src)
    if (!m) return fail()
    pos = TOKEN.lastIndex
    kind = m[1] !== undefined ? 1 : m[2] !== undefined ? 2 : m[3] !== undefined ? 3 : 4
    tok = m[kind]
  }
  const eat = (t: string) => (kind === 4 && tok === t ? (next(), true) : false)
  const need = (t: string) => void (eat(t) || fail())

  const primary = (): Fn => {
    const t = tok
    if (kind === 1) return next(), () => Number(t)
    if (kind === 2) {
      const s = t.slice(1, -1).replace(/\\(.)/g, '$1')
      return next(), () => s
    }
    if (eat('(')) {
      const e = or()
      need(')')
      return e
    }
    if (eat('[')) {
      const items = [or()]
      while (eat(',')) items.push(or())
      need(']')
      return (c) => items.map((f) => f(c))
    }
    if (kind === 4 && tok === '/') {
      const m = /^((?:[^/\\]|\\.)+)\//.exec(src.slice(pos))
      if (!m) return fail()
      pos += m[0].length
      const re = new RegExp(m[1])
      return next(), () => re
    }
    if (kind !== 3) return fail()
    next()
    if (t === 'true' || t === 'false') return () => t === 'true'
    if (t === 'null') return () => null
    if (t.startsWith('$')) return (c) => c.vars[t]
    if (t === 'now' || t === 'auth' || t === 'root' || t === 'data' || t === 'newData') return (c) => c[t]
    return fail()
  }
  const postfix = (): Fn => {
    let e = primary()
    while (eat('.')) {
      const name = tok
      if (kind !== 3) return fail()
      next()
      const o = e
      if (!eat('(')) {
        if (name === 'uid')
          e = (c) => {
            const a = o(c) as Ctx['auth']
            if (!a) throw new Error('chưa đăng nhập')
            return a.uid
          }
        else if (name === 'length')
          e = (c) => {
            const s = o(c)
            if (typeof s !== 'string') throw new Error('length cần chuỗi')
            return s.length
          }
        else return fail()
        continue
      }
      if (!METHODS.includes(name)) return fail()
      const args: Fn[] = []
      if (!eat(')')) {
        do args.push(or())
        while (eat(','))
        need(')')
      }
      e = (c) => method(o(c), name, args.map((f) => f(c)))
    }
    return e
  }
  const unary = (): Fn => {
    if (eat('!')) {
      const e = unary()
      return (c) => !bool(e(c))
    }
    if (eat('-')) {
      const e = unary()
      return (c) => -num(e(c))
    }
    return postfix()
  }
  const num = (x: unknown) => {
    if (typeof x !== 'number') throw new Error('cần số')
    return x
  }
  const bool = (x: unknown) => {
    if (typeof x !== 'boolean') throw new Error('cần đúng/sai')
    return x
  }
  const chain = (sub: () => Fn, ops: Record<string, (a: unknown, b: unknown) => unknown>) => (): Fn => {
    let l = sub()
    while (kind === 4 && Object.hasOwn(ops, tok)) {
      const op = ops[tok]
      next()
      const a = l
      const b = sub()
      l = (c) => op(a(c), b(c))
    }
    return l
  }
  const mul = chain(unary, { '*': (a, b) => num(a) * num(b), '/': (a, b) => num(a) / num(b), '%': (a, b) => num(a) % num(b) })
  const add = chain(mul, {
    '+': (a, b) => {
      const text = (x: unknown) => typeof x === 'string' || typeof x === 'number'
      if ((typeof a === 'string' && text(b)) || (typeof b === 'string' && text(a))) return String(a) + String(b)
      return num(a) + num(b)
    },
    '-': (a, b) => num(a) - num(b),
  })
  const order = (f: (a: number, b: number) => boolean) => (a: unknown, b: unknown) => typeof a === 'number' && typeof b === 'number' && f(a, b)
  const cmp = chain(add, { '<': order((a, b) => a < b), '>': order((a, b) => a > b), '<=': order((a, b) => a <= b), '>=': order((a, b) => a >= b) })
  const eq = chain(cmp, { '===': (a, b) => a === b, '!==': (a, b) => a !== b, '==': (a, b) => a === b, '!=': (a, b) => a !== b })
  const and = (): Fn => {
    let l = eq()
    while (eat('&&')) {
      const a = l
      const b = eq()
      l = (c) => bool(a(c)) && bool(b(c))
    }
    return l
  }
  const or = (): Fn => {
    let l = and()
    while (eat('||')) {
      const a = l
      const b = and()
      l = (c) => bool(a(c)) || bool(b(c))
    }
    return l
  }
  next()
  const e = or()
  if (tok) fail()
  return e
}

interface Rule {
  read?: Fn
  write?: Fn
  validate?: Fn
  kids: Map<string, Rule>
  wild?: { name: string; rule: Rule }
}

function build(src: Record<string, unknown>): Rule {
  const r: Rule = { kids: new Map() }
  const expr = (v: unknown): Fn => (typeof v === 'boolean' ? () => v : compile(String(v)))
  for (const [k, v] of Object.entries(src)) {
    if (k === '.read') r.read = expr(v)
    else if (k === '.write') r.write = expr(v)
    else if (k === '.validate') r.validate = expr(v)
    else if (k.startsWith('.')) throw new Error('Luật chưa hỗ trợ: ' + k)
    else if (k.startsWith('$')) r.wild = { name: k, rule: build(v as Record<string, unknown>) }
    else r.kids.set(k, build(v as Record<string, unknown>))
  }
  return r
}

function ok(f: Fn, c: Ctx): boolean {
  try {
    return f(c) === true
  } catch {
    return false
  }
}

function down(r: Rule | undefined, key: string, vars: Record<string, string>): [Rule | undefined, Record<string, string>] {
  const k = r?.kids.get(key)
  if (k) return [k, vars]
  if (r?.wild) return [r.wild.rule, { ...vars, [r.wild.name]: key }]
  return [undefined, vars]
}

export class Rules {
  private top: Rule
  constructor(json: { rules: Record<string, unknown> }) {
    this.top = build(json.rules)
  }

  canRead(tree: Node, path: string[], uid: string | null, now: number): boolean {
    const root = new Snap(tree, [])
    let r: Rule | undefined = this.top
    let vars: Record<string, string> = {}
    for (let i = 0; ; i++) {
      const data = new Snap(tree, path.slice(0, i))
      if (r?.read && ok(r.read, { auth: uid ? { uid } : null, now, root, data, newData: data, vars })) return true
      if (i === path.length || !r) return false
      ;[r, vars] = down(r, path[i], vars)
    }
  }

  /** `before`, `after`: cả cây trước và sau khi ghi (ghi nhiều nơi cùng lúc thì `after` có đủ) */
  canWrite(before: Node, after: Node, path: string[], uid: string | null, now: number): boolean {
    const root = new Snap(before, [])
    const ctx = (p: string[], vars: Record<string, string>): Ctx => ({
      auth: uid ? { uid } : null, now, root, data: new Snap(before, p), newData: new Snap(after, p), vars,
    })
    const validAt = (r: Rule, c: Ctx) => !r.validate || c.newData.node === null || ok(r.validate, c)
    let r: Rule | undefined = this.top
    let vars: Record<string, string> = {}
    let allowed = false
    for (let i = 0; r; i++) {
      const c = ctx(path.slice(0, i), vars)
      if (!allowed && r.write) allowed = ok(r.write, c)
      if (i === path.length) break
      if (!validAt(r, c)) return false
      ;[r, vars] = down(r, path[i], vars)
    }
    if (!allowed) return false
    const deep = (rule: Rule, p: string[], v: Record<string, string>): boolean => {
      const c = ctx(p, v)
      const n = c.newData.node
      if (n === null) return true
      if (!validAt(rule, c)) return false
      if (!isObj(n)) return true
      return Object.keys(n).every((k) => {
        const [kid, kv] = down(rule, k, v)
        return !kid || deep(kid, [...p, k], kv)
      })
    }
    return !r || deep(r, path, vars)
  }
}
