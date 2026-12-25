"""珊瑚群岛 · 扬帆潮声 —— 开船、靠岸、钓鱼的六座小岛。原创，全部现场合成。

运行：python3 tools/music/coral_archipelago.py
G 大调加明亮的降七音，4/4 轻摇摆，四分音符 = 100，40 小节，96 秒。

动机「扬帆」D–G–A：先跳四度、再上一级，停在高处。全曲由它长出来：
  移位（C–F–G、E–A–B、A–D–E）、倒影（D–A–G 下行）、拉长一倍（手风琴独奏和高点的内声部），
  还有跨小节的弱起（D–G | A——，两次升帆都从这里起）。
曲式：
  1–8   解缆：木笛 + 吉他分解，低音 G–A–B–C 一级级上行；钢鼓在段末把动机接过去
  9–16  顺风：钢鼓主奏，木笛在句尾应答；手风琴反拍、手鼓；E7/G#、Cm/Eb 两处变色
  17–24 停船等鱼：转到降 B 大调，手风琴低声唱拉长的动机，吉他只剩三下一组，没有打击
  25–36 升帆：低音 G–F#–F–E–Eb–D 半音下行，笛与钢鼓八度齐奏，弦乐、圆号、竖琴全开；
        33–35 小节降六–降七–主（Eb–F–G）是全曲最高点
  37–40 归航：退到钢鼓、吉他和水声，停在属和弦上，自然接回第 1 小节
层次：主旋律（笛 / 钢鼓 / 手风琴轮流）· 应答与内声部 · 吉他、竖琴 · 走动的低音 · 铺底弦乐 · 船身水声与帆风。
钓鱼玩法有清脆的提示音，所以这里不用钟琴一类的高音，钢鼓起音也做圆、不超过 MIDI 86；
钓到鱼的提示音就是 (E5–)G5–C6 上行，钢鼓不要写这个琶音。
"""
import numpy as np

from kit import RATE, TAU, Score, colored_noise, hertz

SWING = .16
s = Score(bpm=100, bars=40, bar=8, swing=SWING, seed=1227)

