import json
def member(d):
    return "(" + " || ".join([f"{d}.child('hostId').val() === auth.uid"] + [f"{d}.child('seats/{i}/id').val() === auth.uid" for i in range(6)]) + ")"
def seated(d):
    return "(" + " || ".join([f"{d}.child('seats/{i}/id').val() === auth.uid" for i in range(6)]) + ")"
# còn có mặt = có tên và đã báo "vẫn ở đây" trong 3 phút (SIGNAL_MS trong src/net/life.ts)
def here(pres, sid, ms=180000):
    p = f"root.child('{pres}/' + $code + '/' + {sid})"
    # tab bản cũ chưa tải lại chỉ ghi giờ vào một lần (không có đuôi 777): coi là còn ở đây tới LEGACY_UNTIL
    return f"({p}.exists() && ({p}.val() > now - {ms} || (now < 1797980400000 && {p}.val() % 1000 !== 777)))"
# ghế giữ nguyên, hoặc mình vào ghế trống, hoặc mình vào ghế của người đã mất kết nối (trừ chủ phòng và ghế máy)
def keeps(n, pres):
    return " && ".join([f"(newData.child('seats/{i}/id').val() === data.child('seats/{i}/id').val() || (newData.child('seats/{i}/id').val() === auth.uid && (data.child('seats/{i}/id').val() === null || (data.child('seats/{i}/bot').val() !== true && data.child('seats/{i}/id').val() !== data.child('hostId').val() && !{here(pres, f"data.child('seats/{i}/id').val()")}))))" for i in range(n)])
# phòng không còn thành viên nào quá 10 phút (EMPTY_MS trong src/net/life.ts): người vào sau được làm mới phòng, làm chủ phòng
def renew(n, pres, seen):
    ids = ["data.child('hostId').val()"] + [f"data.child('seats/{i}/id').val()" for i in range(n)]
    empty = " && ".join([f"({x} === null || {x} === auth.uid || !{here(pres, x, 600000)})" for x in ids])
    last = f"root.child('{seen}/' + $code)"
    old = f"(({last}.exists() && {last}.val() < now - 600000) || (!{last}.exists() && data.child('createdAt').val() < now - 600000))"
    return ("(data.exists() && newData.child('hostId').val() === auth.uid && newData.child('status').val() === 'lobby' && newData.child('resetAt').val() === now && "
            "(!data.child('resetAt').exists() || data.child('resetAt').val() < now - 600000) && " + old + " && " + empty + ")")
keep = keeps(6, 'presence')
join = ("(data.child('status').val() === 'lobby' && newData.child('status').val() === 'lobby' && "
        "newData.child('hostId').val() === data.child('hostId').val() && " + seated('newData') + " && " + keep + ")")
