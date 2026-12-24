"""Nhạc nền Tết của Xóm Game: bài tự soạn, tiếng đàn tự tổng hợp, không dùng mẫu âm thanh hay giai điệu của ai.

Chạy: python3 scripts/nhac_tet.py     (cần numpy và ffmpeg) -> src/assets/nhac-tet.mp3
Đàn tranh, đàn t'rưng và sáo trúc chơi giai điệu ngũ cung nhún nhảy (Rê Mi Fa# La Si, đoạn giữa chuyển
Rê Mi Sol La Si, hai lượt cuối nâng lên một cung), đệm bằng bass nảy, trống lân, vỗ tay, mõ và sinh tiền.

File là một vòng khép kín: đuôi vang của nhịp cuối đã cộng vào đầu bài. Hai mép có thêm PAD giây lặp lại,
nên src/music.ts lặp từ PAD tới PAD + LOOP mà không nghe chỗ nối, dù bộ giải mã mp3 lệch vài chục mili giây.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np

SR = 44100
BPM = 136
BEAT = 60 / BPM
BARS = 48
LOOP = BARS * 4 * BEAT
PAD = 0.25
N = round(LOOP * SR)
TAIL = 5 * SR
rng = np.random.default_rng(2027)

SEMI = {'C': 0, 'D': 2, 'E': 4, 'F#': 6, 'G': 7, 'A': 9, 'B': 11}


def hz(name):
    return 440 * 2 ** ((SEMI[name[:-1]] + 12 * (int(name[-1]) + 1) - 69) / 12)


dry = np.zeros((2, N + TAIL))
wet = np.zeros((2, N + TAIL))


def put(sig, beat, vol, pan=0.0, send=0.25):
    i = max(0, round(beat * BEAT * SR))
    a = (pan + 1) * np.pi / 4
    st = np.stack([sig * np.cos(a), sig * np.sin(a)]) * vol
    dry[:, i:i + len(sig)] += st
    wet[:, i:i + len(sig)] += st * send


def fade(sig, a=0.002, r=0.03):
    na, nr = max(1, int(a * SR)), int(r * SR)
    sig[:na] *= np.linspace(0, 1, na)
    sig[-nr:] *= np.linspace(1, 0, nr)
    return sig


def pluck(f, dur, bright=1.0, bend=0.0, shake=0.0, decay=2.6):
    """Dây gảy: các bồi âm tắt dần, bồi âm cao tắt nhanh hơn. bend: nhấn dây từ thấp lên (nửa cung), shake: rung"""
    t = np.arange(int(dur * SR)) / SR
    semis = -bend * np.exp(-t / 0.05) + shake * np.sin(2 * np.pi * 5.6 * t) * np.clip((t - 0.18) / 0.25, 0, 1)
    ph = 2 * np.pi * np.cumsum(f * 2 ** (semis / 12)) / SR
    out = np.zeros_like(t)
    for k in range(1, 15):
        if k * f > 13000:
            break
        amp = abs(np.sin(np.pi * k * 0.13)) / k ** (1.15 / bright)
        out += amp * np.sin(ph * k * (1 + 0.00012 * k * k)) * np.exp(-t * (decay + 0.42 * k * k ** 0.5))
    out += 0.10 * rng.standard_normal(len(t)) * np.exp(-t * 320)
    return fade(out)


def flute(f, dur, grace=0.0):
    """Sáo trúc: gần như hình sin, có hơi thở và rung dần về cuối nốt"""
    t = np.arange(int((dur + 0.12) * SR)) / SR
    vib = np.clip((t - 0.22) / 0.35, 0, 1)
    semis = 0.22 * vib * np.sin(2 * np.pi * 5.1 * t) - 0.35 * np.exp(-t / 0.03) + grace * (t < 0.07)
    ph = 2 * np.pi * np.cumsum(f * 2 ** (semis / 12)) / SR
    env = np.minimum(1, t / 0.045) * np.where(t < dur, 1, np.exp(-(t - dur) / 0.035)) * (0.86 + 0.14 * np.exp(-t / 0.15))
    tone = np.sin(ph) + 0.30 * np.sin(2 * ph) + 0.13 * np.sin(3 * ph) + 0.04 * np.sin(4 * ph)
    breath = np.convolve(rng.standard_normal(len(t)), np.ones(7) / 7, 'same') * (0.05 + 0.16 * np.exp(-t / 0.04))
    return fade((tone * (1 + 0.05 * vib * np.sin(2 * np.pi * 5.1 * t)) + breath) * env, 0.004)


def noise(dur, decay, lo):
    """Nhiễu đã lọc bỏ phần dưới lo Hz"""
    n = int(dur * SR)
    sp = np.fft.rfft(rng.standard_normal(n))
    sp *= np.clip((np.fft.rfftfreq(n, 1 / SR) - lo * 0.7) / (lo * 0.3), 0, 1)
    return fade(np.fft.irfft(sp, n) * np.exp(-np.arange(n) / SR * decay), 0.001)


def tung(v=1.0):  # mặt trống lân
    t = np.arange(int(0.55 * SR)) / SR
    ph = 2 * np.pi * np.cumsum(78 + 62 * np.exp(-t / 0.035)) / SR
    return fade((np.sin(ph) * np.exp(-t * 8) + 0.35 * np.sin(1.59 * ph) * np.exp(-t * 14)
                 + 0.12 * rng.standard_normal(len(t)) * np.exp(-t * 90)) * v)


def cac(v=1.0, f=880):  # gõ tang trống, mõ
    t = np.arange(int(0.12 * SR)) / SR
    return fade((np.sin(2 * np.pi * f * t) + 0.5 * np.sin(2 * np.pi * f * 2.42 * t)) * np.exp(-t * 55) * v, 0.0008)


def coin(v=1.0):  # sinh tiền
    t = np.arange(int(0.14 * SR)) / SR
    ring = sum(np.sin(2 * np.pi * f * t) for f in (5230, 6870, 8410)) / 3
    return fade((0.5 * ring + noise(0.14, 0, 6500)[:len(t)]) * np.exp(-t * 34) * v)


def trung(f, dur=0.55):
    """Đàn t'rưng: ống tre gõ, tiếng tròn, tắt nhanh"""
    t = np.arange(int(dur * SR)) / SR
    tone = np.sin(2 * np.pi * f * t) * np.exp(-t * 9) + 0.32 * np.sin(2 * np.pi * 3.93 * f * t) * np.exp(-t * 26)
    return fade(tone + 0.12 * rng.standard_normal(len(t)) * np.exp(-t * 260), 0.0008)


