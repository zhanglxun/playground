"""潮汐滩涂 · 挽裤赶海 —— 一次完整的涨落，写成一首曲子。

运行：python3 tools/music/tidal_flats.py（numpy + ffmpeg，全部现场合成）

动机：A♭–D♭–E♭，停半拍，再滑到 C♭（四度、二度往上走三步，一脚陷进泥里）。
      那个往下陷的 C♭ 是混合利底亚的降七音，也是全曲的俏皮所在；涨潮时它不陷了，改成往上浮。
调性：D♭ 大调 / 混合利底亚；涨潮段换到 A 大调再到 C 大调，满潮回到 D♭。
节拍：4/4，♩= 84，轻摇摆；36 小节，约 103 秒。
曲式：一次涨落
   1–8   低潮  卡林巴独自赶海，马林巴隔着泥滩应答；跳音低音像踩泥，第 5 小节钢琴才进来
   9–16  盐沼  圆润的簧管唱长句，卡林巴填空；13 小节起海堤上有小火车经过（马林巴 + 轻沙锤）
  17–28  涨潮  低音一小节一级往上爬（A→B→C♯→D→E→F→G→A♭→D♭），弦乐、竖琴、圆号一层层漫上来；
               25 小节满潮：动机拉长一倍，全曲最开阔的地方
  29–36  退潮  水从高处往下撤，低音停住，33 小节起只剩卡林巴、几个脚印和很远的铺底，接回开头
层次：主旋律 / 应答 / 伴奏型 / 低音 / 铺底，外加很淡的芦苇风和泥滩冒泡。
      这张图另有实时的海浪、海鸥、泥泡声景，所以环境层只点一下，不放海浪。
"""
import numpy as np

from kit import RATE, TAU, Score, tone

BAR = 8
SWING = .28
s = Score(bpm=84, bars=36, bar=BAR, swing=SWING, seed=1501)

