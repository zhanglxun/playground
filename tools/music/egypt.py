"""埃及金字塔绿洲「尼罗河 · 金色微风」：python3 tools/music/egypt.py

动机：E–B–C–B，先跃上五度，再用邻音轻轻一叹。邻音随调式变色，全曲的色彩变化都在这一个音上：
      弗里几亚属音阶里是 C（神秘），多利亚里是 C♯（好奇），绿洲段移到 A 大调成为 A–E–F♯–E（明亮）。
调性：以 E 为中心，弗里几亚属音阶与 E 多利亚交替；E 本来就是 A 的属和弦，所以 B 段顺势落进 A 大调。
速度：92 BPM，4/4，42 小节，约 110 秒。

曲式（编号从第 1 小节起）：
  A  1–8   驼队：乌德琴独自说话，气声笛在句尾应一声；低音半音上行 E–F–G–G♯–A，再半音退回 E。
  A' 9–16  尼罗河：转多利亚，笛子变成长音对位，手鼓换成马克苏姆的骨架，竖琴流动起来。
  B  17–28 棕榈绿洲：A 大调，笛子接过主旋律，乌德琴退为应答；25–27 是全曲最开阔处（借用 F、G 推到 A）。
  C  29–34 金字塔日落：鼓停，只剩笛子把动机拉长一倍，底下是 E 上的长音与几点星光。
  A″ 35–42 归途：两件主奏第一次同时唱，最后越走越稀，接回第 1 小节的独奏。

层次：主旋律 / 应答与对位 / 拨弦伴奏 / 低音 / 弦乐铺底 / 手鼓 / 沙漠暖风与远处驼铃。
"""
from functools import lru_cache

import numpy as np

from kit import RATE, TAU, Score, colored_noise, hertz

BARS, BAR = 42, 8

# 每小节一个和弦：(低音, 四个伴奏音)。声部连接以共同音和级进为主。
HARMONY = [
    # A：E  Dm/F  C/G  E/G♯ | Am  D/F♯  F  E
    (40, (52, 59, 64, 68)), (41, (53, 57, 62, 65)), (43, (52, 55, 60, 64)), (44, (52, 56, 59, 64)),
    (45, (52, 57, 60, 64)), (42, (54, 57, 62, 66)), (41, (53, 57, 60, 65)), (40, (52, 56, 59, 64)),
    # A'：Em  A/C♯  Bm/D  Em | G  A  Fmaj7（借用♭II）  E7
    (40, (52, 55, 59, 64)), (37, (52, 57, 61, 64)), (38, (54, 59, 62, 66)), (40, (52, 55, 59, 64)),
    (43, (55, 59, 62, 67)), (45, (57, 61, 64, 69)), (41, (53, 57, 60, 64)), (40, (52, 56, 59, 62)),
    # B：A  D/A  C♯m/G♯  F♯m7 | Bm7  E7  G（借用）  D/F♯ | F（借用）  G  A  E/G♯
    (45, (57, 61, 64, 69)), (45, (57, 62, 66, 69)), (44, (56, 61, 64, 68)), (42, (57, 61, 64, 66)),
    (47, (57, 62, 66, 71)), (40, (56, 62, 64, 71)), (43, (55, 62, 67, 71)), (42, (57, 62, 66, 69)),
    (41, (57, 60, 65, 69)), (43, (59, 62, 67, 71)), (45, (61, 64, 69, 73)), (44, (59, 64, 68, 71)),
    # C：Em  C/E  Am/E  Bm/D  Dm/F  E
    (40, (55, 59, 64, 67)), (40, (55, 60, 64, 67)), (40, (57, 60, 64, 69)), (38, (54, 59, 62, 66)),
    (41, (53, 57, 62, 65)), (40, (52, 56, 59, 64)),
    # A″：E  Dm/F  C/G  Am | C/G  D/F♯  F  E（低音拱形 E–F–G–A–G–F♯–F–E）
    (40, (52, 59, 64, 68)), (41, (53, 57, 62, 65)), (43, (52, 55, 60, 64)), (45, (52, 57, 60, 64)),
    (43, (52, 55, 60, 64)), (42, (54, 57, 62, 66)), (41, (53, 57, 60, 65)), (40, (52, 56, 59, 64)),
]

