"""塞纳河 · 旋舞 —— 巴黎塞纳河主题的原创圆舞曲。运行：python3 tools/music/paris.py

动机：G–F–D，再向上跃到 C。它就是降 B 六九和弦的 6–5–3–9 四个音，像裙摆收拢再甩开。
      第二段把它倒过来（D–E–G 落回 B♭），第三段拉长成两小节一句，最高处移到降 G 大调，第四段拆成八音盒。
调性：降 B 大调与 G 小调之间游走；第三段转到降 E，再借降 G 大调的色彩回家。3/4，四分音符 = 126，72 小节。
曲式：
   1–16  咖啡馆  手风琴主奏，单簧管感的 reed 应答；低音 B♭–A–A♭–G–G♭–F–E 半音下行
  17–32  旋转木马 reed 主奏，手风琴短句应答，八音盒转圈，吉他扫弦代替一半钢琴
  33–56  塞纳河上的大圆舞曲 弦乐主奏，圆号与 reed 的长线对位，竖琴；49 小节是最开阔处
  57–72  铁塔亮灯 先只剩钢琴、八音盒和铺底，手风琴再轻轻回来，用 F–F♯ 两个音接回开头的 G
层次：主旋律 / 应答与对位 / 变化的“蹦擦擦” / 拨弦低音 / 铺底 / 八音盒闪光 / 河面微风与极远的船笛。
"""
from itertools import product

import numpy as np

from kit import RATE, TAU, Score, hertz, lowpass, tone

BARS, BAR = 72, 6
s = Score(bpm=126, bars=BARS, bar=BAR, seed=75, loose=.007)

