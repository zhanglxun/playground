"""翡翠孤峰 · 山岚碧潮（id: jade-peak）——56 小节，6/8，附点四分音符 = 68，约 98.8 秒。

动机：孤峰动机 D–E–A（一、一、三个八分音符，再留一口气）；倒影是下行的 C–B♭–F，在 B 段出现。
调性：D 大调 → F 大调 → 降 D / 降 G 一侧的云层 → D 大调。
曲式（旋律、和声逐小节写在 MELODY / HARMONY 里）
  A   1–16  潟湖清晨：木笛居中，木琴在右作答，竖琴与木弦摇着六拍；圆号从山谷远远学一遍动机。
  B  17–32  水上飞机：离水转入 F 大调，竖琴改成十六分波纹，弦乐唱副旋律；25 起钻进云里，
            配器一路变薄，29–30 只剩笛、竖琴、极轻的铺底和风，31–32 低音沿 G–A 推向云外。
  C  33–44  云开见峰：弦乐把动机拉长，低音 D–F♯–G–G♯–A–A♯–B 一步步登山，
            41–42 以借来的 B♭–C–D 到顶，圆号近处喊出动机。
  A′ 45–56  山岚合拢：低音从 D 半音下行到 F♯，51–52 笛声让开，只听山谷回声；停在 A 属和弦接回开头。
层次：近——木笛、木琴；中——竖琴、木弦、低音、弦乐副旋律；远——弦乐云海、圆号回声；
  最远——山风与礁湖水声每两小节交替，B 段开头有一架小飞机从左飞到右。
设计说明见 docs/design/specs/翡翠孤峰-主题音乐.md。运行：python3 tools/music/jade_peak.py
"""
from itertools import product

import numpy as np

from kit import RATE, TAU, Score, hertz, lowpass

BARS, BAR = 56, 6
PC = {n: i for i, names in enumerate(('C', 'C# Db', 'D', 'D# Eb', 'E', 'F', 'F# Gb', 'G', 'G# Ab', 'A', 'A# Bb', 'B'))
      for n in names.split()}