create = "(!data.exists() && newData.child('hostId').val() === auth.uid && newData.child('status').val() === 'lobby' && root.child('limits/' + auth.uid).val() > now - 15000)"
update = "(data.exists() && (" + member('data') + " || " + join + "))"
fresh = renew(6, 'presence', 'seen')
num = {".validate": "newData.isNumber()"}
small = lambda lo, hi: {".validate": f"newData.isNumber() && newData.val() >= {lo} && newData.val() <= {hi}"}
no = {".validate": False}
idx = lambda n: f"$k.matches(/^[0-9]{{1,{n}}}$/)"
game = {
  ".validate": "newData.hasChildren(['horses', 'turn', 'phase', 'seq'])",
  "horses": {"$s": {".validate": "$s.matches(/^[0-5]$/)", "$h": {".validate": "$h.matches(/^[0-3]$/) && newData.isNumber() && newData.val() >= -1 && newData.val() <= 120"}}},
  "turn": small(0, 5),
  "phase": {".validate": "newData.isString() && newData.val().matches(/^(roll|move|over)$/)"},
  "rem": {"$k": {".validate": idx(1) + " && newData.isNumber() && newData.val() >= 1 && newData.val() <= 12"}},
  "bonus": {".validate": "newData.isBoolean()"},
  "hands": {"$s": {".validate": "$s.matches(/^[0-5]$/)", "$k": {".validate": idx(1) + " && newData.isString() && newData.val().matches(/^(shield|boost|reroll|swap)$/)"}}},
  "shields": {"$k": {".validate": "$k.matches(/^[0-5]$/) && newData.isBoolean()"}},
  "kicks": {"$k": {".validate": "$k.matches(/^[0-5]$/) && newData.isNumber()"}},
  "winner": small(-1, 5),
  "seq": num,
  "turnStartedAt": num,
  "log": {"$k": {".validate": idx(2) + " && newData.isString() && newData.val().length <= 300"}},
  "lastCard": {"seat": small(0, 5), "card": {".validate": "newData.isString() && newData.val().length <= 10"}, "horse": small(0, 3), "seq": num, "$o": no},
  "lastRoll": {"seat": small(0, 5), "value": small(0, 12), "value2": small(0, 12), "seq": num, "$o": no},
  "lastMove": {"seat": small(0, 5), "horse": small(0, 3), "from": num, "to": num, "seq": num,
               "kicked": {"seat": small(0, 5), "horse": small(0, 3), "from": num, "$o": no}, "$o": no},
  "$o": no,
}
room = {
  ".read": "auth != null",
  ".write": "auth != null && newData.exists() && (" + create + " || " + update + " || " + fresh + ")",
  ".validate": "$code.matches(/^[A-Z0-9]{4,8}$/) && newData.hasChildren(['code', 'hostId', 'status', 'seats', 'settings']) && newData.child('code').val() === $code",
  "code": {".validate": "newData.isString()"},
  "hostId": {".validate": "newData.isString() && newData.val().length <= 64"},
  "createdAt": num,
  "resetAt": num,
  "status": {".validate": "newData.isString() && newData.val().matches(/^(lobby|playing|over)$/)"},
  "settings": {"$k": {".validate": "$k.length <= 24 && (newData.isBoolean() || (newData.isNumber() && newData.val() >= 0 && newData.val() <= 600))"}},
  "seats": {"$k": {
    ".validate": "$k.matches(/^[0-5]$/) && (newData.val() === false || newData.hasChildren(['id', 'name']))",
    "id": {".validate": "newData.isString() && newData.val().length <= 64"},
    "name": {".validate": "newData.isString() && newData.val().length <= 40"},
    "bot": {".validate": "newData.isBoolean()"},
    "$o": no}},
  "game": game,
  "$o": no,
}
def gmember(d):
    return "(" + " || ".join([f"{d}.child('hostId').val() === auth.uid"] + [f"{d}.child('seats/{i}/id').val() === auth.uid" for i in range(8)]) + ")"
def gseated(d):
    return "(" + " || ".join([f"{d}.child('seats/{i}/id').val() === auth.uid" for i in range(8)]) + ")"
gkeep = keeps(8, 'gpresence')
gjoin = ("(data.child('status').val() === 'lobby' && newData.child('status').val() === 'lobby' && "
         "newData.child('hostId').val() === data.child('hostId').val() && newData.child('kind').val() === data.child('kind').val() && " + gseated('newData') + " && " + gkeep + ")")
gcreate = "(!data.exists() && newData.child('hostId').val() === auth.uid && newData.child('status').val() === 'lobby' && root.child('limits/' + auth.uid).val() > now - 15000)"
gupdate = "(data.exists() && (" + gmember('data') + " || " + gjoin + "))"
gfresh = renew(8, 'gpresence', 'gseen')
groom = {
  ".read": "auth != null",
  ".write": "auth != null && newData.exists() && (" + gcreate + " || " + gupdate + " || " + gfresh + ")",
  ".validate": "$code.matches(/^[A-Z0-9]{4,8}$/) && newData.hasChildren(['code', 'kind', 'hostId', 'status', 'seats', 'opts']) && newData.child('code').val() === $code && (!data.exists() || newData.child('kind').val() === data.child('kind').val())",
  "code": {".validate": "newData.isString()"},
  "kind": {".validate": "newData.isString() && newData.val().matches(/^(oanquan|homot|vedoan|baucua|masoi|keoco|doannhac|noitu|giandiep|datbom|tatlon|baobo|tiphu|covua|bancung|cotuong|caulong|cuopco|banbi|sungnuoc|nammuoi|xidach|caro|loto)$/)"},
  "hostId": {".validate": "newData.isString() && newData.val().length <= 64"},
  "createdAt": num,
  "resetAt": num,
  "status": {".validate": "newData.isString() && newData.val().matches(/^(lobby|playing|over)$/)"},
  "opts": {"$k": {".validate": "$k.length <= 24 && (newData.isBoolean() || newData.isNumber() || (newData.isString() && newData.val().length <= 40))"}},
  "seats": {"$k": {
    ".validate": "$k.matches(/^[0-7]$/) && (newData.val() === false || newData.hasChildren(['id', 'name']))",
    "id": {".validate": "newData.isString() && newData.val().length <= 64"},
    "name": {".validate": "newData.isString() && newData.val().length <= 40"},
    "bot": {".validate": "newData.isBoolean()"},
    "$o": no}},
  "g": {".validate": "newData.hasChildren()"},
  "$o": no,
}

