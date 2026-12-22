var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// worker/room.ts
import { DurableObject } from "cloudflare:workers";

// src/net/tree.ts
var split = /* @__PURE__ */ __name((path) => path.split("/").filter(Boolean), "split");
var isObj = /* @__PURE__ */ __name((x) => !!x && typeof x === "object", "isObj");
function clean(v, now) {
  if (v === null || v === void 0) return null;
  if (typeof v !== "object") {
    if (typeof v === "number" && !Number.isFinite(v)) throw new Error("s\u1ED1 kh\xF4ng h\u1EE3p l\u1EC7");
    return v;
  }
  const sv = v[".sv"];
  if (sv !== void 0) return now;
  const out = /* @__PURE__ */ Object.create(null);
  let any = false;
  for (const [k, x] of Object.entries(v)) {
    if (/[.#$[\]/]/.test(k) || !k || k.length > 200) throw new Error("kho\xE1 kh\xF4ng h\u1EE3p l\u1EC7");
    const c = clean(x, now);
    if (c === null) continue;
    out[k] = c;
    any = true;
  }
  return any ? out : null;
}
__name(clean, "clean");
function getAt(root, path) {
  let n = root;
  for (const k of path) {
    if (!isObj(n)) return null;
    n = n[k] ?? null;
  }
  return n;
}
__name(getAt, "getAt");
function setAt(root, path, v, i = 0) {
  if (i === path.length) return v;
  const base = isObj(root) ? root : null;
  const child = setAt(base?.[path[i]] ?? null, path, v, i + 1);
  if (child === (base?.[path[i]] ?? null)) return root;
  const out = Object.assign(/* @__PURE__ */ Object.create(null), base);
  if (child === null) delete out[path[i]];
  else out[path[i]] = child;
  for (const _ in out) return out;
  return null;
}
__name(setAt, "setAt");
function same(a, b) {
  if (a === b) return true;
  if (!isObj(a) || !isObj(b)) return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => k in b && same(a[k], b[k]));
}
__name(same, "same");
var INT = /^(0|[1-9][0-9]{0,8})$/;
function sortedKeys(n) {
  if (!isObj(n)) return [];
  return Object.keys(n).sort((a, b) => {
    const x = INT.test(a), y = INT.test(b);
    if (x && y) return Number(a) - Number(b);
    return x !== y ? x ? -1 : 1 : a < b ? -1 : a > b ? 1 : 0;
  });
}
__name(sortedKeys, "sortedKeys");
function toValue(n) {
  if (!isObj(n)) return n;
  const keys = sortedKeys(n);
  if (keys.every((k) => INT.test(k)) && Number(keys[keys.length - 1]) < 2 * keys.length) {
    const arr = [];
    for (const k of keys) arr[Number(k)] = toValue(n[k]);
    return arr;
  }
  return Object.fromEntries(keys.map((k) => [k, toValue(n[k])]));
}
__name(toValue, "toValue");
var overlaps = /* @__PURE__ */ __name((a, b) => {
  for (let i = Math.min(a.length, b.length) - 1; i >= 0; i--) if (a[i] !== b[i]) return false;
  return true;
}, "overlaps");

// src/net/uid.ts
async function uidOf(key) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("xom-game:" + key)));
  return "c" + btoa(String.fromCharCode(...h.slice(0, 20))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}
__name(uidOf, "uidOf");

