"""金峰镜湖 · 日照金山 —— 金峰镜湖的专属配乐（原创，全部现场合成）。

动机：四个音「上四度—上二度—上四度」（E♭–A♭–B♭–E♭），是山的轮廓。
      把它上下翻转，得到的恰好还是同样的几个音（E♭–B♭–A♭–E♭），这就是湖里的倒影。
      两拍之后倒影在低处应答，山在左、影在右；末段翻过来，倒影先出现，山后出现。
      动机的头一个音取和弦五音，所以每次移位，山和倒影都落在同一个和弦里。
调性：A♭ 大调；第三段突然亮到 E（= F♭）大调，衔接音 F♯→G♯（= A♭），再经 E♭7 回家。
速度：4/4，♩= 68，32 小节，约 113 秒。
曲式：1–8   镜湖：钢琴独奏与低处的倒影，竖琴稀疏，远处小教堂一声钟
      9–16  山影：圆号接过主题，低弦作倒影，钢琴流动起来，弦乐层层推高；第 16 小节忽然收住
      17–24 日照金山：E 大调，弦乐与圆号齐奏，全曲最开阔处；第 23 小节到顶
      25–32 余晖：退到只剩钢琴与竖琴，低音半音下行，倒影先行，停在属和弦上接回开头
层次：主题 / 倒影 / 流动音型 / 低音 / 铺底 / 水面闪光，外加湖面微风。
"""
from kit import Score

s = Score(bpm=68, bars=32, bar=8, seed=68, loose=.008)

# 每小节一个和弦，或前后半小节各一个：(低音, 四声部)
HARMONY = [
    # 镜湖：低音 A♭–G–F–D♭–C，再半音爬回 E♭
    [(44, (56, 60, 63, 68))], [(43, (55, 58, 63, 67))], [(41, (56, 60, 63, 65))], [(37, (56, 60, 63, 65))],
    [(36, (56, 60, 63, 68))], [(37, (56, 61, 65, 68))], [(38, (56, 58, 62, 65))], [(39, (56, 58, 63, 65)), (39, (55, 58, 63, 67))],
    # 山影：C7/E 离调到 Fm；D♭ 变成 D♭m（借用），即 E 大调的 C♯m；B 属九挂四
    [(44, (56, 60, 63, 68))], [(43, (58, 60, 63, 67))], [(41, (56, 60, 65, 67))], [(40, (55, 58, 60, 64))],
    [(41, (56, 60, 63, 65))], [(37, (56, 61, 65, 68))], [(37, (56, 59, 64, 68))], [(35, (57, 61, 64, 66))],
    # 日照金山：E 大调；最后 B♭m7♭5 – E♭7 回 A♭
    [(40, (56, 59, 64, 68))], [(39, (59, 63, 66, 71))], [(37, (59, 61, 64, 68))], [(45, (57, 61, 64, 69))],
    [(44, (59, 64, 68, 71))], [(45, (57, 61, 64, 69))], [(47, (59, 64, 68, 71)), (46, (58, 61, 64, 68))],
    [(39, (56, 58, 61, 63)), (39, (55, 58, 61, 63))],
    # 余晖：A♭–G♭–D♭/F–D♭m6/F♭–A♭/E♭，低音半音滑落
    [(44, (56, 60, 63, 68))], [(42, (58, 61, 66, 70))], [(41, (56, 61, 65, 68))], [(40, (56, 58, 61, 64))],
    [(39, (56, 60, 63, 68))], [(41, (56, 60, 63, 67))], [(46, (56, 61, 65, 68))], [(39, (56, 58, 61, 63)), (39, (55, 58, 61, 63))],
]


def peak(axis):
    return [(axis, 2), (axis + 5, 1), (axis + 7, 1), (axis + 12, 4)]


def image(axis):
    """同一座山，绕着水面 axis 翻下去。"""
    return [(2 * axis - key, length) for key, length in peak(axis)]