# 每小节一个和弦：(名字, 低音, 上方声部的音级)。上方声部由 voicings() 选最近的位置，声部自然平滑。
HARMONY = [
    # 咖啡馆：低音半音下行，途中借用降 E 小和弦
    ('Bb69', 46, (2, 5, 7, 0)), ('Bbmaj7/A', 45, (10, 2, 5)), ('Bb9/Ab', 44, (10, 2, 5)), ('Eb6/G', 43, (10, 0, 3)),
    ('Ebm6/Gb', 42, (10, 0, 3)), ('Bb6/F', 41, (10, 2, 7)), ('C9/E', 40, (10, 2, 7)), ('F13', 41, (9, 3, 7)),
    ('Bb69', 46, (2, 5, 7, 0)), ('D7/F#', 42, (9, 0, 2)), ('Gm9', 43, (10, 2, 5)), ('Gm7/F', 41, (10, 2, 7)),
    ('C9/E', 40, (10, 2, 7)), ('Cm7/Eb', 39, (10, 0, 7)), ('F9', 41, (9, 3, 7)), ('Bb69', 46, (2, 5, 7)),
    # 旋转木马：G 小调
    ('Gm69', 43, (10, 2, 4)), ('Gm69', 43, (10, 2, 4)), ('Cm9', 48, (10, 3, 7)), ('F9/A', 45, (3, 5, 7)),
    ('Bbmaj9', 46, (9, 2, 5)), ('Ebmaj7', 39, (10, 2, 7)), ('Am7b5', 45, (0, 3, 7)), ('D7b9', 38, (0, 3, 6)),
    ('Gm69', 43, (10, 2, 4)), ('G7/B', 47, (2, 5, 7)), ('Cm6', 48, (9, 3, 7)), ('C#dim7', 49, (10, 4, 7)),
    ('Gm/D', 50, (10, 2, 7)), ('Eb9', 39, (1, 5, 7)), ('D7b9', 38, (0, 3, 6)), ('Bb7/D', 38, (8, 2, 5)),
    # 大圆舞曲：降 E 大调
    ('Ebmaj9', 39, (10, 2, 5, 7)), ('Ebmaj7/G', 43, (10, 2, 7)), ('Gbdim7', 42, (9, 0, 3)), ('Fm9', 41, (8, 0, 3)),
    ('Bb13', 46, (8, 2, 7)), ('Bb9/Ab', 44, (0, 2, 5)), ('Eb69/G', 43, (10, 0, 5)), ('C7b9', 48, (10, 1, 4)),
    ('Fm9', 41, (8, 0, 3)), ('Abm6', 44, (11, 3, 5)), ('Eb/Bb', 46, (10, 3, 7)), ('Cm9', 48, (10, 3, 7)),
    ('F13', 41, (9, 3, 7)), ('F9/Eb', 39, (9, 0, 7)), ('Bb9sus', 46, (8, 0, 3, 5)), ('Bb7b9', 46, (8, 11, 2, 5)),
    # 最高处：突然亮到降 G 大调，再经 G7 落回
    ('Gbmaj9', 42, (10, 1, 5, 8)), ('Gbmaj9/Db', 49, (10, 5, 8)), ('Cb69', 47, (1, 3, 6, 8)), ('Abm7', 44, (11, 3, 6)),
    ('Bb6/F', 41, (10, 2, 7)), ('G7b9', 43, (8, 11, 2, 5)), ('Cm9', 48, (10, 3, 7)), ('F13', 41, (9, 3, 7)),
    # 铁塔亮灯：低音从 B♭ 一路半音下到 C，再属–主
    ('Bb69', 46, (2, 5, 7, 0)), ('Bbmaj7/A', 45, (10, 2, 5)), ('Ab6', 44, (0, 3, 5)), ('G7b9', 43, (8, 11, 5)),
    ('Gbmaj7', 42, (10, 1, 5)), ('Bb/F', 41, (10, 2, 5)), ('Em7b5', 40, (10, 2, 7)), ('Ebm6', 39, (10, 0, 6)),
    ('Dm7', 38, (9, 0, 5)), ('Db7#11', 37, (11, 5, 7)), ('Cm9', 36, (10, 3, 7)), ('F13sus', 41, (10, 0, 3)),
    ('Bb69', 46, (2, 5, 7, 0)), ('Gm9', 43, (10, 2, 5)), ('Cm7/Eb', 39, (10, 0, 7)), ('F13', 41, (9, 3, 7)),
]
# 每小节一行：(音高, 八分音符数)，0 是换气。
MELODY = [
    [(79, 3), (77, 1), (74, 2)], [(84, 5), (0, 1)], [(77, 3), (75, 1), (72, 2)], [(82, 4), (0, 2)],
    [(78, 3), (75, 1), (72, 2)], [(74, 3), (77, 3)], [(76, 1), (79, 1), (82, 2), (79, 2)], [(81, 4), (0, 2)],
    [(79, 3), (77, 1), (74, 2)], [(84, 3), (81, 3)], [(82, 3), (81, 1), (77, 2)], [(86, 4), (0, 2)],
    [(86, 1), (84, 1), (82, 2), (79, 2)], [(75, 1), (79, 1), (82, 3), (81, 1)], [(79, 2), (77, 2), (72, 2)], [(74, 4), (0, 2)],

    [(74, 3), (76, 1), (79, 2)], [(70, 4), (0, 2)], [(72, 1), (74, 1), (75, 2), (79, 2)], [(77, 3), (75, 1), (72, 2)],
    [(74, 3), (77, 1), (81, 2)], [(79, 4), (0, 2)], [(75, 1), (74, 1), (72, 2), (75, 2)], [(74, 2), (78, 2), (0, 2)],
    [(74, 3), (76, 1), (79, 2)], [(83, 3), (79, 3)], [(84, 3), (81, 1), (79, 2)], [(82, 3), (79, 1), (76, 2)],
    [(79, 1), (82, 1), (86, 4)], [(85, 3), (82, 1), (79, 2)], [(81, 2), (78, 2), (75, 2)], [(74, 3), (0, 3)],

    [(84, 6)], [(82, 2), (79, 4)], [(81, 2), (84, 2), (87, 2)], [(89, 4), (87, 2)],
    [(86, 4), (84, 2)], [(80, 2), (82, 2), (84, 2)], [(82, 4), (79, 2)], [(76, 2), (79, 2), (82, 2)],
    [(84, 4), (80, 2)], [(83, 4), (80, 2)], [(79, 2), (82, 2), (87, 2)], [(86, 4), (84, 2)],
    [(86, 2), (84, 2), (81, 2)], [(79, 4), (81, 2)], [(84, 4), (80, 2)], [(83, 2), (80, 2), (77, 2)],

    [(87, 3), (85, 1), (82, 2)], [(92, 4), (89, 2)], [(90, 3), (87, 1), (83, 2)], [(87, 4), (83, 2)],
    [(86, 3), (82, 1), (79, 2)], [(80, 2), (83, 2), (86, 2)], [(87, 3), (84, 1), (79, 2)], [(81, 3), (79, 1), (77, 2)],

    [(79, 3), (77, 1), (74, 2)], [(84, 5), (0, 1)], [(77, 3), (75, 1), (72, 2)], [(83, 4), (0, 2)],
    [(82, 3), (80, 1), (77, 2)], [(86, 4), (0, 2)], [(82, 2), (79, 2), (76, 2)], [(78, 4), (0, 2)],
    [(77, 2), (81, 2), (84, 2)], [(83, 3), (79, 3)], [(82, 3), (79, 1), (75, 2)], [(74, 2), (75, 2), (79, 2)],
    [(77, 4), (74, 2)], [(70, 2), (74, 2), (81, 2)], [(79, 3), (77, 1), (75, 2)], [(74, 3), (0, 1), (77, 1), (78, 1)],
]
assert len(HARMONY) == len(MELODY) == BARS and all(sum(n for _, n in bar) == BAR for bar in MELODY)