R = [(0, 8)]
OUD = [
    [(64, 3), (71, 1), (72, 1), (71, 3)], [(69, 1.5), (71, .5), (69, 1), (65, 1), (69, 4)],
    [(67, 3), (72, 1), (74, 1), (72, 3)], [(71, 2), (68, 2), (64, 1), (0, 3)],
    [(69, 3), (76, 1), (77, 1), (76, 3)], [(74, 2), (72, 1), (69, 1), (66, 4)],
    [(65, 2), (69, 1), (71, 1), (72, 2), (69, 2)], [(68, 3), (65, 1), (64, 2), (0, 2)],

    [(64, 3), (71, 1), (73, 1), (71, 3)], [(73, 2), (76, 2), (73, 1), (71, 1), (69, 2)],
    [(78, 3), (71, 1), (69, 1), (71, 3)], [(67, 3), (66, 1), (64, 2), (0, 2)],
    [(67, 3), (74, 1), (76, 1), (74, 3)], [(76, 1), (73, 1), (76, 2), (78, 1), (76, 1), (73, 2)],
    [(76, 2), (72, 2), (69, 2), (72, 2)], [(71, 2), (74, 2), (71, 1), (68, 1), (0, 2)],

    R, [(0, 4), (66, 1), (69, 1), (74, 2)], R, [(0, 5), (69, 1), (71, 1), (73, 1)],
    R, [(0, 5), (68, 1), (71, 1), (74, 1)], [(71, 2), (0, 6)], [(0, 4), (69, 1), (66, 1), (69, 1), (74, 1)],
    [(72, 2), (0, 6)], [(74, 2), (0, 6)], [(73, 1), (76, 1), (73, 2), (0, 4)], [(0, 5), (71, 1), (68, 1), (64, 1)],

    R, [(0, 5), (67, 1), (64, 2)], R, [(0, 5), (66, 1), (62, 2)], R, [(0, 6), (59, 1), (62, 1)],

    [(64, 3), (71, 1), (72, 1), (71, 3)], [(69, 1.5), (71, .5), (69, 1), (65, 1), (69, 2), (74, 2)],
    [(76, 3), (72, 1), (74, 1), (76, 3)], [(69, 3), (76, 1), (77, 1), (76, 3)],
    [(79, 2), (76, 2), (74, 1), (72, 1), (67, 2)], [(69, 2), (74, 2), (72, 1), (74, 1), (69, 2)],
    [(72, 2), (69, 1), (65, 1), (69, 2), (65, 2)], [(68, 1), (65, 1), (64, 3), (0, 3)],
]
NEY = [
    R, R, R, [(0, 4), (76, 1), (77, 1), (76, 2)],
    R, [(0, 4), (78, 1), (81, 3)], R, [(0, 4), (76, 2), (74, 1), (71, 1)],

    R, [(0, 4), (81, 4)], [(83, 6), (0, 2)], [(0, 4), (79, 2), (76, 2)],
    [(0, 2), (83, 3), (79, 3)], [(81, 6), (0, 2)], [(0, 4), (81, 2), (84, 2)], [(83, 4), (80, 3), (0, 1)],

    [(69, 3), (76, 1), (78, 1), (76, 3)], [(78, 3), (81, 1), (78, 2), (74, 2)],
    [(76, 3), (73, 1), (71, 1), (73, 3)], [(73, 2), (76, 2), (73, 2), (0, 2)],
    [(74, 3), (81, 1), (83, 1), (81, 3)], [(80, 2), (78, 1), (76, 1), (71, 2), (0, 2)],
    [(79, 3), (74, 1), (76, 1), (79, 3)], [(81, 2), (78, 2), (74, 2), (0, 2)],
    [(77, 3), (84, 1), (86, 1), (84, 3)], [(79, 3), (86, 1), (88, 1), (86, 3)],
    [(88, 3), (85, 1), (83, 1), (81, 3)], [(80, 3), (78, 1), (76, 2), (0, 2)],

    [(64, 4), (71, 4)], [(72, 6), (0, 2)], [(76, 3), (74, 1), (72, 4)], [(71, 5), (0, 3)],
    [(69, 3), (77, 2), (76, 1), (74, 2)], [(71, 3), (68, 3), (0, 2)],

    R, [(0, 4), (77, 4)], [(79, 5), (0, 3)], [(84, 3), (83, 1), (81, 3), (0, 1)],
    R, [(78, 4), (81, 3), (0, 1)], [(84, 3), (81, 1), (77, 4)], [(0, 2), (76, 4), (0, 2)],
]
# B 段与归途的中音对位（弦乐），独立于和弦铺底。
CELLO = {16: [(61, 4), (64, 4)], 17: [(66, 4), (62, 4)], 18: [(64, 8)], 19: [(61, 4), (57, 4)],
         20: [(62, 4), (66, 4)], 21: [(64, 4), (62, 4)], 22: [(62, 4), (59, 4)], 23: [(57, 4), (62, 4)],
         24: [(60, 4), (65, 4)], 25: [(62, 4), (67, 4)], 26: [(69, 4), (64, 4)], 27: [(64, 4), (59, 4)],
         34: [(56, 8)], 35: [(57, 8)], 36: [(60, 4), (55, 4)], 37: [(57, 4), (60, 4)],
         38: [(55, 8)], 39: [(57, 4), (54, 4)], 40: [(53, 8)]}
