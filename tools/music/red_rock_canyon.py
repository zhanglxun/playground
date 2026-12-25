"""红岩峡谷 · 日落回声 —— 一人一把吉他，对着峡谷喊一句，岩壁替他答三声。

动机：A–E–D–F♯（上跳五度、退一步、再跳到多利亚的大六度），节奏 3+3+2，尾音悬着不落地。
调性：A 多利亚 → C 大调（借 ♭VII、iv、♭VI）→ F 大调 → 经 E7 回 A 多利亚。94 BPM，4/4，44 小节，约 112 秒。

曲式（每段换配器、伴奏型和密度）：
  1–8   日落红岩  钢弦独奏动机，句尾留空给回声；伴奏只有几下拨弦，后半提琴长音浮出来
  9–16  矿车      马步扫弦、轻刷；口琴感 reed 在空隙里应答；一辆矿车从左到右咔嗒驶过
  17–28 拱门      转 C 大调，提琴带长笛唱拉宽的动机，低音从 C 半音走到 F♯；♭VI–♭VII–I 是全曲最开阔处
  29–36 篝火星空  F 大调，倒影动机交给口琴，只剩拨弦、低音、柴火噼啪和零星星光，远处有人吹口哨
  37–44 归途      吉他主题回来，提琴托着，E7sus4 上再问一遍动机，E7/G♯ 推回第一小节

层次：主奏（钢弦 / 提琴 / 口琴）· 应答（口琴 / 圆号 / 口哨）· 伴奏（尼龙弦）· 低音走线 · 铺底 · 峡谷风。
特色是峡谷回声：句尾按附点四分音符逐次延后，左右交替，一次比一次远、暗、轻；
撞上新和弦的那几个音不放，所以回声拖得再长也不会糊住和声。
"""
from functools import lru_cache

import numpy as np

from kit import RATE, TAU, Score, colored_noise, hertz, lowpass, tone

BARS, BAR = 44, 8
s = Score(bpm=94, bars=BARS, bar=BAR, swing=.14, seed=94)
fire = np.random.default_rng(7)