# 应答与对位：小节号（从 1 数）-> 从该小节开头起的一句
CAFE_REPLY = {  # reed，只在手风琴的长音与换气里插话
    2: [(0, 2), (65, 1), (67, 1), (69, 1), (70, 1)], 4: [(0, 2), (67, 1), (70, 1), (72, 2)],
    8: [(0, 2), (72, 1), (74, 1), (75, 1), (72, 1)], 12: [(0, 2), (70, 1), (69, 1), (67, 1), (65, 1)],
    14: [(67, 3), (63, 3)], 15: [(63, 2), (69, 2), (67, 2)], 16: [(65, 2), (67, 1), (69, 1), (70, 1), (72, 1)]}
CAROUSEL_REPLY = {  # 手风琴，短促、带一点俏皮的反拍
    18: [(0, 2), (82, 1), (81, 1), (79, 1), (76, 1)], 22: [(0, 2), (74, 1), (75, 1), (77, 1), (74, 1)],
    24: [(0, 4), (72, 1), (69, 1)], 26: [(67, 3), (65, 3)], 27: [(63, 4), (67, 2)], 28: [(67, 3), (70, 3)],
    29: [(70, 6)], 30: [(67, 3), (73, 3)], 31: [(72, 4), (69, 2)], 32: [(0, 2), (68, 1), (70, 1), (74, 1), (77, 1)]}
WALTZ_COUNTER = {  # 圆号：每两小节一次级进，托在弦乐下面
    33: [(67, 6)], 34: [(70, 4), (67, 2)], 35: [(66, 6)], 36: [(68, 4), (67, 2)], 37: [(65, 6)], 38: [(62, 4), (65, 2)],
    39: [(67, 6)], 40: [(67, 4), (64, 2)], 41: [(68, 6)], 42: [(65, 4), (63, 2)], 43: [(67, 6)], 44: [(63, 3), (67, 3)],
    45: [(69, 6)], 46: [(67, 4), (65, 2)], 47: [(63, 3), (65, 3)], 48: [(62, 6)],
    49: [(70, 6)], 50: [(73, 4), (70, 2)], 51: [(68, 3), (66, 3)], 52: [(71, 6)], 53: [(70, 4), (67, 2)],
    54: [(65, 6)], 55: [(67, 3), (63, 3)], 56: [(63, 6)]}
WALTZ_REPLY = {  # reed，在弦乐的长音里穿一条八分音符的线
    34: [(0, 2), (70, 1), (74, 1), (75, 1), (74, 1)], 37: [(0, 2), (77, 1), (74, 1), (70, 1), (74, 1)],
    39: [(0, 2), (72, 1), (74, 1), (75, 1), (74, 1)], 42: [(0, 2), (75, 1), (77, 1), (75, 1), (71, 1)],
    44: [(0, 2), (79, 1), (77, 1), (75, 1), (74, 1)], 46: [(0, 2), (72, 1), (74, 1), (75, 1), (77, 1)],
    50: [(0, 2), (80, 1), (82, 1), (80, 1), (77, 1)], 52: [(0, 2), (80, 1), (78, 1), (75, 1), (78, 1)]}
