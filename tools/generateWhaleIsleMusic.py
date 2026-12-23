"""鲸屿 — one original, sample-free score in six aligned arrangements, plus the whale's own sounds.

Run: python3 tools/generateWhaleIsleMusic.py [sleep sail fog star bloom fly sfx ...] (numpy + ffmpeg).
32 bars, 4/4, quarter = 80 BPM, D mixolydian; every arrangement has exactly the same length and
harmony, so the game can cross-fade from one to another on the same beat.
Identity: the whale's call D–A–C, left hanging. Only the flight resolves it up to D.
See docs/design/specs/鲸屿-主题音乐.md before changing the score.
"""
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import json
import subprocess
import sys
import tempfile
import wave

import numpy as np

RATE = 48000
BPM = 80
EIGHTH = 60 / (BPM * 2)
BARS, BAR = 32, 8
LENGTH = round(BARS * BAR * EIGHTH * RATE)
ROOT = Path(__file__).resolve().parents[1]
MUSIC = ROOT / 'public/audio/themes/whale-isle'
EFFECTS = ROOT / 'public/audio/effects/whale'

# (bass, voicing)
D = (38, (57, 62, 66, 69))
C = (36, (55, 60, 64, 67))
G = (43, (55, 59, 62, 67))
BM = (35, (54, 59, 62, 66))
EM = (40, (55, 59, 64, 67))
A = (33, (57, 61, 64, 69))
FM = (42, (57, 61, 66, 69))
BB = (34, (58, 62, 65, 70))
HARMONY = [D, C, G, D, BM, G, EM, A,
           G, A, FM, BM, G, C, EM, A,
           D, C, G, D, BM, G, A, D,
           BB, C, D, D, BB, C, EM, A]
# One list per bar: (MIDI pitch, eighths); 0 is a breath.
MELODY = [
    [(74, 3), (81, 5)], [(84, 4), (83, 2), (79, 2)], [(83, 3), (81, 1), (79, 4)], [(81, 6), (0, 2)],
    [(78, 3), (81, 1), (83, 4)], [(83, 2), (81, 2), (79, 2), (74, 2)],
    [(76, 3), (79, 1), (78, 2), (76, 2)], [(76, 6), (0, 2)],
    [(79, 2), (83, 2), (86, 4)], [(85, 2), (83, 1), (81, 5)], [(81, 3), (78, 1), (85, 4)], [(83, 6), (0, 2)],
    [(83, 2), (86, 2), (88, 4)], [(88, 3), (86, 1), (84, 4)], [(83, 2), (79, 2), (76, 2), (79, 2)], [(81, 6), (0, 2)],
    [(74, 3), (81, 5)], [(84, 3), (86, 1), (84, 2), (79, 2)], [(83, 3), (81, 1), (79, 4)], [(81, 6), (0, 2)],
    [(86, 3), (83, 1), (78, 4)], [(79, 2), (83, 2), (81, 2), (79, 2)], [(81, 3), (79, 1), (76, 4)], [(74, 6), (0, 2)],
    [(82, 3), (86, 1), (89, 4)], [(88, 3), (86, 1), (84, 4)], [(86, 6), (81, 2)], [(78, 2), (81, 2), (86, 4)],
    [(89, 3), (86, 1), (82, 4)], [(84, 2), (86, 2), (88, 4)], [(86, 3), (83, 1), (79, 4)], [(81, 4), (76, 2), (73, 2)],
]
assert len(HARMONY) == len(MELODY) == BARS
assert all(sum(n for _, n in bar) == BAR for bar in MELODY)
VARIANTS = {
    'sleep': '沉睡', 'sail': '启航', 'fog': '雾海', 'star': '星海', 'bloom': '花汛', 'fly': '飞天',
}


def hertz(key):
    return 440 * 2 ** ((np.asarray(key, dtype=float) - 69) / 12)


