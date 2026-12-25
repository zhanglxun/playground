"""新西兰「南岛 · 原野」——原创，不引用任何毛利、凯尔特或其他现有旋律。

动机：G–D–E–A（上五度、再上一步、落下五度），像翻过一道山脊再滑进谷地。全曲由它长出来：
  开头原形；第 11、13 小节逐级移高；第 33 小节移到降 E 大调；第 49 小节倒影 E–A–G–D；
  第 57–60 小节拉长成每小节一个音 E–B–升C–升F。
G 大调，6/8，附点四分 = 76，64 小节，约 101 秒。
曲式：
  1–16  草场：提琴主奏，吉他滚动分解；低音先一路下行，后半一路半音上行（离调 A/C#、B7/D#）。
  17–32 羊群上坡：高音哨笛主奏，提琴在下面对位，圆号应答；借用和弦 F 与 Cm/Eb。
  33–48 雪山出现：转到降 E 大调，弦乐齐奏、圆号与山谷回声，全曲高点；经 Am7b5–D 回 G。
  49–64 湖边木屋：退到低音区提琴、稀疏的吉他和远处羊铃，再由哨笛带着拉长的动机走回开头。
层次：主旋律 / 对位与圆号应答 / 吉他 / 低音 / 弦乐铺底，加上轻框鼓；环境是高原风。
"""
import numpy as np

from kit import RATE, TAU, Score, lowpass, tone

BAR, BARS = 6, 64
# (低音, 四个声部)
CHORDS = {
    'G': (43, (55, 59, 62, 67)), 'G/B': (47, (55, 59, 62, 67)), 'G/D': (50, (55, 59, 62, 67)), 'G/Dlow': (38, (55, 59, 62, 67)),
    'D/F#': (42, (57, 62, 66, 69)), 'D': (50, (57, 62, 66, 69)), 'Dlow': (38, (57, 60, 62, 66)), 'D7': (50, (57, 60, 62, 66)),
    'D7/C': (48, (57, 62, 66, 69)), 'Dsus': (50, (55, 57, 62, 67)),
    'Em7': (40, (55, 59, 62, 64)), 'Em': (52, (55, 59, 64, 67)), 'Em/G': (43, (55, 59, 64, 67)),
    'C': (48, (55, 60, 64, 67)), 'Cmaj7': (48, (55, 59, 64, 67)), 'C/E': (40, (55, 60, 64, 67)),
    'Am7': (45, (55, 60, 64, 67)), 'Bm7': (47, (57, 62, 66, 69)), 'Bm/F#': (42, (59, 62, 66, 71)),
    'A/C#': (49, (57, 61, 64, 69)), 'A7/C#': (49, (55, 61, 64, 69)), 'A7/C#low': (37, (55, 61, 64, 69)),
    'B7/D#': (51, (57, 59, 66, 69)), 'F': (41, (57, 60, 65, 69)), 'Cm/Eb': (39, (55, 60, 63, 67)), 'Cm': (48, (55, 60, 63, 67)),
    'Eb': (51, (55, 58, 63, 67)), 'Bb/D': (50, (58, 62, 65, 70)), 'Cm7': (48, (58, 60, 63, 67)), 'Bb': (46, (58, 62, 65, 70)),
    'Ab': (44, (56, 60, 63, 68)), 'Eb/G': (43, (58, 63, 67, 70)), 'Fm7': (41, (56, 60, 63, 68)), 'Bbsus': (46, (58, 60, 65, 70)),
    'G7/D': (50, (55, 59, 65, 67)), 'Gm/Bb': (46, (55, 58, 62, 67)), 'Am7b5': (45, (55, 60, 63, 67)),
}
HARMONY = '''
G D/F# Em7 G/D Cmaj7 G/B Am7 D          G/B C A/C# D B7/D# Em C D7
G D C G/B Am7 Em/G F D/F#               G Bm/F# F C/E Cm/Eb G/Dlow A7/C#low Dlow
Eb Bb/D Cm7 Bb Ab Eb/G Fm7 Bbsus        Eb G7/D Cm7 Gm/Bb Ab Eb/G Am7b5 D
Cmaj7 G/B Am7 Em7 Cmaj7 Bm7 A7/C# Dsus  Em B7/D# A7/C# D7/C G/B Cm G/D D7
'''.split()