# —— 和声：每小节一个或两个 (低音级进见 BASS)，四声部尽量就近连接 ——
G, G9 = (59, 62, 67, 71), (59, 62, 67, 69)
F, F9 = (57, 60, 65, 69), (60, 65, 67, 69)
C, C9 = (60, 64, 67, 72), (60, 62, 64, 67)
AM, EM, E7, CM = (60, 64, 67, 69), (59, 64, 67, 71), (59, 62, 64, 68), (60, 63, 67, 70)
D, DSUS, D7, D7SUS = (57, 62, 66, 69), (57, 62, 67, 69), (57, 60, 62, 66), (57, 60, 62, 67)
BB, BB9, GM, EB, CM7, FSUS = (58, 62, 65, 70), (58, 60, 62, 65), (58, 62, 65, 67), (58, 63, 67, 70), (58, 60, 63, 67), (58, 60, 65, 67)
HARMONY = [
    [(57, 59, 62, 67)], [F], [G9], [C9], [(57, 64, 67, 69), AM], [EM], [F9], [DSUS, D],
    [G], [E7], [AM], [D], [G], [C], [CM], [D],
    [BB9], [GM], [EB], [FSUS, F], [BB], [EB], [CM7], [D7SUS, D7],
    [G9], [D], [F], [(55, 60, 64, 67)], [(55, 58, 63, 67)], [(55, 59, 62, 67)], [(57, 60, 64, 67)], [D7],
    [EB], [F], [G], [G9],
    [C9], [G9], [AM], [DSUS, D],
]
BASS = [
    [(43, 3), (50, 3), (43, 2)], [(45, 3), (48, 3), (45, 2)], [(47, 3), (50, 3), (47, 2)], [(48, 3), (43, 4), (47, 1)],
    [(45, 3), (40, 4), (45, 1)], [(43, 3), (47, 3), (43, 2)], [(41, 3), (48, 3), (41, 1), (40, 1)], [(38, 4), (45, 2), (42, 2)],
    [(43, 3), (47, 3), (43, 2)], [(44, 3), (47, 3), (44, 2)], [(45, 3), (48, 3), (45, 1), (43, 1)], [(42, 3), (45, 3), (42, 1), (45, 1)],
    [(47, 3), (43, 3), (47, 2)], [(48, 3), (43, 4), (41, 1)], [(39, 3), (43, 3), (39, 2)], [(38, 4), (42, 2), (45, 2)],
    [(46, 7), (45, 1)], [(43, 7), (41, 1)], [(39, 6), (43, 2)], [(41, 7), (40, 1)],
    [(38, 8)], [(39, 5), (46, 3)], [(48, 5), (43, 3)], [(38, 4), (45, 2), (42, 2)],
    [(43, 3), (50, 3), (43, 2)], [(42, 3), (45, 3), (42, 2)], [(41, 3), (48, 3), (41, 2)], [(40, 3), (43, 3), (40, 2)],
    [(39, 3), (46, 3), (39, 2)], [(38, 3), (43, 3), (47, 2)], [(45, 3), (48, 3), (45, 1), (40, 1)], [(38, 3), (45, 3), (38, 2)],
    [(39, 3), (46, 3), (39, 1), (40, 1)], [(41, 3), (48, 3), (41, 1), (42, 1)], [(43, 3), (50, 3), (43, 1), (45, 1)], [(47, 3), (43, 3), (47, 2)],
    [(48, 5), (43, 3)], [(47, 5), (43, 3)], [(45, 5), (40, 3)], [(38, 4), (45, 2), (42, 2)],
]
# —— 主旋律，每小节 8 个八分；0 是换气 ——
MELODY = [
    [(74, 1), (79, 1), (81, 4), (79, 1), (76, 1)], [(77, 3), (76, 1), (72, 3), (0, 1)],
    [(74, 1), (79, 1), (81, 2), (83, 3), (81, 1)], [(79, 4), (0, 4)],
    [(76, 1), (81, 1), (83, 2), (81, 2), (79, 2)], [(79, 1), (76, 1), (71, 4), (0, 2)],
    [(72, 1), (77, 1), (79, 2), (81, 3), (79, 1)], [(81, 3), (79, 1), (78, 2), (0, 2)],
    [(74, 1), (79, 1), (81, 2), (83, 2), (79, 2)], [(80, 3), (83, 1), (76, 2), (0, 2)],
    [(76, 1), (81, 1), (84, 2), (83, 1), (81, 1), (79, 2)], [(81, 3), (78, 1), (74, 2), (0, 2)],
    [(74, 1), (79, 1), (83, 2), (86, 3), (83, 1)], [(84, 3), (79, 1), (76, 2), (0, 2)],
    [(75, 1), (79, 1), (84, 3), (82, 1), (79, 2)], [(81, 4), (0, 4)],
    [(65, 2), (70, 2), (72, 4)], [(70, 3), (67, 1), (65, 3), (0, 1)],
    [(67, 2), (72, 2), (74, 2), (72, 2)], [(72, 4), (0, 4)],
    [(70, 2), (74, 2), (77, 4)], [(79, 3), (77, 1), (75, 2), (70, 2)],
    [(72, 2), (75, 2), (79, 4)], [(79, 4), (78, 2), (0, 2)],
    [(81, 3), (83, 1), (86, 4)], [(86, 2), (81, 1), (78, 1), (81, 4)],
    [(84, 3), (81, 1), (77, 2), (79, 1), (81, 1)], [(79, 2), (84, 2), (88, 3), (0, 1)],
    [(87, 3), (86, 1), (82, 2), (79, 2)], [(83, 3), (81, 1), (79, 3), (0, 1)],
    [(76, 1), (81, 1), (84, 3), (83, 1), (81, 2)], [(81, 2), (84, 2), (78, 2), (74, 1), (79, 1)],
    [(82, 3), (84, 1), (87, 4)], [(81, 2), (84, 2), (89, 4)],
    [(86, 6), (83, 2)], [(83, 3), (81, 1), (79, 3), (0, 1)],
    [(67, 1), (72, 1), (74, 3), (0, 3)], [(83, 3), (79, 1), (74, 3), (0, 1)],
    [(72, 1), (76, 1), (79, 2), (81, 3), (0, 1)], [(79, 4), (78, 2), (0, 2)],
]
# —— 手风琴的内声部（水手味都在这里）。空列表 = 不出声 ——
INNER = {
    3: [(0, 4), (67, 1), (72, 1), (74, 2)], 4: [(64, 4), (72, 4)], 5: [(71, 8)], 6: [(69, 4), (72, 4)], 7: [(74, 4), (0, 4)],
    24: [(62, 2), (67, 2), (69, 4)], 25: [(69, 4), (66, 4)], 26: [(65, 3), (69, 1), (72, 4)], 27: [(72, 4), (67, 4)],
    28: [(67, 2), (70, 2), (75, 4)], 29: [(74, 6), (71, 2)], 30: [(72, 4), (69, 2), (67, 2)], 31: [(66, 4), (69, 4)],
    32: [(67, 2), (70, 2), (75, 4)], 33: [(72, 4), (77, 4)], 34: [(62, 2), (67, 2), (69, 4)], 35: [(71, 6), (0, 2)],
}
# —— 句尾应答：(声部, 小节, 从第几个八分起, 音符) ——
ANSWERS = [
    ('pan', 7, 4, [(69, 1), (74, 1), (76, 2)]),
    ('flute', 9, 4, [(88, 1), (86, 1), (83, 2)]), ('flute', 11, 4, [(81, 1), (86, 1), (88, 2)]),
    ('flute', 13, 4, [(79, 1), (84, 1), (86, 2)]), ('flute', 15, 4, [(86, 1), (81, 1), (78, 2)]),
    ('pan', 17, 4, [(70, 1), (74, 1), (77, 2)]), ('pan', 19, 4, [(72, 1), (77, 1), (79, 2)]),
    ('flute', 23, 6, [(74, 1), (79, 1)]),
    ('flute', 36, 4, [(79, 1), (84, 1), (86, 2)]),
]
assert len(HARMONY) == len(BASS) == len(MELODY) == s.bars
assert all(sum(n for _, n in bar) == s.bar for bar in [*MELODY, *BASS, *INNER.values()])