# 山：每小节一条，0 是呼吸
MOUNTAIN = [
    peak(75), [(82, 3), (80, 1), (79, 4)], peak(72), [(80, 3), (77, 1), (75, 4)],
    [(0, 2), (72, 1), (75, 1), (80, 4)], [(82, 2), (80, 1), (77, 1), (73, 4)], [(74, 3), (77, 1), (80, 4)], [(80, 3), (77, 1), (75, 2), (0, 2)],
    peak(63), [(72, 3), (70, 1), (67, 4)], peak(60), [(67, 2), (70, 1), (72, 1), (76, 4)],
    [(77, 3), (75, 1), (72, 4)], peak(68), [(80, 4), (76, 2), (73, 2)], [(78, 6), (0, 2)],
    peak(71), [(83, 3), (80, 1), (78, 4)], [(76, 2), (80, 1), (81, 1), (85, 4)], [(83, 3), (81, 1), (76, 4)],
    [(80, 2), (83, 1), (85, 1), (88, 4)], [(88, 3), (85, 1), (81, 4)], [(80, 3), (83, 1), (88, 4)], [(87, 3), (85, 1), (82, 2), (79, 2)],
    [(0, 4), (75, 2), (80, 1), (82, 1)], [(85, 4), (82, 2), (78, 2)], [(77, 5), (0, 3)], [(76, 3), (73, 1), (70, 3), (0, 1)],
    [(72, 2), (75, 1), (77, 1), (80, 4)], [(79, 3), (77, 1), (72, 4)], [(77, 2), (73, 1), (72, 1), (70, 4)], [(70, 4), (0, 4)],
]
# 倒影：(从第几小节第几个八分开始, 音符)；一般比山晚两拍，走向相反
LAKE = [
    (0, 4, image(75)), (1, 4, [(67, 3), (68, 1), (70, 3)]), (2, 4, image(72)), (3, 4, [(56, 3), (60, 1), (63, 3)]),
    (5, 4, [(61, 2), (63, 1), (65, 1), (70, 4)]), (7, 4, [(63, 2), (67, 2)]),
    (8, 4, image(63)), (9, 4, [(55, 3), (58, 1), (60, 3)]), (10, 4, image(60)), (11, 4, [(60, 2), (58, 1), (55, 1), (53, 3)]),
    (12, 4, [(56, 3), (60, 1), (61, 3)]), (13, 4, image(68)), (14, 4, [(59, 2), (61, 2), (64, 5)]),
    (16, 4, image(71)), (17, 4, [(63, 3), (66, 1), (68, 3)]), (18, 4, [(64, 2), (61, 1), (59, 1), (57, 4)]),
    (19, 4, [(57, 3), (61, 1), (64, 4)]), (20, 4, [(68, 2), (64, 1), (61, 1), (57, 4)]), (21, 4, [(61, 3), (64, 1), (68, 4)]),
    (22, 4, [(68, 2), (64, 1), (61, 1), (58, 3)]),
    (24, 0, image(75)), (26, 3, [(65, 2), (68, 1), (73, 2)]), (28, 4, [(68, 2), (65, 1), (63, 1), (60, 4)]),
    (29, 4, [(60, 3), (63, 1), (65, 4)]),
]
assert len(HARMONY) == len(MOUNTAIN) == s.bars
assert all(sum(length for _, length in bar) == s.bar for bar in MOUNTAIN)


def chord_at(bar, eighth):
    halves = HARMONY[bar]
    return halves[-1 if eighth >= 4 else 0]


def mountain(bar):
    at, section, notes = bar * 8, bar // 8, MOUNTAIN[bar]
    if section == 0:
        s.line('piano', notes, at, .118 + .003 * bar, -.28, .26, hold=1.02)
    elif section == 1:
        s.line('horn', notes, at, .118 + .004 * (bar - 8), -.25, .3, hold=.98)
        if bar >= 12:  # 弦乐从第 13 小节起贴着圆号浮上来
            s.line('strings', notes, at, .025 + .012 * (bar - 12), -.4, .42)
    elif section == 2:
        s.line('strings', notes, at, .135, -.3, .3, hold=1.)
        s.line('horn', notes, at, .08, -.08, .34, shift=-12, hold=.98)
        s.line('piano', notes, at, .095, -.28, .3, hold=1.02)
    else:
        s.line('piano', notes, at, .135, -.28, .3, hold=1.02)


def lake(bar, eighth, notes):
    at, section = bar * 8 + eighth, bar // 8
    if section in (0, 3):
        s.line('piano', notes, at, .1, .32, .5, hold=1.02)
        if section == 3:
            s.line('horn', notes, at, .035, .4, .75)
    elif section == 1:
        s.line('strings', notes, at, .115, .34, .42)
    else:
        s.line('horn', notes, at, .125, .34, .42)
        s.line('strings', notes, at, .055, .45, .5)


def ripples(bar):
    """流动音型：左边上行、右边下行，本身也是对称的。"""
    at, section, step = bar * 8, bar // 8, bar % 8
    if section == 0:
        shape = {0: ((0, 0), (2, 1), (4, 2), (6, 1)), 1: ((0, 0), (1, 1), (3, 2), (5, 3), (6, 1))}[bar % 2]
        if step >= 4:
            shape = ((0, 0), (1, 1), (2, 2), (4, 3), (5, 2), (6, 1))
        voice, gain, lift = 'harp', .068, 0
    elif section == 1:
        shape = ((0, 0), (1, 1), (2, 2), (3, 3), (4, 2), (5, 1), (7, 2)) if step < 4 else \
            tuple(enumerate((0, 2, 1, 3, 2, 3, 1, 2))) if step < 7 else ((0, 0), (1, 1), (2, 2), (3, 3))
        voice, gain, lift = 'piano', .036 + .002 * step, 12
    elif section == 2:
        runs = ((0, 1, 2, 3, 4, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1), (4, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1, 0, 2, 1, 3))[bar % 2]
        if step < 4:  # 前半句半疏半密，左右两小节互为镜像；后半句才铺满
            runs = [(i * .5, k) for i, k in enumerate(runs) if (i < 8) == (bar % 2 == 0) or i % 2 == 0]
        else:
            runs = [(i * .5, k) for i, k in enumerate(runs)]
        shape = runs if step < 7 else ((0, 0), (1, 1), (2, 2), (3, 3), (4, 2), (6, 1))
        voice, gain, lift = 'harp', .048, 12
    else:
        shape = ((0, 0), (3, 2), (6, 1)) if step < 4 else ((0, 0), (2, 1), (3, 2), (5, 3), (6, 1))
        voice, gain, lift = 'harp', .058, 0
    for when, k in shape:
        chord = chord_at(bar, when)[1]
        notes = chord + (chord[0] + 12,)
        if when >= 7:  # 小节末的余音会带进下一小节：避开与下一个旋律音的半音相撞
            ahead = MOUNTAIN[(bar + 1) % s.bars][0][0]
            k = next(j for j in (k, 2, 1, 0, 3) if not ahead or (notes[j] - ahead) % 12 not in (1, 11))
        key = notes[k] + lift
        side = (-.55, -.2, .2, .55, .1)[k] if when < 4 else (.55, .2, -.2, -.55, -.1)[k]
        s.note(voice, key, at + when, 1.8, gain * (1.15 if when in (0, 4) else .9), side, .42)