def whale_call(points, seconds, rng=None):
    """A gliding low voice: `points` are (time, MIDI pitch); glides are smooth, like a real song."""
    t = np.arange(round(seconds * RATE)) / RATE
    times, keys = zip(*points)
    pitch = np.interp(t, times, keys)
    width = round(.22 * RATE)
    kernel = np.hanning(width) / np.hanning(width).sum()
    pitch = np.convolve(np.pad(pitch, width, mode='edge'), kernel, mode='same')[width:-width]
    pitch = pitch + .12 * np.sin(2 * np.pi * 4.3 * t) * np.minimum(t / 1.2, 1)
    phase = 2 * np.pi * np.cumsum(hertz(pitch)) / RATE
    tone = np.sin(phase) + .42 * np.sin(2 * phase + .4) + .2 * np.sin(3 * phase) + .07 * np.sin(5 * phase)
    envelope = np.minimum(t / .55, 1) * np.minimum((seconds - t) / 1.1, 1)
    return tone * np.sin(np.pi / 2 * np.clip(envelope, 0, 1)) ** 2


def colored_noise(rng, n, low, high):
    """Band-limited noise by shaping a spectrum; circular, so it never clicks."""
    f = np.fft.rfftfreq(n, 1 / RATE)
    shape = np.exp(-(np.maximum(f - high, 0) / (high * .5)) ** 2) * np.exp(-(np.maximum(low - f, 0) / (low * .5)) ** 2)
    signal = np.fft.irfft(np.fft.rfft(rng.normal(0, 1, n)) * shape, n)
    return signal / (np.max(np.abs(signal)) + 1e-9)


def reverb(audio, seconds, wet, circular, seed=5):
    """A soft hall: decaying noise, darker as it fades. Circular for the loops."""
    rng = np.random.default_rng(seed)
    n = round(seconds * RATE)
    t = np.arange(n) / RATE
    total = len(audio) if circular else len(audio) + n
    out = np.zeros((total, 2))
    for ch in range(2):
        bright = colored_noise(rng, n, 180, 3800) * np.exp(-t * 6.9 / seconds * 1.7)
        dark = colored_noise(rng, n, 120, 1400) * np.exp(-t * 6.9 / seconds)
        room = (bright + dark) * np.minimum(t / .018, 1)
        room /= np.sqrt(np.sum(room ** 2))
        source = np.zeros(total)
        source[:len(audio)] = audio[:, ch]
        out[:, ch] = source + wet * np.fft.irfft(np.fft.rfft(source) * np.fft.rfft(room, total), total)
    return out


