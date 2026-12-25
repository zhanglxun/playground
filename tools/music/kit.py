"""主题配乐的公共合成与混音工具（numpy + ffmpeg，全部现场合成，不用采样和音源库）。

每首曲子是同目录下的 `<主题>.py`：只写谱、配器和层次，声音与混音都走这里。
从鲸屿的生成脚本 `tools/generateWhaleIsleMusic.py` 提炼而来；那支脚本保持独立，不要改它。

用法概要（时间单位一律是八分音符 eighth，音高是 MIDI 编号，可为小数）：

    s = Score(bpm=80, bars=32, bar=8, seed=1)
    s.note('flute', 74, at=0, length=3, gain=.09, pan=-.1, depth=.3)
    s.line('flute', [(74, 3), (81, 5)], at=0, gain=.09)      # 一串 (音高, 时值)，0 = 休止
    s.drum(0, .07); s.shaker(2, .02); s.swell(0, 16, .03)
    s.write('sydney', '悉尼港 · 海风启航')

`depth` 0..1 是远近：0 贴脸，1 在远处（更湿、更暗、更靠后）。主旋律 .2–.35，伴奏 .3–.5，
铺底 .6–.8，环境 .7–1。所有音符与混响都按整曲长度环绕，所以循环接缝天然无缝。
"""
from functools import lru_cache
from pathlib import Path
import json
import subprocess
import tempfile
import wave

import numpy as np

RATE = 48000
ROOT = Path(__file__).resolve().parents[2]
TAU = 2 * np.pi


def hertz(key):
    return 440 * 2 ** ((np.asarray(key, dtype=float) - 69) / 12)


def colored_noise(rng, n, low, high):
    """带限噪声；整段循环，不会有咔哒声。"""
    f = np.fft.rfftfreq(n, 1 / RATE)
    shape = np.exp(-(np.maximum(f - high, 0) / (high * .5)) ** 2) * np.exp(-(np.maximum(low - f, 0) / (low * .5)) ** 2)
    signal = np.fft.irfft(np.fft.rfft(rng.normal(0, 1, n)) * shape, n)
    return signal / (np.max(np.abs(signal)) + 1e-9)


def lowpass(signal, cutoff, circular=False):
    n = len(signal)
    size = n if circular else n + 4096
    f = np.fft.rfftfreq(size, 1 / RATE)
    return np.fft.irfft(np.fft.rfft(signal, size) / (1 + (f / cutoff) ** 4) ** .5, size)[:n]


# 名字: (松手后的余音秒数)
TAILS = {'pad': 1.6, 'choir': 1.4, 'strings': .9, 'fiddle': .35, 'flute': .5, 'whistle': .35, 'reed': .3,
         'accordion': .25, 'horn': .6, 'harp': 1.8, 'guitar': 1.6, 'koto': 1.2, 'kalimba': 1.0, 'marimba': .7,
         'steelpan': 1.3, 'celesta': 2.0, 'bell': 3.0, 'piano': 1.4, 'bass': .5, 'softbass': .6}
VOICES = tuple(TAILS)