# nhạc công của lượt đang diễn (đoán bài hát)
gplayer = "auth != null && !data.exists() && newData.exists() && (" + " || ".join([f"(root.child('grooms/' + $code + '/g/performer').val() === {i} && root.child('grooms/' + $code + '/seats/{i}/id').val() === auth.uid)" for i in range(8)]) + ")"
gturn = "root.child('grooms/' + $code + '/g/phase').val() === 'play' && newData.child('k').val() === root.child('grooms/' + $code + '/g/t0').val() && newData.child('seat').val() === root.child('grooms/' + $code + '/g/performer').val()"

# quản trị: máy nào ghi đúng adminKey (đặt tay trong Firebase Console, không ai đọc được) thì xem được danh sách người đang online.
# Đổi hoặc xoá adminKey là mọi máy đã mở khoá mất quyền ngay.
goodkey = "root.child('adminKey').isString() && root.child('adminKey').val().length >= 10"
admin = "auth != null && " + goodkey + " && root.child('admins/' + auth.uid).val() === root.child('adminKey').val()"

# đặt bom: ghế nào do máy của người đó ghi; ghế máy hoặc ghế mất kết nối thì ai trong phòng cũng ghi thay được
def bpilot(seat):
    sid = "root.child('grooms/' + $code + '/seats/' + " + seat + " + '/id').val()"
    return "(" + sid + " === auth.uid || (" + sid + " !== null && !" + here('gpresence', sid) + " && " + gmember("root.child('grooms/' + $code)") + "))"
bround = "root.child('grooms/' + $code + '/g/rid').val() === $rid"
btime = {".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= now - root.child('grooms/' + $code + '/g/t0').val() + 2000"}

# xì dách, kho bài kín. a = 40 lá đã xào (máy xào ghi), b = cách chia 40 lá đó cho từng ghế (máy KHÁC ghi lúc kinh bài).
# Người xào biết lá thứ mấy là gì nhưng không biết nó về tay ai, người kinh thì ngược lại, nên không ai biết bài người khác.
# p[ghế][lá] = số thứ tự trong a, q = chiều ngược lại để luật kiểm tra được chủ của từng lá.
xroom = "root.child('grooms/' + $code)"
xsec = "root.child('gsec/' + $code + '/' + $rid)"
xmember = gmember(xroom)
def xwho(seat):
    return xsec + ".child('who/' + " + seat + ").val()"
# chủ bài; bài của máy thì máy chủ phòng cầm hộ; người mất kết nối thì chỉ được lật giúp lúc phải mở bài
def xsee(seat):
    w = xwho(seat)
    host = xroom + ".child('hostId').val()"
    return (f"({w} === auth.uid || ({w} === 'bot' && ({host} === auth.uid || (!{here('gpresence', host)} && {xmember}))) || "
            f"({w} !== null && {w} !== 'bot' && !{here('gpresence', w)} && ({xroom}.child('g/phase').val() === 'open' || {xroom}.child('g/seen/' + {seat}).val() > 0) && {xmember}))")
xcount = lambda seat: xroom + ".child('g/cnt/' + " + seat + ").val()"
xdealt = "(" + " || ".join([f"($i === '{i}' && {xcount('$seat')} > {i})" for i in range(5)]) + ")"
# máy đã xào thì không được kinh, trừ khi trong ván không còn người thật nào khác đang ở đó
xothers = " && ".join([f"({xwho(repr(str(i)))} === null || {xwho(repr(str(i)))} === 'bot' || {xwho(repr(str(i)))} === auth.uid || !{here('gpresence', xwho(repr(str(i))))})" for i in range(8)])

# lượt chơi: ai trong phòng vừa bắt đầu ván thì được cộng đúng 1, mỗi người cách nhau ít nhất 3 giây
plim = "newData.parent().parent().parent().child('playlimit/' + auth.uid)"
proom = lambda branch: "root.child('" + branch + "/' + " + plim + ".child('code').val())"
pstart = ("auth != null && newData.exists() && " + plim + ".child('t').val() === now && ("
  "($kind === 'cangua' && " + proom('rooms') + ".child('status').val() === 'playing' && " + member(proom('rooms')) + ") || "
  "(" + proom('grooms') + ".child('kind').val() === $kind && " + proom('grooms') + ".child('status').val() === 'playing' && " + gmember(proom('grooms')) + "))")