def ground(bar):
    at, section, step = bar * 8, bar // 8, bar % 8
    (first, _), (second, _) = HARMONY[bar][0], HARMONY[bar][-1]
    level = (.055, .075, .098, .05)[section]
    if section == 0 and step < 2:
        level *= .7
    split = first != second
    s.note('softbass', first, at, 3.8 if split else 7.6 if section in (0, 3) else 5.6, level, 0, .2)
    s.note('softbass', first + 12, at, 3.8 if split else 5, level * .75, 0, .25)
    if split:
        s.note('softbass', second, at + 4, 3.6, level * .9, 0, .2)
    elif section in (1, 2) and bar not in (15,):
        chord = HARMONY[bar][0][1]
        up = next(k for k in (first + 7, first + 8, first + 9, first + 6, first + 5) if any((k - c) % 12 == 0 for c in chord))
        s.note('softbass', up, at + 6, 1.8, level * .8, 0, .25)
    if section == 2 and step in (0, 4):  # 阳光落到峰顶的那一下，像远处的定音鼓
        s.drum(at, .08, 82.4 if step == 0 else 103.8, 0, .6, 2.6)


def mist(bar):
    at, section, step = bar * 8, bar // 8, bar % 8
    length = 8 / len(HARMONY[bar])
    for half, (_, chord) in enumerate(HARMONY[bar]):
        when = at + half * length
        if section == 0:
            s.chord('pad', chord[:3], when, length, .018 + .001 * step, .6, .72)
        elif section == 1:
            if bar == 15:
                s.chord('pad', chord, when, length, .022, .7, .8)
            else:
                s.chord('pad' if step < 3 else 'strings', chord, when, length, .019 + .0025 * step, .7, .66)
        elif section == 2:
            s.chord('strings', chord, when, length, .03, .75, .6)
            s.chord('choir', (chord[0], chord[2]), when, length, .022 if step < 4 else .03, .6, .8)
        else:
            s.chord('pad', chord[:3], when, length, .02 if step < 6 else .024, .6, .75)


def glints(bar):
    """水面闪光：左右各一颗、隔两拍对望；还有小教堂的钟。"""
    at, step = bar * 8, bar % 8
    if bar in (3, 27):
        s.note('bell', 68, at + 5, 3, .024, .5, .95)
    if bar == 16:
        s.note('bell', 76, at, 5, .035, 0, .8)
    if bar < 8 and bar % 4 == 1 or bar >= 24 and bar % 4 == 2:
        chord = HARMONY[bar][0][1]
        s.note('celesta', chord[2] + 24, at + 5, 2, .022, -.6, .6)
        s.note('celesta', chord[0] + 24, at + 7, 2, .017, .6, .7)
    if 16 <= bar < 23:
        chord = HARMONY[bar][0][1]
        for i, k in enumerate((3, 2, 1) if bar % 2 else (1, 2, 3)):
            if bar == 22 and i == 2:  # 后半小节已换和弦
                break
            s.note('celesta', chord[k] + 12, at + 2 + i * 2, 1.6, .026, (-.65, 0, .65)[i], .55)


def breeze(bar):
    if bar % 4 == 0:
        s.swell(bar * 8, 34, .02 if bar // 8 != 2 else .026, 350, 1500, .85, .8)
    if bar % 8 == 5:
        s.swell(bar * 8 + 3, 18, .014, 700, 2600, .9, .5)
    if bar == 15:  # 光到来之前的一口气
        s.swell(bar * 8 + 1, 11, .03, 900, 4200, .8, .8)


for bar in range(s.bars):
    mountain(bar)
    ripples(bar)
    ground(bar)
    mist(bar)
    glints(bar)
    breeze(bar)
for entry in LAKE:
    lake(*entry)

s.write('golden-peak-lake', '金峰镜湖 · 日照金山', hall=3.4, wet=.95, warmth=.1)