def bars(text):
    """'67.3 74.2 76.1 | ...'：音高.时值，0 是呼吸；每小节必须满 6 个八分。"""
    out = [[tuple(int(v) for v in item.split('.')) for item in bar.split()] for bar in text.split('|')]
    assert all(sum(n for _, n in bar) == BAR for bar in out), [b for b in out if sum(n for _, n in b) != BAR]
    return out


MELODY = bars('''
67.3 74.2 76.1 | 69.5 0.1 | 71.3 74.2 76.1 | 79.3 74.1 0.2 | 76.2 79.1 83.3 | 81.2 79.1 74.3 | 72.3 76.2 74.1 | 69.3 0.3 |
67.2 74.1 79.3 | 76.4 0.2 | 69.3 76.2 78.1 | 71.1 69.3 0.2 | 71.3 78.2 79.1 | 83.3 79.3 | 76.2 79.1 81.3 | 78.2 74.1 0.3 |
79.3 86.2 88.1 | 81.4 0.2 | 84.2 83.1 79.2 0.1 | 86.4 0.2 | 0.1 88.2 84.2 81.1 | 83.2 79.3 0.1 | 81.1 84.2 81.3 | 78.3 0.3 |
79.2 86.1 88.3 | 86.3 83.2 0.1 | 84.1 86.2 81.3 | 79.4 0.2 | 0.1 75.1 79.1 84.3 | 83.2 79.1 74.3 | 76.2 79.1 81.3 | 81.3 0.3 |
75.3 82.2 84.1 | 77.4 0.2 | 79.3 82.2 84.1 | 86.3 82.2 0.1 | 84.3 86.2 87.1 | 82.4 0.2 | 80.3 84.2 82.1 | 77.3 0.3 |
87.3 82.2 84.1 | 83.3 79.2 0.1 | 84.2 87.1 91.3 | 86.2 82.3 0.1 | 84.3 80.2 82.1 | 79.4 0.2 | 75.3 79.2 81.1 | 78.4 0.2 |
76.3 69.2 67.1 | 74.4 0.2 | 72.3 67.2 64.1 | 71.3 0.3 | 0.1 67.2 71.2 72.1 | 74.3 69.2 66.1 | 67.2 69.1 73.3 | 74.3 0.3 |
76.6 | 83.4 81.2 | 85.5 83.1 | 78.4 0.2 | 79.3 74.2 0.1 | 75.3 79.2 75.1 | 74.3 71.2 67.1 | 69.3 0.3
''')

# 副旋律：第 9 小节起由低音区弦乐，17 小节起提琴，33 起哨笛（高处）与圆号，57 起提琴。长音对短句，短句填长音。
COUNTER = {
    8: ('strings', '0.3 62.3 | 64.3 67.3 | 64.3 61.3 | 62.3 66.3 | 66.3 63.3 | 67.3 71.3 | 72.3 69.3 | 69.2 72.1 69.3'),
    16: ('fiddle', '71.6 | 0.1 66.2 69.1 74.2 | 76.3 67.3 | 0.1 71.2 74.1 79.2 | 76.3 72.3 | 71.3 67.3 | 69.3 65.3 | 0.1 69.2 66.1 62.2'),
    24: ('fiddle', '71.3 74.3 | 74.3 71.2 74.1 | 72.6 | 0.1 72.2 76.1 72.2 | 67.6 | 74.3 71.3 | 73.3 69.3 | 0.1 69.2 72.1 74.2'),
    32: ('strings', '67.6 | 0.1 65.2 70.1 74.2 | 75.3 72.3 | 74.3 70.3 | 72.6 | 0.1 70.2 75.1 79.2 | 72.3 68.3 | 0.1 65.2 70.1 72.2'),
    40: ('strings', '79.3 75.3 | 74.3 71.3 | 75.3 72.2 75.1 | 74.6 | 72.3 68.3 | 0.1 70.2 67.1 63.2 | 72.6 | 0.1 69.2 74.1 72.2'),
    56: ('fiddle', '67.3 71.3 | 69.3 66.2 69.1 | 67.3 69.3 | 0.1 69.2 74.1 72.2 | 71.6 | 67.6 | 67.3 62.3 | 0.1 62.2 66.1 60.2'),
}
# 圆号：(小节, 第几个八分, [(音高, 时值)...])；同一句隔三个八分从远处再响一次，是山谷的回声。
HORN = [(17, 2, [(57, 1), (62, 3)]), (23, 2, [(69, 1), (62, 3)]), (27, 2, [(60, 1), (67, 3)]),
        (32, 0, [(63, 3), (70, 3), (65, 5)]), (35, 0, [(62, 3), (65, 3)]), (37, 2, [(63, 1), (70, 3)]), (39, 2, [(60, 1), (65, 3)]),
        (40, 0, [(63, 3), (67, 3), (65, 5)]), (42, 0, [(60, 3), (67, 3), (62, 5)]), (45, 2, [(63, 1), (67, 3)]),
        (47, 2, [(62, 1), (69, 3)]), (55, 2, [(62, 1), (67, 3)])]