@lru_cache(maxsize=1024)
def tone(voice, key, held, seed=0):
    """单个音，峰值大约 1。同样的音只合成一次。"""
    rng = np.random.default_rng(seed + 17)
    total = held + TAILS[voice]
    t = np.arange(round(total * RATE)) / RATE
    f = float(hertz(key))
    end = np.minimum((total - t) / .05, 1)
    release = np.maximum(t - held, 0)
    top = max(1, int(16000 / f))
    if voice in ('harp', 'koto', 'kalimba', 'piano', 'marimba', 'steelpan'):
        decay, spread, slope, partials = {
            'harp': (1.5, .75, 1.5, 7), 'koto': (2.6, .9, 1.15, 10), 'kalimba': (3., 2.4, 1.5, 3),
            'piano': (1.1, .55, 1.45, 10), 'marimba': (4.2, 5., 1., 1), 'steelpan': (2.4, 1.1, 1.25, 5)}[voice]
        if voice == 'marimba':
            signal = (np.sin(TAU * f * t) * np.exp(-t * 5) + .28 * np.sin(TAU * f * 3.93 * t) * np.exp(-t * 16)
                      + .07 * np.sin(TAU * f * 9.6 * t) * np.exp(-t * 40))
        else:
            stiff = {'piano': .0004, 'steelpan': .0016}.get(voice, .00035)
            signal = sum(np.sin(TAU * f * h * (1 + stiff * h * h) * t) * np.exp(-t * (decay + spread * h)) / h ** slope
                         for h in range(1, min(partials, top) + 1))
        if voice == 'piano':
            signal = signal * np.exp(-release * 5)
        signal = signal * (1 - np.exp(-t * (260 if voice == 'steelpan' else 420))) * end
    elif voice == 'guitar':
        # 尼龙弦：弦的泛音按拨弦位置缺掉一部分，再加一点指尖声。
        signal = sum(np.sin(TAU * f * h * (1 + .00012 * h * h) * t) * np.exp(-t * (1.1 + .42 * h))
                     * abs(np.sin(np.pi * h * .19)) / h ** .95 for h in range(1, min(14, top) + 1))
        signal = signal * (1 - np.exp(-t * 700)) * np.exp(-release * 6) * end
        signal += .05 * colored_noise(rng, len(t), 1200, 3800) * np.exp(-t * 90)
    elif voice in ('celesta', 'bell'):
        a, b = (2.2, 1.) if voice == 'celesta' else (1.0, .55)
        ratios = ((1, 1, a), (4.02, .22, 7 * b), (9.1, .08, 18 * b)) if voice == 'celesta' else \
                 ((1, 1, a), (2.0, .5, 1.3), (2.76, .3, 2.2), (5.4, .13, 5.))
        signal = sum(g * np.sin(TAU * f * r * t) * np.exp(-t * d) for r, g, d in ratios if f * r < 16000)
        signal = signal * (1 - np.exp(-t * 500)) * end
    elif voice in ('flute', 'whistle'):
        fast = voice == 'whistle'
        vibrato = .0032 * np.clip((t - .18) / .4, 0, 1) * np.sin(TAU * (5.6 if fast else 4.9) * t)
        phase = TAU * f * np.cumsum(1 + vibrato) / RATE
        signal = np.sin(phase) + (.1 if fast else .2) * np.sin(2 * phase) + (.03 if fast else .06) * np.sin(3 * phase)
        signal += (.02 if fast else .035) * colored_noise(rng, len(t), 900, 3600)
        signal *= (1 - np.exp(-t * (30 if fast else 14))) * np.exp(-release * (14 if fast else 8)) * end
    elif voice in ('reed', 'accordion'):
        players = (-.0018, .0018) if voice == 'accordion' else (0,)
        signal = np.zeros_like(t)
        for i, detune in enumerate(players):
            vibrato = 1 + detune + .002 * np.sin(TAU * 5.1 * t + i) * np.clip((t - .2) / .4, 0, 1)
            phase = TAU * f * np.cumsum(vibrato) / RATE + i
            for h in range(1, min(9, top) + 1):
                signal += np.sin(h * phase) * ((1. if h % 2 else .55) if voice == 'reed' else 1.) / h ** 1.35
        signal *= .7 / len(players)
        signal *= (1 - np.exp(-t * 18)) * np.exp(-release * 13) * end
    elif voice in ('strings', 'pad', 'choir', 'horn', 'fiddle'):
        players, slope, harmonics, attack, fall, width = {
            'strings': (5, 1.35, 6, 5.5, 4.5, .0019), 'pad': (3, 2.1, 3, 1.9, 2.6, .0019),
            'choir': (6, 1., 9, 2.6, 3., .0024), 'horn': (2, 1.7, 6, 7., 7., .0012),
            'fiddle': (1, 1.05, 10, 13., 14., 0)}[voice]
        signal = np.zeros_like(t)
        for i in range(players):
            detune = 1 + (i - (players - 1) / 2) * width
            wobble = .0045 if voice == 'fiddle' else .0022
            vibrato = 1 + wobble * np.sin(TAU * (4.6 + .3 * i + (.9 if voice == 'fiddle' else 0)) * t + i * 1.7) \
                * np.clip((t - (.15 if voice == 'fiddle' else 0)) / .6, 0, 1)
            phase = TAU * f * detune * np.cumsum(vibrato) / RATE + i * 2.1
            for h in range(1, min(harmonics, top) + 1):
                level = 1 / h ** slope
                if voice == 'choir':  # “啊”的两个共振峰
                    hz = f * h
                    level = .12 / h + np.exp(-((hz - 700) / 260) ** 2) + .5 * np.exp(-((hz - 1150) / 260) ** 2)
                signal += np.sin(h * phase) * level
        signal /= players * (1.6 if voice == 'choir' else 1.)
        signal *= (1 - np.exp(-t * attack)) * np.exp(-release * fall) * end
    else:  # bass / softbass
        signal = np.sin(TAU * f * t) + .25 * np.sin(2 * TAU * f * t) + (.08 if voice == 'bass' else .02) * np.sin(3 * TAU * f * t)
        signal *= (1 - np.exp(-t * (45 if voice == 'bass' else 14))) * np.exp(-t * (.9 if voice == 'bass' else .25)) \
            * np.exp(-release * 7) * end
    signal.setflags(write=False)
    return signal