// worker/rules.ts
var Snap = class {
  static {
    __name(this, "Snap");
  }
  root;
  path;
  constructor(root, path) {
    this.root = root;
    this.path = path;
  }
  get node() {
    return getAt(this.root, this.path);
  }
};
var TOKEN = /\s*(?:(\d+(?:\.\d+)?)|('(?:[^'\\]|\\.)*')|(\$?[A-Za-z_][A-Za-z0-9_]*)|(===|!==|==|!=|&&|\|\||>=|<=|[-+*/()[\].,!<>]))/y;
var isObj2 = /* @__PURE__ */ __name((x) => !!x && typeof x === "object", "isObj");
function method(o, name, a) {
  if (o instanceof Snap) {
    const n = o.node;
    switch (name) {
      case "val":
        return n;
      case "exists":
        return n !== null;
      case "isNumber":
        return typeof n === "number";
      case "isString":
        return typeof n === "string";
      case "isBoolean":
        return typeof n === "boolean";
      case "child": {
        if (typeof a[0] !== "string") throw new Error("child c\u1EA7n chu\u1ED7i");
        return new Snap(o.root, [...o.path, ...split(a[0])]);
      }
      case "parent":
        if (!o.path.length) throw new Error("\u0111\xE3 \u1EDF g\u1ED1c");
        return new Snap(o.root, o.path.slice(0, -1));
      case "hasChildren":
        return isObj2(n) && (!a.length || a[0].every((k) => getAt(n, split(k)) !== null));
    }
  }
  if (typeof o === "string" && name === "matches") return a[0].test(o);
  throw new Error("kh\xF4ng g\u1ECDi \u0111\u01B0\u1EE3c " + name);
}
__name(method, "method");
var METHODS = ["val", "exists", "isNumber", "isString", "isBoolean", "child", "parent", "hasChildren", "matches"];
function compile(src) {
  let pos = 0;
  let tok = "";
  let kind = 0;
  const fail = /* @__PURE__ */ __name(() => {
    throw new Error(`Lu\u1EADt kh\xF4ng \u0111\u1ECDc \u0111\u01B0\u1EE3c \u1EDF ${pos}: ${src}`);
  }, "fail");
  const next = /* @__PURE__ */ __name(() => {
    if (/^\s*$/.test(src.slice(pos))) return void (tok = "", kind = 0);
    TOKEN.lastIndex = pos;
    const m = TOKEN.exec(src);
    if (!m) return fail();
    pos = TOKEN.lastIndex;
    kind = m[1] !== void 0 ? 1 : m[2] !== void 0 ? 2 : m[3] !== void 0 ? 3 : 4;
    tok = m[kind];
  }, "next");
  const eat = /* @__PURE__ */ __name((t) => kind === 4 && tok === t ? (next(), true) : false, "eat");
  const need = /* @__PURE__ */ __name((t) => void (eat(t) || fail()), "need");
  const primary = /* @__PURE__ */ __name(() => {
    const t = tok;
    if (kind === 1) return next(), () => Number(t);
    if (kind === 2) {
      const s = t.slice(1, -1).replace(/\\(.)/g, "$1");
      return next(), () => s;
    }
    if (eat("(")) {
      const e2 = or();
      need(")");
      return e2;
    }
    if (eat("[")) {
      const items = [or()];
      while (eat(",")) items.push(or());
      need("]");
      return (c) => items.map((f) => f(c));
    }
    if (kind === 4 && tok === "/") {
      const m = /^((?:[^/\\]|\\.)+)\//.exec(src.slice(pos));
      if (!m) return fail();
      pos += m[0].length;
      const re = new RegExp(m[1]);
      return next(), () => re;
    }
    if (kind !== 3) return fail();
    next();
    if (t === "true" || t === "false") return () => t === "true";
    if (t === "null") return () => null;
    if (t.startsWith("$")) return (c) => c.vars[t];
    if (t === "now" || t === "auth" || t === "root" || t === "data" || t === "newData") return (c) => c[t];
    return fail();
  }, "primary");
  const postfix = /* @__PURE__ */ __name(() => {
    let e2 = primary();
    while (eat(".")) {
      const name = tok;
      if (kind !== 3) return fail();
      next();
      const o = e2;
      if (!eat("(")) {
        if (name === "uid")
          e2 = /* @__PURE__ */ __name((c) => {
            const a = o(c);
            if (!a) throw new Error("ch\u01B0a \u0111\u0103ng nh\u1EADp");
            return a.uid;
          }, "e");
        else if (name === "length")
          e2 = /* @__PURE__ */ __name((c) => {
            const s = o(c);
            if (typeof s !== "string") throw new Error("length c\u1EA7n chu\u1ED7i");
            return s.length;
          }, "e");
        else return fail();
        continue;
      }
      if (!METHODS.includes(name)) return fail();
      const args = [];
      if (!eat(")")) {
        do
          args.push(or());
        while (eat(","));
        need(")");
      }
      e2 = /* @__PURE__ */ __name((c) => method(o(c), name, args.map((f) => f(c))), "e");
    }
    return e2;
  }, "postfix");
  const unary = /* @__PURE__ */ __name(() => {
    if (eat("!")) {
      const e2 = unary();
      return (c) => !bool(e2(c));
    }
    if (eat("-")) {
      const e2 = unary();
      return (c) => -num(e2(c));
    }
    return postfix();
  }, "unary");
  const num = /* @__PURE__ */ __name((x) => {
    if (typeof x !== "number") throw new Error("c\u1EA7n s\u1ED1");
    return x;
  }, "num");
  const bool = /* @__PURE__ */ __name((x) => {
    if (typeof x !== "boolean") throw new Error("c\u1EA7n \u0111\xFAng/sai");
    return x;
  }, "bool");
  const chain = /* @__PURE__ */ __name((sub, ops) => () => {
    let l = sub();
    while (kind === 4 && Object.hasOwn(ops, tok)) {
      const op = ops[tok];
      next();
      const a = l;
      const b = sub();
      l = /* @__PURE__ */ __name((c) => op(a(c), b(c)), "l");
    }
    return l;
  }, "chain");
  const mul = chain(unary, { "*": /* @__PURE__ */ __name((a, b) => num(a) * num(b), "*"), "/": /* @__PURE__ */ __name((a, b) => num(a) / num(b), "/") });
  const add = chain(mul, {
    "+": /* @__PURE__ */ __name((a, b) => {
      const text = /* @__PURE__ */ __name((x) => typeof x === "string" || typeof x === "number", "text");
      if (typeof a === "string" && text(b) || typeof b === "string" && text(a)) return String(a) + String(b);
      return num(a) + num(b);
    }, "+"),
    "-": /* @__PURE__ */ __name((a, b) => num(a) - num(b), "-")
  });
  const order = /* @__PURE__ */ __name((f) => (a, b) => typeof a === "number" && typeof b === "number" && f(a, b), "order");
  const cmp = chain(add, { "<": order((a, b) => a < b), ">": order((a, b) => a > b), "<=": order((a, b) => a <= b), ">=": order((a, b) => a >= b) });
  const eq = chain(cmp, { "===": /* @__PURE__ */ __name((a, b) => a === b, "==="), "!==": /* @__PURE__ */ __name((a, b) => a !== b, "!=="), "==": /* @__PURE__ */ __name((a, b) => a === b, "=="), "!=": /* @__PURE__ */ __name((a, b) => a !== b, "!=") });
  const and = /* @__PURE__ */ __name(() => {
    let l = eq();
    while (eat("&&")) {
      const a = l;
      const b = eq();
      l = /* @__PURE__ */ __name((c) => bool(a(c)) && bool(b(c)), "l");
    }
    return l;
  }, "and");
  const or = /* @__PURE__ */ __name(() => {
    let l = and();
    while (eat("||")) {
      const a = l;
      const b = and();
      l = /* @__PURE__ */ __name((c) => bool(a(c)) || bool(b(c)), "l");
    }
    return l;
  }, "or");
  next();
  const e = or();
  if (tok) fail();
  return e;
}
__name(compile, "compile");
function build(src) {
  const r = { kids: /* @__PURE__ */ new Map() };
  const expr = /* @__PURE__ */ __name((v) => typeof v === "boolean" ? () => v : compile(String(v)), "expr");
  for (const [k, v] of Object.entries(src)) {
    if (k === ".read") r.read = expr(v);
    else if (k === ".write") r.write = expr(v);
    else if (k === ".validate") r.validate = expr(v);
    else if (k.startsWith(".")) throw new Error("Lu\u1EADt ch\u01B0a h\u1ED7 tr\u1EE3: " + k);
    else if (k.startsWith("$")) r.wild = { name: k, rule: build(v) };
    else r.kids.set(k, build(v));
  }
  return r;
}
__name(build, "build");
function ok(f, c) {
  try {
    return f(c) === true;
  } catch {
    return false;
  }
}
__name(ok, "ok");
function down(r, key, vars) {
  const k = r?.kids.get(key);
  if (k) return [k, vars];
  if (r?.wild) return [r.wild.rule, { ...vars, [r.wild.name]: key }];
  return [void 0, vars];
}
__name(down, "down");
var Rules = class {
  static {
    __name(this, "Rules");
  }
  top;
  constructor(json) {
    this.top = build(json.rules);
  }
  canRead(tree, path, uid, now) {
    const root = new Snap(tree, []);
    let r = this.top;
    let vars = {};
    for (let i = 0; ; i++) {
      const data = new Snap(tree, path.slice(0, i));
      if (r?.read && ok(r.read, { auth: uid ? { uid } : null, now, root, data, newData: data, vars })) return true;
      if (i === path.length || !r) return false;
      [r, vars] = down(r, path[i], vars);
    }
  }
  /** `before`, `after`: cả cây trước và sau khi ghi (ghi nhiều nơi cùng lúc thì `after` có đủ) */
  canWrite(before, after, path, uid, now) {
    const root = new Snap(before, []);
    const ctx = /* @__PURE__ */ __name((p, vars2) => ({
      auth: uid ? { uid } : null,
      now,
      root,
      data: new Snap(before, p),
      newData: new Snap(after, p),
      vars: vars2
    }), "ctx");
    const validAt = /* @__PURE__ */ __name((r2, c) => !r2.validate || c.newData.node === null || ok(r2.validate, c), "validAt");
    let r = this.top;
    let vars = {};
    let allowed = false;
    for (let i = 0; r; i++) {
      const c = ctx(path.slice(0, i), vars);
      if (!allowed && r.write) allowed = ok(r.write, c);
      if (i === path.length) break;
      if (!validAt(r, c)) return false;
      [r, vars] = down(r, path[i], vars);
    }
    if (!allowed) return false;
    const deep = /* @__PURE__ */ __name((rule, p, v) => {
      const c = ctx(p, v);
      const n = c.newData.node;
      if (n === null) return true;
      if (!validAt(rule, c)) return false;
      if (!isObj2(n)) return true;
      return Object.keys(n).every((k) => {
        const [kid, kv] = down(rule, k, v);
        return !kid || deep(kid, [...p, k], kv);
      });
    }, "deep");
    return !r || deep(r, path, vars);
  }
};