def swung(at):
    """扫弦里的每根弦要一起推后，不能只推第一根。"""
    return at + SWING if at % 2 == 1 else at


def pan_note(key, at, length, gain, pan=.15, depth=.3):
    """钢鼓：起音圆，八度泛音晚一点点才“开花”。kit 里的那只更脆，容易和钓鱼提示音混。"""
    held = length * s.eighth
    t = np.arange(round((held + 1.1) * RATE)) / RATE
    f = float(hertz(key))
    signal = (np.sin(TAU * f * t + .5 * np.exp(-t * 9) * np.sin(TAU * f * t)) * np.exp(-t * 2.3)
              + .42 * np.sin(TAU * f * 2.003 * t) * np.exp(-t * 3.4) * (1 - np.exp(-t * 45))
              + .13 * np.sin(TAU * f * 3.01 * t) * np.exp(-t * 7)
              + .05 * np.sin(TAU * f * 4.12 * t) * np.exp(-t * 14))
    signal *= (1 - np.exp(-t * 130)) * np.exp(-np.maximum(t - held, 0) * 4) * np.minimum((t[-1] - t) / .05, 1)
    s.add(signal, swung(at) + abs(s.rng.normal(0, .005)) / s.eighth + 1e-5, gain * (1 + s.rng.normal(0, .06)), pan, depth, 'pan')


def pan_line(notes, at, gain, shift=0, **where):
    for key, length in notes:
        if key:
            pan_note(key + shift, at, length, gain, **where)
        at += length