# —— 和声：每小节一到两个 (低音, 和弦, 时值) ——
DB, DB6 = (56, 61, 65, 68), (56, 61, 65, 70)
CB, CBT, GB = (59, 63, 66, 70), (59, 63, 66, 71), (58, 61, 66, 70)   # CBT 让开旋律上的 C♭
FM, EBM, BBM = (56, 60, 63, 68), (58, 61, 63, 66), (56, 61, 65, 68)
SUS, AB7 = (58, 61, 63, 68), (60, 63, 66, 68)
GBM6 = (57, 61, 63, 66)          # 借自 D♭ 小调；放在 C♭ 上就是 C♭9
BB7, EB7, E7 = (56, 62, 65, 68), (58, 61, 63, 67), (59, 62, 64, 68)
A, BM, DM = (57, 61, 64, 69), (57, 62, 66, 69), (57, 62, 66, 69)
C, F6, G = (55, 60, 64, 67), (57, 60, 62, 69), (59, 62, 67, 71)
DMAJ = (57, 61, 66, 69)          # 降二级大七和弦，半音滑回 D♭
HARMONY = [
    [(37, DB, 8)], [(37, CB, 8)], [(46, GB, 8)], [(44, DB, 4), (44, AB7, 4)],
    [(46, BBM, 8)], [(39, EBM, 8)], [(42, GBM6, 8)], [(37, DB, 4), (44, SUS, 4)],
    [(37, DB6, 8)], [(41, FM, 8)], [(42, GB, 8)], [(35, GBM6, 8)],
    [(38, BB7, 8)], [(39, EBM, 8)], [(43, EB7, 8)], [(44, SUS, 4), (44, E7, 4)],
    [(33, A, 8)], [(35, BM, 8)], [(37, A, 8)], [(38, DM, 8)],
    [(40, C, 8)], [(41, F6, 8)], [(43, G, 8)], [(44, SUS, 4), (44, AB7, 4)],
    [(37, DB, 8)], [(35, CBT, 8)], [(34, GB, 8)], [(33, GBM6, 8)],
    [(32, DB, 8)], [(34, BBM, 8)], [(42, GB, 8)], [(43, EB7, 8)],
    [(44, SUS, 8)], [(37, DB, 8)], [(35, CB, 8)], [(44, SUS, 4), (38, DMAJ, 4)],
]
# —— 主旋律：每小节一串 (音高, 八分音符数)，0 是换气 ——
MELODY = [
    [(68, 1), (73, 1), (75, 1), (0, 1), (71, 3), (0, 1)], [(0, 8)],
    [(73, 1), (78, 1), (80, 1), (0, 1), (77, 1), (75, 2), (0, 1)], [(77, 1), (75, 1), (73, 2), (0, 4)],
    [(70, 1), (73, 1), (77, 1), (0, 1), (80, 3), (0, 1)], [(78, 1), (75, 1), (73, 2), (70, 2), (0, 2)],
    [(69, 1), (73, 1), (75, 1), (0, 1), (78, 2), (75, 1), (73, 1)], [(73, 3), (0, 5)],

    [(77, 3), (73, 1), (75, 2), (68, 2)], [(0, 2), (68, 1), (72, 1), (75, 2), (77, 2)],
    [(78, 3), (77, 1), (73, 4)], [(0, 1), (73, 1), (75, 1), (78, 1), (75, 2), (73, 2)],
    [(74, 2), (77, 1), (80, 3), (77, 2)], [(78, 3), (75, 1), (73, 1), (70, 2), (0, 1)],
    [(67, 1), (70, 1), (73, 1), (0, 1), (79, 2), (75, 2)], [(73, 2), (75, 2), (76, 3), (0, 1)],

    [(64, 1), (69, 1), (71, 1), (0, 1), (73, 4)], [(69, 1), (74, 1), (76, 1), (0, 1), (78, 4)],
    [(76, 3), (73, 1), (69, 2), (71, 2)], [(78, 3), (76, 1), (74, 3), (0, 1)],
    [(67, 1), (72, 1), (74, 1), (0, 1), (76, 4)], [(72, 1), (77, 1), (79, 1), (0, 1), (81, 4)],
    [(83, 3), (81, 1), (79, 2), (74, 2)], [(75, 2), (78, 2), (80, 3), (0, 1)],
    [(80, 2), (85, 2), (87, 4)], [(83, 6), (78, 2)],
    [(82, 3), (80, 1), (78, 4)], [(81, 3), (80, 1), (78, 2), (75, 2)],

    [(77, 6), (0, 2)], [(0, 2), (73, 1), (75, 1), (73, 2), (68, 2)],
    [(70, 4), (0, 1), (68, 1), (70, 1), (73, 1)], [(75, 3), (73, 1), (70, 2), (67, 2)],
    [(68, 1), (73, 1), (75, 1), (0, 5)], [(71, 3), (0, 5)],
    [(0, 1), (70, 1), (71, 1), (0, 1), (66, 3), (0, 1)], [(68, 3), (0, 5)],
]
# —— 应答 / 对位：小节号从 0 起 ——
REPLY = {   # 马林巴（低潮）和卡林巴（盐沼）只在主旋律换气时说话
    1: [(0, 2), (63, 1), (66, 1), (71, 1), (0, 1), (66, 2)],
    3: [(0, 4), (68, 1), (66, 1), (63, 1), (60, 1)],
    5: [(0, 6), (66, 1), (63, 1)],
    7: [(0, 3), (65, 1), (68, 1), (70, 1), (0, 1), (68, 1)],
    9: [(80, 1), (77, 1), (0, 6)],
    10: [(0, 5), (82, 1), (80, 1), (78, 1)],
    12: [(0, 8)],
    13: [(0, 5), (0, 1), (82, 1), (78, 1)],
    15: [(0, 5), (80, 1), (76, 1), (74, 1)],
}
COUNTER = [  # 涨潮与退潮的中音线（圆号）：主旋律停住时它在走
    [(61, 4), (64, 4)], [(62, 4), (59, 2), (62, 2)], [(64, 6), (61, 2)], [(62, 4), (66, 2), (64, 2)],
    [(60, 4), (64, 2), (62, 2)], [(60, 6), (62, 2)], [(62, 4), (67, 2), (65, 2)], [(63, 4), (66, 2), (63, 2)],
    [(65, 4), (61, 2), (65, 2)], [(66, 4), (63, 2), (66, 2)], [(61, 4), (66, 2), (70, 2)], [(66, 4), (63, 4)],
]
assert len(HARMONY) == len(MELODY) == s.bars
assert all(sum(x[-1] for x in bar) == BAR for bar in (*HARMONY, *MELODY, *COUNTER, *REPLY.values()))