# 每小节一个和弦：(低音走线 [(音高, 时值)], 上方四个音)
HARMONY = [
    # 日落红岩：A 多利亚
    ((45, 52, 43), (57, 60, 64, 69)), ((42, 45, 42), (57, 62, 66, 69)),   # Am      D/F#
    ((43, 47, 42), (59, 62, 66, 71)), ((40, 45, 47), (57, 60, 64, 69)),   # Gmaj7   Am/E
    ((48, 52, 48), (55, 60, 64, 67)), ((47, 43, 47), (55, 59, 62, 67)),   # C       G/B
    ((45, 50, 42), (57, 62, 66, 69)), ((40, 47, 43), (55, 59, 62, 67)),   # D/A     Em7
    # 矿车：借 F，离调 E7/G#，经 Dm7–G7 转 C
    ((45, 52, 43), (57, 60, 64, 69)), ((42, 45, 42), (57, 62, 66, 69)),   # Am      D/F#
    ((41, 48, 43), (57, 60, 64, 69)), ((44, 40, 44), (56, 62, 64, 71)),   # Fmaj7   E7/G#
    ((45, 52, 45), (57, 60, 64, 69)), ((43, 48, 43), (55, 60, 64, 67)),   # Am      C/G
    ((41, 50, 41), (57, 60, 62, 69)), ((43, 50, 47), (55, 59, 62, 65)),   # Dm7/F   G7
    # 拱门：C 大调，低音半音下行，再从 ♭VI 登顶
    ((48, 43, 48), (55, 60, 64, 67)), ((47, 52, 47), (55, 59, 64, 67)),   # C       Em/B
    ((46, 41, 46), (58, 62, 65, 70)), ((45, 41, 45), (57, 60, 65, 69)),   # Bb      F/A
    ((44, 41, 44), (56, 60, 65, 68)), ((43, 48, 43), (55, 60, 64, 67)),   # Fm/Ab   C/G
    ((42, 50, 42), (57, 60, 66, 69)), ((43, 50, 43), (55, 59, 62, 67)),   # D7/F#   G
    ((44, 51, 45), (56, 60, 63, 68)), ((46, 50, 47), (58, 62, 65, 70)),   # Ab      Bb
    ((48, 43, 48), (60, 64, 67, 72)), ((46, 48, 46), (58, 60, 64, 67)),   # C       C7/Bb
    # 篝火星空：F 大调
    ((45, 0, 45), (57, 60, 65, 69)), ((43, 0, 41), (58, 62, 65, 67)),     # F/A     Gm7
    ((40, 0, 40), (58, 60, 64, 67)), ((41, 0, 48), (57, 60, 65, 69)),     # C7/E    F
    ((50, 0, 48), (57, 62, 65, 69)), ((46, 0, 46), (57, 62, 65, 69)),     # Dm      Bbmaj7
    ((47, 0, 41), (57, 62, 65, 69)), ((40, 0, 44), (56, 62, 64, 68)),     # Bm7b5   E7
    # 归途
    ((45, 52, 43), (57, 60, 64, 69)), ((42, 45, 42), (57, 62, 66, 69)),   # Am      D/F#
    ((41, 48, 41), (57, 60, 64, 69)), ((40, 43, 40), (55, 60, 64, 67)),   # Fmaj7   C/E
    ((38, 45, 45), (57, 62, 66, 69)), ((47, 50, 43), (55, 59, 62, 67)),   # D       G/B
    ((40, 47, 40), (57, 62, 64, 69)), ((44, 40, 44), (56, 62, 64, 68)),   # E7sus4  E7/G#
]
# 每小节一行：(音高, 八分音符数)，0 是换气
MELODY = [
    [(69, 3), (76, 3), (74, 2)], [(78, 4), (0, 4)], [(71, 3), (79, 3), (78, 2)], [(76, 5), (0, 3)],
    [(79, 3), (76, 1), (72, 2), (74, 2)], [(74, 3), (71, 3), (69, 2)], [(78, 3), (76, 1), (74, 2), (69, 2)], [(71, 4), (0, 4)],
    [(69, 3), (76, 3), (74, 2)], [(78, 3), (81, 3), (0, 2)], [(81, 3), (76, 1), (72, 2), (69, 2)], [(71, 3), (74, 1), (68, 2), (0, 2)],
    [(72, 3), (76, 1), (81, 4)], [(79, 3), (76, 3), (72, 2)], [(74, 3), (77, 1), (81, 4)], [(79, 3), (74, 3), (0, 2)],
    [(72, 3), (79, 5)], [(79, 2), (76, 2), (83, 4)], [(82, 3), (77, 1), (74, 4)], [(77, 3), (81, 3), (0, 2)],
    [(80, 3), (77, 1), (84, 4)], [(84, 2), (79, 2), (76, 4)], [(78, 3), (81, 1), (84, 2), (81, 2)], [(83, 5), (0, 3)],
    [(84, 3), (87, 5)], [(86, 3), (84, 1), (82, 4)], [(84, 3), (88, 5)], [(86, 2), (84, 2), (79, 3), (0, 1)],
    [(77, 3), (72, 3), (74, 2)], [(70, 5), (0, 3)], [(72, 3), (76, 1), (79, 4)], [(77, 5), (0, 3)],
    [(74, 3), (81, 3), (79, 2)], [(77, 3), (74, 3), (0, 2)], [(74, 3), (77, 1), (81, 4)], [(80, 3), (76, 3), (0, 2)],
    [(69, 3), (76, 3), (74, 2)], [(78, 5), (0, 3)], [(81, 3), (84, 3), (81, 2)], [(79, 5), (0, 3)],
    [(78, 3), (74, 1), (81, 4)], [(79, 3), (74, 3), (71, 2)], [(69, 3), (76, 3), (74, 2)], [(71, 4), (0, 4)],
]
assert len(HARMONY) == len(MELODY) == BARS
assert all(sum(n for _, n in bar) == BAR for bar in MELODY)


def swung(at):
    """打击与回声也跟着同一种松弛的后半拍走。"""
    return at + s.swing if int(at) == at and int(at) % 2 else at


