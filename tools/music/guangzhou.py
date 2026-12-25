"""广州珠江 · 晨风 —— 原创配乐，全部现场合成。

运行：python3 tools/music/guangzhou.py，再用 tools/music/check.py guangzhou 检查。

动机：C–D–G–A，节奏 2+1+3+2（八分音符）。上行一步、跳四度、再上行一步，像雾从江面升起。
      它倒过来念是 A–G–D–C，正好也是自己的倒影，乐句收束时就用倒影应答。
      只有第 37 小节让旋律的 F 与 F 大和弦真正重合成长音，其余乐句都停在色彩音上，所以一直往前走。
调性：旋律是 F 宫五声，和声是现代的七和弦、九和弦与挂留。88 BPM，4/4，40 小节，约 109 秒。
      低音写成线条：第一段从高处 F–E–D–C–B♭–A–G–C 一路下行，第二段 A–B♭–B–C–C♯–D 半音上行。
曲式：
  1–8   江雾    筝独奏主题，尼龙弦稀疏托底，扬琴在句尾轻敲应答，远处一声渡轮。
  9–16  骑楼早茶  竹笛接过主题，筝改弹流动的伴奏，木鱼与沙锤轻轻走起来；
                G7/B、A7/C♯ 两次离调，B♭m7–E♭9sus 把调性推向 A♭。
  17–24 木棉  换到 A♭ 宫的暖色。竹笛拉长，提琴声部写对位，竖琴 3+3+2 分解，越到句尾越疏。
  25–28 江心    最薄的一处：打击全停，只剩筝、铺底、钢片琴的几点灯光。
  29–36 小蛮腰夜光 最开阔：竹笛与弦乐同奏主题，筝的十六分流水先半小节、后整小节，扬琴应答；E♭9、D7 是借用与离调。
  37–40 归航    主题落到 F，经过 D♭maj9 的一抹夜色，停在 C9sus，接回开头的雾。
层次：主旋律（筝／竹笛）、应答与对位（扬琴、弦乐、筝）、节奏伴奏（吉他／筝／竖琴）、低音、铺底、
      江风与拍岸的水声。
"""
import numpy as np

from kit import RATE, Score, colored_noise, hertz

s = Score(bpm=88, bars=40, bar=8, seed=1908, loose=.007)
E = s.eighth
rng = np.random.default_rng(88)

# 每小节一组：(低音, 和弦排列, 时值)
F69 = (41, (57, 60, 62, 67))
C_E = (40, (55, 60, 62, 67))
DM9 = (38, (53, 57, 60, 64))
CM9 = (36, (51, 58, 62, 67))
BBMAJ9 = (34, (57, 60, 62, 65))
AM7 = (33, (55, 57, 60, 64))
GM9 = (43, (53, 58, 62, 67))
C9SUS = (36, (55, 58, 62, 65))
F_A = (33, (57, 60, 65, 67))
G7_B = (35, (55, 59, 62, 65))
CSUS = (36, (55, 60, 62, 65))
A7_CS = (37, (55, 57, 61, 64))
BBM7 = (34, (56, 58, 61, 65))
EB9SUS = (39, (56, 58, 61, 65))
ABMAJ9 = (44, (55, 58, 60, 63))
EB_G = (43, (55, 58, 63, 65))
FM9 = (41, (56, 60, 63, 65))
DBMAJ9 = (37, (56, 60, 63, 65))
AB_C = (36, (55, 58, 60, 63))
DM11 = (38, (57, 60, 64, 67))
G_B = (35, (57, 59, 62, 67))
BBLYD = (34, (57, 60, 62, 64))
F13 = (41, (51, 57, 62, 67))
EB9 = (39, (55, 58, 61, 65))
D9 = (38, (54, 57, 60, 64))
HARMONY = [[c] if isinstance(c[0], int) else list(c) for c in (
    F69, C_E, DM9, CM9, BBMAJ9, AM7, GM9, C9SUS,
    F_A, BBMAJ9, G7_B, CSUS, A7_CS, DM9, BBM7, EB9SUS,
    ABMAJ9, EB_G, FM9, DBMAJ9, BBM7, EB9SUS, AB_C, DBMAJ9,
    DM11, G_B, BBLYD, C9SUS,
    F69, C_E, DM9, (CM9, F13), BBMAJ9, EB9, (AM7, D9), (GM9, C9SUS),
    F69, DBMAJ9, BBMAJ9, C9SUS)]