# 每小节 (低音, 上方四个音)；有两组的，后半小节换和弦。
HARMONY = [
    # A 潟湖清晨
    [(38, 'D F# A E')], [(42, 'D F# A E')], [(43, 'G B D F#')], [(42, 'D F# A D')],
    [(47, 'B D F# A')], [(45, 'F# A C# E')], [(40, 'E G B D')], [(45, 'A D E G'), (45, 'A C# E G')],
    [(50, 'D F# A E')], [(49, 'A C# E A')], [(48, 'C E G D')], [(47, 'G B D G')],
    [(46, 'G Bb D E')], [(45, 'D F# A D')], [(40, 'E G B D'), (45, 'A C# E G')], [(48, 'Bb D F G'), (48, 'Bb C E G')],
    # B 水上飞机
    [(41, 'F A C G')], [(40, 'C E G Bb')], [(38, 'D F A C')], [(46, 'Bb D F A')],
    [(43, 'G Bb D F')], [(45, 'A C E G')], [(46, 'Bb D F A')], [(48, 'C E G C')],
    [(49, 'Db F Ab C')], [(48, 'Ab C Eb Ab')], [(46, 'Bb Db F Ab')], [(43, 'Eb G Bb Eb')],
    [(42, 'Gb Bb Db F')], [(42, 'B D F# A')], [(43, 'G B D F#')], [(45, 'D E G B')],
    # C 云开见峰
    [(38, 'D F# A E')], [(42, 'D F# A E')], [(43, 'G B D G')], [(44, 'E G# B E')],
    [(45, 'A C# E A')], [(46, 'F# A# C# E')], [(47, 'B D F# B')], [(46, 'Bb D F C')],
    [(48, 'C E G C')], [(38, 'D F# A D')], [(47, 'G B D F#')], [(45, 'A D E G'), (45, 'A C# E G')],
    # A′ 山岚合拢
    [(50, 'D F# A E')], [(49, 'A C# E A')], [(48, 'C E G A')], [(47, 'G B D G')],
    [(46, 'G Bb D E')], [(45, 'D F# A D')], [(44, 'E G# B D')], [(43, 'G B D A')],
    [(42, 'F# A C# E')], [(35, 'B D F# A')], [(40, 'E G B D')], [(45, 'A D E G'), (45, 'A C# E G')],
]
# 每小节 (音高, 八分音符数)，0 是换气。
MELODY = [
    [(74, 1), (76, 1), (81, 3), (0, 1)], [(78, 2), (76, 1), (74, 2), (0, 1)],
    [(76, 1), (78, 1), (83, 3), (0, 1)], [(81, 2), (78, 1), (76, 1), (74, 1), (0, 1)],
    [(74, 1), (76, 1), (81, 2), (83, 1), (81, 1)], [(78, 3), (76, 2), (0, 1)],
    [(79, 2), (78, 1), (76, 2), (0, 1)], [(74, 2), (76, 1), (73, 2), (0, 1)],
    [(74, 1), (76, 1), (81, 3), (0, 1)], [(83, 1), (81, 1), (76, 3), (0, 1)],
    [(72, 1), (74, 1), (79, 3), (0, 1)], [(83, 2), (81, 1), (79, 2), (0, 1)],
    [(82, 2), (81, 1), (79, 2), (0, 1)], [(78, 1), (79, 1), (81, 3), (0, 1)],
    [(78, 1), (76, 1), (79, 3), (76, 1)], [(77, 2), (79, 1), (76, 2), (0, 1)],

    [(77, 1), (79, 1), (84, 4)], [(84, 1), (82, 1), (79, 3), (0, 1)],
    [(81, 1), (77, 1), (84, 2), (81, 2)], [(79, 1), (77, 1), (74, 3), (0, 1)],
    [(79, 1), (81, 1), (86, 3), (84, 1)], [(84, 3), (79, 2), (0, 1)],
    [(81, 1), (82, 1), (86, 2), (84, 1), (82, 1)], [(79, 4), (0, 2)],
    [(84, 1), (82, 1), (77, 4)], [(80, 2), (79, 1), (75, 2), (0, 1)],
    [(77, 1), (80, 1), (85, 3), (0, 1)], [(82, 2), (79, 1), (75, 2), (0, 1)],
    [(77, 1), (75, 1), (70, 3), (0, 1)], [(74, 2), (73, 1), (78, 2), (0, 1)],
    [(71, 1), (73, 1), (78, 4)], [(76, 1), (78, 1), (83, 2), (81, 1), (79, 1)],

    [(74, 3), (76, 3)], [(81, 4), (83, 1), (85, 1)],
    [(86, 3), (83, 3)], [(83, 2), (81, 1), (80, 2), (0, 1)],
    [(81, 2), (83, 1), (85, 2), (81, 1)], [(85, 3), (82, 2), (0, 1)],
    [(86, 3), (85, 1), (83, 2)], [(86, 3), (84, 1), (82, 2)],
    [(84, 1), (86, 1), (88, 4)], [(86, 5), (0, 1)],
    [(83, 2), (81, 1), (78, 2), (0, 1)], [(76, 1), (78, 1), (76, 3), (0, 1)],

    [(74, 1), (76, 1), (81, 3), (0, 1)], [(78, 1), (76, 1), (73, 3), (0, 1)],
    [(76, 1), (79, 1), (81, 3), (0, 1)], [(79, 2), (76, 1), (74, 2), (0, 1)],
    [(74, 1), (76, 1), (79, 3), (0, 1)], [(78, 4), (0, 2)],
    [(0, 6)], [(0, 6)],
    [(81, 1), (78, 1), (76, 3), (0, 1)], [(74, 2), (76, 1), (78, 2), (0, 1)],
    [(79, 2), (78, 1), (76, 2), (0, 1)], [(74, 1), (71, 1), (76, 3), (0, 1)],
]
# 山谷里的圆号回声：笛子说完，下一小节远远地学一遍。小节号从 1 数。
ECHO = {2: (62, 64, 69), 6: (61, 64, 69), 10: (61, 64, 69), 14: (62, 64, 69), 24: (60, 62, 67),
        46: (61, 64, 69), 50: (62, 64, 69), 51: (64, 66, 71), 52: (62, 64, 69)}
# B 段的弦乐副旋律、C 段的圆号对位。
COUNTER = {21: [(62, 3), (65, 3)], 22: [(64, 6)], 23: [(62, 3), (65, 3)], 24: [(64, 3), (67, 3)],
           25: [(68, 6)], 26: [(63, 3), (60, 3)], 27: [(61, 3), (65, 3)], 28: [(67, 4), (70, 2)]}