def clap(v=1.0):
    """Cả nhóm vỗ tay: vài tiếng lệch nhau chút xíu"""
    out = np.zeros(int(0.26 * SR))
    for d in (0, 0.009, 0.019, 0.027):
        i = int(d * SR)
        x = noise(0.2, 38 if d == 0.027 else 130, 900)
        out[i:i + len(x)] += x
    return out * v


def seq(text):
    """'D5:1 -:0.5 E5:0.5' -> [(nốt, phách)]"""
    return [(a, float(b)) for a, b in (x.split(':') for x in text.replace('|', ' ').split())]


A = seq("""D5:.5 D5:.5 F#5:.5 A5:1 F#5:.5 A5:1 | B5:.5 A5:.5 F#5:.5 E5:1 D5:.5 E5:1 | F#5:.5 F#5:.5 E5:.5 D5:1 B4:.5 D5:1
| E5:.5 F#5:.25 E5:.25 D5:.5 E5:.75 -:.25 A4:.5 B4:.5 D5:.5 | D5:.5 D5:.5 F#5:.5 A5:1 F#5:.5 A5:1 | B5:.5 D6:.5 B5:.5 A5:1 F#5:.5 A5:1
| B5:.5 A5:.25 B5:.25 A5:.5 F#5:.5 E5:.5 F#5:.5 E5:.5 D5:.5 | D5:.5 A4:.5 B4:.5 D5:.5 D5:1 -:1""")
B = seq("""G5:.5 -:.5 G5:.5 A5:.5 B5:1 D6:1 | A5:.5 G5:.5 E5:.5 G5:.5 D5:1 -:1 | E5:.5 -:.5 E5:.5 G5:.5 A5:1 B5:1
| A5:.5 G5:.5 A5:.5 B5:.5 A5:1 -:1 | D6:.5 B5:.5 D6:.5 B5:.5 A5:.5 G5:.5 A5:1 | B5:.5 A5:.5 G5:.5 E5:.5 G5:.5 E5:.5 D5:1
| D5:.5 E5:.5 G5:.5 A5:.5 B5:.5 A5:.5 G5:.5 E5:.5 | A5:.5 A5:.5 -:.5 A5:.5 B5:.5 A5:.5 G5:.5 E5:.5""")
CH_A = 'D G Bm A D G A D'.split()
CH_B = 'G G Em A G Em G A'.split()
CHORD = {
    'D': ('D2', ['F#4', 'A4', 'D5']), 'Bm': ('B1', ['F#4', 'B4', 'D5']), 'A': ('A1', ['E4', 'A4', 'E5']),
    'G': ('G1', ['G4', 'B4', 'D5']), 'Em': ('E2', ['G4', 'B4', 'E5']),
}
UP = 2 ** (2 / 12)  # hai lượt cuối nâng một cung