# (音高, 八分音符数)；0 是换气
MELODY = [
    [(72, 2), (74, 1), (79, 3), (81, 2)], [(79, 4), (74, 2), (0, 2)],
    [(74, 2), (77, 1), (81, 3), (84, 2)], [(82, 3), (79, 3), (0, 2)],
    [(72, 2), (74, 1), (79, 3), (77, 2)], [(76, 4), (72, 2), (0, 2)],
    [(81, 2), (79, 1), (74, 3), (72, 2)], [(74, 5), (0, 3)],

    [(72, 2), (74, 1), (79, 3), (84, 2)], [(81, 3), (79, 1), (77, 3), (0, 1)],
    [(79, 2), (81, 1), (83, 3), (79, 2)], [(84, 4), (79, 2), (0, 2)],
    [(81, 2), (79, 1), (76, 3), (73, 2)], [(74, 2), (76, 1), (81, 3), (84, 1), (0, 1)],
    [(82, 3), (80, 1), (77, 4)], [(75, 4), (0, 4)],

    [(75, 2), (77, 1), (82, 3), (84, 2)], [(82, 5), (79, 2), (0, 1)],
    [(77, 2), (80, 1), (84, 3), (87, 2)], [(84, 4), (80, 2), (0, 2)],
    [(84, 2), (82, 1), (77, 3), (75, 2)], [(77, 4), (82, 3), (0, 1)],
    [(84, 3), (82, 1), (75, 4)], [(77, 3), (80, 3), (0, 2)],

    [(81, 4), (79, 4)], [(74, 6), (0, 2)], [(72, 2), (74, 1), (76, 5)], [(79, 4), (0, 4)],

    [(72, 2), (74, 1), (79, 3), (81, 2)], [(84, 2), (86, 1), (84, 3), (79, 1), (0, 1)],
    [(81, 2), (84, 1), (86, 4), (0, 1)], [(87, 3), (86, 1), (81, 3), (0, 1)],
    [(79, 2), (81, 1), (86, 3), (84, 2)], [(85, 3), (82, 1), (79, 3), (0, 1)],
    [(84, 3), (81, 1), (78, 3), (81, 1)], [(82, 3), (81, 1), (79, 4)],

    [(77, 6), (0, 2)], [(80, 2), (77, 1), (75, 3), (72, 2)], [(74, 2), (72, 1), (69, 5)], [(67, 4), (0, 4)],
]
# 弦乐的对位：和主旋律反向走，多数落在三音、七音
COUNTER = {
    16: [(63, 4), (60, 4)], 17: [(58, 4), (63, 4)], 18: [(68, 4), (65, 4)], 19: [(63, 4), (65, 4)],
    20: [(65, 4), (61, 4)], 21: [(68, 4), (65, 4)], 22: [(63, 4), (67, 4)], 23: [(68, 4), (65, 4)],
    28: [(69, 4), (67, 4)], 29: [(67, 4), (64, 4)], 30: [(62, 4), (69, 4)], 31: [(67, 4), (65, 4)],
    32: [(62, 4), (69, 4)], 33: [(70, 4), (73, 4)], 34: [(72, 4), (69, 4)], 35: [(67, 4), (65, 4)],
}
assert len(HARMONY) == len(MELODY) == s.bars
assert all(sum(n for _, n in bar) == 8 for bar in MELODY)