// database.rules.json
var database_rules_default = {
  rules: {
    ".read": false,
    ".write": false,
    adminKey: {
      ".read": false,
      ".write": false
    },
    admins: {
      $uid: {
        ".write": "auth != null && $uid === auth.uid && (!newData.exists() || (root.child('adminKey').isString() && root.child('adminKey').val().length >= 10 && newData.val() === root.child('adminKey').val()))"
      }
    },
    rooms: {
      $code: {
        ".read": "auth != null",
        ".write": "auth != null && newData.exists() && ((!data.exists() && newData.child('hostId').val() === auth.uid && newData.child('status').val() === 'lobby' && root.child('limits/' + auth.uid).val() > now - 15000) || (data.exists() && ((data.child('hostId').val() === auth.uid || data.child('seats/0/id').val() === auth.uid || data.child('seats/1/id').val() === auth.uid || data.child('seats/2/id').val() === auth.uid || data.child('seats/3/id').val() === auth.uid || data.child('seats/4/id').val() === auth.uid || data.child('seats/5/id').val() === auth.uid) || (data.child('status').val() === 'lobby' && newData.child('status').val() === 'lobby' && newData.child('hostId').val() === data.child('hostId').val() && (newData.child('seats/0/id').val() === auth.uid || newData.child('seats/1/id').val() === auth.uid || newData.child('seats/2/id').val() === auth.uid || newData.child('seats/3/id').val() === auth.uid || newData.child('seats/4/id').val() === auth.uid || newData.child('seats/5/id').val() === auth.uid) && (newData.child('seats/0/id').val() === data.child('seats/0/id').val() || (newData.child('seats/0/id').val() === auth.uid && (data.child('seats/0/id').val() === null || (data.child('seats/0/bot').val() !== true && data.child('seats/0/id').val() !== data.child('hostId').val() && !root.child('presence/' + $code + '/' + data.child('seats/0/id').val()).exists())))) && (newData.child('seats/1/id').val() === data.child('seats/1/id').val() || (newData.child('seats/1/id').val() === auth.uid && (data.child('seats/1/id').val() === null || (data.child('seats/1/bot').val() !== true && data.child('seats/1/id').val() !== data.child('hostId').val() && !root.child('presence/' + $code + '/' + data.child('seats/1/id').val()).exists())))) && (newData.child('seats/2/id').val() === data.child('seats/2/id').val() || (newData.child('seats/2/id').val() === auth.uid && (data.child('seats/2/id').val() === null || (data.child('seats/2/bot').val() !== true && data.child('seats/2/id').val() !== data.child('hostId').val() && !root.child('presence/' + $code + '/' + data.child('seats/2/id').val()).exists())))) && (newData.child('seats/3/id').val() === data.child('seats/3/id').val() || (newData.child('seats/3/id').val() === auth.uid && (data.child('seats/3/id').val() === null || (data.child('seats/3/bot').val() !== true && data.child('seats/3/id').val() !== data.child('hostId').val() && !root.child('presence/' + $code + '/' + data.child('seats/3/id').val()).exists())))) && (newData.child('seats/4/id').val() === data.child('seats/4/id').val() || (newData.child('seats/4/id').val() === auth.uid && (data.child('seats/4/id').val() === null || (data.child('seats/4/bot').val() !== true && data.child('seats/4/id').val() !== data.child('hostId').val() && !root.child('presence/' + $code + '/' + data.child('seats/4/id').val()).exists())))) && (newData.child('seats/5/id').val() === data.child('seats/5/id').val() || (newData.child('seats/5/id').val() === auth.uid && (data.child('seats/5/id').val() === null || (data.child('seats/5/bot').val() !== true && data.child('seats/5/id').val() !== data.child('hostId').val() && !root.child('presence/' + $code + '/' + data.child('seats/5/id').val()).exists()))))))) || (data.exists() && newData.child('hostId').val() === auth.uid && newData.child('status').val() === 'lobby' && newData.child('resetAt').val() === now && (!data.child('resetAt').exists() || data.child('resetAt').val() < now - 600000) && ((root.child('seen/' + $code).exists() && root.child('seen/' + $code).val() < now - 600000) || (!root.child('seen/' + $code).exists() && data.child('createdAt').val() < now - 600000)) && (data.child('hostId').val() === null || data.child('hostId').val() === auth.uid || !root.child('presence/' + $code + '/' + data.child('hostId').val()).exists()) && (data.child('seats/0/id').val() === null || data.child('seats/0/id').val() === auth.uid || !root.child('presence/' + $code + '/' + data.child('seats/0/id').val()).exists()) && (data.child('seats/1/id').val() === null || data.child('seats/1/id').val() === auth.uid || !root.child('presence/' + $code + '/' + data.child('seats/1/id').val()).exists()) && (data.child('seats/2/id').val() === null || data.child('seats/2/id').val() === auth.uid || !root.child('presence/' + $code + '/' + data.child('seats/2/id').val()).exists()) && (data.child('seats/3/id').val() === null || data.child('seats/3/id').val() === auth.uid || !root.child('presence/' + $code + '/' + data.child('seats/3/id').val()).exists()) && (data.child('seats/4/id').val() === null || data.child('seats/4/id').val() === auth.uid || !root.child('presence/' + $code + '/' + data.child('seats/4/id').val()).exists()) && (data.child('seats/5/id').val() === null || data.child('seats/5/id').val() === auth.uid || !root.child('presence/' + $code + '/' + data.child('seats/5/id').val()).exists())))",
        ".validate": "$code.matches(/^[A-Z0-9]{4,8}$/) && newData.hasChildren(['code', 'hostId', 'status', 'seats', 'settings']) && newData.child('code').val() === $code",
        code: {
          ".validate": "newData.isString()"
        },
        hostId: {
          ".validate": "newData.isString() && newData.val().length <= 64"
        },
        createdAt: {
          ".validate": "newData.isNumber()"
        },
        resetAt: {
          ".validate": "newData.isNumber()"
        },
        status: {
          ".validate": "newData.isString() && newData.val().matches(/^(lobby|playing|over)$/)"
        },
        settings: {
          $k: {
            ".validate": "$k.length <= 24 && (newData.isBoolean() || (newData.isNumber() && newData.val() >= 0 && newData.val() <= 600))"
          }
        },
        seats: {
          $k: {
            ".validate": "$k.matches(/^[0-5]$/) && (newData.val() === false || newData.hasChildren(['id', 'name']))",
            id: {
              ".validate": "newData.isString() && newData.val().length <= 64"
            },
            name: {
              ".validate": "newData.isString() && newData.val().length <= 40"
            },
            bot: {
              ".validate": "newData.isBoolean()"
            },
            $o: {
              ".validate": false
            }
          }
        },
        game: {
          ".validate": "newData.hasChildren(['horses', 'turn', 'phase', 'seq'])",
          horses: {
            $s: {
              ".validate": "$s.matches(/^[0-5]$/)",
              $h: {
                ".validate": "$h.matches(/^[0-3]$/) && newData.isNumber() && newData.val() >= -1 && newData.val() <= 120"
              }
            }
          },
          turn: {
            ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 5"
          },
          phase: {
            ".validate": "newData.isString() && newData.val().matches(/^(roll|move|over)$/)"
          },
          rem: {
            $k: {
              ".validate": "$k.matches(/^[0-9]{1,1}$/) && newData.isNumber() && newData.val() >= 1 && newData.val() <= 12"
            }
          },
          bonus: {
            ".validate": "newData.isBoolean()"
          },
          hands: {
            $s: {
              ".validate": "$s.matches(/^[0-5]$/)",
              $k: {
                ".validate": "$k.matches(/^[0-9]{1,1}$/) && newData.isString() && newData.val().matches(/^(shield|boost|reroll|swap)$/)"
              }
            }
          },
          shields: {
            $k: {
              ".validate": "$k.matches(/^[0-5]$/) && newData.isBoolean()"
            }
          },
          kicks: {
            $k: {
              ".validate": "$k.matches(/^[0-5]$/) && newData.isNumber()"
            }
          },
          winner: {
            ".validate": "newData.isNumber() && newData.val() >= -1 && newData.val() <= 5"
          },
          seq: {
            ".validate": "newData.isNumber()"
          },
          turnStartedAt: {
            ".validate": "newData.isNumber()"
          },
          log: {
            $k: {
              ".validate": "$k.matches(/^[0-9]{1,2}$/) && newData.isString() && newData.val().length <= 300"
            }
          },
          lastCard: {
            seat: {
              ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 5"
            },
            card: {
              ".validate": "newData.isString() && newData.val().length <= 10"
            },
            horse: {
              ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 3"
            },
            seq: {
              ".validate": "newData.isNumber()"
            },
            $o: {
              ".validate": false
            }
          },
          lastRoll: {
            seat: {
              ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 5"
            },
            value: {
              ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 12"
            },
            value2: {
              ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 12"
            },
            seq: {
              ".validate": "newData.isNumber()"
            },
            $o: {
              ".validate": false
            }
          },
          lastMove: {
            seat: {
              ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 5"
            },
            horse: {
              ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 3"
            },
            from: {
              ".validate": "newData.isNumber()"
            },
            to: {
              ".validate": "newData.isNumber()"
            },
            seq: {
              ".validate": "newData.isNumber()"
            },
            kicked: {
              seat: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 5"
              },
              horse: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 3"
              },
              from: {
                ".validate": "newData.isNumber()"
              },
              $o: {
                ".validate": false
              }
            },
            $o: {
              ".validate": false
            }
          },
          $o: {
            ".validate": false
          }
        },
        $o: {
          ".validate": false
        }
      }
    },
    presence: {
      ".read": "auth != null && root.child('adminKey').isString() && root.child('adminKey').val().length >= 10 && root.child('admins/' + auth.uid).val() === root.child('adminKey').val()",
      $code: {
        ".read": "auth != null",
        $pid: {
          ".write": "auth != null && $pid === auth.uid",
          ".validate": "!newData.exists() || newData.isNumber()"
        }
      }
    },
    seen: {
      $code: {
        ".read": "auth != null",
        ".write": "auth != null && newData.exists() && (root.child('rooms/' + $code).child('hostId').val() === auth.uid || root.child('rooms/' + $code).child('seats/0/id').val() === auth.uid || root.child('rooms/' + $code).child('seats/1/id').val() === auth.uid || root.child('rooms/' + $code).child('seats/2/id').val() === auth.uid || root.child('rooms/' + $code).child('seats/3/id').val() === auth.uid || root.child('rooms/' + $code).child('seats/4/id').val() === auth.uid || root.child('rooms/' + $code).child('seats/5/id').val() === auth.uid)",
        ".validate": "newData.val() === now"
      }
    },
    gseen: {
      $code: {
        ".read": "auth != null",
        ".write": "auth != null && newData.exists() && (root.child('grooms/' + $code).child('hostId').val() === auth.uid || root.child('grooms/' + $code).child('seats/0/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/1/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/2/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/3/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/4/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/5/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/6/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/7/id').val() === auth.uid)",
        ".validate": "newData.val() === now"
      }
    },
    fx: {
      $code: {
        ".read": "auth != null",
        ".write": "auth != null && newData.exists() && root.child('rooms/' + $code).exists()",
        ".validate": "newData.hasChildren(['e', 'by', 't', 'id'])",
        e: {
          ".validate": "newData.isString() && newData.val().length <= 8"
        },
        by: {
          ".validate": "newData.isString() && newData.val().length <= 40"
        },
        t: {
          ".validate": "newData.isNumber()"
        },
        id: {
          ".validate": "newData.isString() && newData.val().length <= 16"
        },
        $o: {
          ".validate": false
        }
      }
    },
    chat: {
      $code: {
        ".read": "auth != null",
        $id: {
          ".write": "auth != null && !data.exists() && newData.exists() && (root.child('rooms/' + $code).child('hostId').val() === auth.uid || root.child('rooms/' + $code).child('seats/0/id').val() === auth.uid || root.child('rooms/' + $code).child('seats/1/id').val() === auth.uid || root.child('rooms/' + $code).child('seats/2/id').val() === auth.uid || root.child('rooms/' + $code).child('seats/3/id').val() === auth.uid || root.child('rooms/' + $code).child('seats/4/id').val() === auth.uid || root.child('rooms/' + $code).child('seats/5/id').val() === auth.uid)",
          ".validate": "$id.length <= 24 && newData.hasChildren(['uid', 'by', 'text', 't']) && newData.child('t').val() === now && newData.parent().parent().parent().child('chatlimit/' + auth.uid).val() === now",
          uid: {
            ".validate": "newData.val() === auth.uid"
          },
          by: {
            ".validate": "newData.isString() && newData.val().length <= 40"
          },
          text: {
            ".validate": "newData.isString() && newData.val().length >= 1 && newData.val().length <= 200"
          },
          t: {
            ".validate": "newData.isNumber()"
          },
          $o: {
            ".validate": false
          }
        }
      }
    },
    grooms: {
      $code: {
        ".read": "auth != null",
        ".write": "auth != null && newData.exists() && ((!data.exists() && newData.child('hostId').val() === auth.uid && newData.child('status').val() === 'lobby' && root.child('limits/' + auth.uid).val() > now - 15000) || (data.exists() && ((data.child('hostId').val() === auth.uid || data.child('seats/0/id').val() === auth.uid || data.child('seats/1/id').val() === auth.uid || data.child('seats/2/id').val() === auth.uid || data.child('seats/3/id').val() === auth.uid || data.child('seats/4/id').val() === auth.uid || data.child('seats/5/id').val() === auth.uid || data.child('seats/6/id').val() === auth.uid || data.child('seats/7/id').val() === auth.uid) || (data.child('status').val() === 'lobby' && newData.child('status').val() === 'lobby' && newData.child('hostId').val() === data.child('hostId').val() && newData.child('kind').val() === data.child('kind').val() && (newData.child('seats/0/id').val() === auth.uid || newData.child('seats/1/id').val() === auth.uid || newData.child('seats/2/id').val() === auth.uid || newData.child('seats/3/id').val() === auth.uid || newData.child('seats/4/id').val() === auth.uid || newData.child('seats/5/id').val() === auth.uid || newData.child('seats/6/id').val() === auth.uid || newData.child('seats/7/id').val() === auth.uid) && (newData.child('seats/0/id').val() === data.child('seats/0/id').val() || (newData.child('seats/0/id').val() === auth.uid && (data.child('seats/0/id').val() === null || (data.child('seats/0/bot').val() !== true && data.child('seats/0/id').val() !== data.child('hostId').val() && !root.child('gpresence/' + $code + '/' + data.child('seats/0/id').val()).exists())))) && (newData.child('seats/1/id').val() === data.child('seats/1/id').val() || (newData.child('seats/1/id').val() === auth.uid && (data.child('seats/1/id').val() === null || (data.child('seats/1/bot').val() !== true && data.child('seats/1/id').val() !== data.child('hostId').val() && !root.child('gpresence/' + $code + '/' + data.child('seats/1/id').val()).exists())))) && (newData.child('seats/2/id').val() === data.child('seats/2/id').val() || (newData.child('seats/2/id').val() === auth.uid && (data.child('seats/2/id').val() === null || (data.child('seats/2/bot').val() !== true && data.child('seats/2/id').val() !== data.child('hostId').val() && !root.child('gpresence/' + $code + '/' + data.child('seats/2/id').val()).exists())))) && (newData.child('seats/3/id').val() === data.child('seats/3/id').val() || (newData.child('seats/3/id').val() === auth.uid && (data.child('seats/3/id').val() === null || (data.child('seats/3/bot').val() !== true && data.child('seats/3/id').val() !== data.child('hostId').val() && !root.child('gpresence/' + $code + '/' + data.child('seats/3/id').val()).exists())))) && (newData.child('seats/4/id').val() === data.child('seats/4/id').val() || (newData.child('seats/4/id').val() === auth.uid && (data.child('seats/4/id').val() === null || (data.child('seats/4/bot').val() !== true && data.child('seats/4/id').val() !== data.child('hostId').val() && !root.child('gpresence/' + $code + '/' + data.child('seats/4/id').val()).exists())))) && (newData.child('seats/5/id').val() === data.child('seats/5/id').val() || (newData.child('seats/5/id').val() === auth.uid && (data.child('seats/5/id').val() === null || (data.child('seats/5/bot').val() !== true && data.child('seats/5/id').val() !== data.child('hostId').val() && !root.child('gpresence/' + $code + '/' + data.child('seats/5/id').val()).exists())))) && (newData.child('seats/6/id').val() === data.child('seats/6/id').val() || (newData.child('seats/6/id').val() === auth.uid && (data.child('seats/6/id').val() === null || (data.child('seats/6/bot').val() !== true && data.child('seats/6/id').val() !== data.child('hostId').val() && !root.child('gpresence/' + $code + '/' + data.child('seats/6/id').val()).exists())))) && (newData.child('seats/7/id').val() === data.child('seats/7/id').val() || (newData.child('seats/7/id').val() === auth.uid && (data.child('seats/7/id').val() === null || (data.child('seats/7/bot').val() !== true && data.child('seats/7/id').val() !== data.child('hostId').val() && !root.child('gpresence/' + $code + '/' + data.child('seats/7/id').val()).exists()))))))) || (data.exists() && newData.child('hostId').val() === auth.uid && newData.child('status').val() === 'lobby' && newData.child('resetAt').val() === now && (!data.child('resetAt').exists() || data.child('resetAt').val() < now - 600000) && ((root.child('gseen/' + $code).exists() && root.child('gseen/' + $code).val() < now - 600000) || (!root.child('gseen/' + $code).exists() && data.child('createdAt').val() < now - 600000)) && (data.child('hostId').val() === null || data.child('hostId').val() === auth.uid || !root.child('gpresence/' + $code + '/' + data.child('hostId').val()).exists()) && (data.child('seats/0/id').val() === null || data.child('seats/0/id').val() === auth.uid || !root.child('gpresence/' + $code + '/' + data.child('seats/0/id').val()).exists()) && (data.child('seats/1/id').val() === null || data.child('seats/1/id').val() === auth.uid || !root.child('gpresence/' + $code + '/' + data.child('seats/1/id').val()).exists()) && (data.child('seats/2/id').val() === null || data.child('seats/2/id').val() === auth.uid || !root.child('gpresence/' + $code + '/' + data.child('seats/2/id').val()).exists()) && (data.child('seats/3/id').val() === null || data.child('seats/3/id').val() === auth.uid || !root.child('gpresence/' + $code + '/' + data.child('seats/3/id').val()).exists()) && (data.child('seats/4/id').val() === null || data.child('seats/4/id').val() === auth.uid || !root.child('gpresence/' + $code + '/' + data.child('seats/4/id').val()).exists()) && (data.child('seats/5/id').val() === null || data.child('seats/5/id').val() === auth.uid || !root.child('gpresence/' + $code + '/' + data.child('seats/5/id').val()).exists()) && (data.child('seats/6/id').val() === null || data.child('seats/6/id').val() === auth.uid || !root.child('gpresence/' + $code + '/' + data.child('seats/6/id').val()).exists()) && (data.child('seats/7/id').val() === null || data.child('seats/7/id').val() === auth.uid || !root.child('gpresence/' + $code + '/' + data.child('seats/7/id').val()).exists())))",
        ".validate": "$code.matches(/^[A-Z0-9]{4,8}$/) && newData.hasChildren(['code', 'kind', 'hostId', 'status', 'seats', 'opts']) && newData.child('code').val() === $code && (!data.exists() || newData.child('kind').val() === data.child('kind').val())",
        code: {
          ".validate": "newData.isString()"
        },
        kind: {
          ".validate": "newData.isString() && newData.val().matches(/^(oanquan|homot|vedoan|baucua|masoi|keoco|doannhac|noitu|giandiep|datbom|tatlon|baobo)$/)"
        },
        hostId: {
          ".validate": "newData.isString() && newData.val().length <= 64"
        },
        createdAt: {
          ".validate": "newData.isNumber()"
        },
        resetAt: {
          ".validate": "newData.isNumber()"
        },
        status: {
          ".validate": "newData.isString() && newData.val().matches(/^(lobby|playing|over)$/)"
        },
        opts: {
          $k: {
            ".validate": "$k.length <= 24 && (newData.isBoolean() || newData.isNumber() || (newData.isString() && newData.val().length <= 40))"
          }
        },
        seats: {
          $k: {
            ".validate": "$k.matches(/^[0-7]$/) && (newData.val() === false || newData.hasChildren(['id', 'name']))",
            id: {
              ".validate": "newData.isString() && newData.val().length <= 64"
            },
            name: {
              ".validate": "newData.isString() && newData.val().length <= 40"
            },
            bot: {
              ".validate": "newData.isBoolean()"
            },
            $o: {
              ".validate": false
            }
          }
        },
        g: {
          ".validate": "newData.hasChildren()"
        },
        $o: {
          ".validate": false
        }
      }
    },
    gpresence: {
      ".read": "auth != null && root.child('adminKey').isString() && root.child('adminKey').val().length >= 10 && root.child('admins/' + auth.uid).val() === root.child('adminKey').val()",
      $code: {
        ".read": "auth != null",
        $pid: {
          ".write": "auth != null && $pid === auth.uid",
          ".validate": "!newData.exists() || newData.isNumber()"
        }
      }
    },
    gchat: {
      $code: {
        ".read": "auth != null",
        $id: {
          ".write": "auth != null && !data.exists() && newData.exists() && (root.child('grooms/' + $code).child('hostId').val() === auth.uid || root.child('grooms/' + $code).child('seats/0/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/1/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/2/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/3/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/4/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/5/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/6/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/7/id').val() === auth.uid)",
          ".validate": "$id.length <= 24 && newData.hasChildren(['uid', 'by', 'text', 't']) && newData.child('t').val() === now && newData.parent().parent().parent().child('chatlimit/' + auth.uid).val() === now",
          uid: {
            ".validate": "newData.val() === auth.uid"
          },
          by: {
            ".validate": "newData.isString() && newData.val().length <= 40"
          },
          text: {
            ".validate": "newData.isString() && newData.val().length >= 1 && newData.val().length <= 200"
          },
          t: {
            ".validate": "newData.isNumber()"
          },
          $o: {
            ".validate": false
          }
        }
      }
    },
    gstrokes: {
      $code: {
        ".read": "auth != null",
        ".write": "auth != null && !newData.exists() && (root.child('grooms/' + $code).child('hostId').val() === auth.uid || root.child('grooms/' + $code).child('seats/0/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/1/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/2/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/3/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/4/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/5/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/6/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/7/id').val() === auth.uid)",
        $k: {
          ".write": "auth != null && (root.child('grooms/' + $code).child('hostId').val() === auth.uid || root.child('grooms/' + $code).child('seats/0/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/1/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/2/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/3/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/4/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/5/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/6/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/7/id').val() === auth.uid)",
          ".validate": "$k.length <= 24 && newData.hasChildren(['id', 'seat', 'color', 'size', 'tool', 'pts', 'k'])",
          id: {
            ".validate": "newData.isString() && newData.val().length <= 48"
          },
          k: {
            ".validate": "newData.isString() && newData.val().length <= 16"
          },
          seat: {
            ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 7"
          },
          color: {
            ".validate": "newData.isString() && newData.val().length <= 16"
          },
          size: {
            ".validate": "newData.isNumber() && newData.val() >= 1 && newData.val() <= 120"
          },
          tool: {
            ".validate": "newData.isString() && newData.val().matches(/^(pen|eraser|fill)$/)"
          },
          pts: {
            $i: {
              ".validate": "$i.matches(/^[0-9]{1,3}$/) && newData.isNumber() && newData.val() >= 0 && newData.val() <= 1000"
            }
          },
          $o: {
            ".validate": false
          }
        }
      }
    },
    gpull: {
      $code: {
        ".read": "auth != null",
        $seat: {
          ".write": "auth != null && newData.exists() && root.child('grooms/' + $code + '/seats/' + $seat + '/id').val() === auth.uid",
          ".validate": "$seat.matches(/^[0-7]$/) && newData.hasChildren(['k', 'w', 'f']) && newData.child('k').val() === root.child('grooms/' + $code + '/g/t0').val() && (data.child('k').val() !== newData.child('k').val() || newData.child('w').val() >= data.child('w').val())",
          k: {
            ".validate": "newData.isNumber()"
          },
          w: {
            ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= (now - newData.parent().child('k').val()) / 1000 * 1.5 + 1"
          },
          f: {
            ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 1.5"
          },
          $o: {
            ".validate": false
          }
        }
      }
    },
    gsack: {
      $code: {
        ".read": "auth != null",
        $seat: {
          ".write": "auth != null && newData.exists() && (root.child('grooms/' + $code + '/seats/' + $seat + '/id').val() === auth.uid || (root.child('grooms/' + $code + '/seats/' + $seat + '/id').val() !== null && !root.child('gpresence/' + $code + '/' + root.child('grooms/' + $code + '/seats/' + $seat + '/id').val()).exists() && (root.child('grooms/' + $code).child('hostId').val() === auth.uid || root.child('grooms/' + $code).child('seats/0/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/1/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/2/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/3/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/4/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/5/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/6/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/7/id').val() === auth.uid)))",
          ".validate": "$seat.matches(/^[0-7]$/) && newData.hasChildren(['k', 'n', 't', 'x', 'd', 'o', 'c', 'i']) && newData.child('k').val() === root.child('grooms/' + $code + '/g/t0').val() && root.child('grooms/' + $code + '/g/phase').val() === 'race' && (data.child('k').val() !== newData.child('k').val() || newData.child('n').val() >= data.child('n').val()) && newData.child('x').val() + newData.child('d').val() <= newData.child('t').val() / 1000 * 3.3 + 6",
          k: {
            ".validate": "newData.isNumber()"
          },
          n: {
            ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 400"
          },
          t: {
            ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= now - root.child('grooms/' + $code + '/g/t0').val() + 2000"
          },
          x: {
            ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 64"
          },
          d: {
            ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 3.2"
          },
          o: {
            ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 4"
          },
          c: {
            ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 5"
          },
          i: {
            ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 9"
          },
          p: {
            $i: {
              ".validate": "$i.matches(/^[0-3]$/) && newData.hasChildren(['o', 'x', 't'])",
              o: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 7"
              },
              x: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 60"
              },
              t: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= now - root.child('grooms/' + $code + '/g/t0').val() + 2000"
              },
              $o: {
                ".validate": false
              }
            }
          },
          $o: {
            ".validate": false
          }
        }
      }
    },
    gnotes: {
      $code: {
        ".read": "auth != null",
        ".write": "auth != null && !newData.exists() && (root.child('grooms/' + $code).child('hostId').val() === auth.uid || root.child('grooms/' + $code).child('seats/0/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/1/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/2/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/3/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/4/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/5/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/6/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/7/id').val() === auth.uid)",
        $k: {
          ".write": "auth != null && !data.exists() && newData.exists() && ((root.child('grooms/' + $code + '/g/performer').val() === 0 && root.child('grooms/' + $code + '/seats/0/id').val() === auth.uid) || (root.child('grooms/' + $code + '/g/performer').val() === 1 && root.child('grooms/' + $code + '/seats/1/id').val() === auth.uid) || (root.child('grooms/' + $code + '/g/performer').val() === 2 && root.child('grooms/' + $code + '/seats/2/id').val() === auth.uid) || (root.child('grooms/' + $code + '/g/performer').val() === 3 && root.child('grooms/' + $code + '/seats/3/id').val() === auth.uid) || (root.child('grooms/' + $code + '/g/performer').val() === 4 && root.child('grooms/' + $code + '/seats/4/id').val() === auth.uid) || (root.child('grooms/' + $code + '/g/performer').val() === 5 && root.child('grooms/' + $code + '/seats/5/id').val() === auth.uid) || (root.child('grooms/' + $code + '/g/performer').val() === 6 && root.child('grooms/' + $code + '/seats/6/id').val() === auth.uid) || (root.child('grooms/' + $code + '/g/performer').val() === 7 && root.child('grooms/' + $code + '/seats/7/id').val() === auth.uid))",
          ".validate": "$k.length <= 24 && newData.hasChildren(['k', 'seat', 'v', 'n', 't']) && root.child('grooms/' + $code + '/g/phase').val() === 'play' && newData.child('k').val() === root.child('grooms/' + $code + '/g/t0').val() && newData.child('seat').val() === root.child('grooms/' + $code + '/g/performer').val()",
          k: {
            ".validate": "newData.isNumber()"
          },
          seat: {
            ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 7"
          },
          v: {
            ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 9"
          },
          n: {
            $i: {
              ".validate": "$i.matches(/^[0-9]{1,2}$/) && newData.isNumber() && newData.val() >= 36 && newData.val() <= 100"
            }
          },
          t: {
            $i: {
              ".validate": "$i.matches(/^[0-9]{1,2}$/) && newData.isNumber() && newData.val() >= 0 && newData.val() <= 100000"
            }
          },
          $o: {
            ".validate": false
          }
        }
      }
    },
    gbomb: {
      $code: {
        ".read": "auth != null",
        $rid: {
          ".write": "auth != null && !newData.exists() && (root.child('grooms/' + $code).child('hostId').val() === auth.uid || root.child('grooms/' + $code).child('seats/0/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/1/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/2/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/3/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/4/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/5/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/6/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/7/id').val() === auth.uid)",
          ".validate": "$rid.length <= 16",
          m: {
            $seat: {
              ".write": "auth != null && newData.exists() && root.child('grooms/' + $code + '/g/rid').val() === $rid && (root.child('grooms/' + $code + '/seats/' + $seat + '/id').val() === auth.uid || (root.child('grooms/' + $code + '/seats/' + $seat + '/id').val() !== null && !root.child('gpresence/' + $code + '/' + root.child('grooms/' + $code + '/seats/' + $seat + '/id').val()).exists() && (root.child('grooms/' + $code).child('hostId').val() === auth.uid || root.child('grooms/' + $code).child('seats/0/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/1/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/2/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/3/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/4/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/5/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/6/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/7/id').val() === auth.uid)))",
              ".validate": "$seat.matches(/^[0-3]$/) && newData.hasChildren(['x', 'y', 'd', 'q', 'n', 'v', 't'])",
              x: {
                ".validate": "newData.isNumber() && newData.val() >= -1 && newData.val() <= 13"
              },
              y: {
                ".validate": "newData.isNumber() && newData.val() >= -1 && newData.val() <= 11"
              },
              d: {
                ".validate": "newData.isNumber() && newData.val() >= -1 && newData.val() <= 3"
              },
              q: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 1"
              },
              n: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 1"
              },
              v: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 9"
              },
              t: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= now - root.child('grooms/' + $code + '/g/t0').val() + 2000"
              },
              $o: {
                ".validate": false
              }
            }
          },
          e: {
            $id: {
              ".write": "auth != null && !data.exists() && newData.exists() && root.child('grooms/' + $code + '/g/rid').val() === $rid && (root.child('grooms/' + $code + '/seats/' + newData.child('s').val() + '/id').val() === auth.uid || (root.child('grooms/' + $code + '/seats/' + newData.child('s').val() + '/id').val() !== null && !root.child('gpresence/' + $code + '/' + root.child('grooms/' + $code + '/seats/' + newData.child('s').val() + '/id').val()).exists() && (root.child('grooms/' + $code).child('hostId').val() === auth.uid || root.child('grooms/' + $code).child('seats/0/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/1/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/2/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/3/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/4/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/5/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/6/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/7/id').val() === auth.uid)))",
              ".validate": "$id.length <= 24 && newData.hasChildren(['s', 't', 'y', 'c'])",
              s: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 3"
              },
              t: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= now - root.child('grooms/' + $code + '/g/t0').val() + 2000"
              },
              y: {
                ".validate": "newData.isString() && newData.val().matches(/^[bkphd]$/)"
              },
              c: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 142"
              },
              r: {
                ".validate": "newData.isNumber() && newData.val() >= 1 && newData.val() <= 7"
              },
              g: {
                ".validate": "newData.isNumber() && newData.val() >= 1 && newData.val() <= 1"
              },
              b: {
                ".validate": "newData.isString() && newData.val().length <= 24"
              },
              to: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 142"
              },
              by: {
                ".validate": "newData.isNumber() && newData.val() >= -1 && newData.val() <= 3"
              },
              $o: {
                ".validate": false
              }
            }
          },
          $o: {
            ".validate": false
          }
        }
      }
    },
    glon: {
      $code: {
        ".read": "auth != null",
        $rid: {
          ".write": "auth != null && !newData.exists() && (root.child('grooms/' + $code).child('hostId').val() === auth.uid || root.child('grooms/' + $code).child('seats/0/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/1/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/2/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/3/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/4/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/5/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/6/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/7/id').val() === auth.uid)",
          ".validate": "$rid.length <= 16",
          m: {
            $seat: {
              ".write": "auth != null && newData.exists() && root.child('grooms/' + $code + '/g/rid').val() === $rid && (root.child('grooms/' + $code + '/seats/' + $seat + '/id').val() === auth.uid || (root.child('grooms/' + $code + '/seats/' + $seat + '/id').val() !== null && !root.child('gpresence/' + $code + '/' + root.child('grooms/' + $code + '/seats/' + $seat + '/id').val()).exists() && (root.child('grooms/' + $code).child('hostId').val() === auth.uid || root.child('grooms/' + $code).child('seats/0/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/1/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/2/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/3/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/4/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/5/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/6/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/7/id').val() === auth.uid)))",
              ".validate": "$seat.matches(/^[0-5]$/) && newData.hasChildren(['x', 'y', 'a', 'v', 't', 'k', 'c'])",
              x: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 13"
              },
              y: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 11"
              },
              a: {
                ".validate": "newData.isNumber() && newData.val() >= -1 && newData.val() <= 31"
              },
              v: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 12"
              },
              k: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 999"
              },
              c: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 1"
              },
              t: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= now - root.child('grooms/' + $code + '/g/t0').val() + 2000"
              },
              $o: {
                ".validate": false
              }
            }
          },
          e: {
            $id: {
              ".write": "auth != null && !data.exists() && newData.exists() && root.child('grooms/' + $code + '/g/rid').val() === $rid && (root.child('grooms/' + $code + '/seats/' + newData.child('s').val() + '/id').val() === auth.uid || (root.child('grooms/' + $code + '/seats/' + newData.child('s').val() + '/id').val() !== null && !root.child('gpresence/' + $code + '/' + root.child('grooms/' + $code + '/seats/' + newData.child('s').val() + '/id').val()).exists() && (root.child('grooms/' + $code).child('hostId').val() === auth.uid || root.child('grooms/' + $code).child('seats/0/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/1/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/2/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/3/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/4/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/5/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/6/id').val() === auth.uid || root.child('grooms/' + $code).child('seats/7/id').val() === auth.uid)))",
              ".validate": "$id.length <= 24 && newData.hasChildren(['s', 't', 'k', 'e'])",
              s: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 5"
              },
              t: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= now - root.child('grooms/' + $code + '/g/t0').val() + 2000"
              },
              k: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 999"
              },
              e: {
                ".validate": "newData.isString() && newData.val().matches(/^[qnsmldkb]$/)"
              },
              i: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 1"
              },
              x: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 13"
              },
              y: {
                ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 11"
              },
              u: {
                ".validate": "newData.isNumber() && newData.val() >= -12 && newData.val() <= 25"
              },
              v: {
                ".validate": "newData.isNumber() && newData.val() >= -12 && newData.val() <= 25"
              },
              $o: {
                ".validate": false
              }
            }
          },
          $o: {
            ".validate": false
          }
        }
      }
    },
    chatlimit: {
      $uid: {
        ".write": "auth != null && $uid === auth.uid",
        ".validate": "newData.val() === now && (!data.exists() || now - data.val() > 700)"
      }
    },
    limits: {
      $uid: {
        ".write": "auth != null && $uid === auth.uid",
        ".validate": "newData.val() === now && (!data.exists() || now - data.val() > 8000)"
      }
    }
  }
};