assert len(HARMONY) == len(OUD) == len(NEY) == BARS
assert all(sum(n for _, n in bar) == BAR for part in (OUD, NEY, CELLO.values()) for bar in part)

# 伴奏型：(拍点, 和弦里第几个音, 轻重)。每四小节轮换，奇偶小节也不同。
COMP = {
    'caravan': ([(0, 0, 1), (3, 2, .7), (6, 1, .8)], [(0, 0, 1), (3, 1, .7), (4, 2, .6), (6, 1, .8)]),
    'river': ([(0, 0, 1), (1, 1, .6), (2, 2, .7), (3, 3, .8), (5, 2, .6), (6, 1, .7)],
              [(0, 0, 1), (2, 1, .7), (3, 2, .7), (4, 3, .8), (6, 2, .7), (7, 1, .6)]),
    'sail': ([(0, 0, 1), (1, 2, .6), (2, 1, .7), (3, 3, .8), (4, 2, .8), (6, 3, .7), (7, 1, .6)],
             [(0, 1, 1), (1.5, 2, .6), (3, 3, .8), (4, 0, .8), (5, 2, .6), (6, 3, .8)]),
    'palms': ([(0, 0, 1), (1, 1, .6), (2, 2, .7), (3, 3, .9), (4, 1, .7), (5, 2, .6), (6, 3, .9), (7, 2, .6)],
              [(0, 0, 1), (1, 2, .6), (2, 3, .8), (3, 1, .6), (4, 2, .8), (5, 3, .7), (6, 2, .7)]),
    'dusk': ([(0, 0, 1), (4, 2, .6)], [(0, 1, .8), (5, 3, .5)]),
    'home': ([(0, 0, 1), (2, 1, .6), (3, 2, .8), (6, 3, .7)], [(0, 0, 1), (3, 2, .8), (4, 1, .6), (6, 2, .7), (7, 1, .5)]),
}
# 鼓点：(拍点, 'D' 低音 / 'T' 边音 / 't' 弱边音)。
DRUM = {
    'walk': ('D..t..T.', 'D..T..t.'), 'maqsum': ('DT.TD.T.', 'DT.TD.tt'),
    'open': ('D.T.D.T.', 'DtT.D.Tt'), 'lift': ('D.TtD.T.', 'D.TtDtT.'), 'home': ('D..TD.t.', 'D.t.D.T.'),
}


def plan(bar):
    """(伴奏型, 鼓型)"""
    for end, row in ((4, ('caravan', None)), (8, ('caravan', 'walk')), (12, ('river', 'maqsum')), (16, ('sail', 'maqsum')),
                     (20, ('sail', 'open')), (24, ('palms', 'open')), (28, ('palms', 'lift')), (34, ('dusk', None)),
                     (38, ('home', 'home')), (41, ('caravan', 'walk')), (42, ('dusk', None))):
        if bar < end:
            return row


