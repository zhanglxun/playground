"""珊瑚群岛 · 扬帆潮声 — original, sample-free, circular instrumental score.

Run: python3 tools/generateCoralArchipelagoMusic.py (numpy + ffmpeg).
36 bars, 4/4 with a light swing, quarter = 100 BPM, G major with a bright flat seventh.
The D–G–A "set sail" motif is the identity of this map.
See docs/design/specs/珊瑚群岛-主题音乐.md before changing the score.
"""
from pathlib import Path
import json
import subprocess
import tempfile
import wave

import numpy as np

RATE = 48000
BPM = 100
EIGHTH = 60 / (BPM * 2)
BARS = 36
BAR = 8  # eighth notes per bar
LENGTH = round(BARS * BAR * EIGHTH * RATE)
SWING = 0.16  # offbeat eighths are pushed late by this fraction of an eighth
ROOT = Path(__file__).resolve().parents[1]

# One pair per note: MIDI pitch, length in eighth notes (0.5 allowed); 0 means a breath.
# A "set sail": steel-drum style mallets lead. B "open sea": wooden flute climbs high.
# C "the catch": a playful tug (rapid repeated notes) and a bright return of the motif.
A = [
    [(74, 1), (79, 1), (81, 2), (79, 1), (76, 1), (74, 1), (0, 1)],
    [(76, 2), (74, 1), (71, 1), (74, 3), (0, 1)],
    [(72, 1), (76, 1), (79, 2), (76, 1), (72, 1), (74, 1), (0, 1)],
    [(76, 2), (74, 1), (72, 1), (67, 3), (0, 1)],
    [(74, 1), (79, 1), (81, 2), (83, 1), (81, 1), (79, 1), (0, 1)],
    [(76, 2), (79, 1), (83, 1), (81, 2), (79, 1), (0, 1)],
    [(79, 1), (81, 1), (84, 2), (81, 1), (79, 1), (76, 1), (0, 1)],
    [(74, 2), (78, 1), (81, 1), (78, 3), (0, 1)],
    [(74, 1), (79, 1), (81, 2), (79, 1), (76, 1), (74, 1), (0, 1)],
    [(77, 2), (81, 1), (84, 1), (81, 3), (0, 1)],
    [(79, 2), (76, 1), (72, 1), (74, 3), (0, 1)],
    [(74, 2), (71, 1), (69, 1), (67, 4)],
]
B = [
    [(79, 2), (81, 1), (83, 1), (86, 3), (0, 1)],
    [(83, 2), (81, 1), (79, 1), (81, 3), (0, 1)],
    [(84, 2), (83, 1), (81, 1), (79, 3), (0, 1)],
    [(76, 1), (79, 1), (84, 2), (81, 1), (79, 1), (76, 1), (0, 1)],
    [(79, 2), (81, 1), (83, 1), (86, 3), (0, 1)],
    [(88, 2), (86, 1), (83, 1), (79, 3), (0, 1)],
    [(84, 1), (83, 1), (81, 2), (79, 1), (76, 1), (79, 1), (0, 1)],
    [(81, 2), (78, 1), (74, 1), (78, 3), (0, 1)],
    [(79, 2), (81, 1), (83, 1), (86, 3), (0, 1)],
    [(84, 2), (81, 1), (77, 1), (81, 3), (0, 1)],
    [(79, 1), (81, 1), (84, 2), (83, 1), (81, 1), (79, 1), (0, 1)],
    [(78, 2), (76, 1), (74, 1), (74, 4)],
]
C = [
    [(74, 1), (79, 1), (81, 2), (79, 1), (76, 1), (74, 1), (0, 1)],
    [(76, 2), (74, 1), (71, 1), (74, 3), (0, 1)],
    [(72, 1), (76, 1), (79, 2), (76, 1), (72, 1), (74, 1), (0, 1)],
    # The tug: a fish bites, the line shivers upward.
    [(79, .5), (79, .5), (81, .5), (81, .5), (83, .5), (83, .5), (84, .5), (84, .5), (86, 2), (0, 2)],
    [(86, 1), (83, 1), (81, 2), (83, 1), (81, 1), (79, 1), (0, 1)],
    [(83, 2), (81, 1), (79, 1), (76, 3), (0, 1)],
    [(84, 1), (81, 1), (79, 2), (76, 1), (79, 1), (81, 1), (0, 1)],
    [(74, .5), (74, .5), (78, .5), (78, .5), (81, .5), (81, .5), (78, .5), (78, .5), (81, 2), (0, 2)],
    [(79, 1), (86, 1), (83, 2), (86, 1), (83, 1), (79, 1), (0, 1)],
    [(81, 2), (84, 1), (81, 1), (77, 3), (0, 1)],
    [(79, 2), (76, 1), (72, 1), (74, 3), (0, 1)],
    [(74, 2), (71, 1), (69, 1), (67, 4)],
]
# 12-bar progression: G | G | C | C | G | Em | C | D | G | F | C | D (F = the flat seventh colour).
# (bass, upper voicing)
G_CH = (43, (59, 62, 67, 69))
C_CH = (48, (60, 62, 64, 67))
E_CH = (40, (59, 64, 67, 71))
D_CH = (50, (57, 62, 66, 69))
F_CH = (41, (57, 60, 65, 69))
HARMONY = [G_CH, G_CH, C_CH, C_CH, G_CH, E_CH, C_CH, D_CH, G_CH, F_CH, C_CH, D_CH]