rules = {"rules": {
  ".read": False, ".write": False,
  "adminKey": {".read": False, ".write": False},
  "admins": {"$uid": {".write": "auth != null && $uid === auth.uid && (!newData.exists() || (" + goodkey + " && newData.val() === root.child('adminKey').val()))"}},
  "plays": {".read": admin, "$kind": {"$day": {".write": pstart,
     ".validate": "$day.matches(/^[0-9]{5}$/) && ((!data.exists() && newData.val() === 1) || (data.exists() && newData.val() === data.val() + 1))"}}},
  "playlimit": {"$uid": {".write": "auth != null && $uid === auth.uid && newData.exists()",
     ".validate": "newData.hasChildren(['t', 'code']) && (!data.exists() || now - data.child('t').val() > 3000)",
     "t": {".validate": "newData.val() === now"},
     "code": {".validate": "newData.isString() && newData.val().matches(/^[A-Z0-9]{4,8}$/)"},
     "$o": no}},
  "rooms": {"$code": room},
  "presence": {".read": admin, "$code": {".read": "auth != null",
     "$pid": {".write": "auth != null && $pid === auth.uid", ".validate": "!newData.exists() || (newData.isNumber() && newData.val() <= now)"}}},
  # lúc gần nhất còn thành viên trong phòng
  "seen": {"$code": {".read": "auth != null", ".write": "auth != null && newData.exists() && " + member("root.child('rooms/' + $code)"), ".validate": "newData.val() === now"}},
  "gseen": {"$code": {".read": "auth != null", ".write": "auth != null && newData.exists() && " + gmember("root.child('grooms/' + $code)"), ".validate": "newData.val() === now"}},
  "fx": {"$code": {".read": "auth != null",
     ".write": "auth != null && newData.exists() && root.child('rooms/' + $code).exists()",
     ".validate": "newData.hasChildren(['e', 'by', 't', 'id'])",
     "e": {".validate": "newData.isString() && newData.val().length <= 8"},
     "by": {".validate": "newData.isString() && newData.val().length <= 40"},
     "t": num,
     "id": {".validate": "newData.isString() && newData.val().length <= 16"},
     "$o": no}},
  "chat": {"$code": {".read": "auth != null",
     "$id": {".write": "auth != null && !data.exists() && newData.exists() && " + member("root.child('rooms/' + $code)"),
       ".validate": "$id.length <= 24 && newData.hasChildren(['uid', 'by', 'text', 't']) && newData.child('t').val() === now && newData.parent().parent().parent().child('chatlimit/' + auth.uid).val() === now",
       "uid": {".validate": "newData.val() === auth.uid"},
       "by": {".validate": "newData.isString() && newData.val().length <= 40"},
       "text": {".validate": "newData.isString() && newData.val().length >= 1 && newData.val().length <= 200"},
       "t": num,
       "$o": no}}},
  "grooms": {"$code": groom},
  "gpresence": {".read": admin, "$code": {".read": "auth != null",
     "$pid": {".write": "auth != null && $pid === auth.uid", ".validate": "!newData.exists() || (newData.isNumber() && newData.val() <= now)"}}},
  "gchat": {"$code": {".read": "auth != null",
     "$id": {".write": "auth != null && !data.exists() && newData.exists() && (" + gmember("root.child('grooms/' + $code)") + " || root.child('gfan/' + $code + '/' + auth.uid).exists())",
       ".validate": "$id.length <= 24 && newData.hasChildren(['uid', 'by', 'text', 't']) && newData.child('t').val() === now && newData.parent().parent().parent().child('chatlimit/' + auth.uid).val() === now",
       "uid": {".validate": "newData.val() === auth.uid"},
       "by": {".validate": "newData.isString() && newData.val().length <= 40"},
       "text": {".validate": "newData.isString() && newData.val().length >= 1 && newData.val().length <= 200"},
       "t": num,
       "$o": no}}},
  "gstrokes": {"$code": {".read": "auth != null",
     ".write": "auth != null && !newData.exists() && " + gmember("root.child('grooms/' + $code)"),
     "$k": {".write": "auth != null && " + gmember("root.child('grooms/' + $code)"),
       ".validate": "$k.length <= 24 && newData.hasChildren(['id', 'seat', 'color', 'size', 'tool', 'pts', 'k'])",
       "id": {".validate": "newData.isString() && newData.val().length <= 48"},
       "k": {".validate": "newData.isString() && newData.val().length <= 16"},
       "seat": small(0, 7),
       "color": {".validate": "newData.isString() && newData.val().length <= 16"},
       "size": small(1, 120),
       "tool": {".validate": "newData.isString() && newData.val().matches(/^(pen|eraser|fill)$/)"},
       "pts": {"$i": {".validate": "$i.matches(/^[0-9]{1,3}$/) && newData.isNumber() && newData.val() >= 0 && newData.val() <= 1000"}},
       "$o": no}}},
  # khán đài cờ tướng: ai trong phòng cũng giữ một mẩu tin của riêng mình (cổ vũ, đoán nước, thả cảm xúc)
  "gfan": {"$code": {".read": "auth != null",
     "$uid": {".write": "auth != null && $uid === auth.uid && newData.exists() && root.child('grooms/' + $code + '/kind').val() === 'cotuong'",
       ".validate": "newData.hasChildren(['n'])",
       "n": {".validate": "newData.isString() && newData.val().length <= 40"},
       "s": small(-1, 1), "g": num, "k": small(0, 9999), "f": small(0, 89), "t": small(0, 89), "p": small(0, 9999),
       "e": small(0, 30), "x": num, "v": small(-1, 1), "w": num,
       "$o": no}}},
  # công kéo (kéo co): chỉ chủ ghế ghi, đúng hiệp đang chạy, chỉ tăng và không nhanh hơn mức người thật
  "gpull": {"$code": {".read": "auth != null",
     "$seat": {".write": "auth != null && newData.exists() && root.child('grooms/' + $code + '/seats/' + $seat + '/id').val() === auth.uid",
       ".validate": "$seat.matches(/^[0-7]$/) && newData.hasChildren(['k', 'w', 'f']) && newData.child('k').val() === root.child('grooms/' + $code + '/g/t0').val() && (data.child('k').val() !== newData.child('k').val() || newData.child('w').val() >= data.child('w').val())",
       "k": num,
       "w": {".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= (now - newData.parent().child('k').val()) / 1000 * 1.5 + 1"},
       "f": small(0, 1.5),
       "$o": no}}},
  # nhảy bao bố: cú nhảy mới nhất của từng ghế, x + d không vượt quá quãng đường nhanh nhất có thể (tính cả lò xo và pháo)
  "gsack": {"$code": {".read": "auth != null",
     "$seat": {".write": "auth != null && newData.exists() && " + bpilot("$seat"),
       ".validate": "$seat.matches(/^[0-7]$/) && newData.hasChildren(['k', 'n', 't', 'x', 'd', 'o', 'c', 'i']) && newData.child('k').val() === root.child('grooms/' + $code + '/g/t0').val() && root.child('grooms/' + $code + '/g/phase').val() === 'race' && (data.child('k').val() !== newData.child('k').val() || newData.child('n').val() >= data.child('n').val()) && newData.child('x').val() + newData.child('d').val() <= newData.child('t').val() / 1000 * 4.5 + 16",
       "k": num, "n": small(0, 400), "t": btime, "x": small(0, 64), "d": small(0, 9), "o": small(0, 6), "c": small(0, 5), "i": small(0, 9), "e": small(0, 9999),
       "p": {"$i": {".validate": "$i.matches(/^[0-5]$/) && newData.hasChildren(['o', 'x', 't'])", "o": small(0, 7), "x": small(0, 60), "t": btime, "w": small(0, 3), "$o": no}},
       "$o": no}}},
  # bắn bi: hướng ngắm và cảm xúc mới nhất của từng ghế, chỉ để nhìn, không ảnh hưởng điểm
  "gbi": {"$code": {".read": "auth != null",
     "$seat": {".write": "auth != null && newData.exists() && " + bpilot("$seat"),
       ".validate": "$seat.matches(/^[0-5]$/) && newData.hasChildren(['k', 'a', 'p', 'x', 'e', 'n']) && root.child('grooms/' + $code + '/kind').val() === 'banbi'",
       "k": small(0, 9999), "a": small(-7, 7), "p": small(0, 1), "x": small(0, 100), "e": small(0, 9), "n": small(0, 99999),
       "$o": no}}},
  # tiếng đàn (đoán bài hát): chỉ nhạc công của lượt đang diễn được ghi, gói đã gửi không sửa được
  "gnotes": {"$code": {".read": "auth != null",
     ".write": "auth != null && !newData.exists() && " + gmember("root.child('grooms/' + $code)"),
     "$k": {".write": gplayer,
       ".validate": "$k.length <= 24 && newData.hasChildren(['k', 'seat', 'v', 'n', 't']) && " + gturn,
       "k": num,
       "seat": small(0, 7),
       "v": small(0, 9),
       "n": {"$i": {".validate": "$i.matches(/^[0-9]{1,2}$/) && newData.isNumber() && newData.val() >= 36 && newData.val() <= 100"}},
       "t": {"$i": {".validate": "$i.matches(/^[0-9]{1,2}$/) && newData.isNumber() && newData.val() >= 0 && newData.val() <= 100000"}},
       "$o": no}}},
  # đặt bom: m = tin di chuyển mới nhất của từng ghế, e = nhật ký sự kiện của hiệp (đã ghi thì không sửa được)
  "gbomb": {"$code": {".read": "auth != null",
     "$rid": {".write": "auth != null && !newData.exists() && " + gmember("root.child('grooms/' + $code)"),
       ".validate": "$rid.length <= 16",
       "m": {"$seat": {".write": "auth != null && newData.exists() && " + bround + " && " + bpilot("$seat"),
         ".validate": "$seat.matches(/^[0-3]$/) && newData.hasChildren(['x', 'y', 'd', 'q', 'n', 'v', 't'])",
         "x": small(-1, 13), "y": small(-1, 11), "d": small(-1, 3), "q": small(0, 1), "n": small(0, 1), "v": small(0, 9), "t": btime,
         "$o": no}},
       "e": {"$id": {".write": "auth != null && !data.exists() && newData.exists() && " + bround + " && " + bpilot("newData.child('s').val()"),
         ".validate": "$id.length <= 24 && newData.hasChildren(['s', 't', 'y', 'c'])",
         "s": small(0, 3), "t": btime,
         "y": {".validate": "newData.isString() && newData.val().matches(/^[bkphd]$/)"},
         "c": small(0, 142), "r": small(1, 7), "g": small(1, 1),
         "b": {".validate": "newData.isString() && newData.val().length <= 24"},
         "to": small(0, 142), "by": small(-1, 3),
         "$o": no}},
       "$o": no}}},
  # tạt lon: như đặt bom, m = tin di chuyển, e = nhật ký ném, nhặt, bắt
  "glon": {"$code": {".read": "auth != null",
     "$rid": {".write": "auth != null && !newData.exists() && " + gmember("root.child('grooms/' + $code)"),
       ".validate": "$rid.length <= 16",
       "m": {"$seat": {".write": "auth != null && newData.exists() && " + bround + " && " + bpilot("$seat"),
         ".validate": "$seat.matches(/^[0-5]$/) && newData.hasChildren(['x', 'y', 'a', 'v', 't', 'k', 'c'])",
         "x": small(0, 13), "y": small(0, 11), "a": small(-1, 31), "v": small(0, 12), "k": small(0, 999), "c": small(0, 1), "t": btime,
         "$o": no}},
       "e": {"$id": {".write": "auth != null && !data.exists() && newData.exists() && " + bround + " && " + bpilot("newData.child('s').val()"),
         ".validate": "$id.length <= 24 && newData.hasChildren(['s', 't', 'k', 'e'])",
         "s": small(0, 5), "t": btime, "k": small(0, 999),
         "e": {".validate": "newData.isString() && newData.val().matches(/^[qnsmldkb]$/)"},
         "i": small(0, 1), "x": small(0, 13), "y": small(0, 11), "u": small(-12, 25), "v": small(-12, 25),
         "$o": no}},
       "$o": no}}},
  # cầu lông: như tạt lon, m = tin di chuyển, e = nhật ký cú đánh
  "gcau": {"$code": {".read": "auth != null",
     "$rid": {".write": "auth != null && !newData.exists() && " + gmember("root.child('grooms/' + $code)"),
       ".validate": "$rid.length <= 16",
       "m": {"$seat": {".write": "auth != null && newData.exists() && " + bround + " && " + bpilot("$seat"),
         ".validate": "$seat.matches(/^[0-7]$/) && newData.hasChildren(['x', 'a', 'j', 'w', 'h', 't', 'k'])",
         "x": small(-7, 7), "a": small(-1, 1), "j": small(-1, 100000000), "w": small(-1, 100000000), "h": small(0, 1), "k": small(0, 99), "t": btime,
         "z": small(-4, 4), "b": small(-1, 1), # luật sân thật: vị trí và hướng chạy theo bề ngang
         "$o": no}},
       "e": {"$id": {".write": "auth != null && !data.exists() && newData.exists() && " + bround + " && " + bpilot("newData.child('s').val()"),
         ".validate": "$id.length <= 24 && (newData.hasChildren(['s', 't', 'k', 'n', 'x', 'y', 'u', 'v', 'c', 'q']) || newData.hasChildren(['s', 't', 'f', 'to']))",
         "s": small(0, 7), "t": btime, "k": small(0, 99), "n": small(0, 999),
         "f": small(0, 6), "to": small(-1, 7), # cảm xúc, ném cà chua, tặng hoa, cổ vũ
         "x": small(-7, 7), "y": small(0, 4), "u": small(-45, 45), "v": small(-45, 45), "c": small(0, 8), "q": small(0, 1),
         "z": small(-5, 5), "r": small(-45, 45), # luật sân thật: chỗ chạm và vận tốc theo bề ngang
         "$o": no}},
       "$o": no}}},
  # cướp cờ: như tạt lon, m = tin di chuyển, e = nhật ký giật cờ, về vạch, bị chạm, hò reo, ném bột, chuyền, trêu
  "gflag": {"$code": {".read": "auth != null",
     "$rid": {".write": "auth != null && !newData.exists() && " + gmember("root.child('grooms/' + $code)"),
       ".validate": "$rid.length <= 16",
       "m": {"$seat": {".write": "auth != null && newData.exists() && " + bround + " && " + bpilot("$seat"),
         ".validate": "$seat.matches(/^[0-7]$/) && newData.hasChildren(['x', 'y', 'a', 'v', 't', 'k', 'c'])",
         "x": small(0, 14), "y": small(0, 9), "a": small(-1, 31), "v": small(0, 9), "k": small(0, 99), "c": small(0, 1), "t": btime,
         "$o": no}},
       "e": {"$id": {".write": "auth != null && !data.exists() && newData.exists() && " + bround + " && " + bpilot("newData.child('s').val()"),
         ".validate": "$id.length <= 24 && newData.hasChildren(['s', 't', 'k', 'e'])",
         "s": small(0, 7), "t": btime, "k": small(0, 99),
         "e": {".validate": "newData.isString() && newData.val().matches(/^[ghbcrupm]$/)"},
         "x": small(0, 14), "y": small(0, 9), "o": small(0, 7), "i": small(0, 9),
         "$o": no}},
       "$o": no}}},
  # súng nước: như đặt bom, m = tin di chuyển và hướng súng, e = nhật ký ướt sũng, nhặt đồ, ném bóng
  "gwater": {"$code": {".read": "auth != null",
     "$rid": {".write": "auth != null && !newData.exists() && " + gmember("root.child('grooms/' + $code)"),
       ".validate": "$rid.length <= 16",
       "m": {"$seat": {".write": "auth != null && newData.exists() && " + bround + " && " + bpilot("$seat"),
         ".validate": "$seat.matches(/^[0-7]$/) && newData.hasChildren(['x', 'y', 'a', 'v', 'f', 'g', 'h', 'w', 'k', 't'])",
         "x": small(0, 26), "y": small(0, 18), "a": small(-1, 31), "v": small(0, 6), "f": small(0, 63), "g": small(0, 1), "h": small(0, 100), "w": small(0, 100), "k": small(0, 999), "t": btime,
         "$o": no}},
       "e": {"$id": {".write": "auth != null && !data.exists() && newData.exists() && " + bround + " && " + bpilot("newData.child('s').val()"),
         ".validate": "$id.length <= 24 && newData.hasChildren(['s', 't', 'k', 'e'])",
         "s": small(0, 7), "t": btime, "k": small(0, 999),
         "e": {".validate": "newData.isString() && newData.val().matches(/^[unqm]$/)"},
         "by": small(0, 7), "i": small(0, 9), "x": small(0, 26), "y": small(0, 18), "u": small(-7, 33), "v": small(-7, 25),
         "$o": no}},
       "$o": no}}},
  # năm mười: như tạt lon, m = tin di chuyển (c = dáng đang giả), e = nhật ký chỉ mặt, về gốc, gõ đồ, trêu, cà chua, cảm xúc
  "ghide": {"$code": {".read": "auth != null",
     "$rid": {".write": "auth != null && !newData.exists() && " + gmember("root.child('grooms/' + $code)"),
       ".validate": "$rid.length <= 16",
       "m": {"$seat": {".write": "auth != null && newData.exists() && " + bround + " && " + bpilot("$seat"),
         ".validate": "$seat.matches(/^[0-7]$/) && newData.hasChildren(['x', 'y', 'a', 'v', 't', 'k', 'c'])",
         "x": small(0, 24), "y": small(0, 18), "a": small(-1, 31), "v": small(0, 12), "k": small(0, 99), "c": small(0, 5), "t": btime,
         "$o": no}},
       "e": {"$id": {".write": "auth != null && !data.exists() && newData.exists() && " + bround + " && " + bpilot("newData.child('s').val()"),
         ".validate": "$id.length <= 24 && newData.hasChildren(['s', 't', 'k', 'e'])",
         "s": small(0, 7), "t": btime, "k": small(0, 99),
         "e": {".validate": "newData.isString() && newData.val().matches(/^[pshrucm]$/)"},
         "u": small(-1, 7), "i": small(0, 99),
         "$o": no}},
       "$o": no}}},
  "gsec": {"$code": {"$rid": {
     ".write": "auth != null && " + xmember + " && ((!data.exists() && newData.exists() && " + xroom + ".child('g/rid').val() === $rid) || (!newData.exists() && " + xroom + ".child('g/rid').val() !== $rid))",
     ".validate": "$rid.length <= 16 && newData.hasChildren(['by', 'who', 'a']) && " + xroom + ".child('kind').val() === 'xidach'",
     "by": {".read": "auth != null", ".validate": "newData.val() === auth.uid || newData.val() === data.val()"},
     "who": {".read": "auth != null", "$seat": {".validate": "$seat.matches(/^[0-7]$/) && ((newData.val() === 'bot' && " + xroom + ".child('seats/' + $seat + '/bot').val() === true) || (newData.val() === " + xroom + ".child('seats/' + $seat + '/id').val() && " + xroom + ".child('seats/' + $seat + '/bot').val() !== true))"}},
     "a": {"$j": {
       ".read": "auth != null && " + xsec + ".child('b/q/' + $j).exists() && " + xsee(xsec + ".child('b/q/' + $j + '/s').val()") + " && " + xcount(xsec + ".child('b/q/' + $j + '/s').val()") + " > " + xsec + ".child('b/q/' + $j + '/i').val()",
       ".validate": "$j.matches(/^[0-9]{1,2}$/) && newData.isNumber() && newData.val() >= 0 && newData.val() <= 51"}},
     "b": {
       ".write": "auth != null && !data.exists() && newData.exists() && " + xsec + ".child('by').exists() && " + xmember + " && (" + xsec + ".child('by').val() !== auth.uid || (" + xothers + "))",
       # phải có sẵn phần xào thì mới được ghi phần kinh, không cho một máy ghi cả hai cùng lúc
       ".validate": xsec + ".child('by').exists() && newData.hasChildren(['by', 'p', 'q'])",
       "by": {".read": "auth != null", ".validate": "newData.val() === auth.uid"},
       "p": {"$seat": {".validate": "$seat.matches(/^[0-7]$/)", "$i": {
         ".read": "auth != null && " + xdealt + " && " + xsee("$seat"),
         ".validate": "$i.matches(/^[0-4]$/) && newData.isNumber() && newData.val() >= 0 && newData.val() <= 39"}}},
       "q": {"$j": {
         ".validate": "$j.matches(/^[0-9]{1,2}$/) && newData.hasChildren(['s', 'i']) && ('' + newData.parent().parent().child('p/' + newData.child('s').val() + '/' + newData.child('i').val()).val()) === $j",
         "s": small(0, 7), "i": small(0, 4), "$o": no}},
       "$o": no},
     "$o": no}}},
  # xì dách: đang nặn lá nào tới đâu, và món vừa thả cho ai. Chỉ để nhìn, không có giá trị lá bài
  "gnan": {"$code": {".read": "auth != null",
     "$seat": {".write": "auth != null && newData.exists() && " + bpilot("$seat"),
       ".validate": "$seat.matches(/^[0-7]$/) && newData.hasChildren(['k', 'i', 'p', 'o', 'e', 'to', 'n']) && root.child('grooms/' + $code + '/kind').val() === 'xidach'",
       "k": small(0, 99), "i": small(-1, 4), "p": small(0, 100), "o": small(0, 31), "e": small(0, 19), "to": small(-1, 7), "n": small(0, 99999),
       "$o": no}}},
  # phòng đang chờ ghép người ngẫu nhiên: chỉ phòng có cờ pub mới vào danh sách, do máy của thành viên trong phòng ghi
  "open": {"$kind": {".read": "auth != null",
     "$code": {".write": "auth != null && ((!newData.exists() && (data.child('by').val() === auth.uid || data.child('t').val() < now - 600000 || " + member("root.child('rooms/' + $code)") + " || " + gmember("root.child('grooms/' + $code)") + ")) || "
         "(newData.exists() && (($kind === 'cangua' && root.child('rooms/' + $code + '/settings/pub').val() === true && " + member("root.child('rooms/' + $code)") + ") || "
         "(root.child('grooms/' + $code + '/kind').val() === $kind && root.child('grooms/' + $code + '/opts/pub').val() === true && " + gmember("root.child('grooms/' + $code)") + "))))",
       ".validate": "newData.hasChildren(['by', 'n', 'at', 't'])",
       "by": {".validate": "newData.val() === auth.uid"},
       "n": small(1, 8), "at": num, "t": {".validate": "newData.val() === now"},
       "$o": no}}},
  "chatlimit": {"$uid": {".write": "auth != null && $uid === auth.uid",
     ".validate": "newData.val() === now && (!data.exists() || now - data.val() > 700)"}},
  "limits": {"$uid": {".write": "auth != null && $uid === auth.uid",
     ".validate": "newData.val() === now && (!data.exists() || now - data.val() > 8000)"}},
}}
print(json.dumps(rules, indent=2, ensure_ascii=False))