@lru_cache(maxsize=256)
def steel(key, held, slide):
    """钢弦：两根差一点点的弦，泛音比尼龙弦多，开头可以从 `slide` 个半音外滑进来，长音带一点揉弦。"""
    t = np.arange(round((held + 1.5) * RATE)) / RATE
    bend = -slide * (1 - np.clip((t - .02) / .11, 0, 1)) ** 2
    bend = bend + .09 * np.sin(TAU * 5.2 * t) * np.clip((t - .4) / .5, 0, 1)
    signal = np.zeros_like(t)
    for detune in (-.022, .022):
        f = hertz(key + bend + detune)
        phase = TAU * np.cumsum(f) / RATE
        for h in range(1, 15):
            if hertz(key) * h < 9000:
                signal += np.sin(h * phase * (1 + .00005 * h * h)) * abs(np.sin(np.pi * h * .23)) / h ** 1.4 \
                    * np.exp(-t * (.75 + .36 * h))
    signal = signal * (1 - np.exp(-t * 650)) * np.exp(-np.maximum(t - held, 0) * 5) * np.minimum((t[-1] - t) / .05, 1)
    signal += .06 * colored_noise(np.random.default_rng(3), len(t), 1400, 4200) * np.exp(-t * 110)
    return signal * .7


def sound(voice, key, length, slide=0.):
    held = round(length * s.eighth, 4)
    if voice == 'steel':
        return steel(key, held, slide)
    body = tone(voice, round(float(key), 3), held)
    # 提琴和口琴当主奏时削掉一层毛边，循环几十遍也不扎耳
    return lowpass(body, 2100) if voice in ('fiddle', 'reed') else body


def lead(voice, bar, gain, pan, depth, shift=0, hold=.97):
    at, last = bar * BAR, 0
    for key, length in MELODY[bar]:
        if key:
            slide = 2. if last and key - last >= 4 and length >= 3 else (-1. if last - key >= 5 else 0.)
            level = gain * (1.06 if at % 8 == 0 else 1.) * (1 + s.rng.normal(0, .04))
            s.add(sound(voice, key + shift, length * hold, slide), swung(at) + abs(s.rng.normal(0, .02)) + 1e-5,
                  level, pan, depth, voice)
        last, at = key or last, at + length