def render():
    for phrase in (A, B, C):
        assert len(phrase) == 12
        assert all(abs(sum(length for _, length in bar) - BAR) < 1e-9 for bar in phrase)
    audio = np.zeros((LENGTH, 2), dtype=np.float64)
    rng = np.random.default_rng(1227)

    def swung(eighth):
        # Only whole-eighth offbeats swing; sixteenth-length "tug" notes stay straight.
        return eighth + (SWING if eighth % 1 == 0 and int(eighth) % 2 == 1 else 0)

    def add(signal, eighth, gain, pan, swing=True):
        position = swung(eighth) if swing else eighth
        indices = (round(position * EIGHTH * RATE) + np.arange(len(signal))) % LENGTH
        audio[indices, 0] += signal * gain * np.sqrt((1 - pan) / 2)
        audio[indices, 1] += signal * gain * np.sqrt((1 + pan) / 2)

    def note(key, eighth, length, gain, pan=0, voice='mallet'):
        if key == 0:
            return
        seconds = length * EIGHTH
        t = np.arange(round((seconds + .9) * RATE)) / RATE
        frequency = 440 * 2 ** ((key - 69) / 12)
        release = np.exp(-np.maximum(t - seconds, 0) * 9)
        if voice == 'mallet':
            # Steel-drum-ish: bright strike with an inharmonic shimmer that dies fast.
            signal = (np.sin(2 * np.pi * frequency * t) * np.exp(-t * 3.6)
                      + .32 * np.sin(2 * np.pi * frequency * 2.01 * t) * np.exp(-t * 7)
                      + .14 * np.sin(2 * np.pi * frequency * 3.97 * t) * np.exp(-t * 16))
            signal *= (1 - np.exp(-t * 260)) * release
        elif voice == 'flute':
            vibrato = .0025 * np.minimum(t / .3, 1) * np.sin(2 * np.pi * 5.1 * t)
            phase = 2 * np.pi * frequency * np.cumsum(1 + vibrato) / RATE
            tone = np.sin(phase) + .17 * np.sin(2 * phase) + .05 * np.sin(3 * phase)
            breath = np.convolve(rng.normal(0, 1, len(t)), np.ones(12) / 12, mode='same')
            tone += .03 * breath
            signal = tone * (1 - np.exp(-t * 26)) * release
        elif voice == 'ukulele':
            signal = np.zeros_like(t)
            for harmonic in range(1, 9):
                signal += (np.sin(2 * np.pi * frequency * harmonic * t)
                           * np.exp(-t * (3.2 + .9 * harmonic)) / harmonic ** 1.45)
            signal *= (1 - np.exp(-t * 300)) * release
        elif voice == 'pad':
            signal = (np.sin(2 * np.pi * frequency * t)
                      + .14 * np.sin(2 * np.pi * frequency * 1.002 * t))
            signal *= (1 - np.exp(-t * 2.6)) * release
        elif voice == 'bell':
            signal = (np.sin(2 * np.pi * frequency * t) * np.exp(-t * 2.4)
                      + .3 * np.sin(2 * np.pi * frequency * 2.76 * t) * np.exp(-t * 6))
            signal *= (1 - np.exp(-t * 400)) * release
        else:  # bass
            signal = np.sin(2 * np.pi * frequency * t) + .12 * np.sin(4 * np.pi * frequency * t)
            signal *= (1 - np.exp(-t * 55)) * np.exp(-t * 1.6) * release
        add(signal, eighth, gain, pan, swing=voice != 'ukulele')

    def strum(chord, eighth, gain, pan, down=True):
        # A fast arpeggiated sweep, as one stroke of a small ukulele.
        order = chord if down else chord[::-1]
        for i, key in enumerate(order):
            note(key, eighth + i * .06, 1.1, gain, pan, 'ukulele')

    def wave_swell(eighth, eighths, gain):
        # Filtered noise that rises and falls like a wave lapping the hull; zero at both ends.
        n = round(eighths * EIGHTH * RATE)
        envelope = np.sin(np.pi * np.arange(n) / n) ** 2
        for pan in (-.5, .5):
            noise = rng.normal(0, 1, n)
            kernel = np.ones(900) / 900
            noise = np.convolve(noise, kernel, mode='same') * 18
            add(noise * envelope, eighth, gain, pan, swing=False)

    def bubble(eighth, key, gain, pan):
        # A tiny rising blip: a bubble climbing to the surface.
        t = np.arange(round(.16 * RATE)) / RATE
        frequency = 440 * 2 ** ((key - 69) / 12)
        glide = frequency * (1 + 1.4 * t / .16)
        phase = 2 * np.pi * np.cumsum(glide) / RATE
        signal = np.sin(phase) * np.sin(np.pi * np.minimum(t / .16, 1)) ** 2 * np.exp(-t * 14)
        add(signal, eighth, gain, pan, swing=False)

    for bar in range(BARS):
        start = bar * BAR
        section = bar // 12  # 0 = A, 1 = B, 2 = C
        phrase = (A, B, C)[section]
        index = bar % 12
        bass, chord = HARMONY[index]
        position = 0
        for key, length in phrase[index]:
            if section == 1:
                note(key, start + position, length * .9, .12, -.06, 'flute')
                # The mallets answer a bar later from the right, softly.
                if index % 4 == 3 and key:
                    note(key - 12, start + position, length * .7, .035, .35, 'mallet')
            else:
                note(key, start + position, length * .85, .13, -.05, 'mallet')
                if section == 2 and key >= 79:
                    # The bright return doubles the tune with a flute an octave below.
                    note(key - 12, start + position, length * .8, .05, .22, 'flute')
            position += length
        # Bass sways between the root and the fifth.
        note(bass, start, 3, .13, 0, 'bass')
        note(bass + 7, start + 4, 2.5, .08, 0, 'bass')
        if index % 4 == 3:
            note(bass + 12, start + 6.5, 1, .05, 0, 'bass')
        # Island strum: down, down-up, up, down-up (D DU UDU in swung eighths).
        for slot, down, level in ((0, True, 1.0), (2, True, .7), (3, False, .6),
                                  (5, False, .6), (6, True, .8), (7, False, .55)):
            strum(chord, start + slot, .05 * level, -.38 if section != 1 else -.3, down)
        if index % 2 == 0:
            for key in chord[1:]:
                note(key, start, 16, .012, .22, 'pad')
        # Soft shaker offbeats, and a wooden knock on beat 4 only in the catch section.
        if section != 0 or bar >= 4:
            for pulse in (1, 3, 5, 7):
                t = np.arange(round(.06 * RATE)) / RATE
                noise = rng.normal(0, 1, len(t))
                noise = np.concatenate(([0], np.diff(noise)))
                shaker = noise * np.sin(np.pi * np.minimum(t / .06, 1)) * np.exp(-t * 45)
                add(shaker, start + pulse, .006, .32)
        if section == 2 and index % 2 == 0:
            t = np.arange(round(.06 * RATE)) / RATE
            knock = np.sin(2 * np.pi * 1350 * t) * np.exp(-t * 70) * (1 - np.exp(-t * 900))
            add(knock, start + 6, .03, .1)
        # Waves lap every two bars, filling a few long notes.
        if bar % 2 == 0:
            wave_swell(start, 2 * BAR, .0045 if section == 0 else .0065)
        # Bubbles rise in the rests of the open-sea and catch sections; seeded, so reproducible.
        if section >= 1 and index in (1, 3, 5, 9):
            for offset in (6.5, 7.25):
                bubble(start + offset, int(rng.choice([91, 93, 95, 98])), .018, float(rng.uniform(-.5, .5)))
        # A bell glint when the tug resolves.
        if section == 2 and index in (3, 7):
            note(98, start + 6, 2, .03, .4, 'bell')
            note(103, start + 7, 2, .022, .45, 'bell')

    dry = audio.copy()
    # Circular delays preserve both note releases and room sound at the loop seam.
    for delay, gain in ((.067, .10), (.139, .08), (.271, .06), (.419, .04), (.653, .025)):
        audio += np.roll(dry[:, ::-1], round(delay * RATE), axis=0) * gain
    audio -= audio.mean(axis=0)
    audio *= .8 / np.max(np.abs(audio))
    assert np.isfinite(audio).all()
    return audio


