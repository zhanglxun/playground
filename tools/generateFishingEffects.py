"""Generate original short fishing effects, without third-party samples."""
import math
import random
import struct
import wave
from pathlib import Path

RATE = 22050
DEST = Path('public/audio/effects')
DEST.mkdir(parents=True, exist_ok=True)

def write(name, seconds, render):
    rng = random.Random(1212)
    with wave.open(str(DEST / (name + '.wav')), 'wb') as out:
        out.setparams((1, 2, RATE, 0, 'NONE', 'not compressed'))
        frames = []
        for i in range(int(seconds * RATE)):
            t = i / RATE
            x = max(-1, min(1, render(t, rng)))
            frames.append(struct.pack('<h', int(x * 24000)))
        out.writeframes(b''.join(frames))

write('fishing-cast', 0.30, lambda t, r: 0.2 * r.uniform(-1, 1) * math.sin(math.pi * min(1, t / 0.3)) ** 2)


def bell(freq, t, decay):
    """马林巴/小钟混合音色：基频 + 二、三次泛音，起音 4ms，指数衰减。"""
    if t < 0:
        return 0.0
    attack = min(1.0, t / 0.004)
    body = math.sin(2 * math.pi * freq * t) + 0.32 * math.sin(2 * math.pi * freq * 2 * t) * math.exp(-t * 4) \
        + 0.10 * math.sin(2 * math.pi * freq * 3.01 * t) * math.exp(-t * 8)
    return attack * body * math.exp(-t * decay)


def jingle(name, notes, seconds):
    """notes: (开始秒, 频率 Hz, 音量, 衰减)。钓到鱼镜头推近时的上扬「噔噔～」。"""
    def render(t, rng):
        return sum(gain * bell(freq, t - start, decay) for start, freq, gain, decay in notes) * 0.55
    write(name, seconds, render)


C5, E5, G5, C6, E6, G6, C7 = 523.25, 659.25, 783.99, 1046.5, 1318.5, 1568.0, 2093.0
# 普通：两个音「噔噔～」
jingle('fishing-catch-common', [(0.00, G5, 0.7, 9), (0.13, C6, 0.85, 4.5)], 0.95)
# 少见：三个音上行，最后一个拖长
jingle('fishing-catch-uncommon', [(0.00, E5, 0.65, 9), (0.12, G5, 0.7, 9), (0.24, C6, 0.9, 3.6)], 1.2)
# 稀有：四音上行 + 一串高音闪光
jingle('fishing-catch-rare', [
    (0.00, C5, 0.6, 9), (0.11, E5, 0.65, 9), (0.22, G5, 0.7, 9), (0.33, C6, 0.9, 3.2),
    (0.50, E6, 0.35, 6), (0.58, G6, 0.32, 6), (0.66, C7, 0.30, 5),
], 1.6)