// worker/core.ts
var RULES = new Rules(database_rules_default);
function applyWrites(tree, writes, uid, now) {
  let after = tree;
  const changes = [];
  try {
    for (const [p, v] of writes) {
      const path = split(p);
      if (path.length > 24) return null;
      const value = clean(v, now);
      after = setAt(after, path, value);
      changes.push([path, value]);
    }
  } catch {
    return null;
  }
  if (uid !== void 0 && !changes.every(([path]) => RULES.canWrite(tree, after, path, uid, now))) return null;
  return { tree: after, changes };
}
__name(applyWrites, "applyWrites");

// worker/room.ts
var FLUSH_MS = 4e3;
var DEAD_MS = 1e5;
var SWEEP_MS = 1e4;
var EXPIRE_MS = 7 * 864e5;
var MAX_MSG = 2e5;
var KEEP = { chat: 200, gchat: 200, gstrokes: 3e3, gnotes: 600 };
function fingerprint(s) {
  let a = 2166136261, b = 461845907;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = Math.imul(b ^ c, 2246822507) ^ b >>> 13;
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length.toString(36);
}
__name(fingerprint, "fingerprint");
var Room = class extends DurableObject {
  static {
    __name(this, "Room");
  }
  tree = null;
  /** dấu vân tay của nội dung phòng, để biết máy gửi có đang sửa trên bản mới nhất không */
  prints = /* @__PURE__ */ new Map();
  dirty = /* @__PURE__ */ new Set();
  flushed = 0;
  swept = 0;
  told = "";
  code = "";
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("p", "q"));
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID");
    for (const r of ctx.storage.sql.exec("SELECT k, v FROM kv")) {
      if (r.k === ".code") this.code = r.v;
      else if (r.k === ".told") this.told = r.v;
      else this.tree = setAt(this.tree, [r.k], JSON.parse(r.v));
    }
  }
  async fetch(req) {
    if (req.headers.get("Upgrade") !== "websocket") return new Response("websocket", { status: 426 });
    const code = new URL(req.url).pathname.split("/").pop();
    if (!this.code) {
      this.code = code;
      this.ctx.storage.sql.exec("INSERT OR REPLACE INTO kv VALUES ('.code', ?)", code);
    }
    if (this.ctx.getWebSockets().length >= 60) return new Response("full", { status: 503 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    this.save(server, { uid: null, ip: req.headers.get("cf-connecting-ip") || "", at: Date.now(), subs: [], bye: {} });
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > MAX_MSG) return ws.close(1009, "too big");
    const s = this.session(ws);
    if (!s) return;
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return ws.close(1003, "bad message");
    }
    if (m.t === "hi") {
      if (typeof m.key !== "string" || m.key.length < 20 || m.key.length > 100) return ws.close(1008, "bad key");
      const uid = await uidOf(m.key);
      this.save(ws, { ...s, uid });
      this.send(ws, { t: "hi", now: Date.now() });
    } else if (!s.uid) return ws.close(1008, "say hi first");
    else await this.handle(ws, s, s.uid, m);
    this.after();
  }
  async handle(ws, s, uid, m) {
    if (m.t === "f") return;
    const nack = /* @__PURE__ */ __name(() => this.send(ws, { t: "no", i: m.i }), "nack");
    const now = Date.now();
    if (m.t === "w") {
      if (!Array.isArray(m.w) || m.w.length > 200 || !m.w.every((x) => Array.isArray(x) && this.mine(x[0]))) return nack();
      if (m.w.some(([p]) => p.startsWith("limits/")) && !await this.registry().allowCreate(uid, s.ip)) return nack();
      if (!this.write(m.w, uid, now)) return nack();
      return this.send(ws, { t: "ok", i: m.i });
    }
    if (typeof m.p !== "string" || !this.mine(m.p)) return nack();
    if (m.t === "off") return this.save(ws, { ...s, subs: s.subs.filter((p) => p !== m.p) });
    if (m.t === "on" || m.t === "get") {
      if (!RULES.canRead(this.tree, split(m.p), uid, now)) return nack();
      if (m.t === "on" && !s.subs.includes(m.p)) {
        if (s.subs.length >= 60) return nack();
        this.save(ws, { ...s, subs: [...s.subs, m.p] });
      }
      return this.send(ws, { t: "val", i: m.i, p: m.p, v: getAt(this.tree, split(m.p)), r: m.p.startsWith("rooms/") || m.p.startsWith("grooms/") ? this.rev(m.p) : "" });
    }
    if (m.t === "tx") {
      if (m.p !== "rooms/" + this.code && m.p !== "grooms/" + this.code) return nack();
      if (m.r !== this.rev(m.p)) return this.send(ws, { t: "val", i: m.i, p: m.p, v: getAt(this.tree, split(m.p)), r: this.rev(m.p) });
      if (!this.write([[m.p, m.v]], uid, now)) return nack();
      return this.send(ws, { t: "ok", i: m.i });
    }
    const bye = { ...s.bye };
    if (m.x) delete bye[m.p];
    else if (Object.keys(bye).length < 10 && JSON.stringify(m.v ?? null).length < 500) bye[m.p] = m.v ?? null;
    else return nack();
    this.save(ws, { ...s, bye });
    this.send(ws, { t: "ok", i: m.i });
  }
  webSocketClose(ws) {
    this.gone(ws);
    this.after();
  }
  webSocketError(ws) {
    this.gone(ws);
    this.after();
  }
  gone(ws) {
    const s = this.session(ws);
    ws.serializeAttachment(null);
    try {
      ws.close(1e3, "bye");
    } catch {
    }
    if (!s?.uid) return;
    for (const [p, v] of Object.entries(s.bye)) this.write([[p, v]], s.uid, Date.now());
  }
  /** Đường dẫn phải thuộc phòng này: <nhánh>/<mã phòng>/…, hoặc mốc riêng của người chơi */
  mine(p) {
    if (typeof p !== "string" || p.length > 300) return false;
    const [branch, id] = split(p);
    return branch === "limits" || branch === "chatlimit" ? !!id : id === this.code;
  }
  rev(p) {
    const node = getAt(this.tree, split(p));
    const old = this.prints.get(p);
    if (old && old.node === node) return old.print;
    const print = fingerprint(JSON.stringify(node));
    this.prints.set(p, { node, print });
    return print;
  }
  write(w, uid, now) {
    const r = applyWrites(this.tree, w, uid, now);
    if (!r) return false;
    const old = this.tree;
    this.tree = r.tree;
    const changed = r.changes.filter(([p, v]) => !same(getAt(old, p), v));
    for (const [p] of changed) this.dirty.add(p[0]);
    this.tell(changed);
    return true;
  }
  tell(changes) {
    if (!changes.length) return;
    const packets = /* @__PURE__ */ new Map();
    for (const ws of this.ctx.getWebSockets()) {
      const s = this.session(ws);
      if (!s?.subs.length) continue;
      const subs = s.subs.map(split);
      const list = changes.flatMap(
        ([p, v]) => subs.some((q) => q.length <= p.length && overlaps(p, q)) ? [[p.join("/"), v]] : subs.filter((q) => overlaps(p, q)).map((q) => [q.join("/"), getAt(this.tree, q)])
      );
      if (!list.length) continue;
      const key = list.map((x) => x[0]).join();
      let text = packets.get(key);
      if (!text) {
        const room = ["rooms/", "grooms/"].map((b) => b + this.code).find((p) => list.some((x) => String(x[0]).startsWith(p)));
        packets.set(key, text = JSON.stringify({ t: "ch", c: list, ...room ? { p: room, r: this.rev(room) } : {} }));
      }
      this.raw(ws, text);
    }
  }
  /** Sau mỗi tin: dọn kết nối chết, ghi ổ nếu tới giờ, báo sổ chung nếu số người đổi */
  after() {
    const now = Date.now();
    if (now - this.swept > SWEEP_MS) {
      this.swept = now;
      for (const ws of this.ctx.getWebSockets()) {
        const seen = Math.max(this.session(ws)?.at || 0, this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() || 0);
        if (now - seen > DEAD_MS) this.gone(ws);
      }
      this.dropGhosts(now);
    }
    this.report();
    const empty = !this.live().length;
    if (empty || now - this.flushed > FLUSH_MS) this.flush(now);
    if (empty) void this.ctx.storage.setAlarm(now + EXPIRE_MS);
  }
  live() {
    return this.ctx.getWebSockets().filter((ws) => this.session(ws)?.uid);
  }
  /** Máy chủ vừa khởi động lại thì có người đứt kết nối mà không kịp báo */
  dropGhosts(now) {
    const here = new Set(this.live().map((ws) => this.session(ws).uid));
    for (const [pres, seen] of [["presence", "seen"], ["gpresence", "gseen"]]) {
      const people = getAt(this.tree, [pres, this.code]);
      if (!people || typeof people !== "object") continue;
      const ghosts = Object.keys(people).filter((id) => !here.has(id));
      if (ghosts.length) this.write([[`${seen}/${this.code}`, now], ...ghosts.map((id) => [`${pres}/${this.code}/${id}`, null])], void 0, now);
    }
  }
  flush(now) {
    if (!this.dirty.size) return;
    for (const k of this.dirty) {
      if (k in KEEP) this.trim(k);
      const v = getAt(this.tree, [k]);
      if (v === null) this.ctx.storage.sql.exec("DELETE FROM kv WHERE k = ?", k);
      else this.ctx.storage.sql.exec("INSERT OR REPLACE INTO kv VALUES (?, ?)", k, JSON.stringify(v));
    }
    this.dirty.clear();
    this.flushed = now;
  }
  trim(branch) {
    const items = getAt(this.tree, [branch, this.code]);
    if (!items || typeof items !== "object") return;
    const keys = Object.keys(items);
    if (keys.length <= KEEP[branch] * 1.2) return;
    const old = keys.sort().slice(0, keys.length - KEEP[branch]);
    this.write(old.map((k) => [`${branch}/${this.code}/${k}`, null]), void 0, Date.now());
  }
  /** Báo cho trang quản trị: ai đang ở phòng này. Chỉ báo khi có thay đổi. */
  report() {
    const g = getAt(this.tree, ["grooms", this.code]);
    const c = getAt(this.tree, ["rooms", this.code]);
    const room = g || c;
    const people = getAt(this.tree, [g ? "gpresence" : "presence", this.code]);
    const info = room && people ? { kind: g ? String(g.kind) : "cangua", status: String(room.status), seats: room.seats, people } : null;
    const text = info ? JSON.stringify(info) : "";
    if (text === this.told) return;
    this.told = text;
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO kv VALUES ('.told', ?)", text);
    this.ctx.waitUntil(this.registry().report(this.code, text).catch(() => void (this.told = "?")));
  }
  registry() {
    return this.env.REGISTRY.get(this.env.REGISTRY.idFromName("all"), { locationHint: "apac" });
  }
  async alarm() {
    if (this.ctx.getWebSockets().length) return;
    this.tree = null;
    this.dirty.clear();
    this.told = this.code = "";
    this.ctx.storage.sql.exec("DELETE FROM kv");
  }
  session(ws) {
    return ws.deserializeAttachment();
  }
  save(ws, s) {
    ws.serializeAttachment(s);
  }
  send(ws, x) {
    this.raw(ws, JSON.stringify(x));
  }
  raw(ws, text) {
    try {
      ws.send(text);
    } catch {
    }
  }
};

