"""黑沙火山岸 · 熔光照岸 —— 原创专属曲，全部现场合成。

动机：C–E♭–D–G（上三度、退一步、再涌上四度），像黑沙滩的重浪：聚起、回吸、推上岸。
  全曲都从它长出来：换和弦移位、B 段倒影（E♭–C–D♭–A♭）、高点转成大调（E♭–G–F–B♭）。
调性：C 多利亚（F 大三和弦带来还原 A），每段收束转暖到 E♭ 大调。12/8，附点四分 = 66，28 小节。
曲式：
  A 黑沙 1–8    大提琴主奏，低音 C–B♭–A–A♭–G–F 一路下行，长笛在句尾的高处应答，收在 E♭。
  B 石柱 9–14   转到 A♭/D♭ 一侧，圆号吹倒影动机；马林巴用二连音拾级而上（玄武岩阶梯），
                低音 F–G♭–G–A♭–B♭ 逐级升温。
  C 熔光 15–22  最开阔处：弦乐齐奏大调动机，圆号对答，竖琴滚动，钢片琴是溅起的火星；
                第 18 小节借用 C♭ 大七和弦，是熔岩把海面映亮的那一下。
  D 余温 23–28  只剩长笛、大提琴轮流说半句，几颗竖琴音和海雾；那不勒斯 D♭ 与 G7 把曲子引回开头。
层次：主旋律 / 应答或对位 / 竖琴、马林巴伴奏 / 低音 / 弦乐铺底 / 大鼓与鼓皮轮指（火山脉动）/
  环境（重浪推上岸、退浪沙沙声、极轻的地鸣）。
"""
from kit import Score, lowpass, tone