def swung(at):
    """打击不经过 note()，自己把反拍推后。"""
    return at + SWING if at % 2 == 1 else at


def chord_at(bar, step):
    for bass, keys, length in HARMONY[bar]:
        if step < length:
            return bass, keys
        step -= length


def squelch(at, gain, pan):
    """一脚踩进泥里：短促下滑的圆润低音，尾巴往上“啵”一下。"""
    t = np.arange(round(.2 * RATE)) / RATE
    pitch = 150 - 70 * np.clip(t / .07, 0, 1) + 190 * np.clip((t - .09) / .09, 0, 1) ** 2
    shape = np.sin(np.pi * np.clip(t / .11, 0, 1)) + .4 * np.sin(np.pi * np.clip((t - .09) / .11, 0, 1))
    s.add(np.sin(TAU * np.cumsum(pitch) / RATE) * shape, at + 1e-5, gain, pan, .35, 'mud')


def harp(key, at, until, gain, pan):
    """竖琴一音，到换和弦处用手按住：不让上一个和弦的余音糊进下一个。"""
    body = tone('harp', key, .5)
    t = np.arange(len(body)) / RATE
    s.add(body * np.exp(-np.maximum(t - (until - at) * s.eighth, 0) * 14), at + 1e-4 + abs(s.rng.normal(0, .01)),
          gain * (1 + s.rng.normal(0, .06)), pan, .42, 'harp')


def bubble(at, gain, pan):
    t = np.arange(round(.07 * RATE)) / RATE
    s.add(np.sin(TAU * np.cumsum(480 + 5200 * t) / RATE) * np.sin(np.pi * t / t[-1]) ** 2, at + 1e-5, gain, pan, .6, 'bubble')


def step_root(root):
    """脚步都落在 41–51：再低就只剩轰鸣，小喇叭也听不见。"""
    return root + 12 if root < 41 else root


# 跳音低音的脚步：(落点, 走根音还是五音, 时值)。四种走法轮换，像深一脚浅一脚。
STEPS = [((0, 0, .8), (3, 0, .5), (4, 7, .7)), ((0, 0, .8), (4, 0, .6), (7, 7, .5)),
         ((0, 0, .8), (2, 7, .5), (5, 0, .6)), ((0, 0, 1.2), (4, 0, .7), (6, 7, .6))]

