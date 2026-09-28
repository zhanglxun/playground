"""翡翠孤峰 · 山岚碧潮 — original, sample-free, circular instrumental score.

Run: python3 tools/generateJadePeakMusic.py (numpy + ffmpeg).
48 bars, 6/8, dotted-quarter = 68 BPM, D major / pentatonic lead.
The D–E–A short-short-long summit motif is the identity of this map.
See docs/design/specs/翡翠孤峰-主题音乐.md before changing the score.
"""
from pathlib import Path
import json
import subprocess
import tempfile
import wave

import numpy as np

RATE = 48000
EIGHTH = 60 / (68 * 3)
BARS = 48
LENGTH = round(BARS * 6 * EIGHTH * RATE)
ROOT = Path(__file__).resolve().parents[1]

# One pair per note: MIDI pitch, length in eighth notes; 0 means a breath.
# A: summit call, lagoon reply, cottage, return. B: a gentle lift over the reef.
A = [
    [(74, 1), (76, 1), (81, 3), (0, 1)],
    [(78, 2), (76, 1), (74, 2), (0, 1)],
    [(71, 1), (74, 1), (78, 3), (0, 1)],
    [(76, 2), (74, 1), (71, 2), (0, 1)],
    [(74, 1), (76, 1), (81, 2), (83, 1), (81, 1)],
    [(78, 3), (76, 2), (0, 1)],
    [(76, 1), (78, 1), (81, 2), (76, 1), (73, 1)],
    [(74, 4), (0, 2)],
    [(74, 1), (76, 1), (81, 3), (0, 1)],
    [(83, 2), (81, 1), (78, 2), (0, 1)],
    [(78, 1), (81, 1), (83, 3), (0, 1)],
    [(81, 2), (78, 1), (76, 2), (0, 1)],
    [(78, 1), (76, 1), (74, 3), (0, 1)],
    [(71, 2), (74, 1), (76, 2), (0, 1)],
    [(76, 1), (78, 1), (81, 2), (73, 2)],
    [(74, 4), (0, 2)],
]
B = [
    [(83, 1), (81, 1), (78, 3), (0, 1)],
    [(76, 2), (78, 1), (81, 2), (0, 1)],
    [(78, 1), (81, 1), (86, 3), (0, 1)],
    [(83, 2), (81, 1), (78, 2), (0, 1)],
    [(81, 1), (83, 1), (86, 2), (83, 1), (81, 1)],
    [(78, 3), (76, 2), (0, 1)],
    [(76, 1), (78, 1), (81, 2), (73, 2)],
    [(74, 4), (0, 2)],
    [(83, 1), (81, 1), (78, 3), (0, 1)],
    [(76, 2), (74, 1), (71, 2), (0, 1)],
    [(78, 1), (81, 1), (86, 3), (0, 1)],
    [(83, 2), (81, 1), (78, 2), (0, 1)],
    [(78, 1), (76, 1), (74, 3), (0, 1)],
    [(71, 2), (74, 1), (76, 2), (0, 1)],
    [(76, 1), (78, 1), (81, 2), (73, 2)],
    [(74, 4), (0, 2)],
]
# Root and upper voicing, with open fifths and added sixths/ninths.
HARMONY = [
    (38, (57, 62, 66, 69)), (38, (57, 62, 66, 69)),
    (35, (54, 59, 62, 66)), (35, (54, 59, 62, 66)),
    (43, (55, 59, 62, 69)), (43, (55, 59, 62, 69)),
    (45, (57, 61, 64, 69)), (38, (57, 62, 66, 69)),
    (38, (57, 62, 66, 69)), (38, (57, 62, 66, 69)),
    (35, (54, 59, 62, 66)), (35, (54, 59, 62, 66)),
    (43, (55, 59, 62, 69)), (43, (55, 59, 62, 69)),
    (45, (57, 61, 64, 69)), (38, (57, 62, 66, 69)),
]