@lru_cache(maxsize=512)
def oud(key, held):
    """双弦、无品、羽毛拨子：两根几乎同音的弦先后被拨到，琴腹在 200 与 480 Hz 附近共鸣。"""
    rng = np.random.default_rng(int(key * 100))
    total = held + .7
    t = np.arange(round(total * RATE)) / RATE
    signal = np.zeros_like(t)
    for detune, late, level in ((1.0, 0, 1.), (1.0016, .009, .75)):
        x = np.maximum(t - late, 0)
        f = float(hertz(key)) * detune
        phase = TAU * f * (x + .0035 * (1 - np.exp(-x * 18)) / 18)  # 刚拨下时略高一点点
        course = np.zeros_like(t)
        for h in range(1, min(16, int(9000 / f)) + 1):
            hz = f * h
            body = 1 + .7 * np.exp(-((hz - 210) / 90) ** 2) + .6 * np.exp(-((hz - 480) / 170) ** 2)
            course += np.sin(h * phase) * np.exp(-x * (1.5 + .62 * h)) * abs(np.sin(np.pi * h * .15)) * body / h ** 1.05
        signal += level * course * (1 - np.exp(-x * 800))
    signal *= .62 * np.exp(-np.maximum(t - held, 0) * 7) * np.minimum((total - t) / .05, 1)
    signal += .07 * colored_noise(rng, len(t), 900, 3000) * np.exp(-t * 110)
    signal.setflags(write=False)
    return signal


@lru_cache(maxsize=512)
def ney(key, held):
    """芦笛：起音从略低处滑上来，气声跟着音高走，长音后半才起颤。"""
    rng = np.random.default_rng(int(key * 100) + 7)
    total = held + .45
    t = np.arange(round(total * RATE)) / RATE
    f = float(hertz(key))
    bend = -.35 * np.exp(-t * 16) + .11 * np.clip((t - .35) / .6, 0, 1) * np.sin(TAU * 4.7 * t)
    phase = TAU * f * np.cumsum(2 ** (bend / 12)) / RATE
    signal = np.sin(phase) + .34 * np.sin(2 * phase + .5) + .13 * np.sin(3 * phase) + .04 * np.sin(4 * phase)
    air = colored_noise(rng, len(t), f * .9, min(f * 2.6, 3200))
    signal = signal * (1 + .12 * colored_noise(rng, len(t), 2, 14)) + air * (.12 + .3 * np.exp(-t * 14))
    signal *= (1 - np.exp(-t * 15)) * np.exp(-np.maximum(t - held, 0) * 9) * np.minimum((total - t) / .05, 1)
    signal.setflags(write=False)
    return signal


s = Score(bpm=92, bars=BARS, bar=BAR, seed=92, loose=.006)


def play(voice, name, notes, at, gain, pan, depth, hold=.95):
    for key, length in notes:
        if key:
            late = abs(s.rng.normal(0, .006)) / s.eighth
            strong = 1.06 if at % 4 < .01 else .96
            body = voice(key, round(length * hold * s.eighth, 4))
            s.add(body, at + late + 1e-5, gain * strong * (1 + s.rng.normal(0, .05)), pan, depth, name)
        at += length