// worker/registry.ts
import { DurableObject as DurableObject2 } from "cloudflare:workers";
var STALE_MS = 864e5;
async function sign(secret) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode("xom-game-admin")));
  return [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
}
__name(sign, "sign");
var Registry = class extends DurableObject2 {
  static {
    __name(this, "Registry");
  }
  creates = /* @__PURE__ */ new Map();
  fails = /* @__PURE__ */ new Map();
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("p", "q"));
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, info TEXT NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID");
  }
  /** Mỗi người 3 phòng trong 24 giây; mỗi địa chỉ mạng 60 phòng trong 10 phút (cả công ty chung một địa chỉ) */
  allowCreate(uid, ip) {
    return this.under(this.creates, "u" + uid, 3, 24e3) && this.under(this.creates, "i" + ip, 60, 6e5);
  }
  under(m, key, max, ms) {
    const now = Date.now();
    if (m.size > 5e3) m.clear();
    const list = (m.get(key) || []).filter((t) => t > now - ms);
    if (list.length >= max) return false;
    m.set(key, [...list, now]);
    return true;
  }
  report(code, info) {
    if (info) this.ctx.storage.sql.exec("INSERT OR REPLACE INTO rooms VALUES (?, ?, ?)", code, info, Date.now());
    else this.ctx.storage.sql.exec("DELETE FROM rooms WHERE code = ?", code);
    this.tell(JSON.stringify({ t: "room", code, info: info ? JSON.parse(info) : null }));
  }
  tell(text) {
    for (const ws of this.ctx.getWebSockets("in")) {
      try {
        ws.send(text);
      } catch {
      }
    }
  }
  async fetch(req) {
    const { 0: client, 1: server } = new WebSocketPair();
    const token = new URL(req.url).searchParams.get("token") || "";
    if (token && await this.valid(token)) {
      this.ctx.acceptWebSocket(server, ["in"]);
      this.welcome(server, token);
    } else {
      this.ctx.acceptWebSocket(server, ["door"]);
      server.serializeAttachment(req.headers.get("cf-connecting-ip") || "?");
      server.send(JSON.stringify({ t: "locked" }));
    }
    return new Response(null, { status: 101, webSocket: client });
  }
  async valid(token) {
    const key = this.env.ADMIN_KEY || "";
    return key.length >= 10 && token === await sign(key);
  }
  welcome(ws, token) {
    this.ctx.storage.sql.exec("DELETE FROM rooms WHERE at < ?", Date.now() - STALE_MS);
    const rooms = {};
    for (const r of this.ctx.storage.sql.exec("SELECT code, info FROM rooms")) rooms[r.code] = JSON.parse(r.info);
    ws.send(JSON.stringify({ t: "in", token, rooms }));
  }
  /** Người ở ngoài cửa gửi mật khẩu; đúng thì nhận mã nhớ máy rồi nối lại bằng mã đó */
  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 500 || !this.ctx.getTags(ws).includes("door")) return;
    const ip = String(ws.deserializeAttachment());
    const key = this.env.ADMIN_KEY || "";
    const right = key.length >= 10 && await sign(raw) === await sign(key);
    if (!this.under(this.fails, ip, 10, 6e5)) return ws.send(JSON.stringify({ t: "slow" }));
    if (!right) return ws.send(JSON.stringify({ t: "wrong", unset: key.length < 10 }));
    this.fails.delete(ip);
    ws.send(JSON.stringify({ t: "token", token: await sign(key) }));
  }
  webSocketClose(ws) {
    try {
      ws.close(1e3, "bye");
    } catch {
    }
  }
};