BAR = 12
# 每小节一串 (低音, 四声部和弦, 占几个八分音符)。低音写在小音箱也放得出的位置。
HARMONY = [
    # A：C 多利亚 → E♭
    [(48, (55, 60, 63, 67), 12)], [(46, (55, 58, 62, 67), 12)], [(45, (57, 60, 65, 67), 12)], [(44, (56, 60, 63, 67), 12)],
    [(43, (55, 58, 63, 67), 12)], [(41, (56, 60, 65, 68), 12)], [(46, (56, 60, 63, 68), 6), (46, (56, 58, 62, 65), 6)], [(39, (55, 58, 63, 65), 12)],
    # B：A♭maj7 D♭/F E♭m7/G♭ E♭7/G Fm7/A♭ B♭sus–B♭7
    [(44, (56, 60, 63, 67), 12)], [(41, (56, 61, 65, 68), 12)], [(42, (58, 61, 63, 66), 12)], [(43, (58, 61, 63, 67), 12)],
    [(44, (60, 63, 65, 68), 12)], [(46, (60, 63, 68, 72), 6), (46, (58, 62, 65, 68), 6)],
    # C：E♭ B♭/D Cm7 C♭maj7 E♭/B♭ F7/A A♭m6–B♭7 E♭
    [(51, (58, 63, 67, 70), 12)], [(50, (58, 62, 65, 70), 12)], [(48, (58, 60, 63, 67), 12)], [(47, (59, 63, 66, 70), 12)],
    [(46, (58, 63, 67, 70), 12)], [(45, (60, 63, 65, 69), 12)], [(44, (59, 63, 65, 68), 6), (46, (58, 62, 65, 68), 6)], [(39, (58, 63, 67, 70), 12)],
    # D：Csus2 F/C A♭maj7 D♭maj7 Dm7♭5 G7sus–G7
    [(48, (55, 60, 62, 67), 12)], [(48, (57, 60, 65, 69), 12)], [(44, (56, 60, 63, 67), 12)], [(49, (61, 65, 68, 72), 12)],
    [(50, (60, 62, 65, 68), 12)], [(43, (60, 62, 65, 67), 6), (43, (59, 62, 65, 67), 6)],
]
R = [(0, 12)]
CELLO = [
    [(48, 3), (51, 2), (50, 1), (55, 6)], [(55, 3), (53, 2), (51, 1), (50, 4), (0, 2)],
    [(53, 3), (57, 2), (55, 1), (60, 6)], [(60, 3), (58, 2), (56, 1), (55, 4), (0, 2)],
    [(58, 3), (63, 2), (62, 1), (67, 5), (0, 1)], [(65, 3), (63, 2), (60, 1), (56, 3), (60, 3)],
    [(63, 3), (60, 3), (62, 3), (58, 2), (56, 1)], [(55, 8), (0, 4)],
    # B 里退成对位
    [(0, 6), (51, 6)], [(56, 6), (53, 6)], [(54, 6), (51, 6)], [(55, 6), (58, 6)], [(56, 6), (60, 6)], [(60, 6), (56, 6)],
    # C 里只在两头出现
    R, R, R, R, R, R, R, [(0, 3), (51, 3), (55, 2), (53, 1), (58, 3)],
    R, [(0, 3), (55, 2), (57, 1), (53, 5), (0, 1)], R, [(0, 3), (53, 2), (56, 1), (61, 5), (0, 1)],
    [(62, 3), (65, 2), (63, 1), (56, 6)], [(60, 6), (59, 4), (0, 2)],
]
FLUTE = [
    R, R, R, [(0, 6), (72, 2), (75, 1), (74, 1), (79, 2)], R, R, R, [(0, 4), (75, 2), (79, 2), (77, 1), (82, 3)],
    R, R, R, R, R, R, R, R, R, R, R, R, R, R,
    [(72, 3), (75, 2), (74, 1), (79, 6)], R, [(75, 3), (72, 2), (74, 1), (67, 5), (0, 1)], R, R, R,
]
HORN = [
    R, R, R, R, R, R, R, R,
    [(63, 3), (60, 2), (61, 1), (56, 5), (0, 1)], [(65, 3), (61, 2), (63, 1), (56, 3), (61, 3)], [(66, 3), (63, 2), (65, 1), (58, 5), (0, 1)],
    [(67, 3), (70, 2), (68, 1), (73, 6)], [(72, 3), (68, 2), (70, 1), (75, 6)], [(72, 3), (75, 3), (74, 4), (0, 2)],
    [(0, 6), (63, 3), (67, 2), (65, 1)], [(70, 6), (58, 3), (62, 3)], [(0, 6), (60, 3), (63, 2), (62, 1)], [(66, 6), (63, 6)],
    [(0, 6), (58, 3), (63, 3)], [(60, 6), (65, 3), (69, 3)], [(68, 6), (65, 6)], R,
    R, R, R, R, R, R,
]
STRINGS = [R] * 14 + [
    [(75, 3), (79, 2), (77, 1), (82, 6)], [(82, 3), (80, 2), (79, 1), (77, 4), (0, 2)],
    [(79, 3), (84, 2), (82, 1), (87, 5), (86, 1)], [(82, 6), (78, 3), (82, 3)],
    [(79, 3), (82, 2), (80, 1), (75, 5), (0, 1)], [(77, 3), (81, 2), (79, 1), (84, 6)],
    [(83, 3), (80, 3), (82, 3), (77, 2), (74, 1)], [(75, 7), (0, 5)],
] + [R] * 6
for part in (HARMONY, CELLO, FLUTE, HORN, STRINGS):
    assert len(part) == 28 and all(sum(x[-1] for x in bar) == BAR for bar in part)

s = Score(bpm=99, bars=28, bar=BAR, seed=1010, loose=.008)


def cello(notes, at, gain, pan, depth):
    """大提琴：单把琴的揉弦打底，压掉锯齿感，再垫一点群奏的厚度。"""
    for key, length in notes:
        if key:
            body = lowpass(tone('fiddle', key, round(length * .97 * s.eighth, 4)), 2100)
            s.add(body, at + abs(s.rng.normal(0, .02)), gain * (1 + s.rng.normal(0, .05)), pan, depth, 'cello')
            s.note('strings', key, at, length * .97, gain * .45, pan - .1, depth + .15)
        at += length