def fits(key, at, length):
    """回声的音是否容于它响起时的和弦（长音还要容于下一小节），也不和同时的主旋律差半音。"""
    bars = {int(at // BAR) % BARS, int((at + min(length, 3) - .5) // BAR) % BARS}
    for bar in bars:
        tones = {k % 12 for k in (HARMONY[bar][0][0], *HARMONY[bar][1])}
        pitch = key % 12
        if pitch not in tones and any((pitch - k) % 12 in (1, 11) for k in tones):
            return False
        now = bar * BAR
        for other, span in MELODY[bar]:
            shared = min(now + span, at % (BARS * BAR) + min(length, 3)) - max(now, at % (BARS * BAR))
            if other and shared >= 1 and (key - other) % 12 in (1, 11):
                return False
            now += span
    return True


def canyon(voice, notes, at, gain, delay=3, side=1, times=3):
    """峡谷回声：同一个片段再响 `times` 次，左右交替，越来越远、越暗、越轻。`at` 是原句的时刻。"""
    for turn in range(times):
        start = at + delay * (turn + 1)
        for key, length in notes:
            if key and fits(key, start, length):
                body = lowpass(sound(voice, key, min(length, 3) * .9), (3000, 1900, 1200)[turn])
                fade = 1 - np.exp(-np.arange(len(body)) / RATE * (90, 45, 28)[turn])
                s.add(body * fade, swung(start) + 2e-5, gain * (.82, .6, .42)[turn],
                      side * (-.6, .72, -.85)[turn], (.5, .72, .92)[turn], 'echo')
            start += length


def answer(voice, bar, notes, gain, pan, depth, offset=0):
    s.line(voice, notes, bar * BAR + offset, gain, pan, depth)


# —— 主旋律 ——
for bar in range(BARS):
    section = 0 if bar < 8 else 1 if bar < 16 else 2 if bar < 28 else 3 if bar < 36 else 4
    if section in (0, 1, 4):
        lead('steel', bar, .15, -.1, .24)
    elif section == 2:
        lead('fiddle', bar, .062, -.12, .34)
        lead('flute', bar, .058, .02, .4)
        if bar >= 24:
            lead('fiddle', bar, .03, .2, .5, -12)
    else:
        lead('reed', bar, .088, -.08, .32)

# —— 峡谷回声：(小节, 起点, 片段, 声部, 音量, 先从哪边回来) ——
for bar, offset, notes, voice, gain, side in (
        (0, 6, [(74, 2), (78, 3)], 'steel', .15, 1), (2, 6, [(78, 2), (76, 3)], 'steel', .15, -1),
        (6, 6, [(69, 2), (71, 3)], 'steel', .15, 1),
        (9, 0, [(78, 3), (81, 3)], 'steel', .12, -1), (11, 3, [(74, 1), (68, 2)], 'steel', .12, 1),
        (15, 0, [(79, 3), (74, 3)], 'steel', .12, -1),
        (19, 0, [(77, 3), (81, 3)], 'flute', .075, 1), (23, 0, [(83, 3)], 'flute', .08, -1),
        (26, 3, [(88, 3)], 'flute', .05, 1), (27, 2, [(84, 2), (79, 3)], 'flute', .07, -1),
        (36, 6, [(74, 2), (78, 3)], 'steel', .15, 1), (38, 6, [(81, 2), (79, 3)], 'steel', .14, -1),
        (42, 6, [(74, 2), (71, 3)], 'steel', .15, 1)):
    canyon(voice, notes, bar * BAR + offset, gain, side=side)

# —— 应答与对位 ——
answer('fiddle', 4, [(64, 8), (62, 8), (66, 8), (67, 7)], .026, .42, .55)
answer('reed', 7, [(71, 1), (74, 1), (76, 2)], .04, .4, .42, 4)
answer('reed', 8, [(0, 8), (0, 5), (74, 1), (76, 2), (64, 6), (0, 2), (0, 5), (71, 1), (74, 2),
                   (0, 4), (69, 2), (72, 2), (67, 6), (0, 2), (0, 4), (74, 2), (72, 2), (71, 6), (0, 2)], .046, .4, .42)
answer('horn', 16, [(64, 4), (67, 4), (67, 4), (71, 4), (65, 4), (70, 4), (69, 4), (72, 4),
                    (72, 4), (68, 4), (67, 4), (72, 4), (69, 4), (72, 4), (74, 4), (71, 4),
                    (72, 4), (75, 4), (74, 4), (70, 4), (67, 4), (72, 4), (70, 4), (67, 3)], .042, .38, .5)
for bar, notes in ((29, [(74, 1), (77, 2)]), (31, [(81, 1), (84, 2)]), (33, [(81, 2)]), (35, [(83, 1), (80, 1)])):
    offset = 8 - sum(n for _, n in notes)  # 口哨在很远的地方接话，然后也被岩壁还回来
    answer('whistle', bar, notes, .036, .5, .8, offset)
    canyon('whistle', notes, bar * BAR + offset, .036, side=1, times=2)
answer('fiddle', 36, [(64, 8), (66, 8), (69, 8), (67, 8), (66, 4), (69, 4), (71, 8), (64, 8), (68, 7)], .03, .42, .52)
answer('reed', 39, [(72, 1), (76, 2)], .042, .38, .45, 5)
answer('reed', 43, [(71, 2), (74, 1)], .038, .38, .45, 4)

# —— 伴奏、低音、铺底、打击 ——
# 每种伴奏型：(时刻, 和弦里第几个音, 相对力度)。马步 = 一重两轻、后半拍靠后
SPARSE = ((0, 0, 1), (3, 2, .8), (4, 1, .7), (6, 3, .85))
SPARSE_B = ((0, 0, 1), (2, 1, .7), (3, 3, .85), (5, 2, .7), (6, 1, .65))
LOPE = ((0, 0, 1), (2, 1, .8), (2, 2, .8), (3, 3, .6), (4, 0, .8), (6, 1, .85), (6, 2, .85), (7, 3, .6))
LOPE_B = ((0, 0, 1), (2, 2, .8), (3, 3, .75), (5, 1, .6), (6, 2, .85), (6, 3, .8))
ROLL = ((0, 0, 1), (1, 1, .6), (2, 2, .75), (3, 3, .9), (4, 1, .6), (5, 2, .65), (6, 3, .85), (7, 2, .6))
ROLL_B = ((0, 0, 1), (1, 2, .6), (2, 3, .75), (3, 1, .8), (5, 3, .7), (6, 2, .8), (7, 1, .6))
EMBER = ((0, 0, 1), (2, 1, .7), (4, 3, .8), (5, 2, .6))
EMBER_B = ((1, 1, .7), (3, 2, .8), (4, 3, .7))
for bar, (walk, chord) in enumerate(HARMONY):
    start = bar * BAR
    section = 0 if bar < 8 else 1 if bar < 16 else 2 if bar < 28 else 3 if bar < 36 else 4
    figures = ((SPARSE, SPARSE_B), (LOPE, LOPE_B), (ROLL, ROLL_B), (EMBER, EMBER_B), (LOPE_B, SPARSE_B))[section]
    figure = figures[0] if bar % 4 in (0, 1) else figures[1] if bar % 4 == 2 else figures[bar // 4 % 2]
    level = (.062, .056, .054, .06, .058)[section]
    for at, index, weight in figure:
        up = 12 if section == 2 and index in (0, 1) and at else 0
        s.note('guitar', chord[index] + up, start + at, 2.2, level * weight, .34 if index % 2 else .22, .36)

    thin = section == 3
    for at, length, key, weight in ((0, 5.6 if thin else 2.8, walk[0], 1), (3, 2.7, walk[1], .62), (6, 1.8, walk[2], .72)):
        if key and not (section == 0 and bar < 4 and at == 3):
            s.note('softbass' if thin else 'bass', key, start + at, length, (.08, .082, .087, .066, .08)[section] * weight, 0, .2)

    bed = 'strings' if section == 2 else 'pad'
    pad = (.022, .018, .026, .015, .022)[section] * (1.25 if 24 <= bar < 28 else 1)
    s.chord(bed, chord[:3] if section != 2 else chord, start, 8, pad, width=.65, depth=.72)
    if 24 <= bar < 28:
        s.chord('choir', chord[1:], start, 7.6, .012, width=.7, depth=.85)

    if section in (1, 2, 4):  # 刷子落在二、四拍；蹄声一重两轻，每小节换个走法
        for at in (2, 6):
            s.shaker(start + at, .055, -.3, 4600, 24, .32)
        steps = ((0, 3, 4, 7), (0, 3, 6), (0, 2, 3, 7), (0, 3, 4, 5))[bar % 4]
        for at in steps:
            s.wood(swung(start + at), .036 if at == 0 else .022, 430 if at % 4 == 0 else 520, -.42, .42)
        if section == 2:
            for at in (3, 5) if bar % 2 else (1, 5, 7):
                s.shaker(swung(start + at), .018, .42, 6800, 70, .3)
    if section == 0 and bar >= 4:
        s.shaker(start + 6, .035, -.3, 4200, 22, .4)
    if bar % 4 == 0 and section != 3:
        s.drum(start, .1 if section == 2 else .06, 65, 0, .5)
    if 24 <= bar < 28:
        s.drum(start, .085, 65, 0, .5)
        s.drum(start + 6, .04, 82, .1, .5)

# 矿车：铁轮过轨缝，成对的咔嗒声从左远处滚到右远处
for turn in range(15):
    at, where = 11 * BAR + turn * 2.5, turn / 14
    near = np.sin(np.pi * (.12 + .76 * where))
    for offset, f in ((0, 1180), (.42, 1040)):
        s.wood(at + offset, .021 * near, f, -.8 + 1.6 * where, .8 - .35 * near)

# 篝火：稀疏的柴火噼啪；星光：几点钢片琴，不成旋律
for at in np.sort(fire.uniform(28 * BAR, 36 * BAR, 46)):
    s.shaker(at, fire.uniform(.006, .018), fire.uniform(-.5, -.15), fire.uniform(2600, 5200), 130, .3)
for bar, offset, index in ((28, 5, 3), (29, 2.5, 2), (31, 1.5, 2), (32, 6, 1), (33, 3.5, 3), (34, 5, 0), (35, 2, 2), (36, 4, 1)):
    s.note('celesta', HARMONY[bar][1][index] + 12, bar * BAR + offset, 3, .022, (-.65, .6, .2)[index % 3], .75)

# 峡谷风：长短不一的阵风，夜里更低更静，登高时更亮
for at, length, gain, low, high in ((0, 26, .05, 180, 800), (30, 34, .04, 220, 1000), (76, 30, .035, 200, 900), (120, 40, .045, 260, 1300),
                                    (182, 44, .055, 280, 1500), (232, 28, .035, 150, 600), (268, 24, .03, 150, 600), (296, 40, .045, 200, 900), (338, 30, .045, 180, 800)):
    s.swell(at, length, gain, low, high)

s.write('red-rock-canyon', '红岩峡谷 · 日落回声', hall=3.4)
