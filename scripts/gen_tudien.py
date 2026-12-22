"""Sinh public/tu-dien/noi-tu.txt cho game Nối Từ.

Nguồn: danh sách từ tiếng Việt của Hồ Ngọc Đức (Viet11K/22K/39K/74K.txt), giấy phép GNU GPL.
Trang gốc: https://informatik.uni-leipzig.de/~duc/software/misc/wordlist.html
Bốn file có trong gói PyPI `underthesea` (thư mục underthesea/corpus/data).

    pip download underthesea --no-deps -d /tmp/ut && unzip /tmp/ut/*.whl -d /tmp/ut/x
    python3 scripts/gen_tudien.py /tmp/ut/x/underthesea/corpus/data

Chỉ giữ từ đúng hai tiếng, viết thường. File ra: từ thông dụng trước, một dòng '#', rồi tới phần còn lại.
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


def main():
    src = pathlib.Path(sys.argv[1])
    extra = []
    for line in (HERE / 'tu-dien-them.txt').read_text(encoding='utf-8').splitlines():
        if line and not line.startswith('#'):
            extra += [u.normalize('NFC', w.strip()) for w in line.split(',') if w.strip()]
    seen, common, rest = set(), [], []

    def add(words, to):
        for w in words:
            k = ' '.join(key(x) for x in w.split())
            if k in seen:
                continue
            seen.add(k)
            (rest if RUDE & set(w.split()) else to).append(w)

    add(extra, common)
    add(read(src / 'Viet11K.txt'), common)
    add(read(src / 'Viet22K.txt'), common)
    add(read(src / 'Viet39K.txt'), rest)
    add(read(src / 'Viet74K.txt'), rest)
    assert len(common) + len(rest) < 36 ** 3  # logic.ts ghi mỗi từ bằng 3 ký tự cơ số 36
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text('\n'.join(common) + '\n#\n' + '\n'.join(rest) + '\n', encoding='utf-8')
    print(len(common), 'từ thông dụng +', len(rest), 'từ khác')


main()