for bar in range(s.bars):
    at = bar * BAR
    bass, keys = chord_at(bar, 0)
    ebb = bar >= 28

    # 1 主旋律：卡林巴 → 簧管 → 簧管交给弦乐 → 簧管 → 卡林巴
    if bar < 8 or bar >= 32:
        s.line('kalimba', MELODY[bar], at, .17, -.1, .24)
        if 4 <= bar < 8:
            s.line('reed', MELODY[bar], at, .022, .1, .5)
    elif bar < 24:
        s.line('reed', MELODY[bar], at, .088, -.12, .26)
        if bar >= 20:
            s.line('strings', MELODY[bar], at, .045 + .012 * (bar - 20), .12, .4)
    elif bar < 28:
        s.line('strings', MELODY[bar], at, .13, -.1, .32)
        s.line('strings', MELODY[bar], at, .05, .2, .42, shift=-12)
        s.line('reed', MELODY[bar], at, .05, .05, .3)
    else:
        s.line('reed', MELODY[bar], at, .086 - .006 * (bar - 28), -.12, .28)

    # 2 应答与对位
    if bar in REPLY:
        s.line('marimba' if bar < 8 else 'kalimba', REPLY[bar], at, .12 if bar < 8 else .09, .38, .36)
    if 16 <= bar < 28:
        s.line('horn', COUNTER[bar - 16], at, .024 + .0022 * (bar - 16), .3, .48)

    # 3 伴奏型
    if 4 <= bar < 8:        # 钢琴只在反拍上点两下
        for step in ((2, 5), (3, 6))[bar % 2]:
            s.chord('piano', chord_at(bar, step)[1][1:], at + step, .8, .034, .3, .4)
    elif 8 <= bar < 12:     # 盐沼：钢琴一长一短
        s.chord('piano', keys, at + 1, 1.8, .036, .35, .4, .04)
        s.chord('piano', keys[1:], at + (4 if bar % 2 else 5), 1, .03, .35, .4)
    elif 12 <= bar < 16:    # 海堤上的小火车：马林巴“况且况且”，每小节换一个空拍
        for step in range(8):
            if step == (7, 3, 5, 6)[bar - 12]:
                continue
            chord = chord_at(bar, step)[1]
            s.note('marimba', chord[(0, 2, 1, 2, 0, 3, 1, 2)[step]], at + step, .5, .06 if step % 4 == 0 else .042, .4, .42)
        s.chord('piano', keys[1:], at + 2, 1, .03, .35, .42)
    elif 16 <= bar < 28:    # 水漫上来：竖琴从四个音到铺满三连音
        order = (0, 1, 2, 3, 4, 3, 5, 4, 3, 2, 1, 2) if bar % 2 else (0, 2, 1, 3, 2, 4, 3, 5, 4, 3, 2, 1)
        density = 6 if bar < 20 else 12
        for i in range(density):
            step = i * 8 / density
            ladder = chord_at(bar, step)[1]
            ladder = (*ladder, ladder[0] + 12, ladder[1] + 12)
            k = order[i * 12 // density]
            if density == 12 and (i == (1, 7, 4, 10)[bar % 4] or bar == 23 and step >= 5):
                continue   # 每小节空一格，换着地方喘气；满潮前让给上行的刮奏
            until = at + (4 if len(HARMONY[bar]) == 2 and step < 4 else 8)
            harp(ladder[k], at + step, until, (.044 if i % 3 == 0 else .03) * (1.12 if bar >= 24 else 1),
                 float(np.sin(i * .9 + bar)) * .55)
        if bar < 20:
            s.chord('piano', keys[1:], at + 3, 1.4, .028, .3, .42)
        elif bar >= 24:
            s.chord('piano', keys, at, 5, .03, .45, .45, .05)
    elif 28 <= bar < 32:    # 退下去：竖琴往下流，越流越稀
        for i in range((6, 5, 4, 3)[bar - 28]):
            s.note('harp', (keys[1] + 12, keys[0] + 12, keys[3], keys[2], keys[1], keys[0])[i], at + 2 + i * 2 / 3 + 1e-4, 2,
                   .042 - .004 * i, .5 - .18 * i, .45)
        s.chord('piano', keys[1:], at + (1 if bar % 2 else 5), 1.4, .028, .3, .42)
    elif bar in (33, 35):
        s.chord('piano', chord_at(bar, 4)[1][1:], at + 4, 3, .026, .3, .5, .08)

    # 4 低音：踩泥 → 走动 → 随潮水连成长音 → 又变回脚印
    if bar < 16 or 29 <= bar < 32:
        for step, up, length in STEPS[bar % 4]:
            root = step_root(chord_at(bar, step)[0])
            up = -5 if up and root > 45 else up
            s.note('bass', root + up, at + step, length, .105 if step == 0 else .07, 0, .16)
        if bar < 8 and bar % 2 == 0:
            squelch(at + swung(3), .055, -.25)
        if bar >= 8 and bar % 4 != 3 and bar < 16:   # 用半音或全音带向下一小节
            target = step_root(HARMONY[bar + 1][0][0])
            s.note('bass', target + (1 if step_root(bass) > target else -1), at + 7, .6, .05, 0, .18)
    elif bar < 29:
        s.note('bass', bass, at, 3.6, .05 if bar < 24 else .062, 0, .2)
        s.note('bass', bass + 12, at, 3.6, .08, 0, .2)
        s.note('bass', bass + (19 if bar % 2 and bar != 23 else 12), at + (4 if bar % 3 else 5), 2.4, .055, 0, .22)
        if bar >= 24:
            s.note('softbass', bass + 12, at, 7.4, .035, 0, .3)
    else:
        s.note('bass', step_root(bass), at, .9, .085, 0, .2)
        if bar in (33, 35):
            s.note('bass', step_root(chord_at(bar, 4)[0]), at + 4, .7, .06, 0, .22)
        else:
            squelch(at + swung(5), .05, (.3, 0, -.35)[bar % 3])

    # 5 铺底：低潮几乎没有，涨潮时变成弦乐，退潮再抽走
    for offset, (_, voicing, length) in zip((0, HARMONY[bar][0][2]), HARMONY[bar]):
        if bar < 16:
            s.chord('pad', voicing[:3], at + offset, length, .013 if bar < 4 else .019, .45, .7)
        elif bar < 28:
            s.chord('strings', voicing, at + offset, length, .013 + .0016 * (bar - 16), .7, .62)
        else:
            s.chord('pad', voicing[:3], at + offset, length, .026 - .0018 * (bar - 28), .5, .72)

    # 打击：很轻
    if 4 <= bar < 8:
        s.wood(at + (2 if bar % 2 else 6), .018, 760, -.35)
    if 8 <= bar < 12:
        s.hand(at + 2, .026, 210, .25)
        s.hand(at + swung((5, 7)[bar % 2]), .018, 260, .3)
    if 12 <= bar < 16:
        for step in (1, 2, 5, 6):
            s.shaker(at + swung(step), .012 if step % 2 else .018, .35, 6000)
        s.wood(at, .014, 640, -.4)
        s.wood(at + .55, .009, 640, -.4)
    if 20 <= bar < 28 and bar % 2 == 0:
        s.drum(at, .05 if bar < 24 else .085, 69.3, 0, .5)
    if 24 <= bar < 28:
        s.shaker(at + 2, .012, .35, 6000)
        s.shaker(at + 6, .012, -.35, 6000)

# 满潮前的一串上行竖琴，和水面上的两点亮光
for i, key in enumerate((56, 60, 63, 66, 68, 72, 75, 80)):
    harp(key, 23 * BAR + 5 + i * .37, 24 * BAR + .3, .03 + .002 * i, -.5 + .13 * i)
for at, key in ((24 * BAR + 4, 80), (26 * BAR + 5, 85), (28 * BAR + 6, 80)):
    s.note('celesta', key, at, 3, .03, .5, .6)
# 小火车远远的两声汽笛
for at in (15 * BAR + 6, 31 * BAR + 6):
    for key in ((71, 76) if at < 200 else (67, 73)):
        s.note('reed', key, at, 1.4, .012, .7, .95)
# 6 环境：芦苇风四次，泥泡几粒
for at in (2, 11, 30, 34):
    s.swell(at * BAR, 20, .024, 500, 2000, .9, .7, 'wind')
for at, pan in ((1 * BAR + 6.4, -.6), (3 * BAR + 2.6, .55), (32 * BAR + 6.3, .6), (34 * BAR + 7.2, -.5), (34 * BAR + 7.7, -.4)):
    bubble(at, .02, pan)

s.write('tidal-flats', '潮汐滩涂 · 挽裤赶海', hall=2.4, warmth=.15)