def render():
    for phrase in (A, B):
        assert len(phrase) == 16
        assert all(sum(length for _, length in bar) == 6 for bar in phrase)
    audio = np.zeros((LENGTH, 2), dtype=np.float64)
    rng = np.random.default_rng(6806)

    def add(signal, eighth, gain, pan):
        indices = (round(eighth * EIGHTH * RATE) + np.arange(len(signal))) % LENGTH
        audio[indices, 0] += signal * gain * np.sqrt((1 - pan) / 2)
        audio[indices, 1] += signal * gain * np.sqrt((1 + pan) / 2)

    def note(key, eighth, length, gain, pan=0, voice='flute'):
        if key == 0:
            return
        seconds = length * EIGHTH
        t = np.arange(round((seconds + .9) * RATE)) / RATE
        frequency = 440 * 2 ** ((key - 69) / 12)
        release = np.exp(-np.maximum(t - seconds, 0) * 9)
        if voice == 'flute':
            # Soft breath, delayed vibrato, and a rounded wooden flute spectrum.
            vibrato = .002 * np.minimum(t / .35, 1) * np.sin(2*np.pi*4.7*t)
            phase = 2*np.pi*frequency*np.cumsum(1 + vibrato) / RATE
            tone = np.sin(phase) + .19*np.sin(2*phase) + .055*np.sin(3*phase)
            breath = rng.normal(0, 1, len(t))
            breath = np.convolve(breath, np.ones(12)/12, mode='same')
            tone += .025 * breath
            signal = tone * (1-np.exp(-t*28)) * release
        elif voice == 'pluck':
            signal = np.zeros_like(t)
            for harmonic in range(1, 10):
                signal += (np.sin(2*np.pi*frequency*harmonic*t)
                           * np.exp(-t*(1.6 + .65*harmonic)) / harmonic**1.55)
            signal *= (1-np.exp(-t*240)) * release
        elif voice == 'mallet':
            signal = (np.sin(2*np.pi*frequency*t)*np.exp(-t*3.2)
                      + .22*np.sin(2*np.pi*frequency*4*t)*np.exp(-t*12))
            signal *= (1-np.exp(-t*220)) * release
        elif voice == 'pad':
            signal = (np.sin(2*np.pi*frequency*t)
                      + .14*np.sin(2*np.pi*frequency*1.0018*t))
            signal *= (1-np.exp(-t*3)) * release
        else:
            signal = (np.sin(2*np.pi*frequency*t) + .12*np.sin(4*np.pi*frequency*t))
            signal *= (1-np.exp(-t*65)) * np.exp(-t*1.8) * release
        add(signal, eighth, gain, pan)

    for bar in range(BARS):
        start = bar * 6
        section = bar // 16
        phrase = B if section == 1 else A
        position = 0
        for key, length in phrase[bar % 16]:
            note(key, start+position, length*.87, .135 if section == 1 else .12, -.08)
            # Final statement glints in wood; no continuous unison doubling.
            if section == 2 and bar % 4 == 0:
                note(key-12 if key else 0, start+position, length*.72, .04, .32, 'mallet')
            position += length
        bass, chord = HARMONY[bar % 16]
        note(bass, start, 2.5, .12, 0, 'bass')
        note(bass+7, start+3, 2, .075, 0, 'bass')
        for pulse, index in ((0, 0), (1, 2), (2, 1), (3, 0), (4, 3), (5, 2)):
            note(chord[index], start+pulse+.045, 1.4, .055, -.38, 'pluck')
        if bar % 2 == 0:
            for key in chord[1:]:
                note(key, start, 10, .013, .22, 'pad')
        # Replies occupy the melody's breaths, echoing across the lagoon.
        if bar % 2 == 1:
            for pulse, key in ((4.75, chord[2]+12), (5.5, chord[1]+12)):
                note(key, start+pulse, .9, .038, .45, 'mallet')
        if section == 1 or (section == 2 and bar < 44):
            for pulse in (1, 2, 4, 5):
                t = np.arange(round(.07*RATE)) / RATE
                noise = rng.normal(0, 1, len(t))
                noise = np.concatenate(([0], np.diff(noise)))
                signal = noise * np.sin(np.pi*np.minimum(t/.07, 1)) * np.exp(-t*45)
                add(signal, start+pulse, .006, .35)

    dry = audio.copy()
    # Circular delays preserve both note releases and room sound at the loop seam.
    for delay, gain in ((.071, .10), (.149, .08), (.283, .06), (.431, .04), (.677, .025)):
        audio += np.roll(dry[:, ::-1], round(delay*RATE), axis=0) * gain
    audio -= audio.mean(axis=0)
    audio *= .8 / np.max(np.abs(audio))
    assert np.isfinite(audio).all()
    return audio


def main():
    audio = render()
    target = ROOT / 'public/audio/themes/jade-peak/day.mp3'
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        wav = Path(temp) / 'jade-peak.wav'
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
        gain = min(-19-float(stats['input_i']), -2.5-float(stats['input_tp']))
        subprocess.run([
            'ffmpeg', '-y', '-loglevel', 'error', '-i', str(wav),
            '-af', f'volume={gain:.6f}dB', '-codec:a', 'libmp3lame', '-b:a', '160k',
            '-ar', str(RATE), '-metadata', 'title=翡翠孤峰 · 山岚碧潮', str(target)
        ], check=True)
    print(f'{target}: {LENGTH/RATE:.3f}s, 48 bars, 6/8, dotted-quarter=68; gain {gain:.2f}dB')


if __name__ == '__main__':
    main()