# 伴奏型：下标进和弦，+4 = 高八度，None = 空
HARP_A = [(0, None, 2, 1, None, 3, 2, None, 1, None, 2, None), (0, None, 1, 2, None, None, 3, 2, None, 1, None, None)]
HARP_A2 = [(0, 1, 2, 3, None, 2, 4, 3, 2, 1, None, 2), (0, 2, 1, 3, None, 5, 4, None, 3, 2, 1, None)]
HARP_C = [(0, 1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1), (0, 2, 3, 4, 3, 5, 6, 4, 5, 3, 4, 2)]
# 鼓皮轮指：(位置, 力度)。很轻，都朝着下一拍推过去。
ROLLS = [((4, .5), (4.5, .4), (5, .75), (10.5, .4), (11, .6)), ((2, .5), (7.5, .35), (8, .6), (11, .45)),
         ((5, .6), (9, .4), (10, .5), (10.5, .55), (11, .75)), ((3, .45), (8, .6), (8.5, .35))]

for bar in range(28):
    start = bar * BAR
    section = 'A' if bar < 8 else 'B' if bar < 14 else 'C' if bar < 22 else 'D'
    peak = section == 'C' and bar < 21
    step = bar - {'A': 0, 'B': 8, 'C': 14, 'D': 22}[section]

    # 主旋律与应答
    cello(CELLO[bar], start, .074 if section == 'A' else .07 if section == 'D' else .032 if section == 'B' else .042, -.12 if section in 'AD' else -.4, .24 if section in 'AD' else .4)
    s.line('flute', FLUTE[bar], start, .07 if section == 'A' else .08, .3 if section == 'A' else .1, .42 if section == 'A' else .34)
    s.line('horn', HORN[bar], start, .09 + .006 * step if section == 'B' else .085, .12 if section == 'B' else .38, .3 if section == 'B' else .5)
    if section == 'C':
        s.line('strings', STRINGS[bar], start, .17, -.12, .24)
        s.line('flute', STRINGS[bar], start, .055, .1, .36)
        cello([(k and k - 12, n) for k, n in STRINGS[bar]], start, .05, -.3, .35)

    at = start
    for part, (bass, chord, length) in enumerate(HARMONY[bar]):
        keys = chord + tuple(k + 12 for k in chord)
        # 低音：A 沉稳两下，B 长音，C 推着走，D 只点一下
        if section == 'D':
            s.note('softbass', bass, at, length * .8, .065, 0, .3)
        elif section == 'B':
            s.note('softbass', bass, at, length * .95, .07, 0, .25)
            if length == 12:
                s.note('bass', bass + 7 if bar not in (9, 10, 11) else bass, at + 9, 2.5, .07, 0, .25)
        else:
            s.note('bass', bass, at, length * .6, .135 if peak else .1, 0, .2)
            s.note('softbass', bass - 12 if bass > 45 else bass, at, length * .9, .035, 0, .3)
            if length == 12:
                s.note('bass', bass if bar % 2 else chord[0] - (12 if chord[0] - 12 > 40 else 0), at + 8, 3.4, .075, 0, .2)
        # 铺底
        level = {'A': .018 if bar < 4 else .024, 'B': .024 + .004 * max(0, step - 1), 'C': .042, 'D': .02}[section]
        for i, key in enumerate(chord):
            s.note('pad' if section in 'AD' else 'strings', key, at, length, level, (-.75, .75, -.4, .45)[i], .7)
        if peak:
            s.note('choir', chord[1], at, length, .02, -.6, .8)
            s.note('choir', chord[3], at, length, .02, .6, .8)
        at += length

    def harmony_at(position):
        return HARMONY[bar][0][1] if position < HARMONY[bar][0][2] else HARMONY[bar][1][1]

    # 伴奏
    if section in 'AC':
        pattern = (HARP_C if peak else HARP_A2 if section == 'A' and bar >= 4 else HARP_A)[bar % 2]
        for i, k in enumerate(pattern):
            if k is not None:
                chord = harmony_at(i)
                s.note('harp', chord[k % 4] + 12 * (k // 4), start + i, 2.2, .066 if i % 6 == 0 else .05 if i % 3 == 0 else .04,
                       .42 + .12 * (i % 3 - 1), .36)
    elif section == 'B':
        # 石柱阶梯：二连音一级一级往上，隔小节换形
        for i in range(8):
            if (i + 2 * bar) % 8 == 7:
                continue
            chord = harmony_at(i * 1.5)
            k = ((0, 1, 2, 3, 1, 2, 3, 4) if bar % 2 else (0, 2, 1, 3, 2, 4, 3, 5))[i]
            s.note('marimba', chord[k % 4] + 12 * (k // 4), start + i * 1.5, 1.4, .06 if i % 4 == 0 else .042, -.5 + .1 * (i % 3), .38)
        for i, k in ((0, 0), (3, 3), (9, 5)) if bar < 12 else ((0, 0), (2, 2), (3, 3), (5, 4), (6, 5), (8, 4), (9, 5), (11, 6)):
            s.note('harp', harmony_at(i)[k % 4] + 12 * (k // 4), start + i, 3, .045, .5, .42)
    else:
        for i, k in (((0, 0), (1, 2), (2, 3), (9, 4)) if bar % 2 else ((0, 0), (4, 3), (8, 2))):
            s.note('harp', harmony_at(i)[k % 4] + 12 * (k // 4), start + i, 3, .048, .4, .45)

    # 火星与余烬
    if peak:
        for i, k in ((2, 6), (7, 5), (10, 7)) if bar % 2 else ((4, 7), (9, 6)):
            s.note('celesta', harmony_at(i)[k % 4] + 12 * (k // 4) + 12, start + i, 2, .02, .65 if i % 2 else -.65, .6)
    elif section == 'D' and step in (1, 3):
        s.note('celesta', HARMONY[bar][0][1][3] + 12, start + 7, 3, .024, -.6, .65)

    # 火山脉动
    beat = {'A': .1, 'B': .085, 'C': .15, 'D': .06}[section]
    if section != 'D' or step in (0, 2, 4, 5):
        s.drum(start, beat, 65.4, -.05, .42, 4.2)
    if section == 'C' or (section == 'A' and bar % 2):
        s.drum(start + 6, beat * .5, 73.4, .05, .45, 5)
    if (section == 'A' and bar >= 2) or section in 'BC' or step >= 4:
        for position, force in ROLLS[(bar * 3 + bar // 4) % 4]:
            s.hand(start + position, force * (.11 if peak else .075), 118 if position % 1 else 131, .3 if position < 6 else -.3, .45, .12)
    # 退浪滚动的细砾：只在高点和它前面一段给一点颗粒
    if section in 'BC' and bar != 21:
        for i in ((2, 5, 8, 11) if bar % 2 else (2, 8, 9.5, 11)):
            s.shaker(start + i, .055 if peak else .034, .5 if i < 6 else -.45, 8500, 45, .4)
    if bar in (13, 27):  # 段落前的一小串渐强，不砸
        for i in range(6):
            s.drum(start + 9 + i * .5, .02 + (.012 if bar == 13 else .006) * i, 82, -.25 + .1 * i, .5, 7)

# 重浪：推上岸（低中频），随后退浪扯着黑沙（稍亮）；间隔不等
for at, size in ((0, 1.), (31, .75), (58, 1.), (92, .7), (118, .9), (149, .7), (170, 1.1), (203, .8), (232, 1.), (262, 1.2), (287, .95), (314, .8)):
    s.swell(at, 15, .08 * size, 170, 750, .8, .75)
    s.swell(at + 9, 13, .045 * size, 900, 2800, .75, .85, 'backwash')
# 地鸣：只在薄的地方露出来，避开高点
for at in (96, 126, 264, 300):
    s.swell(at, 36, .022, 48, 85, .6, .25, 'rumble')

if __name__ == '__main__':
    s.write('black-sand-coast', '黑沙火山岸 · 熔光照岸', hall=3.2, warmth=.1)