// worker/index.ts
var ORIGIN = /^(https:\/\/((co-ca-ngua|xom-game)(-[a-z0-9-]+)?)\.vercel\.app|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;
var worker_default = {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/") return new Response("X\xF3m Game: m\xE1y ch\u1EE7 \u0111ang ch\u1EA1y.", { headers: { "content-type": "text/plain; charset=utf-8" } });
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Not found", { status: 404 });
    if (!ORIGIN.test(req.headers.get("Origin") || "")) return new Response("Forbidden", { status: 403 });
    const code = /^\/r\/([A-Z0-9]{6})$/.exec(url.pathname)?.[1];
    if (code) return env.ROOM.get(env.ROOM.idFromName(code), { locationHint: "apac" }).fetch(req);
    if (url.pathname === "/admin") return env.REGISTRY.get(env.REGISTRY.idFromName("all"), { locationHint: "apac" }).fetch(req);
    return new Response("Not found", { status: 404 });
  }
};

// worker/dev.ts
var Room2 = class extends Room {
  static {
    __name(this, "Room");
  }
  async fetch(req) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/debug/")) return super.fetch(req);
    const path = url.pathname.slice("/debug/".length);
    if (req.method === "PUT") this.write([[path, await req.json()]], void 0, Date.now());
    return Response.json(toValue(getAt(this.tree, split(path))));
  }
};
var dev_default = {
  fetch(req, env) {
    const code = /^\/debug\/[a-z]+\/([A-Z0-9]{6})/.exec(new URL(req.url).pathname)?.[1];
    return code ? env.ROOM.get(env.ROOM.idFromName(code)).fetch(req) : worker_default.fetch(req, env);
  }
};

// node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-lHF5Bl/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = dev_default;

// node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-lHF5Bl/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  Registry,
  Room2 as Room,
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=dev.js.map