ROLLS = {'roll': (0, 1, 2, 3, 2, 1), 'cross': (0, 2, 1, 3, 1, 2), 'lilt': (0, None, 2, 3, None, 1),
         'open': (0, None, 1, None, 2, 3), 'push': (0, 2, 3, 1, 3, 2),
         'rest': (0, None, None, 3, None, 2), 'climb': (0, None, 0, 1, 2, 3)}
assert len(HARMONY) == len(MELODY) == BARS

s = Score(bpm=114, bars=BARS, bar=BAR, seed=64)
rng = np.random.default_rng(3)


def bow(notes, at, gain, pan, depth):
    """公共提琴音色偏亮；这里按木质琴身压掉高次泛音，循环久听不刺耳。"""
    for key, length in notes:
        if key:
            late = abs(rng.normal(0, .007)) / s.eighth
            s.add(lowpass(tone('fiddle', key, round(length * .95 * s.eighth, 4)), 2100), at + late,
                  gain * (1 + rng.normal(0, .06)), pan, depth, 'fiddle')
        at += length


def sheep_bell(at, gain, pan, key=86):
    """羊脖子上的小铁铃：闷、短，泛音不整齐。"""
    t = np.arange(round(.7 * RATE)) / RATE
    f = 440 * 2 ** ((key - 69) / 12)
    body = sum(level * np.sin(TAU * f * ratio * t) * np.exp(-t * fall)
               for ratio, level, fall in ((1, 1, 9), (1.51, .3, 15), (2.32, .22, 24)))
    s.add(body * (1 - np.exp(-t * 900)) * np.minimum((.7 - t) / .05, 1), at, gain, pan, .8, 'sheepbell')