def sing(notes, bar, who, vol, octave=0, key=1.0):
    b = bar * 4.0
    for i, (n, d) in enumerate(notes):
        if n != '-':
            f = hz(n) * 2 ** octave * key
            at = b + rng.uniform(-0.01, 0.01)
            v = vol * (1.0 if b % 1 == 0 else 0.88)
            if who == 'tranh':
                put(pluck(f, 0.5 + d * BEAT, 1.1, bend=1.0 if d >= 1 and i % 3 == 0 else 0, decay=4), at, v, -0.22, 0.2)
            elif who == 'trung':
                put(trung(f), at, v, 0.32, 0.22)
            else:  # thổi ngắt cho nảy
                put(flute(f, d * BEAT * (0.72 if d >= 1 else 0.62), 2 if d >= 1 and i % 3 == 0 else 0), at, v, 0.2, 0.3)
        b += d
    assert abs(b - bar * 4 - 32) < 1e-6, b


def comp(chords, bar, vol=1.0, key=1.0):
    """Bass nhảy quãng tám ở phách lơi, hợp âm t'rưng chọc vào giữa phách"""
    for i, c in enumerate(chords):
        b = (bar + i) * 4
        root, tones = CHORD[c]
        r = hz(root) * key * (2 if hz(root) < 58 else 1)
        for off, mul, v in ((0, 1, 1), (.5, 2, .5), (1, 1, .7), (1.5, 2, .6), (2, 1.5 if c != 'Bm' else 1, .9), (2.5, 2, .5), (3, 1, .7), (3.5, 2, .65)):
            put(pluck(r * mul, 0.34, 0.7, decay=6), b + off, 0.27 * vol * v, 0, 0.04)
        for off in (.5, 1.5, 2.5, 3.5):
            for k, n in enumerate(tones):
                put(trung(hz(n) * key, 0.3), b + off, 0.060 * vol, (-0.5, 0.1, 0.55)[k], 0.2)


def groove(bar, bars, vol=1.0, claps=True):
    for i in range(bars):
        b = (bar + i) * 4
        last = i % 4 == 3
        for off, v in ((0, 1), (1, .55), (2, .85), (2.75, .4), (3, .55)) + (((3.25, .5), (3.5, .65), (3.75, .55)) if last else ()):
            put(tung(v), b + off, 0.30 * vol, 0, 0.08)
        if claps:
            for off in (1, 3):
                put(clap(), b + off, 0.15 * vol, 0.1, 0.3)
        for off in (.75, 1.5, 2.25, 3.5):
            put(cac(1, 1050), b + off, 0.060 * vol, 0.45, 0.2)
        for k in range(16):
            put(coin((.45, .3, 1, .4)[k % 4]), b + k / 4, 0.075 * vol, -0.45, 0.1)


def lion(bar, bars, vol=1.0):
    """Trống múa lân: tùng tùng cắc tùng, vỗ tay theo"""
    pat = 'T.c.T.TTc.T.T.c.'
    fill = 'T.TTc.TTT.T.TTTT'
    for i in range(bars):
        for k, ch in enumerate(fill if i % 4 == 3 else pat):
            b = (bar + i) * 4 + k / 4
            if ch == 'T':
                put(tung(1 if k % 4 == 0 else 0.6), b, 0.36 * vol, 0, 0.12)
            elif ch == 'c':
                put(cac(1, 760), b, 0.13 * vol, 0.3, 0.3)
        for k in range(4):
            put(noise(0.35, 15 if k % 2 else 26, 3500), (bar + i) * 4 + k, 0.075 * vol, 0.4, 0.3)  # chập chõa
        for off in (1, 1.5, 3) if i % 4 != 3 else (0, 1, 2, 2.5, 3):
            put(clap(), (bar + i) * 4 + off, 0.13 * vol, -0.1, 0.3)


def gliss(beat, up=True, vol=0.13, key=1.0):
    """Tiếng 'á' của đàn tranh: vuốt qua các dây"""
    strings = [hz(n + str(o)) * key for o in (4, 5) for n in ('D', 'E', 'F#', 'A', 'B')] + [hz('D6') * key]
    for i, f in enumerate(strings if up else strings[::-1]):
        put(pluck(f, 0.9, 1.0), beat + i * 0.085, vol * (0.6 + 0.4 * i / 10), -0.25, 0.3)


def riff(bar, text, vol=0.20):
    """Câu chạy móc kép của đàn t'rưng"""
    for k, n in enumerate(text.split()):
        if n != '-':
            put(trung(hz(n)), bar * 4 + k / 4, vol * (1 if k % 4 == 0 else 0.75), 0.25, 0.22)