NIGHT_REPLY = {  # 远处的 reed，像对岸有人听见了
    60: [(0, 3), (71, 1), (74, 2)], 62: [(0, 3), (70, 1), (74, 2)], 64: [(0, 3), (66, 1), (63, 2)],
    66: [(65, 4), (0, 2)], 69: [(0, 2), (67, 2), (65, 2)], 71: [(63, 4), (67, 2)]}


def voicings():
    """给每小节选离上一小节最近的 3–4 音排列（F3–C5 之间），避免整块平移与低音区的小二度。"""
    result, last = [], (58, 62, 65, 67)
    for _, _, tones in HARMONY:
        best = None
        for keys in product(*[[k for k in range(53, 71) if k % 12 == pc] for pc in tones]):
            keys = tuple(sorted(keys))
            gaps = np.diff(keys)
            cost = sum(min(abs(k - p) for p in last) for k in keys) + sum(min(abs(k - p) for k in keys) for p in last)
            cost += 6 * np.sum(gaps < 2) + 2 * max(keys[-1] - keys[0] - 12, 0) + .35 * abs(np.mean(keys) - 62)
            if best is None or cost < best[0]:
                best = (cost, keys)
        last = best[1]
        result.append(last)
    return result


CHORDS = voicings()


def pizz(key, seconds=.9):
    """低音提琴拨弦：基音圆，手指离弦的一点木头声，很快收住。"""
    t = np.arange(round(seconds * RATE)) / RATE
    f = float(hertz(key))
    body = sum(np.sin(TAU * f * h * t) * np.exp(-t * (3.0 + 1.9 * h)) * w for h, w in ((1, .72), (2, .62), (3, .34), (4, .16), (5, .07)))
    return body * (1 - np.exp(-t * 260)) * np.minimum((seconds - t) / .08, 1)


def warm_line(voice, notes, at, gain, pan, depth, cutoff, shift=0, hold=.95):
    """和 s.line 一样，但先把簧片 / 弓弦最亮的泛音压圆，久听不扎耳。"""
    for key, length in notes:
        if key:
            body = lowpass(tone(voice, key + shift, round(length * hold * s.eighth, 4)), cutoff)
            s.add(body, at + abs(s.rng.normal(0, s.loose)) / s.eighth + 1e-5,
                  gain * (1 + s.rng.normal(0, .06)), pan, depth, voice)
        at += length


def section(bar):  # bar 从 0 数
    return 'cafe' if bar < 16 else 'carousel' if bar < 32 else 'waltz' if bar < 48 else 'peak' if bar < 56 else \
        'lights' if bar < 64 else 'return'


def melody():
    for bar, notes in enumerate(MELODY):
        at, part = bar * BAR, section(bar)
        if part == 'cafe':
            warm_line('accordion', notes, at, .112, -.12, .24, 2200, hold=.9)
        elif part == 'carousel':
            warm_line('reed', notes, at, .102, .14, .24, 2400, hold=.82)
        elif part in ('waltz', 'peak'):
            big = part == 'peak'
            warm_line('strings', notes, at - .2, .112 if big else .102, -.14, .3, 2400, hold=1.)
            s.line('strings', notes, at - .2, .05 if big else .034, .2, .42, shift=-12, hold=1.)
            if big:
                s.line('flute', notes, at, .036, .05, .4)
        elif part == 'lights':
            s.line('piano', notes, at, .078, -.06, .3, hold=1.)
            s.line('celesta', [(k, n) if n > 2 else (0, n) for k, n in notes], at, .03, .22, .5, shift=12)
        else:
            warm_line('accordion', notes, at, .08 + .003 * (bar - 64), -.12, .3, 2000, hold=.94)


def answer():
    for table, voice, gain, pan, depth in ((CAFE_REPLY, 'reed', .05, .34, .36), (CAROUSEL_REPLY, 'accordion', .042, -.36, .38),
                                           (WALTZ_COUNTER, 'horn', .058, .3, .46), (WALTZ_REPLY, 'reed', .036, .42, .4),
                                           (NIGHT_REPLY, 'reed', .036, .4, .66)):
        for bar, notes in table.items():
            s.line(voice, notes, (bar - 1) * BAR, gain, pan, depth, hold=.86 if voice == 'accordion' else .95)