# —— 本曲自制的三件乐器 ——
def zheng(key, at, eighths, gain, pan=-.12, depth=.27, bend=0., name='筝'):
    """弹拨弦。`bend` 是左手按滑：从低 bend 个半音处滑到正音，余音带一点吟弦。"""
    seconds = min(max(eighths * E + 1.1, 1.2), 3.6)
    t = np.arange(round(seconds * RATE)) / RATE
    wobble = .09 * np.sin(2 * np.pi * 5.2 * t) * np.clip((t - .3) / .5, 0, 1) * np.exp(-t * .8)
    pitch = key - bend * np.exp(-(t / .11) ** 2) + wobble
    phase = 2 * np.pi * np.cumsum(hertz(pitch)) / RATE
    top = min(11, int(9500 / hertz(key)))
    signal = sum(np.sin(h * phase * (1 + .00012 * h * h)) * np.exp(-t * (1.25 + .8 * h))
                 * (.35 + .65 * abs(np.sin(np.pi * h * .23))) / h ** 1.05 for h in range(1, top + 1))
    signal += .05 * colored_noise(rng, len(t), 1500, 3600) * np.exp(-t * 110)
    signal *= (1 - np.exp(-t * 600)) * np.minimum((seconds - t) / .25, 1) * np.exp(-np.maximum(t - eighths * E - .25, 0) * 3)
    s.add(signal, at + abs(rng.normal(0, .007)) / E, gain * (1 + rng.normal(0, .06)), pan, depth, name)


def dizi(notes, at, gain, pan=.1, depth=.3, name='竹笛'):
    """竹笛：一口气吹完的一句。音与音之间滑过去，开头和大跳前有倚音，长音后半才起颤。"""
    seconds = sum(n for _, n in notes) * E
    t = np.arange(round((seconds + .45) * RATE)) / RATE
    pitch, dip, shake = np.zeros_like(t), np.ones_like(t), np.zeros_like(t)
    start, before = 0., None
    for key, n in notes:
        on = t >= start - 1e-9
        pitch[on] = key
        jump = 2 if before is None else np.clip(key - before, -5, 5)
        if before is None or abs(jump) >= 3:  # 倚音：借五声里的邻音，只有一瞬
            pitch[on & (t < start + .075)] = key - np.sign(jump) * 2
        if before is not None:
            dip *= 1 - .38 * np.exp(-((t - start) / .028) ** 2)
        shake = np.where(on, np.clip((t - start - .32) / .45, 0, 1), shake)
        before, start = key, start + n * E
    kernel = np.hanning(round(.055 * RATE))
    kernel /= kernel.sum()
    pad = len(kernel)
    pitch = np.convolve(np.pad(pitch, pad, mode='edge'), kernel, mode='same')[pad:-pad]
    shake = np.convolve(np.pad(shake, pad, mode='edge'), kernel, mode='same')[pad:-pad]
    phase = 2 * np.pi * np.cumsum(hertz(pitch + .13 * shake * np.sin(2 * np.pi * 5.1 * t))) / RATE
    # 笛膜给第三、五泛音一点亮边，但压得很低
    signal = sum(level * np.sin((i + 1) * phase + i * .7) for i, level in enumerate((1, .3, .16, .05, .045)))
    signal += .05 * colored_noise(rng, len(t), 1100, 4200)
    signal *= dip * (1 - np.exp(-t * 16)) * np.exp(-np.maximum(t - seconds + .04, 0) * 11) * np.minimum((t[-1] - t) / .06, 1)
    signal *= 1 + .06 * shake * np.sin(2 * np.pi * 5.1 * t + 1)
    s.add(signal, at + 1e-5, gain, pan, depth, name)


def yangqin(key, at, gain, pan=.45, depth=.42, roll=0):
    """扬琴式的竹槌敲弦：一音两根微微走音的弦。`roll` 是余音里越来越轻的轮竹次数。"""
    t = np.arange(round(1.5 * RATE)) / RATE
    f = hertz(key)
    signal = sum(np.sin(2 * np.pi * f * d * h * (1 + .0004 * h * h) * t + h) * np.exp(-t * (2. + 1.3 * h)) / h ** 1.25
                 for d in (.9988, 1.0012) for h in range(1, min(8, int(9000 / f)) + 1)) * .5
    signal += .08 * colored_noise(rng, len(t), 1400, 4200) * np.exp(-t * 130)
    signal *= (1 - np.exp(-t * 800)) * np.minimum((1.5 - t) / .2, 1)
    for i in range(roll + 1):
        s.add(signal, at + i * .5 + abs(rng.normal(0, .008)) / E, gain * .68 ** i, pan, depth, '扬琴')


