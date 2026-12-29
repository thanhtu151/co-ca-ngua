// Kiểm thử luật bảo mật Firebase (database.rules.json) trên emulator.
// Chạy: npm run rules  (tự bật emulator). `npm test` chạy cùng bộ này trên máy chủ Cloudflare.
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as firebase from '@firebase/rules-unit-testing'
import * as cloudflare from './cf-env'
import { DEFAULT_SETTINGS, doAuto, newGame, serialize, setBoardSize, type Room } from '../src/game/engine'
import { serializeGRoom, type GRoom, type GameKind } from '../src/net/groom'
import { oanquan } from '../src/games/oanquan/engine'
import { HoMot } from '../src/games/homot/logic'
import { DoanNhac } from '../src/games/doannhac/logic'
import { NoiTu } from '../src/games/noitu/logic'
import { KeoCo } from '../src/games/keoco/logic'
import { GianDiep } from '../src/games/giandiep/logic'
import { DatBom } from '../src/games/datbom/logic'
import { SungNuoc } from '../src/games/sungnuoc/logic'
import { NamMuoi } from '../src/games/nammuoi/logic'
import { XiDach, type XDState } from '../src/games/xidach/logic'
import { TatLon } from '../src/games/tatlon/logic'
import { CauLong } from '../src/games/caulong/logic'
import { CuopCo } from '../src/games/cuopco/logic'
import { BaoBo, knowsKey } from '../src/games/baobo/logic'
import { BanCung, SHOOT_MS } from '../src/games/bancung/logic'
import { TiPhu } from '../src/games/tiphu/logic'
import { CaRo } from '../src/games/caro/logic'
import { LoTo } from '../src/games/loto/logic'
import { CoVua } from '../src/games/covua/logic'
import { CoTuong } from '../src/games/cotuong/logic'
import { BanBi } from '../src/games/banbi/logic'
import { VeDoan } from '../src/games/vedoan/logic'
import { LEGACY_UNTIL, beatStamp } from '../src/net/life'

const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST
// không có emulator thì chạy cùng bộ kiểm thử này trên bộ đọc luật của máy chủ Cloudflare (worker/rules.ts)
const { assertFails, assertSucceeds, initializeTestEnvironment } = host ? firebase : (cloudflare as unknown as typeof firebase)
type RulesTestEnvironment = firebase.RulesTestEnvironment

let env: RulesTestEnvironment
const TS = { '.sv': 'timestamp' }

function lobby(code: string, hostId: string): Room {
  return {
    code,
    hostId,
    createdAt: Date.now(),
    status: 'lobby',
    settings: { ...DEFAULT_SETTINGS },
    seats: [{ id: hostId, name: 'Chủ phòng' }, null, null, null],
  }
}
const db = (uid?: string) => (uid ? env.authenticatedContext(uid).database() : env.unauthenticatedContext().database())

async function createAs(uid: string, room: Room) {
  await env.withSecurityRulesDisabled(async (c) => c.database().ref('limits/' + uid).remove())
  await assertSucceeds(db(uid).ref('limits/' + uid).set(TS))
  await assertSucceeds(db(uid).ref('rooms/' + room.code).set(serialize(room)))
}