# 0-3 dạo đầu, 4-11 A (đàn tranh + t'rưng), 12-19 A (sáo), 20-27 B (hỏi đáp), 28-31 trống lân, 32-47 A hai lượt nâng tông
RUN1 = 'D5 - F#5 D5 A5 - F#5 A5 B5 A5 F#5 E5 D5 - A4 -'
RUN2 = 'B4 - D5 B4 E5 - D5 E5 F#5 E5 D5 B4 A4 - B4 -'
RUN3 = 'D5 - F#5 D5 A5 - F#5 A5 B5 A5 B5 D6 B5 - A5 -'
RUN4 = 'E5 F#5 E5 D5 E5 - A4 - A5 - A5 - A5 B5 A5 F#5'
lion(0, 4, 0.8)
comp(['D', 'Bm', 'D', 'A'], 0, 0.8)
gliss(0.0)
for i, run in enumerate((RUN1, RUN2, RUN3, RUN4)):
    riff(i, run)

groove(4, 8, 0.9)
comp(CH_A, 4)
sing(A, 4, 'tranh', 0.27)
sing(A, 4, 'trung', 0.13)

groove(12, 8)
comp(CH_A, 12)
sing(A, 12, 'sao', 0.150)
sing(A, 12, 'trung', 0.08)
for bar, ns in ((13, 'A5 B5 D6 B5'), (15, 'E5 F#5 A5 F#5'), (17, 'A5 B5 D6 B5')):  # đàn tranh chen vào cuối câu
    for k, n in enumerate(ns.split()):
        put(pluck(hz(n), 0.6, 1.1, decay=4), bar * 4 + 3 + k / 4, 0.13, -0.4)

groove(20, 8, 0.9)
comp(CH_B, 20, 1.05)
sing(B, 20, 'tranh', 0.25)
sing(B, 20, 'sao', 0.085)
for bar, ns in ((21, 'D5 E5 G5 B5'), (23, 'A5 B5 A5 E5')):  # t'rưng đáp vào chỗ nghỉ
    for k, n in enumerate(ns.split()):
        put(trung(hz(n)), bar * 4 + 3 + k / 4, 0.24, 0.35)

lion(28, 4)
comp(['D', 'Bm', 'D', 'A'], 28, 0.8)
for i, run in enumerate((RUN3, RUN2, RUN1, RUN4)):
    riff(28 + i, run, 0.24)
gliss(31 * 4 + 3.0, True, 0.12, UP)

groove(32, 16, 1.05)
comp(CH_A + CH_A, 32, 1.05, UP)
sing(A, 32, 'tranh', 0.25, 0, UP)
sing(A, 32, 'trung', 0.16, 0, UP)
sing(A, 40, 'sao', 0.125, 0, UP)
sing(A, 40, 'tranh', 0.21, 0, UP)
sing(A, 40, 'trung', 0.10, 0, UP)
for bar in (11, 19, 39, 47):  # chỗ nghỉ cuối câu: vỗ tay dồn
    for off in (3, 3.25, 3.5):
        put(clap(), bar * 4 + off, 0.16, 0, 0.3)

# vang: chập với nhiễu tắt dần, hai tai hai mẫu khác nhau
m = int(1.1 * SR)
size = N + TAIL + m
for ch in range(2):
    ir = rng.standard_normal(m) * np.exp(-np.arange(m) / SR * 6.5)
    ir = np.convolve(ir, np.ones(5) / 5, 'same')
    ir[:int(0.012 * SR)] = 0
    ir /= np.sqrt((ir ** 2).sum())
    dry[ch] += 0.55 * np.fft.irfft(np.fft.rfft(wet[ch], size) * np.fft.rfft(ir, size), size)[:N + TAIL]

mix = dry[:, :N].copy()
mix[:, :TAIL] += dry[:, N:]  # khép vòng
mix = np.tanh(mix * 1.4)
mix *= 0.80 / np.abs(mix).max()
p = round(PAD * SR)
full = np.concatenate([mix[:, -p:], mix, mix[:, :p]], axis=1)

out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent.parent / 'src/assets/nhac-tet.mp3'
out.parent.mkdir(parents=True, exist_ok=True)
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-',
                '-codec:a', 'libmp3lame', '-b:a', '96k', '-map_metadata', '-1', str(out)],
               input=full.T.astype('<f4').tobytes(), check=True)
print(f'{out}: LOOP = {LOOP:.6f} giây, PAD = {PAD}, {out.stat().st_size / 1024:.0f} KB')