HORN = {33: [(62, 1), (64, 1), (69, 4)], 34: [(69, 3), (66, 3)], 35: [(67, 1), (69, 1), (74, 4)], 36: [(71, 3), (68, 3)],
        37: [(64, 3), (69, 3)], 38: [(66, 3), (70, 3)], 39: [(71, 3), (66, 3)], 40: [(65, 3), (62, 3)],
        41: [(64, 1), (67, 1), (72, 4)], 42: [(62, 1), (64, 1), (69, 4)], 43: [(62, 6)], 44: [(64, 3), (61, 3)]}
assert len(HARMONY) == len(MELODY) == BARS
assert all(sum(n for _, n in bar) == BAR for bar in MELODY)


def lead_voices():
    """每个和弦挑离上一个最近的排列：声部平着走，不整块搬家。"""
    last, out = (57, 62, 66, 69), []
    for bar in HARMONY:
        row = []
        for bass, names in bar:
            pcs = [PC[n] for n in names.split()]
            best = min((sum(abs(a - b) for a, b in zip(v, last)) + .3 * abs(sum(v) / 4 - 62.5)
                        + 3 * max(v[3] - 71, 0) + 2 * max(v[3] - v[0] - 15, 0), v)
                       for v in (tuple(sorted(c)) for c in product(*[[k for k in range(53, 77) if k % 12 == p] for p in pcs]))
                       if all(b - a >= 2 for a, b in zip(v, v[1:])))[1]
            row.append((bass, best))
            last = best
        out.append(row)
    return out


CHORDS = lead_voices()


def chord_at(bar, pulse):
    row = CHORDS[bar]
    return row[1] if len(row) > 1 and pulse >= 3 else row[0]


def snap(bar, pulse, target, avoid=None):
    """离目标最近的和弦音。"""
    keys = {k % 12 for k in chord_at(bar, pulse)[1]}
    return min((k for k in range(48, 100) if k % 12 in keys and k != avoid), key=lambda k: abs(k - target))


# 全曲的呼吸：(小节, 力度)。首尾相同，循环处才不会突变；环境声不跟着走。
ARC = ((0, .8), (8, .9), (16, 1.), (17, .97), (24, 1.04), (26, .9), (29, .74), (30, .8), (32, 1.14),
       (39, 1.22), (40, 1.36), (42, 1.3), (44, .94), (45, .86), (50, .78), (53, .77), (56, .8))


class Breathing(Score):
    def add(self, signal, at, gain, pan=0., depth=.3, name=None):
        if name not in ('wind', 'water', 'seaplane'):
            gain *= float(np.interp(at / BAR % BARS, *zip(*ARC)))
        super().add(signal, at, gain, pan, depth, name)


s = Breathing(bpm=102, bars=BARS, bar=BAR, seed=6806, loose=.008)

HARP = {  # (时刻, 和弦里第几个音；4 以上是高八度)
    'sway': ((0, 0), (1, 2), (2, 3), (3, 1), (4, 3), (5, 2)),
    'climb': ((0, 0), (1, 1), (2, 2), (3, 3), (4, 5), (5, 3)),
    'drops': ((0, 0), (2, 3), (3, 2), (5, 4)),
    'ripple': tuple((i / 2, k) for i, k in enumerate((0, 2, 3, 4, 5, 4, 3, 2, 4, 3, 2, 1))),
    'mist': ((0, 1), (1.5, 3), (3, 4), (4.5, 6)),
    'sweep': tuple((i / 2, k) for i, k in enumerate((0, 1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3))),
    'thin': ((0, 0), (1, 2), (3, 4)),
}

