"""Sinh public/tu-dien/noi-tu.txt cho game Nối Từ.

Nguồn: danh sách từ tiếng Việt của Hồ Ngọc Đức (Viet11K/22K/39K/74K.txt), giấy phép GNU GPL.
Trang gốc: https://informatik.uni-leipzig.de/~duc/software/misc/wordlist.html
Bốn file có trong gói PyPI `underthesea` (thư mục underthesea/corpus/data).

    pip download underthesea --no-deps -d /tmp/ut && unzip /tmp/ut/*.whl -d /tmp/ut/x
    python3 scripts/gen_tudien.py /tmp/ut/x/underthesea/corpus/data

Chỉ giữ từ đúng hai tiếng, viết thường. File ra gồm nhiều phần cách nhau bằng một dòng '#':
từ thông dụng, từ khác, rồi mỗi đợt thêm từ là một phần (từ thông dụng của đợt có dấu * ở đầu).

Ván đang chơi ghi từ đã dùng bằng số thứ tự, và trang web cũ chỉ đọc hai phần đầu, nên file chỉ được nối thêm:
muốn thêm từ thì tạo scripts/tu-dien-dot-N.txt mới và tăng DICT_VERSION trong src/games/noitu/dict.ts.
"""
import pathlib
import re
import sys
import unicodedata as u

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE.parent / 'public' / 'tu-dien' / 'noi-tu.txt'
TONES = '\u0300\u0301\u0303\u0309\u0323'
SYL = re.compile(r'^(?:ngh|ng|nh|ch|gh|gi|kh|ph|qu|th|tr|[bcdđghklmnpqrstvx])?[aăâeêioôơuưy]{1,3}(?:ch|ng|nh|[cmnpt])?$')
# từ tục: người chơi gõ vẫn được, nhưng máy và phần gợi ý không dùng
RUDE = set('đéo địt đụ đĩ lồn buồi cặc dái đít cứt đái ỉa hiếp dâm điếm giao_cấu chim_chuột'.split())


def base(s):
    return u.normalize('NFC', ''.join(c for c in u.normalize('NFD', s) if c not in TONES))


def key(s):
    tone = ''.join(c for c in u.normalize('NFD', s) if c in TONES)
    b = base(s)
    if re.fullmatch(r'(h|k|l|m|s|t|qu)y', b):
        b = b[:-1] + 'i'
    return b + tone


def read(p):
    out = []
    for line in p.read_text(encoding='utf-8-sig').splitlines():
        w = u.normalize('NFC', line.strip())
        parts = w.split()
        if len(parts) == 2 and w == w.lower() and all(SYL.match(base(x)) for x in parts):
            out.append(' '.join(parts))
    return out


def groups(p):
    """Các nhóm từ trong một file tự soạn; nhóm mở đầu bằng dòng [tên nhóm]"""
    out, name = {'': []}, ''
    for line in p.read_text(encoding='utf-8').splitlines():
        if line.startswith('['):
            name = line.strip('[] ')
            out[name] = []
        elif line and not line.startswith('#'):
            out[name] += [u.normalize('NFC', w.strip()) for w in line.split(',') if w.strip()]
    return out


def main():
    src = pathlib.Path(sys.argv[1])
    seen, common, rest = set(), [], []

    def add(words, to, rude):
        for w in words:
            k = ' '.join(key(x) for x in w.split())
            if k in seen:
                continue
            seen.add(k)
            (rude if RUDE & set(w.split()) else to).append(w)

    add(groups(HERE / 'tu-dien-them.txt')[''], common, rest)
    add(read(src / 'Viet11K.txt'), common, rest)
    add(read(src / 'Viet22K.txt'), common, rest)
    add(read(src / 'Viet39K.txt'), rest, rest)
    add(read(src / 'Viet74K.txt'), rest, rest)
    parts = [common, rest]
    n = 1
    while (p := HERE / f'tu-dien-dot-{n}.txt').exists():
        g = groups(p)
        easy, other = [], []
        add(g['thông dụng'], easy, other)
        add(g['khác'], other, other)
        parts.append(['*' + w for w in easy] + other)
        n += 1
    text = '\n#\n'.join('\n'.join(p) for p in parts) + '\n'
    old = OUT.read_text(encoding='utf-8').rstrip('\n') if OUT.exists() else ''
    if not text.startswith(old + '\n'):
        sys.exit('Danh sách cũ bị đổi thứ tự hoặc bớt từ. Hãy để từ mới vào tu-dien-dot-N.txt.')
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(text, encoding='utf-8')
    print(' + '.join(str(len(p)) for p in parts), 'từ')


main()