def main():
    audio = render()
    target = ROOT / 'public/audio/themes/coral-archipelago/day.mp3'
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        wav = Path(temp) / 'coral-archipelago.wav'
        with wave.open(str(wav), 'wb') as file:
            file.setnchannels(2)
            file.setsampwidth(2)
            file.setframerate(RATE)
            file.writeframes((audio * 32767).astype('<i2').tobytes())
        # Match the existing -19 LUFS / -2 dBTP target with constant gain, so
        # normalization does not apply changing envelopes to the circular seam.
        probe = subprocess.run([
            'ffmpeg', '-hide_banner', '-i', str(wav), '-af',
            'loudnorm=I=-19:TP=-2:LRA=9:print_format=json', '-f', 'null', '-'
        ], capture_output=True, text=True, check=True)
        stats, _ = json.JSONDecoder().raw_decode(probe.stderr[probe.stderr.rfind('{'):])
        gain = min(-19 - float(stats['input_i']), -2.5 - float(stats['input_tp']))
        subprocess.run([
            'ffmpeg', '-y', '-loglevel', 'error', '-i', str(wav),
            '-af', f'volume={gain:.6f}dB', '-codec:a', 'libmp3lame', '-b:a', '160k',
            '-ar', str(RATE), '-metadata', 'title=珊瑚群岛 · 扬帆潮声', str(target)
        ], check=True)
    print(f'{target}: {LENGTH / RATE:.3f}s, {BARS} bars, 4/4 swung, quarter={BPM}; gain {gain:.2f}dB')


if __name__ == '__main__':
    main()
