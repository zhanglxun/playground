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
write('fishing-reel', 0.23, lambda t, r: (0.12 * math.sin(2 * math.pi * (510 * t - 350 * t * t)) + 0.08 * r.uniform(-1, 1)) * math.exp(-t * 18))
write('fishing-splash', 0.38, lambda t, r: (0.26 * r.uniform(-1, 1) + 0.10 * math.sin(2 * math.pi * (210 * t - 130 * t * t))) * math.exp(-t * 10))
