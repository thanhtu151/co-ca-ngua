"""Nhạc nền Tết của Xóm Game: bài tự soạn, tiếng đàn tự tổng hợp, không dùng mẫu âm thanh hay giai điệu của ai.

Chạy: python3 scripts/nhac_tet.py     (cần numpy và ffmpeg) -> src/assets/nhac-tet.mp3
Đàn tranh và sáo trúc chơi giai điệu ngũ cung (Rê Mi Fa# La Si, đoạn giữa chuyển Rê Mi Sol La Si),
đệm bằng bass, dàn dây nhẹ, trống lân, mõ và sinh tiền.

File là một vòng khép kín: đuôi vang của nhịp cuối đã cộng vào đầu bài. Hai mép có thêm PAD giây lặp lại,
nên src/music.ts lặp từ PAD tới PAD + LOOP mà không nghe chỗ nối, dù bộ giải mã mp3 lệch vài chục mili giây.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np

SR = 44100
BPM = 112
BEAT = 60 / BPM
BARS = 40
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


def pad(f, dur):
    t = np.arange(int(dur * SR)) / SR
    out = sum(np.sin(2 * np.pi * f * d * k * t + d * 40 + k) / k ** 2.2 for d in (0.9975, 1.0, 1.0025) for k in (1, 2, 3, 4))
    return out * np.minimum(1, t / 0.5) * np.minimum(1, (dur - t) / 0.6)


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


def seq(text):
    """'D5:1 -:0.5 E5:0.5' -> [(nốt, phách)]"""
    return [(a, float(b)) for a, b in (x.split(':') for x in text.replace('|', ' ').split())]


A_HEAD = """D5:1 A4:.5 B4:.5 D5:.5 E5:.5 F#5:1 | E5:.5 F#5:.5 E5:.5 D5:.5 B4:1.5 A4:.5 | B4:.5 D5:.5 B4:.5 A4:.5 F#4:1 A4:1
| E5:1.5 D5:.5 E5:2 | F#5:1 A5:.5 F#5:.5 E5:.5 D5:.5 E5:1 | D5:.5 B4:.5 D5:.5 E5:.5 B4:2 |"""
A1 = seq(A_HEAD + "A4:.5 B4:.5 D5:.5 E5:.5 F#5:.5 E5:.5 D5:.5 B4:.5 | D5:3 -:1")
A2 = seq(A_HEAD + "A5:.5 F#5:.5 E5:.5 F#5:.5 D5:.5 E5:.5 B4:.5 A4:.5 | D5:1 A4:.5 B4:.5 D5:2")
B = seq("""G5:1.5 A5:.5 B5:2 | A5:.5 G5:.5 E5:1 D5:2 | E5:1 G5:.5 A5:.5 G5:.5 E5:.5 D5:1 | E5:1.5 G5:.5 A5:2
| B5:1 A5:.5 G5:.5 A5:1 E5:1 | G5:.5 E5:.5 D5:.5 B4:.5 E5:2 | D5:.5 E5:.5 G5:.5 A5:.5 G5:.5 E5:.5 D5:.5 E5:.5 | A4:1 B4:1 D5:1 E5:1""")
CH_A = 'D D Bm A D G A D'.split()
CH_B = 'G G Em A G Em D A'.split()
CHORD = {
    'D': ('D2', ['D3', 'A3', 'D4', 'F#4']), 'Bm': ('B1', ['D3', 'F#3', 'B3', 'D4']), 'A': ('A1', ['E3', 'A3', 'B3', 'E4']),
    'G': ('G1', ['D3', 'G3', 'B3', 'D4']), 'Em': ('E2', ['E3', 'G3', 'B3', 'E4']),
}


def sing(notes, bar, who, vol, octave=0):
    b = bar * 4.0
    for i, (n, d) in enumerate(notes):
        if n != '-':
            f = hz(n) * 2 ** octave
            human = rng.uniform(-0.012, 0.012)
            accent = 1.0 if b % 2 == 0 else 0.86
            if who == 'tranh':
                long = d >= 1.5
                put(pluck(f, max(1.1, d * BEAT + 0.9), bend=1.0 if d >= 1 and i % 3 == 0 else 0, shake=0.28 if long else 0), b + human, vol * accent, -0.22)
                if long:  # vê nhẹ một quãng tám dưới cho nốt dài đỡ trống
                    put(pluck(f / 2, 1.2, 0.8), b + d / 2, vol * 0.38, -0.3)
            else:
                put(flute(f, d * BEAT * 0.93, 2 if d >= 1 and i % 4 == 2 else 0), b + human, vol * accent, 0.25, 0.42)
        b += d
    assert abs(b - bar * 4 - 32) < 1e-6, b


def comp(chords, bar, vol=1.0, strum=True):
    for i, c in enumerate(chords):
        b = (bar + i) * 4
        root, tones = CHORD[c]
        r = hz(root)
        for off, v, mul in ((0, 1, 1), (1.5, 0.6, 1), (2, 0.85, 1.5 if c != 'Bm' else 1), (3.5, 0.5, 1)):
            put(pluck(r * mul * (2 if r < 58 else 1), 0.9, 0.62, decay=3.4), b + off, 0.30 * vol * v, 0, 0.06)
        for k, n in enumerate(tones[:3]):
            put(pad(hz(n), 4 * BEAT + 0.55), b, 0.020 * vol, (-0.6, 0.6, 0.1)[k], 0.5)
        if strum:  # đàn đệm rải móc đơn, nhấn vào phách lơi
            for k, idx in enumerate((0, 2, 1, 3, 2, 1, 3, 2)):
                put(pluck(hz(tones[idx]) * 2, 0.8, 0.8, decay=4), b + k * 0.5 + rng.uniform(-0.01, 0.01), 0.085 * vol * (1.2 if k % 2 else 0.8), 0.5)