for bar in range(BARS):
    start, half, step = bar * BAR, bar // 8, bar % 8
    bass, chord = CHORDS[HARMONY[bar]]
    following = CHORDS[HARMONY[(bar + 1) % BARS]][0]
    thin, peak = half == 6, half in (4, 5)

    # 主旋律：提琴 → 哨笛 → 提琴加弦乐齐奏 → 低音区提琴 → 哨笛。
    if half in (2, 3, 7):
        s.line('whistle', MELODY[bar], start, .092 if half != 7 else .082, -.1, .28)
    else:
        bow(MELODY[bar], start, .092 if not thin else .086, -.16, .24)
        if peak:
            s.line('strings', MELODY[bar], start, .07, .1, .45)
            if half == 5:
                s.line('whistle', MELODY[bar], start, .03, .22, .5)
    if half in (0, 1) and step in (0, 2):  # 民间提琴的空弦双音
        bow([(62, 2.7)], start, .022, -.2, .35)
    if step in (1, 5) and MELODY[bar][0][1] >= 4 and not thin:  # 长音前的倚音
        grace = MELODY[bar][0][0] + 2
        if half in (2, 3, 7):
            s.note('whistle', grace, start - .24, .2, .045, -.1, .28)
        else:
            bow([(grace, .21)], start - .24, .045, -.16, .24)

    # 吉他：每段换指法，段内也隔小节变。
    roll = [('roll', 'cross'), ('cross', 'push'), ('lilt', 'roll'), ('push', 'lilt'),
            ('push', 'roll'), ('push', 'cross'), ('open', 'open'), ('lilt', 'roll')][half][bar % 2]
    level = (.062, .06, .054, .056, .062, .062, .056, .056)[half]
    if step in (3, 7):  # 乐句尾巴：先让出空，再爬上去接下一句
        roll = 'rest' if step == 3 or bar == 31 else 'climb'
    strummed = peak and step % 4 == 1  # 高点里夹几小节扫弦，不一直滚
    if strummed:
        for at, scale in ((0, 1.), (3, .7), (5, .5)):
            s.chord('guitar', chord if at != 3 else chord[::-1], start + at, 2.4 if at < 5 else 1, level * .62 * scale, .25, .34, strum=.09)
    for i, k in enumerate(() if strummed else ROLLS[roll]):
        if k is not None:
            s.note('guitar', chord[k] + (12 if roll == 'push' and i in (2, 4) else 0), start + i, 2.2,
                   level * (1.2 if i == 0 else 1. if i == 3 else .78), .34, .32)
    if peak and step % 2 == 0:
        s.chord('harp', [k + 12 for k in chord], start, 4, .024, .6, .5, strum=.33)

    # 低音：保持 → 二拍 → 经过音；退到最薄时只留一个长音。
    fifth = min((k + o for k in chord for o in (-12, 0)), key=lambda k: (abs(k - bass - 7), k))
    s.note('softbass' if thin or half == 0 else 'bass', bass, start, 5.4 if thin or half == 0 else 2.8,
           (.098, .108, .1, .104, .122, .126, .08, .096)[half], 0, .22)
    if peak and bass > 43:
        s.note('softbass', bass - 12, start, 5.2, .045, 0, .3)
    if half not in (0, 6):
        s.note('bass', fifth, start + 3, 1.7 if step % 2 else 2.6, .068, 0, .22)
        approach = following + (-2 if following > bass else 2)
        scale = (0, 2, 3, 5, 7, 8, 10) if peak else (0, 2, 4, 6, 7, 9, 11)
        if step % 2 and step != 7 and abs(following - bass) > 2 and approach % 12 in scale:  # 踩一步再到下一小节
            s.note('bass', approach, start + 5, .9, .05, 0, .22)

    # 铺底
    for i, key in enumerate(chord if peak else chord[:3]):
        s.note('strings' if peak else 'pad', key, start, 6, (.024, .026, .022, .026, .024, .026, .024, .026)[half],
               (-.55, .55, -.25, .3)[i], .7)

    # 轻框鼓：第一段后半才进来，退薄处停。
    if (half in (1, 2, 3, 4, 5) or half == 7 and step >= 4) and bar != 31:
        s.drum(start, .1 if peak else .065, 98 if not peak else 82, -.08, .42, 5)
        if step % 4 != 3:
            s.hand(start + 3, .075, 165, .22, .4, .2)
        if step % 2:
            s.hand(start + 5, .042, 210, .28, .4, .3)
        if step == 7:
            s.hand(start + 4, .05, 190, .25, .4, .2)
    if half in (2, 3, 5) and bar != 31:
        for i in ((2, 5) if step % 2 else (1, 2, 4)):
            s.shaker(start + i, .03, -.4, 6000, 70, .35)

    # 高原风：一阵八小节一呼吸，左右各自不同；薄处略多，像站在湖边。
    if bar % 4 == 0:
        s.swell(start, 30, .034 if not thin else .042, 260, 1300, .85, .75, 'wind')
        s.swell(start + 13, 22, .012, 900, 2600, .9, .5, 'wind')
    if half in (0, 6) and step in (1, 3, 6):
        for i in range(2 + step % 2):
            sheep_bell(start + 2.4 + i * 1.3 + rng.uniform(0, .4), .026 / (1 + .4 * i), (-.65, .7)[step % 2], (86, 81, 86)[i])

for first, (voice, text) in COUNTER.items():
    notes = [n for bar in bars(text) for n in bar]
    if voice == 'fiddle':
        bow(notes, first * BAR, .042, .42, .42)
    else:
        s.line('strings', notes, first * BAR, .042, .3, .42)
for bar, offset, call in HORN:
    big = 32 <= bar < 48
    s.line('horn', call, bar * BAR + offset, .085 if big else .078, -.38, .5)
    s.line('horn', call[-2:], bar * BAR + offset + sum(n for _, n in call[:-2]) + 3, .062 if big else .056, .62, .95)

if __name__ == '__main__':
    s.write('new-zealand', '南岛 · 原野', hall=3., warmth=.1)