for bar in range(BARS):
    start, number = bar * BAR, bar + 1
    part = 'A' if number <= 16 else 'B' if number <= 32 else 'C' if number <= 44 else 'E'
    cloud, peak = 25 <= number <= 30, 41 <= number <= 42
    fade = {45: 1., 46: 1., 47: .95, 48: .95}.get(number, .85) if part == 'E' else 1.
    bass, chord = CHORDS[bar][0]
    ladder = [k + 12 * o for o in (0, 1) for k in chord]

    # —— 主旋律 ——
    if part == 'C':
        s.line('strings', MELODY[bar], start, .15, -.12, .3)
        s.line('flute', MELODY[bar], start, .085, .06, .25)
        s.line('strings', MELODY[bar], start, .055, .25, .45, shift=-12)
    else:
        level = {'A': .112, 'B': .122, 'E': .096}[part] * (.86 if cloud else 1.)
        s.line('flute', MELODY[bar], start, level, -.05, .32 if cloud else .24)

    # —— 应答：木琴在右 ——
    held = next(((p, k) for p, k, n in ((sum(m for _, m in MELODY[bar][:i]), k, n) for i, (k, n) in enumerate(MELODY[bar]))
                 if k and n >= 3 and p == 2), None)
    if part in 'AE' and number not in (1, 51) and number < 55:
        if held:  # 笛子停在高处，木琴用动机的倒影往下答
            row = ((3, 76), (4, 74), (5, 69)) if number % 4 == 1 else ((3.5, 74), (4, 71), (5, 74))
        elif number % 2 == 0:
            row = ((5, 74), (5.5, 69))
        else:
            row = ()
        previous = None
        for pulse, target in row:
            previous = snap(bar, pulse, target, previous)
            s.note('marimba', previous, start + pulse, 1, .115 * fade, .5, .3)
        if number == 52:
            for pulse, key in ((1, 74), (2, 76), (3, 81)):
                s.note('marimba', key, start + pulse, 1, .1, .5, .4)
    if part == 'B' and not cloud and number < 31:
        for pulse in ((1, 2.5, 4) if number % 2 else (2, 3.5, 5)):  # 水面反光一样的错位三连
            s.note('marimba', snap(bar, pulse, 74 if pulse < 3 else 69), start + pulse, .8, .08, .5, .35)
    if part == 'C' and number < 43 and number % 2 == 0:
        for pulse, target in ((3, 78), (4, 81), (5, 69)):
            s.note('marimba', snap(bar, pulse, target), start + pulse, 1, .08, .55, .35)

    # —— 伴奏：竖琴在左，木弦补右后方 ——
    figure = ('sway' if number <= 4 else 'climb' if number <= 8 else 'sway' if number <= 12 else 'drops') if part == 'A' else \
        ('mist' if number in (29, 30) else 'climb' if number > 30 or number in (25, 26, 27, 28) else 'ripple') if part == 'B' else \
        ('sweep' if number not in (36, 40, 43, 44) else 'climb') if part == 'C' else \
        ('sway' if number <= 48 else 'thin' if number <= 54 else 'drops')
    gain = {'ripple': .046, 'sweep': .046, 'mist': .062, 'thin': .06}.get(figure, .066) * fade
    for pulse, k in HARP[figure]:
        now = chord_at(bar, pulse)[1]
        key = (list(now) + [x + 12 for x in now])[k]
        s.note('harp', key, start + pulse, 1.6, gain * (1.2 if pulse in (0, 3) else .85), -.42, .35)
    if part == 'A' and number >= 5 or number in (17, 18, 19, 20, 45, 46, 47, 48):
        for pulse in ((2, 5) if number % 4 else (2, 4, 5)):
            now = chord_at(bar, pulse)[1]
            for key in now[1:3]:
                s.note('guitar', key, start + pulse, .8, .048 * fade, .3, .4)

    # —— 低音：每小节先落稳，再朝下一个低音走 ——
    follow = CHORDS[(bar + 1) % BARS][0][0]
    later = chord_at(bar, 3)[0]
    tones = {k % 12 for k in chord_at(bar, 3)[1]}
    if later != bass:
        second = later
    else:
        middle = (bass + follow) / 2 if abs(follow - bass) > 4 else bass + (5 if bass < 44 else -5)
        second = min((k for k in range(35, 53) if k % 12 in tones and k != bass and k != follow), key=lambda k: abs(k - middle))
    volume = {'A': .1, 'B': .112, 'C': .135, 'E': .085}[part]
    if cloud:
        volume *= .75
    if number not in (29, 30, 51, 52):
        voice = 'bass' if part != 'E' else 'softbass'
        s.note(voice, bass, start, 2.7, volume, 0, .15)
        s.note(voice, second, start + 3, 1.8 if number % 2 == 0 else 2.7, volume * .72, 0, .15)
        if number % 2 == 0 and abs(follow - second) > 2 and part != 'E':
            s.note(voice, follow + (-2 if second < follow else 2) if (follow + (-2 if second < follow else 2)) % 12 in tones
                   else second, start + 5, .8, volume * .5, 0, .15)
        if part == 'C':
            s.note('softbass', bass + 12 if bass < 42 else bass, start, 5.6, .05, 0, .35)
    elif number != 30:
        s.note('softbass', bass, start, 11 if number == 29 else 5.6, .07, 0, .3)

    # —— 铺底：弦乐云海 ——
    rows = CHORDS[bar]
    for i, (_, keys) in enumerate(rows):
        span = BAR / len(rows)
        if part == 'A':
            if number >= 9:
                s.chord('strings', keys[:3], start + i * span, span + .3, .036 + .002 * (number - 9), .75, .72)
            else:
                s.chord('pad', keys[:3], start + i * span, span, .058, .7, .7)
        elif part == 'B':
            if number not in (29, 30):
                s.chord('strings', keys, start + i * span, span + .3, .046 if not cloud else .052, .8, .75)
            else:
                s.chord('pad', keys[1:], start, span, .062, .8, .8)
        elif part == 'C':
            s.chord('strings', keys, start + i * span, span + .3, .056 if number < 41 else .07, .85, .6)
            if number in (33, 34, 41, 42):
                s.chord('choir', keys[1:], start + i * span, span, .04, .6, .85)
        elif number <= 50 or number >= 53:
            s.chord('pad', keys[:3], start + i * span, span, .052, .7, .75)

    # —— 山谷与对位 ——
    if number in ECHO:
        near = 1.25 if number in (51, 52) else 1.
        for shift, level, pan in ((0, .13, -.55), (3, .065, .6)):
            for key, at, n in zip(ECHO[number], (0, 1, 2), (1, 1, 2.6 if shift == 0 else 1.6)):
                s.note('horn', key, start + shift + at, n * .95, level * near, pan, .85 if shift == 0 else 1.)
    if number in COUNTER:
        s.line('strings', COUNTER[number], start, .07, -.4, .4)
    if number in HORN:
        s.line('horn', HORN[number], start, .095 if peak or number == 33 else .06, .32, .45)

    # —— 光点与轻打击 ——
    if number in (17, 21, 33, 35, 41, 42):
        s.note('celesta', snap(bar, 0, 88), start + (0 if part == 'C' else 3), 3, .032, .6, .6)
    if part == 'B' and not cloud and number < 31:
        for pulse in ((1, 2, 4, 5) if number % 4 else (2, 5)):
            s.shaker(start + pulse, .024 if pulse in (2, 5) else .013, .4, 6500, 75)
    if part == 'C' and number < 43:
        s.drum(start, f=float(hertz(bass)), gain=.15 if number in (33, 41, 42) else .08)
        if number % 2 == 0:
            s.drum(start + 3, .045, float(hertz(second)))
        s.shaker(start + 2, .02, .4, 6500)
        s.shaker(start + 5, .024, .4, 6500)
    elif number in (9, 17, 21):
        s.drum(start, .06, float(hertz(bass)))
    if number in (32, 40):  # 推向云外
        for i in range(4):
            s.drum(start + 4 + i * .5, .03 + .015 * i, float(hertz(second)))

    # —— 环境：山风与礁湖水声轮流来 ——
    if bar % 4 == 0:
        s.swell(start - 1, 15, .09 if number not in (29, 49) else .12, 420, 1700, .9, .75, 'wind')
    elif bar % 4 == 2:
        for i, level in enumerate((.095, .06)):  # 一大一小两道礁湖的浪
            s.swell(start + i * 6, 8, level, 160, 620, .75, .65, 'water')