def render(name):
    audio = np.zeros((LENGTH, 2))
    rng = np.random.default_rng(1223)

    def add(signal, eighth, gain, pan=0.):
        index = (round(eighth * EIGHTH * RATE) + np.arange(len(signal))) % LENGTH
        audio[index, 0] += signal * gain * np.sqrt((1 - pan) / 2)
        audio[index, 1] += signal * gain * np.sqrt((1 + pan) / 2)

    def note(key, eighth, length, gain, pan=0., voice='harp'):
        if not key:
            return
        held = length * EIGHTH
        tail = {'pad': 1.6, 'strings': .9, 'harp': 1.8, 'celesta': 2.0, 'koto': 1.2}.get(voice, .6)
        t = np.arange(round((held + tail) * RATE)) / RATE
        f = float(hertz(key))
        end = np.minimum((held + tail - t) / .05, 1)
        if voice in ('harp', 'koto', 'kalimba'):
            decay, spread = {'harp': (1.5, .75), 'koto': (2.6, .9), 'kalimba': (3., 2.4)}[voice]
            partials = {'harp': 7, 'koto': 10, 'kalimba': 3}[voice]
            signal = sum(np.sin(2 * np.pi * f * h * (1 + .00035 * h * h) * t) * np.exp(-t * (decay + spread * h))
                         / h ** (1.5 if voice != 'koto' else 1.15) for h in range(1, partials + 1))
            signal *= (1 - np.exp(-t * 420)) * end
        elif voice == 'celesta':
            signal = (np.sin(2 * np.pi * f * t) * np.exp(-t * 2.2)
                      + .22 * np.sin(2 * np.pi * f * 4.02 * t) * np.exp(-t * 7)
                      + .08 * np.sin(2 * np.pi * f * 9.1 * t) * np.exp(-t * 18)) * (1 - np.exp(-t * 500)) * end
        elif voice == 'flute':
            vibrato = .0032 * np.clip((t - .18) / .4, 0, 1) * np.sin(2 * np.pi * 4.9 * t)
            phase = 2 * np.pi * f * np.cumsum(1 + vibrato) / RATE
            breath = colored_noise(rng, len(t), 900, 3600)
            signal = np.sin(phase) + .2 * np.sin(2 * phase) + .06 * np.sin(3 * phase) + .035 * breath
            signal *= (1 - np.exp(-t * 14)) * np.exp(-np.maximum(t - held, 0) * 8) * end
        elif voice in ('strings', 'pad'):
            # Several slightly detuned players; the top is rolled off so it stays warm.
            signal = np.zeros_like(t)
            players = 5 if voice == 'strings' else 3
            for i in range(players):
                detune = 1 + (i - (players - 1) / 2) * .0019
                vibrato = 1 + .0022 * np.sin(2 * np.pi * (4.6 + .3 * i) * t + i * 1.7) * np.minimum(t / .7, 1)
                phase = 2 * np.pi * f * detune * np.cumsum(vibrato) / RATE + i * 2.1
                for h in range(1, 7 if voice == 'strings' else 4):
                    signal += np.sin(h * phase) / h ** (1.35 if voice == 'strings' else 2.1)
            signal /= players
            attack = 5.5 if voice == 'strings' else 1.9
            signal *= (1 - np.exp(-t * attack)) * np.exp(-np.maximum(t - held, 0) * (4.5 if voice == 'strings' else 2.6)) * end
        else:  # bass
            signal = (np.sin(2 * np.pi * f * t) + .25 * np.sin(4 * np.pi * f * t) + .08 * np.sin(6 * np.pi * f * t))
            signal *= (1 - np.exp(-t * 45)) * np.exp(-t * .9) * np.exp(-np.maximum(t - held, 0) * 7) * end
        add(signal, eighth, gain, pan)

    def heart(eighth, gain):
        # Lub-dub, felt more than heard.
        for offset, level in ((0, 1.), (.62, .62)):
            t = np.arange(round(.45 * RATE)) / RATE
            phase = 2 * np.pi * np.cumsum(46 + 34 * np.exp(-t * 26)) / RATE
            thump = (np.sin(phase) + .3 * np.sin(2 * phase)) * np.exp(-t * 11) * (1 - np.exp(-t * 220))
            add(thump, eighth + offset, gain * level)

    def swell(eighth, eighths, gain, low=160, high=900):
        n = round(eighths * EIGHTH * RATE)
        shape = np.sin(np.pi * np.arange(n) / n) ** 2
        for pan in (-.6, .6):
            add(colored_noise(rng, n, low, high) * shape, eighth, gain, pan)

    def tick(eighth, gain, pan, high=7000, decay=60):
        n = round(.12 * RATE)
        t = np.arange(n) / RATE
        add(colored_noise(rng, n, high * .5, high) * np.exp(-t * decay) * (1 - np.exp(-t * 900)), eighth, gain, pan)

    def drum(eighth, gain, f=73.4):
        t = np.arange(round(1.4 * RATE)) / RATE
        phase = 2 * np.pi * np.cumsum(f * (1 + .5 * np.exp(-t * 30))) / RATE
        add((np.sin(phase) + .35 * np.sin(1.5 * phase) * np.exp(-t * 5)) * np.exp(-t * 3.4) * (1 - np.exp(-t * 300)), eighth, gain)

    def line(bar, voice, gain, pan=0., shift=0, keep=lambda i, key, n: True, hold=.95):
        at = bar * BAR
        for i, (key, n) in enumerate(MELODY[bar]):
            if key and keep(i, key, n):
                note(key + shift, at, n * hold, gain, pan, voice)
            at += n

    for bar in range(BARS):
        start, section, step = bar * BAR, bar // 8, bar % 8
        bass, chord = HARMONY[bar]

        # The whale itself sings in every arrangement: D–A–C, unanswered.
        if step == 0 and section in (0, 2):
            level = {'sleep': .085, 'sail': .05, 'fog': .1, 'star': .07, 'bloom': .04, 'fly': .075}[name]
            add(whale_call([(0, 50), (1.6, 50.2), (2.9, 57), (4.6, 57), (5.8, 60), (7.6, 59.6)], 8.2), start, level, -.15)
        if step == 0 and section == 3:
            top = 62 if name == 'fly' else 60
            level = {'fly': .11}.get(name, .045)
            add(whale_call([(0, 50), (2.4, 50), (4.2, 57), (5.6, 57), (6.6, top), (9.2, top)], 10), start, level, .1)

        if name == 'sleep':
            for beat in (0, 4):
                heart(start + beat, .2)
            for i, key in enumerate(chord[:3]):
                note(key, start, 8, .03, (-.3, 0, .3)[i], 'pad')
            # Only the first note or two of every other bar: someone humming, half asleep.
            if bar % 2 == 0:
                line(bar, 'kalimba', .1, .1, -12, lambda i, key, n: i < 2)
            elif step in (3, 7):
                note(chord[3] + 12, start + 5, 2, .04, .4, 'celesta')
            swell(start, 16, .05 if bar % 2 == 0 else 0)

        elif name == 'sail':
            line(bar, 'flute', .095, -.08)
            pattern = (0, 1, 2, 3, 2, 3, 1, 2)
            for i, k in enumerate(pattern):
                note(chord[k] + (12 if i in (3, 5) else 0), start + i, 1.4, .062 if i % 4 == 0 else .046, .32, 'harp')
            note(bass + 12, start, 3.4, .13, 0, 'bass')
            note(bass + 19, start + 4, 2.6, .07, 0, 'bass')
            for i, key in enumerate(chord[:3]):
                note(key, start, 8, .02 if section != 3 else .032, (-.4, 0, .4)[i], 'strings' if section in (1, 3) else 'pad')
            if bar >= 4:
                for beat in (2, 6):
                    tick(start + beat, .022, -.3)
                for beat in (1, 3, 5, 7):
                    tick(start + beat, .009, .35, 9000, 90)
            if step == 0:
                drum(start, .07)
            swell(start, 16, .035 if bar % 2 == 0 else 0)

        elif name == 'fog':
            for i, key in enumerate(chord):
                note(key - (12 if i == 0 else 0), start, 8, .034, (-.5, .5, -.2, .2)[i], 'pad')
            # A low flute far away, losing every other phrase in the mist.
            if (bar // 2) % 2 == 0:
                line(bar, 'flute', .075, .25, -12, hold=1.05)
            else:
                note(MELODY[bar][0][0], start + 2, 4, .035, -.45, 'celesta')
            if bar % 4 == 3:
                add(whale_call([(0, 38), (2.6, 37.8)], 2.8), start + 2, .06, .5)
            # A buoy bell, rocking unevenly.
            if bar % 2 == 1:
                note(93, start + 3.3, 2, .02, .6, 'celesta')
                note(90, start + 6.1, 2, .013, .6, 'celesta')
            swell(start, 16, .07 if bar % 2 == 0 else 0, 120, 600)

        elif name == 'star':
            line(bar, 'celesta', .085, -.05, 0)
            line(bar, 'flute', .03, .1, -12)
            for i, k in enumerate((0, 2, 1, 3, 2, 3, 1, 2)):
                if (i + bar) % 8 != 5:
                    note(chord[k] + 24, start + i, 1.2, .021, float(np.sin(i * 2.4 + bar)) * .7, 'celesta')
            for i, key in enumerate(chord):
                note(key, start, 8, .03, (-.5, .5, -.2, .2)[i], 'pad')
            note(bass + 12, start, 7, .085, 0, 'bass')
            swell(start, 16, .03 if bar % 2 == 0 else 0, 300, 1600)

        elif name == 'bloom':
            line(bar, 'koto', .1, -.12)
            line(bar, 'flute', .045 if section else .02, .18)
            for i, k in enumerate((0, 2, 3, 2, 1, 3, 2, 3)):
                note(chord[k] + 12, start + i, .9, .034, .4, 'koto')
            # A grace note falling like a petal at the end of each phrase.
            if step in (3, 7):
                for i, key in enumerate((93, 90, 88, 86, 81)):
                    note(key, start + 5.5 + i * .42, 1, .024, .1 + i * .12, 'celesta')
            note(bass + 12, start, 2.4, .12, 0, 'bass')
            note(bass + 19, start + 4, 1.6, .08, 0, 'bass')
            for i, key in enumerate(chord[:3]):
                note(key, start, 8, .018, (-.4, 0, .4)[i], 'pad')
            for beat in (2, 6):
                tick(start + beat, .02, -.25, 5200, 45)

        else:  # fly
            big = section in (1, 3)
            line(bar, 'strings', .085 if big else .06, -.12)
            line(bar, 'strings', .05 if big else .03, .16, -12)
            line(bar, 'flute', .05, .05, 12 if section == 3 else 0)
            for i in range(16):
                key = chord[(0, 1, 2, 3, 2, 1, 2, 3)[i % 8]] + 12
                note(key, start + i * .5, 1, .036 if i % 4 == 0 else .024, float(np.sin(i * .8)) * .5, 'harp')
            for i, key in enumerate(chord):
                note(key, start, 8, .034 if big else .024, (-.6, .6, -.25, .25)[i], 'strings')
            note(bass + 12, start, 7.6, .15, 0, 'bass')
            note(bass, start, 7.6, .06, 0, 'bass')
            drum(start, .13 if big else .07)
            if big:
                drum(start + 4, .06)
                if step == 7:
                    for i in range(4):
                        drum(start + 6 + i * .5, .035 + .02 * i)
            if step in (0, 4):
                note(98 if section == 3 else 93, start, 4, .03, .5, 'celesta')
            # Wind instead of water.
            swell(start, 16, .05 if bar % 2 == 0 else 0, 500, 2600)

    wet, room = {'sleep': (.5, 3.2), 'sail': (.32, 2.2), 'fog': (.75, 4.2), 'star': (.62, 3.8),
                 'bloom': (.32, 2.), 'fly': (.48, 3.2)}[name]
    audio = reverb(audio, room, wet, True)
    audio -= audio.mean(axis=0)
    audio *= .8 / np.max(np.abs(audio))
    assert np.isfinite(audio).all()
    return audio


def effects():
    rng = np.random.default_rng(77)

    def blank(seconds):
        return np.zeros((round(seconds * RATE), 2))

    def mix(audio, signal, at, gain, pan=0.):
        i = round(at * RATE)
        n = min(len(signal), len(audio) - i)
        audio[i:i + n, 0] += signal[:n] * gain * np.sqrt((1 - pan) / 2)
        audio[i:i + n, 1] += signal[:n] * gain * np.sqrt((1 + pan) / 2)

    def water(seconds, attack, decay, low, high):
        n = round(seconds * RATE)
        t = np.arange(n) / RATE
        body = colored_noise(rng, n, low, high) * (.7 + .3 * colored_noise(rng, n, 3, 18))
        return body * (1 - np.exp(-t / attack)) * np.exp(-np.maximum(t - attack, 0) / decay) * np.minimum((seconds - t) / .2, 1)

    def drops(audio, start, seconds, count, gain):
        for _ in range(count):
            t = np.arange(round(.09 * RATE)) / RATE
            f = rng.uniform(900, 2600)
            blip = np.sin(2 * np.pi * np.cumsum(f * (1 + 4 * t)) / RATE) * np.exp(-t * 60) * (1 - np.exp(-t * 900))
            mix(audio, blip, start + rng.uniform(0, seconds), gain * rng.uniform(.3, 1), rng.uniform(-.7, .7))

    song = blank(4)
    mix(song, whale_call([(0, 50), (.9, 50.3), (1.7, 57), (2.6, 57), (3.3, 60)], 3.8), 0, .5)
    song = reverb(song, 2.6, .5, False)

    wake = blank(16)
    mix(wake, water(6, 2.2, 2.2, 28, 90), 0, .75)
    mix(wake, whale_call([(0, 43), (1.6, 43.4), (3.2, 50), (5, 57), (6.4, 60), (7.8, 59.5)], 8.4), 1.2, .5)
    mix(wake, water(5, .9, 1.5, 200, 2600), 2.8, .34, -.2)
    mix(wake, water(4, .12, 1.3, 700, 6500), 6.6, .3, .25)
    # The tail comes down at 15 s after waking begins.
    mix(wake, water(1, .004, .35, 40, 260), 14.9, .5)
    drops(wake, 3.4, 5, 60, .06)
    wake = reverb(wake, 3, .4, False)
    slap = water(3.4, .006, .7, 250, 5200)
    mix(wake, slap, 14.95, .6)

    fly = blank(20)
    mix(fly, whale_call([(0, 50), (2, 50), (3.6, 57), (5, 57), (6.2, 62), (9.5, 62)], 10.4), 2.4, .5)
    mix(fly, water(2.6, .006, .6, 180, 5200), 7.8, .5, -.4)
    mix(fly, water(6, .5, 2.2, 160, 4200), 8, .5)
    mix(fly, water(9, 3, 3, 300, 1500), 9.5, .22, .3)
    drops(fly, 9, 7, 110, .055)
    fly = reverb(fly, 3.4, .42, False)

    grow = blank(9)
    mix(grow, water(8, 3, 2.4, 30, 110), 0, .55)
    mix(grow, water(8.6, 2.4, 3, 260, 3200), .2, .34, -.2)
    mix(grow, whale_call([(0, 45), (2.4, 50), (4, 52)], 4.6), 1.4, .28)
    drops(grow, 2, 6, 70, .06)
    grow = reverb(grow, 2.2, .3, False)

    stone = blank(4.4)
    t = np.arange(round(.6 * RATE)) / RATE
    knock = (np.sin(2 * np.pi * 196 * t) + .5 * np.sin(2 * np.pi * 331 * t) * np.exp(-t * 20)) * np.exp(-t * 16) * (1 - np.exp(-t * 700))
    mix(stone, knock, 0, .5)
    for at, level in ((.9, .8), (1.2, .5), (2.1, .7), (2.4, .42)):
        phase = 2 * np.pi * np.cumsum(52 + 42 * np.exp(-t * 26)) / RATE
        mix(stone, (np.sin(phase) + .45 * np.sin(2 * phase)) * np.exp(-t * 10) * (1 - np.exp(-t * 220)), at, level)
    for i in range(9):
        t2 = np.arange(round(.11 * RATE)) / RATE
        f = rng.uniform(320, 760)
        mix(stone, np.sin(2 * np.pi * np.cumsum(f * (1 + 7 * t2)) / RATE) * np.sin(np.pi * t2 / t2[-1]) ** 2, 1.3 + i * .22 + rng.uniform(0, .1), .1, .5)
    stone = reverb(stone, 1.6, .3, False)

    spout = blank(4)
    mix(spout, water(3.6, .05, .75, 420, 7500), 0, .6)
    mix(spout, water(1.4, .03, .3, 90, 420), 0, .3)
    drops(spout, .7, 2.6, 60, .07)
    spout = reverb(spout, 1.4, .22, False)

    splash = blank(7)
    mix(splash, water(2.4, .008, .6, 32, 150), 0, .8)
    mix(splash, water(6.4, .03, 1.5, 200, 5200), .02, .6)
    drops(splash, .8, 4.5, 120, .06)
    splash = reverb(splash, 2.4, .3, False)
    return {'song': song, 'wake': wake, 'fly': fly, 'grow': grow, 'stone': stone, 'spout': spout, 'splash': splash}


def write_wav(path, audio):
    with wave.open(str(path), 'wb') as file:
        file.setnchannels(2)
        file.setsampwidth(2)
        file.setframerate(RATE)
        file.writeframes((np.clip(audio, -1, 1) * 32767).astype('<i2').tobytes())


def encode(audio, target, title, rate, integrated, peak):
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        wav = Path(temp) / 'out.wav'
        write_wav(wav, audio)
        # Constant gain only: no moving envelope that would break the loop seam.
        probe = subprocess.run(['ffmpeg', '-hide_banner', '-i', str(wav), '-af',
                                'loudnorm=print_format=json', '-f', 'null', '-'],
                               capture_output=True, text=True, check=True)
        stats, _ = json.JSONDecoder().raw_decode(probe.stderr[probe.stderr.rfind('{'):])
        gain = min(integrated - float(stats['input_i']), peak - float(stats['input_tp']))
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(wav), '-af', f'volume={gain:.4f}dB',
                        '-codec:a', 'libmp3lame', '-b:a', rate, '-ar', str(RATE),
                        '-metadata', f'title={title}', str(target)], check=True)
    return f'{target.name}: {len(audio) / RATE:.2f}s, {float(stats["input_i"]) + gain:.1f} LUFS, peak {float(stats["input_tp"]) + gain:.1f} dBTP, {target.stat().st_size // 1024} KB'


def build(name):
    if name == 'sfx':
        return '\n'.join(encode(audio / np.max(np.abs(audio)) * .8, EFFECTS / f'{key}.mp3', f'鲸屿 · {key}', '96k', -15 if key in ('wake', 'fly', 'splash') else -19, -2)
                         for key, audio in effects().items())
    return encode(render(name), MUSIC / f'{name}.mp3', f'鲸屿 · {VARIANTS[name]}', '128k',
                  {'sleep': -22, 'fog': -20.5}.get(name, -19), -2.5)


if __name__ == '__main__':
    with ProcessPoolExecutor(4) as pool:
        for report in pool.map(build, sys.argv[1:] or [*VARIANTS, 'sfx']):
            print(report)