def lapping(at, gain, pan):
    """水拍石阶：一小团低频水花，尾巴上带几粒水滴。"""
    t = np.arange(round(1.1 * RATE)) / RATE
    body = colored_noise(rng, len(t), 260, 1100) * np.sin(np.pi * np.minimum(t / 1.1, 1)) ** 2 * np.exp(-t * 2.2)
    s.add(body, at, gain, pan, .7, '水声')
    for _ in range(3):
        d = np.arange(round(.1 * RATE)) / RATE
        f = rng.uniform(700, 1500)
        drop = np.sin(2 * np.pi * np.cumsum(f * (1 + 3 * d)) / RATE) * np.exp(-d * 55) * (1 - np.exp(-d * 700)) * np.minimum((.1 - d) / .02, 1)
        s.add(drop, at + rng.uniform(.4, 3), gain * rng.uniform(.12, .3), np.clip(pan + rng.uniform(-.3, .3), -.8, .8), .75, '水声')


def sweep(keys, at, step, gain, pan=(-.5, .3)):
    """刮奏，越往上越轻，不做成瀑布。"""
    for i, key in enumerate(keys):
        x = i / (len(keys) - 1)
        zheng(key, at + i * step, 1.2, gain * (.65 + .35 * np.sin(np.pi * x)), pan[0] + (pan[1] - pan[0]) * x, .45, name='刮奏')


def zheng_lead(bar, gain, bends=True):
    at = bar * 8
    for i, (key, n) in enumerate(MELODY[bar]):
        if key:
            zheng(key, at, n, gain * (1.06 if n >= 3 else .95), bend=2 if bends and i == 2 and n >= 3 else 0)
        at += n


def dizi_lead(first, last, gain, **where):
    """把连续几小节按换气切成乐句。"""
    phrase, at, begin = [], first * 8, first * 8
    for key, n in [note for bar in MELODY[first:last] for note in bar] + [(0, 0)]:
        if key:
            begin = begin if phrase else at
            phrase.append((key, n))
        elif phrase:
            dizi(phrase, begin, gain, **where)
            phrase = []
        at += n


def each_chord(bar):
    span = 8 // len(HARMONY[bar])
    for i, (bass, keys) in enumerate(HARMONY[bar]):
        yield bar * 8 + i * span, span, bass, keys


def next_bass(bar):
    return HARMONY[(bar + 1) % s.bars][0][0]


# —— 1–8 江雾 ——
for bar in range(8):
    zheng_lead(bar, .11)
    for at, span, bass, keys in each_chord(bar):
        # 吉他两种步子交替，避开旋律的长音起点
        for off, k in (((0, 0), (3, 2), (5, 1), (6, 3)) if bar % 2 == 0 else ((1, 0), (2, 1), (4, 2), (7, 1))):
            s.note('guitar', keys[k], at + off, 2.2, .05, .34, .42)
        # 从高八度的 F 一级级走下来，到第 8 小节才沉到底
        low = bass + 12 if bar < 6 else bass
        s.note('softbass', low, at, 5 if bar % 2 else 7.4, .085, 0, .25)
        if bar >= 4 and bar % 2:
            s.note('softbass', low + 7 if bar == 7 else low - 5, at + 6, 1.6, .05, 0, .25)
        s.chord('pad', keys[:3], at, span, .026, .5, .7)
# 扬琴只在旋律换气处答一句：动机的倒影
for at, notes in ((8 + 6, (74, 72)), (24 + 6, (75, 79)), (40 + 6, (76, 79)), (56 + 5, (77, 79, 74))):
    for i, key in enumerate(notes):
        yangqin(key, at + i, .06 - .008 * i, roll=2 if i == len(notes) - 1 else 0)
s.glide([(0, 41), (.8, 41.4), (3.4, 41)], 3.8, 1, .02, .6, .95, vibrato=.03, name='渡轮')