# 云开前的竖琴上行刮奏，末音正好落进 33 小节。
for i, key in enumerate((57, 62, 64, 67, 69, 74, 76, 79, 81, 86)):
    s.note('harp', key, 31 * BAR + 3.5 + i * .25, 2, .03 + .003 * i, -.5 + .1 * i, .45)


def seaplane(seconds):
    """小水上飞机：调在 C 上的柔和嗡鸣，带桨叶颤动，从左飞到右。"""
    t = np.arange(round(seconds * RATE)) / RATE
    x = t / seconds
    f = float(hertz(48)) * (1 + .012 * np.tanh((.5 - x) * 6))
    phase = TAU * np.cumsum(f) / RATE
    body = sum(np.sin(h * phase) / h ** 1.3 for h in range(1, 6)) * (.75 + .25 * np.sin(TAU * 17 * t))
    body = lowpass(body * np.sin(np.pi * x) ** 2, 1100)
    return body * np.cos(np.pi / 2 * x), body * np.sin(np.pi / 2 * x)


for signal, side in zip(seaplane(20 * s.eighth), (-.8, .8)):
    s.add(signal, 16 * BAR - 2, .045, side, .6, 'seaplane')

if __name__ == '__main__':
    s.write('jade-peak', '翡翠孤峰 · 山岚碧潮', hall=3., warmth=.15)