def strum(keys, at, length, gain, down=True, pan=-.5):
    for i, key in enumerate(keys if down else keys[::-1]):
        s.note('guitar', key, swung(at) + i * .07 + 1e-4, length, gain, pan + i * .08, .32)


def hull(at, gain, pan, low=240, high=1000):
    """浪拍船舷：快进慢退的一小团水声，里面有不匀的咕噜。"""
    n = round(1.5 * RATE)
    t = np.arange(n) / RATE
    gurgle = .55 + .45 * colored_noise(s.rng, n, 4, 14)
    shape = (1 - np.exp(-t * 11)) * np.exp(-t * 3.2) * np.minimum((1.5 - t) / .2, 1)
    s.add(colored_noise(s.rng, n, low, high) * gurgle * shape, at, gain, pan, .6, 'hull')


for bar in range(s.bars):
    start = bar * 8
    section = 0 if bar < 8 else 1 if bar < 16 else 2 if bar < 24 else 3 if bar < 36 else 4
    chords = HARMONY[bar]
    first, last = chords[0], chords[-1]
    peak = 32 <= bar < 35
    odd = bar % 2

    # 主旋律：笛 → 钢鼓 → 手风琴 → 笛与钢鼓 → 钢鼓
    tune = MELODY[bar]
    if section == 0:
        s.line('flute', tune, start, .088, -.14, .26)
    elif section == 1:
        pan_line(tune, start, .125, pan=.16, depth=.26)
    elif section == 2:
        s.line('accordion', tune, start, .105, .1, .3, hold=.98)
    elif section == 3:
        s.line('flute', tune, start, .115 if peak else .1, -.16, .24)
        pan_line(tune, start, .1, shift=-12, pan=.3, depth=.3)
    elif bar < 39:
        pan_line(tune, start, .105, pan=.12, depth=.34)
    else:
        s.line('flute', tune, start, .07, -.14, .34)

    if bar in INNER:
        s.line('accordion', INNER[bar], start, .062 if section == 3 else .05, .5, .4, hold=.97)
        if section == 3:
            s.line('horn', INNER[bar], start, .07 if peak else .046, -.42, .55, hold=.97)

    # 吉他：每段换一种摇法，单双小节也不同
    def at_slot(slot):
        return first if slot < 4 else last
    if section in (0, 4):
        picks = ((0, 0), (2, 2), (3, 1), (4, 3), (6, 2), (7, 1)) if not odd else ((0, 0), (1, 2), (3, 3), (5, 1), (6, 2))
        for slot, k in picks:
            s.note('guitar', at_slot(slot)[k], start + slot, 2, .085 if slot in (0, 4) else .066, -.48, .32)
        if section == 0 and bar >= 4:
            s.note('guitar', last[3], start + 4, 2, .05, -.4, .32)
    elif section == 1:
        for slot, down, level in ((0, True, 1), (3, False, .7), (4, True, .8)) if bar % 4 == 3 else (((0, True, 1), (3, False, .7), (4, True, .8), (7, False, .6)) if not odd else
                                  ((0, True, 1), (2, True, .6), (3, False, .7), (5, False, .7), (6, True, .8))):
            strum(at_slot(slot), start + slot, 1.5, .046 * level, down)
        for slot in ((2, 6) if not odd else (1, 6)):
            for i, key in enumerate(at_slot(slot)[1:]):
                s.note('accordion', key, start + slot, .55, .017, .42 + .1 * i, .42)
    elif section == 2:
        for slot, k in (((0, 0), (3, 2), (6, 3)) if not odd else ((0, 1), (3, 3), (5, 2))):
            s.note('guitar', at_slot(slot)[k], start + slot, 3, .064, -.5, .42)
    else:
        for slot, down, level in ((0, True, 1), (2, True, .6), (3, False, .8), (6, True, .8)) if bar % 4 == 3 else (((0, True, 1), (2, True, .6), (3, False, .7), (5, False, .7), (6, True, .8), (7, False, .55)) if not odd else
                                  ((0, True, 1), (3, False, .8), (4, True, .7), (6, True, .8), (7, False, .6))):
            strum(at_slot(slot), start + slot, 1.4, .044 * level, down, -.6)
        # 竖琴像一格格升起的帆索：先上后下
        for i, k in enumerate((0, 1, 2, 3, 2, 3, 1, 2) if not odd else (0, 2, 1, 3, 2, 1, 2, 3)):
            s.note('harp', at_slot(i)[k] + 12, start + i, 1.6, .036 if i % 4 == 0 else .026, .62, .45)

    # 低音
    at = start
    for i, (key, n) in enumerate(BASS[bar]):
        s.note('softbass' if section in (2, 4) else 'bass', key, at, n * .9, (.1 if i == 0 else .074) * {1: 1, 3: 1.05, 0: .8}.get(section, .62), 0, .15)
        # 高八度叠一根拨弦：小音箱放不出低频，靠它听见低音在走
        s.note('guitar', key + 12, at, n * .8, .062 if section in (1, 3) else .042, .06, .25)
        at += n

    # 铺底
    span = 8 / len(chords)
    for i, chord in enumerate(chords):
        if section == 3:
            s.chord('strings', chord, start + i * span, span, .036 if peak else .026, .85, .62)
            if peak:
                s.chord('strings', [key + 12 for key in chord[1:3]], start, span, .02, .7, .7)
        elif section == 2:
            s.chord('pad', chord, start + i * span, span, .026, .9, .72)
        elif bar >= 4:
            s.chord('pad', chord[:3], start + i * span, span, .024, .85, .68)

    # 打击：等鱼和归航时没有
    if section == 0 and bar >= 4:
        for slot in ((3, 6) if odd else (2, 7)):
            s.shaker(start + slot, .06, .4, 6000)
    if section in (1, 3):
        for slot, level in (((0, 1), (3, .6), (6, .85)) if not odd else ((2, .7), (4, 1), (7, .55))):
            s.hand(start + slot, .085 * level, 165 if slot in (0, 4) else 220, -.22, .36, .2)
        for slot in ((1, 2, 5, 6) if not odd else (2, 3, 6)):
            s.shaker(start + slot, .08 if slot % 4 == 2 else .05, .45, 6500)
    if section == 3 and (bar % 4 == 0 or peak):
        s.drum(start, .13 if peak else .09, 65)
    if bar in (15, 31):
        for slot, f in ((5, 220), (6, 190), (7, 165)):
            s.hand(start + slot, .06 + .015 * (slot - 5), f, -.1, .4, .15)

    # 环境：船身水声两边轮流拍，间隔不等
    quiet = 1.35 if section in (2, 4) else 1
    hull(start + (.6, 2.3, 1.2, 3.1)[bar % 4], .2 * quiet, -.65 if odd else .65)
    if section in (2, 4) or bar % 4 == 1:
        hull(start + (5.2, 6.4, 4.7, 5.9)[bar % 4], .14 * quiet, .5 if odd else -.5, 200, 700)
    if not odd:
        s.swell(start, 16, .026 if section != 3 else .034, 140, 700, .85, .8)

# 帆鼓起来的风：在两次升帆的弱起前涨满
s.swell(22 * 8, 24, .035, 500, 2400, .8, .9, 'sailwind')
s.swell(30.5 * 8, 32, .045, 500, 2600, .8, .9, 'sailwind')
for voice, bar, slot, notes in ANSWERS:
    if voice == 'pan':
        pan_line(notes, bar * 8 + slot, .085 if bar < 16 else .062, pan=.45, depth=.3 if bar < 16 else .6)
    else:
        s.line('flute', notes, bar * 8 + slot, .085 if bar == 23 else .058, -.45 if bar < 23 else -.16, .42)

if __name__ == '__main__':
    s.write('coral-archipelago', '珊瑚群岛 · 扬帆潮声', hall=2.6, wet=1.)