# —— 9–16 骑楼早茶 ——
dizi_lead(8, 16, .077)
for bar in range(8, 16):
    for at, span, bass, keys in each_chord(bar):
        pattern = (((0, 0), (1, 2), (2, 3), (3, 1), (5, 2), (6, 3), (7, 1)) if bar % 2 == 0
                   else ((0, 0), (1.5, 1), (3, 2), (4, 3), (4.5, 2), (6, 1)))
        for off, k in pattern:
            zheng(keys[k], at + off, .9, .052 if off in (0, 3) else .04, -.38, .4, name='筝伴奏')
        # 根音、高八度的反拍、再向下一小节的根音走半步
        s.note('bass', bass, at, 2.8, .066, 0, .22)
        s.note('bass', bass + 12, at + 3, 2.2, .06, 0, .22)
        s.note('bass', (bass + next_bass(bar)) // 2 + 12, at + 6, 1.7, .055, 0, .22)
        s.chord('strings', keys[:3], at, span, .017, .6, .66)
    # 木鱼只点两三下，位置隔小节换
    for off, level, f in ((2, .042, 620), (5, .028, 780)) if bar % 2 == 0 else ((2, .038, 620), (6, .034, 620), (7, .022, 780)):
        s.wood(bar * 8 + off, level, f, -.55, .5)
    for off in (1, 3, 6) if bar % 2 else (1, 4, 7):
        s.shaker(bar * 8 + off, .026, .5, 5600, 55, .4)
for at, notes in ((11 * 8 + 6, (74, 79)), (15 * 8 + 4, (80, 77))):
    for i, key in enumerate(notes):
        yangqin(key, at + i, .055, roll=1)
sweep((56, 58, 60, 63, 65, 68, 70, 72), 15 * 8 + 5.6, .3, .04)

# —— 17–24 木棉 ——
dizi_lead(16, 24, .068, pan=.06)
for bar in range(16, 24):
    for at, span, bass, keys in each_chord(bar):
        # 3+3+2 的分解，奇偶小节上行、下行相对
        order = (0, 1, 2, 1, 2, 3, 2, 3) if bar % 2 == 0 else (3, 2, 1, 2, 1, 0, 1, 2)
        skip = {0: (), 1: (1, 4), 2: (7,), 3: (2, 4, 5)}[bar % 4]  # 每四小节一呼吸，越到句尾越疏
        for i, k in enumerate(order):
            if i not in skip:
                s.note('harp', keys[k] + (12 if i in (2, 5) else 0), at + i, 1.5, .055 if i in (0, 3, 6) else .037, .42, .42)
        low = bass if bass >= 36 else bass + 12
        s.note('softbass', low, at, 5.6, .07, 0, .25)
        s.note('softbass', low + 7, at + 6, 1.8, .05, 0, .25)
        s.chord('pad', keys, at, span, .022, .65, .72)
    s.line('strings', COUNTER[bar], bar * 8, .055, -.42, .46)
    if bar % 2 == 0:
        s.drum(bar * 8, .035, 65)
    s.shaker(bar * 8 + 3, .018, -.5, 5200, 40, .5)
    s.shaker(bar * 8 + 6, .025, -.5, 5200, 40, .5)
# 花瓣：筝在笛子换气时垂下两三个音
for at, notes in ((19 * 8 + 6, (75, 72)), (21 * 8 + 6.5, (77, 75)), (23 * 8 + 5, (72, 68, 65))):
    for i, key in enumerate(notes):
        zheng(key, at + i, 2, .07, -.3, .38)

# —— 25–28 江心 ——
for bar in range(24, 28):
    zheng_lead(bar, .092)
    for at, span, bass, keys in each_chord(bar):
        s.chord('pad', keys, at, span, .024, .7, .75)
        s.note('softbass', bass if bass >= 36 else bass + 12, at, 7.4, .055, 0, .3)
        for off, k in (((3, 3), (6, 1)) if bar % 2 == 0 else ((2, 2), (5, 0), (7, 3))):
            s.note('celesta', keys[k] + 24, at + off, 2, .02, (-.55, .5, .1)[off % 3], .7)
s.glide([(0, 38), (.8, 38.4), (3.6, 38)], 4, 25 * 8 + 2, .022, -.6, .95, vibrato=.03, name='渡轮')
sweep((53, 55, 57, 60, 62, 65, 67, 69, 72), 27 * 8 + 5.3, .3, .045)

# —— 29–36 小蛮腰夜光 ——
dizi_lead(28, 36, .07, pan=.08)
for bar in range(28, 36):
    s.line('strings', MELODY[bar], bar * 8, .04, -.1, .42)
    s.line('strings', COUNTER[bar], bar * 8, .05, -.5, .5)
    for at, span, bass, keys in each_chord(bar):
        shape = (0, 1, 2, 3, 2, 1, 3, 2) if bar % 2 == 0 else (0, 2, 1, 3, 1, 2, 3, 1)
        for i in range(span * 2):
            beat = (at + i * .5) % 8
            # 前四小节只在上半小节流动，下半小节让给对位；后四小节才整小节铺开
            if (bar < 32 and beat >= 4 and i % 2) or (bar >= 32 and beat in (2.5, 3.5, 7.5)):
                continue
            zheng(keys[shape[i % 8]], at + i * .5, .5, .046 if i % 4 == 0 else .029, -.42, .42, name='筝伴奏')
        s.chord('guitar', keys[1:], at + 1.5, 2, .034, .15, .45, strum=.06)
        if span == 8:
            s.chord('guitar', keys[1:], at + 5, 2, .03, .15, .45, strum=.06)
        low = bass if bass >= 36 else bass + 12
        s.note('bass', low, at, 3.4 if span == 8 else 2.8, .075, 0, .22)
        if span == 8:
            s.note('bass', low + 7 if low < 41 else low - 5, at + 4, 2, .055, 0, .22)
            s.note('bass', low + 12, at + 6, 1.6, .05, 0, .22)
        s.chord('strings', keys, at, span, .022, .75, .7)
    s.drum(bar * 8, .06 if bar % 4 == 0 else .042, 65)
    s.drum(bar * 8 + 5, .022, 82)
    for off in (2, 6):
        s.shaker(bar * 8 + off, .034, .5, 5600, 50, .35)
    if bar % 2:
        s.wood(bar * 8 + 7, .03, 620, -.55, .5)
# 扬琴沿和弦答在旋律长音的后半
for at, notes in ((29 * 8 + 6, (72, 74)), (30 * 8 + 5, (76, 77, 81)), (33 * 8 + 5, (73, 70, 67)), (35 * 8 + 5, (74, 72, 70))):
    for i, key in enumerate(notes):
        yangqin(key, at + i, .062, .5, .4)

# —— 37–40 归航 ——
dizi([(77, 6)], 36 * 8, .062, .08)
s.note('strings', 65, 36 * 8, 7, .035, -.1, .45)
for bar in range(37, 40):
    zheng_lead(bar, .105)
for bar in range(36, 40):
    for at, span, bass, keys in each_chord(bar):
        for off, k in (((1, 0), (2, 1), (4, 2), (6, 3)) if bar % 2 == 0 else ((0, 0), (3, 1), (5, 2))):
            s.note('guitar', keys[k], at + off, 2.4, .05, .34, .42)
        s.note('softbass', bass if bass >= 36 else bass + 12, at, 7, .08, 0, .25)
        s.chord('pad', keys[:3], at, span, .028, .55, .7)
for i, key in enumerate((72, 74, 79, 81)):  # 动机最后一次，交给扬琴
    yangqin(key, 36 * 8 + (4, 5, 5.5, 7)[i], .05)
for i, key in enumerate((74, 70)):
    yangqin(key, 39 * 8 + 5 + i, .05, roll=1 if i else 0)

# —— 江风与水声贯穿全曲 ——
for at, eighths, level, low, high in (
        (0, 30, .055, 220, 900), (26, 34, .04, 260, 1100), (64, 40, .032, 240, 900), (112, 34, .045, 300, 1300),
        (150, 36, .036, 240, 1000), (190, 40, .06, 220, 1000), (228, 36, .045, 320, 1500), (262, 34, .036, 240, 1000),
        (290, 36, .055, 220, 900)):
    s.swell(at, eighths, level, low, high, .85, name='江风')
for i, at in enumerate((5, 18.5, 37, 52.5, 77, 101.5, 124, 149, 171.5, 194, 205.5, 219, 246, 270.5, 291, 306.5)):
    lapping(at, .13 if at < 60 or 190 < at < 224 or at > 288 else .1, (-.65, .6, -.35, .7)[i % 4])

s.write('guangzhou', '珠江 · 晨风', hall=2.6, warmth=.25)