describe('database rules', () => {
  beforeAll(async () => {
    const [h, p] = (host || ':0').split(':')
    env = await initializeTestEnvironment({
      projectId: 'demo-cacangua',
      database: { host: h, port: Number(p), rules: readFileSync('database.rules.json', 'utf8') },
    })
  })
  afterAll(async () => env?.cleanup())

  it('khách chưa đăng nhập không đọc/ghi được', async () => {
    await assertFails(db().ref('rooms/ABCDE').once('value'))
    await assertFails(db().ref('rooms/ABCDE').set(serialize(lobby('ABCDE', 'x'))))
  })

  it('tạo phòng cần mốc giới hạn và đúng chủ phòng', async () => {
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('limits/alice').remove())
    await assertFails(db('alice').ref('rooms/AAAAA').set(serialize(lobby('AAAAA', 'alice'))))
    await assertSucceeds(db('alice').ref('limits/alice').set(TS))
    await assertFails(db('alice').ref('rooms/AAAAA').set(serialize(lobby('AAAAA', 'bob')))) // giả danh chủ phòng
    await assertSucceeds(db('alice').ref('rooms/AAAAA').set(serialize(lobby('AAAAA', 'alice'))))
    // tạo liên tục bị chặn
    await assertFails(db('alice').ref('limits/alice').set(TS))
    await assertFails(db('alice').ref('limits/bob').set(TS))
    // không ghi đè phòng đã có của người khác
    await assertFails(db('mallory').ref('rooms/AAAAA').set(serialize(lobby('AAAAA', 'mallory'))))
  })

  it('người lạ chỉ được tự vào ghế trống ở phòng chờ, không xoá/sửa phòng', async () => {
    const r = lobby('BBBBB', 'alice')
    await createAs('alice', r)
    const ref = (uid: string) => db(uid).ref('rooms/BBBBB')
    // xoá phòng: cấm, kể cả chủ phòng
    await assertFails(ref('mallory').remove())
    await assertFails(ref('alice').remove())
    // đá chủ phòng ra để chiếm ghế: cấm
    await assertFails(ref('mallory').set(serialize({ ...r, seats: [{ id: 'mallory', name: 'M' }, null, null, null] })))
    // cướp quyền chủ phòng: cấm
    await assertFails(ref('mallory').set(serialize({ ...r, hostId: 'mallory', seats: [r.seats[0], { id: 'mallory', name: 'M' }, null, null] })))
    // tự bắt đầu ván: cấm
    await assertFails(ref('mallory').set(serialize({ ...r, status: 'playing', seats: [r.seats[0], { id: 'mallory', name: 'M' }, null, null] })))
    // tự vào ghế trống: được
    const joined: Room = { ...r, seats: [r.seats[0], { id: 'bob', name: 'Bob' }, null, null] }
    await assertSucceeds(ref('bob').set(serialize(joined)))
    // dữ liệu rác / quá dài: cấm
    await assertFails(ref('alice').set({ ...serialize(joined), junk: 'x'.repeat(1000) }))
    await assertFails(ref('alice').set(serialize({ ...joined, seats: [{ id: 'alice', name: 'x'.repeat(200) }, joined.seats[1], null, null] })))
    await assertFails(ref('alice').set(serialize({ ...joined, code: 'ZZZZZ' })))
    // thành viên rời ghế: được
    await assertSucceeds(ref('bob').set(serialize(r)))
  })

  it('cả ván đầy đủ (2 xúc xắc + thẻ, và luật cổ điển) ghi được; người ngoài không chen vào được', async () => {
    for (const [code, extra] of [
      ['CCCCC', {}],
      ['DDDDD', { twoDice: false, items: false }],
    ] as const) {
      const r = lobby(code, 'alice')
      r.settings = { ...r.settings, ...extra }
      r.seats = [r.seats[0], { id: 'bob', name: 'Bob' }, { id: 'bot2x', name: 'Máy 3', bot: true }, { id: 'bot3y', name: 'Máy 4', bot: true }]
      await createAs('alice', r)
      const alice = db('alice').ref('rooms/' + code)
      let room: Room = { ...r, status: 'playing', game: newGame(r, 0) }
      await assertSucceeds(alice.set(serialize(room)))
      await assertFails(db('mallory').ref('rooms/' + code).set(serialize(room)))
      let now = 0
      let writes = 0
      while (room.game!.phase !== 'over' && writes < 3000) {
        now += 60_000
        room = doAuto(JSON.parse(JSON.stringify(room)), now, room.game!.seq)
        if (room.game!.phase === 'over') room.status = 'over'
        const who = writes % 2 ? 'bob' : 'alice'
        await assertSucceeds(db(who).ref('rooms/' + code).set(serialize(room)))
        writes++
      }
      expect(room.game!.phase).toBe('over')
      // về phòng chờ, chơi ván mới
      const back = { ...room, status: 'lobby' as const }
      delete back.game
      await assertSucceeds(alice.set(serialize(back)))
    }
  }, 300_000)

  it('bàn 6 người: vào ghế 5 và 6, chơi trọn ván ghi được; người ngoài không chen, ghế thứ 7 bị chặn', async () => {
    const r = lobby('HHHHH', 'alice')
    setBoardSize(r, true)
    await createAs('alice', r)
    const ref = (uid: string) => db(uid).ref('rooms/HHHHH')
    const seats = [...r.seats]
    seats[5] = { id: 'bob', name: 'Bob' }
    await assertSucceeds(ref('bob').set(serialize({ ...r, seats })))
    await assertSucceeds(db('bob').ref(`presence/${r.code}/bob`).set(TS))
    // người lạ không giành được ghế đang có người
    await assertFails(ref('mallory').set(serialize({ ...r, seats: [...seats.slice(0, 5), { id: 'mallory', name: 'M' }] })))
    await assertFails(ref('alice').set(serialize({ ...r, seats: [...seats, { id: 'bot7', name: 'Máy', bot: true }] })))
    for (let i = 1; i < 5; i++) seats[i] = { id: 'bot' + i, name: 'Máy', bot: true }
    let room: Room = { ...r, seats, status: 'playing' }
    room.game = newGame(room, 0)
    await assertSucceeds(ref('alice').set(serialize(room)))
    await assertFails(ref('mallory').set(serialize(room)))
    let now = 0
    let writes = 0
    while (room.game!.phase !== 'over' && writes < 3000) {
      now += 60_000
      room = doAuto(JSON.parse(JSON.stringify(room)), now, room.game!.seq)
      if (room.game!.phase === 'over') room.status = 'over'
      await assertSucceeds(ref(writes % 2 ? 'bob' : 'alice').set(serialize(room)))
      writes++
    }
    expect(room.game!.phase).toBe('over')
  }, 300_000)

  it('chat: chỉ người trong phòng, đúng tên mình, chống spam, không sửa/xoá', async () => {
    await createAs('alice', lobby('FFFFF', 'alice'))
    const send = (uid: string, key: string, text: string, asUid = uid) =>
      db(uid).ref().update({ [`chat/FFFFF/${key}`]: { uid: asUid, by: 'X', text, t: TS }, [`chatlimit/${uid}`]: TS })
    await assertSucceeds(send('alice', 'm1', 'Chào cả phòng'))
    // gửi dồn dập (< 0,7 giây) bị chặn
    await assertFails(send('alice', 'm2', 'spam'))
    // người ngoài phòng: cấm
    await assertFails(send('mallory', 'm3', 'xin chào'))
    // giả danh người khác: cấm
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('chatlimit/alice').remove())
    await assertFails(send('alice', 'm4', 'hi', 'bob'))
    // quá dài / rỗng: cấm
    await assertFails(send('alice', 'm5', 'x'.repeat(201)))
    await assertFails(send('alice', 'm6', ''))
    // ghi thẳng không qua mốc chống spam: cấm
    await assertFails(db('alice').ref('chat/FFFFF/m7').set({ uid: 'alice', by: 'A', text: 'hi', t: TS }))
    // sửa / xoá tin đã gửi: cấm
    await assertFails(db('alice').ref('chat/FFFFF/m1').remove())
    await assertFails(db('alice').ref('chat/FFFFF/m1/text').set('đã sửa'))
    // người chơi vào phòng rồi mới được chat
    await assertSucceeds(db('bob').ref('rooms/FFFFF').set(serialize({ ...lobby('FFFFF', 'alice'), seats: [{ id: 'alice', name: 'Chủ phòng' }, { id: 'bob', name: 'Bob' }, null, null] })))
    await assertSucceeds(send('bob', 'm8', 'Mình vào rồi'))
    await assertSucceeds(db('mallory').ref('chat/FFFFF').once('value'))
  })

  it('ghép ngẫu nhiên: chỉ phòng mở cho người lạ mới vào danh sách chờ, và chỉ người trong phòng đưa vào', async () => {
    const post = (by: string, extra = {}) => ({ by, n: 1, at: Date.now(), t: TS, ...extra })
    const room = lobby('PUBAA', 'pub1')
    await createAs('pub1', room)
    // phòng rủ bạn: chính chủ phòng cũng không đưa vào được
    await assertFails(db('pub1').ref('open/cangua/PUBAA').set(post('pub1')))
    const priv = lobby('PUBBB', 'pub2')
    await createAs('pub2', { ...priv, settings: { ...priv.settings, pub: true } })
    await assertSucceeds(db('pub2').ref('open/cangua/PUBBB').set(post('pub2')))
    await assertFails(db('pub1').ref('open/cangua/PUBBB').set(post('pub1')))
    await assertFails(db('pub2').ref('open/keoco/PUBBB').set(post('pub2')))
    await assertFails(db('pub2').ref('open/cangua/PUBBB').set(post('pub1')))
    await assertFails(db('pub2').ref('open/cangua/PUBBB').set(post('pub2', { t: 5 })))
    await assertFails(db('pub2').ref('open/cangua/PUBBB').set(post('pub2', { x: 1 })))
    await assertSucceeds(db('pub1').ref('open/cangua').once('value'))
    await assertFails(db('pub1').ref('open').once('value'))
    await assertFails(db().ref('open/cangua').once('value'))
    await assertFails(db('pub1').ref('open/cangua/PUBBB').remove())
    await assertSucceeds(db('pub2').ref('open/cangua/PUBBB').remove())
    // tin sót lại quá lâu thì ai cũng dọn được
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('open/cangua/PUBBB').set(post('pub2', { t: Date.now() - 700_000 })))
    await assertSucceeds(db('pub1').ref('open/cangua/PUBBB').remove())
  })

  it('gián điệp: tạo phòng, bắt đầu, ghi gợi ý; người ngoài không ghi được', async () => {
    const seats = ['alice', 'bob', 'carol', 'dave'].map((id) => ({ id, name: id }))
    const g = GianDiep.newState([0, 1, 2, 3], () => 0.3, { now: 1000 })
    const room: GRoom = { code: 'GDIEP', kind: 'giandiep', hostId: 'alice', createdAt: 1, status: 'playing', seats: [...seats, null, null, null, null], opts: { topic: 'all', spies: 0, recent: '1,2,3' }, g }
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('grooms/GDIEP').remove())
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('limits/alice').remove())
    await assertSucceeds(db('alice').ref('limits/alice').set(TS))
    await assertSucceeds(db('alice').ref('grooms/GDIEP').set(serializeGRoom({ ...room, status: 'lobby', seats: [room.seats[0], ...Array(7).fill(null)], g: undefined })))
    await assertSucceeds(db('alice').ref('grooms/GDIEP').set(serializeGRoom(room)))
    const next = GianDiep.apply({ ...g, phase: 'clue', round: 1 }, 1, { t: 'clue', text: 'thử xem', now: 2000 }, Math.random)!
    await assertSucceeds(db('bob').ref('grooms/GDIEP').set(serializeGRoom({ ...room, g: next })))
    await assertFails(db('mallory').ref('grooms/GDIEP').set(serializeGRoom({ ...room, g: next })))
  })

  it('sảnh game: phòng mới, vào ghế, chơi trọn ván qua quy tắc, chat và nét vẽ chỉ cho người trong phòng', async () => {
    const defs = { oanquan, homot: HoMot, vedoan: VeDoan, noitu: NoiTu } as const
    let n = 0
    for (const kind of ['oanquan', 'homot', 'vedoan', 'noitu'] as GameKind[]) {
      const code = 'G' + kind.slice(0, 2).toUpperCase() + 'A' + n++
      const base: GRoom = { code, kind, hostId: 'alice', createdAt: 1, status: 'lobby', seats: [{ id: 'alice', name: 'A' }, null, null, null, null, null, null, null], opts: { v: 1 } }
      await env.withSecurityRulesDisabled(async (c) => c.database().ref('limits/alice').remove())
      await assertSucceeds(db('alice').ref('limits/alice').set(TS))
      await assertSucceeds(db('alice').ref('grooms/' + code).set(serializeGRoom(base)))
      const ref = (u: string) => db(u).ref('grooms/' + code)
      // người lạ: không đổi loại game, không chiếm ghế người khác; được ngồi ghế trống
      await assertFails(ref('mallory').set(serializeGRoom({ ...base, seats: [{ id: 'mallory', name: 'M' }, ...base.seats.slice(1)] })))
      await assertFails(ref('alice').set(serializeGRoom({ ...base, kind: kind === 'homot' ? 'vedoan' : 'homot' })))
      const seats = [...base.seats]
      seats[1] = { id: 'bob', name: 'B' }
      await assertSucceeds(ref('bob').set(serializeGRoom({ ...base, seats: [...seats] })))
      // người lạ không tự thêm máy; chủ phòng thì được
      seats[2] = { id: 'botx', name: 'Máy', bot: true }
      const joined = { ...base, seats }
      await assertFails(ref('carol').set(serializeGRoom(joined)))
      await assertSucceeds(ref('alice').set(serializeGRoom(joined)))
      // chơi trọn ván bằng bot, mỗi nước ghi qua quy tắc
      const def = defs[kind as keyof typeof defs] as typeof oanquan
      let rnd = 7
      const r = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647)
      let g = def.newState([0, 1, 2], r, { now: 1000, rounds: 1, drawSeconds: 60 })
      let room: GRoom = { ...joined, status: 'playing', g }
      await assertSucceeds(ref('alice').set(serializeGRoom(room)))
      await assertFails(ref('mallory').set(serializeGRoom(room)))
      let steps = 0
      while (!def.result(g) && steps < 3000) {
        const t = def.turn(g)
        const next = def.apply(g, t, def.bot(g, t, r), r)
        if (!next) throw new Error('bot sai luật')
        g = def.normalize(JSON.parse(JSON.stringify(next)))
        room = { ...room, g, status: def.result(g) ? 'over' : 'playing' }
        if (steps % 3 === 0 || def.result(g)) await assertSucceeds(ref(steps % 2 ? 'bob' : 'alice').set(serializeGRoom(room)))
        steps++
      }
      expect(def.result(g)).toBeTruthy()
      // chat
      const chat = (u: string, k: string) => db(u).ref().update({ [`gchat/${code}/${k}`]: { uid: u, by: u, text: 'hi', t: TS }, [`chatlimit/${u}`]: TS })
      await env.withSecurityRulesDisabled(async (c) => c.database().ref('chatlimit').remove())
      await assertSucceeds(chat('bob', 'c1'))
      await assertFails(chat('mallory', 'c2'))
      // nét vẽ
      const st = { id: '1-ab.0', seat: 1, color: '#112233', size: 10, tool: 'pen', pts: [1, 2, 3, 4], k: 'r1d0' }
      await assertSucceeds(db('bob').ref(`gstrokes/${code}`).push(st))
      await assertFails(db('mallory').ref(`gstrokes/${code}`).push(st))
      await assertFails(db('bob').ref(`gstrokes/${code}`).push({ ...st, junk: 'x' }))
      await assertFails(db('mallory').ref(`gstrokes/${code}`).remove())
      await assertSucceeds(db('alice').ref(`gstrokes/${code}`).remove())
    }
  }, 300_000)

  it('kéo co: chỉ chủ ghế gửi công kéo, đúng hiệp, không lùi, không nhanh quá mức', async () => {
    const g = KeoCo.newState([0, 1], Math.random, { now: Date.now() - 9000 }) // bắt đầu kéo được khoảng 5 giây
    const room: GRoom = { code: 'KEOCO', kind: 'keoco', hostId: 'alice', createdAt: 1, status: 'playing', seats: [{ id: 'alice', name: 'A' }, { id: 'bob', name: 'B' }, null, null, null, null, null, null], opts: { need: 2, mode: 'team' }, g }
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('grooms/KEOCO').remove())
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('limits/alice').remove())
    await assertSucceeds(db('alice').ref('limits/alice').set(TS))
    await assertSucceeds(db('alice').ref('grooms/KEOCO').set(serializeGRoom({ ...room, status: 'lobby', seats: [room.seats[0], ...Array(7).fill(null)], g: undefined })))
    await assertSucceeds(db('alice').ref('grooms/KEOCO').set(serializeGRoom(room)))
    const send = (u: string, seat: number, m: object) => db(u).ref('gpull/KEOCO/' + seat).set({ k: g.t0, w: 2, f: 0.6, ...m })
    await assertSucceeds(send('bob', 1, {}))
    await assertSucceeds(send('bob', 1, { w: 2.4 }))
    await assertFails(send('bob', 1, { w: 1 }))
    await assertFails(send('bob', 1, { w: 500 }))
    await assertFails(send('bob', 1, { w: 3, k: g.t0 + 1 }))
    await assertFails(send('bob', 1, { w: 3, x: 1 }))
    await assertFails(send('bob', 0, {}))
    await assertFails(send('mallory', 2, {}))
    await assertFails(db('bob').ref('gpull/KEOCO/1').remove())
    await assertSucceeds(db('mallory').ref('gpull/KEOCO').once('value')) // người xem đọc được
  })

  it('nhảy bao bố: mỗi người ghi cú nhảy của mình, ghế máy thì ai trong phòng cũng ghi thay được', async () => {
    const g = BaoBo.newState([0, 1, 2], Math.random, { now: Date.now() - 24_000, bots: [2] })
    const room: GRoom = { code: 'BAOBO', kind: 'baobo', hostId: 'alice', createdAt: 1, status: 'playing', seats: [{ id: 'alice', name: 'A' }, { id: 'bob', name: 'B' }, { id: 'bot2x', name: 'M', bot: true }, null, null, null, null, null], opts: { rounds: 3 }, g }
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('limits/alice').remove())
    await assertSucceeds(db('alice').ref('limits/alice').set(TS))
    await assertSucceeds(db('alice').ref('grooms/BAOBO').set(serializeGRoom({ ...room, status: 'lobby', seats: [room.seats[0], ...Array(7).fill(null)], g: undefined })))
    await assertSucceeds(db('alice').ref('grooms/BAOBO').set(serializeGRoom(room)))
    for (const u of ['alice', 'bob']) await assertSucceeds(db(u).ref('gpresence/BAOBO/' + u).set(TS))
    await assertSucceeds(db('bob').ref('grooms/BAOBO').set(serializeGRoom({ ...room, opts: { rounds: 3, [knowsKey('b'.repeat(28))]: true } }))) // dấu biết luật mới
    const send = (u: string, seat: number, m: object = {}) => db(u).ref('gsack/BAOBO/' + seat).set({ k: g.t0, n: 5, t: 9000, x: 12.5, d: 2.8, o: 0, c: 1, i: 1, ...m })
    await assertSucceeds(send('bob', 1))
    await assertSucceeds(send('bob', 1, { p: [{ o: 0, x: 20, t: 9100 }] }))
    await assertSucceeds(send('bob', 1, { d: 8.5, o: 6, e: 903, p: [{ o: 1, x: 6.2, t: 9100, w: 2 }] })) // pháo, cảm xúc
    await assertFails(send('bob', 1, { p: [{ o: 0, x: 20, t: 9100, w: 4 }] }))
    await assertSucceeds(send('alice', 2, { n: 1, t: 0, x: 0, d: 0, p: [{ o: 1, x: 22, t: 9500 }] })) // ghế máy
    await assertFails(send('alice', 1, { n: 6 }))
    await assertFails(send('mallory', 1, { n: 6 }))
    await assertFails(send('mallory', 2, { n: 6 }))
    await assertFails(send('bob', 1, { n: 4 })) // không lùi lại được
    await assertFails(send('bob', 1, { n: 6, k: g.t0 - 1 }))
    await assertFails(send('bob', 1, { n: 6, x: 60 })) // nhanh quá mức có thể
    await assertFails(send('bob', 1, { n: 6, d: 9.5 }))
    await assertFails(send('bob', 1, { n: 6, t: 9e6 }))
    await assertFails(send('bob', 1, { n: 6, z: 1 }))
    await assertFails(send('bob', 1, { n: 6, p: [{ o: 0, x: 20 }] }))
    await assertFails(db('bob').ref('gsack/BAOBO/1').remove())
    await assertSucceeds(db('mallory').ref('gsack/BAOBO').once('value')) // người xem đọc được
  })

  it('tỉ phú: tạo phòng, bắt đầu và đi được bằng luật thật', async () => {
    const now = Date.now()
    const g = TiPhu.newState([0, 1], Math.random, { now })
    const room: GRoom = { code: 'TIPHU', kind: 'tiphu', hostId: 'alice', createdAt: 1, status: 'playing', seats: [{ id: 'alice', name: 'A' }, { id: 'bob', name: 'B' }, null, null, null, null, null, null], opts: { rounds: 12 }, g }
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('limits/alice').remove())
    await assertSucceeds(db('alice').ref('limits/alice').set(TS))
    await assertSucceeds(db('alice').ref('grooms/TIPHU').set(serializeGRoom({ ...room, status: 'lobby', seats: [room.seats[0], ...Array(7).fill(null)], g: undefined })))
    await assertSucceeds(db('alice').ref('grooms/TIPHU').set(serializeGRoom(room)))
    const next = { ...room, g: TiPhu.apply(g, g.cur, { t: 'roll', aim: 1, now }, Math.random)! }
    await assertSucceeds(db('bob').ref('grooms/TIPHU').set(serializeGRoom(next)))
    await assertFails(db('mallory').ref('grooms/TIPHU').set(serializeGRoom(room)))
  })

  it('cờ vua: người trong phòng ghi được, người ngoài không', async () => {
    const now = Date.now()
    const g = CoVua.newState([0, 1], Math.random, { host: 0, side: 'host', now })
    const room: GRoom = { code: 'COVUA', kind: 'covua', hostId: 'alice', createdAt: 1, status: 'playing', seats: [{ id: 'alice', name: 'A' }, { id: 'bob', name: 'B' }, null, null, null, null, null, null], opts: { time: '10+5', side: 'host', level: 'normal' }, g }
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('limits/alice').remove())
    await assertSucceeds(db('alice').ref('limits/alice').set(TS))
    await assertSucceeds(db('alice').ref('grooms/COVUA').set(serializeGRoom({ ...room, status: 'lobby', seats: [room.seats[0], ...Array(7).fill(null)], g: undefined })))
    await assertSucceeds(db('alice').ref('grooms/COVUA').set(serializeGRoom(room)))
    const next = { ...room, g: CoVua.apply(g, 0, { t: 'mv', m: 'e2e4', now }, Math.random)! }
    await assertSucceeds(db('bob').ref('grooms/COVUA').set(serializeGRoom(next)))
    await assertFails(db('mallory').ref('grooms/COVUA').set(serializeGRoom(room)))
  })
  it('cờ ca rô: tạo phòng, bắt đầu và đánh được bằng luật thật, người ngoài thì không', async () => {
    const g = CaRo.newState([0, 1], () => 0, { now: Date.now() })
    const room: GRoom = { code: 'CARO2', kind: 'caro', hostId: 'alice', createdAt: 1, status: 'playing', seats: [{ id: 'alice', name: 'A' }, { id: 'bob', name: 'B' }, null, null, null, null, null, null], opts: { need: 2, seconds: 30, block: 'yes', rub: 'yes', level: 'normal' }, g }
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('limits/alice').remove())
    await assertSucceeds(db('alice').ref('limits/alice').set(TS))
    await assertSucceeds(db('alice').ref('grooms/CARO2').set(serializeGRoom({ ...room, status: 'lobby', seats: [room.seats[0], ...Array(7).fill(null)], g: undefined })))
    await assertSucceeds(db('alice').ref('grooms/CARO2').set(serializeGRoom(room)))
    const next = { ...room, g: CaRo.apply(g, 1, { t: 'mark', c: 112 }, Math.random)! }
    await assertSucceeds(db('bob').ref('grooms/CARO2').set(serializeGRoom(next)))
    await assertFails(db('mallory').ref('grooms/CARO2').set(serializeGRoom(room)))
  })
  it('lô tô: tạo phòng, bắt đầu và lấy tờ được bằng luật thật, người ngoài thì không', async () => {
    const now = Date.now()
    const g = LoTo.newState([0, 1], Math.random, { now })
    const room: GRoom = { code: 'LOTO2', kind: 'loto', hostId: 'alice', createdAt: 1, status: 'playing', seats: [{ id: 'alice', name: 'A' }, { id: 'bob', name: 'B' }, null, null, null, null, null, null], opts: { rounds: 3, sheets: 2, pace: 'normal', caller: 'turn', hand: 'hand' }, g }
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('limits/alice').remove())
    await assertSucceeds(db('alice').ref('limits/alice').set(TS))
    await assertSucceeds(db('alice').ref('grooms/LOTO2').set(serializeGRoom({ ...room, status: 'lobby', seats: [room.seats[0], ...Array(7).fill(null)], g: undefined })))
    await assertSucceeds(db('alice').ref('grooms/LOTO2').set(serializeGRoom(room)))
    const next = { ...room, g: LoTo.apply(g, 1, { t: 'take', i: 3, now }, Math.random)! }
    await assertSucceeds(db('bob').ref('grooms/LOTO2').set(serializeGRoom(next)))
    await assertFails(db('mallory').ref('grooms/LOTO2').set(serializeGRoom(room)))
  })
  it('bắn cung: tạo phòng, bắt đầu và bắn được bằng luật thật, người ngoài thì không', async () => {
    const g = BanCung.newState([0, 1], Math.random, { now: Date.now() - SHOOT_MS })
    const room: GRoom = { code: 'BCUNG', kind: 'bancung', hostId: 'alice', createdAt: 1, status: 'playing', seats: [{ id: 'alice', name: 'A' }, { id: 'bob', name: 'B' }, null, null, null, null, null, null], opts: { rounds: 5 }, g }
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('limits/alice').remove())
    await assertSucceeds(db('alice').ref('limits/alice').set(TS))
    await assertSucceeds(db('alice').ref('grooms/BCUNG').set(serializeGRoom({ ...room, status: 'lobby', seats: [room.seats[0], ...Array(7).fill(null)], g: undefined })))
    await assertSucceeds(db('alice').ref('grooms/BCUNG').set(serializeGRoom(room)))
    const next = { ...room, g: BanCung.apply(g, 1, { t: 'shoot', k: g.t0, n: 0, e: 2000, x: 0, y: 0, p: 1 }, Math.random)! }
    await assertSucceeds(db('bob').ref('grooms/BCUNG').set(serializeGRoom(next)))
    await assertFails(db('mallory').ref('grooms/BCUNG').set(serializeGRoom(room)))
  })
  it('cờ tướng: tạo phòng, bắt đầu và đi được bằng luật thật', async () => {
    const now = Date.now()
    const g = CoTuong.newState([0, 1], Math.random, { now, host: 0, first: 'host', minutes: 10 })
    const room: GRoom = { code: 'TUONG', kind: 'cotuong', hostId: 'alice', createdAt: 1, status: 'playing', seats: [{ id: 'alice', name: 'A' }, { id: 'bob', name: 'B' }, null, null, null, null, null, null], opts: { minutes: 10, first: 'host', level: 2 }, g }
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('limits/alice').remove())
    await assertSucceeds(db('alice').ref('limits/alice').set(TS))
    await assertSucceeds(db('alice').ref('grooms/TUONG').set(serializeGRoom({ ...room, status: 'lobby', seats: [room.seats[0], ...Array(7).fill(null)], g: undefined })))
    await assertSucceeds(db('alice').ref('grooms/TUONG').set(serializeGRoom(room)))
    const next = { ...room, g: CoTuong.apply(g, 0, { t: 'move', from: 64, to: 67, now }, Math.random)! }
    await assertSucceeds(db('bob').ref('grooms/TUONG').set(serializeGRoom(next)))
    await assertFails(db('mallory').ref('grooms/TUONG').set(serializeGRoom(room)))
    // người ngồi xem: chỉ ghi mẩu tin của mình, có tên ở khán đài rồi mới được trò chuyện
    const chat = (u: string, id: string) => db(u).ref().update({ [`gchat/TUONG/${id}`]: { uid: u, by: u, text: 'hay', t: TS }, [`chatlimit/${u}`]: TS })
    await assertFails(chat('zoe', 'm1'))
    const fan = { n: 'Zoe', s: 1, g: now, k: 1, f: 19, t: 22, p: 3, e: 5, x: now, v: 0, w: 0 }
    await assertSucceeds(db('zoe').ref('gfan/TUONG/zoe').set(fan))
    await assertSucceeds(chat('zoe', 'm1'))
    await assertFails(db('mallory').ref('gfan/TUONG/zoe').set(fan))
    await assertFails(db('zoe').ref('gfan/TUONG/zoe').set({ ...fan, f: 120 }))
    await assertFails(db('zoe').ref('gfan/TUONG/zoe').set({ ...fan, z: 1 }))
    await assertFails(db('zoe').ref('gfan/KHONG/zoe').set(fan))
    await assertFails(db('zoe').ref('grooms/TUONG').set(serializeGRoom(room)))
  })
  it('bắn bi: tạo phòng, bắt đầu và bắn được bằng luật thật', async () => {
    const now = Date.now()
    const g = BanBi.newState([0, 1], Math.random, { now })
    const room: GRoom = { code: 'BANBI', kind: 'banbi', hostId: 'alice', createdAt: 1, status: 'playing', seats: [{ id: 'alice', name: 'A' }, { id: 'bob', name: 'B' }, null, null, null, null, null, null], opts: { turns: 6 }, g }
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('limits/alice').remove())
    await assertSucceeds(db('alice').ref('limits/alice').set(TS))
    await assertSucceeds(db('alice').ref('grooms/BANBI').set(serializeGRoom({ ...room, status: 'lobby', seats: [room.seats[0], ...Array(7).fill(null)], g: undefined })))
    await assertSucceeds(db('alice').ref('grooms/BANBI').set(serializeGRoom(room)))
    const next = { ...room, g: BanBi.apply(g, g.cur, { t: 'shoot', vx: 0, vy: -120, x: 50, now: g.t0 }, Math.random)! }
    await assertSucceeds(db('bob').ref('grooms/BANBI').set(serializeGRoom(next)))
    await assertFails(db('mallory').ref('grooms/BANBI').set(serializeGRoom(room)))
    for (const u of ['alice', 'bob']) await assertSucceeds(db(u).ref('gpresence/BANBI/' + u).set(TS))
    // luật mới: dấu của từng người, kiểu chơi, cú thả bổng
    const g2 = BanBi.newState([0, 1], Math.random, { now, fx: true, mode: 1 })
    await assertSucceeds(db('alice').ref('grooms/BANBI').set(serializeGRoom({ ...room, opts: { ...room.opts, mode: 1, bi2_alice: true, bi2_bob: true }, g: BanBi.apply(g2, g2.cur, { t: 'shoot', vx: 0, vy: -90, x: 50, k: 2, now: g2.t0 }, Math.random)! })))
    const sig = (u: string, seat: number, m: object = {}) => db(u).ref('gbi/BANBI/' + seat).set({ k: 1, a: -1.57, p: 0.5, x: 50, e: 3, n: 1, ...m })
    await assertSucceeds(sig('bob', 1))
    await assertFails(sig('bob', 0))
    await assertFails(sig('mallory', 1))
    await assertFails(sig('bob', 1, { e: 40 }))
    await assertFails(sig('bob', 1, { z: 1 }))
    await assertSucceeds(db('alice').ref('gbi/BANBI').once('value'))
    await assertFails(sig('alice', 1))
    if (Date.now() < LEGACY_UNTIL) {
      await assertSucceeds(db('bob').ref('gpresence/BANBI/bob').set(Date.now() - 200_000)) // tab bản cũ của Bình: chỉ ghi lúc vào
      await assertFails(sig('alice', 1))
    }
    await assertSucceeds(db('bob').ref('gpresence/BANBI/bob').set(beatStamp(Date.now() - 200_000))) // tab của Bình ngủ, im hơn 3 phút
    await assertSucceeds(sig('alice', 1))
    await assertFails(sig('mallory', 1))
  })

  it('đặt bom: mỗi người ghi ghế của mình, ghế máy và ghế mất kết nối thì ghi thay được', async () => {
    const g = DatBom.newState([0, 1, 2], Math.random, { now: Date.now() - 20_000, bots: [2] })
    const room: GRoom = { code: 'DATBM', kind: 'datbom', hostId: 'alice', createdAt: 1, status: 'playing', seats: [{ id: 'alice', name: 'A' }, { id: 'bob', name: 'B' }, { id: 'bot2x', name: 'M', bot: true }, null, null, null, null, null], opts: { need: 2 }, g }
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('limits/alice').remove())
    await assertSucceeds(db('alice').ref('limits/alice').set(TS))
    await assertSucceeds(db('alice').ref('grooms/DATBM').set(serializeGRoom({ ...room, status: 'lobby', seats: [room.seats[0], ...Array(7).fill(null)], g: undefined })))
    await assertSucceeds(db('alice').ref('grooms/DATBM').set(serializeGRoom(room)))
    for (const u of ['alice', 'bob']) await assertSucceeds(db(u).ref('gpresence/DATBM/' + u).set(TS))
    const base = 'gbomb/DATBM/' + g.rid
    const mv = (u: string, seat: number, m: object = {}, b = base) => db(u).ref(`${b}/m/${seat}`).set({ x: 0, y: -1, d: 1, q: 0.25, n: 0, v: 4.3, t: 900, ...m })
    const ev = (u: string, m: object = {}) => db(u).ref(base + '/e').push({ s: 1, t: 800, y: 'b', c: 5, r: 2, ...m })
    await assertSucceeds(mv('bob', 1))
    await assertSucceeds(mv('alice', 2)) // ghế máy
    await assertFails(mv('alice', 1))
    await assertFails(mv('mallory', 1))
    await assertFails(mv('mallory', 2))
    await assertFails(mv('bob', 3)) // ghế trống
    await assertFails(mv('bob', 1, { x: 40 }))
    await assertFails(mv('bob', 1, { t: 9e6 }))
    await assertFails(mv('bob', 1, { z: 1 }))
    await assertFails(mv('bob', 1, {}, 'gbomb/DATBM/rkhac'))
    await assertSucceeds(ev('bob'))
    await assertSucceeds(ev('bob', { y: 'k', b: 'x'.repeat(20), to: 9 }))
    await assertSucceeds(ev('alice', { s: 2, y: 'd', by: -1 }))
    await assertFails(ev('alice'))
    await assertFails(ev('mallory'))
    await assertFails(ev('bob', { y: 'z' }))
    await assertFails(ev('bob', { r: 99 }))
    await assertFails(ev('bob', { c: 143 }))
    const mine = await db('bob').ref(base + '/e').push({ s: 1, t: 1, y: 'p', c: 1 })
    await assertFails(mine.set({ s: 1, t: 2, y: 'p', c: 1 })) // không sửa được
    await db('bob').ref('gpresence/DATBM/bob').remove()
    await assertSucceeds(ev('alice', { y: 'd', by: 0 })) // Bình rớt mạng
    await assertSucceeds(db('mallory').ref('gbomb/DATBM').once('value'))
    await assertFails(db('mallory').ref(base).remove())
    await assertSucceeds(db('bob').ref(base).remove())
  })

  it('tạt lon: mỗi người ghi ghế của mình, đúng trận đang chạy, đúng dạng tin', async () => {
    const g = TatLon.newState([0, 1, 5], Math.random, { now: Date.now() - 20_000, bots: [5] })
    const bot = { id: 'bot5x', name: 'M', bot: true }
    const room: GRoom = { code: 'TATLN', kind: 'tatlon', hostId: 'alice', createdAt: 1, status: 'playing', seats: [{ id: 'alice', name: 'A' }, { id: 'bob', name: 'B' }, null, null, null, bot, null, null], opts: { minutes: 3 }, g }
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('limits/alice').remove())
    await assertSucceeds(db('alice').ref('limits/alice').set(TS))
    await assertSucceeds(db('alice').ref('grooms/TATLN').set(serializeGRoom({ ...room, status: 'lobby', seats: [room.seats[0], ...Array(7).fill(null)], g: undefined })))
    await assertSucceeds(db('alice').ref('grooms/TATLN').set(serializeGRoom(room)))
    for (const u of ['alice', 'bob']) await assertSucceeds(db(u).ref('gpresence/TATLN/' + u).set(TS))
    const base = 'glon/TATLN/' + g.rid
    const mv = (u: string, seat: number, m: object = {}, b = base) => db(u).ref(`${b}/m/${seat}`).set({ x: 6.5, y: 9.1, a: 24, v: 10.23, t: 900, k: 0, c: 1, ...m })
    const ev = (u: string, m: object = {}) => db(u).ref(base + '/e').push({ s: 1, t: 800, k: 0, e: 'q', i: 1, x: 6.5, y: 8.6, u: -2.4, v: 0.1, ...m })
    await assertSucceeds(mv('bob', 1))
    await assertSucceeds(mv('alice', 5)) // ghế máy
    await assertFails(mv('alice', 1))
    await assertFails(mv('mallory', 5))
    await assertFails(mv('bob', 1, { x: 40 }))
    await assertFails(mv('bob', 1, { t: 9e6 }))
    await assertFails(mv('bob', 1, { z: 1 }))
    await assertFails(mv('bob', 1, {}, 'glon/TATLN/rkhac'))
    await assertSucceeds(ev('bob'))
    await assertSucceeds(ev('alice', { s: 5, e: 'b' }))
    await assertFails(ev('alice'))
    await assertFails(ev('mallory'))
    await assertFails(ev('bob', { e: 'z' }))
    await assertFails(ev('bob', { u: 99 }))
    const mine = await db('bob').ref(base + '/e').push({ s: 1, t: 1, k: 0, e: 's', x: 3 })
    await assertFails(mine.set({ s: 1, t: 2, k: 0, e: 's', x: 3 })) // không sửa được
    await assertSucceeds(db('mallory').ref('glon/TATLN').once('value'))
    await assertFails(db('mallory').ref(base).remove())
    await assertSucceeds(db('bob').ref(base).remove())
  })

  it('cầu lông: mỗi người ghi ghế của mình, đúng trận đang chạy, đúng dạng tin', async () => {
    const g = CauLong.newState([0, 1, 2], Math.random, { now: Date.now() - 20_000, bots: [2] })
    const bot = { id: 'bot2x', name: 'M', bot: true }
    const room: GRoom = { code: 'CAULG', kind: 'caulong', hostId: 'alice', createdAt: 1, status: 'playing', seats: [{ id: 'alice', name: 'A' }, { id: 'bob', name: 'B' }, bot, null, null, null, null, null], opts: { target: 11, level: 1 }, g }
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('limits/alice').remove())
    await assertSucceeds(db('alice').ref('limits/alice').set(TS))
    await assertSucceeds(db('alice').ref('grooms/CAULG').set(serializeGRoom({ ...room, status: 'lobby', seats: [room.seats[0], ...Array(7).fill(null)], g: undefined })))
    await assertSucceeds(db('alice').ref('grooms/CAULG').set(serializeGRoom(room)))
    for (const u of ['alice', 'bob']) await assertSucceeds(db(u).ref('gpresence/CAULG/' + u).set(TS))
    const base = 'gcau/CAULG/' + g.rid
    const mv = (u: string, seat: number, m: object = {}, b = base) => db(u).ref(`${b}/m/${seat}`).set({ x: 2.3, a: -1, j: -1, w: 800, h: 1, t: 900, k: 0, ...m })
    const ev = (u: string, m: object = {}) => db(u).ref(base + '/e').push({ s: 1, t: 800, k: 0, n: 0, x: 1.9, y: 0.95, u: -11.8, v: 16.2, c: 0, q: 0, ...m })
    await assertSucceeds(mv('bob', 1))
    await assertSucceeds(mv('alice', 2)) // ghế máy
    await assertFails(mv('alice', 1))
    await assertFails(mv('mallory', 2))
    await assertFails(mv('bob', 1, { x: 40 }))
    await assertFails(mv('bob', 1, { t: 9e6 }))
    await assertFails(mv('bob', 1, { zz: 1 }))
    await assertSucceeds(mv('bob', 1, { z: -1.2, b: 1 })) // luật sân thật
    await assertFails(mv('bob', 1, { z: 9, b: 1 }))
    await assertSucceeds(ev('bob', { z: 1.1, r: -6.2 }))
    await assertFails(ev('bob', { z: 1.1, r: -60 }))
    await assertFails(mv('bob', 1, {}, 'gcau/CAULG/rkhac'))
    await assertSucceeds(ev('bob'))
    await assertSucceeds(ev('alice', { s: 2, c: 8 }))
    await assertFails(ev('alice'))
    await assertFails(ev('mallory'))
    await assertFails(ev('bob', { u: -99 }))
    await assertFails(ev('bob', { c: 9 }))
    const fun = (u: string, m: object = {}) => db(u).ref(base + '/e').push({ s: 1, t: 800, f: 4, to: 0, ...m })
    await assertSucceeds(fun('bob'))
    await assertFails(fun('alice'))
    await assertFails(fun('mallory'))
    await assertFails(fun('bob', { f: 7 }))
    await assertFails(fun('bob', { to: 8 }))
    const mine = await db('bob').ref(base + '/e').push({ s: 1, t: 1, k: 0, n: 0, x: 2, y: 1, u: 0, v: 0, c: 0, q: 0 })
    await assertFails(mine.update({ t: 2 })) // không sửa được
    await assertSucceeds(db('mallory').ref('gcau/CAULG').once('value'))
    await assertSucceeds(db('bob').ref('gpresence/CAULG/bob').set(beatStamp(Date.now() - 200_000))) // tab của Bình ngủ, im hơn 3 phút
    await assertSucceeds(mv('alice', 1))
    await assertSucceeds(ev('alice'))
    await assertFails(mv('mallory', 1))
    await assertFails(db('mallory').ref(base).remove())
    await assertSucceeds(db('bob').ref(base).remove())
  })
  it('cướp cờ: mỗi người ghi ghế của mình, đúng trận đang chạy, đúng dạng tin', async () => {
    const g = CuopCo.newState([0, 1, 7], Math.random, { now: Date.now() - 20_000, bots: [7] })
    const bot = { id: 'bot7x', name: 'M', bot: true }
    const room: GRoom = { code: 'CUPCO', kind: 'cuopco', hostId: 'alice', createdAt: 1, status: 'playing', seats: [{ id: 'alice', name: 'A' }, { id: 'bob', name: 'B' }, null, null, null, null, null, bot], opts: { need: 7 }, g }
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('limits/alice').remove())
    await assertSucceeds(db('alice').ref('limits/alice').set(TS))
    await assertSucceeds(db('alice').ref('grooms/CUPCO').set(serializeGRoom({ ...room, status: 'lobby', seats: [room.seats[0], ...Array(7).fill(null)], g: undefined })))
    await assertSucceeds(db('alice').ref('grooms/CUPCO').set(serializeGRoom(room)))
    for (const u of ['alice', 'bob']) await assertSucceeds(db(u).ref('gpresence/CUPCO/' + u).set(TS))
    const base = 'gflag/CUPCO/' + g.rid
    const mv = (u: string, seat: number, m: object = {}, b = base) => db(u).ref(`${b}/m/${seat}`).set({ x: 6.5, y: 4.1, a: 24, v: 8.19, t: 900, k: 0, c: 1, ...m })
    const ev = (u: string, m: object = {}) => db(u).ref(base + '/e').push({ s: 1, t: 800, k: 0, e: 'b', x: 6.5, y: 8.6, o: 0, ...m })
    await assertSucceeds(mv('bob', 1))
    await assertSucceeds(mv('alice', 7)) // ghế máy
    await assertFails(mv('alice', 1))
    await assertFails(mv('mallory', 7))
    await assertFails(mv('bob', 1, { x: 40 }))
    await assertFails(mv('bob', 1, { t: 9e6 }))
    await assertFails(mv('bob', 1, {}, 'gflag/CUPCO/rkhac'))
    await assertSucceeds(ev('bob'))
    await assertSucceeds(ev('alice', { s: 7, e: 'g' }))
    await assertSucceeds(ev('bob', { e: 'm', i: 4 }))
    await assertFails(ev('bob', { e: 'm', i: 40 }))
    await assertFails(ev('alice'))
    await assertFails(ev('bob', { e: 'z' }))
    const mine = await db('bob').ref(base + '/e').push({ s: 1, t: 1, k: 0, e: 'c' })
    await assertFails(mine.set({ s: 1, t: 2, k: 0, e: 'c' })) // không sửa được
    await assertSucceeds(db('bob').ref('gpresence/CUPCO/bob').set(beatStamp(Date.now() - 200_000))) // tab của Bình ngủ, im hơn 3 phút
    await assertSucceeds(mv('alice', 1))
    await assertSucceeds(ev('alice'))
    await assertFails(mv('mallory', 1))
    await assertFails(db('mallory').ref(base).remove())
    await assertSucceeds(db('bob').ref(base).remove())
  })

  it('súng nước: mỗi người ghi ghế của mình, đúng trận đang chạy, đúng dạng tin', async () => {
    const g = SungNuoc.newState([0, 1, 7], Math.random, { now: Date.now() - 20_000, bots: [7], mode: 'team' })
    const bot = { id: 'bot7x', name: 'M', bot: true }
    const room: GRoom = { code: 'NUOCC', kind: 'sungnuoc', hostId: 'alice', createdAt: 1, status: 'playing', seats: [{ id: 'alice', name: 'A' }, { id: 'bob', name: 'B' }, null, null, null, null, null, bot], opts: { minutes: 3, mode: 'team' }, g }
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('limits/alice').remove())
    await assertSucceeds(db('alice').ref('limits/alice').set(TS))
    await assertSucceeds(db('alice').ref('grooms/NUOCC').set(serializeGRoom({ ...room, status: 'lobby', seats: [room.seats[0], ...Array(7).fill(null)], g: undefined })))
    await assertSucceeds(db('alice').ref('grooms/NUOCC').set(serializeGRoom(room)))
    for (const u of ['alice', 'bob']) await assertSucceeds(db(u).ref('gpresence/NUOCC/' + u).set(TS))
    const base = 'gwater/NUOCC/' + g.rid
    const mv = (u: string, seat: number, m: object = {}, b = base) => db(u).ref(`${b}/m/${seat}`).set({ x: 24.7, y: 17.2, a: 31, v: 4.1, f: 63, g: 1, h: 93, w: 40, k: 2, t: 900, ...m })
    const ev = (u: string, m: object = {}) => db(u).ref(base + '/e').push({ s: 1, t: 800, k: 0, e: 'q', x: 6.5, y: 8.6, u: -5.4, v: 0.1, ...m })
    await assertSucceeds(mv('bob', 1))
    await assertSucceeds(mv('alice', 7)) // ghế máy
    await assertFails(mv('alice', 1))
    await assertFails(mv('mallory', 7))
    await assertFails(mv('bob', 1, { x: 40 }))
    await assertFails(mv('bob', 1, { v: 20 }))
    await assertFails(mv('bob', 1, { t: 9e6 }))
    await assertFails(mv('bob', 1, { z: 1 }))
    await assertFails(mv('bob', 1, {}, 'gwater/NUOCC/rkhac'))
    await assertSucceeds(ev('bob'))
    await assertSucceeds(ev('bob', { e: 'u', by: 0, i: 7, u: null, v: null }))
    await assertSucceeds(ev('alice', { s: 7, e: 'n', i: 7 }))
    await assertSucceeds(ev('bob', { e: 'm', i: 5 }))
    await assertFails(ev('alice')) // không khai hộ là Bình bị ướt
    await assertFails(ev('mallory'))
    await assertFails(ev('bob', { e: 'z' }))
    await assertFails(ev('bob', { u: 99 }))
    await assertSucceeds(db('mallory').ref('gwater/NUOCC').once('value'))
    await assertSucceeds(db('bob').ref('gpresence/NUOCC/bob').set(beatStamp(Date.now() - 200_000))) // tab của Bình ngủ, im hơn 3 phút
    await assertSucceeds(mv('alice', 1))
    await assertSucceeds(ev('alice'))
    await assertFails(mv('mallory', 1))
    await assertFails(db('mallory').ref(base).remove())
    await assertSucceeds(db('bob').ref(base).remove())
  })

  it('năm mười: mỗi người ghi ghế của mình, đúng trận đang chạy, đúng dạng tin', async () => {
    const g = NamMuoi.newState([0, 1, 7], Math.random, { now: Date.now() - 40_000, bots: [7] })
    const bot = { id: 'bot7x', name: 'M', bot: true }
    const room: GRoom = { code: 'NAMMU', kind: 'nammuoi', hostId: 'alice', createdAt: 1, status: 'playing', seats: [{ id: 'alice', name: 'A' }, { id: 'bob', name: 'B' }, null, null, null, null, null, bot], opts: { rounds: 3 }, g }
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('limits/alice').remove())
    await assertSucceeds(db('alice').ref('limits/alice').set(TS))
    await assertSucceeds(db('alice').ref('grooms/NAMMU').set(serializeGRoom({ ...room, status: 'lobby', seats: [room.seats[0], ...Array(7).fill(null)], g: undefined })))
    await assertSucceeds(db('alice').ref('grooms/NAMMU').set(serializeGRoom(room)))
    for (const u of ['alice', 'bob']) await assertSucceeds(db(u).ref('gpresence/NAMMU/' + u).set(TS))
    const base = 'ghide/NAMMU/' + g.rid
    const mv = (u: string, seat: number, m: object = {}, b = base) => db(u).ref(`${b}/m/${seat}`).set({ x: 23.7, y: 17.7, a: 24, v: 9.66, t: 900, k: 0, c: 5, ...m })
    const ev = (u: string, m: object = {}) => db(u).ref(base + '/e').push({ s: 1, t: 13_000, k: 0, e: 'p', u: -1, i: 43, ...m })
    await assertSucceeds(mv('bob', 1))
    await assertSucceeds(mv('alice', 7)) // ghế máy
    await assertFails(mv('alice', 1))
    await assertFails(mv('mallory', 7))
    await assertFails(mv('bob', 1, { c: 6 }))
    await assertFails(mv('bob', 1, { t: 9e6 }))
    await assertFails(mv('bob', 1, { z: 1 }))
    await assertFails(mv('bob', 1, {}, 'ghide/NAMMU/rkhac'))
    await assertSucceeds(ev('bob'))
    await assertSucceeds(ev('alice', { s: 7, e: 'h', u: null, i: null }))
    for (const e of ['u', 'c', 'm']) await assertSucceeds(ev('bob', { e, u: null, i: 2 }))
    await assertFails(ev('alice'))
    await assertFails(ev('mallory'))
    await assertFails(ev('bob', { e: 'z' }))
    await assertFails(ev('bob', { u: 8 }))
    await assertSucceeds(db('bob').ref('gpresence/NAMMU/bob').set(beatStamp(Date.now() - 200_000))) // tab của Bình ngủ, im hơn 3 phút
    await assertSucceeds(mv('alice', 1))
    await assertSucceeds(ev('alice'))
    await assertFails(mv('mallory', 1))
    await assertFails(db('mallory').ref(base).remove())
    await assertSucceeds(db('bob').ref(base).remove())
  })

  it('xì dách: không ai đọc được bài úp của người khác', async () => {
    const all = [{ id: 'alice', name: 'A' }, { id: 'bob', name: 'B' }, { id: 'carol', name: 'C' }, { id: 'm1', name: 'M', bot: true }]
    const g = XiDach.newState([0, 1, 2, 3], () => 0.3, { host: 0, now: Date.now(), bots: [3] }) as XDState
    const room: GRoom = { code: 'XIDAC', kind: 'xidach', hostId: 'alice', createdAt: 1, status: 'playing', seats: [...all, null, null, null, null], opts: { rounds: 4 }, g }
    const put = (x: Partial<XDState>) => env.withSecurityRulesDisabled(async (c) => c.database().ref('grooms/XIDAC').set(serializeGRoom({ ...room, g: { ...g, ...x } })))
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('limits/alice').remove())
    await assertSucceeds(db('alice').ref('limits/alice').set(TS))
    await assertSucceeds(db('alice').ref('grooms/XIDAC').set(serializeGRoom({ ...room, status: 'lobby', seats: [room.seats[0], ...Array(7).fill(null)], g: undefined })))
    await assertSucceeds(db('alice').ref('grooms/XIDAC').set(serializeGRoom(room)))
    for (const u of ['alice', 'bob', 'carol']) await assertSucceeds(db(u).ref('gpresence/XIDAC/' + u).set(TS))
    const base = 'gsec/XIDAC/' + g.rid
    const who = { 0: 'alice', 1: 'bob', 2: 'carol', 3: 'bot' }
    const a = Object.fromEntries(Array.from({ length: 40 }, (_, j) => [j, 51 - j]))
    const p: Record<number, Record<number, number>> = {}
    const q: Record<number, { s: number; i: number }> = {}
    for (let k = 0; k < 40; k++) {
      const j = (k * 7) % 40
      ;(p[Math.floor(k / 5)] ??= {})[k % 5] = j
      q[j] = { s: Math.floor(k / 5), i: k % 5 }
    }
    const mix = (u: string, x: object = {}, b = base) => db(u).ref(b).set({ by: u, who, a, ...x })
    const cut = (u: string, x: object = {}) => db(u).ref(base + '/b').set({ by: u, p, q, ...x })
    // chỉ người trong phòng xào được, đúng ván đang chơi, đúng tên từng ghế, không ghi luôn phần kinh
    await assertFails(mix('mallory'))
    await assertFails(mix('alice', { by: 'bob' }))
    await assertFails(mix('alice', { who: { ...who, 1: 'alice' } }))
    await assertFails(mix('alice', { who: { ...who, 1: 'bot' } }))
    await assertFails(mix('alice', { b: { by: 'alice', p, q } }))
    await assertFails(mix('alice', {}, 'gsec/XIDAC/rkhac'))
    await assertFails(cut('bob'))
    await assertSucceeds(mix('alice'))
    await assertFails(mix('alice'))
    await assertFails(mix('bob'))
    // người đã xào không được tự kinh khi còn người khác; không được gom hết lá về ghế mình
    await assertFails(cut('alice'))
    await assertFails(cut('mallory'))
    await assertFails(cut('bob', { q: Object.fromEntries(Object.keys(q).map((j) => [j, { s: 1, i: 0 }])) }))
    await assertSucceeds(cut('bob'))
    await assertFails(cut('carol'))

    const see = (u: string | undefined, path: string) => db(u).ref(base + '/' + path).once('value')
    const own = (u: string, s: number, i: number) => Promise.all([see(u, `b/p/${s}/${i}`), see(u, 'a/' + p[s][i])])
    const shut = async (u: string, s: number, i: number) => {
      await assertFails(see(u, `b/p/${s}/${i}`))
      await assertFails(see(u, 'a/' + p[s][i]))
    }
    for (const u of ['alice', 'bob', 'carol', 'mallory']) {
      for (const x of ['', 'a', 'b', 'b/p', 'b/q', 'b/p/1', 'b/q/' + p[1][0]]) await assertFails(see(u, x))
      await assertSucceeds(see(u, 'by'))
    }
    await shut('bob', 1, 0) // chưa chia
    await put({ phase: 'play', cnt: [2, 2, 3, 2, 0, 0, 0, 0] })
    await assertSucceeds(own('bob', 1, 0))
    await assertSucceeds(own('bob', 1, 1))
    await shut('bob', 1, 2) // chưa rút lá thứ ba
    await assertSucceeds(own('carol', 2, 2))
    for (const u of ['alice', 'carol', 'mallory']) await shut(u, 1, 0)
    await shut('bob', 0, 0)
    // bài của máy: chỉ chủ phòng cầm hộ
    await assertSucceeds(own('alice', 3, 0))
    await shut('bob', 3, 0)
    // người mất kết nối: chỉ được lật giúp khi tới lúc mở bài
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('gpresence/XIDAC/carol').remove())
    await shut('alice', 2, 0)
    await put({ phase: 'open', cnt: [2, 2, 3, 2, 0, 0, 0, 0] })
    await assertSucceeds(own('alice', 2, 0))
    await shut('mallory', 2, 0)
    await shut('alice', 1, 0) // Bình còn ở đó thì tự lật
    // dọn kho: chỉ khi đã sang ván khác
    await assertFails(db('alice').ref(base).remove())
    await assertFails(db('alice').ref(base + '/b').remove())
    await put({ rid: 'r2xmoi' })
    await assertFails(db('mallory').ref(base).remove())
    await assertSucceeds(db('bob').ref(base).remove())
    // một người thật chơi với máy thì được tự xào tự kinh
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('grooms/XIDAC').set(serializeGRoom({ ...room, seats: [all[0], null, null, all[3], null, null, null, null], g })))
    await assertSucceeds(mix('alice', { who: { 0: 'alice', 3: 'bot' } }))
    await assertSucceeds(cut('alice'))

    const nan = (u: string, seat: number, m: object = {}) => db(u).ref('gnan/XIDAC/' + seat).set({ k: 1, i: 1, p: 40, o: 2, e: 0, to: -1, n: 0, ...m })
    await assertSucceeds(nan('alice', 0))
    await assertSucceeds(nan('alice', 3))
    await assertFails(nan('mallory', 0))
    await assertFails(nan('alice', 0, { card: 5 }))
  })

  it('đoán bài hát: chỉ nhạc công của lượt đang diễn gửi được tiếng đàn', async () => {
    const r = () => 0.1
    const lob = DoanNhac.newState([0, 1], r, { now: Date.now(), deck: 'tune' })
    const g = DoanNhac.apply(lob, 0, { t: 'choose', i: 0, now: Date.now() }, r)!
    const room: GRoom = { code: 'DNHAC', kind: 'doannhac', hostId: 'alice', createdAt: 1, status: 'playing', seats: [{ id: 'alice', name: 'A' }, { id: 'bob', name: 'B' }, null, null, null, null, null, null], opts: { rounds: 1, deck: 'tune' }, g: lob }
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('limits/alice').remove())
    await assertSucceeds(db('alice').ref('limits/alice').set(TS))
    await assertSucceeds(db('alice').ref('grooms/DNHAC').set(serializeGRoom({ ...room, status: 'lobby', seats: [room.seats[0], ...Array(7).fill(null)], g: undefined })))
    await assertSucceeds(db('alice').ref('grooms/DNHAC').set(serializeGRoom(room)))
    const send = (u: string, m: object = {}) => db(u).ref('gnotes/DNHAC').push({ k: g.t0, seat: 0, v: 1, n: [60, 62], t: [10, 300], ...m })
    await assertFails(send('alice')) // còn đang chọn bài
    await assertSucceeds(db('alice').ref('grooms/DNHAC').set(serializeGRoom({ ...room, g })))
    await assertSucceeds(send('alice'))
    await assertFails(send('bob'))
    await assertFails(send('bob', { seat: 1 }))
    await assertFails(send('mallory'))
    await assertFails(send('alice', { k: g.t0 - 1 }))
    await assertFails(send('alice', { n: [60, 900] }))
    await assertFails(send('alice', { x: 1 }))
    await assertSucceeds(db('bob').ref('gnotes/DNHAC').once('value'))
    await assertFails(db('mallory').ref('gnotes/DNHAC').remove())
    await assertSucceeds(db('bob').ref('gnotes/DNHAC').remove()) // người trong phòng dọn được để sang lượt
  })

  it('chỉ máy nhập đúng mật khẩu quản trị mới xem được toàn bộ người đang online', async () => {
    const key = (v: unknown) => env.withSecurityRulesDisabled(async (c) => c.database().ref('adminKey').set(v))
    const see = (u?: string) => Promise.all(['presence', 'gpresence'].map((p) => db(u).ref(p).once('value')))
    // chưa đặt mật khẩu: không ai mở được, kể cả ghi giá trị rỗng
    await key(null)
    await assertFails(see('tu'))
    await assertFails(db('tu').ref('admins/tu').set('bat-ky-gi-do'))
    // mật khẩu quá ngắn hoặc không phải chuỗi: coi như chưa đặt
    await key('ngan')
    await assertFails(db('tu').ref('admins/tu').set('ngan'))
    await key(1234567890123)
    await assertFails(db('tu').ref('admins/tu').set(1234567890123))
    await key('mat-khau-rat-dai')
    await assertFails(db('tu').ref('admins/tu').set('sai-mat-khau-roi'))
    await assertFails(see('tu'))
    await assertFails(db('mallory').ref('admins/tu').set('mat-khau-rat-dai')) // mở khoá hộ người khác
    await assertSucceeds(db('tu').ref('admins/tu').set('mat-khau-rat-dai'))
    await assertSucceeds(see('tu'))
    await assertFails(see('mallory'))
    await assertFails(see())
    // không ai đọc hay đổi được mật khẩu, không liệt kê được phòng
    for (const p of ['adminKey', 'admins', 'admins/tu', 'rooms', 'grooms']) await assertFails(db('tu').ref(p).once('value'))
    await assertFails(db('tu').ref('adminKey').set('mat-khau-moi-ne'))
    // đổi mật khẩu thì máy cũ mất quyền; tự khoá lại được
    await key('mat-khau-da-doi')
    await assertFails(see('tu'))
    await assertSucceeds(db('tu').ref('admins/tu').remove())
  })

  for (const [root, pres, seen] of [
    ['rooms', 'presence', 'seen'],
    ['grooms', 'gpresence', 'gseen'],
  ] as const)
    it(`${root}: phòng trống quá 10 phút thì người vào sau được làm mới, còn người hoặc chưa đủ giờ thì không`, async () => {
      const code = 'RENEW'
      const min = 60_000
      const admin = (f: (r: (p: string) => ReturnType<ReturnType<typeof db>['ref']>) => Promise<unknown>) =>
        env.withSecurityRulesDisabled(async (c) => void (await f((p) => c.database().ref(p) as never)))
      const make = (hostId: string, extra: object = {}) => {
        const base = { ...lobby(code, hostId), createdAt: Date.now() - 60 * min, ...extra }
        if (root === 'rooms') return serialize(base as Room)
        const { settings: _s, ...rest } = base
        return serializeGRoom({ ...rest, kind: 'keoco', opts: { v: 1 }, seats: [...base.seats, null, null, null, null] } as GRoom)
      }
      const old = make('alice', { seats: [{ id: 'alice', name: 'A' }, { id: 'bob', name: 'B' }, { id: 'bot2x', name: 'Máy', bot: true }, null] })
      const fresh = { ...make('carol'), resetAt: TS }
      const setup = (ago: number | null, here: string[] = [], patch: object = {}, quiet = 1000, legacy = false) =>
        admin(async (r) => {
          await r(`${root}/${code}`).set({ ...old, status: 'playing', ...patch })
          await r(`${seen}/${code}`).set(ago === null ? null : Date.now() - ago)
          await r(`${pres}/${code}`).set(here.length ? Object.fromEntries(here.map((x) => [x, legacy ? Date.now() - quiet : beatStamp(Date.now() - quiet)])) : null)
        })
      const take = () => db('carol').ref(`${root}/${code}`).set(fresh)
      await setup(9 * min)
      await assertFails(take())
      await setup(11 * min, ['bob'])
      await assertFails(take())
      await setup(11 * min, ['alice'])
      await assertFails(take())
      // trang còn tên nhưng im lặng: 9 phút thì chưa, quá 10 phút thì coi như phòng trống
      await setup(60 * min, ['bob'], {}, 9 * min)
      await assertFails(take())
      // tab bản cũ chưa tải lại (giờ vào không có đuôi 777): tới mốc LEGACY_UNTIL vẫn coi là còn người
      if (Date.now() < LEGACY_UNTIL) {
        await setup(60 * min, ['bob'], {}, 11 * min, true)
        await assertFails(take())
      }
      await setup(60 * min, ['bob'], {}, 11 * min)
      await assertSucceeds(take())
      // người xem không tính là còn thành viên
      await setup(11 * min, ['dave', 'carol'])
      await assertFails(db('carol').ref(`${root}/${code}`).set(make('carol'))) // thiếu mốc làm mới
      await assertFails(db('carol').ref(`${root}/${code}`).set({ ...fresh, hostId: 'dave' }))
      await assertSucceeds(take())
      // vừa được làm mới thì người khác không giành lại được
      await assertFails(db('dave').ref(`${root}/${code}`).set({ ...make('dave'), resetAt: TS }))
      // phòng từ bản cũ chưa có mốc: tính theo lúc tạo
      await setup(null)
      await assertSucceeds(take())
      await setup(null, [], { createdAt: Date.now() - 5 * min })
      await assertFails(take())
      // mốc rời phòng: chỉ thành viên ghi, đúng giờ máy chủ
      await setup(11 * min)
      await assertFails(db('mallory').ref(`${seen}/${code}`).set(TS))
      await assertFails(db('bob').ref(`${seen}/${code}`).set(5))
      await assertSucceeds(db('bob').ref(`${seen}/${code}`).set(TS))
      await assertSucceeds(db('bob').ref(`${seen}/${code}`).onDisconnect().set(TS))

      // phòng chờ: người mới ngồi được vào ghế người đã mất kết nối, trừ ghế chủ phòng và ghế máy
      const sit = (i: number) => db('carol').ref(`${root}/${code}`).set({ ...old, seats: { ...old.seats, [i]: { id: 'carol', name: 'C' } } })
      await setup(0, ['bob'], { status: 'lobby' })
      await assertFails(sit(1))
      await assertFails(sit(0))
      await assertFails(sit(2))
      await setup(0, ['bob'], { status: 'lobby' }, 2 * min)
      await assertFails(sit(1))
      await setup(0, ['bob'], { status: 'lobby' }, 4 * min)
      await assertSucceeds(sit(1))
      await setup(0, [], { status: 'lobby' })
      await assertFails(sit(0))
      await assertSucceeds(sit(1))
    })

  it('lượt chơi: chỉ người trong phòng đang chơi được cộng, mỗi lần đúng 1', async () => {
    const r = lobby('PLAYA', 'alice')
    r.seats[1] = { id: 'bob', name: 'Bob' }
    await createAs('alice', { ...r, seats: [r.seats[0], null, null, null] })
    const add = (u: string, n: number, kind = 'cangua', code = 'PLAYA') =>
      db(u).ref().update({ ['playlimit/' + u]: { t: TS, code }, [`plays/${kind}/20809`]: n })
    const rest = (u: string) => env.withSecurityRulesDisabled(async (c) => c.database().ref('playlimit/' + u).remove())
    await assertFails(add('alice', 1)) // còn ở phòng chờ
    await env.withSecurityRulesDisabled(async (c) => c.database().ref('rooms/PLAYA').set(serialize({ ...r, status: 'playing' })))
    await assertFails(db('alice').ref('plays/cangua/20809').set(1)) // không kèm mốc giới hạn
    await assertFails(add('mallory', 1))
    await assertFails(add('alice', 5))
    await assertFails(add('alice', 1, 'keoco')) // sai game
    await assertSucceeds(add('alice', 1))
    await assertFails(add('alice', 2)) // quá nhanh
    await rest('alice')
    await assertFails(add('alice', 1)) // không cộng
    await assertSucceeds(add('alice', 2))
    await assertFails(db('alice').ref('plays').once('value'))
    // game trong sảnh
    await env.withSecurityRulesDisabled(async (c) =>
      c.database().ref('grooms/PLAYB').set({ code: 'PLAYB', kind: 'keoco', hostId: 'bob', status: 'playing', seats: { 0: { id: 'bob', name: 'B' } }, opts: { v: 1 } }),
    )
    await assertFails(add('bob', 3, 'cangua', 'PLAYB'))
    await assertSucceeds(add('bob', 1, 'keoco', 'PLAYB'))
  })

  it('presence và hiệu ứng chỉ cho chính mình, đúng định dạng', async () => {
    await createAs('alice', lobby('EEEEE', 'alice'))
    await assertSucceeds(db('alice').ref('presence/EEEEE/alice').set(TS))
    await assertFails(db('alice').ref('presence/EEEEE/bob').set(TS))
    await assertFails(db('alice').ref('presence/EEEEE/alice').set(Date.now() + 600_000)) // không hẹn trước giờ có mặt
    await assertFails(db('alice').ref('presence/EEEEE/alice').set('x'.repeat(100)))
    await assertSucceeds(db('bob').ref('fx/EEEEE').set({ e: '🎉', by: 'Bob', t: TS, id: 'abc' }))
    await assertFails(db('bob').ref('fx/EEEEE').set({ e: '🎉', by: 'Bob', t: TS, id: 'abc', junk: 1 }))
    await assertFails(db('bob').ref('fx/NOROOM').set({ e: '🎉', by: 'Bob', t: TS, id: 'abc' }))
    await assertFails(db('bob').ref('junk').set('x'))
  })
})