class Score:
    def __init__(self, bpm, bars, bar=8, swing=0., seed=1, loose=.006):
        """`bar`：一小节几个八分音符。`swing`：反拍八分推后的比例。`loose`：真人感的随机快慢（秒）。"""
        self.eighth = 60 / (bpm * 2)
        self.bpm, self.bars, self.bar, self.swing, self.loose = bpm, bars, bar, swing, loose
        self.n = round(bars * bar * self.eighth * RATE)
        self.rng = np.random.default_rng(seed)
        self.dry, self.near, self.far = (np.zeros((self.n, 2)) for _ in range(3))
        self.used = {}

    # —— 放声音 ——
    def add(self, signal, at, gain, pan=0., depth=.3, name=None):
        """把任意自制波形放进混音；自己写的新音色也从这里进来。"""
        if gain <= 0 or not len(signal):
            return
        whole = np.floor(at)
        if self.swing and abs(at - whole) < 1e-6 and int(whole) % 2:
            at = at + self.swing
        start = round(at * self.eighth * RATE)
        if depth > .55:  # 远处的声音高频先丢
            signal = lowpass(signal, 9000 - 6500 * (depth - .55) / .45)
        index = (start + np.arange(len(signal))) % self.n
        left, right = np.sqrt((1 - pan) / 2), np.sqrt((1 + pan) / 2)
        room, hall = gain * depth * .55, gain * depth ** 1.6 * .75
        direct = gain * (1 - .55 * depth)
        for bus, level in ((self.dry, direct), (self.near, room), (self.far, hall)):
            if len(signal) <= self.n:
                bus[index, 0] += signal * level * left
                bus[index, 1] += signal * level * right
            else:
                np.add.at(bus[:, 0], index, signal * level * left)
                np.add.at(bus[:, 1], index, signal * level * right)
        if name:
            self.used.setdefault(name, set()).add(int(at // self.bar) % self.bars)

    def note(self, voice, key, at, length, gain, pan=0., depth=.3, accent=True):
        if not key:
            return
        level = gain * (1 + self.rng.normal(0, .06) if accent else 1)
        late = abs(self.rng.normal(0, self.loose)) / self.eighth if self.loose else 0
        body = tone(voice, round(float(key), 3), round(length * self.eighth, 4))
        if self.swing and abs(at - round(at)) < 1e-6 and int(round(at)) % 2:
            at = round(at) + self.swing
        self.add(body, at + late + 1e-5, level, pan, depth, voice)

    def line(self, voice, notes, at, gain, pan=0., depth=.28, shift=0, hold=.95):
        """一条旋律：[(音高, 时值), ...]。返回结束的时刻。"""
        for key, length in notes:
            if key:
                self.note(voice, key + shift, at, length * hold, gain, pan, depth)
            at += length
        return at

    def chord(self, voice, keys, at, length, gain, width=.5, depth=.6, strum=0.):
        """左右铺开的和弦；`strum` 是相邻两音的间隔（八分音符），像扫弦或琶音。"""
        for i, key in enumerate(keys):
            pan = 0 if len(keys) == 1 else width * (2 * i / (len(keys) - 1) - 1)
            self.note(voice, key, at + i * strum, length - i * strum, gain, pan, depth)

    # —— 打击 ——
    def _hit(self, at, gain, signal, pan, depth, name):
        self.add(signal, at + 1e-5, gain * (1 + self.rng.normal(0, .08)), pan, depth, name)

    def drum(self, at, gain, f=73.4, pan=0., depth=.4, decay=3.4):
        t = np.arange(round(1.4 * RATE)) / RATE
        phase = TAU * np.cumsum(f * (1 + .5 * np.exp(-t * 30))) / RATE
        self._hit(at, gain, (np.sin(phase) + .35 * np.sin(1.5 * phase) * np.exp(-t * 5)) * np.exp(-t * decay)
                  * (1 - np.exp(-t * 300)) * np.minimum((1.4 - t) / .1, 1), pan, depth, 'drum')

    def hand(self, at, gain, f=190., pan=.2, depth=.3, slap=.35):
        """手鼓 / 康加：有音高的皮膜加一点拍击声。"""
        t = np.arange(round(.5 * RATE)) / RATE
        phase = TAU * np.cumsum(f * (1 + .18 * np.exp(-t * 60))) / RATE
        body = (np.sin(phase) + .4 * np.sin(1.59 * phase) * np.exp(-t * 14)) * np.exp(-t * 12)
        self._hit(at, gain, (body + slap * colored_noise(self.rng, len(t), 900, 4200) * np.exp(-t * 70))
                  * (1 - np.exp(-t * 900)), pan, depth, 'hand')

    def wood(self, at, gain, f=900., pan=-.3, depth=.35):
        t = np.arange(round(.2 * RATE)) / RATE
        self._hit(at, gain, (np.sin(TAU * f * t) + .5 * np.sin(TAU * f * 2.7 * t) * np.exp(-t * 40)) * np.exp(-t * 38)
                  * (1 - np.exp(-t * 1500)), pan, depth, 'wood')

    def shaker(self, at, gain, pan=.35, high=7000, decay=60, depth=.25):
        t = np.arange(round(.16 * RATE)) / RATE
        self._hit(at, gain, colored_noise(self.rng, len(t), high * .5, high) * np.exp(-t * decay)
                  * (1 - np.exp(-t * 500)), pan, depth, 'shaker')

    # —— 环境 ——
    def swell(self, at, eighths, gain, low=160, high=900, depth=.8, spread=.6, name='swell'):
        """一阵涌起又退下的噪声：低频像浪，中频像风。左右各一份互不相关，所以是宽的。"""
        n = round(eighths * self.eighth * RATE)
        shape = np.sin(np.pi * np.arange(n) / n) ** 2
        for pan in (-spread, spread):
            self.add(colored_noise(self.rng, n, low, high) * shape, at, gain, pan, depth, name)

    def glide(self, points, seconds, at, gain, pan=0., depth=.6, partials=(1, .42, .2, 0, .07), vibrato=.12, name='glide'):
        """滑音的长声：`points` 是 (秒, 音高)。鲸歌、远处的号角、风鸣都可以用它。"""
        t = np.arange(round(seconds * RATE)) / RATE
        times, keys = zip(*points)
        width = round(.12 * RATE)
        kernel = np.hanning(width) / np.hanning(width).sum()
        pitch = np.convolve(np.pad(np.interp(t, times, keys), width, mode='edge'), kernel, mode='same')[width:-width]
        pitch = pitch + vibrato * np.sin(TAU * 4.5 * t) * np.minimum(t / 1.2, 1)
        phase = TAU * np.cumsum(hertz(pitch)) / RATE
        signal = sum(level * np.sin((i + 1) * phase) for i, level in enumerate(partials) if level)
        envelope = np.clip(np.minimum(t / min(.55, seconds / 4), (seconds - t) / min(1.1, seconds / 3)), 0, 1)
        self.add(signal * np.sin(np.pi / 2 * envelope) ** 2, at, gain, pan, depth, name)

    # —— 混音 ——
    def _room(self, bus, seconds, dark, seed):
        rng = np.random.default_rng(seed)
        n = min(round(seconds * RATE), self.n)
        t = np.arange(n) / RATE
        out = np.zeros_like(bus)
        for ch in range(2):
            bright = colored_noise(rng, n, 180, 5200 - 2600 * dark) * np.exp(-t * 6.9 / seconds * 1.7)
            low = colored_noise(rng, n, 150, 1400) * np.exp(-t * 6.9 / seconds)
            room = (bright + low) * np.minimum(t / (.006 + .02 * dark), 1)
            room /= np.sqrt(np.sum(room ** 2))
            out[:, ch] = np.fft.irfft(np.fft.rfft(bus[:, ch]) * np.fft.rfft(room, self.n), self.n)
        return out

    def mix(self, hall=2.8, wet=1., warmth=.0):
        """三条总线：直达声 + 短房间 + 长厅堂。`hall` 秒，`warmth` 0..1 压掉刺耳的高频。"""
        audio = self.dry + wet * (self._room(self.near, .7, .1, 5) + self._room(self.far, hall, .6, 9))
        f = np.fft.rfftfreq(self.n, 1 / RATE)
        curve = 1 / (1 + (28 / np.maximum(f, 1e-3)) ** 4) ** .5 / (1 + (f / (15000 - 8000 * warmth)) ** 4) ** .5
        curve[0] = 0
        audio = np.fft.irfft(np.fft.rfft(audio, axis=0) * curve[:, None], self.n, axis=0)
        # 很轻的饱和，把零星尖峰揉圆；逐样点计算，不会破坏循环。
        audio /= np.percentile(np.abs(audio), 99.9) + 1e-9
        audio = np.tanh(audio * .55) / .55
        assert np.isfinite(audio).all()
        return audio * .8 / np.max(np.abs(audio))

    def layers(self):
        """每 8 小节一段，各段用到的声部。编曲有没有起伏，一眼可见。"""
        rows = []
        for start in range(0, self.bars, 8):
            block = set(range(start, min(start + 8, self.bars)))
            rows.append(f'  {start + 1:>2}-{min(start + 8, self.bars)}: ' +
                        ', '.join(sorted(name for name, bars in self.used.items() if bars & block)))
        return '\n'.join(rows)

    def write(self, theme, title, target=None, loudness=-19., **mix):
        target = Path(target) if target else ROOT / f'public/audio/themes/{theme}/day.mp3'
        audio = self.mix(**mix)
        target.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory() as temp:
            wav = Path(temp) / 'out.wav'
            with wave.open(str(wav), 'wb') as file:
                file.setnchannels(2)
                file.setsampwidth(2)
                file.setframerate(RATE)
                file.writeframes((np.clip(audio, -1, 1) * 32767).astype('<i2').tobytes())
            # 只加固定增益：任何随时间变化的包络都会弄坏循环接缝。
            probe = subprocess.run(['ffmpeg', '-hide_banner', '-i', str(wav), '-af', 'loudnorm=print_format=json',
                                    '-f', 'null', '-'], capture_output=True, text=True, check=True)
            stats, _ = json.JSONDecoder().raw_decode(probe.stderr[probe.stderr.rfind('{'):])
            gain = min(loudness - float(stats['input_i']), -2 - float(stats['input_tp']))
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(wav), '-af', f'volume={gain:.4f}dB',
                            '-codec:a', 'libmp3lame', '-b:a', '128k', '-ar', str(RATE),
                            '-metadata', f'title={title}', str(target)], check=True)
        print(f'{title}: {self.n / RATE:.2f}s\n{self.layers()}')
        return target