def oompah():
    """“擦擦”的花样：两拍齐奏、拆成上下、切分、三拍跨两小节、分解，按乐句换。"""
    for bar, keys in enumerate(CHORDS):
        at, part, step = bar * BAR, section(bar), bar % 8
        low, high = keys[:2], keys[-2:]

        def stab(beat, notes, level=1., length=1., voice='piano', pan=.26):
            for i, key in enumerate(notes):
                s.note(voice, key, at + beat + i * .035, length, .037 * level, pan + .08 * i, .38)

        if part == 'cafe':
            if step in (6,):                       # 跨小节的两拍子
                stab(0, high, .7), stab(4, keys)
            elif step == 7:
                stab(2, keys, .9, 2.4)
            elif bar < 8:
                stab(2, keys), stab(4, keys if bar % 2 else high, .75, .7)
            elif bar % 4 == 2:                     # 切分，迟到半拍
                stab(2, low, .9), stab(3, high, .7, .6), stab(5, high, .6, .6)
            else:
                stab(2, low), stab(4, high, .85)
        elif part == 'carousel':
            if bar % 2 == 0:
                s.chord('guitar', keys, at + 2, 1.1, .045, .16, .36, strum=.07)
                s.chord('guitar', keys[::-1], at + 4, .8, .034, .16, .36, strum=.05)
                if bar >= 24:
                    stab(5, high, .5, .5, pan=-.3)
            elif bar >= 24 and step in (3, 7):
                for i, key in enumerate((*keys, keys[0] + 12)[:4]):
                    stab(2 + i, (key,), 1.1, 1.2)
            else:
                s.chord('guitar', keys, at + 2, 1.6, .045, .16, .36, strum=.07)
                stab(3, high, .55, .5, pan=-.3), stab(5, high, .5, .5, pan=-.3)
        elif part in ('waltz', 'peak'):
            # 维也纳式：第二拍略微提前，第三拍松开
            stab(1.9, keys, .72, 1.3)
            if bar % 4 != 3:
                stab(4, high, .6, 1.)
            tones = (keys[0], keys[1], keys[-1], keys[0] + 12, keys[1] + 12, keys[-1])
            order = (0, 1, 2, 3, 4, 5) if bar % 2 == 0 else (4, 3, 5, 1, 2, 0)
            if part == 'peak' or bar >= 40 or bar % 2:
                for i, k in enumerate(order):
                    s.note('harp', tones[k], at + i, 1.3, .021 if i % 2 else .03, -.42 + .1 * i, .44)
        elif part == 'lights':                     # 只剩一条左手分解，隔小节留白
            for i, key in enumerate((keys[0], keys[-1], keys[1]) if bar % 2 == 0 else (keys[1], keys[-1])):
                s.note('piano', key, at + 1 + i * (1.5 if bar % 2 == 0 else 2), 2.4, .03, -.24 + .1 * i, .46)
        elif bar < 68:
            stab(2, high, .6)
            if bar % 2:
                stab(4, low, .5)
        else:
            stab(2, keys, .8)
            if bar < 71:
                stab(4, high, .65)


def bass():
    for bar, (_, root, tones) in enumerate(HARMONY):
        at, part = bar * BAR, section(bar)
        fifth = min((k for k in range(root + 3, root + 10) if k % 12 in tones), key=lambda k: abs(k - root - 7))
        following = HARMONY[(bar + 1) % BARS][1]
        if part == 'lights':
            s.note('softbass', root, at, 5, .036, 0, .34)
            continue
        level = {'waltz': .125, 'peak': .14, 'return': .1}.get(part, .115)
        s.add(pizz(root), at + 1e-5, level, .03, .24, 'pizz')
        if part == 'peak':
            s.note('softbass', root, at, 5, .032, 0, .36)
        # 句尾走一个经过音进下一小节；中间隔几小节踩一下五音
        if bar % 4 == 3 and abs(following - root) > 1 and part != 'return':
            s.add(pizz(following + (1 if following < root else -1), .6), at + 5, level * .55, .03, .24, 'pizz')
        elif bar % 4 == 1 or part == 'carousel' and bar % 2 == 0:
            s.add(pizz(fifth, .7), at + 4, level * .5, .03, .24, 'pizz')