for bar in range(BARS):
    at, (bass, chord) = bar * BAR, HARMONY[bar]
    after = HARMONY[(bar + 1) % BARS][0]
    comp, beat = plan(bar)
    oasis, dusk, peak = 16 <= bar < 28, 28 <= bar < 34, 24 <= bar < 27
    odd = bar % 2

    # 主旋律与应答：谁在前面，谁就近一点、响一点。
    play(oud, 'oud', OUD[bar], at, .12 if oasis else .095 if dusk else .175, -.14 if not oasis else -.38, .24 if not oasis else .42, 1.1)
    play(ney, 'ney', NEY[bar], at, .096 if peak else .086 if oasis else .07 if dusk else .04, .06 if oasis else .3 if not dusk else 0,
         .3 if oasis else .5 if not dusk else .42)
    # 长音末尾的一个小装饰，像拨子随手一扫。
    if bar in (4, 12, 37):
        for i, key in enumerate((74, 76)):
            s.add(oud(key, .16), at + 7 + i * .5, .05, -.14, .3, 'oud')

    # 伴奏：前后用尼龙弦，河与绿洲用竖琴。
    voice = 'guitar' if comp in ('caravan', 'home') else 'harp'
    for step, k, level in COMP[comp][odd]:
        s.note(voice, chord[k], at + step, 1.6 if comp != 'dusk' else 3.5, .058 * level, .42 if k % 2 else .28, .42)

    # 低音：正拍踩根音，后半小节去和弦里找五度或三度，再级进到下一小节。
    if dusk:
        s.note('softbass', bass, at, 7.6, .06, 0, .4)
    else:
        fifth = next((bass + step for step in (7, 5, 3, 4, 8, 9) if any((key - bass - step) % 12 == 0 for key in chord)), bass + 12)
        s.note('bass', bass, at, 3.2, .086, 0, .25)
        if beat:
            s.note('bass', fifth, at + (3 if comp in ('caravan', 'home') and odd else 4), 2, .06, 0, .25)
            if oasis:
                s.note('bass', bass + 12, at + 6, 1.2, .05, 0, .25)
        if odd and beat and abs(after - bass) > 2 and not oasis:
            s.note('bass', after + (2 if after < bass else -1), at + 7, .9, .045, 0, .25)

    # 铺底与中音对位。
    if bar >= 2:
        level = .034 if peak else .024 if oasis else .016
        s.chord('strings' if oasis else 'pad', chord[1:], at, 8, level, .65, .7)
    if bar in CELLO:
        s.line('strings', CELLO[bar], at, .05 if peak else .036, -.3, .5)
    if peak:
        s.line('strings', NEY[bar], at, .03, .25, .5, shift=-12)

    # 手鼓。
    if beat:
        light = .8 if beat == 'walk' else 1.12 if beat == 'lift' else 1
        for step, hit in enumerate(DRUM[beat][odd]):
            if hit == 'D':
                s.hand(at + step, .1 * light * (1 if step == 0 else .75), 98, .08, .35, .12)
            elif hit != '.':
                s.hand(at + step, (.055 if hit == 'T' else .03) * light, 262, .24, .38, .5)
        if beat in ('maqsum', 'open', 'lift'):
            for step in ((2, 6) if odd else (2, 5, 6)):
                s.shaker(at + step, .045 * light, -.45, 6000, 45, .4)

    # 画面：远处驼铃、水面的反光、日落时的星点。
    if bar in (0, 2, 4, 6, 34, 36, 41):
        for step, key, level in ((2.1, 76, .010), (5.6, 71, .007)):
            s.note('bell', key, at + step, .5, level, -.7, .9)
    if oasis and bar % 4 == 3:
        for i, key in enumerate(chord[1:] + (chord[1] + 12, chord[2] + 12)):
            s.note('harp', key + 12, at + 5 + i * .5, 1.2, .026, -.5 + i * .25, .6)
    if dusk and not odd:
        s.note('celesta', chord[2] + 12, at + 5, 2, .022, .55, .8)
        s.note('celesta', chord[3] + 12, at + 6.5, 2, .016, -.55, .8)

# 沙漠暖风：长短不一，互相错开，日落时最近。
for bar, length, level, high in ((0, 26, .03, 1000), (4, 20, .022, 800), (8, 28, .02, 900), (13, 22, .024, 1200),
                                 (17, 30, .02, 900), (22, 34, .03, 1300), (27, 30, .032, 1000), (31, 28, .028, 800),
                                 (35, 24, .024, 1000), (39, 28, .03, 900)):
    s.swell(bar * BAR, length, level, 260, high, .85, .75, 'wind')

if __name__ == '__main__':
    s.write('egypt', '尼罗河 · 金色微风', hall=2.6, warmth=.15)