def groove(bar, bars, vol=1.0):
    for i in range(bars):
        b = (bar + i) * 4
        for off, v in ((0, 1), (1.5, 0.45), (2, 0.8)) + (((3, 0.5), (3.5, 0.6)) if i % 4 == 3 else ()):
            put(tung(v), b + off, 0.34 * vol, 0, 0.12)
        for off in (1, 3):
            put(cac(), b + off, 0.075 * vol, 0.35, 0.3)
        for k in range(8):
            put(coin(1 if k % 2 else 0.5), b + k * 0.5, 0.050 * vol, -0.45, 0.12)


def lion(bar, bars, vol=1.0):
    """Trống múa lân: tùng tùng cắc tùng"""
    pat = 'T.c.T.TTc.T.T.c.'
    fill = 'T.TTc.TTT.T.TTTT'
    for i in range(bars):
        for k, ch in enumerate(fill if i == bars - 1 else pat):
            b = (bar + i) * 4 + k / 4
            if ch == 'T':
                put(tung(1 if k % 4 == 0 else 0.6), b, 0.42 * vol, 0, 0.18)
            elif ch == 'c':
                put(cac(1, 760), b, 0.12 * vol, 0.3, 0.3)
        for k in (1, 3):
            put(noise(0.5, 11, 3500), (bar + i) * 4 + k, 0.045 * vol, 0.4, 0.35)  # chập chõa


def gliss(beat, up=True, vol=0.13):
    """Tiếng 'á' của đàn tranh: vuốt qua các dây"""
    strings = [hz(n + str(o)) for o in (4, 5) for n in ('D', 'E', 'F#', 'A', 'B')] + [hz('D6')]
    for i, f in enumerate(strings if up else strings[::-1]):
        put(pluck(f, 1.2, 0.95), beat + i * 0.085, vol * (0.6 + 0.4 * i / 10), -0.25, 0.4)


# 0-3 dạo đầu, 4-11 A (đàn tranh), 12-19 A' (sáo, đàn tranh điểm), 20-27 B (sáo), 28-31 trống lân, 32-39 A' cả dàn
lion(0, 4, 0.62)
comp(['D', 'D', 'G', 'A'], 0, 0.75)
gliss(0.0)
gliss(7.0, False, 0.10)
for beat, n in ((8, 'D5'), (8.5, 'E5'), (9, 'G5'), (10, 'E5'), (11, 'D5'), (12, 'E5'), (12.5, 'D5'), (13, 'B4'), (14, 'A4')):
    put(pluck(hz(n), 1.4, bend=0.8 if beat % 1 == 0 else 0), beat, 0.22, -0.22)

groove(4, 8, 0.8)
comp(CH_A, 4)
sing(A1, 4, 'tranh', 0.30)

groove(12, 8)
comp(CH_A, 12)
sing(A2, 12, 'sao', 0.150)
for bar in (13, 15, 17):  # đàn tranh đáp lời sáo
    for k, n in enumerate(('A5', 'F#5', 'E5', 'D5')):
        put(pluck(hz(n), 1.0), bar * 4 + 2 + k * 0.5, 0.115, -0.35)

groove(20, 8, 0.62)
comp(CH_B, 20, 1.05)
sing(B, 20, 'sao', 0.140)
sing(B, 20, 'tranh', 0.105, -1)
gliss(27 * 4 + 3.0, True, 0.10)

lion(28, 4, 0.8)
comp(['D', 'D', 'Bm', 'A'], 28, 0.7)
for bar, ns in ((28, 'D5 F#5 A5 F#5 E5 D5'), (29, 'B4 D5 E5 D5 B4 A4'), (30, 'F#5 A5 B5 A5 F#5 E5'), (31, 'D5 E5 F#5 E5 D5 E5')):
    who = bar % 2
    for (off, d), n in zip(((0, .5), (0.5, .5), (1, 1), (2, .5), (2.5, .5), (3, 1)), ns.split()):
        if who:
            put(flute(hz(n), d * BEAT * 0.9), bar * 4 + off, 0.115, 0.25, 0.42)
        else:
            put(pluck(hz(n), 1.3, bend=0.8 if d == 1 else 0), bar * 4 + off, 0.25, -0.22)
gliss(31 * 4 + 3.0, True, 0.12)

groove(32, 8, 1.05)
comp(CH_A, 32, 1.05)
sing(A2, 32, 'tranh', 0.25)
sing(A2, 32, 'sao', 0.105)

# vang: chập với nhiễu tắt dần, hai tai hai mẫu khác nhau
m = int(1.7 * SR)
size = N + TAIL + m
for ch in range(2):
    ir = rng.standard_normal(m) * np.exp(-np.arange(m) / SR * 4.2)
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