def pad():
    level = {'cafe': 0, 'carousel': .011, 'waltz': .017, 'peak': .026, 'lights': .021, 'return': .017}
    for bar, keys in enumerate(CHORDS):
        part = section(bar)
        gain = .013 if part == 'cafe' and bar >= 8 else level[part]
        if gain:
            s.chord('strings' if part in ('waltz', 'peak') else 'pad', keys, bar * BAR, BAR, gain, .62, .68)


def musicbox():
    """旋转木马的转圈音型，和亮灯时一盏盏往上点的光。"""
    for bar, keys in enumerate(CHORDS):
        at, part = bar * BAR, section(bar)
        tones = sorted({k + 12 for k in keys} | {k + 24 for k in keys if k + 24 < 90})
        if part == 'carousel' and bar % 4 in (1, 3):
            turn = (0, 2, 1, 3, 2, 1) if bar % 4 == 1 else (3, 2, 1, 2, 1, 0)
            for i, k in enumerate(turn):
                s.note('celesta', tones[k % len(tones)], at + i, 1, .033, float(np.sin(i * 1.05 + bar)) * .65, .5)
        elif part == 'carousel' and bar >= 24 and bar % 4 == 0:
            for i, k in enumerate((0, 1, 2)):
                s.note('celesta', tones[k], at + 2 + i * .5, 1, .026, -.5 + .3 * i, .5)
        elif bar in (48, 50, 52):                  # 铁塔亮起：顺和弦往上洒
            for i, key in enumerate(tones[:6]):
                s.note('celesta', key, at + 2 + i * .5, 2, .03 - .002 * i, -.6 + .24 * i, .6)
        elif part == 'lights' and bar % 2:
            for i, key in enumerate(tones[1:4]):
                s.note('celesta', key, at + 2 + i * 1.0, 2, .027, .55 - .45 * i, .62)
        elif bar in (67, 71):
            s.note('celesta', tones[0], at + 2, 3, .024, .5, .6)


def brushes():
    for bar in range(BARS):
        at, part = bar * BAR, section(bar)
        if part == 'cafe' and bar >= 4:
            s.shaker(at + 2, .040, .3, 5600, 38)
            if bar % 2:
                s.shaker(at + 4, .026, .3, 5600, 45)
        elif part == 'carousel':
            if bar % 2 == 0:
                s.wood(at + 4, .011, 1150, -.45, .5)
            s.shaker(at + 2, .034, .3, 6200, 45)
            if bar % 4 == 3:
                s.shaker(at + 5, .024, -.2, 6200, 55)
        elif part in ('waltz', 'peak'):
            s.shaker(at + 2, .034, .3, 5400, 34)
            s.shaker(at + 4, .024, .3, 5400, 40)
            if bar % 2 == 0:
                s.drum(at, .075 if part == 'peak' else .045, 65.4, 0, .5, 4.5)
        elif part == 'return' and bar >= 68:
            s.shaker(at + 2, .024, .3, 5600, 40)


def river():
    """河面微风：长短不一、互相交叠；风在上，水在下。船笛只在换段处出现，极远。"""
    for at, bars, gain in ((0, 7, .03), (9, 6, .024), (17, 8, .022), (27, 7, .028), (39, 8, .024), (51, 7, .03), (57, 9, .017), (66, 8, .016)):
        s.swell(at * BAR, bars * BAR, gain * .8, 380, 1500, .85, .65)
    for at, bars, gain in ((4, 5, .028), (14, 6, .024), (31, 6, .024), (55, 6, .018), (63, 5, .015)):
        s.swell(at * BAR, bars * BAR, gain * .8, 150, 520, .8, .5)
    for bar, key in ((31, 58), (63, 54)):
        s.glide([(0, key - .3), (.4, key), (2.2, key)], 2.6, bar * BAR, .016, .55, 1., (1, .5, .25, .1), .04, 'boat')


if __name__ == '__main__':
    for layer in (melody, answer, oompah, bass, pad, musicbox, brushes, river):
        layer()
    s.write('paris', '塞纳河 · 旋舞', hall=2.6, warmth=.4)
